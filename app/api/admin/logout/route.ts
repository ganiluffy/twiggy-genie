import { api } from "@/lib/api";
import { ADMIN_COOKIE, revokeToken, sessionCookie, tokenFromRequest } from "@/lib/auth";

export const POST = api(async (req) => {
  const token = tokenFromRequest(req, ADMIN_COOKIE);
  if (token) await revokeToken(token);
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie("", 0, ADMIN_COOKIE) } });
});
