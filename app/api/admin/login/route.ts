import { api, body } from "@/lib/api";
import { ADMIN_COOKIE, adminLogin, issueToken, sessionCookie } from "@/lib/auth";
import { LoginInput } from "@/lib/schemas";

// Admin sign-in: separate from customer login, gives an 8-hour 'admin' session in its own cookie.
export const POST = api(async (req) => {
  const { email, password } = LoginInput.parse(await body(req));
  const admin = await adminLogin(email, password);
  const token = await issueToken(admin.id, "admin");
  return Response.json({ admin: { email: admin.email, name: admin.name } }, { headers: { "Set-Cookie": sessionCookie(token, 8 * 3600, ADMIN_COOKIE) } });
});
