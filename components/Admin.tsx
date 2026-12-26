"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { AdminOrder } from "@/lib/admin";
import type { Staff } from "@/lib/auth";
import { apiFetch } from "@/lib/client";
import { canMove, ORDER_MOVES, type OrderMove, type Permission } from "@/lib/rules";

// Shared pieces of the admin panel. Hiding a link or button here is only for convenience: the server checks every request.

type Me = Staff & { permissions: Permission[] };
const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext)!;

const PAGES: [string, string, Permission][] = [
  ["/admin", "Dashboard", "dashboard"], ["/admin/orders", "Live orders", "orders"], ["/admin/kitchen", "Kitchen", "kitchen"],
  ["/admin/deliveries", "Deliveries", "deliveries"], ["/admin/menu", "Menu", "menu"], ["/admin/restaurants", "Restaurants", "restaurants"],
  ["/admin/customers", "Customers", "customers"], ["/admin/payments", "Payments", "payments"], ["/admin/reports", "Reports", "reports"],
  ["/admin/staff", "Staff", "staff"], ["/admin/activity", "Activity", "activity"],
];

// Loads who is signed in, then shows the pages their role may open.
export function AdminShell({ children }: { children: React.ReactNode }) {
  const path = usePathname(), router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => { apiFetch<Me>("/api/admin/me").then(setMe).catch(() => router.replace("/admin/login")); }, [router]);
  const pages = PAGES.filter(([, , p]) => me?.permissions.includes(p));
  const allowed = pages.some(([href]) => href === path), home = pages[0]?.[0];
  useEffect(() => { if (me && !allowed && home) router.replace(home); }, [me, allowed, home, router]);

  if (!me || !allowed) return <main className="p-10 text-sm text-dust">Loading…</main>;
  return (
    <MeContext value={me}>
      <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-5 px-4 py-6 lg:grid-cols-[12rem_minmax(0,1fr)]">
        <div className="grid content-start gap-3 lg:sticky lg:top-6 lg:self-start">
          <div>
            <p className="font-display text-xl font-bold">Twiggy admin</p>
            <p className="text-xs text-dust">{me.name || me.email} · {me.role.replace("_", " ")}{me.restaurant_name && ` · ${me.restaurant_name}`}</p>
          </div>
          <nav aria-label="Admin pages" className="linkbar w-full! lg:flex-col">
            {pages.map(([href, label]) => <Link key={href} href={href} aria-current={href === path ? "page" : undefined}>{label}</Link>)}
          </nav>
          <button className="linkpill" onClick={() => apiFetch("/api/admin/logout", { method: "POST" }).finally(() => router.replace("/admin/login"))}>Log out</button>
        </div>
        <main className="grid min-w-0 grid-cols-1 content-start gap-4">{children}</main>
      </div>
    </MeContext>
  );
}

// Loads a section and, if asked, reloads it every few seconds so new orders and other people's changes appear on their own.
export function useAdmin<T>(path: string, everySeconds = 0) {
  const router = useRouter();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(() => apiFetch<T>(`/api/admin/${path}`).then((d) => { setData(d); setError(""); }).catch((e: Error) => {
    if (/admin login required/i.test(e.message)) router.replace("/admin/login");
    else setError(e.message);
  }), [path, router]);
  useEffect(() => {
    let live = true;
    const tick = () => { if (live && !document.hidden) reload(); };
    tick();
    const t = everySeconds ? setInterval(tick, everySeconds * 1000) : undefined;
    return () => { live = false; clearInterval(t); };
  }, [reload, everySeconds]);
  // Sends a change, shows the server's reason if it is refused, and always reloads so the screen shows the real state.
  const send = async (section: string, body: unknown) => {
    try { await apiFetch(`/api/admin/${section}`, { body }); await reload(); return true; }
    catch (e) { await reload(); setError((e as Error).message); return false; }
  };
  return { data, error, reload, send };
}
export type Send = ReturnType<typeof useAdmin>["send"];

export const rupees = (n: number | null) => (n === null ? "" : `₹${n.toLocaleString("en-IN")}`);
export const words = (s: string) => s.replaceAll("_", " ").toLowerCase();
export const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—");
export const itemsText = (o: AdminOrder) => o.items.map((i) => `${i.qty} × ${i.name}`).join(", ");

export function Head({ title, note, error, children }: { title: string; note?: string; error?: string; children?: React.ReactNode }) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="font-display text-2xl font-bold">{title}</h1>{note && <p className="text-sm text-dust">{note}</p>}</div>
        {children}
      </div>
      {error && <p role="alert" className="card rounded-2xl p-3 text-sm text-chilli">{error}</p>}
    </>
  );
}

export const Box = ({ title, children }: { title?: string; children: React.ReactNode }) => (
  <section className="card grid min-w-0 grid-cols-1 content-start gap-3 rounded-3xl p-4">{title && <h2 className="font-display font-semibold">{title}</h2>}{children}</section>
);

export function Pills<T extends string | number>({ options, value, onChange, label }: { options: (readonly [T, string])[]; value: T; onChange: (v: T) => void; label: string }) {
  return <div role="group" aria-label={label} className="linkbar">{options.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}</div>;
}
export const RANGES = [[1, "Today"], [7, "7 days"], [30, "30 days"], [90, "90 days"]] as const;

export function Table({ head, rows, empty }: { head: string[]; rows: { key: string; cells: React.ReactNode[] }[]; empty: string }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-dust">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-dust"><tr>{head.map((h) => <th key={h} className="whitespace-nowrap py-2 pr-4">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key} className="border-t border-steam/60 align-top">{r.cells.map((c, i) => <td key={i} className="py-2 pr-4">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function StageTag({ o }: { o: AdminOrder }) {
  const tone = o.stage === "CANCELLED" || o.late ? "text-chilli" : o.stage === "DELIVERED" ? "text-mint" : "text-haldi";
  return <span className={`text-sm font-semibold capitalize ${tone}`}>{words(o.stage)}{o.late && " · late"}</span>;
}

const REASONS = ["Kitchen is too busy", "Dish not available", "Restaurant is closing", "Can't deliver to this address", "Could not reach the customer", "Customer asked to cancel"];

// The next steps this order can take, for this person's role.
export function OrderActions({ o, send }: { o: AdminOrder; send: Send }) {
  const { permissions } = useMe();
  const [busy, setBusy] = useState(false);
  const act = async (action: string, extra = {}) => { setBusy(true); await send("order", { order_id: o.order_id, action, ...extra }); setBusy(false); };
  const moves = (Object.keys(ORDER_MOVES) as OrderMove[]).filter((m) => canMove(m, o.stage) && permissions.includes(ORDER_MOVES[m].perm));
  const cook = o.stage === "PLACED" || o.stage === "ACCEPTED" || o.stage === "PREPARING";
  const live = o.stage !== "DELIVERED" && o.stage !== "CANCELLED";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {moves.filter((m) => ORDER_MOVES[m].to !== "CANCELLED").map((m) => (
        <button key={m} disabled={busy} onClick={() => act(m)} className="press rounded-full bg-haldi px-4 py-1.5 text-sm font-semibold text-ink disabled:opacity-50">{ORDER_MOVES[m].label}</button>
      ))}
      {live && !o.manual && (permissions.includes("orders") || permissions.includes("kitchen")) && <button disabled={busy} onClick={() => act("hold")} className="linkpill" title="Stop the timer: this order then moves only when staff move it">Take over</button>}
      {cook && permissions.includes("kitchen") && <button disabled={busy} onClick={() => act("add_time", { minutes: 10 })} className="linkpill">+10 min</button>}
      {moves.filter((m) => ORDER_MOVES[m].to === "CANCELLED").map((m) => (
        <select key={m} aria-label={`${ORDER_MOVES[m].label} with a reason`} value="" disabled={busy} className="w-auto! rounded-full! py-1! text-sm"
          onChange={(e) => { const text = e.target.value; if (confirm(`${ORDER_MOVES[m].label} ${o.order_id}? Reason: ${text}. This can't be undone.`)) act(m, { text }); }}>
          <option value="" disabled>{ORDER_MOVES[m].label}…</option>
          {REASONS.map((r) => <option key={r}>{r}</option>)}
        </select>
      ))}
    </div>
  );
}

// Saves the rows on screen as a CSV file. Text that starts like a formula is quoted, so a customer's name can't run in Excel.
export function CsvButton({ name, head, rows }: { name: string; head: string[]; rows: (string | number | null)[][] }) {
  const cell = (v: string | number | null) => `"${(typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v ?? "")).replaceAll('"', '""')}"`;
  function save() {
    const url = URL.createObjectURL(new Blob(["\ufeff" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: `${name}.csv` }).click();
    URL.revokeObjectURL(url);
  }
  return <button onClick={save} disabled={!rows.length} className="linkpill disabled:opacity-50">Download CSV</button>;
}
