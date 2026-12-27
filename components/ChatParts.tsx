"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { DishArt, Spice, VegMark } from "./Food";
import { apiFetch } from "@/lib/client";
import { billHtml, type Bill } from "@/lib/bill";
import { distanceKm, riderPosition } from "@/lib/rules";

const TrackMap = dynamic(() => import("./TrackMap"), { ssr: false }); // Leaflet needs the browser

// A tool call as it appears in a chat message (MCP tools arrive as "dynamic-tool" parts).
export type ToolPart = { type: string; toolName?: string; state?: string; input?: unknown; output?: unknown; errorText?: string };

type Pay = "cash" | "upi" | "card";
type Item = { dish_id: string; name: string; qty: number; price: number; line_total?: number };
type Preview = {
  restaurant: { name: string } | null; items: Item[]; total: number; budget: number; eta_minutes: number | null; deliver_to: string;
  payment_method?: Pay; payment_label?: string; tip?: number; amount_to_pay?: number;
  warnings: string[]; needs_extra_confirmation: boolean; extra_confirmation_reasons: string[];
};
export type Order = { order_id: string; status: string; restaurant_name: string; items: Item[]; total: number; estimated_delivery_at: string; can_cancel: boolean; placed_at?: string; eta_minutes?: number; deliver_to?: string; payment_label?: string; tip?: number; amount_to_pay?: number; bill?: string;
  timeline?: { status: string; at: string }[]; route?: { restaurant: { lat: number; lng: number }; deliver_to: { lat: number; lng: number } } | null };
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
  if (name === "preview_order") return `Bill ready · ₹${data.amount_to_pay ?? data.total}`;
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
const PAY = [["cash", "💵 Cash"], ["upi", "📱 UPI"], ["card", "💳 Card"]] as const;
const TIPS = [0, 20, 30, 50];
const billRequest = (pay: Pay, tip: number) => `Pay by ${pay === "upi" ? "UPI" : pay} on delivery, ${tip ? `₹${tip} tip` : "no tip"}. Show me the bill again.`;

function Choice({ on, disabled, onClick, children }: { on: boolean; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button disabled={disabled} aria-pressed={on} onClick={onClick}
      className={`rounded-full px-2.5 py-1 font-medium ${on ? "bg-ink text-paper" : "border border-ink/25 hover:bg-ink/5 disabled:opacity-50"}`}>
      {children}
    </button>
  );
}

// Where it goes, how it's paid and the tip are part of the bill. Changing any of them asks Genie for a new bill (a new
// confirmation id), and place_order refuses an old id if the address changed after it.
function CheckoutDetails({ data, active, onAsk, pay, setPay, tip, setTip }: {
  data: Preview; active: boolean; onAsk: (text: string) => void; pay: Pay; setPay: (p: Pay) => void; tip: number; setTip: (t: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [address, setAddress] = useState(data.deliver_to.includes("(city centre)") ? "" : data.deliver_to.replace(/, [^,]+$/, ""));
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [note, setNote] = useState("");

  function locate() {
    if (!navigator.geolocation) return setNote("This browser can't share your location. Type the address instead.");
    setNote("Finding you…");
    navigator.geolocation.getCurrentPosition(
      (p) => { setCoords({ lat: p.coords.latitude, lng: p.coords.longitude }); setNote("📍 Location set. Add flat and street so the rider finds you."); },
      () => setNote("Location is blocked. Allow it in the address bar, or type the address."),
      { timeout: 10000 },
    );
  }
  async function save() {
    try {
      await apiFetch("/api/profile", { method: "PUT", body: { address: address.trim(), ...coords } });
      setEditing(false);
      onAsk(`I changed my delivery address to ${address.trim()}. ${billRequest(pay, tip)}`);
    } catch (e) {
      setNote((e as Error).message);
    }
  }

  return (
    <div className="mt-3 grid gap-2 rounded-2xl bg-ink/5 p-3 text-xs">
      <div className="flex items-start gap-2">
        <span aria-hidden>📍</span>
        <p className="flex-1"><span className="block text-ink/50">Deliver to</span><span className="font-medium">{data.deliver_to}</span></p>
        {active && !editing && <button onClick={() => setEditing(true)} className="rounded-full border border-ink/25 px-2.5 py-1 font-medium hover:bg-ink/5">Change</button>}
      </div>
      {editing && (
        <div className="grid gap-2">
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Flat, street, area" aria-label="Delivery address"
            className="rounded-xl border border-ink/20 bg-paper px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:border-ink/50 focus:ring-0" />
          <div className="flex flex-wrap gap-2">
            <button onClick={locate} className="rounded-full border border-ink/25 px-3 py-1.5 font-medium hover:bg-ink/5">📍 Use my current location</button>
            <button onClick={save} disabled={!address.trim()} className="rounded-full bg-ink px-3 py-1.5 font-semibold text-paper disabled:opacity-40">Save and update bill</button>
            <button onClick={() => setEditing(false)} className="px-2 text-ink/60 underline">Cancel</button>
          </div>
        </div>
      )}
      {note && <p className="text-ink/70">{note}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-ink/20 pt-2">
        <span className="w-full text-ink/60">How will you pay on delivery?</span>
        {PAY.map(([id, label]) => <Choice key={id} on={pay === id} disabled={!active} onClick={() => setPay(id)}>{label}</Choice>)}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-ink/20 pt-2">
        <span className="w-full text-ink/60">Add a tip for your rider?</span>
        {[...new Set([...TIPS, data.tip ?? 0])].map((t) => <Choice key={t} on={tip === t} disabled={!active} onClick={() => setTip(t)}>{t ? rupees(t) : "No tip"}</Choice>)}
      </div>
      <p className="text-ink/50">No online payment: you pay the rider when the food arrives.</p>
    </div>
  );
}

export function ConfirmCard({ data, active, onYes, onChange, onAsk }: { data: Preview; active: boolean; onYes: () => void; onChange: () => void; onAsk: (text: string) => void }) {
  const billPay = data.payment_method ?? "cash", billTip = data.tip ?? 0;
  const [pay, setPay] = useState<Pay>(billPay);
  const [tip, setTip] = useState(billTip);
  const changed = pay !== billPay || tip !== billTip; // picked something this bill doesn't say: they need a new bill first
  const toPay = data.total + tip;
  const withinBudget = toPay <= data.budget;
  return (
    <section className={`rise relative max-w-md overflow-hidden rounded-3xl border border-ink/10 bg-paper p-5 text-ink shadow-[0_10px_30px_rgb(0_0_0/0.12)] ${active ? "" : "opacity-60"}`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink/50">Your bill</p>
      <h3 className="font-display text-xl font-bold">{data.restaurant?.name}</h3>
      <ul className="my-3 grid gap-1.5 border-y border-dashed border-ink/25 py-3 text-sm">
        {data.items.map((i) => (
          <li key={i.dish_id} className="flex justify-between gap-3"><span>{i.qty} × {i.name}</span><span className="font-mono">{rupees(i.line_total ?? i.qty * i.price)}</span></li>
        ))}
      </ul>
      <p className="flex justify-between text-sm"><span>Food total <span className="text-ink/50">(no delivery fee or tax)</span></span><span className="font-mono">{rupees(data.total)}</span></p>
      {tip > 0 && <p className="flex justify-between text-sm"><span>Rider tip</span><span className="font-mono">{rupees(tip)}</span></p>}
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-semibold">To pay</span>
        <span className="font-mono text-2xl font-bold">{rupees(toPay)}</span>
      </div>
      <p className="mt-1 text-xs text-ink/60">Arrives in about {data.eta_minutes} min</p>
      <CheckoutDetails key={data.deliver_to} data={data} active={active} onAsk={onAsk} pay={pay} setPay={setPay} tip={tip} setTip={setTip} />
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
          <button onClick={changed ? () => onAsk(billRequest(pay, tip)) : onYes} className="flex-1 rounded-full bg-ink py-2.5 text-sm font-semibold text-paper hover:bg-[#3a2f1c]">
            {changed ? "Update bill" : "Place order"} · <span className="font-mono">{rupees(toPay)}</span>
          </button>
          <button onClick={onChange} className="rounded-full border border-ink/25 px-4 text-sm font-medium hover:bg-ink/5">Change</button>
        </div>
      )}
    </section>
  );
}

// The order's bill, the same text every MCP client gets. "Print or save" opens the print window (Save as PDF works there).
function BillButton({ order }: { order: Order }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (open) ref.current?.showModal(); }, [open]);
  return (
    <>
      <button onClick={() => setOpen(true)} className="linkpill w-fit">View bill</button>
      {open && (
        <dialog ref={ref} onClose={() => setOpen(false)} aria-label={`Bill for ${order.order_id}`} className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-3xl border border-steam bg-kadai p-5 text-rice backdrop:bg-black/60">
          {/* billHtml escapes every name */}
          <div className="receipt" dangerouslySetInnerHTML={{ __html: billHtml(order as unknown as Bill) }} />
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={() => window.print()} className="rounded-full bg-haldi px-4 py-2 text-sm font-semibold text-ink">Print or save as PDF</button>
            <button onClick={() => ref.current?.close()} className="linkpill">Close</button>
          </div>
        </dialog>
      )}
    </>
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
    // Only while the tab is visible, so a forgotten tab doesn't keep the database awake. Reopening sends the current state.
    let es: EventSource | undefined;
    const sync = () => {
      es?.close();
      if (document.hidden) return;
      es = new EventSource(`/api/orders/${order.order_id}/events`);
      es.addEventListener("order", (e) => setOrder(JSON.parse((e as MessageEvent).data)));
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => { es?.close(); document.removeEventListener("visibilitychange", sync); };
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
  // The rider leaves when OUT_FOR_DELIVERY starts and arrives at DELIVERED (same timestamps as the status).
  const leavesAt = new Date(order.timeline?.find((t) => t.status === "OUT_FOR_DELIVERY")?.at ?? deliverAt).getTime();
  const r = order.route;
  const riderKm = r && order.status === "OUT_FOR_DELIVERY"
    ? (({ lat, lng }) => Math.max(0.1, Math.round(distanceKm(lat, lng, r.deliver_to.lat, r.deliver_to.lng) * 10) / 10))(riderPosition(r.restaurant, r.deliver_to, leavesAt, deliverAt, now))
    : null;
  const riderLine = order.status === "OUT_FOR_DELIVERY" ? `🛵 Your rider is ${riderKm ?? "on the way"}${riderKm ? " km away" : ""}, about ${minsLeft} min`
    : order.status === "PREPARING" ? "🍳 Cooking now. Your rider picks it up as soon as it's ready."
    : "🧾 The restaurant is confirming your order.";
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
          {order.payment_label && <p className="text-xs text-dust">{order.payment_label}{order.tip ? ` · includes ${rupees(order.tip)} tip` : ""}</p>}
        </div>
        <span className="grid justify-items-end gap-1">
          <span className="font-mono text-sm">{rupees(order.amount_to_pay ?? order.total)}</span>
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
      {!done && r && (
        <div className="grid gap-2">
          <TrackMap route={r} leavesAt={leavesAt} arrivesAt={deliverAt} />
          <p className="text-sm" aria-live="polite">{riderLine}</p>
        </div>
      )}
      {order.bill && <BillButton order={order} />}
      {children?.(order)}
    </section>
  );
}
