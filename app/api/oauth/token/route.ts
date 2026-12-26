import { CORS, exchangeCode, oauthRoute } from "@/lib/oauth";

// Token endpoint. OAuth clients send a form body; JSON is accepted too.
export const POST = oauthRoute(async (req) => {
  const text = await req.text();
  const params = req.headers.get("content-type")?.includes("json")
    ? (JSON.parse(text || "{}") as Record<string, string>)
    : Object.fromEntries(new URLSearchParams(text));
  return exchangeCode(params);
});
export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
