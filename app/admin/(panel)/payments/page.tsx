"use client";
import { useState } from "react";
import { Box, CsvButton, Head, Pills, RANGES, rupees, Table, useAdmin, when } from "@/components/Admin";
import type { AdminOrder } from "@/lib/admin";

const STATES = ["to confirm", "due on delivery", "collected", "nothing due"] as const;

// Payments are taken at the door (cash, UPI or card), so there is no online charge, failure or refund to show.
// "Collected" appears only after staff confirm it here.
export default function PaymentsPage() {
  const [days, setDays] = useState<number>(7);
  const [state, setState] = useState<string>("all");
  const { data, error, send } = useAdmin<{ orders: AdminOrder[] }>(`orders?days=${days}`, 15);
  const all = data?.orders ?? [], of = (s: string) => all.filter((o) => s === "all" || o.payment === s), shown = of(state);
  return (
    <>
      <Head title="Payments" note="Pay on delivery. An order counts as paid only when you confirm it." error={error}><Pills label="Days" options={[...RANGES]} value={days} onChange={setDays} /></Head>
      <Pills label="Payment status" value={state} onChange={setState} options={[["all", `All ${all.length}`], ...STATES.map((s) => [s as string, `${s[0].toUpperCase()}${s.slice(1)} ${of(s).length}`] as const)]} />
      <Box>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <b>{rupees(shown.reduce((s, o) => s + (o.amount_to_pay ?? 0), 0))} in {shown.length} order(s)</b>
          <CsvButton name={`twiggy-payments-${days}-days`} head={["Order", "Customer", "Restaurant", "Amount", "Of which tip", "Method", "Status", "Placed", "Confirmed"]} rows={shown.map((o) => [o.order_id, o.customer, o.restaurant_name, o.amount_to_pay, o.tip, o.payment_label, o.payment, o.placed_at, o.paid_at])} />
        </div>
        <Table head={["Order", "Customer", "Amount", "Method", "Status", "Placed"]} empty={data ? "No payments here." : "Loading…"}
          rows={shown.slice(0, 100).map((o) => ({ key: o.order_id, cells: [<span key="i" className="font-mono text-xs">{o.order_id}</span>, o.customer, `${rupees(o.amount_to_pay)}${o.tip ? ` (tip ${rupees(o.tip)})` : ""}`, o.payment_label,
            o.payment === "to confirm" ? <button key="b" className="linkpill" onClick={() => send("order", { order_id: o.order_id, action: "collect" })}>Confirm collected</button> : `${o.payment}${o.paid_at ? `, ${when(o.paid_at)}` : ""}`, when(o.placed_at)] }))} />
        {shown.length > 100 && <p className="text-xs text-dust">Showing the newest 100. The CSV has all {shown.length}.</p>}
      </Box>
    </>
  );
}
