import { api, body } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { previewOrder } from "@/lib/commerce";
import { PreviewOrderInput } from "@/lib/schemas";

export const POST = api(async (req) => {
  const user = await requireUser(req);
  // An empty body is fine (cash on delivery, no tip).
  return previewOrder(user, PreviewOrderInput.parse(await body(req).catch(() => ({}))));
});
