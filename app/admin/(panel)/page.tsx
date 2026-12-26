"use client";
import Link from "next/link";
import { useState } from "react";
import { Box, Head, itemsText, Pills, RANGES, rupees, StageTag, Table, useAdmin, when, words } from "@/components/Admin";
import type { overview } from "@/lib/admin";
import { ADMIN_STAGES } from "@/lib/rules";

// Dashboard: what needs a person now, then the numbers for the chosen days. Refreshes every 10 seconds.
export default function Dashboard() {
  const [days, setDays] = useState<number>(1);
  const { data, error, reload } = useAdmin<Awaited<ReturnType<typeof overview>>>(`overview?days=${days}`, 10);
  if (!data) return <Head title="Dashboard" note={error ? undefined : "Loading…"} error={error} />;
  const cooking = data.orders.filter((o) => o.stage === "ACCEPTED" || o.stage === "PREPARING");
  const stats: [string, string | number][] = [
    ["Orders", data.order_count], ["Revenue, not cancelled", rupees(data.revenue)], ["Average order", rupees(data.average_order)], ["Average prep time", `${data.average_prep} min`],
    ["Payment confirmed", rupees(data.collected)], ["Payment to confirm", rupees(data.to_confirm)], ["Cancelled", `${data.cancelled_percent}%`], ["In the kitchen now", cooking.length],
  ];
  return (
    <>
      <Head title="Dashboard" error={error}>
        <div className="flex flex-wrap gap-2"><Pills label="Days" options={[...RANGES]} value={days} onChange={setDays} /><button onClick={reload} className="linkpill self-center">Refresh</button></div>
      </Head>
      <Box title="Needs you now">
        {data.attention.items.map((a) => <Link key={a.text} href={a.href} className="linkpill whitespace-normal!">{a.text} →</Link>)}
        {!data.attention.items.length && <p className="text-sm text-dust">Nothing right now.</p>}
        <p className="text-xs text-dust">{data.attention.manual_restaurants} restaurant(s) accept orders by hand, the rest run on autopilot. {data.attention.closed_restaurants} closed.</p>
      </Box>
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Totals">
        {stats.map(([k, v]) => <div key={k} className="card rounded-3xl p-4"><p className="text-xs text-dust">{k}</p><p className="font-display text-2xl font-bold">{v}</p></div>)}
      </section>
      <Box title="Orders by stage">
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">{ADMIN_STAGES.map((s) => <li key={s} className="capitalize">{words(s)} <b className="font-mono">{data.stages[s] ?? 0}</b></li>)}</ul>
      </Box>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {([["Most ordered dishes", data.top_dishes], ["Best cuisines", data.cuisines], ["Top restaurants", data.restaurants]] as const).map(([title, list]) => (
          <Box key={title} title={title}>
            {list.slice(0, 5).map((d) => <p key={d.name} className="flex justify-between gap-3 text-sm"><span>{d.name}</span><span className="font-mono text-dust">{d.orders}</span></p>)}
            {!list.length && <p className="text-sm text-dust">No orders yet.</p>}
          </Box>
        ))}
      </div>
      <Box title="Recent orders">
        <Table head={["Order", "Customer", "Restaurant and items", "Total", "Stage", "Placed"]} empty="No orders in these days."
          rows={data.orders.slice(0, 10).map((o) => ({ key: o.order_id, cells: [<span key="i" className="font-mono text-xs">{o.order_id}</span>, o.customer, <span key="r">{o.restaurant_name}<br /><span className="text-xs text-dust">{itemsText(o)}</span></span>, rupees(o.total), <StageTag key="s" o={o} />, when(o.placed_at)] }))} />
      </Box>
    </>
  );
}
