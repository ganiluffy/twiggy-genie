import { api, AppError, body } from "@/lib/api";
import * as admin from "@/lib/admin";
import { requireStaff, type Staff } from "@/lib/auth";
import { ROLE_PERMISSIONS, type Permission } from "@/lib/rules";
import { DishInput, DishStateInput, OrderActionInput, RangeInput, RestaurantInput, StaffInput } from "@/lib/schemas";

// The whole admin API in two tables: each section, the permissions that may open it, and the function that runs.
// Order actions are checked again per action in lib/admin.ts (e.g. kitchen staff can start cooking but not cancel).
const ORDER_PEOPLE: Permission[] = ["orders", "kitchen", "deliveries", "payments"];
const days = (p: URLSearchParams) => RangeInput.parse(Object.fromEntries(p)).days;

const READ: Record<string, [Permission[], (staff: Staff, p: URLSearchParams) => Promise<unknown>]> = {
  me: [[], async (s) => ({ ...s, permissions: ROLE_PERMISSIONS[s.role] })],
  overview: [["dashboard"], (s, p) => admin.overview(s, days(p))],
  orders: [ORDER_PEOPLE, async (s, p) => ({ orders: await admin.listOrders(s, days(p), p.get("user_id") ?? undefined) })],
  order: [ORDER_PEOPLE, (s, p) => admin.orderHistory(s, p.get("id") ?? "")],
  menu: [["menu", "kitchen"], (s, p) => admin.listDishes(s, p.get("q") ?? "", p.get("restaurant_id") ?? undefined)],
  restaurants: [["restaurants", "menu", "staff"], (s) => admin.listRestaurants(s)],
  customers: [["customers"], (s, p) => admin.listCustomers(s, p.get("q") ?? "", p.get("tests") === "1")],
  report: [["reports"], (s, p) => admin.report(s, days(p), p.get("cuisine") || undefined)],
  staff: [["staff"], () => admin.listStaff()],
  activity: [["activity"], (s) => admin.activity(s)],
};

const WRITE: Record<string, [Permission[], (staff: Staff, input: unknown) => Promise<unknown>]> = {
  order: [ORDER_PEOPLE, (s, b) => admin.orderAction(s, OrderActionInput.parse(b))],
  dish: [["menu"], (s, b) => admin.saveDish(s, DishInput.parse(b))],
  "dish-state": [["menu", "kitchen"], (s, b) => admin.setDishState(s, DishStateInput.parse(b))],
  restaurant: [["restaurants"], (s, b) => admin.saveRestaurant(s, RestaurantInput.parse(b))],
  staff: [["staff"], (s, b) => admin.saveStaff(s, StaffInput.parse(b))],
};

type Ctx = RouteContext<"/api/admin/[section]">;
function find<T>(table: Record<string, T>, name: string): T {
  if (!Object.hasOwn(table, name)) throw new AppError("Not found", 404);
  return table[name];
}

export const GET = api(async (req, ctx: Ctx) => {
  const [allowed, run] = find(READ, (await ctx.params).section);
  return run(await requireStaff(req, ...allowed), new URL(req.url).searchParams);
});

export const POST = api(async (req, ctx: Ctx) => {
  const [allowed, run] = find(WRITE, (await ctx.params).section);
  return run(await requireStaff(req, ...allowed), await body(req));
});
