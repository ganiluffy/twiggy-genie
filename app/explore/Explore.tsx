"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { DishCard, DishDialog, DishSkeleton, ToastBar, useAddToCart, useFavourites, useRecent, type Dish } from "@/components/Shop";
import { DishShelf } from "@/components/DishShelf";
import { CATEGORIES } from "@/lib/categories";

type Result = { city: string; personalised: boolean; total: number; dishes: Dish[] };
const SORTS = [["rating", "Top rated"], ["price_asc", "Price: low to high"], ["price_desc", "Price: high to low"], ["fastest", "Ready fastest"]] as const;

// Explore: every real dish in the user's city (GET /api/dishes), with search, cuisine, veg-only, sort and favourites.
// Filters are kept in the URL so a search can be shared or reloaded.
export default function Explore() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const cuisine = params.get("cuisine") ?? "";
  const sort = params.get("sort") ?? "rating";
  const veg = params.get("veg") === "1";
  const favsOnly = params.get("fav") === "1";
  const [q, setQ] = useState(params.get("q") ?? "");
  const [data, setData] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<Dish | null>(null);
  const [favs] = useFavourites();
  const [recent] = useRecent();
  const { add, adding, toast, dismiss } = useAddToCart();

  function set(changes: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) if (v) next.set(k, v); else next.delete(k);
    router.replace(`${path}?${next}`, { scroll: false });
  }

  // Search as you type, after a short pause.
  useEffect(() => {
    const t = setTimeout(() => { if (q !== (params.get("q") ?? "")) set({ q: q.trim() }); }, 300);
    return () => clearTimeout(t);
  }); // no deps: compares the box with the URL after every render

  const query = new URLSearchParams({ limit: "60", sort, ...(params.get("q") && { q: params.get("q")! }), ...(cuisine && { cuisine }), ...(veg && { veg_only: "1" }) }).toString();
  useEffect(() => {
    let live = true;
    fetch(`/api/dishes?${query}`).then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (live) { setData(d); setFailed(false); } }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [query, attempt]);

  const shown = favsOnly ? favs.filter((d) => (!cuisine || d.cuisine === cuisine) && (!veg || d.veg_type === "veg")) : data?.dishes ?? [];
  const suggestions = useMemo(() => [...new Set((data?.dishes ?? []).map((d) => d.name.replace(/(\s*\([^)]*\))+\s*$/, "")))].slice(0, 12), [data]);
  const chip = (on: boolean) => `press shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition ${on ? "border-haldi bg-haldi text-ink" : "border-steam bg-kadai hover:border-haldi"}`;

  return (
    <main className="backdrop mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-6 px-4 py-8 md:px-6 md:py-10">
      <header className="grid gap-4">
        <h1 className="font-display text-3xl font-extrabold tracking-tight md:text-5xl">Explore food</h1>
        <form role="search" onSubmit={(e) => { e.preventDefault(); set({ q: q.trim() }); }} className="card flex max-w-2xl items-center gap-2 rounded-full p-1.5 pl-5">
          <label htmlFor="explore-q" className="sr-only">Search dishes, cuisines or restaurants</label>
          <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-dust" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 2-4-4" strokeLinecap="round" /></svg>
          <input id="explore-q" list="dish-suggestions" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search dishes, cuisines or restaurants"
            className="w-0 min-w-0 flex-1 border-0! bg-transparent! px-0! py-2! text-base ring-0! focus:ring-0!" />
          <datalist id="dish-suggestions">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
          {q && <button type="button" onClick={() => { setQ(""); set({ q: "" }); }} aria-label="Clear search" className="px-2 text-xl text-dust hover:text-rice">×</button>}
          <button className="press rounded-full bg-haldi px-5 py-2.5 text-sm font-bold text-ink">Search</button>
        </form>
      </header>

      <div className="grid gap-3">
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Cuisine">
          <button onClick={() => set({ cuisine: "" })} aria-pressed={!cuisine} className={chip(!cuisine)}>All</button>
          {CATEGORIES.map((c) => (
            <button key={c.cuisine} onClick={() => set({ cuisine: cuisine === c.cuisine ? "" : c.cuisine })} aria-pressed={cuisine === c.cuisine} className={chip(cuisine === c.cuisine)}>
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => set({ veg: veg ? "" : "1" })} aria-pressed={veg} className={chip(veg)}>
            <span className={`mr-1.5 inline-block size-2.5 rounded-full ${veg ? "bg-ink" : "bg-[#3fae5a]"}`} />Veg only
          </button>
          <button onClick={() => set({ fav: favsOnly ? "" : "1" })} aria-pressed={favsOnly} className={chip(favsOnly)}>♥ Favourites{favs.length ? ` (${favs.length})` : ""}</button>
          <label className="ml-auto flex items-center gap-2 text-sm text-dust">
            Sort
            <select value={sort} onChange={(e) => set({ sort: e.target.value === "rating" ? "" : e.target.value })} className="rounded-full! py-2! text-sm text-rice">
              {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
      </div>

      {!favsOnly && recent.length > 0 && !params.get("q") && !cuisine && (
        <section className="grid gap-2" aria-label="Recently viewed">
          <h2 className="text-sm font-semibold text-dust">Recently viewed</h2>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
            {recent.map((d) => (
              <button key={d.id} onClick={() => setOpen(d)} className="press card flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-4 text-sm">
                <span className="grid size-8 place-items-center rounded-full bg-haldi/15 text-xs font-bold text-haldi">₹</span>{d.name}
              </button>
            ))}
          </div>
        </section>
      )}

      <p className="text-sm text-dust" aria-live="polite">
        {favsOnly ? `${shown.length} favourite${shown.length === 1 ? "" : "s"}, saved on this device`
          : data ? `${data.total.toLocaleString("en-IN")} dishes in ${data.city}${data.personalised ? ", only ones that fit your diet and allergies" : ""}${data.total > shown.length ? ` · showing ${shown.length}` : ""}` : "\u00a0"}
      </p>

      {failed && !favsOnly ? (
        <div className="card grid justify-items-center gap-2 rounded-3xl p-10 text-center">
          <p className="text-4xl" aria-hidden>🍲</p>
          <p className="font-semibold">Couldn&apos;t load dishes right now.</p>
          <p className="text-sm text-dust">The kitchen server didn&apos;t answer. Your cart and orders are safe.</p>
          <button onClick={() => setAttempt((a) => a + 1)} className="press mt-2 rounded-full bg-haldi px-5 py-2 text-sm font-semibold text-ink">Try again</button>
        </div>
      ) : !data && !favsOnly ? (
        <div className="grid grid-cols-1 gap-4 min-[440px]:grid-cols-2 md:gap-5 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <DishSkeleton key={i} />)}</div>
      ) : shown.length === 0 ? (
        <><div className="card grid justify-items-center gap-2 rounded-3xl p-10 text-center">
          <p className="float text-5xl" aria-hidden>{favsOnly ? "♡" : "🔍"}</p>
          <p className="font-semibold">{favsOnly ? "No favourites yet" : `No matching dishes in ${data?.city}`}</p>
          <p className="text-sm text-dust">{favsOnly ? "Tap the heart on any dish to keep it here." : "Restaurants deliver only inside their own city. Try fewer words, or pick another city at the top."}</p>
        </div>
        {!favsOnly && <DishShelf title={`Good in ${data?.city} instead`} subtitle="Top-rated dishes, one of each" params={`distinct=1&limit=8${veg ? "&veg_only=1" : ""}`} />}</>
      ) : (
        <div className="grid grid-cols-1 gap-4 min-[440px]:grid-cols-2 md:gap-5 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((d) => <DishCard key={d.id} dish={d} onAdd={add} adding={adding === d.id} onOpen={setOpen} />)}
        </div>
      )}

      <DishDialog dish={open} onClose={() => setOpen(null)} onAdd={add} adding={!!open && adding === open.id} />
      <ToastBar toast={toast} dismiss={dismiss} />
    </main>
  );
}
