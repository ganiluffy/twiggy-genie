import { api } from "@/lib/api";
import { revokeToken, sessionCookie, tokenFromRequest } from "@/lib/auth";

export const POST = api(async (req) => {
  const token = tokenFromRequest(req);
  if (token) await revokeToken(token);
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie("", 0) } });
});
