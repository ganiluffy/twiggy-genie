import { api, body } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { previewOrder } from "@/lib/commerce";
import { PreviewOrderInput } from "@/lib/schemas";

export const POST = api(async (req) => {
  const user = await requireUser(req);
  // An empty body is fine (cash on delivery).
  const { payment_method } = PreviewOrderInput.parse(await body(req).catch(() => ({})));
  return previewOrder(user, payment_method);
});
