import { api } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { spendingSummary } from "@/lib/commerce";

export const GET = api(async (req) => spendingSummary(await requireUser(req)));
