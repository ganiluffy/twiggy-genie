import { api } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { trackOrder } from "@/lib/commerce";

export const GET = api(async (req, ctx: RouteContext<"/api/orders/[id]">) =>
  trackOrder(await requireUser(req), (await ctx.params).id));
