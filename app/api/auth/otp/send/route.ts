import { api, body } from "@/lib/api";
import { sendOtp } from "@/lib/otp";
import { OtpSendInput } from "@/lib/schemas";

export const POST = api(async (req) => sendOtp(OtpSendInput.parse(await body(req)).phone));
