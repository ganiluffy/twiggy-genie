"use client";
import { useState } from "react";
import { Box, Head, itemsText, rupees, StageTag, Table, useAdmin, when } from "@/components/Admin";
import type { AdminOrder } from "@/lib/admin";

type Customer = { id: string; name: string; email: string | null; phone: string | null; city: string; diet: string; orders: number; spent: number; last_order: string | null };

export default function CustomersPage() {
  const [query, setQuery] = useState("");
  const [tests, setTests] = useState(false);
  const [open, setOpen] = useState<Customer | null>(null);
  const { data, error } = useAdmin<{ customers: Customer[] }>(`customers?q=${encodeURIComponent(query)}&tests=${tests ? 1 : 0}`);
  return (
    <>
      <Head title="Customers" note={data ? `${data.customers.length}${data.customers.length === 100 ? " most recent" : ""}` : "Loading…"} error={error}>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={tests} onChange={(e) => setTests(e.target.checked)} />Include automated test accounts</label>
      </Head>
      <input aria-label="Search customers" placeholder="Search name, email or phone" value={query} onChange={(e) => setQuery(e.target.value)} />
      {open && <CustomerOrders key={open.id} customer={open} onClose={() => setOpen(null)} />}
      <Box>
        <Table head={["Customer", "City", "Orders", "Spent", "Last order", ""]} empty="No customers match."
          rows={(data?.customers ?? []).map((c) => ({ key: c.id, cells: [<span key="n">{c.name || "No name"}<br /><span className="text-xs text-dust">{c.email ?? c.phone}</span></span>, c.city, c.orders, rupees(c.spent), when(c.last_order), <button key="o" className="linkpill" onClick={() => setOpen(c)}>Orders</button>] }))} />
      </Box>
    </>
  );
}

function CustomerOrders({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const { data, error } = useAdmin<{ orders: AdminOrder[] }>(`orders?days=90&user_id=${customer.id}`);
  return (
    <Box title={`${customer.name || customer.email || customer.phone}: orders in the last 90 days`}>
      {error && <p className="text-sm text-chilli">{error}</p>}
      <Table head={["Order", "Items", "Total", "Stage", "Placed"]} empty={data ? "No orders." : "Loading…"}
        rows={(data?.orders ?? []).map((o) => ({ key: o.order_id, cells: [<span key="i" className="font-mono text-xs">{o.order_id}</span>, `${o.restaurant_name}: ${itemsText(o)}`, rupees(o.total), <StageTag key="s" o={o} />, when(o.placed_at)] }))} />
      <button className="linkpill" onClick={onClose}>Close</button>
    </Box>
  );
}
