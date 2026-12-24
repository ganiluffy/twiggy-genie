import { api } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getMenu } from "@/lib/commerce";

export const GET = api(async (req, ctx: RouteContext<"/api/restaurants/[id]">) =>
  getMenu(await requireUser(req), (await ctx.params).id));
