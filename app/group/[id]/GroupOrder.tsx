"use client";
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { DishArt, Spice, VegMark } from "@/components/Food";
import { apiFetch } from "@/lib/client";

type Group = {
  host: string;
  restaurant: { id: string; name: string; cuisine: string; rating: number; is_open: boolean };
  rules: { diet: string; avoid_allergens: string[] };
  expires_at: string;
  dishes: { id: string; name: string; veg_type: string; spice_level: number; price: number; rating: number }[];
  items: { dish_id: string; name: string; qty: number; line_total: number; added_by: string[] }[];
  total: number;
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const DIET = { veg: "vegetarian", jain: "Jain", eggetarian: "eggetarian", nonveg: "" } as Record<string, string>;

// A friend opens the host's share link, types a first name once, and adds dishes to the host's cart.
// No account needed: the link is the key. Only dishes that fit the host's diet and allergens are listed.
export default function GroupOrder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [group, setGroup] = useState<Group | null>(null);
  const [ended, setEnded] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () => apiFetch<Group>(`/api/group/${id}`).then((g) => { setGroup(g); setEnded(""); }).catch((e) => setEnded((e as Error).message)),
    [id],
  );
  useEffect(() => {
    setName(localStorage.getItem("groupName") ?? ""); // eslint-disable-line react-hooks/set-state-in-effect -- read once after mount
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 5000); // see what the others add
    return () => clearInterval(t);
  }, [load]);

  async function add(dishId: string) {
    setError("");
    if (!name.trim()) return setError("Type your first name first, so everyone knows what you added.");
    localStorage.setItem("groupName", name.trim());
    setBusy(true);
    try {
      setGroup(await apiFetch<Group>(`/api/group/${id}/items`, { body: { name: name.trim(), dish_id: dishId } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (ended) {
    return (
      <main className="mx-auto grid w-full grid-cols-1 max-w-md gap-4 px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold">Group order closed</h1>
        <p className="text-dust">{ended}</p>
        <Link href="/" className="linkpill mx-auto">Go to Twiggy →</Link>
      </main>
    );
  }
  if (!group) return <main className="p-8 text-dust">Loading the group order…</main>;

  const r = group.restaurant;
  const rules = [DIET[group.rules.diet], ...group.rules.avoid_allergens.map((a) => `no ${a}`)].filter(Boolean).join(", ");
  return (
    <main className="mx-auto grid w-full grid-cols-1 max-w-2xl gap-6 px-4 py-8">
      <header className="grid gap-1">
        <p className="text-sm text-haldi">Group order</p>
        <h1 className="font-display text-3xl font-bold">{group.host} is ordering from {r.name}</h1>
        <p className="text-sm text-dust">
          ★ {r.rating} · {r.cuisine} · Add what you want; {group.host} reviews the bill and places the order.
          {rules && <> This order is <span className="text-rice">{rules}</span>, so only dishes that fit are shown.</>}
        </p>
      </header>

      <label className="grid gap-1 text-sm">
        Your first name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoComplete="given-name"
          className="rounded-xl border border-steam bg-kadai px-3 py-2 text-rice outline-none focus:border-haldi" placeholder="e.g. Riya" />
      </label>
      {error && <p role="alert" className="rounded-xl bg-chilli/10 p-3 text-sm text-chilli">{error}</p>}

      <section className="grid gap-2 rounded-3xl border border-steam bg-kadai p-4" aria-live="polite">
        <h2 className="font-display text-lg font-semibold">In the cart</h2>
        {group.items.length === 0 && <p className="text-sm text-dust">Nothing yet. Be the first to add something.</p>}
        {group.items.map((i) => (
          <div key={i.dish_id} className="flex items-center gap-3 text-sm">
            <DishArt name={i.name} cuisine={r.cuisine} size="sm" />
            <div className="min-w-0 flex-1">
              <p>{i.qty} × {i.name}</p>
              <p className="text-xs text-dust">{i.added_by.length ? `added by ${i.added_by.join(", ")}` : `added by ${group.host}`}</p>
            </div>
            <span className="font-mono">{rupees(i.line_total)}</span>
          </div>
        ))}
        {group.items.length > 0 && (
          <p className="flex justify-between border-t border-steam pt-2 font-semibold"><span>Total so far</span><span className="font-mono">{rupees(group.total)}</span></p>
        )}
      </section>

      <section className="grid gap-1 rounded-3xl border border-steam bg-kadai p-4">
        <h2 className="mb-1 font-display text-lg font-semibold">Menu</h2>
        {!r.is_open && <p className="text-sm text-chilli">{r.name} is closed right now.</p>}
        {group.dishes.map((d) => (
          <div key={d.id} className="flex items-center gap-3 border-t border-steam/60 py-2 first-of-type:border-0">
            <DishArt name={d.name} cuisine={r.cuisine} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 truncate text-sm font-medium"><VegMark type={d.veg_type} />{d.name}</p>
              <p className="flex items-center gap-2 text-xs text-dust"><span className="font-mono">{rupees(d.price)}</span><Spice level={d.spice_level} /><span>★ {d.rating}</span></p>
            </div>
            {r.is_open && (
              <button disabled={busy} onClick={() => add(d.id)} aria-label={`Add ${d.name}`}
                className="grid size-8 place-items-center rounded-full border border-steam text-lg leading-none hover:border-haldi hover:text-haldi disabled:opacity-40">+</button>
            )}
          </div>
        ))}
      </section>
      <p className="text-center text-xs text-dust">This link works for 2 hours, or until {group.host} places the order.</p>
    </main>
  );
}
