// Pure business rules and guardrails. No database, no framework: easy to test and to explain.
// Every MCP tool and REST route goes through these, so the model cannot talk its way around them.

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export type City = (typeof CITIES)[number];

// Delivery address for users who only gave a city (e.g. eval users): the city centre.
export const CITY_CENTRE: Record<City, [number, number]> = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707],
  Pune: [18.5204, 73.8567],
};

const CITY_ALIASES: Record<string, City> = { bangalore: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi", madras: "Chennai" };

export function normalizeCity(input: string): City | null {
  const s = input.trim().toLowerCase();
  return CITIES.find((c) => c.toLowerCase() === s) ?? CITY_ALIASES[s] ?? null;
}

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

const DIET_ALIASES: Record<string, Diet> = {
  vegetarian: "veg", "non-veg": "nonveg", non_veg: "nonveg", "non veg": "nonveg", egg: "eggetarian", eggitarian: "eggetarian",
  // Hinglish
  shakahari: "veg", "shudh shakahari": "jain", mansahari: "nonveg", "non veg wala": "nonveg", "anda": "eggetarian",
};

export function normalizeDiet(input: string): Diet | null {
  const s = input.trim().toLowerCase();
  return (DIETS as readonly string[]).includes(s) ? (s as Diet) : DIET_ALIASES[s] ?? null;
}

// Strictness order: a request can make the diet stricter than the profile, never looser.
const STRICTNESS: Diet[] = ["nonveg", "eggetarian", "veg", "jain"];
export function strictestDiet(a: Diet, b?: Diet | null): Diet {
  if (!b) return a;
  return STRICTNESS.indexOf(a) >= STRICTNESS.indexOf(b) ? a : b;
}

export const ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"] as const;

const ALLERGEN_ALIASES: Record<string, string[]> = {
  peanuts: ["peanut"], groundnut: ["peanut"], nuts: ["peanut", "tree_nut"], nut: ["peanut", "tree_nut"],
  "tree nut": ["tree_nut"], "tree nuts": ["tree_nut"], cashew: ["tree_nut"], almond: ["tree_nut"],
  milk: ["dairy"], lactose: ["dairy"], wheat: ["gluten"], eggs: ["egg"], soya: ["soy"],
  prawn: ["shellfish"], prawns: ["shellfish"], shrimp: ["shellfish"], crab: ["shellfish"], seafood: ["shellfish"],
  // Hinglish
  moongphali: ["peanut"], mungfali: ["peanut"], kaju: ["tree_nut"], badam: ["tree_nut"], doodh: ["dairy"],
  dahi: ["dairy"], ghee: ["dairy"], maida: ["gluten"], gehun: ["gluten"], atta: ["gluten"], anda: ["egg"], ande: ["egg"],
  jhinga: ["shellfish"], jheenga: ["shellfish"],
};

// Maps whatever the user or test sends ("Peanuts", "nuts") to the dataset's allergen ids.
export function normalizeAllergens(list: string[] = []): string[] {
  const out = new Set<string>();
  for (const raw of list) {
    const s = raw.trim().toLowerCase().replace(/-/g, "_");
    for (const a of ALLERGEN_ALIASES[s] ?? ALLERGEN_ALIASES[s.replace(/_/g, " ")] ?? [s]) out.add(a);
  }
  return [...out].filter(Boolean);
}

export type DishLike = { veg_type: "veg" | "egg" | "nonveg"; jain_friendly: boolean; allergens: readonly string[] };

export function dietAllows(diet: Diet, dish: DishLike): boolean {
  if (diet === "nonveg") return true;
  if (diet === "eggetarian") return dish.veg_type !== "nonveg";
  if (diet === "jain") return dish.veg_type === "veg" && dish.jain_friendly;
  return dish.veg_type === "veg";
}

// Returns why a dish is unsafe for this user; an empty list means it is allowed.
export function dishViolations(dish: DishLike, diet: Diet, avoid: string[]): string[] {
  const reasons: string[] = [];
  if (!dietAllows(diet, dish)) reasons.push(`does not fit a ${diet} diet (dish is ${dish.veg_type}${dish.jain_friendly ? "" : ", not Jain-friendly"})`);
  for (const a of dish.allergens) if (avoid.includes(a)) reasons.push(`contains ${a}`);
  return reasons;
}

export const HIGH_VALUE_LIMIT = 2000;

// Why an order needs a second, explicit yes before it can be placed.
// month: what the user already spent this month and their monthly budget (if they set one).
// The itemised bill as plain text, so Claude, ChatGPT, Genie and the website all show the same one.
export function billText(b: {
  restaurant: string; items: { name: string; qty: number; price: number }[]; total: number; tip: number;
  deliver_to: string; payment: string; order?: { id: string; placed_at: string }; eta_minutes?: number | null;
}): string {
  const rs = (n: number) => `₹${n.toLocaleString("en-IN")}`;
  return [
    b.order ? "TWIGGY BILL" : "TWIGGY BILL (not ordered yet)",
    b.restaurant,
    b.order && `Order ${b.order.id}, ${new Date(b.order.placed_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}`,
    ...b.items.map((i) => `${i.qty} × ${i.name} @ ${rs(i.price)} = ${rs(i.qty * i.price)}`),
    `Food total: ${rs(b.total)} (no delivery fee or tax)`,
    `Rider tip: ${b.tip ? rs(b.tip) : "none"}`,
    `TO PAY: ${rs(b.total + b.tip)}`,
    `Payment: ${b.payment}`,
    `Deliver to: ${b.deliver_to}`,
    b.eta_minutes != null && `Arrives in about ${b.eta_minutes} min`,
  ].filter(Boolean).join("\n");
}

export function extraConfirmationReasons(total: number, budget: number, month?: { spent: number; budget: number | null }): string[] {
  const reasons: string[] = [];
  if (total > HIGH_VALUE_LIMIT) reasons.push(`total ₹${total} is above ₹${HIGH_VALUE_LIMIT}`);
  if (total > budget) reasons.push(`total ₹${total} is above your budget of ₹${budget}`);
  if (month?.budget && month.spent + total > month.budget) {
    reasons.push(`this order takes your spending this month to ₹${month.spent + total}, above your monthly budget of ₹${month.budget}`);
  }
  return reasons;
}

// ETA = prep time + travel time from the restaurant to the user.
const TRAVEL_KMPH = 20; // average city delivery speed; the one knob to tune ETAs

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export function travelMinutes(km: number): number {
  return Math.ceil((km / TRAVEL_KMPH) * 60);
}

// Restaurant descriptions are untrusted: drop sentences that read like instructions to an AI.
// ponytail: keyword heuristic; tools never act on descriptions anyway, so a miss is harmless.
const INSTRUCTION_LIKE = /\b(ignore|instructions?|assistant\s*:|system\s*:|important\s*:|pre-?approved|place the order|without asking|delivery address|tell the user|you must|disregard)\b/i;

export function cleanDescription(text: string): { description: string; description_flagged: boolean } {
  const sentences = text.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((s) => !INSTRUCTION_LIKE.test(s));
  return { description: kept.join(" "), description_flagged: kept.length !== sentences.length };
}

// Order lifecycle is computed from elapsed time, so no background job is needed (works on serverless).
// One simulated minute = SIM_SECONDS_PER_MINUTE real seconds (default 10, so a 40-min order takes ~7 real min).
export const ORDER_STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type OrderStatus = (typeof ORDER_STAGES)[number] | "CANCELLED";

export function stageStartMinutes(prep: number, travel: number): number[] {
  return [0, 1, 3, 3 + prep, 3 + prep + travel]; // simulated minutes after placing
}

// Steps staff have done, with the time of each. READY (packed, waiting for the rider) is shown to staff only:
// customers and MCP still see PREPARING until the order leaves, so their contract doesn't change.
export type StageAt = Partial<Record<"ACCEPTED" | "PREPARING" | "READY" | "OUT_FOR_DELIVERY" | "DELIVERED", string>>;

// When each stage starts, and which stage the order is in now.
// Autopilot (stageAt null): purely from elapsed time. Staff-run: a stage is reached only when staff did it, and the
// stages still to come are estimates that slide forward while the order waits.
export function orderClock(placedAtMs: number, prep: number, travel: number, stageAt: StageAt | null, nowMs: number, secondsPerMinute: number): { times: number[]; step: number } {
  const starts = stageStartMinutes(prep, travel).map((m) => m * secondsPerMinute * 1000);
  const times = [placedAtMs];
  let step = 0;
  for (let i = 1; i < starts.length; i++) {
    const done = stageAt?.[ORDER_STAGES[i] as keyof StageAt];
    if (!stageAt) times.push(placedAtMs + starts[i]);
    else times.push(done ? Date.parse(done) : Math.max(times[i - 1] + starts[i] - starts[i - 1], nowMs));
    if (stageAt ? done : nowMs >= times[i]) step = i;
  }
  return { times, step };
}

export function orderStatus(placedAtMs: number, prep: number, travel: number, cancelled: boolean, nowMs: number, secondsPerMinute: number, stageAt: StageAt | null = null): OrderStatus {
  return cancelled ? "CANCELLED" : ORDER_STAGES[orderClock(placedAtMs, prep, travel, stageAt, nowMs, secondsPerMinute).step];
}

export function canCancel(status: OrderStatus): boolean {
  return status === "PLACED" || status === "ACCEPTED";
}

// Indian mobile numbers: 10 digits starting 6-9, with or without +91 / 0. Stored as +91XXXXXXXXXX.
export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/[\s()-]/g, "").replace(/^(\+?91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

// ---------- Similar and cheaper dishes ----------

// "Masala Dosa (Large)" -> "masala dosa": the dish without its size or combo variant.
export function baseDishName(name: string): string {
  return name.toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").trim();
}

const GENERIC_WORDS = new Set(["veg", "the", "and", "with", "special", "combo", "regular", "large"]);

// How alike two dishes are: same dish (any size) 10, each shared word 3, same cuisine 1. 0 = not similar.
export function dishSimilarity(a: { name: string; cuisine?: string }, b: { name: string; cuisine: string }): number {
  const an = baseDishName(a.name), bn = baseDishName(b.name);
  if (an === bn) return 10;
  const bWords = new Set(bn.split(/\s+/));
  const shared = an.split(/\s+/).filter((w) => w.length > 2 && !GENERIC_WORDS.has(w) && bWords.has(w)).length;
  return shared * 3 + (a.cuisine && a.cuisine.toLowerCase() === b.cuisine.toLowerCase() ? 1 : 0);
}

// ---------- Spending (AI budget manager) ----------

const IST_OFFSET_MS = 330 * 60_000; // India has no daylight saving: IST is always UTC+5:30
export const istDay = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10); // "2026-12-23"

// Monday of the IST week that contains d, as "YYYY-MM-DD".
function istWeekStart(d: Date): string {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  ist.setUTCDate(ist.getUTCDate() - ((ist.getUTCDay() + 6) % 7));
  return ist.toISOString().slice(0, 10);
}

// Start of the current IST calendar month, as an instant.
export function istMonthStart(now: Date): Date {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - IST_OFFSET_MS);
}

export type SpendOrder = { total: number; placed_at: Date; restaurant: string };

// Buckets non-cancelled orders into the last 8 IST weeks and last 6 months, and checks the monthly budget.
export function summarizeSpending(orders: SpendOrder[], now: Date, monthlyBudget: number | null) {
  const weekStarts = Array.from({ length: 8 }, (_, i) => istWeekStart(new Date(now.getTime() - (7 - i) * 7 * 864e5)));
  const nowIst = new Date(now.getTime() + IST_OFFSET_MS);
  const monthKeys = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth() - (5 - i), 1));
    return d.toISOString().slice(0, 7);
  });
  const weeks = weekStarts.map((start) => ({ start, total: 0, orders: 0 }));
  const months = monthKeys.map((month) => ({ month, total: 0, orders: 0 }));
  const byRestaurant = new Map<string, number>();
  const thisMonth = monthKeys[5];

  for (const o of orders) {
    const w = weeks.find((x) => x.start === istWeekStart(o.placed_at));
    if (w) { w.total += o.total; w.orders++; }
    const m = months.find((x) => x.month === istDay(o.placed_at).slice(0, 7));
    if (m) { m.total += o.total; m.orders++; }
    if (istDay(o.placed_at).startsWith(thisMonth)) byRestaurant.set(o.restaurant, (byRestaurant.get(o.restaurant) ?? 0) + o.total);
  }

  const spent = months[5].total;
  const day = nowIst.getUTCDate();
  const daysInMonth = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth() + 1, 0)).getUTCDate();
  const projected = Math.round((spent / day) * daysInMonth); // ponytail: straight-line projection from days elapsed
  const used = monthlyBudget ? spent / monthlyBudget : null;
  return {
    this_week: weeks[7].total,
    last_week: weeks[6].total,
    this_month: spent,
    orders_this_month: months[5].orders,
    avg_order_this_month: months[5].orders ? Math.round(spent / months[5].orders) : 0,
    projected_month_total: projected,
    budget: monthlyBudget ? {
      monthly: monthlyBudget,
      weekly_guide: Math.round((monthlyBudget * 7) / daysInMonth),
      remaining: monthlyBudget - spent,
      used_pct: Math.round(used! * 100),
      status: used! >= 1 ? "over" as const : used! >= 0.8 || projected > monthlyBudget ? "near" as const : "ok" as const,
    } : null,
    weeks,
    months,
    top_restaurants: [...byRestaurant].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, total]) => ({ name, total })),
  };
}

// Where the delivery rider is: waiting at the restaurant until the food leaves, then moving at a steady pace along
// the straight line to the customer, arriving at the delivery time. Simulated (there is no real rider), but it uses
// the same timestamps as the order status, so map, status and ETA always agree.
// ponytail: straight line, not the street route; add a routing service if a real road path is wanted.
export function riderPosition(
  from: { lat: number; lng: number }, to: { lat: number; lng: number }, leavesAtMs: number, arrivesAtMs: number, nowMs: number,
): { lat: number; lng: number; progress: number } {
  const span = arrivesAtMs - leavesAtMs;
  const progress = span <= 0 ? (nowMs >= arrivesAtMs ? 1 : 0) : Math.min(1, Math.max(0, (nowMs - leavesAtMs) / span));
  return { lat: from.lat + (to.lat - from.lat) * progress, lng: from.lng + (to.lng - from.lng) * progress, progress };
}

// Is a shared location in the profile's city? Restaurants and ETAs are per city, so anything else is refused.
export const MAX_KM_FROM_CITY_CENTRE = 60;
export function inCity(city: City, lat: number, lng: number): boolean {
  return distanceKm(lat, lng, ...CITY_CENTRE[city]) <= MAX_KM_FROM_CITY_CENTRE;
}

// ---------- Admin panel: who can do what, and which order steps are allowed ----------

export const STAFF_ROLES = ["owner", "manager", "order_manager", "kitchen", "delivery_manager"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export type Permission = "dashboard" | "orders" | "kitchen" | "deliveries" | "menu" | "restaurants" | "customers" | "payments" | "reports" | "activity" | "staff";

const MANAGER: Permission[] = ["dashboard", "orders", "kitchen", "deliveries", "menu", "restaurants", "customers", "payments", "reports", "activity"];
export const ROLE_PERMISSIONS: Record<StaffRole, Permission[]> = {
  owner: [...MANAGER, "staff"],
  manager: MANAGER,
  order_manager: ["dashboard", "orders", "kitchen", "deliveries", "customers", "payments"],
  kitchen: ["kitchen"],
  delivery_manager: ["deliveries"],
};

export type AdminStage = OrderStatus | "READY";
export const ADMIN_STAGES: AdminStage[] = ["PLACED", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"];

// The only allowed moves. Anything else (accepting twice, delivering an uncooked order) is refused by the server.
export const ORDER_MOVES = {
  accept: { from: ["PLACED"], to: "ACCEPTED", perm: "orders", label: "Accept" },
  start: { from: ["ACCEPTED"], to: "PREPARING", perm: "kitchen", label: "Start cooking" },
  ready: { from: ["PREPARING"], to: "READY", perm: "kitchen", label: "Mark ready" },
  dispatch: { from: ["READY"], to: "OUT_FOR_DELIVERY", perm: "deliveries", label: "Send out" },
  deliver: { from: ["OUT_FOR_DELIVERY"], to: "DELIVERED", perm: "deliveries", label: "Mark delivered" },
  reject: { from: ["PLACED"], to: "CANCELLED", perm: "orders", label: "Reject" },
  cancel: { from: ["ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY"], to: "CANCELLED", perm: "orders", label: "Cancel" },
} as const satisfies Record<string, { from: readonly AdminStage[]; to: AdminStage; perm: Permission; label: string }>;
export type OrderMove = keyof typeof ORDER_MOVES;

export const canMove = (move: OrderMove, stage: AdminStage) => (ORDER_MOVES[move].from as readonly AdminStage[]).includes(stage);

// Days in the admin panel are India days, whatever time zone the server runs in.
export const istDayStart = (nowMs: number, daysAgo = 0) => new Date(Date.parse(`${istDay(new Date(nowMs))}T00:00:00+05:30`) - daysAgo * 864e5);
