import { api } from "@/lib/api";
import { tokenFromRequest, userFromToken } from "@/lib/auth";
import { browseDishes } from "@/lib/commerce";
import { BrowseInput } from "@/lib/schemas";

// Public read-only dish list for the website. Logged in, it is personalised (city, diet, allergens); logged out it
// shows a city's dishes so visitors can browse before signing up. Ordering still needs a login.
export const GET = api(async (req) => {
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const token = tokenFromRequest(req);
  return browseDishes(token ? await userFromToken(token) : null,
    BrowseInput.parse({ ...params, veg_only: params.veg_only === "1" || undefined, distinct: params.distinct === "1" || undefined }));
});
