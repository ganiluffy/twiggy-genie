import { requireUser, USER_COLS, type User } from "@/lib/auth";
import { q } from "@/lib/db";
import { api, AppError, body } from "@/lib/api";
import { CITY_CENTRE, distanceKm, normalizeAllergens } from "@/lib/rules";
import { ProfileUpdate } from "@/lib/schemas";

export const GET = api(async (req) => {
  const user = await requireUser(req);
  return { user };
});

export const PUT = api(async (req) => {
  const user = await requireUser(req);
  const p = ProfileUpdate.parse(await body(req));
  const city = p.city ?? user.city;
  // New city without coordinates -> use that city's centre as the delivery point.
  const [lat, lng] = p.lat !== undefined && p.lng !== undefined ? [p.lat, p.lng] : p.city ? CITY_CENTRE[city] : [user.lat, user.lng];
  // A shared location must be in the profile's city, or restaurants and ETAs would be for the wrong place.
  if (p.lat !== undefined && distanceKm(lat, lng, ...CITY_CENTRE[city]) > 60) {
    throw new AppError(`That location isn't in ${city}. Change your city in Profile first, or type the address.`, 422);
  }
  const rows = await q<User>(
    `UPDATE users SET name = $2, address = $3, city = $4, lat = $5, lng = $6, diet = $7, allergens = $8, budget = $9, monthly_budget = $10
     WHERE id = $1 RETURNING ${USER_COLS}`,
    [user.id, p.name ?? user.name, p.address ?? user.address, city, lat, lng, p.diet ?? user.diet,
      p.allergens ? normalizeAllergens(p.allergens) : user.allergens, p.budget ?? user.budget,
      p.monthly_budget === undefined ? user.monthly_budget : p.monthly_budget],
  );
  return { user: rows[0] };
});
