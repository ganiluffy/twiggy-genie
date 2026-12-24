import { api } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { previewOrder } from "@/lib/commerce";

export const POST = api(async (req) => previewOrder(await requireUser(req)));
