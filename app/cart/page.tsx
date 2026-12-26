"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { DishArt, VegMark } from "@/components/Food";
import { apiFetch } from "@/lib/client";

type Cart = {
  restaurant: { id: string; name: string; is_open: boolean } | null;
  items: { dish_id: string; name: string; qty: number; price: number; line_total: number; veg_type: string; added_by?: string[] }[];
  total: number; budget: number; eta_minutes: number | null; warnings: string[];
};
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

// The real cart (GET/PATCH /api/cart). Checkout hands over to Genie, which shows the bill with address, payment
// and the confirmation step, so a website order goes through the same checks as an MCP one.
export default function CartPage() {
  const [cart, setCart] = useState<Cart | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "login" | "error">("loading");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    fetch("/api/cart").then(async (r) => {
      if (r.status === 401) return setState("login");
      if (!r.ok) throw new Error();
      setCart(await r.json()); setState("ready");
    }).catch(() => setState("error"));
  }, []);

  async function setQty(dishId: string, quantity: number) {
    setBusy(dishId); setNote("");
    try {
      setCart(await apiFetch<Cart>("/api/cart", { method: "PATCH", body: { dish_id: dishId, quantity } }));
      window.dispatchEvent(new Event("cart-changed"));
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const count = cart?.items.reduce((s, i) => s + i.qty, 0) ?? 0;
  return (
    <main className="mx-auto grid w-full grid-cols-1 max-w-6xl content-start gap-6 px-4 py-8 md:px-6 md:py-10">
      <h1 className="font-display text-3xl font-extrabold tracking-tight md:text-4xl">Your cart</h1>

      {state === "loading" && <div className="grid gap-3" aria-hidden>{[0, 1, 2].map((i) => <div key={i} className="skeleton h-24 rounded-3xl" />)}</div>}
      {state === "error" && <Empty icon="🍲" title="Couldn't load your cart" body="The kitchen server didn't answer. Try again in a moment." />}
      {state === "login" && <Empty icon="🔐" title="Log in to see your cart" body="Your cart is saved to your account, so it's the same here, in the chat and in your AI assistant." cta={["/login?next=/cart", "Log in"]} />}
      {state === "ready" && cart && cart.items.length === 0 && <Empty icon="🛍️" title="Your cart is empty" body="Find something delicious, or tell Genie what you feel like." cta={["/explore", "Explore food"]} />}

      {state === "ready" && cart && cart.items.length > 0 && (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
          <section className="card grid gap-1 rounded-3xl p-2 sm:p-4" aria-label="Items">
            <p className="px-2 pb-2 text-sm text-dust">From <b className="text-rice">{cart.restaurant?.name}</b>{cart.eta_minutes ? ` · arrives in about ${cart.eta_minutes} min` : ""}</p>
            <ul className="divide-y divide-steam">
              {cart.items.map((i) => (
                <li key={i.dish_id} className="flex items-center gap-3 p-2 sm:gap-4">
                  <div className="w-16 shrink-0 min-[400px]:w-20 sm:w-24"><DishArt name={i.name} /></div>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-start gap-1.5 font-semibold leading-snug"><span className="mt-1"><VegMark type={i.veg_type} /></span>{i.name}</p>
                    <p className="text-sm text-dust">{rupees(i.price)} each{i.added_by?.length ? ` · added by ${i.added_by.join(", ")}` : ""}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <div className="flex items-center rounded-full border border-steam bg-tawa" role="group" aria-label={`Quantity of ${i.name}`}>
                        <button onClick={() => setQty(i.dish_id, i.qty - 1)} disabled={busy === i.dish_id} aria-label={i.qty === 1 ? `Remove ${i.name}` : `One less ${i.name}`} className="press grid size-10 place-items-center text-lg font-bold text-haldi disabled:opacity-40">−</button>
                        <span key={i.qty} className="pop w-6 text-center font-semibold">{i.qty}</span>
                        <button onClick={() => setQty(i.dish_id, i.qty + 1)} disabled={busy === i.dish_id} aria-label={`One more ${i.name}`} className="press grid size-10 place-items-center text-lg font-bold text-haldi disabled:opacity-40">+</button>
                      </div>
                      <button onClick={() => setQty(i.dish_id, 0)} disabled={busy === i.dish_id} className="text-sm text-dust underline-offset-2 hover:text-chilli hover:underline">Remove</button>
                    </div>
                  </div>
                  <p className="self-start font-display font-bold">{rupees(i.line_total)}</p>
                </li>
              ))}
            </ul>
            {note && <p role="alert" className="px-2 pt-2 text-sm text-chilli">{note}</p>}
          </section>

          <aside className="card sticky top-20 hidden gap-3 rounded-3xl p-5 lg:grid" aria-label="Summary"><Summary cart={cart} count={count} /></aside>
        </div>
      )}

      {/* Phones and tablets: the summary sits in the page, the checkout button stays reachable at the bottom. */}
      {state === "ready" && cart && cart.items.length > 0 && (
        <>
          <section className="card grid gap-3 rounded-3xl p-5 lg:hidden" aria-label="Summary"><Summary cart={cart} count={count} hideButton /></section>
          <div className="fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 px-4 lg:hidden">
            <Link href="/chat?checkout=1" className="press mx-auto flex max-w-md items-center justify-between rounded-full bg-haldi px-6 py-4 font-bold text-ink shadow-xl">
              <span>Checkout · {count} item{count === 1 ? "" : "s"}</span><span>{rupees(cart.total)} →</span>
            </Link>
          </div>
          <div className="h-16 lg:hidden" aria-hidden />
        </>
      )}
    </main>
  );
}

function Summary({ cart, count, hideButton }: { cart: Cart; count: number; hideButton?: boolean }) {
  return (
    <>
      <h2 className="font-display text-lg font-bold">Bill summary</h2>
      <dl className="grid gap-2 text-sm">
        <div className="flex justify-between"><dt className="text-dust">Items ({count})</dt><dd>{rupees(cart.total)}</dd></div>
        <div className="flex justify-between"><dt className="text-dust">Delivery fee</dt><dd className="text-mint">None</dd></div>
        <div className="flex justify-between"><dt className="text-dust">Taxes</dt><dd className="text-dust">None added</dd></div>
        <div className="flex justify-between border-t border-dashed border-steam pt-2 text-base font-bold"><dt>Total</dt><dd>{rupees(cart.total)}</dd></div>
      </dl>
      {cart.total > cart.budget && <p className="rounded-2xl bg-haldi/10 p-3 text-xs">Above your usual budget of {rupees(cart.budget)}. You&apos;ll be asked to confirm twice.</p>}
      {cart.warnings.filter((w) => !/budget|₹/.test(w)).map((w) => <p key={w} className="rounded-2xl bg-chilli/10 p-3 text-xs text-chilli">{w}</p>)}
      <p className="text-xs text-dust">Pay on delivery: cash, UPI or card. On the bill you choose that, add a tip if you like, and confirm your address.</p>
      {!hideButton && <Link href="/chat?checkout=1" className="press rounded-full bg-haldi py-3.5 text-center font-bold text-ink">Checkout · {rupees(cart.total)}</Link>}
    </>
  );
}

function Empty({ icon, title, body, cta }: { icon: string; title: string; body: string; cta?: [string, string] }) {
  return (
    <div className="card grid justify-items-center gap-2 rounded-3xl px-6 py-14 text-center">
      <p className="float text-6xl" aria-hidden>{icon}</p>
      <p className="mt-2 font-display text-xl font-bold">{title}</p>
      <p className="max-w-sm text-sm text-dust">{body}</p>
      {cta && <Link href={cta[0]} className="press mt-3 rounded-full bg-haldi px-6 py-3 font-bold text-ink">{cta[1]}</Link>}
    </div>
  );
}
