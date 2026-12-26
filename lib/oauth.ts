import { createHash, randomBytes } from "node:crypto";
import { q } from "./db";
import { issueToken } from "./auth";
import { isMetadataDocumentUrl, pkceMatches, validRedirectUri } from "./oauth-rules";

// OAuth 2.1 authorization server for MCP clients that can't take a pasted token (claude.ai, the Claude phone app, ChatGPT).
// The access token it issues is an ordinary Twiggy MCP token, so /mcp, the tools and every guardrail are unchanged,
// and "Revoke all my tokens" on the profile page disconnects these clients too.

const CODE_SECONDS = 300;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export class OAuthError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
  }
}

// RFC 6749 error body, CORS-open (no cookies are involved) and never cached.
export const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, authorization", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
export function oauthJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store" } });
}
export function oauthRoute(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request) => {
    try {
      return oauthJson(await fn(req));
    } catch (e) {
      if (e instanceof OAuthError) return oauthJson({ error: e.code, error_description: e.message }, e.status);
      console.error(e);
      return oauthJson({ error: "server_error", error_description: "Something went wrong" }, 500);
    }
  };
}

export function authServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    scopes_supported: ["twiggy"],
  };
}

export type Client = { client_id: string; client_name: string; redirect_uris: string[] };

const redirectUris = (v: unknown): string[] => {
  const uris = Array.isArray(v) ? v.filter((u): u is string => typeof u === "string") : [];
  if (!uris.length || uris.length > 10 || !uris.every(validRedirectUri)) {
    throw new OAuthError("invalid_redirect_uri", "redirect_uris must be 1-10 https URLs (http only on localhost)");
  }
  return uris;
};
const clientName = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : fallback);

// Dynamic Client Registration (RFC 7591), still used by most MCP clients. Public clients only: PKCE replaces a secret.
export async function registerClient(input: Record<string, unknown>) {
  const uris = redirectUris(input.redirect_uris);
  const client: Client = { client_id: `cl_${randomBytes(16).toString("base64url")}`, client_name: clientName(input.client_name, "MCP client"), redirect_uris: uris };
  await q("INSERT INTO oauth_clients (id, name, redirect_uris) VALUES ($1, $2, $3)", [client.client_id, client.client_name, JSON.stringify(uris)]);
  return { ...client, token_endpoint_auth_method: "none", grant_types: ["authorization_code"], response_types: ["code"] };
}

// A client is either one we registered or, if its id is an https URL, the metadata document served at that URL.
export async function getClient(clientId: string): Promise<Client> {
  if (isMetadataDocumentUrl(clientId)) {
    const res = await fetch(clientId, { signal: AbortSignal.timeout(5000), redirect: "error", headers: { accept: "application/json" } })
      .catch(() => null);
    const text = res?.ok ? await res.text() : "";
    let doc: Record<string, unknown> = {};
    try { doc = text.length <= 20_000 ? JSON.parse(text) : {}; } catch { /* handled below */ }
    if (doc.client_id !== clientId) throw new OAuthError("invalid_client", "Couldn't read the client's metadata document");
    return { client_id: clientId, client_name: clientName(doc.client_name, new URL(clientId).hostname), redirect_uris: redirectUris(doc.redirect_uris) };
  }
  const [row] = await q<{ name: string; redirect_uris: string[] }>("SELECT name, redirect_uris FROM oauth_clients WHERE id = $1", [clientId]);
  if (!row) throw new OAuthError("invalid_client", "Unknown client_id");
  return { client_id: clientId, client_name: row.name, redirect_uris: row.redirect_uris };
}

export type AuthRequest = { client_id: string; redirect_uri: string; response_type: string; code_challenge: string; code_challenge_method: string; state?: string };

// Checks an /authorize request. Errors here are shown on the page, never sent to an unverified redirect_uri.
export async function checkAuthRequest(p: Partial<AuthRequest>): Promise<{ client: Client; req: AuthRequest }> {
  if (!p.client_id || !p.redirect_uri) throw new OAuthError("invalid_request", "client_id and redirect_uri are required");
  const client = await getClient(p.client_id);
  if (!client.redirect_uris.includes(p.redirect_uri)) throw new OAuthError("invalid_request", "redirect_uri is not registered for this client");
  if (p.response_type !== "code") throw new OAuthError("unsupported_response_type", "Only response_type=code is supported");
  if (!p.code_challenge || p.code_challenge_method !== "S256") throw new OAuthError("invalid_request", "PKCE with S256 is required");
  return { client, req: p as AuthRequest };
}

export function redirectWith(req: AuthRequest, params: Record<string, string>): string {
  const u = new URL(req.redirect_uri);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  if (req.state) u.searchParams.set("state", req.state);
  return u.toString();
}

// The user said Allow: a single-use code, bound to this client, redirect_uri and PKCE challenge, valid 5 minutes.
export async function createCode(userId: string, req: AuthRequest): Promise<string> {
  const code = randomBytes(32).toString("base64url");
  await q(
    `INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + interval '${CODE_SECONDS} seconds')`,
    [sha256(code), req.client_id, userId, req.redirect_uri, req.code_challenge],
  );
  return code;
}

// Token endpoint: code + PKCE verifier -> access token.
export async function exchangeCode(p: Record<string, string | undefined>) {
  if (p.grant_type !== "authorization_code") throw new OAuthError("unsupported_grant_type", "Only authorization_code is supported");
  if (!p.code || !p.code_verifier || !p.client_id || !p.redirect_uri) throw new OAuthError("invalid_request", "code, code_verifier, client_id and redirect_uri are required");
  // Deleting it is the single-use check: a second exchange of the same code finds nothing.
  const [row] = await q<{ client_id: string; user_id: string; redirect_uri: string; code_challenge: string; expired: boolean }>(
    "DELETE FROM oauth_codes WHERE code_hash = $1 RETURNING client_id, user_id, redirect_uri, code_challenge, expires_at < now() AS expired",
    [sha256(p.code)],
  );
  if (!row || row.expired || row.client_id !== p.client_id || row.redirect_uri !== p.redirect_uri || !pkceMatches(p.code_verifier, row.code_challenge)) {
    throw new OAuthError("invalid_grant", "The code is invalid, expired, already used, or doesn't match this client");
  }
  return { access_token: await issueToken(row.user_id, "mcp"), token_type: "Bearer", scope: "twiggy" };
}
