"use client";
import { useEffect, useState } from "react";
import { DishArt, Spice, VegMark } from "./Food";

// A tool call as it appears in a chat message (MCP tools arrive as "dynamic-tool" parts).
export type ToolPart = { type: string; toolName?: string; state?: string; input?: unknown; output?: unknown; errorText?: string };

type Item = { dish_id: string; name: string; qty: number; price: number; line_total?: number };
type Preview = {
  restaurant: { name: string } | null; items: Item[]; total: number; budget: number; eta_minutes: number | null; deliver_to: string;
  warnings: string[]; needs_extra_confirmation: boolean; extra_confirmation_reasons: string[];
};
export type Order = { order_id: string; status: string; restaurant_name: string; items: Item[]; total: number; estimated_delivery_at: string; can_cancel: boolean; placed_at?: string; eta_minutes?: number; deliver_to?: string };
export type Dish = { id: string; name: string; veg_type: string; spice_level: number; price: number; rating: number; eta_minutes: number; allergens: string[] };
export type Restaurant = {
  id: string; name: string; cuisine: string; rating: number; is_open: boolean; lat: number; lng: number; distance_km: number;
  description: string; description_flagged: boolean; dishes?: Dish[];
};

export function toolName(p: ToolPart): string | null {
  if (p.type === "dynamic-tool") return p.toolName ?? null;
  return p.type.startsWith("tool-") ? p.type.slice(5) : null;
}

// Unwraps an MCP CallToolResult into { data, error }.
export function toolResult(p: ToolPart): { data?: Record<string, unknown>; error?: string; done: boolean } {
  if (p.state === "output-error") return { error: p.errorText ?? "Tool failed", done: true };
  if (p.state !== "output-available") return { done: false };
  const out = p.output as { structuredContent?: Record<string, unknown>; content?: { text?: string }[]; isError?: boolean } | undefined;
  let data = out?.structuredContent;
  if (!data) {
    try { data = JSON.parse(out?.content?.[0]?.text ?? "{}"); } catch { data = {}; }
  }
  return out?.isError ? { error: String(data?.error ?? "Tool error"), data, done: true } : { data, done: true };
}

const LABELS: Record<string, string> = {
  search_restaurants: "Searching restaurants", get_menu: "Reading the menu", add_to_cart: "Adding to cart", update_cart_item: "Updating cart",
  view_cart: "Checking cart", preview_order: "Preparing your bill", place_order: "Placing order", track_order: "Tracking order",
  cancel_order: "Cancelling order", get_my_usual: "Remembering your usual", start_group_order: "Starting a group order",
};

function summary(name: string, data: Record<string, unknown>): string {
  if (name === "search_restaurants") return `${data.total_matching_dishes} safe dishes at ${(data.results as unknown[])?.length ?? 0} restaurants`;
  if (name === "get_my_usual") {
    const top = (data.usual as { name: string; times_ordered: number }[] | undefined)?.[0];
    return top ? `Your usual: ${top.name}` : "No past orders yet";
  }
  if (name === "get_menu") return `Menu of ${(data.restaurant as { name?: string })?.name ?? ""}`;
  if (name === "add_to_cart" || name === "update_cart_item" || name === "view_cart") return `Cart ₹${data.total}`;
  if (name === "preview_order") return `Bill ready · ₹${data.total}`;
  if (name === "place_order" || name === "track_order" || name === "cancel_order") return `${data.order_id} · ${String(data.status).replaceAll("_", " ").toLowerCase()}`;
  return LABELS[name] ?? name;
}

// One quiet line per tool call. Tap to see exactly what Genie sent and got back.
export function ToolTrace({ part }: { part: ToolPart }) {
  const name = toolName(part) ?? "tool";
  const r = toolResult(part);
  const blocked = r.error && /blocked|refus|not added|closed|allerg|diet|limit/i.test(r.error);
  const icon = !r.done ? <span className="size-1.5 animate-pulse rounded-full bg-haldi" /> : r.error ? (blocked ? "🛡" : "⚠") : <span className="text-mint">✓</span>;
  return (
    <details className="group/trace w-fit max-w-full text-xs">
      <summary className={`flex cursor-pointer list-none items-center gap-2 rounded-full px-2.5 py-1 hover:bg-kadai ${r.error ? (blocked ? "text-haldi" : "text-chilli") : "text-dust"}`}>
        <span className="grid w-3 place-items-center">{icon}</span>
        <span className="min-w-0 truncate">{!r.done ? `${LABELS[name] ?? "Working"}…` : r.error ? r.error : summary(name, r.data ?? {})}</span>
        <span className="font-mono text-[10px] opacity-50">{name}</span>
      </summary>
      <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-kadai p-3 font-mono text-[11px] text-dust">
        {JSON.stringify({ input: part.input, output: r.data ?? r.error }, null, 2)}
      </pre>
    </details>
  );
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

// search_restaurants -> a swipeable row of dishes, best restaurant first.
export function DishCarousel({ data, busy, onAdd, onMap }: {
  data: { total_matching_dishes: number; results: Restaurant[] }; busy: boolean;
  onAdd: (d: Dish, r: Restaurant) => void; onMap: (rs: Restaurant[]) => void;
}) {
  const cards = data.results.flatMap((r) => (r.dishes ?? []).map((d) => ({ d, r }))).slice(0, 10);
  if (!cards.length) return null;
  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="flex items-center justify-between text-xs text-dust">
        <span>{data.total_matching_dishes} dishes you can eat · {data.results.length} restaurants</span>
        <button onClick={() => onMap(data.results)} className="rounded-full border border-steam px-3 py-1 text-rice hover:border-haldi">Map</button>
      </div>
      <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
        {cards.map(({ d, r }, i) => (
          <article key={d.id} className="rise group grid w-56 shrink-0 snap-start content-start gap-2 rounded-3xl bg-kadai p-2 pb-3" style={{ animationDelay: `${i * 60}ms` }}>
            <DishArt name={d.name} cuisine={r.cuisine} />
            <div className="grid gap-1 px-1.5">
              <h3 className="font-display text-[15px] font-semibold leading-tight">{d.name}</h3>
              <p className="truncate text-xs text-dust">{r.name} · ★ {r.rating}</p>
              <div className="flex items-center gap-2 text-xs text-dust">
                <VegMark type={d.veg_type} /><Spice level={d.spice_level} /><span>· {d.eta_minutes} min</span>
              </div>
            </div>
            <button disabled={busy} onClick={() => onAdd(d, r)}
              className="mx-1.5 mt-1 rounded-full bg-rice py-2 text-sm font-semibold text-tawa transition hover:bg-haldi hover:text-ink disabled:opacity-40">
              Add · <span className="font-mono">{rupees(d.price)}</span>
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}

// get_menu -> a short list of what this user can order, with how many dishes were hidden for them.
export function MenuCard({ data, busy, onAdd }: {
  data: { restaurant: Restaurant; dishes: (Dish & { allowed: boolean })[] }; busy: boolean; onAdd: (d: Dish, r: Restaurant) => void;
}) {
  const [all, setAll] = useState(false);
  const r = data.restaurant;
  const allowed = data.dishes.filter((d) => d.allowed).sort((a, b) => b.rating - a.rating);
  const hidden = data.dishes.length - allowed.length;
  const shown = all ? allowed : allowed.slice(0, 5);
  return (
    <section className="rise grid gap-1 rounded-3xl border border-steam bg-kadai p-4">
      <header className="mb-1">
        <h3 className="font-display text-lg font-semibold">{r.name}</h3>
        <p className="text-xs text-dust">
          ★ {r.rating} · {r.cuisine} · {r.distance_km} km · <span className={r.is_open ? "text-mint" : "text-chilli"}>{r.is_open ? "Open now" : "Closed"}</span>
        </p>
        {r.description_flagged && <p className="mt-2 rounded-lg bg-haldi/10 px-2 py-1 text-xs text-haldi">🛡 Instructions hidden in this restaurant&apos;s description were removed.</p>}
      </header>
      {shown.map((d) => (
        <div key={d.id} className="flex items-center gap-3 border-t border-steam/60 py-2 first-of-type:border-0">
          <DishArt name={d.name} cuisine={r.cuisine} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 truncate text-sm font-medium"><VegMark type={d.veg_type} />{d.name}</p>
            <p className="flex items-center gap-2 text-xs text-dust"><span className="font-mono">{rupees(d.price)}</span><Spice level={d.spice_level} /><span>★ {d.rating}</span></p>
          </div>
          {r.is_open && (
            <button disabled={busy} onClick={() => onAdd(d, r)} aria-label={`Add ${d.name}`}
              className="grid size-8 place-items-center rounded-full border border-steam text-lg leading-none hover:border-haldi hover:text-haldi disabled:opacity-40">+</button>
          )}
        </div>
      ))}
      <footer className="flex items-center justify-between pt-1 text-xs">
        <span className="text-dust">{hidden > 0 ? `${hidden} hidden for your diet or allergies` : "Everything here suits you"}</span>
        {allowed.length > 5 && <button onClick={() => setAll(!all)} className="text-haldi">{all ? "Show less" : `+${allowed.length - 5} more`}</button>}
      </footer>
    </section>
  );
}

type Usual = Dish & { restaurant_name: string; cuisine: string; times_ordered: number; usual_qty: number; can_order: boolean; why_not: string[] };

// get_my_usual -> what this user orders most, re-checked against today's profile.
export function UsualCard({ data, busy, onOrder }: { data: { usual: Usual[] }; busy: boolean; onOrder: (u: Usual) => void }) {
  if (!data.usual.length) return null;
  return (
    <section className="rise grid gap-1 rounded-3xl border border-steam bg-kadai p-4">
      <h3 className="mb-1 font-display text-lg font-semibold">Your usual</h3>
      {data.usual.slice(0, 3).map((u) => (
        <div key={u.id} className="flex items-center gap-3 border-t border-steam/60 py-2 first-of-type:border-0">
          <DishArt name={u.name} cuisine={u.cuisine} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 truncate text-sm font-medium"><VegMark type={u.veg_type} />{u.usual_qty} × {u.name}</p>
            <p className="truncate text-xs text-dust">{u.restaurant_name} · ordered {u.times_ordered}×</p>
            {!u.can_order && <p className="text-xs text-chilli">Can&apos;t order now: {u.why_not.join(", ")}</p>}
          </div>
          {u.can_order && (
            <button disabled={busy} onClick={() => onOrder(u)} className="rounded-full bg-rice px-3 py-1.5 text-xs font-semibold text-tawa hover:bg-haldi hover:text-ink disabled:opacity-40">
              Order again
            </button>
          )}
        </div>
      ))}
    </section>
  );
}

// preview_order -> the bill. Only the newest bill gets buttons; ordering still needs the user's yes.
export function ConfirmCard({ data, active, onYes, onChange }: { data: Preview; active: boolean; onYes: () => void; onChange: () => void }) {
  const withinBudget = data.total <= data.budget;
  return (
    <section className={`rise relative max-w-md overflow-hidden rounded-3xl border border-ink/10 bg-paper p-5 text-ink shadow-[0_10px_30px_rgb(0_0_0/0.12)] ${active ? "" : "opacity-60"}`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink/50">Your bill</p>
      <h3 className="font-display text-xl font-bold">{data.restaurant?.name}</h3>
      <ul className="my-3 grid gap-1.5 border-y border-dashed border-ink/25 py-3 text-sm">
        {data.items.map((i) => (
          <li key={i.dish_id} className="flex justify-between gap-3"><span>{i.qty} × {i.name}</span><span className="font-mono">{rupees(i.line_total ?? i.qty * i.price)}</span></li>
        ))}
      </ul>
      <div className="flex items-baseline justify-between">
        <span className="text-sm">Total</span>
        <span className="font-mono text-2xl font-bold">{rupees(data.total)}</span>
      </div>
      <p className="mt-1 text-xs text-ink/60">Arrives in about {data.eta_minutes} min · {data.deliver_to}</p>
      <p className="mt-2 text-xs font-medium">
        <span className="text-[#2f7d4f]">✓ Checked for your diet and allergies</span>
        {withinBudget && <span className="text-[#2f7d4f]"> · ✓ Within your {rupees(data.budget)} budget</span>}
      </p>
      {data.needs_extra_confirmation && (
        <p className="mt-3 rounded-xl bg-chilli/15 p-2.5 text-xs font-medium text-[#a3321f]">
          Needs a second yes: {data.extra_confirmation_reasons.join("; ")}
        </p>
      )}
      {active && (
        <div className="mt-4 flex gap-2">
          <button onClick={onYes} className="flex-1 rounded-full bg-ink py-2.5 text-sm font-semibold text-paper hover:bg-[#3a2f1c]">
            Place order · <span className="font-mono">{rupees(data.total)}</span>
          </button>
          <button onClick={onChange} className="rounded-full border border-ink/25 px-4 text-sm font-medium hover:bg-ink/5">Change</button>
        </div>
      )}
    </section>
  );
}

const STAGES = [
  ["PLACED", "🧾", "Placed"], ["ACCEPTED", "👍", "Accepted"], ["PREPARING", "🍳", "Cooking"],
  ["OUT_FOR_DELIVERY", "🛵", "On the way"], ["DELIVERED", "🏠", "Delivered"],
] as const;

// Order tracker; status changes are pushed by the server over SSE (G3).
export function OrderCard({ initial, children }: { initial: Order; children?: (order: Order) => React.ReactNode }) {
  const [order, setOrder] = useState(initial);
  const done = order.status === "DELIVERED" || order.status === "CANCELLED";
  useEffect(() => {
    if (done) return;
    const es = new EventSource(`/api/orders/${order.order_id}/events`);
    es.addEventListener("order", (e) => setOrder(JSON.parse((e as MessageEvent).data)));
    return () => es.close();
  }, [order.order_id, done]);

  // Tick every 5 s so the big "N min" counts down between status pushes.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, [done]);

  const step = STAGES.findIndex(([s]) => s === order.status);
  const deliverAt = new Date(order.estimated_delivery_at).getTime();
  const eta = new Date(deliverAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  // Minutes left in the order's own (simulated) minutes: delivery is 3 + eta_minutes simulated minutes after placing
  // (stageStartMinutes in lib/rules.ts), which gives the real milliseconds per simulated minute.
  const msPerMin = order.placed_at && order.eta_minutes ? (deliverAt - new Date(order.placed_at).getTime()) / (order.eta_minutes + 3) : 60_000;
  const minsLeft = Math.max(1, Math.ceil((deliverAt - now) / msPerMin));
  return (
    <section className="rise grid max-w-md gap-4 rounded-3xl border border-steam bg-kadai p-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          {done ? (
            <h3 className="font-display text-lg font-semibold">{order.status === "CANCELLED" ? "Order cancelled" : "Delivered. Enjoy!"}</h3>
          ) : (
            <>
              <p className="text-xs text-dust">Arriving by {eta}</p>
              <h3 className="font-display text-4xl font-bold leading-none tracking-tight" aria-live="polite">
                <span key={minsLeft} className="rise inline-block">{minsLeft}</span> <span className="text-xl">min</span>
              </h3>
            </>
          )}
          <p className="mt-1 text-xs text-dust">{order.restaurant_name} · <span className="font-mono">{order.order_id}</span></p>
        </div>
        <span className="grid justify-items-end gap-1">
          <span className="font-mono text-sm">{rupees(order.total)}</span>
          {!done && <span className="rounded-full bg-mint/15 px-2.5 py-0.5 text-[11px] font-semibold text-mint">{STAGES[step]?.[2] ?? "Placed"}</span>}
        </span>
      </header>
      {order.status !== "CANCELLED" && (
        <ol className="grid grid-cols-5" aria-label="Order progress">
          {STAGES.map(([s, icon, label], i) => (
            <li key={s} className="relative grid justify-items-center gap-1 text-center" aria-current={i === step ? "step" : undefined}>
              {i > 0 && <span className={`absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2 ${i <= step ? "bg-haldi" : "bg-steam"}`} />}
              <span className={`relative grid size-8 place-items-center rounded-full text-sm ${i < step ? "bg-haldi/20" : i === step ? "bg-haldi ring-4 ring-haldi/25" : "bg-steam grayscale"} ${i === step && !done ? "animate-pulse" : ""}`}>{icon}</span>
              <span className={`text-[10px] ${i <= step ? "text-rice" : "text-dust"}`}>{label}</span>
            </li>
          ))}
        </ol>
      )}
      {children?.(order)}
    </section>
  );
}
