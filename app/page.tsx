import Link from "next/link";
import { DishArt, Spice, VegMark } from "@/components/Food";
import { FoodChips } from "@/components/FoodChips";
import { Logo } from "@/components/SiteHeader";
import { ThemeToggle } from "@/components/ThemeToggle";

// An order is a real sequence, so these steps are numbered.
const STEPS = [
  { title: "Say what you want", body: "Type, speak or send a food photo, in English or Hinglish. \"Something spicy under ₹300\" is enough." },
  { title: "Genie picks what you can eat", body: "Dishes that break your diet or contain your allergens are filtered out in code, before Genie sees them." },
  { title: "You check the bill", body: "Nothing is ordered until you say yes. Above ₹2,000, or past your budget, Genie asks twice." },
  { title: "Track it live", body: "Placed, accepted, cooking, on the way, delivered: the status updates in the chat by itself." },
];

const EXTRAS = [
  { title: "Your usual", body: "Genie remembers what you order and offers it again, re-checked against your current allergies.", href: "/chat" },
  { title: "Order together", body: "Share a link; friends add dishes to your cart, and your diet rules still apply.", href: "/chat" },
  { title: "Know your spending", body: "Weekly and monthly totals, a monthly budget, and cheaper swaps for what you order most.", href: "/spending" },
];

export default function Home() {
  return (
    <>
      <main className="mx-auto grid min-h-dvh w-full max-w-6xl content-center gap-12 px-5 py-12 md:min-h-[calc(100dvh-4rem)] md:grid-cols-[1.1fr_1fr] md:items-center md:px-6">
        <section className="grid gap-6">
          <div className="flex items-center justify-between gap-3 md:hidden">
            <p className="font-display text-lg font-bold text-haldi">Twiggy</p>
            <ThemeToggle className="rounded-full border border-steam px-3 py-1 text-xs text-dust hover:text-rice" />
          </div>
          <h1 className="font-display text-5xl font-extrabold leading-[0.95] tracking-tight sm:text-7xl">
            Say what you&apos;re craving.<br /><span className="text-haldi">Genie</span> orders it.
          </h1>
          <p className="max-w-md text-dust">
            Type or speak, in English or Hinglish. Genie finds food that fits your diet, allergies and budget, shows you the bill, and orders only when you say yes.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/chat" className="rounded-full bg-haldi px-6 py-3 font-semibold text-ink hover:brightness-110">Start ordering</Link>
            <Link href="/login" className="rounded-full border border-steam px-6 py-3 font-semibold hover:border-haldi">Log in or sign up</Link>
          </div>
          <div className="grid gap-3">
            <p className="text-xs text-dust">Or tap a craving · 120 restaurants · 3,000 dishes · 6 cities</p>
            <FoodChips />
          </div>
        </section>

        {/* What a real exchange looks like */}
        <section aria-label="Example conversation" className="grid gap-3 rounded-[2rem] border border-steam bg-kadai/60 p-4 sm:p-5">
          <p className="rise ml-auto max-w-[85%] rounded-3xl rounded-br-lg bg-steam px-4 py-2.5 text-sm">something spicy under ₹350, no peanuts, I&apos;m veg</p>
          <p className="rise text-xs text-dust" style={{ animationDelay: "250ms" }}><span className="text-mint">✓</span> 14 dishes you can eat · 3 restaurants</p>
          <article className="rise grid grid-cols-[7rem_1fr] items-center gap-3 rounded-3xl bg-kadai p-2" style={{ animationDelay: "450ms" }}>
            <DishArt name="Chilli Paneer (Regular)" cuisine="Chinese" />
            <div className="grid gap-1 pr-2">
              <h2 className="font-display font-semibold leading-tight">Chilli Paneer (Regular)</h2>
              <p className="text-xs text-dust">Royal Co 19 · ★ 4.4</p>
              <p className="flex items-center gap-2 text-xs text-dust"><VegMark type="veg" /><Spice level={4} />· 24 min</p>
              <p className="font-mono text-sm">₹343</p>
            </div>
          </article>
          <p className="rise text-sm" style={{ animationDelay: "650ms" }}>
            <span className="text-mint">✓ veg ✓ no peanuts ✓ ₹343 ✓ 24 min.</span> Shall I place it?
          </p>
        </section>
      </main>

      <section aria-labelledby="how" className="border-t border-steam">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-16 md:px-6">
          <h2 id="how" className="font-display text-3xl font-bold tracking-tight">How an order goes</h2>
          <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="grid content-start gap-2">
                <span className="font-mono text-sm text-haldi">{i + 1}</span>
                <h3 className="font-display text-lg font-semibold leading-tight">{s.title}</h3>
                <p className="text-sm text-dust">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="mcp" className="border-t border-steam bg-kadai/50">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-16 md:grid-cols-[1fr_1.1fr] md:items-center md:px-6">
          <div className="grid gap-4">
            <h2 id="mcp" className="font-display text-3xl font-bold tracking-tight">Order from your own AI assistant</h2>
            <p className="text-dust">Twiggy is an MCP server. Connect Claude Desktop, Cursor or any MCP client, and it can search, fill your cart and order, with the same safety rules as Genie: your diet, your allergies, and nothing ordered without a confirmed bill.</p>
            <Link href="/profile#mcp" className="w-fit rounded-full border border-haldi px-5 py-2 text-sm font-semibold text-haldi hover:bg-haldi/10">Get your connection token</Link>
          </div>
          <pre className="overflow-x-auto rounded-2xl border border-steam bg-tawa p-4 font-mono text-xs leading-relaxed text-dust">
{`MCP endpoint   /mcp
Transport      Streamable HTTP
Auth           Authorization: Bearer <your token>

Tools          search_restaurants   get_menu
               add_to_cart          view_cart
               preview_order        place_order
               track_order          cancel_order  …`}
          </pre>
        </div>
      </section>

      <section aria-label="More from Genie" className="border-t border-steam">
        <div className="mx-auto grid max-w-6xl gap-4 px-5 py-16 sm:grid-cols-3 md:px-6">
          {EXTRAS.map((e) => (
            <Link key={e.title} href={e.href} className="grid content-start gap-2 rounded-3xl border border-steam bg-kadai p-5 hover:border-haldi">
              <h3 className="font-display text-lg font-semibold">{e.title}</h3>
              <p className="text-sm text-dust">{e.body}</p>
            </Link>
          ))}
        </div>
      </section>

      <footer className="border-t border-steam">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-8 text-sm text-dust md:px-6">
          <span className="flex items-center gap-2 font-display font-bold text-rice"><Logo className="size-5" />Twiggy</span>
          {/* Wikimedia photos are CC BY / BY-SA: the licence requires credit, so one small link stays. */}
          <Link href="/credits" className="text-xs hover:text-rice">Photos: Wikimedia Commons</Link>
          <Link href="/admin/login" className="hover:text-rice">Staff login</Link>
          <a href="https://github.com/ganiluffy/twiggy-genie" className="hover:text-rice">Source on GitHub</a>
        </div>
      </footer>
    </>
  );
}
