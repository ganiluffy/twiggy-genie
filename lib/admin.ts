import { randomBytes } from "node:crypto";
import type { z } from "zod";
import { AppError } from "./api";
import { hashPassword, type Staff } from "./auth";
import { ORDER_SELECT, orderOut, RESTOCK, SIM_SECONDS_PER_MINUTE, type OrderRow } from "./commerce";
import { q } from "./db";
import { canMove, istDay, istDayStart, ORDER_MOVES, orderClock, ROLE_PERMISSIONS, type AdminStage, type OrderMove, type Permission, type StageAt } from "./rules";
import type { DishInput, DishStateInput, OrderActionInput, RestaurantInput, StaffInput } from "./schemas";

// Everything the admin panel reads and writes. It works on the same tables as the website and the MCP server, so a change
// here is what customers and assistants see on their next request. Permissions are checked in the route (requireStaff);
// this file adds the second rule: staff tied to one restaurant only ever see and change that restaurant.

const may = (staff: Staff, p: Permission) => ROLE_PERMISSIONS[staff.role].includes(p);

// Runs one change and writes the activity log in the same statement, so there is never a change without a record.
// `sql` must end in RETURNING; `extra` is an optional further WITH part that can read from "changed".
async function change<T>(staff: Staff, log: { action: string; target: string; detail?: string; restaurant_id?: string | null }, sql: string, params: unknown[], extra = "") {
  const n = params.length;
  return q<T>(
    `WITH changed AS (${sql})${extra && `, ${extra}`}, logged AS (
       INSERT INTO audit_log (actor_id, actor, role, action, target, detail, restaurant_id)
       SELECT $${n + 1}::uuid, $${n + 2}::text, $${n + 3}::text, $${n + 4}::text, $${n + 5}::text, $${n + 6}::text, $${n + 7}::text FROM changed)
     SELECT * FROM changed`,
    [...params, staff.id, staff.name || staff.email, staff.role, log.action, log.target, log.detail ?? "", log.restaurant_id ?? null],
  );
}

function assertOwn(staff: Staff, restaurantId: string) {
  if (staff.restaurant_id && staff.restaurant_id !== restaurantId) throw new AppError("That belongs to another restaurant.", 403);
}

// ---------- Orders ----------

type AdminRow = OrderRow & {
  user_id: string; user_name: string; user_email: string | null; user_phone: string | null; diet: string; user_allergens: string[]; cuisine: string;
  cancel_reason: string | null; courier: string | null; delivery_issue: string | null; paid_at: Date | null;
};
const ADMIN_SELECT = ORDER_SELECT.replace(" FROM orders o", ", r.cuisine, u.name AS user_name, u.email AS user_email, u.phone AS user_phone, u.diet, u.allergens AS user_allergens FROM orders o")
  + " JOIN users u ON u.id = o.user_id";

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

function adminOrderOut(staff: Staff, o: AdminRow) {
  const base = orderOut(o);
  const stage: AdminStage = base.status === "PREPARING" && o.stage_at?.READY ? "READY" : base.status;
  // Kitchen staff cook; they don't need the customer's name, contact, address or the bill.
  const full = may(staff, "orders") || may(staff, "deliveries");
  const live = stage !== "DELIVERED" && stage !== "CANCELLED";
  const promised = orderClock(new Date(o.placed_at).getTime(), o.prep_minutes, o.travel_minutes, null, 0, SIM_SECONDS_PER_MINUTE).times[4];
  return {
    ...base, stage, manual: !!o.stage_at, late: live && Date.now() > promised, cuisine: o.cuisine, prep_minutes: o.prep_minutes,
    ready_by: base.timeline[3].at, cooking_since: stage === "PREPARING" ? base.timeline[2].at : null,
    // Shown on the kitchen ticket: what this customer must not eat.
    avoid: o.user_allergens, diet: o.diet,
    cancel_reason: o.cancel_reason, courier: o.courier, delivery_issue: o.delivery_issue,
    // Pay on delivery only. Money counts as collected when staff confirm it, never just because the order was delivered.
    payment: stage === "CANCELLED" ? "nothing due" : o.paid_at ? "collected" : stage === "DELIVERED" ? "to confirm" : "due on delivery", paid_at: iso(o.paid_at),
    user_id: full ? o.user_id : null, customer: full ? o.user_name || o.user_email || o.user_phone || "No name" : null,
    email: full ? o.user_email : null, phone: full ? o.user_phone : null, deliver_to: full ? o.address : null,
    route: full ? base.route : null, rider: full ? base.rider : null, total: full ? o.total : null, tip: full ? o.tip : null, amount_to_pay: full ? base.amount_to_pay : null, bill: full ? base.bill : null, customer_name: full ? base.customer_name : null, payment_status: full ? base.payment_status : null, items: full ? base.items : base.items.map((i) => ({ ...i, price: null })),
  };
}
export type AdminOrder = ReturnType<typeof adminOrderOut>;

// Orders placed in the last N days (India time), plus any staff-run order still open however old it is.
// ponytail: loads the range and computes statuses in code, because status comes from the clock. Fine for thousands of
// orders; past that, store the status and aggregate in SQL.
export async function listOrders(staff: Staff, days: number, userId?: string) {
  const rows = await q<AdminRow>(
    `${ADMIN_SELECT} WHERE ($1::text IS NULL OR o.restaurant_id = $1) AND ($3::uuid IS NULL OR o.user_id = $3)
       AND (o.placed_at >= $2 OR (o.stage_at IS NOT NULL AND o.stage_at->>'DELIVERED' IS NULL AND o.cancelled_at IS NULL)) ORDER BY o.placed_at DESC`,
    [staff.restaurant_id, istDayStart(Date.now(), days - 1), userId ?? null],
  );
  return rows.map((o) => adminOrderOut(staff, o));
}

async function loadOrder(staff: Staff, id: string) {
  const [row] = await q<AdminRow>(`${ADMIN_SELECT} WHERE o.id = $1`, [id.trim().toUpperCase()]);
  if (!row) throw new AppError(`No order ${id}`, 404);
  assertOwn(staff, row.restaurant_id);
  return { row, order: adminOrderOut(staff, row) };
}

export async function orderHistory(staff: Staff, id: string) {
  const { row, order } = await loadOrder(staff, id);
  const log = await q("SELECT at, actor, role, action, detail FROM audit_log WHERE target = $1 ORDER BY id", [row.id]);
  return { order, log };
}

export async function orderAction(staff: Staff, a: z.infer<typeof OrderActionInput>) {
  const { row, order } = await loadOrder(staff, a.order_id);
  const need = (p: Permission) => { if (!may(staff, p)) throw new AppError("Your role doesn't allow this.", 403); };
  const live = order.stage !== "DELIVERED" && order.stage !== "CANCELLED";
  const log = (detail = "") => ({ action: a.action, target: row.id, detail, restaurant_id: row.restaurant_id });
  // Every update repeats what we just read (stage_at, not cancelled). If someone else changed the order in between, it
  // matches no row, so two people can never both accept or both cancel the same order.
  const same = "cancelled_at IS NULL AND stage_at IS NOT DISTINCT FROM $2::jsonb";
  const before = row.stage_at ? JSON.stringify(row.stage_at) : null;
  // Steps reached so far. Taking over an autopilot order keeps the steps the clock already passed.
  const reached: StageAt = row.stage_at ?? Object.fromEntries(order.timeline.slice(1).filter((t) => Date.parse(t.at) <= Date.now()).map((t) => [t.status, t.at]));
  let done: unknown[];

  if (a.action in ORDER_MOVES) {
    const move = ORDER_MOVES[a.action as OrderMove];
    need(move.perm);
    if (!canMove(a.action as OrderMove, order.stage)) throw new AppError(`Can't ${move.label.toLowerCase()}: this order is ${order.stage.replaceAll("_", " ").toLowerCase()}.`, 409);
    if (move.to === "CANCELLED") {
      if (!a.text) throw new AppError("Give a reason.", 400);
      const notCooked = order.stage === "PLACED" || order.stage === "ACCEPTED"; // cooked food doesn't go back into stock
      done = await change(staff, log(a.text), `UPDATE orders SET cancelled_at = now(), cancel_reason = $3, stage_at = $4::jsonb WHERE id = $1 AND ${same} RETURNING *`,
        [row.id, before, a.text, JSON.stringify(reached)], notCooked ? RESTOCK : "");
    } else {
      done = await change(staff, log(), `UPDATE orders SET stage_at = $3::jsonb WHERE id = $1 AND ${same} RETURNING id`,
        [row.id, before, JSON.stringify({ ...reached, [move.to]: new Date().toISOString() })]);
    }
  } else if (a.action === "collect") {
    need("payments");
    if (order.payment !== "to confirm") throw new AppError(`Can't confirm payment: ${order.payment}.`, 409);
    done = await change(staff, log(`₹${row.total + row.tip} by ${order.payment_label}`), "UPDATE orders SET paid_at = now() WHERE id = $1 AND paid_at IS NULL AND cancelled_at IS NULL RETURNING id", [row.id]);
  } else if (a.action === "issue") {
    need("deliveries");
    if (!a.text) throw new AppError("Describe the issue.", 400);
    if (order.stage !== "OUT_FOR_DELIVERY" && order.stage !== "DELIVERED") throw new AppError("This order hasn't left yet.", 409);
    done = await change(staff, log(a.text), "UPDATE orders SET delivery_issue = $2 WHERE id = $1 RETURNING id", [row.id, a.text]);
  } else {
    if (!live) throw new AppError(`This order is already ${order.stage.toLowerCase()}.`, 409);
    if (a.action === "hold") { // take over from autopilot
      if (!may(staff, "orders")) need("kitchen");
      if (row.stage_at) throw new AppError("Staff already run this order.", 409);
      done = await change(staff, log(), `UPDATE orders SET stage_at = $3::jsonb WHERE id = $1 AND ${same} RETURNING id`, [row.id, before, JSON.stringify(reached)]);
    } else if (a.action === "add_time") {
      need("kitchen");
      if (!a.minutes) throw new AppError("How many minutes?", 400);
      if (order.stage === "READY" || order.stage === "OUT_FOR_DELIVERY") throw new AppError("This order is already cooked.", 409);
      done = await change(staff, log(`+${a.minutes} min`), `UPDATE orders SET prep_minutes = prep_minutes + $3 WHERE id = $1 AND ${same} RETURNING id`, [row.id, before, a.minutes]);
    } else {
      need("deliveries");
      if (!a.text) throw new AppError("Who is delivering it?", 400);
      done = await change(staff, log(a.text), "UPDATE orders SET courier = $2 WHERE id = $1 AND cancelled_at IS NULL RETURNING id", [row.id, a.text]);
    }
  }
  if (!done.length) throw new AppError("Someone else just updated this order. Look at it again.", 409);
  return { order: (await loadOrder(staff, row.id)).order };
}

// ---------- Dashboard and reports ----------

type Count = { name: string; orders: number; amount: number };

function tally(entries: [string, number, number][]): Count[] {
  const m = new Map<string, Count>();
  for (const [name, orders, amount] of entries) {
    const c = m.get(name) ?? { name, orders: 0, amount: 0 };
    c.orders += orders;
    c.amount += amount;
    m.set(name, c);
  }
  return [...m.values()].sort((a, b) => b.orders - a.orders || b.amount - a.amount);
}

export async function report(staff: Staff, days: number, cuisine?: string) {
  const all = (await listOrders(staff, days)).filter((o) => !cuisine || o.cuisine === cuisine);
  const kept = all.filter((o) => o.stage !== "CANCELLED"); // money and dishes ignore cancelled orders
  const sum = (list: AdminOrder[]) => list.reduce((s, o) => s + (o.total ?? 0), 0);
  const cash = (list: AdminOrder[]) => list.reduce((s, o) => s + (o.amount_to_pay ?? 0), 0); // what the rider collects: food + tip
  const dishes = tally(kept.flatMap((o) => o.items.map((i): [string, number, number] => [i.name, i.qty, i.qty * (i.price ?? 0)])));
  const stages: Partial<Record<AdminStage, number>> = {};
  for (const o of all) stages[o.stage] = (stages[o.stage] ?? 0) + 1;
  const daily = new Map(Array.from({ length: days }, (_, i) => [istDay(istDayStart(Date.now(), days - 1 - i)), { orders: 0, amount: 0 }]));
  const hours = Array.from({ length: 24 }, () => 0);
  for (const o of kept) {
    const placed = Date.parse(o.placed_at), d = daily.get(istDay(new Date(placed)));
    if (d) { d.orders++; d.amount += o.total ?? 0; }
    hours[Number(new Date(placed).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }))]++;
  }
  return {
    days, order_count: all.length, stages, revenue: sum(kept), collected: cash(kept.filter((o) => o.payment === "collected")), to_confirm: cash(kept.filter((o) => o.payment === "to confirm")),
    average_order: kept.length ? Math.round(sum(kept) / kept.length) : 0,
    average_prep: kept.length ? Math.round(kept.reduce((s, o) => s + o.prep_minutes, 0) / kept.length) : 0,
    cancelled_percent: all.length ? Math.round(((all.length - kept.length) / all.length) * 100) : 0,
    delivery_issues: all.filter((o) => o.delivery_issue).length,
    daily: [...daily].map(([day, d]) => ({ day, ...d })), hours,
    top_dishes: dishes.slice(0, 8), least_dishes: dishes.slice(8).slice(-5).reverse(),
    cuisines: tally(kept.map((o) => [o.cuisine, 1, o.total ?? 0])), payment_methods: tally(kept.map((o) => [o.payment_label, 1, o.total ?? 0])),
    restaurants: tally(kept.map((o) => [o.restaurant_name, 1, o.total ?? 0])).slice(0, 8),
  };
}

// Things a person should act on now, worked out from live data each time (nothing to mark as read: fix it and it goes).
async function attention(staff: Staff, orders: AdminOrder[]) {
  const [shop] = await q<{ closed: number; manual: number }>(
    "SELECT count(*) FILTER (WHERE NOT is_open)::int AS closed, count(*) FILTER (WHERE manual_orders)::int AS manual FROM restaurants WHERE $1::text IS NULL OR id = $1", [staff.restaurant_id]);
  const low = await q<{ name: string; stock: number }>(
    "SELECT name, stock FROM dishes WHERE stock <= 5 AND removed_at IS NULL AND ($1::text IS NULL OR restaurant_id = $1) ORDER BY stock LIMIT 5", [staff.restaurant_id]);
  const waiting = orders.filter((o) => o.stage === "PLACED" && o.manual).length, late = orders.filter((o) => o.late).length;
  const issues = orders.filter((o) => o.delivery_issue && o.stage !== "CANCELLED").length, unpaid = orders.filter((o) => o.payment === "to confirm").length;
  const line = (n: number, one: string, many: string, href: string) => (n ? [{ text: `${n} ${n === 1 ? one : many}`, href }] : []);
  return {
    manual_restaurants: shop.manual, closed_restaurants: shop.closed,
    items: [
      ...line(waiting, "order is waiting to be accepted", "orders are waiting to be accepted", "/admin/orders"),
      ...line(late, "order is late", "orders are late", "/admin/orders"),
      ...line(issues, "delivery has a problem", "deliveries have a problem", "/admin/deliveries"),
      ...line(unpaid, "delivered order needs its payment confirmed", "delivered orders need their payment confirmed", "/admin/payments"),
      ...low.map((d) => ({ text: d.stock ? `Only ${d.stock} × ${d.name} left` : `${d.name} is out of stock`, href: "/admin/menu" })),
    ],
  };
}

export async function overview(staff: Staff, days: number) {
  const [stats, orders] = [await report(staff, days), await listOrders(staff, days)];
  return { ...stats, attention: await attention(staff, orders), orders: orders.slice(0, 50) }; // recent orders
}

// ---------- Menu ----------

export async function listDishes(staff: Staff, search: string, restaurantId?: string) {
  const rows = await q<{ total: number }>(
    `SELECT d.id, d.restaurant_id, d.name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens, d.price, d.prep_minutes, d.stock,
            d.sold_out_at IS NOT NULL AS sold_out, d.removed_at IS NOT NULL AS removed, r.name AS restaurant_name, r.cuisine, r.city, count(*) OVER ()::int AS total
     FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
     WHERE ($1::text IS NULL OR r.id = $1) AND ($2 = '' OR strpos(lower(d.name || ' ' || r.name || ' ' || d.id), lower($2)) > 0)
     ORDER BY d.removed_at NULLS FIRST, d.sold_out_at NULLS LAST, d.stock NULLS LAST, d.id LIMIT 60`,
    [staff.restaurant_id ?? (restaurantId || null), search.trim()],
  );
  return { total: rows[0]?.total ?? 0, dishes: rows };
}

export async function saveDish(staff: Staff, d: z.infer<typeof DishInput>) {
  assertOwn(staff, d.restaurant_id);
  const values = [d.id ?? `D-${randomBytes(4).toString("hex").toUpperCase()}`, d.restaurant_id, d.name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens, d.price, d.prep_minutes, d.stock];
  const log = { action: d.id ? "edit dish" : "add dish", target: values[0] as string, detail: `${d.name}, ₹${d.price}`, restaurant_id: d.restaurant_id };
  const rows = d.id
    ? await change(staff, log, `UPDATE dishes SET name = $3, veg_type = $4, jain_friendly = $5, spice_level = $6, allergens = $7::text[], price = $8, prep_minutes = $9, stock = $10::int
        WHERE id = $1 AND restaurant_id = $2 RETURNING id`, values)
    // A new dish has no rating yet (0, shown as "New"): ratings are never invented.
    : await change(staff, log, `INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, stock, rating)
        SELECT $1::text, r.id, $3::text, $4::text, $5::boolean, $6::int, $7::text[], $8::int, $9::int, $10::int, 0 FROM restaurants r WHERE r.id = $2 RETURNING id`, values);
  if (!rows.length) throw new AppError("Dish or restaurant not found.", 404);
  return { id: values[0] };
}

const DISH_STATE = { sold_out: "sold_out_at = now()", available: "sold_out_at = NULL", remove: "removed_at = now()", restore: "removed_at = NULL" };

// Kitchen staff may flip sold out / available; only menu managers may remove a dish.
export async function setDishState(staff: Staff, a: z.infer<typeof DishStateInput>) {
  if ((a.action === "remove" || a.action === "restore") && !may(staff, "menu")) throw new AppError("Your role doesn't allow this.", 403);
  const [d] = await q<{ name: string; restaurant_id: string }>("SELECT name, restaurant_id FROM dishes WHERE id = $1", [a.id]);
  if (!d) throw new AppError(`No dish ${a.id}`, 404);
  assertOwn(staff, d.restaurant_id);
  await change(staff, { action: `dish ${a.action.replace("_", " ")}`, target: a.id, detail: d.name, restaurant_id: d.restaurant_id }, `UPDATE dishes SET ${DISH_STATE[a.action]} WHERE id = $1 RETURNING id`, [a.id]);
  return { ok: true };
}

// ---------- Restaurants ----------

export async function listRestaurants(staff: Staff) {
  return { restaurants: await q(
    `SELECT id, name, city, cuisine, rating, open_hours, is_open, coalesce(manual_orders, false) AS manual_orders, coalesce(delay_minutes, 0) AS delay_minutes
     FROM restaurants WHERE $1::text IS NULL OR id = $1 ORDER BY city, name`, [staff.restaurant_id]) };
}

// Closing or pausing only stops new orders: carts, search and MCP all read is_open. Orders already accepted carry on.
export async function saveRestaurant(staff: Staff, r: z.infer<typeof RestaurantInput>) {
  assertOwn(staff, r.id);
  const what = [
    r.is_open === undefined ? "" : r.is_open ? "opened" : `closed${r.reason ? ` (${r.reason})` : ""}`,
    r.manual_orders === undefined ? "" : r.manual_orders ? "orders wait for staff" : "orders on autopilot",
    r.delay_minutes === undefined ? "" : `delay ${r.delay_minutes} min`,
  ].filter(Boolean).join(", ");
  if (!what) throw new AppError("Nothing to change.", 400);
  const rows = await change(staff, { action: "restaurant", target: r.id, detail: what, restaurant_id: r.id },
    `UPDATE restaurants SET is_open = coalesce($2::boolean, is_open), manual_orders = coalesce($3::boolean, manual_orders), delay_minutes = coalesce($4::int, delay_minutes) WHERE id = $1 RETURNING id`,
    [r.id, r.is_open ?? null, r.manual_orders ?? null, r.delay_minutes ?? null]);
  if (!rows.length) throw new AppError(`No restaurant ${r.id}`, 404);
  return { ok: true };
}

// ---------- Customers, staff, activity ----------

// Staff tied to a restaurant only see people who ordered there, and only those orders count.
export async function listCustomers(staff: Staff, search: string, withTests: boolean) {
  return { customers: await q(
    `SELECT u.id, u.name, u.email, u.phone, u.city, u.diet, u.created_at, count(o.id)::int AS orders,
            coalesce(sum(o.total) FILTER (WHERE o.cancelled_at IS NULL), 0)::int AS spent, max(o.placed_at) AS last_order
     FROM users u LEFT JOIN orders o ON o.user_id = u.id AND ($1::text IS NULL OR o.restaurant_id = $1)
     WHERE u.role = 'customer' AND ($3::boolean OR coalesce(u.email, '') NOT LIKE '%@twiggy.test')
       AND ($2 = '' OR strpos(lower(concat_ws(' ', u.name, u.email, u.phone)), lower($2)) > 0)
     GROUP BY u.id HAVING $1::text IS NULL OR count(o.id) > 0 ORDER BY max(o.placed_at) DESC NULLS LAST LIMIT 100`,
    [staff.restaurant_id, search.trim(), withTests]) };
}

export async function listStaff() {
  return { staff: await q(
    `SELECT u.id, u.name, u.email, u.staff_role AS role, u.staff_restaurant_id AS restaurant_id, r.name AS restaurant_name, u.disabled_at IS NOT NULL AS disabled,
            (SELECT max(at) FROM audit_log a WHERE a.actor_id = u.id) AS last_active
     FROM users u LEFT JOIN restaurants r ON r.id = u.staff_restaurant_id WHERE u.role = 'staff' ORDER BY u.disabled_at NULLS FIRST, u.name`) };
}

export async function saveStaff(staff: Staff, s: z.infer<typeof StaffInput>) {
  if (!s.id && !s.password) throw new AppError("Set a first password (12 or more characters).", 400);
  const email = s.email.toLowerCase(), hash = s.password ? hashPassword(s.password) : null;
  const log = { action: s.id ? "edit staff" : "add staff", target: email, detail: `${s.role}${s.disabled ? ", disabled" : ""}${s.id && s.password ? ", new password" : ""}`, restaurant_id: s.restaurant_id };
  // A disabled account or a new password signs them out everywhere, in the same statement.
  const signOut = s.id && (s.disabled || s.password) ? "signed_out AS (DELETE FROM tokens t USING changed WHERE t.user_id = changed.id)" : "";
  const rows = await (s.id
    ? change(staff, log, `UPDATE users SET name = $2, email = $3, staff_role = $4, staff_restaurant_id = $5, password_hash = coalesce($6, password_hash),
        disabled_at = CASE WHEN $7::boolean THEN coalesce(disabled_at, now()) END WHERE id = $1 AND role = 'staff' RETURNING id`,
        [s.id, s.name, email, s.role, s.restaurant_id, hash, s.disabled], signOut)
    : change(staff, log, `INSERT INTO users (name, email, staff_role, staff_restaurant_id, password_hash, role, city, lat, lng, diet)
        VALUES ($1, $2, $3, $4, $5, 'staff', 'Bengaluru', 0, 0, 'nonveg') RETURNING id`, [s.name, email, s.role, s.restaurant_id, hash])
  ).catch((e: { code?: string }) => {
    if (e.code === "23505") throw new AppError("That email already has an account.", 409);
    if (e.code === "23503") throw new AppError("No such restaurant.", 400);
    throw e;
  });
  if (!rows.length) throw new AppError("Staff member not found.", 404);
  return { ok: true };
}

export async function activity(staff: Staff) {
  return { log: await q("SELECT id::text, at, actor, role, action, target, detail FROM audit_log WHERE $1::text IS NULL OR restaurant_id = $1 ORDER BY audit_log.id DESC LIMIT 200", [staff.restaurant_id]) };
}
