import { CORS, oauthRoute, registerClient } from "@/lib/oauth";

// Dynamic Client Registration (RFC 7591). Open by design: a client only gets a code after a logged-in user clicks Allow.
// ponytail: no rate limit on registrations; add one per IP if the table ever fills with junk.
export const POST = oauthRoute(async (req) => {
  const body = await req.json().catch(() => null);
  return registerClient(body && typeof body === "object" ? body : {});
});
export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
