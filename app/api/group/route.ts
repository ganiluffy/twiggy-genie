import { api, body } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { startGroupOrder } from "@/lib/commerce";
import { GroupStartInput } from "@/lib/schemas";

// The signed-in host starts a group order and gets a share link.
export const POST = api(async (req) => {
  const user = await requireUser(req);
  const { restaurant_id } = GroupStartInput.parse(await body(req));
  return startGroupOrder(user, restaurant_id, new URL(req.url).origin);
});
