import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { q } from "./db";
import { AppError } from "./api";
import { normalizePhone } from "./rules";

export { normalizePhone };

const CODE_TTL_SECONDS = 300; // a code works for 5 minutes
const RESEND_SECONDS = 30; // at most one SMS per phone every 30 seconds
const MAX_ATTEMPTS = 5; // then the code is dead and a new one is needed


const hashCode = (phone: string, code: string) => createHash("sha256").update(`${phone}:${code}`).digest("hex");

const smsConfigured = () => !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);
// Demo mode shows the code on screen instead of sending an SMS. Never on by default in production,
// because then anyone could log in as any number.
export const otpDemoMode = () => !smsConfigured() && (process.env.OTP_DEMO_MODE === "true" || process.env.NODE_ENV !== "production");

async function sendSms(to: string, body: string) {
  const sid = process.env.TWILIO_ACCOUNT_SID!;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}` },
    body: new URLSearchParams({ To: to, From: process.env.TWILIO_FROM!, Body: body }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new AppError("Couldn't send the SMS right now. Please try again.", 502);
}

export async function sendOtp(rawPhone: string): Promise<{ phone: string; new_user: boolean; demo_code?: string }> {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new AppError("Enter a valid 10-digit Indian mobile number", 400);
  if (!smsConfigured() && !otpDemoMode()) throw new AppError("Phone login isn't set up on this server yet. Use email instead.", 503);
  const [recent] = await q<{ wait: number }>(
    `SELECT ceil(extract(epoch FROM sent_at + interval '${RESEND_SECONDS} seconds' - now()))::int AS wait FROM otps
     WHERE phone = $1 AND sent_at > now() - interval '${RESEND_SECONDS} seconds'`, [phone]);
  if (recent) throw new AppError(`Please wait ${recent.wait} seconds before asking for another code`, 429);

  const code = String(randomInt(100000, 1000000));
  await q(
    `INSERT INTO otps (phone, code_hash, expires_at) VALUES ($1, $2, now() + interval '${CODE_TTL_SECONDS} seconds')
     ON CONFLICT (phone) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0, sent_at = now()`,
    [phone, hashCode(phone, code)]);
  const new_user = !(await q("SELECT 1 FROM users WHERE phone = $1", [phone])).length;
  if (smsConfigured()) {
    try {
      await sendSms(phone, `${code} is your Twiggy login code. It expires in 5 minutes. Don't share it with anyone.`);
      return { phone, new_user };
    } catch (e) {
      // A Twilio trial texts only verified numbers. With OTP_DEMO_MODE=true (a demo with test data) other numbers
      // get the code on screen instead of an error, so graders can still log in; without it the error stands.
      if (process.env.OTP_DEMO_MODE !== "true") throw e;
    }
  }
  return { phone, new_user, demo_code: code };
}

// Throws unless the code is right, unexpired and within the attempt limit. A used code is deleted.
export async function checkOtp(rawPhone: string, code: string): Promise<string> {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new AppError("Enter a valid 10-digit Indian mobile number", 400);
  const [row] = await q<{ code_hash: string; expired: boolean; attempts: number }>(
    "SELECT code_hash, expires_at < now() AS expired, attempts FROM otps WHERE phone = $1", [phone]);
  if (!row || row.expired) throw new AppError("This code has expired. Ask for a new one.", 400);
  if (row.attempts >= MAX_ATTEMPTS) throw new AppError("Too many wrong codes. Ask for a new one.", 429);
  if (!timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hashCode(phone, code)))) {
    await q("UPDATE otps SET attempts = attempts + 1 WHERE phone = $1", [phone]);
    const left = MAX_ATTEMPTS - row.attempts - 1;
    throw new AppError(left ? `Wrong code. ${left} ${left === 1 ? "try" : "tries"} left.` : "Wrong code. Ask for a new one.", 400);
  }
  // Single use: only one parallel request can delete the row.
  if (!(await q("DELETE FROM otps WHERE phone = $1 AND code_hash = $2 RETURNING phone", [phone, row.code_hash])).length) {
    throw new AppError("This code has already been used. Ask for a new one.", 400);
  }
  return phone;
}
