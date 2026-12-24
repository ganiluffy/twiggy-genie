import { api, body } from "@/lib/api";
import { issueToken, loginUser, sessionCookie } from "@/lib/auth";
import { LoginInput } from "@/lib/schemas";

export const POST = api(async (req) => {
  const { email, password } = LoginInput.parse(await body(req));
  const user = await loginUser(email, password);
  const token = await issueToken(user.id, "session");
  return Response.json({ user, token }, { headers: { "Set-Cookie": sessionCookie(token) } });
});
