import { api } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { cancelOrder } from "@/lib/commerce";

export const POST = api(async (req, ctx: RouteContext<"/api/orders/[id]/cancel">) =>
  cancelOrder(await requireUser(req), (await ctx.params).id));
