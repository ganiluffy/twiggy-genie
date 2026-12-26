"use client";
import { useEffect, useState } from "react";
import { Box, Head, OrderActions, StageTag, useAdmin, words } from "@/components/Admin";
import type { AdminOrder } from "@/lib/admin";

// Kitchen screen: oldest order first, no customer names or prices. Each ticket shows what the customer must not eat, and
// "Cook together" adds up the same dish across tickets so it can be made in one go. Reloads every 5 seconds.
export default function KitchenPage() {
  const { data, error, send } = useAdmin<{ orders: AdminOrder[] }>("orders?days=2", 5);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const tickets = (data?.orders ?? []).filter((o) => ["PLACED", "ACCEPTED", "PREPARING", "READY"].includes(o.stage)).sort((a, b) => a.placed_at.localeCompare(b.placed_at));

  // Same dish, same restaurant, not cooked yet, on more than one ticket.
  const batch = new Map<string, { id: string; name: string; shop: string; qty: number; tickets: number }>();
  for (const o of tickets) if (o.stage === "ACCEPTED" || o.stage === "PREPARING") for (const i of o.items) {
    const b = batch.get(i.dish_id) ?? { id: i.dish_id, name: i.name, shop: o.restaurant_name, qty: 0, tickets: 0 };
    batch.set(i.dish_id, { ...b, qty: b.qty + i.qty, tickets: b.tickets + 1 });
  }
  const together = [...batch.values()].filter((b) => b.tickets > 1);
  const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

  return (
    <>
      <Head title="Kitchen" note={data ? `${tickets.length} open ticket(s), oldest first` : "Loading…"} error={error} />
      {together.length > 0 && <Box title="Cook together">{together.map((b) => <p key={b.id} className="text-lg"><b className="font-mono">{b.qty} ×</b> {b.name} <span className="text-sm text-dust">for {b.tickets} tickets, {b.shop}</span></p>)}</Box>}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {tickets.map((o) => {
          const left = Date.parse(o.ready_by) - now;
          return (
            <article key={o.order_id} className="card grid content-start gap-3 rounded-3xl p-4">
              <div className="flex justify-between gap-2"><span className="font-mono text-sm">{o.order_id}</span><StageTag o={o} /></div>
              <p className="text-xs text-dust">{o.restaurant_name} · waiting {clock(now - Date.parse(o.placed_at))}{o.stage === "PREPARING" && left > 0 && ` · ready in ${clock(left)}`}</p>
              <ul className="grid gap-2">
                {o.items.map((i) => (
                  <li key={i.dish_id} className="flex items-center justify-between gap-2 text-lg">
                    <span><b className="font-mono">{i.qty} ×</b> {i.name}</span>
                    <button className="linkpill" onClick={() => confirm(`Mark ${i.name} as sold out? Customers can't order it until it's back on the menu.`) && send("dish-state", { id: i.dish_id, action: "sold_out" })}>Sold out</button>
                  </li>
                ))}
              </ul>
              {o.avoid.length > 0 && <p className="rounded-2xl border border-chilli p-2 text-sm font-semibold text-chilli">⚠ Allergic to {o.avoid.map(words).join(", ")}</p>}
              {o.diet !== "nonveg" && <p className="text-sm">Customer eats {o.diet === "eggetarian" ? "veg and egg" : words(o.diet)} only</p>}
              <OrderActions o={o} send={send} />
            </article>
          );
        })}
      </div>
      {data && !tickets.length && <p className="py-10 text-center text-dust">No orders to cook.</p>}
    </>
  );
}
