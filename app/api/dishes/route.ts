import { api } from "@/lib/api";
import { tokenFromRequest, userFromToken } from "@/lib/auth";
import { browseDishes } from "@/lib/commerce";
import { BrowseInput } from "@/lib/schemas";

// Public read-only dish list for the website. Logged in, it is personalised (city, diet, allergens); logged out it
// shows the city asked for, or the one picked in the top bar (cookie), so visitors can browse before signing up. Ordering still needs a login.
export const GET = api(async (req) => {
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const token = tokenFromRequest(req);
  const city = params.city ?? req.headers.get("cookie")?.match(/(?:^|; )city=(\w+)/)?.[1];
  return browseDishes(token ? await userFromToken(token) : null,
    BrowseInput.parse({ ...params, city, veg_only: params.veg_only === "1" || undefined, distinct: params.distinct === "1" || undefined }));
});
