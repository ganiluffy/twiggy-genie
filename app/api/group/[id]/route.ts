import { api } from "@/lib/api";
import { groupView } from "@/lib/commerce";

// Public: the link itself is the key. Shows the menu (only dishes that fit the host) and what's in the cart.
export const GET = api(async (_req, ctx: RouteContext<"/api/group/[id]">) => groupView((await ctx.params).id));
