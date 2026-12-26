"use client";
import { useEffect, useRef, useState } from "react";
import { Head, itemsText, OrderActions, Pills, RANGES, rupees, StageTag, useAdmin, useMe, when, words } from "@/components/Admin";
import type { AdminOrder } from "@/lib/admin";
import { ADMIN_STAGES, type AdminStage } from "@/lib/rules";

// Live orders: one tab per stage, with the next steps on each order. Reloads every 5 seconds.
export default function OrdersPage() {
  const [days, setDays] = useState<number>(1);
  const [stage, setStage] = useState<AdminStage | "ALL">("ALL");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const { data, error, send } = useAdmin<{ orders: AdminOrder[] }>(`orders?days=${days}`, 5);
  const all = data?.orders ?? [], q = query.trim().toLowerCase();
  const count = (s: AdminStage) => all.filter((o) => o.stage === s).length;
  const shown = all.filter((o) => (stage === "ALL" || o.stage === stage)
    && (!q || [o.order_id, o.customer, o.email, o.phone, o.restaurant_name].some((v) => v?.toLowerCase().includes(q))));
  return (
    <>
      <Head title="Live orders" note={data ? "New orders appear on their own." : "Loading…"} error={error}><Pills label="Days" options={[...RANGES]} value={days} onChange={setDays} /></Head>
      <Pills label="Stage" value={stage} onChange={setStage} options={[["ALL", `All ${all.length}`], ...ADMIN_STAGES.map((s) => [s, `${words(s).replace(/^./, (c) => c.toUpperCase())} ${count(s)}`] as const)]} />
      <input aria-label="Search orders" placeholder="Search order id, customer, phone, email or restaurant" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {shown.slice(0, 60).map((o) => (
          <article key={o.order_id} className="card grid min-w-0 content-start gap-2 rounded-3xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><button onClick={() => setOpen(o.order_id)} className="linkpill font-mono">{o.order_id} →</button><StageTag o={o} /></div>
            <p className="text-sm"><b>{o.restaurant_name}</b> for {o.customer} · {rupees(o.total)} · {when(o.placed_at)}</p>
            <p className="text-sm text-dust">{itemsText(o)}</p>
            <p className="text-xs text-dust">{o.manual ? "Run by staff" : "On autopilot"}{o.cancel_reason && ` · ${o.cancel_reason}`}</p>
            <OrderActions o={o} send={send} />
          </article>
        ))}
      </div>
      {data && !shown.length && <p className="py-6 text-center text-sm text-dust">No orders here.</p>}
      {shown.length > 60 && <p className="text-center text-sm text-dust">Showing the newest 60 of {shown.length}. Search to find an older one.</p>}
      {open && <OrderDialog id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

type Detail = { order: AdminOrder; log: { at: string; actor: string; role: string; action: string; detail: string }[] };

function OrderDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { permissions } = useMe();
  const { data, error, send } = useAdmin<Detail>(`order?id=${id}`, 5);
  useEffect(() => { ref.current?.showModal(); }, []);
  const o = data?.order;
  return (
    <dialog ref={ref} onClose={onClose} aria-label={`Order ${id}`} className="card m-auto w-[min(40rem,calc(100vw-2rem))] rounded-3xl p-5 text-rice backdrop:bg-black/60">
      <div className="grid grid-cols-1 gap-4">
        {error && <p role="alert" className="text-sm text-chilli">{error}</p>}
        {!o ? <p className="text-sm text-dust">Loading…</p> : (
          <>
            <div className="receipt grid gap-2 bg-kadai text-sm">
              <h2 className="font-display text-xl font-bold">{o.restaurant_name}</h2>
              <p className="font-mono">{o.order_id} · {when(o.placed_at)}</p>
              <p>{o.customer}<br />{o.deliver_to}</p>
              <ul className="grid gap-1 border-y border-steam py-2">
                {o.items.map((i) => <li key={i.dish_id} className="flex justify-between gap-3"><span>{i.qty} × {i.name}</span><span className="font-mono">{rupees((i.price ?? 0) * i.qty)}</span></li>)}
              </ul>
              <p className="flex justify-between"><span>Food total (no delivery fee or tax)</span><span className="font-mono">{rupees(o.total)}</span></p>
              <p className="flex justify-between"><span>Rider tip</span><span className="font-mono">{rupees(o.tip)}</span></p>
              <p className="flex justify-between font-semibold"><span>To pay</span><span className="font-mono">{rupees(o.amount_to_pay)}</span></p>
              <p>{o.payment_label}: {o.payment}</p>
            </div>
            <p className="flex flex-wrap items-center gap-2 text-sm"><StageTag o={o} />{o.stage === "CANCELLED" ? o.cancel_reason && ` · ${o.cancel_reason}` : ` · cooked by ${when(o.ready_by)} · delivery ${when(o.estimated_delivery_at)}`}</p>
            {o.avoid.length > 0 && <p className="text-sm text-chilli">Must not contain: {o.avoid.map(words).join(", ")}</p>}
            <div className="flex flex-wrap gap-2">
              {o.phone && <a className="linkpill" href={`tel:${o.phone}`}>Call customer</a>}
              {o.email && <a className="linkpill" href={`mailto:${o.email}?subject=${encodeURIComponent(`Your Twiggy order ${o.order_id}`)}`}>Email customer</a>}
              <button className="linkpill" onClick={() => window.print()}>Print receipt</button>
              {o.payment === "to confirm" && permissions.includes("payments") && <button className="linkpill" onClick={() => send("order", { order_id: id, action: "collect" })}>Confirm payment collected</button>}
            </div>
            <OrderActions o={o} send={send} />
            <div>
              <h3 className="font-display font-semibold">What staff did</h3>
              {data.log.map((l) => <p key={l.at + l.action} className="text-sm">{when(l.at)} · {l.actor} ({words(l.role)}): {words(l.action)}{l.detail && `, ${l.detail}`}</p>)}
              {!data.log.length && <p className="text-sm text-dust">No staff actions. The order moved on autopilot.</p>}
            </div>
          </>
        )}
        <button onClick={() => ref.current?.close()} className="linkpill">Close</button>
      </div>
    </dialog>
  );
}
