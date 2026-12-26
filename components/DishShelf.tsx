"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { DishCard, DishDialog, DishSkeleton, ToastBar, useAddToCart, type Dish } from "./Shop";

type Result = { city: string; personalised: boolean; total: number; dishes: Dish[] };

// A titled row or grid of real dishes from GET /api/dishes, with loading, error and empty states.
export function DishShelf({ title, subtitle, params, layout = "grid", moreHref }: {
  title: string; subtitle?: string; params: string; layout?: "grid" | "row"; moreHref?: string;
}) {
  const [data, setData] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Dish | null>(null);
  const { add, adding, toast, dismiss } = useAddToCart();

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    fetch(`/api/dishes?${params}`).then((r) => (r.ok ? r.json() : Promise.reject())).then(setData).catch(() => setFailed(true));
  }, [params, attempt]);
  const load = () => { setFailed(false); setAttempt((a) => a + 1); };

  const row = layout === "row";
  const list = row ? "no-scrollbar -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 md:-mx-6 md:px-6 [&>*]:w-64 [&>*]:shrink-0 [&>*]:snap-start"
    : "grid grid-cols-1 gap-4 min-[440px]:grid-cols-2 md:gap-5 lg:grid-cols-3 xl:grid-cols-4";
  return (
    <section className="grid grid-cols-1 gap-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight md:text-3xl">{title}</h2>
          {subtitle && <p className="mt-1 text-sm text-dust">{data?.personalised ? `${subtitle} · matched to your diet and allergies` : subtitle}</p>}
        </div>
        {moreHref && <Link href={moreHref} className="shrink-0 text-sm font-semibold text-haldi hover:underline">See all →</Link>}
      </div>
      {failed ? (
        <div className="card grid justify-items-center gap-2 rounded-3xl p-8 text-center">
          <p className="font-semibold">Couldn&apos;t load dishes right now.</p>
          <p className="text-sm text-dust">The kitchen server didn&apos;t answer. Your cart and orders are safe.</p>
          <button onClick={load} className="press mt-2 rounded-full bg-haldi px-5 py-2 text-sm font-semibold text-ink">Try again</button>
        </div>
      ) : !data ? (
        <div className={list}>{Array.from({ length: row ? 4 : 8 }, (_, i) => <DishSkeleton key={i} />)}</div>
      ) : data.dishes.length === 0 ? (
        <p className="card rounded-3xl p-8 text-center text-dust">Nothing here matches yet. Try another category.</p>
      ) : (
        <div className={list}>
          {data.dishes.map((d) => <DishCard key={d.id} dish={d} onAdd={add} adding={adding === d.id} onOpen={setOpen} tall={row} />)}
        </div>
      )}
      <DishDialog dish={open} onClose={() => setOpen(null)} onAdd={add} adding={!!open && adding === open.id} />
      <ToastBar toast={toast} dismiss={dismiss} />
    </section>
  );
}
