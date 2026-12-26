"use client";
import { useState } from "react";
import { Box, Head, useAdmin } from "@/components/Admin";

type Shop = { id: string; name: string; city: string; cuisine: string; open_hours: string; is_open: boolean; manual_orders: boolean; delay_minutes: number };

// Open or pause a restaurant, choose who moves its orders, and add a delay when the kitchen is busy.
export default function RestaurantsPage() {
  const [query, setQuery] = useState("");
  const { data, error, send } = useAdmin<{ restaurants: Shop[] }>("restaurants", 15);
  const q = query.trim().toLowerCase();
  const shown = (data?.restaurants ?? []).filter((r) => `${r.name} ${r.city} ${r.cuisine} ${r.id}`.toLowerCase().includes(q));
  const toggle = (r: Shop) => {
    if (!r.is_open) return send("restaurant", { id: r.id, is_open: true });
    const reason = prompt(`Stop new orders at ${r.name}? Orders already placed carry on. Reason:`, "Kitchen is too busy");
    if (reason !== null) send("restaurant", { id: r.id, is_open: false, reason: reason.trim() });
  };
  return (
    <>
      <Head title="Restaurants" note={data ? `${shown.filter((r) => r.is_open).length} open of ${shown.length}` : "Loading…"} error={error} />
      <input aria-label="Search restaurants" placeholder="Search name, city or cuisine" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((r) => (
          <Box key={r.id}>
            <p className="flex justify-between gap-2"><b>{r.name}</b><span className={`text-sm font-semibold ${r.is_open ? "text-mint" : "text-chilli"}`}>{r.is_open ? "Open" : "Not taking orders"}</span></p>
            <p className="text-xs text-dust">{r.city} · {r.cuisine} · usual hours {r.open_hours} · {r.id}</p>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={r.manual_orders} onChange={(e) => send("restaurant", { id: r.id, manual_orders: e.target.checked })} />
              Staff accept each new order
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button className="linkpill" onClick={() => toggle(r)}>{r.is_open ? "Pause new orders" : "Open"}</button>
              <select aria-label={`Extra delay at ${r.name}`} className="w-auto! rounded-full! py-1! text-sm" value={r.delay_minutes} onChange={(e) => send("restaurant", { id: r.id, delay_minutes: Number(e.target.value) })}>
                {[...new Set([0, 10, 20, 30, 45, r.delay_minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m ? `Busy: +${m} min` : "No delay"}</option>)}
              </select>
            </div>
          </Box>
        ))}
      </div>
      <p className="text-xs text-dust">With &ldquo;Staff accept each new order&rdquo; off, orders run on autopilot: they move through every stage on a timer.</p>
    </>
  );
}
