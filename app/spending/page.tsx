"use client";
import { PageLinks } from "@/components/PageLinks";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/client";

type Bucket = { total: number; orders: number };
type Spending = {
  this_week: number; last_week: number; this_month: number; orders_this_month: number; avg_order_this_month: number;
  projected_month_total: number;
  budget: { monthly: number; weekly_guide: number; remaining: number; used_pct: number; status: "ok" | "near" | "over" } | null;
  weeks: (Bucket & { start: string })[]; months: (Bucket & { month: string })[];
  top_restaurants: { name: string; total: number }[];
  cheaper_swaps: {
    usual: { name: string; price: number; restaurant_name: string; times_ordered: number };
    swap: { name: string; price: number; restaurant_name: string }; saving_per_order: number;
  }[];
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const weekLabel = (start: string) => `${Number(start.slice(8))}/${Number(start.slice(5, 7))}`; // "23/11"
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short" });
const STATUS = {
  ok: { label: "On track", bar: "bg-mint", text: "text-mint", icon: "✓" },
  near: { label: "Close to the limit", bar: "bg-haldi", text: "text-haldi", icon: "!" },
  over: { label: "Over budget", bar: "bg-chilli", text: "text-chilli", icon: "✕" },
};

// One series of bars (one colour, no legend). Each bar is focusable and shows its value on hover or focus;
// an optional dashed guide line marks the weekly budget.
function Bars({ data, guide, guideLabel }: { data: { label: string; total: number; orders: number }[]; guide?: number; guideLabel?: string }) {
  const max = Math.max(...data.map((d) => d.total), guide ?? 0, 1);
  if (data.every((d) => !d.total)) return <p className="grid h-40 place-items-center rounded-2xl border border-dashed border-steam text-sm text-dust">No orders in this period yet.</p>;
  return (
    <div className="relative">
      <div className="flex h-40 items-end gap-2 border-b border-steam" role="list">
        {data.map((d, i) => (
          <div key={d.label} role="listitem" tabIndex={0} aria-label={`${d.label}: ${rupees(d.total)}, ${d.orders} orders`}
            className="group relative flex h-full min-w-0 flex-1 flex-col justify-end outline-none">
            <span className={`pointer-events-none mb-1 w-max rounded-lg ${i === data.length - 1 ? "ml-auto" : "mx-auto"} px-1.5 py-0.5 text-[11px] ${i === data.length - 1 ? "text-rice" : "bg-rice text-tawa opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"}`}>
              {rupees(d.total)}
            </span>
            <div className={`rounded-t-[4px] ${i === data.length - 1 ? "bg-haldi" : "bg-haldi/45"} group-hover:bg-haldi group-focus-visible:ring-2 group-focus-visible:ring-rice`}
              style={{ height: `${(d.total / max) * 100}%`, minHeight: d.total ? 3 : 0 }} />
          </div>
        ))}
      </div>
      {guide ? (
        <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-rice/50" style={{ bottom: `${(guide / max) * 160}px` }}>
          <span className="absolute left-0 -top-5 text-[11px] text-dust">{guideLabel}</span>
        </div>
      ) : null}
      <div className="mt-1.5 flex gap-2 text-[11px] text-dust">
        {data.map((d) => <span key={d.label} className="flex-1 truncate text-center">{d.label}</span>)}
      </div>
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-steam bg-kadai p-4">
      <p className="text-xs text-dust">{label}</p>
      <p className="mt-1 font-mono text-2xl font-semibold">{value}</p>
      {note && <p className="mt-1 text-xs text-dust">{note}</p>}
    </div>
  );
}

// AI budget manager: weekly and monthly spending, the monthly budget, and cheaper swaps for usual dishes.
export default function SpendingPage() {
  const router = useRouter();
  const [s, setS] = useState<Spending | null>(null);
  const [budgetInput, setBudgetInput] = useState("");
  const [msg, setMsg] = useState("");
  const [table, setTable] = useState(false);

  const load = useCallback(
    () => apiFetch<Spending>("/api/spending").then((d) => { setS(d); setBudgetInput(d.budget ? String(d.budget.monthly) : ""); })
      .catch(() => router.push("/login")),
    [router],
  );
  useEffect(() => { load(); }, [load]);

  async function saveBudget(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    const value = budgetInput.trim() ? Number(budgetInput) : null;
    try {
      await apiFetch("/api/profile", { method: "PUT", body: { monthly_budget: value } });
      setMsg(value ? "Monthly budget saved." : "Monthly budget removed.");
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  if (!s) return <main className="grid h-dvh place-items-center text-sm text-dust">Adding up your orders…</main>;
  const st = s.budget ? STATUS[s.budget.status] : null;
  const change = s.this_week - s.last_week;

  return (
    <main className="mx-auto grid w-full grid-cols-1 max-w-3xl gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="font-display text-3xl font-bold">Spending</h1>
        <PageLinks here="/spending" />
      </div>

      {/* The month against the budget: the one number that matters most here. */}
      <section className="grid grid-cols-1 gap-4 rounded-3xl border border-steam bg-kadai p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-sm text-dust">This month</p>
            <p className="font-display text-5xl font-bold tracking-tight">{rupees(s.this_month)}</p>
          </div>
          {s.budget && st && (
            <p className={`flex items-center gap-1.5 text-sm font-semibold ${st.text}`}>
              <span aria-hidden className="grid size-5 place-items-center rounded-full border border-current text-[11px]">{st.icon}</span>{st.label}
            </p>
          )}
        </div>
        {s.budget ? (
          <div>
            <div className="h-2 overflow-hidden rounded-full bg-steam" role="meter" aria-label="Monthly budget used"
              aria-valuemin={0} aria-valuemax={s.budget.monthly} aria-valuenow={s.this_month}>
              <div className={`h-full rounded-full ${st!.bar}`} style={{ width: `${Math.min(100, s.budget.used_pct)}%` }} />
            </div>
            <p className="mt-2 text-sm text-dust">
              {s.budget.used_pct}% of {rupees(s.budget.monthly)} ·{" "}
              {s.budget.remaining >= 0 ? `${rupees(s.budget.remaining)} left` : `${rupees(-s.budget.remaining)} over`} ·
              at this pace about {rupees(s.projected_month_total)} by month end
            </p>
          </div>
        ) : (
          <p className="text-sm text-dust">Set a monthly budget and Genie will warn you, and ask twice, before an order takes you past it.</p>
        )}
        <form onSubmit={saveBudget} className="flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="mb" className="text-dust">Monthly food budget ₹</label>
          <input id="mb" inputMode="numeric" pattern="[0-9]*" value={budgetInput} onChange={(e) => setBudgetInput(e.target.value.replace(/\D/g, ""))}
            placeholder="e.g. 4000" className="w-28 rounded-xl border-steam bg-tawa font-mono" />
          <button className="rounded-full bg-haldi px-4 py-2 font-semibold text-ink hover:brightness-110">Save</button>
          {msg && <span role="status" className="text-dust">{msg}</span>}
        </form>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="This week" value={rupees(s.this_week)}
          note={s.last_week || s.this_week ? `${change >= 0 ? "+" : "−"}${rupees(Math.abs(change))} vs last week` : "No orders yet"} />
        <Tile label="Weekly guide" value={s.budget ? rupees(s.budget.weekly_guide) : "—"} note={s.budget ? "monthly budget ÷ weeks" : "set a budget"} />
        <Tile label="Orders this month" value={String(s.orders_this_month)} />
        <Tile label="Average order" value={s.orders_this_month ? rupees(s.avg_order_this_month) : "—"} />
      </section>

      <section className="grid grid-cols-1 gap-8 rounded-3xl border border-steam bg-kadai p-5 sm:grid-cols-2">
        <div className="grid grid-cols-1 gap-4">
          <h2 className="font-display text-lg font-semibold">Last 8 weeks <span className="text-xs font-normal text-dust">(from Monday)</span></h2>
          <Bars data={s.weeks.map((w) => ({ label: weekLabel(w.start), total: w.total, orders: w.orders }))}
            guide={s.budget?.weekly_guide} guideLabel="weekly guide" />
        </div>
        <div className="grid grid-cols-1 gap-4">
          <h2 className="font-display text-lg font-semibold">Last 6 months</h2>
          <Bars data={s.months.map((m) => ({ label: monthLabel(m.month), total: m.total, orders: m.orders }))}
            guide={s.budget?.monthly} guideLabel="monthly budget" />
        </div>
        <button onClick={() => setTable(!table)} className="w-fit text-xs text-dust underline sm:col-span-2">{table ? "Hide" : "Show"} the numbers as a table</button>
        {table && (
          <table className="text-sm sm:col-span-2">
            <thead className="text-left text-xs text-dust"><tr><th className="py-1 font-normal">Week from</th><th className="font-normal">Spent</th><th className="font-normal">Orders</th></tr></thead>
            <tbody>
              {s.weeks.map((w) => <tr key={w.start} className="border-t border-steam"><td className="py-1">{weekLabel(w.start)}</td><td className="font-mono">{rupees(w.total)}</td><td>{w.orders}</td></tr>)}
            </tbody>
          </table>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <section className="grid content-start gap-3">
          <h2 className="font-display text-lg font-semibold">Cheaper swaps</h2>
          {s.cheaper_swaps.length ? s.cheaper_swaps.map((c) => (
            <div key={c.usual.name + c.swap.name} className="grid grid-cols-1 gap-1 rounded-2xl border border-steam bg-kadai p-4 text-sm">
              <p className="text-dust">Instead of <span className="text-rice">{c.usual.name}</span> ({rupees(c.usual.price)}, ordered {c.usual.times_ordered}×)</p>
              <p>try <span className="font-semibold">{c.swap.name}</span> from {c.swap.restaurant_name} at {rupees(c.swap.price)}</p>
              <p className="font-semibold text-mint">Save {rupees(c.saving_per_order)} each time</p>
            </div>
          )) : <p className="text-sm text-dust">Order a few times and Genie will suggest cheaper versions of your usual dishes here.</p>}
        </section>
        <section className="grid content-start gap-3">
          <h2 className="font-display text-lg font-semibold">Where it went this month</h2>
          {s.top_restaurants.length ? (
            <ul className="grid grid-cols-1 gap-2 text-sm">
              {s.top_restaurants.map((r) => (
                <li key={r.name} className="grid grid-cols-1 gap-1">
                  <div className="flex justify-between"><span>{r.name}</span><span className="font-mono">{rupees(r.total)}</span></div>
                  <div className="h-1.5 rounded-full bg-steam"><div className="h-full rounded-full bg-haldi/70" style={{ width: `${(r.total / s.top_restaurants[0].total) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-dust">No orders this month yet.</p>}
          <Link href="/chat" className="mt-2 w-fit rounded-full border border-steam px-4 py-2 text-sm hover:border-haldi">Ask Genie: &quot;help me save on food&quot;</Link>
        </section>
      </div>
    </main>
  );
}
