import { createHash } from "node:crypto";

// Pure OAuth checks, kept apart from the database code so they can be unit-tested.

// Where an authorization code may be sent: https anywhere, plain http only on this machine (desktop apps, local tools).
export function validRedirectUri(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.hash || u.username || u.password) return false;
    return u.protocol === "https:" || (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname));
  } catch {
    return false;
  }
}

// PKCE S256 (RFC 7636): the client proves it started the flow by sending the verifier whose SHA-256 is the challenge.
export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  return createHash("sha256").update(verifier).digest("base64url") === challenge;
}

// A client_id that is an https URL is a Client ID Metadata Document (the 2026 MCP spec's replacement for registration).
// ponytail: blocks literal internal hosts only; a public DNS name that resolves inward isn't caught. Add a resolver check if this ever runs inside a private network.
export function isMetadataDocumentUrl(clientId: string): boolean {
  try {
    const u = new URL(clientId);
    return u.protocol === "https:" && u.pathname !== "/" && !u.hash
      && !/^(localhost|.*\.local|\d{1,3}(\.\d{1,3}){3}|\[.*\])$/i.test(u.hostname);
  } catch {
    return false;
  }
}
