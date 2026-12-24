import { api, body } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { listOrders, placeOrder } from "@/lib/commerce";
import { PlaceOrderInput } from "@/lib/schemas";

export const GET = api(async (req) => listOrders(await requireUser(req)));

export const POST = api(async (req) => {
  const user = await requireUser(req);
  const { confirmation_id, extra_confirmation } = PlaceOrderInput.parse(await body(req));
  return placeOrder(user, confirmation_id, extra_confirmation);
});
