import { api } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { adminOverview } from "@/lib/commerce";

export const GET = api(async (req) => {
  await requireAdmin(req);
  return adminOverview();
});
