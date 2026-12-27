import { createHash, randomBytes } from "node:crypto";
import type { z } from "zod";
import { q } from "./db";
import { AppError } from "./api";
import { billText } from "./bill";
import { getUserById, type User } from "./auth";
import { AddToCartInput, PAYMENT_METHODS, PreviewOrderInput, type AddToCart, type BrowseFilters, type SearchFilters, type SimilarFilters } from "./schemas";
import {
  canCancel, cleanDescription, dishSimilarity, dishViolations, distanceKm, extraConfirmationReasons, istMonthStart,
  normalizeAllergens, ORDER_STAGES, orderClock, strictestDiet, summarizeSpending, travelMinutes, type Diet,
  riderPosition, type StageAt,
} from "./rules";

const PREVIEW_TTL_SECONDS = 300; // a confirmation id is valid for 5 minutes
export const SIM_SECONDS_PER_MINUTE = Number(process.env.SIM_SECONDS_PER_MINUTE ?? 10);

type DishRow = {
  id: string; restaurant_id: string; name: string; veg_type: "veg" | "egg" | "nonveg"; jain_friendly: boolean;
  spice_level: number; allergens: string[]; price: number; prep_minutes: number; rating: number;
  sold_out_at: Date | null; removed_at: Date | null; stock: number | null;
};
type RestaurantRow = {
  id: string; name: string; city: string; cuisine: string; description: string; lat: number; lng: number;
  rating: number; open_hours: string; is_open: boolean; manual_orders: boolean | null; delay_minutes: number | null;
};

// Dishes the restaurant can sell right now. Staff mark dishes sold out, set stock or remove them in the admin panel.
const SELLABLE = "d.sold_out_at IS NULL AND d.removed_at IS NULL AND (d.stock IS NULL OR d.stock > 0)";
const canSell = (d: DishRow, qty: number) => !d.sold_out_at && !d.removed_at && (d.stock === null || d.stock >= qty);

// Profile constraints, optionally made stricter (never looser) by the current request.
function constraintsFor(user: User, diet?: Diet | null, extraAllergens: string[] = []) {
  return { diet: strictestDiet(user.diet, diet), avoid: normalizeAllergens([...user.allergens, ...extraAllergens]) };
}

// minutes = travel plus the extra delay a busy kitchen has set, so every ETA the customer sees includes it.
function travelFor(user: User, r: { lat: number; lng: number; delay_minutes: number | null }) {
  const km = distanceKm(user.lat, user.lng, r.lat, r.lng);
  return { km: Math.round(km * 10) / 10, minutes: travelMinutes(km) + (r.delay_minutes ?? 0) };
}

function restaurantOut(user: User, r: RestaurantRow) {
  return {
    id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, rating: r.rating, is_open: r.is_open,
    open_hours: r.open_hours, lat: r.lat, lng: r.lng, distance_km: travelFor(user, r).km, ...cleanDescription(r.description),
  };
}

function dishOut(d: DishRow, travel: number) {
  return {
    id: d.id, name: d.name, veg_type: d.veg_type, jain_friendly: d.jain_friendly, spice_level: d.spice_level,
    allergens: d.allergens, price: d.price, prep_minutes: d.prep_minutes, rating: d.rating, eta_minutes: d.prep_minutes + travel,
  };
}

// ---------- Search and menus ----------

export async function searchRestaurants(user: User, f: SearchFilters) {
  const { diet, avoid } = constraintsFor(user, f.diet, f.avoid_allergens);
  // ~500 dishes per city: load them once and filter in code, so every rule lives in one readable place.
  const rows = await q<DishRow & { r: RestaurantRow }>(
    `SELECT d.*, to_jsonb(r) AS r FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
     WHERE r.city = $1 AND r.is_open AND ${SELLABLE}`,
    [user.city],
  );
  const words = (f.query ?? "").toLowerCase().split(/\s+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
  const groups = new Map<string, { r: RestaurantRow; dishes: ReturnType<typeof dishOut>[] }>();
  let total = 0;
  let closest: { d: (typeof rows)[number]; travel: number; rank: number } | null = null;

  for (const d of rows) {
    if (dishViolations(d, diet, avoid).length) continue; // guardrail: unsafe dishes are never offered
    const travel = travelFor(user, d.r).minutes;
    const eta = d.prep_minutes + travel;
    const haystack = `${d.name} ${d.r.cuisine} ${d.r.name}`.toLowerCase();
    const fits = !(words.some((w) => !haystack.includes(w))
      || (f.cuisine && d.r.cuisine.toLowerCase() !== f.cuisine.toLowerCase())
      || (f.min_rating !== undefined && d.r.rating < f.min_rating)
      || (f.max_eta_minutes !== undefined && eta > f.max_eta_minutes)
      || (f.min_spice !== undefined && d.spice_level < f.min_spice)
      || (f.max_spice !== undefined && d.spice_level > f.max_spice));
    // The closest safe dish: matches everything but the price, else shares the most words ("chicken biryani" -> Butter Chicken); then the
    // cheapest if the user gave a price, else the best rated, like the results below.
    const rank = fits ? 99 : words.filter((w) => haystack.includes(w)).length;
    const better = closest && (f.max_price !== undefined ? d.price < closest.d.price : d.rating > closest.d.rating);
    if (!closest || rank > closest.rank || (rank === closest.rank && better)) closest = { d, travel, rank };
    if (!fits || (f.max_price !== undefined && d.price > f.max_price)) continue;
    total++;
    const g = groups.get(d.r.id) ?? { r: d.r, dishes: [] };
    g.dishes.push(dishOut(d, travel));
    groups.set(d.r.id, g);
  }

  const results = [...groups.values()]
    .sort((a, b) => b.r.rating - a.r.rating)
    .slice(0, f.limit)
    .map((g) => ({ ...restaurantOut(user, g.r), dishes: g.dishes.sort((a, b) => b.rating - a.rating).slice(0, 4) }));
  // Nothing matched: name the closest safe dish, so an assistant can offer it instead of guessing or asking open questions.
  const closest_option = !total && closest ? { ...dishOut(closest.d, closest.travel), restaurant: closest.d.r.name } : undefined;
  return { constraints: { city: user.city, diet, avoid_allergens: avoid }, total_matching_dishes: total, results, closest_option };
}

// The website's Explore grid and the home page's popular dishes: a flat, filterable list of real dishes.
// Logged in: the user's city, and only dishes they can eat (same guardrail as search). Logged out: any city, all dishes.
export async function browseDishes(user: User | null, f: BrowseFilters) {
  const city = user?.city ?? f.city;
  const { diet, avoid } = user ? constraintsFor(user) : { diet: null, avoid: [] as string[] };
  const rows = await q<DishRow & { r: RestaurantRow }>(
    `SELECT d.*, to_jsonb(r) AS r FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.city = $1 AND r.is_open AND ${SELLABLE}`, [city]);
  const words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
  const seen = new Set<string>();
  const dishes = rows
    .filter((d) => {
      const hay = `${d.name} ${d.r.cuisine} ${d.r.name}`.toLowerCase();
      if (words.some((w) => !hay.includes(w))) return false;
      if (f.cuisine && d.r.cuisine !== f.cuisine) return false;
      if (f.veg_only && d.veg_type !== "veg") return false;
      return !diet || dishViolations(d, diet, avoid).length === 0;
    })
    .map((d) => ({ ...dishOut(d, user ? travelFor(user, d.r).minutes : 0), cuisine: d.r.cuisine, restaurant_id: d.r.id, restaurant_name: d.r.name, restaurant_rating: d.r.rating }))
    .sort(f.sort === "price_asc" ? (a, b) => a.price - b.price : f.sort === "price_desc" ? (a, b) => b.price - a.price
      : f.sort === "fastest" ? (a, b) => a.prep_minutes - b.prep_minutes : (a, b) => b.rating - a.rating)
    // "Popular": one card per dish, so the grid isn't eight sizes of the same dosa.
    .filter((d) => !f.distinct || (k => !seen.has(k) && !!seen.add(k))(d.name.replace(/(\s*\([^)]*\))+\s*$/, "")));
  return { city, personalised: !!user, total: dishes.length, dishes: dishes.slice(0, f.limit) };
}

export async function getMenu(user: User, restaurantId: string) {
  const [r] = await q<RestaurantRow>("SELECT * FROM restaurants WHERE id = $1", [restaurantId.trim().toUpperCase()]);
  if (!r) throw new AppError(`No restaurant with id ${restaurantId}`, 404);
  const dishes = await q<DishRow>(`SELECT * FROM dishes d WHERE restaurant_id = $1 AND ${SELLABLE} ORDER BY id`, [r.id]);
  const { diet, avoid } = constraintsFor(user);
  const travel = travelFor(user, r).minutes;
  return {
    restaurant: restaurantOut(user, r),
    dishes: dishes.map((d) => {
      const blocked_reasons = dishViolations(d, diet, avoid);
      return { ...dishOut(d, travel), allowed: blocked_reasons.length === 0, blocked_reasons };
    }),
  };
}

// ---------- Cart ----------

async function cartRows(userId: string) {
  return q<DishRow & { qty: number; added_by: string[]; r: RestaurantRow }>(
    `SELECT d.*, c.qty, c.added_by, to_jsonb(r) AS r FROM cart_items c
     JOIN dishes d ON d.id = c.dish_id JOIN restaurants r ON r.id = d.restaurant_id
     WHERE c.user_id = $1 ORDER BY c.added_at, d.id`,
    [userId],
  );
}

const soldOutMessage = (d: DishRow) => d.stock ? `Only ${d.stock} × ${d.name} left` : `${d.name} is sold out`;

export async function viewCart(user: User) {
  const rows = await cartRows(user.id);
  if (!rows.length) return { restaurant: null, items: [], total: 0, budget: user.budget, eta_minutes: null, warnings: [] };
  const r = rows[0].r; // a cart only ever holds one restaurant (enforced in addToCart)
  const items = rows.map((d) => ({
    dish_id: d.id, name: d.name, qty: d.qty, price: d.price, line_total: d.qty * d.price,
    veg_type: d.veg_type, jain_friendly: d.jain_friendly, spice_level: d.spice_level, allergens: d.allergens,
    added_by: d.added_by, // friends who added this dish through a group order link
  }));
  const total = items.reduce((s, i) => s + i.line_total, 0);
  const { diet, avoid } = constraintsFor(user);
  const warnings = [
    ...(r.is_open ? [] : [`${r.name} is closed and cannot take orders`]),
    ...(r.city === user.city ? [] : [`${r.name} is in ${r.city} and can't deliver to ${user.city}. Start a new cart`]), // city changed after adding
    ...rows.filter((d) => !canSell(d, d.qty)).map(soldOutMessage),
    ...(await confirmReasons(user, total)),
    ...rows.flatMap((d) => dishViolations(d, diet, avoid).map((v) => `${d.name} ${v}`)), // e.g. profile changed after adding
  ];
  const eta = Math.max(...rows.map((d) => d.prep_minutes)) + travelFor(user, r).minutes;
  return { restaurant: { id: r.id, name: r.name, city: r.city, is_open: r.is_open }, items, total, budget: user.budget, eta_minutes: eta, warnings };
}

async function safeAlternatives(restaurantId: string, diet: Diet, avoid: string[], spice: number) {
  const dishes = await q<DishRow>(`SELECT * FROM dishes d WHERE restaurant_id = $1 AND ${SELLABLE}`, [restaurantId]);
  return dishes
    .filter((d) => dishViolations(d, diet, avoid).length === 0)
    .sort((a, b) => Math.abs(a.spice_level - spice) - Math.abs(b.spice_level - spice) || b.rating - a.rating)
    .slice(0, 3)
    .map((d) => ({ id: d.id, name: d.name, price: d.price, spice_level: d.spice_level, veg_type: d.veg_type, allergens: d.allergens }));
}

export async function addToCart(user: User, input: AddToCart) {
  const [d] = await q<DishRow & { r: RestaurantRow }>(
    "SELECT d.*, to_jsonb(r) AS r FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE d.id = $1",
    [input.dish_id.trim().toUpperCase()],
  );
  if (!d) throw new AppError(`No dish with id ${input.dish_id}`, 404);
  if (d.r.city !== user.city) throw new AppError(`${d.r.name} is in ${d.r.city}; we can only deliver from restaurants in ${user.city}.`, 422);
  if (!d.r.is_open) throw new AppError(`${d.r.name} is closed right now and can't take orders.`, 409);
  if (!canSell(d, 1)) throw new AppError(`${d.name} is sold out right now.`, 409);

  // Guardrail: allergen and diet checks happen here in code, whatever the model asked for.
  const { diet, avoid } = constraintsFor(user, input.diet, input.avoid_allergens);
  const violations = dishViolations(d, diet, avoid);
  if (violations.length) {
    throw new AppError(`Blocked: ${d.name} ${violations.join(" and ")}. It was not added.`, 422, {
      blocked: true, reasons: violations, safe_alternatives: await safeAlternatives(d.restaurant_id, diet, avoid, d.spice_level),
    });
  }

  const other = await q(
    "SELECT 1 FROM cart_items c JOIN dishes d ON d.id = c.dish_id WHERE c.user_id = $1 AND d.restaurant_id <> $2 LIMIT 1",
    [user.id, d.restaurant_id],
  );
  if (other.length) {
    if (!input.replace_cart) {
      throw new AppError("Your cart has items from another restaurant. Ask the user, then call again with replace_cart=true to start a new cart.", 409);
    }
    await q("DELETE FROM cart_items WHERE user_id = $1", [user.id]);
  }
  await q(
    `INSERT INTO cart_items (user_id, dish_id, qty) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, dish_id) DO UPDATE SET qty = LEAST(cart_items.qty + EXCLUDED.qty, 50)`,
    [user.id, d.id, input.quantity],
  );
  return viewCart(user);
}

export async function updateCartItem(user: User, dishId: string, quantity: number) {
  const id = dishId.trim().toUpperCase();
  const rows = quantity === 0
    ? await q("DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2 RETURNING dish_id", [user.id, id])
    : await q("UPDATE cart_items SET qty = $3 WHERE user_id = $1 AND dish_id = $2 RETURNING dish_id", [user.id, id, quantity]);
  if (!rows.length) throw new AppError(`${dishId} is not in your cart`, 404);
  return viewCart(user);
}

// ---------- Confirmation flow ----------

// What the user already spent this IST month (cancelled orders don't count).
async function spentThisMonth(userId: string): Promise<number> {
  const [r] = await q<{ spent: number }>(
    "SELECT coalesce(sum(total), 0)::int AS spent FROM orders WHERE user_id = $1 AND cancelled_at IS NULL AND placed_at >= $2",
    [userId, istMonthStart(new Date())],
  );
  return r.spent;
}

// Reasons a total needs a second yes: above ₹2,000, above the order budget, or past the monthly budget.
async function confirmReasons(user: User, total: number): Promise<string[]> {
  const month = user.monthly_budget ? { spent: await spentThisMonth(user.id), budget: user.monthly_budget } : undefined;
  return extraConfirmationReasons(total, user.budget, month);
}

// Fingerprint of exactly what the user saw: if anything changes after the preview, the id stops working.
function cartHash(items: { dish_id: string; qty: number; price: number }[]): string {
  const key = items.map((i) => `${i.dish_id}x${i.qty}@${i.price}`).sort().join("|");
  return createHash("sha256").update(key).digest("hex");
}

const PAYMENT_LABELS: Record<string, string> = PAYMENT_METHODS;

async function assertCanSell(user: User) {
  const gone = (await cartRows(user.id)).filter((d) => !canSell(d, d.qty));
  if (gone.length) throw new AppError(`${gone.map(soldOutMessage).join(", ")}. Change the cart first.`, 409);
}

// The payment method and tip are part of the bill. Not said yet = cash and no tip, and ask_user tells the assistant to
// ask, so a plain "yes" to the bill is always enough to order.
export async function previewOrder(user: User, choice: z.infer<typeof PreviewOrderInput> = {}) {
  const paymentMethod = choice.payment_method ?? "cash", tip = choice.tip ?? 0;
  const cart = await viewCart(user);
  if (!cart.restaurant) throw new AppError("Your cart is empty. Add dishes first.", 409);
  if (!cart.restaurant.is_open) throw new AppError(`${cart.restaurant.name} is closed and cannot take orders.`, 409);
  if (cart.restaurant.city !== user.city) throw new AppError(`${cart.restaurant.name} is in ${cart.restaurant.city} and can't deliver to ${user.city}. Start a new cart with a restaurant in ${user.city}.`, 422);
  await assertCanSell(user);
  const { diet, avoid } = constraintsFor(user);
  const unsafe = cart.items.filter((i) => dishViolations(i, diet, avoid).length);
  if (unsafe.length) throw new AppError(`Remove these first, they break your diet or allergens: ${unsafe.map((i) => i.name).join(", ")}`, 422);

  const toPay = cart.total + tip;
  const reasons = await confirmReasons(user, toPay);
  const questions = [
    choice.payment_method === undefined && "How would you like to pay on delivery: cash, UPI or card?",
    choice.tip === undefined && "Would you like to add a tip for the rider (₹20, ₹30, ₹50 or none)?",
  ].filter(Boolean).join(" ");
  const asIs = `${paymentMethod === "upi" ? "UPI" : paymentMethod} and ${tip ? `a ₹${tip} tip` : "no tip"}`;
  const id = `cnf_${randomBytes(12).toString("base64url")}`;
  const [p] = await q<{ expires_at: Date }>(
    `INSERT INTO previews (id, user_id, cart_hash, total, needs_extra_confirmation, expires_at, deliver_to, payment_method, tip)
     VALUES ($1, $2, $3, $4, $5, now() + make_interval(secs => $6), $7, $8, $9) RETURNING expires_at`,
    [id, user.id, cartHash(cart.items), cart.total, reasons.length > 0, PREVIEW_TTL_SECONDS, deliveryAddress(user), paymentMethod, tip],
  );
  return {
    ...cart,
    confirmation_id: id,
    expires_at: new Date(p.expires_at).toISOString(),
    deliver_to: deliveryAddress(user),
    payment_method: paymentMethod,
    payment_label: PAYMENT_LABELS[paymentMethod],
    tip,
    amount_to_pay: toPay,
    restaurant_name: cart.restaurant.name, restaurant_city: cart.restaurant.city, customer_name: user.name || null, payment_status: "not_ordered" as const,
    bill: billText({
      restaurant_name: cart.restaurant.name, restaurant_city: cart.restaurant.city, customer_name: user.name, items: cart.items, total: cart.total, tip,
      deliver_to: deliveryAddress(user), payment_label: PAYMENT_LABELS[paymentMethod], payment_status: "not_ordered", eta_minutes: cart.eta_minutes,
    }),
    ask_user: questions ? `${questions} Or just say yes for ${asIs}.` : null,
    needs_extra_confirmation: reasons.length > 0,
    extra_confirmation_reasons: reasons,
    next_step: `Show the bill to the user${questions ? ` and ask: "${questions}" If they pick something other than ${asIs}, call preview_order again with payment_method and tip and show the new bill. A plain yes means this bill as it is` : ""}. ${reasons.length
      ? "Get an explicit yes, then confirm the amount a second time before place_order with extra_confirmation=true."
      : "Wait for an explicit yes before calling place_order."}`,
  };
}

function deliveryAddress(user: User): string {
  return user.address ? `${user.address}, ${user.city}` : `${user.city} (city centre)`;
}

export async function placeOrder(user: User, confirmationId: string, extraConfirmation: boolean) {
  const [p] = await q<{ cart_hash: string; total: number; needs_extra_confirmation: boolean; used_at: Date | null; expired: boolean; deliver_to: string | null; payment_method: string; tip: number }>(
    "SELECT cart_hash, total, needs_extra_confirmation, used_at, expires_at < now() AS expired, deliver_to, payment_method, tip FROM previews WHERE id = $1 AND user_id = $2",
    [confirmationId, user.id],
  );
  if (!p) throw new AppError("Unknown confirmation_id. Call preview_order, show it to the user, and use the id it returns.", 403);
  if (p.used_at) throw new AppError("This confirmation_id was already used. Call preview_order again.", 409);
  if (p.expired) throw new AppError("This confirmation_id has expired. Call preview_order again and re-confirm with the user.", 410);

  const cart = await viewCart(user);
  if (!cart.restaurant || cartHash(cart.items) !== p.cart_hash) {
    throw new AppError("The cart changed after the preview. Call preview_order again and re-confirm with the user.", 409);
  }
  if (!cart.restaurant.is_open) throw new AppError(`${cart.restaurant.name} is closed and cannot take orders.`, 409);
  await assertCanSell(user);
  // The address is part of what the user confirmed: if it changed since the bill, they confirm again.
  if (p.deliver_to && p.deliver_to !== deliveryAddress(user)) {
    throw new AppError("The delivery address changed after the preview. Call preview_order again and re-confirm with the user.", 409);
  }
  if (p.needs_extra_confirmation && !extraConfirmation) {
    const reasons = await confirmReasons(user, p.total + p.tip);
    throw new AppError(
      `Needs a second confirmation (${reasons.join("; ")}). Ask the user to confirm ₹${p.total + p.tip} explicitly, then call place_order again with extra_confirmation=true.`,
      428, { extra_confirmation_reasons: reasons },
    );
  }

  // Atomically consume the id: two parallel calls can never both place an order.
  const claimed = await q(
    "UPDATE previews SET used_at = now() WHERE id = $1 AND user_id = $2 AND used_at IS NULL AND expires_at > now() RETURNING id",
    [confirmationId, user.id],
  );
  if (!claimed.length) throw new AppError("This confirmation_id is no longer valid. Call preview_order again.", 409);

  const rows = await cartRows(user.id);
  const orderId = `ORD-${randomBytes(5).toString("hex").toUpperCase()}`;
  const r = rows[0].r;
  // One statement, so the order and the stock change happen together or not at all. If two people buy the last one at
  // the same moment, the second would take stock below 0, the CHECK on dishes.stock fails and no order is created.
  await q(
    `WITH taken AS (
       UPDATE dishes d SET stock = d.stock - i.qty FROM jsonb_to_recordset($4::jsonb) AS i(dish_id text, qty int)
       WHERE d.id = i.dish_id AND d.stock IS NOT NULL
     )
     INSERT INTO orders (id, user_id, restaurant_id, items, total, prep_minutes, travel_minutes, address, payment_method, lat, lng, stage_at, tip)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13)`,
    [
      orderId, user.id, cart.restaurant.id,
      JSON.stringify(cart.items.map(({ dish_id, name, qty, price }) => ({ dish_id, name, qty, price }))),
      cart.total, Math.max(...rows.map((d) => d.prep_minutes)) + (r.delay_minutes ?? 0),
      travelFor(user, { ...r, delay_minutes: 0 }).minutes, deliveryAddress(user), p.payment_method, user.lat, user.lng,
      r.manual_orders ? "{}" : null, // manual: the order waits for staff to accept it
      p.tip,
    ],
  ).catch((e: { code?: string }) => {
    if (e.code === "23514") throw new AppError("Someone just bought the last one of a dish in your cart. Check the cart and call preview_order again.", 409);
    throw e;
  });
  await q("DELETE FROM cart_items WHERE user_id = $1", [user.id]);
  await q("UPDATE group_orders SET closed_at = now() WHERE host_id = $1 AND closed_at IS NULL", [user.id]);
  return trackOrder(user, orderId);
}

// ---------- Group orders (bonus) ----------
// The host shares a link; friends add dishes from one restaurant straight into the host's cart.
// Every add goes through addToCart as the host, so the host's diet and allergens apply to the whole order,
// and the host still previews and says yes. A friend's add after the preview changes the cart hash,
// so the old confirmation_id stops working and the host must re-confirm.

const GROUP_TTL_HOURS = 2;
const GROUP_MAX_ITEMS = 30;

export async function startGroupOrder(user: User, restaurantId: string | undefined, origin: string) {
  const cart = await viewCart(user);
  const rid = (restaurantId ?? cart.restaurant?.id ?? "").trim().toUpperCase();
  if (!rid) throw new AppError("Pick a restaurant first: pass restaurant_id, or add a dish to the cart.", 422);
  if (cart.restaurant && cart.restaurant.id !== rid) {
    throw new AppError(`The cart has dishes from ${cart.restaurant.name}. Start the group order there, or empty the cart first.`, 409);
  }
  const [r] = await q<RestaurantRow>("SELECT * FROM restaurants WHERE id = $1", [rid]);
  if (!r) throw new AppError(`No restaurant with id ${rid}`, 404);
  if (r.city !== user.city) throw new AppError(`${r.name} is in ${r.city}; we can only deliver from restaurants in ${user.city}.`, 422);
  if (!r.is_open) throw new AppError(`${r.name} is closed right now and can't take orders.`, 409);

  await q("UPDATE group_orders SET closed_at = now() WHERE host_id = $1 AND closed_at IS NULL", [user.id]); // one open link per host
  const id = `grp_${randomBytes(12).toString("base64url")}`; // unguessable: the link is the only key
  const [g] = await q<{ expires_at: Date }>(
    "INSERT INTO group_orders (id, host_id, restaurant_id, expires_at) VALUES ($1, $2, $3, now() + make_interval(hours => $4)) RETURNING expires_at",
    [id, user.id, r.id, GROUP_TTL_HOURS],
  );
  const { diet, avoid } = constraintsFor(user);
  return {
    group_id: id,
    share_url: `${origin}/group/${id}`,
    restaurant: { id: r.id, name: r.name },
    expires_at: new Date(g.expires_at).toISOString(),
    rules: { diet, avoid_allergens: avoid },
    next_step: "Give the user the share_url. Friends add dishes into this cart; the host's diet and allergens apply to everything. When they are done, call view_cart, then preview_order and wait for the host's yes as usual.",
  };
}

async function openGroup(groupId: string) {
  const [g] = await q<{ host_id: string; restaurant_id: string; expires_at: Date; ended: boolean }>(
    "SELECT host_id, restaurant_id, expires_at, (closed_at IS NOT NULL OR expires_at < now()) AS ended FROM group_orders WHERE id = $1",
    [groupId],
  );
  if (!g) throw new AppError("This group order link doesn't exist.", 404);
  if (g.ended) throw new AppError("This group order has ended: it was ordered, replaced by a new link, or is more than 2 hours old.", 410);
  return { g, host: await getUserById(g.host_id) };
}

// Public view for anyone with the link: no address, email, phone or budget of the host.
export async function groupView(groupId: string) {
  const { g, host } = await openGroup(groupId);
  const [menu, cart] = await Promise.all([getMenu(host, g.restaurant_id), viewCart(host)]);
  const same = cart.restaurant?.id === g.restaurant_id;
  const { diet, avoid } = constraintsFor(host);
  return {
    host: host.name.split(" ")[0] || "Your friend",
    restaurant: { id: menu.restaurant.id, name: menu.restaurant.name, cuisine: menu.restaurant.cuisine, rating: menu.restaurant.rating, is_open: menu.restaurant.is_open },
    rules: { diet, avoid_allergens: avoid },
    expires_at: new Date(g.expires_at).toISOString(),
    // Only dishes that fit the host's diet and allergens are offered.
    dishes: menu.dishes.filter((d) => d.allowed).map(({ id, name, veg_type, spice_level, price, rating }) => ({ id, name, veg_type, spice_level, price, rating })),
    items: same ? cart.items.map(({ dish_id, name, qty, line_total, added_by }) => ({ dish_id, name, qty, line_total, added_by })) : [],
    total: same ? cart.total : 0,
  };
}

export async function groupAdd(groupId: string, name: string, dishId: string, quantity: number) {
  const { g, host } = await openGroup(groupId);
  const id = dishId.trim().toUpperCase();
  const [d] = await q<{ restaurant_id: string }>("SELECT restaurant_id FROM dishes WHERE id = $1", [id]);
  if (!d || d.restaurant_id !== g.restaurant_id) throw new AppError("That dish isn't on this group order's menu.", 422);
  const cart = await viewCart(host);
  if (cart.restaurant && cart.restaurant.id !== g.restaurant_id) throw new AppError("The host switched to another restaurant, so this group order has ended.", 409);
  if (cart.items.reduce((s, i) => s + i.qty, 0) + quantity > GROUP_MAX_ITEMS) throw new AppError(`This group order is full (${GROUP_MAX_ITEMS} items).`, 422);

  await addToCart(host, AddToCartInput.parse({ dish_id: id, quantity })); // same diet, allergen, city and open checks as the host's own adds
  await q(
    "UPDATE cart_items SET added_by = array_append(added_by, $3) WHERE user_id = $1 AND dish_id = $2 AND NOT ($3 = ANY(added_by))",
    [host.id, id, name],
  );
  return groupView(groupId);
}

// ---------- Orders ----------

export type OrderRow = {
  id: string; restaurant_id: string; restaurant_name: string; restaurant_city: string; customer_name: string | null; items: { dish_id: string; name: string; qty: number; price: number }[];
  total: number; prep_minutes: number; travel_minutes: number; address: string; payment_method: keyof typeof PAYMENT_METHODS; placed_at: Date; cancelled_at: Date | null;
  tip: number; paid_at: Date | null; lat: number | null; lng: number | null; restaurant_lat: number; restaurant_lng: number; stage_at: StageAt | null;
};

export function orderOut(o: OrderRow) {
  const placed = new Date(o.placed_at).getTime();
  const { times, step } = orderClock(placed, o.prep_minutes, o.travel_minutes, o.stage_at, Date.now(), SIM_SECONDS_PER_MINUTE);
  const status = o.cancelled_at ? "CANCELLED" as const : ORDER_STAGES[step];
  const at = (i: number) => new Date(times[i]).toISOString();
  // Live map data: restaurant -> customer, and the (simulated) rider between them while out for delivery.
  const shop = { lat: o.restaurant_lat, lng: o.restaurant_lng };
  const home = o.lat != null && o.lng != null ? { lat: o.lat, lng: o.lng } : null;
  const leaves = times[3], arrives = times[4];
  const pos = home && status === "OUT_FOR_DELIVERY" ? riderPosition(shop, home, leaves, arrives, Date.now()) : null;
  const facts = {
    order_id: o.id, restaurant_name: o.restaurant_name, restaurant_city: o.restaurant_city, customer_name: o.customer_name || null, items: o.items,
    total: o.total, tip: o.tip, deliver_to: o.address, payment_label: PAYMENT_LABELS[o.payment_method], placed_at: new Date(placed).toISOString(),
    payment_status: o.cancelled_at ? "cancelled" as const : o.paid_at ? "paid" as const : "to_pay" as const,
  };
  return {
    ...facts, bill: billText(facts), status, restaurant_id: o.restaurant_id, amount_to_pay: o.total + o.tip,
    payment_method: o.payment_method, eta_minutes: o.prep_minutes + o.travel_minutes,
    estimated_delivery_at: at(4), can_cancel: canCancel(status),
    timeline: ORDER_STAGES.map((s, i) => ({ status: s, at: at(i) })),
    route: home ? { restaurant: shop, deliver_to: home } : null,
    rider: pos && home ? {
      lat: pos.lat, lng: pos.lng,
      km_away: Math.round(distanceKm(pos.lat, pos.lng, home.lat, home.lng) * 10) / 10,
      minutes_away: Math.max(1, Math.ceil((arrives - Date.now()) / 1000 / SIM_SECONDS_PER_MINUTE)),
    } : null,
  };
}

export const ORDER_SELECT = "SELECT o.*, r.name AS restaurant_name, r.city AS restaurant_city, (SELECT name FROM users WHERE id = o.user_id) AS customer_name, r.lat AS restaurant_lat, r.lng AS restaurant_lng FROM orders o JOIN restaurants r ON r.id = o.restaurant_id";

export async function trackOrder(user: User, orderId?: string) {
  const [o] = orderId
    ? await q<OrderRow>(`${ORDER_SELECT} WHERE o.user_id = $1 AND o.id = $2`, [user.id, orderId.trim().toUpperCase()])
    : await q<OrderRow>(`${ORDER_SELECT} WHERE o.user_id = $1 ORDER BY o.placed_at DESC LIMIT 1`, [user.id]);
  if (!o) throw new AppError(orderId ? `No order ${orderId} found for you` : "You have no orders yet", 404);
  return orderOut(o);
}

export async function listOrders(user: User) {
  const rows = await q<OrderRow>(`${ORDER_SELECT} WHERE o.user_id = $1 ORDER BY o.placed_at DESC LIMIT 50`, [user.id]);
  return { orders: rows.map(orderOut) };
}

// Second half of a cancel statement: puts the cancelled order's dishes back into stock (dishes without a count are skipped).
export const RESTOCK = `restocked AS (
  UPDATE dishes d SET stock = d.stock + i.qty FROM changed, jsonb_to_recordset(changed.items) AS i(dish_id text, qty int)
  WHERE d.id = i.dish_id AND d.stock IS NOT NULL)`;

export async function cancelOrder(user: User, orderId: string) {
  const order = await trackOrder(user, orderId);
  if (order.status === "CANCELLED") throw new AppError(`Order ${order.order_id} is already cancelled.`, 409);
  if (!order.can_cancel) throw new AppError(`Order ${order.order_id} is already ${order.status}; orders can only be cancelled before the restaurant starts preparing.`, 409);
  // Not if the kitchen started in the meantime. Counted dishes go back into stock.
  const done = await q(
    `WITH changed AS (UPDATE orders SET cancelled_at = now(), cancel_reason = 'Cancelled by the customer'
       WHERE id = $1 AND user_id = $2 AND cancelled_at IS NULL AND stage_at->>'PREPARING' IS NULL RETURNING items), ${RESTOCK}
     SELECT 1 FROM changed`, [order.order_id, user.id]);
  if (!done.length) throw new AppError(`Order ${order.order_id} just changed. Check its status again.`, 409);
  return trackOrder(user, order.order_id);
}

// ---------- Preference memory (G2) ----------

// "Your usual": the dishes this user orders most, each re-checked against today's profile, city and opening status.
export async function myUsual(user: User) {
  const rows = await q<DishRow & { r: RestaurantRow; times: number; usual_qty: number; last_at: Date }>(
    `SELECT d.*, to_jsonb(r) AS r, u.times, u.usual_qty, u.last_at FROM (
       SELECT i.dish_id, count(*)::int AS times, (array_agg(i.qty ORDER BY o.placed_at DESC))[1] AS usual_qty,
              max(o.placed_at) AS last_at
       FROM orders o, jsonb_to_recordset(o.items) AS i(dish_id text, qty int)
       WHERE o.user_id = $1 AND o.cancelled_at IS NULL GROUP BY i.dish_id
     ) u JOIN dishes d ON d.id = u.dish_id JOIN restaurants r ON r.id = d.restaurant_id
     ORDER BY u.times DESC, u.last_at DESC LIMIT 5`,
    [user.id],
  );
  const { diet, avoid } = constraintsFor(user);
  const usual = rows.map((d) => {
    const why_not = [
      ...dishViolations(d, diet, avoid),
      ...(d.r.is_open ? [] : [`${d.r.name} is closed now`]),
      ...(canSell(d, 1) ? [] : [soldOutMessage(d)]),
      ...(d.r.city === user.city ? [] : [`${d.r.name} is in ${d.r.city}`]),
    ];
    return {
      ...dishOut(d, travelFor(user, d.r).minutes), restaurant_id: d.r.id, restaurant_name: d.r.name, cuisine: d.r.cuisine,
      times_ordered: d.times, usual_qty: d.usual_qty, last_ordered_at: new Date(d.last_at).toISOString(),
      can_order: why_not.length === 0, why_not,
    };
  });
  return { has_history: usual.length > 0, usual };
}

// ---------- AI budget manager ----------

// Safe dishes like a given one (same dish in another size, shared words, same cuisine), optionally only cheaper ones.
// Used for "something cheaper", budget swaps, and "find this dish" from a photo.
export async function similarDishes(user: User, f: SimilarFilters) {
  let base: { id?: string; name: string; cuisine?: string; price?: number };
  if (f.dish_id) {
    const [d] = await q<DishRow & { cuisine: string }>(
      "SELECT d.*, r.cuisine FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE d.id = $1", [f.dish_id.trim().toUpperCase()],
    );
    if (!d) throw new AppError(`No dish with id ${f.dish_id}`, 404);
    base = { id: d.id, name: d.name, cuisine: d.cuisine, price: d.price };
  } else {
    base = { name: f.dish_name!, cuisine: f.cuisine };
  }
  const { diet, avoid } = constraintsFor(user);
  const rows = await q<DishRow & { r: RestaurantRow }>(
    `SELECT d.*, to_jsonb(r) AS r FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.city = $1 AND r.is_open AND ${SELLABLE}`,
    [user.city],
  );
  const maxPrice = f.cheaper_only && base.price !== undefined ? Math.min(base.price - 1, f.max_price ?? Infinity) : f.max_price;
  const alternatives = rows
    .filter((d) => d.id !== base.id && (maxPrice === undefined || d.price <= maxPrice) && dishViolations(d, diet, avoid).length === 0)
    .map((d) => ({ d, score: dishSimilarity(base, { name: d.name, cuisine: d.r.cuisine }) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (f.cheaper_only ? a.d.price - b.d.price : b.d.rating - a.d.rating))
    .slice(0, f.limit)
    .map(({ d, score }) => ({
      ...dishOut(d, travelFor(user, d.r).minutes), restaurant_id: d.r.id, restaurant_name: d.r.name, cuisine: d.r.cuisine,
      same_dish: score >= 10, saving: base.price !== undefined ? Math.max(0, base.price - d.price) : null,
    }));
  return { base: { name: base.name, cuisine: base.cuisine ?? null, price: base.price ?? null }, alternatives };
}

// Weekly and monthly spending, the monthly budget, and cheaper swaps for the dishes the user orders most.
export async function spendingSummary(user: User) {
  const now = new Date();
  const since = new Date(istMonthStart(now).getTime() - 190 * 864e5); // covers 6 months and 8 weeks
  const orders = await q<{ total: number; placed_at: Date; restaurant: string }>(
    `SELECT o.total, o.placed_at, r.name AS restaurant FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.user_id = $1 AND o.cancelled_at IS NULL AND o.placed_at >= $2`,
    [user.id, since],
  );
  const summary = summarizeSpending(orders.map((o) => ({ ...o, placed_at: new Date(o.placed_at) })), now, user.monthly_budget);

  const { usual } = await myUsual(user);
  const cheaper_swaps = [];
  for (const u of usual.filter((x) => x.can_order).slice(0, 3)) {
    const alt = (await similarDishes(user, { dish_id: u.id, cheaper_only: true, limit: 1 })).alternatives[0];
    if (alt) {
      cheaper_swaps.push({
        usual: { id: u.id, name: u.name, price: u.price, restaurant_name: u.restaurant_name, times_ordered: u.times_ordered },
        swap: { id: alt.id, name: alt.name, price: alt.price, restaurant_name: alt.restaurant_name },
        saving_per_order: u.price - alt.price,
      });
    }
  }
  return { ...summary, cheaper_swaps };
}
