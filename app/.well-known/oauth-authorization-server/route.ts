import { authServerMetadata, CORS, oauthJson } from "@/lib/oauth";

// RFC 8414: where to register, authorize and get tokens.
export function GET(req: Request) {
  return oauthJson(authServerMetadata(new URL(req.url).origin));
}
export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
