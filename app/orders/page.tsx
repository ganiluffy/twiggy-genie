"use client";
import { PageLinks } from "@/components/PageLinks";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { OrderCard, type Order } from "@/components/ChatParts";
import { apiFetch } from "@/lib/client";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const when = (iso?: string) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";

// The user's own orders: live status for active ones, full history, and cancel while it's still allowed.
export default function OrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () => apiFetch<{ orders: Order[] }>("/api/orders").then((d) => setOrders(d.orders)).catch(() => router.push("/login")),
    [router],
  );
  useEffect(() => { load(); }, [load]);

  async function cancel(id: string) {
    if (!window.confirm(`Cancel order ${id}? This can't be undone.`)) return;
    setError("");
    try {
      await apiFetch(`/api/orders/${id}/cancel`, { method: "POST" });
    } catch (err) {
      setError((err as Error).message);
    }
    load();
  }

  return (
    <main className="mx-auto grid w-full grid-cols-1 max-w-2xl gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="font-display text-3xl font-bold">Your orders</h1>
        <PageLinks here="/orders" />
      </div>
      {error && <p role="alert" className="text-sm text-chilli">{error}</p>}
      {!orders ? (
        <p className="text-sm text-dust">Loading…</p>
      ) : !orders.length ? (
        <div className="grid gap-3 rounded-3xl border border-steam bg-kadai p-6">
          <p className="text-dust">No orders yet.</p>
          <Link href="/chat" className="w-fit rounded-full bg-haldi px-5 py-2 font-semibold text-ink">Ask Genie for something to eat</Link>
        </div>
      ) : (
        <div className="grid gap-4">
          {orders.map((o) => (
            <OrderCard key={`${o.order_id}-${o.status}`} initial={o}>
              {(live) => (
                <footer className="grid gap-2 border-t border-steam pt-3 text-sm">
                  <ul className="grid gap-0.5 text-dust">
                    {live.items.map((i) => <li key={i.dish_id}>{i.qty} × {i.name} <span className="font-mono">· {rupees(i.price * i.qty)}</span></li>)}
                  </ul>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-dust">
                    <span>Placed {when(live.placed_at)}{live.deliver_to ? ` · to ${live.deliver_to}` : ""}</span>
                    {live.can_cancel && (
                      <button onClick={() => cancel(live.order_id)} className="rounded-full border border-chilli px-3 py-1 text-chilli hover:bg-chilli/10">
                        Cancel order
                      </button>
                    )}
                  </div>
                </footer>
              )}
            </OrderCard>
          ))}
        </div>
      )}
    </main>
  );
}
