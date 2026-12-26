"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DishArt, Spice, VegMark } from "./Food";
import { apiFetch } from "@/lib/client";

// Browsing pieces shared by the home page and Explore: the dish card, its details sheet, adding to the real cart
// (POST /api/cart, same rules as Genie and MCP), and favourites / recently viewed (kept in this browser only).

export type Dish = {
  id: string; name: string; veg_type: string; spice_level: number; allergens: string[]; price: number; prep_minutes: number;
  rating: number; eta_minutes: number; cuisine: string; restaurant_id: string; restaurant_name: string; restaurant_rating: number;
};

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const SPICE = ["Not spicy", "Mild", "Mild", "Medium", "Hot", "Very hot"];
const allergenList = (d: Dish) => d.allergens.map((a) => a.replace(/_/g, " ")).join(", ");
export const describe = (d: Dish) => `${d.cuisine} · ${SPICE[d.spice_level] ?? "Spicy"}${d.allergens.length ? ` · contains ${allergenList(d)}` : ""}`;

// ---------- favourites and recently viewed: localStorage lists, shared across components on the page ----------
const listeners = new Set<() => void>();
const cache = new Map<string, string>();
function read(key: string): string {
  if (!cache.has(key)) cache.set(key, (typeof localStorage !== "undefined" && localStorage.getItem(key)) || "[]");
  return cache.get(key)!;
}
export function useStoredList<T>(key: string): [T[], (next: T[]) => void] {
  const raw = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => read(key), () => "[]");
  const set = useCallback((next: T[]) => {
    const s = JSON.stringify(next);
    cache.set(key, s);
    localStorage.setItem(key, s);
    listeners.forEach((l) => l());
  }, [key]);
  return [JSON.parse(raw) as T[], set];
}
export const useFavourites = () => useStoredList<Dish>("fav-dishes-v1"); // whole dish, so the Favourites view works offline of search
export const useRecent = () => useStoredList<Dish>("recent-dishes");

// ---------- adding to the real cart, with a toast ----------
export type Toast = { text: string; action?: { label: string; run: () => void } } | null;

export function useAddToCart() {
  const router = useRouter();
  const [toast, setToast] = useState<Toast>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((t: Toast) => {
    setToast(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), t?.action ? 8000 : 3500);
  }, []);

  const add = useCallback(async function post(d: Dish, replace = false): Promise<void> {
    setAdding(d.id);
    try {
      await apiFetch("/api/cart", { method: "POST", body: { dish_id: d.id, quantity: 1, replace_cart: replace } });
      window.dispatchEvent(new Event("cart-changed")); // the header badge refreshes
      show({ text: `${d.name} added`, action: { label: "View cart", run: () => router.push("/cart") } });
    } catch (e) {
      const msg = (e as Error).message;
      if (/not logged in/i.test(msg)) router.push(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      else if (/another restaurant/i.test(msg)) show({ text: "Your cart has dishes from another restaurant.", action: { label: "Start a new cart", run: () => post(d, true) } });
      else show({ text: msg });
    } finally {
      setAdding(null);
    }
  }, [router, show]);

  return { add, adding, toast, dismiss: () => setToast(null) };
}

export function ToastBar({ toast, dismiss }: { toast: Toast; dismiss: () => void }) {
  if (!toast) return null;
  return (
    <div role="status" className="rise fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-[#242424] px-4 py-3 text-sm text-white shadow-2xl md:bottom-8">
      <span className="flex-1">{toast.text}</span>
      {toast.action && <button onClick={() => { toast.action!.run(); dismiss(); }} className="press rounded-full bg-haldi px-3 py-1.5 font-semibold text-ink">{toast.action.label}</button>}
      <button onClick={dismiss} aria-label="Dismiss" className="px-1 text-white/60 hover:text-white">×</button>
    </div>
  );
}

// ---------- the card ----------
export function HeartButton({ dish, className = "" }: { dish: Dish; className?: string }) {
  const [favs, setFavs] = useFavourites();
  const on = favs.some((f) => f.id === dish.id);
  return (
    <button type="button" aria-pressed={on} aria-label={on ? "Remove from favourites" : "Add to favourites"}
      onClick={(e) => { e.stopPropagation(); setFavs(on ? favs.filter((f) => f.id !== dish.id) : [dish, ...favs].slice(0, 60)); }}
      className={`press grid size-10 place-items-center rounded-full bg-white/90 shadow-md backdrop-blur ${on ? "text-chilli" : "text-[#242424]/60 hover:text-chilli"} ${className}`}>
      <svg viewBox="0 0 24 24" className="size-5" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} aria-hidden>
        <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

// Tall card (photo on top) everywhere, except in grids on narrow phones, where a row card (photo on the left)
// shows several dishes per screen instead of one.
export function DishCard({ dish: d, onAdd, adding, onOpen, tall = false }: { dish: Dish; onAdd: (d: Dish) => void; adding: boolean; onOpen: (d: Dish) => void; tall?: boolean }) {
  const row = tall ? "" : "max-[439px]:flex-row";
  return (
    <article className={`card lift group relative flex flex-col overflow-hidden rounded-3xl ${row}`}>
      <button type="button" onClick={() => onOpen(d)} className={`block shrink-0 text-left ${tall ? "" : "max-[439px]:w-32"}`} aria-label={`${d.name}: details`}>
        <div className={`p-2 pb-0 ${tall ? "" : "max-[439px]:h-full max-[439px]:pb-2 max-[439px]:[&>div]:aspect-auto max-[439px]:[&>div]:h-full max-[439px]:[&>div]:min-h-32"}`}><DishArt name={d.name} cuisine={d.cuisine} /></div>
      </button>
      <HeartButton dish={d} className={`absolute right-4 top-4 z-20 ${tall ? "" : "max-[439px]:left-4 max-[439px]:right-auto max-[439px]:size-8"}`} />
      <div className={`flex min-w-0 flex-1 flex-col gap-1.5 p-4 pt-3 ${tall ? "" : "max-[439px]:py-3 max-[439px]:pl-1 max-[439px]:pr-3"}`}>
        <div className="flex items-start gap-2">
          <span className="mt-1"><VegMark type={d.veg_type} /></span>
          <h3 className="font-display text-base font-semibold leading-snug">
            <button type="button" onClick={() => onOpen(d)} className="text-left hover:text-haldi">{d.name}</button>
          </h3>
        </div>
        <p className="line-clamp-2 text-xs text-dust">{describe(d)}</p>
        <p className="text-xs text-dust">{d.restaurant_name}</p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <div>
            <p className="font-display text-lg font-bold">{rupees(d.price)}</p>
            <p className="text-xs text-dust"><span className="font-semibold text-mint">{d.rating ? `★ ${d.rating.toFixed(1)}` : "New"}</span> · {d.eta_minutes || d.prep_minutes} min</p>
          </div>
          <button type="button" onClick={() => onAdd(d)} disabled={adding}
            className="press min-h-11 rounded-full bg-haldi px-5 text-sm font-bold text-ink shadow-[0_6px_16px_-6px_var(--color-haldi)] hover:brightness-105 disabled:opacity-60">
            {adding ? "Adding…" : "Add +"}
          </button>
        </div>
      </div>
    </article>
  );
}

export function DishSkeleton() {
  return (
    <div className="card grid gap-3 rounded-3xl p-2 pb-4" aria-hidden>
      <div className="skeleton aspect-[4/3] rounded-2xl" />
      <div className="skeleton mx-2 h-4 w-3/4 rounded-full" />
      <div className="skeleton mx-2 h-3 w-1/2 rounded-full" />
      <div className="mx-2 flex justify-between"><div className="skeleton h-6 w-16 rounded-full" /><div className="skeleton h-10 w-20 rounded-full" /></div>
    </div>
  );
}

// ---------- details sheet (native <dialog>: focus trap, Esc to close) ----------
export function DishDialog({ dish: d, onClose, onAdd, adding }: { dish: Dish | null; onClose: () => void; onAdd: (d: Dish) => void; adding: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [recent, setRecent] = useRecent();
  useEffect(() => {
    if (!d) return;
    ref.current?.showModal();
    if (recent[0]?.id !== d.id) setRecent([d, ...recent.filter((r) => r.id !== d.id)].slice(0, 8));
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps -- record a view once per opened dish
  if (!d) return null;
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}
      className="m-auto w-[min(92vw,28rem)] rounded-3xl bg-kadai p-0 text-rice shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm">
      <div className="relative p-2"><DishArt name={d.name} cuisine={d.cuisine} /><HeartButton dish={d} className="absolute right-4 top-4 z-20" /></div>
      <div className="grid gap-3 p-5 pt-3">
        <div className="flex items-start gap-2"><span className="mt-1.5"><VegMark type={d.veg_type} /></span><h2 className="font-display text-2xl font-bold leading-tight">{d.name}</h2></div>
        <p className="text-sm text-dust">{d.restaurant_name} · restaurant ★ {d.restaurant_rating}</p>
        <dl className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-2xl bg-tawa p-2"><dt className="text-dust">Rating</dt><dd className="font-semibold text-mint">{d.rating ? `★ ${d.rating.toFixed(1)}` : "New"}</dd></div>
          <div className="rounded-2xl bg-tawa p-2"><dt className="text-dust">Ready in</dt><dd className="font-semibold">{d.prep_minutes} min</dd></div>
          <div className="rounded-2xl bg-tawa p-2"><dt className="text-dust">Spice</dt><dd className="grid place-items-center pt-1"><Spice level={d.spice_level} /></dd></div>
        </dl>
        <p className="text-sm">{d.allergens.length ? <>Contains <b>{allergenList(d)}</b>.</> : "No listed allergens."} {d.cuisine}.</p>
        <div className="flex items-center gap-3 pt-1">
          <p className="flex-1 font-display text-2xl font-bold">{rupees(d.price)}</p>
          <button onClick={() => ref.current?.close()} className="press min-h-11 rounded-full border border-steam px-4 text-sm font-semibold">Close</button>
          <button onClick={() => onAdd(d)} disabled={adding} className="press min-h-11 rounded-full bg-haldi px-5 text-sm font-bold text-ink disabled:opacity-60">{adding ? "Adding…" : "Add to cart"}</button>
        </div>
      </div>
    </dialog>
  );
}
