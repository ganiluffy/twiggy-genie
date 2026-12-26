"use client";
import { useState } from "react";
import { Box, Head, rupees, useAdmin, words, type Send } from "@/components/Admin";
import { ALLERGENS } from "@/lib/rules";

type Dish = {
  id: string; restaurant_id: string; name: string; veg_type: string; jain_friendly: boolean; spice_level: number; allergens: string[]; price: number; prep_minutes: number;
  stock: number | null; sold_out: boolean; removed: boolean; restaurant_name: string; cuisine: string; city: string;
};
type Shop = { id: string; name: string; city: string };

// Menu: what is saved here is what the website, Genie and MCP offer on the next request.
export default function MenuPage() {
  const [query, setQuery] = useState("");
  const [shop, setShop] = useState("");
  const [editing, setEditing] = useState<Dish | "new" | null>(null);
  const shops = useAdmin<{ restaurants: Shop[] }>("restaurants").data?.restaurants ?? [];
  const { data, error, send } = useAdmin<{ total: number; dishes: Dish[] }>(`menu?q=${encodeURIComponent(query)}&restaurant_id=${shop}`);
  return (
    <>
      <Head title="Menu" note={data ? `${data.total.toLocaleString("en-IN")} dishes${data.total > data.dishes.length ? `, showing ${data.dishes.length}` : ""}` : "Loading…"} error={error}>
        <button onClick={() => setEditing("new")} className="press rounded-full bg-haldi px-4 py-2 text-sm font-semibold text-ink">Add dish</button>
      </Head>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        <input aria-label="Search dishes" placeholder="Search dish, restaurant or id" value={query} onChange={(e) => setQuery(e.target.value)} />
        {shops.length > 1 && <select aria-label="Restaurant" value={shop} onChange={(e) => setShop(e.target.value)}><option value="">All restaurants</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}, {s.city}</option>)}</select>}
      </div>
      {editing && <DishForm key={editing === "new" ? "new" : editing.id} dish={editing === "new" ? null : editing} shops={shops} shop={shop} send={send} onClose={() => setEditing(null)} />}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {data?.dishes.map((d) => (
          <Box key={d.id}>
            <p className="flex justify-between gap-2"><b>{d.name}</b><span className="font-mono">{rupees(d.price)}</span></p>
            <p className="text-xs text-dust">{d.restaurant_name}, {d.city} · {d.cuisine} · {words(d.veg_type)} · {d.prep_minutes} min · {d.id}<br />{d.allergens.length ? `Contains ${d.allergens.map(words).join(", ")}` : "No listed allergens"}</p>
            <p className={`text-sm font-semibold ${d.removed || d.sold_out || d.stock === 0 ? "text-chilli" : "text-mint"}`}>{d.removed ? "Removed from the menu" : d.sold_out ? "Sold out" : d.stock === null ? "On the menu" : `${d.stock} left`}</p>
            <div className="flex flex-wrap gap-2">
              <button className="linkpill" onClick={() => setEditing(d)}>Edit</button>
              {!d.removed && <button className="linkpill" onClick={() => send("dish-state", { id: d.id, action: d.sold_out ? "available" : "sold_out" })}>{d.sold_out ? "Back on sale" : "Sold out"}</button>}
              <button className="linkpill" onClick={() => (d.removed || confirm(`Remove ${d.name} from the menu? Old orders keep it, and you can restore it.`)) && send("dish-state", { id: d.id, action: d.removed ? "restore" : "remove" })}>{d.removed ? "Restore" : "Remove"}</button>
            </div>
          </Box>
        ))}
      </div>
    </>
  );
}

function DishForm({ dish, shops, shop, send, onClose }: { dish: Dish | null; shops: Shop[]; shop: string; send: Send; onClose: () => void }) {
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget), num = (k: string) => Number(f.get(k));
    const ok = await send("dish", {
      id: dish?.id, restaurant_id: dish?.restaurant_id ?? f.get("restaurant_id"), name: f.get("name"), veg_type: f.get("veg_type"), jain_friendly: f.has("jain"),
      spice_level: num("spice"), allergens: f.getAll("allergens"), price: num("price"), prep_minutes: num("prep"), stock: f.get("stock") === "" ? null : num("stock"),
    });
    if (ok) onClose();
  }
  return (
    <form onSubmit={submit} className="card grid grid-cols-1 gap-3 rounded-3xl p-4 sm:grid-cols-2 md:grid-cols-3">
      <h2 className="col-span-full font-display font-semibold">{dish ? `Edit ${dish.name}` : "Add a dish"}</h2>
      {!dish && <label className="grid gap-1 text-sm">Restaurant<select name="restaurant_id" required defaultValue={shop || shops[0]?.id}>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}, {s.city}</option>)}</select></label>}
      <label className="grid gap-1 text-sm">Name<input name="name" required minLength={2} maxLength={80} defaultValue={dish?.name} /></label>
      <label className="grid gap-1 text-sm">Price (₹)<input name="price" type="number" min={1} required defaultValue={dish?.price} /></label>
      <label className="grid gap-1 text-sm">Cooking time (min)<input name="prep" type="number" min={1} max={180} required defaultValue={dish?.prep_minutes} /></label>
      <label className="grid gap-1 text-sm">Type<select name="veg_type" defaultValue={dish?.veg_type ?? "veg"}><option value="veg">Veg</option><option value="egg">Egg</option><option value="nonveg">Non-veg</option></select></label>
      <label className="grid gap-1 text-sm">Spice (0 to 5)<input name="spice" type="number" min={0} max={5} required defaultValue={dish?.spice_level ?? 1} /></label>
      <label className="grid gap-1 text-sm">Portions left (empty = don&apos;t count)<input name="stock" type="number" min={0} defaultValue={dish?.stock ?? ""} /></label>
      <fieldset className="col-span-full flex flex-wrap gap-3 text-sm">
        <legend className="mb-1">Contains these allergens. Customers with an allergy rely on this, so check the recipe.</legend>
        {ALLERGENS.map((a) => <label key={a} className="flex items-center gap-1.5"><input type="checkbox" name="allergens" value={a} defaultChecked={dish?.allergens.includes(a)} />{words(a)}</label>)}
        <label className="flex items-center gap-1.5"><input type="checkbox" name="jain" defaultChecked={dish?.jain_friendly} />Jain friendly</label>
      </fieldset>
      <div className="col-span-full flex gap-2"><button className="press rounded-full bg-haldi px-5 py-2 text-sm font-semibold text-ink">Save dish</button><button type="button" onClick={onClose} className="linkpill">Cancel</button></div>
    </form>
  );
}
