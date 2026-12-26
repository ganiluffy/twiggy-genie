import { test } from "node:test";
import assert from "node:assert/strict";
import { isMetadataDocumentUrl, pkceMatches, validRedirectUri } from "./oauth-rules.ts";

test("PKCE S256 matches the RFC 7636 example and rejects others", () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  assert.equal(pkceMatches(verifier, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"), true);
  assert.equal(pkceMatches(verifier, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cX"), false);
  assert.equal(pkceMatches("short", "anything"), false);
});

test("redirect URIs: https anywhere, http only on localhost", () => {
  assert.equal(validRedirectUri("https://claude.ai/api/mcp/auth_callback"), true);
  assert.equal(validRedirectUri("http://localhost:6274/oauth/callback"), true);
  assert.equal(validRedirectUri("http://127.0.0.1:33418/callback"), true);
  assert.equal(validRedirectUri("http://evil.example/callback"), false);
  assert.equal(validRedirectUri("https://a.example/cb#frag"), false);
  assert.equal(validRedirectUri("javascript:alert(1)"), false);
  assert.equal(validRedirectUri("not a url"), false);
});

test("client metadata document URLs must be public https URLs with a path", () => {
  assert.equal(isMetadataDocumentUrl("https://claude.ai/oauth/mcp-oauth-client-metadata"), true);
  assert.equal(isMetadataDocumentUrl("https://claude.ai/"), false);
  assert.equal(isMetadataDocumentUrl("http://claude.ai/client.json"), false);
  assert.equal(isMetadataDocumentUrl("https://localhost/client.json"), false);
  assert.equal(isMetadataDocumentUrl("https://10.0.0.5/client.json"), false);
  assert.equal(isMetadataDocumentUrl("cl_abc123"), false);
});
