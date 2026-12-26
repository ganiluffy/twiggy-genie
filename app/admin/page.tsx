"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/client";

type AdminOrder = {
  order_id: string; status: string; restaurant_name: string; total: number; placed_at: string; deliver_to: string;
  items: { dish_id: string; name: string; qty: number }[]; customer: string; contact: string | null;
};
type Overview = {
  totals: { orders: number; revenue: number; customers: number; users: number };
  by_status: Record<string, number>;
  top_restaurants: { name: string; orders: number }[];
  orders: AdminOrder[];
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const STATUS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"];
const TONE: Record<string, string> = { DELIVERED: "text-mint", CANCELLED: "text-chilli" };
const label = (s: string) => s.replaceAll("_", " ").toLowerCase();

// Admin dashboard: every order across all users, refreshed every 10 seconds so statuses move on their own.
export default function AdminPage() {
  const router = useRouter();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const load = () =>
      apiFetch<Overview>("/api/admin/overview").then(setData).catch((err: Error) => {
        if (/admin login required/i.test(err.message)) router.replace("/admin/login");
        else setError(err.message);
      });
    load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [router]);

  if (error) {
    return (
      <main className="mx-auto grid max-w-md gap-3 px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold">{error}</h1>
        <Link href="/admin/login" className="text-haldi underline">Admin sign in</Link>
      </main>
    );
  }
  if (!data) return <main className="p-10 text-sm text-dust">Loading…</main>;

  const q = query.trim().toLowerCase();
  const shown = data.orders.filter((o) =>
    (filter === "ALL" || o.status === filter) &&
    (!q || [o.order_id, o.customer, o.contact ?? "", o.restaurant_name].some((v) => v.toLowerCase().includes(q))));

  return (
    <main className="mx-auto grid w-full grid-cols-1 max-w-6xl gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold">Twiggy admin</h1>
        <button onClick={() => apiFetch("/api/admin/logout", { method: "POST" }).finally(() => router.replace("/admin/login"))}
          className="rounded-full border border-steam px-4 py-1.5 text-sm hover:border-haldi">Log out</button>
      </div>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Totals">
        {[
          ["Orders", data.totals.orders.toLocaleString("en-IN")],
          ["Revenue (not cancelled)", rupees(data.totals.revenue)],
          ["Customers who ordered", data.totals.customers.toLocaleString("en-IN")],
          ["Accounts", data.totals.users.toLocaleString("en-IN")],
        ].map(([k, v]) => (
          <div key={k} className="rounded-3xl border border-steam bg-kadai p-4">
            <p className="text-xs text-dust">{k}</p>
            <p className="font-display text-2xl font-bold">{v}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-3 md:grid-cols-[1fr_18rem]">
        <div className="grid content-start gap-3 rounded-3xl border border-steam bg-kadai p-4">
          <div className="flex flex-wrap gap-2">
            {["ALL", ...STATUS].map((s) => (
              <button key={s} onClick={() => setFilter(s)} aria-pressed={filter === s}
                className={`rounded-full px-3 py-1 text-xs capitalize ${filter === s ? "bg-haldi text-ink" : "bg-steam text-dust"}`}>
                {s === "ALL" ? `all (${data.orders.length})` : `${label(s)} (${data.by_status[s] ?? 0})`}
              </button>
            ))}
          </div>
          <input placeholder="Search order id, customer, phone, email or restaurant" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-dust">
                <tr><th className="py-2 pr-3">Order</th><th className="pr-3">Customer</th><th className="pr-3">Restaurant and items</th><th className="pr-3">Total</th><th className="pr-3">Status</th><th>Placed</th></tr>
              </thead>
              <tbody>
                {shown.map((o) => (
                  <tr key={o.order_id} className="border-t border-steam/60 align-top">
                    <td className="whitespace-nowrap py-2 pr-3 font-mono text-xs">{o.order_id}</td>
                    <td className="pr-3">{o.customer}<div className="text-xs text-dust">{o.contact}</div></td>
                    <td className="pr-3">{o.restaurant_name}<div className="text-xs text-dust">{o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}</div></td>
                    <td className="pr-3 font-mono">{rupees(o.total)}</td>
                    <td className={`pr-3 capitalize ${TONE[o.status] ?? "text-haldi"}`}>{label(o.status)}</td>
                    <td className="whitespace-nowrap text-xs text-dust">{new Date(o.placed_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!shown.length && <p className="py-6 text-center text-sm text-dust">No orders match.</p>}
          </div>
        </div>
        <aside className="grid content-start gap-2 rounded-3xl border border-steam bg-kadai p-4">
          <h2 className="font-display font-semibold">Top restaurants</h2>
          {data.top_restaurants.map((r) => (
            <p key={r.name} className="flex justify-between text-sm"><span>{r.name}</span><span className="font-mono text-dust">{r.orders}</span></p>
          ))}
          {!data.top_restaurants.length && <p className="text-sm text-dust">No orders yet.</p>}
          <p className="mt-2 text-xs text-dust">Shows the latest 200 orders; refreshes every 10 seconds.</p>
        </aside>
      </section>
    </main>
  );
}
