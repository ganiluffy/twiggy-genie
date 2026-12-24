import { api, body, AppError } from "@/lib/api";
import { createUser, getUserById, issueToken, sessionCookie } from "@/lib/auth";
import { q } from "@/lib/db";
import { checkOtp, normalizePhone } from "@/lib/otp";
import { OtpVerifyInput } from "@/lib/schemas";

// Logs in with a phone code. A number seen for the first time creates the account from the profile sent along.
export const POST = api(async (req) => {
  const { phone: raw, code, profile } = OtpVerifyInput.parse(await body(req));
  const [row] = await q<{ id: string }>("SELECT id FROM users WHERE phone = $1", [normalizePhone(raw)]);
  // Checked before the code is used up, so the user can still fix the form and retry with the same code.
  if (!row && !profile) throw new AppError("New number: add your city and diet to create the account", 400);
  const phone = await checkOtp(raw, code);
  const user = row ? await getUserById(row.id) : await createUser({ ...profile!, phone, passwordHash: null });
  const token = await issueToken(user.id, "session");
  return Response.json({ user, token }, { headers: { "Set-Cookie": sessionCookie(token) } });
});
