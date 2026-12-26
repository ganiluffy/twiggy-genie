"use client";
import { useState } from "react";
import { Box, Head, itemsText, OrderActions, Pills, StageTag, useAdmin, when } from "@/components/Admin";
import type { AdminOrder } from "@/lib/admin";

const VIEWS = {
  now: (o: AdminOrder) => o.stage === "READY" || o.stage === "OUT_FOR_DELIVERY" || (o.stage === "PREPARING" && o.manual),
  done: (o: AdminOrder) => o.stage === "DELIVERED",
  problems: (o: AdminOrder) => !!o.delivery_issue || (o.stage === "CANCELLED" && !!o.courier),
};

// Deliveries: who takes each order, when it left, and any problem on the way.
export default function DeliveriesPage() {
  const [view, setView] = useState<keyof typeof VIEWS>("now");
  const { data, error, send } = useAdmin<{ orders: AdminOrder[] }>("orders?days=7", 5);
  const all = data?.orders ?? [], n = (v: keyof typeof VIEWS) => all.filter(VIEWS[v]).length;
  const ask = (o: AdminOrder, action: "courier" | "issue", question: string, value: string | null) => {
    const text = prompt(question, value ?? "")?.trim();
    if (text) send("order", { order_id: o.order_id, action, text });
  };
  return (
    <>
      <Head title="Deliveries" note={data ? "Last 7 days" : "Loading…"} error={error}>
        <Pills label="Show" value={view} onChange={setView} options={[["now", `Now ${n("now")}`], ["done", `Delivered ${n("done")}`], ["problems", `Problems ${n("problems")}`]]} />
      </Head>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {all.filter(VIEWS[view]).slice(0, 60).map((o) => (
          <Box key={o.order_id}>
            <div className="flex justify-between gap-2"><span className="font-mono text-sm">{o.order_id}</span><StageTag o={o} /></div>
            <p className="text-sm"><b>{o.customer}</b>{o.phone && ` · ${o.phone}`}<br />{o.deliver_to}<br /><span className="text-dust">{o.restaurant_name}: {itemsText(o)}</span></p>
            <p className="text-sm">Rider: <b>{o.courier ?? "not assigned"}</b> · {o.stage === "DELIVERED" ? `delivered ${when(o.timeline[4].at)}` : `${o.stage === "OUT_FOR_DELIVERY" ? `left ${when(o.timeline[3].at)}, ` : ""}expected ${when(o.estimated_delivery_at)}`}</p>
            {o.rider && <p className="text-xs text-dust">About {o.rider.km_away} km away, worked out from the time since it left. Not a GPS reading.</p>}
            {o.delivery_issue && <p className="text-sm text-chilli">Problem: {o.delivery_issue}</p>}
            <div className="flex flex-wrap gap-2">
              {o.stage !== "DELIVERED" && o.stage !== "CANCELLED" && <button className="linkpill" onClick={() => ask(o, "courier", "Rider's name", o.courier)}>{o.courier ? "Change rider" : "Assign rider"}</button>}
              {(o.stage === "OUT_FOR_DELIVERY" || o.stage === "DELIVERED") && <button className="linkpill" onClick={() => ask(o, "issue", "What went wrong?", o.delivery_issue)}>Report a problem</button>}
            </div>
            <OrderActions o={o} send={send} />
          </Box>
        ))}
      </div>
      {data && !n(view) && <p className="py-10 text-center text-dust">Nothing here.</p>}
    </>
  );
}
