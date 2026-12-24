import { api, body } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { addToCart, updateCartItem, viewCart } from "@/lib/commerce";
import { AddToCartInput, UpdateCartInput } from "@/lib/schemas";

export const GET = api(async (req) => viewCart(await requireUser(req)));

export const POST = api(async (req) => addToCart(await requireUser(req), AddToCartInput.parse(await body(req))));

export const PATCH = api(async (req) => {
  const user = await requireUser(req);
  const { dish_id, quantity } = UpdateCartInput.parse(await body(req));
  return updateCartItem(user, dish_id, quantity);
});
