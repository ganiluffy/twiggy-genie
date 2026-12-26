"use client";
import { useState } from "react";
import { Box, CsvButton, Head, Pills, RANGES, rupees, useAdmin } from "@/components/Admin";
import type { report } from "@/lib/admin";
import { CATEGORIES } from "@/lib/categories";

// One bar per row with its number written out, so it reads the same as a table.
function Bars({ rows, show = String }: { rows: { name: string; value: number }[]; show?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.some((r) => r.value)) return <p className="text-sm text-dust">No orders in these days.</p>;
  return (
    <ul className="grid gap-1.5 text-sm">
      {rows.map((r) => (
        <li key={r.name} title={`${r.name}: ${show(r.value)}`} className="grid grid-cols-[7.5rem_minmax(0,1fr)_4.5rem] items-center gap-2">
          <span className="truncate">{r.name}</span>
          <span className="h-2.5"><span className="block h-full rounded-r-sm bg-haldi" style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="text-right font-mono text-xs text-dust">{show(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}

export default function ReportsPage() {
  const [days, setDays] = useState<number>(7);
  const [cuisine, setCuisine] = useState("");
  const { data, error } = useAdmin<Awaited<ReturnType<typeof report>>>(`report?days=${days}&cuisine=${encodeURIComponent(cuisine)}`);
  if (!data) return <Head title="Reports" note={error ? undefined : "Loading…"} error={error} />;
  // Long ranges are easier to read by week.
  const step = days > 31 ? 7 : 1;
  const periods = Array.from({ length: Math.ceil(data.daily.length / step) }, (_, i) => data.daily.slice(i * step, i * step + step));
  const dayName = (d: string) => new Date(`${d}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const list = (l: { name: string; orders: number }[]) => l.map((d) => ({ name: d.name, value: d.orders }));
  return (
    <>
      <Head title="Reports" error={error}>
        <div className="flex flex-wrap items-center gap-2">
          <Pills label="Days" options={[...RANGES]} value={days} onChange={setDays} />
          <select aria-label="Cuisine" className="w-auto! rounded-full! py-1.5! text-sm" value={cuisine} onChange={(e) => setCuisine(e.target.value)}><option value="">All cuisines</option>{CATEGORIES.map((c) => <option key={c.cuisine}>{c.cuisine}</option>)}</select>
          <CsvButton name={`twiggy-daily-${days}-days`} head={["Day", "Orders", "Revenue"]} rows={data.daily.map((d) => [d.day, d.orders, d.amount])} />
        </div>
      </Head>
      <Box><p className="text-sm">{data.order_count} orders, {rupees(data.revenue)} revenue, {rupees(data.average_order)} average order, {data.average_prep} min average cooking time, {data.cancelled_percent}% cancelled, {data.delivery_issues} delivery problem(s).</p></Box>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Box title={step === 7 ? "Revenue by week" : "Revenue by day"}><Bars show={rupees} rows={periods.map((p) => ({ name: step === 7 ? `From ${dayName(p[0].day)}` : dayName(p[0].day), value: p.reduce((s, d) => s + d.amount, 0) }))} /></Box>
        <Box title="Busiest hours, by orders"><Bars rows={data.hours.map((n, h) => ({ name: `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`, value: n })).filter((h) => h.value)} /></Box>
        <Box title="Most ordered dishes"><Bars rows={list(data.top_dishes)} /></Box>
        <Box title="Least ordered dishes"><Bars rows={list(data.least_dishes)} /></Box>
        <Box title="Revenue by cuisine"><Bars show={rupees} rows={data.cuisines.map((c) => ({ name: c.name, value: c.amount }))} /></Box>
        <Box title="How customers pay, by orders"><Bars rows={list(data.payment_methods)} /></Box>
      </div>
    </>
  );
}
