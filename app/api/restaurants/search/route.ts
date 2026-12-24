import { api, body } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { searchRestaurants } from "@/lib/commerce";
import { SearchInput } from "@/lib/schemas";

export const POST = api(async (req) => searchRestaurants(await requireUser(req), SearchInput.parse(await body(req))));
