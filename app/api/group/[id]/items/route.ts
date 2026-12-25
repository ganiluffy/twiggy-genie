import { api, body } from "@/lib/api";
import { groupAdd } from "@/lib/commerce";
import { GroupAddInput } from "@/lib/schemas";

// Public: a friend with the link adds a dish to the host's cart, under the host's diet and allergen rules.
export const POST = api(async (req, ctx: RouteContext<"/api/group/[id]/items">) => {
  const { name, dish_id, quantity } = GroupAddInput.parse(await body(req));
  return groupAdd((await ctx.params).id, name, dish_id, quantity);
});
