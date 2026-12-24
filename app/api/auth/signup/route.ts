import { api, body, AppError } from "@/lib/api";
import { createUser, hashPassword, issueToken, sessionCookie } from "@/lib/auth";
import { q } from "@/lib/db";
import { SignupInput } from "@/lib/schemas";

export const POST = api(async (req) => {
  const { password, ...profile } = SignupInput.parse(await body(req));
  if ((await q("SELECT 1 FROM users WHERE email = $1", [profile.email.toLowerCase()])).length) {
    throw new AppError("An account with this email already exists", 409);
  }
  const user = await createUser({ ...profile, passwordHash: hashPassword(password) });
  const token = await issueToken(user.id, "session");
  return Response.json({ user, token }, { status: 201, headers: { "Set-Cookie": sessionCookie(token) } });
});
