"use client";
import { useState } from "react";
import { Box, Head, Table, useAdmin, when, words, type Send } from "@/components/Admin";

type Member = { id: string; name: string; email: string; role: string; restaurant_id: string | null; restaurant_name: string | null; disabled: boolean; last_active: string | null };
type Shop = { id: string; name: string; city: string };
const ROLES = [["manager", "Manager: everything except staff"], ["order_manager", "Order manager: orders, kitchen, deliveries, customers, payments"], ["kitchen", "Kitchen: kitchen screen only"], ["delivery_manager", "Delivery manager: deliveries only"]];

// Staff accounts (owner only). They sign in at /admin/login; the server checks their role on every request.
export default function StaffPage() {
  const [editing, setEditing] = useState<Member | "new" | null>(null);
  const shops = useAdmin<{ restaurants: Shop[] }>("restaurants").data?.restaurants ?? [];
  const { data, error, send } = useAdmin<{ staff: Member[] }>("staff");
  return (
    <>
      <Head title="Staff" note="Staff sign in at /admin/login with the email and password you set here." error={error}>
        <button onClick={() => setEditing("new")} className="press rounded-full bg-haldi px-4 py-2 text-sm font-semibold text-ink">Add staff</button>
      </Head>
      {editing && <StaffForm key={editing === "new" ? "new" : editing.id} member={editing === "new" ? null : editing} shops={shops} send={send} onClose={() => setEditing(null)} />}
      <Box>
        <Table head={["Name", "Role", "Restaurant", "Status", "Last change made", ""]} empty={data ? "No staff yet. You are the owner." : "Loading…"}
          rows={(data?.staff ?? []).map((m) => ({ key: m.id, cells: [<span key="n">{m.name}<br /><span className="text-xs text-dust">{m.email}</span></span>, <span key="r" className="capitalize">{words(m.role)}</span>, m.restaurant_name ?? "All", m.disabled ? "Disabled" : "Active", when(m.last_active), <button key="e" className="linkpill" onClick={() => setEditing(m)}>Edit</button>] }))} />
      </Box>
    </>
  );
}

function StaffForm({ member, shops, send, onClose }: { member: Member | null; shops: Shop[]; send: Send; onClose: () => void }) {
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const ok = await send("staff", { id: member?.id, name: f.get("name"), email: f.get("email"), role: f.get("role"), restaurant_id: f.get("restaurant_id") || null, password: f.get("password") || undefined, disabled: f.has("disabled") });
    if (ok) onClose();
  }
  return (
    <form onSubmit={submit} autoComplete="off" className="card grid grid-cols-1 gap-3 rounded-3xl p-4 md:grid-cols-2">
      <label className="grid gap-1 text-sm">Name<input name="name" required maxLength={100} defaultValue={member?.name} /></label>
      <label className="grid gap-1 text-sm">Email<input name="email" type="email" required defaultValue={member?.email} /></label>
      <label className="grid gap-1 text-sm">Role<select name="role" defaultValue={member?.role ?? "kitchen"}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Restaurant<select key={shops.length} name="restaurant_id" defaultValue={member?.restaurant_id ?? ""}><option value="">All restaurants</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}, {s.city}</option>)}</select></label>
      <label className="grid gap-1 text-sm">{member ? "New password (empty = keep)" : "First password"}<input name="password" type="password" autoComplete="new-password" minLength={12} required={!member} /></label>
      {member && <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="disabled" defaultChecked={member.disabled} />Disabled: can&apos;t sign in, signed out now</label>}
      <div className="col-span-full flex gap-2"><button className="press rounded-full bg-haldi px-5 py-2 text-sm font-semibold text-ink">Save</button><button type="button" onClick={onClose} className="linkpill">Cancel</button></div>
    </form>
  );
}
