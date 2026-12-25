import Link from "next/link";
import { DishArt, Spice, VegMark } from "@/components/Food";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function Home() {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-5xl content-center gap-12 px-5 py-12 md:grid-cols-[1.1fr_1fr] md:items-center">
      <section className="grid gap-6">
        <div className="flex items-center justify-between gap-3">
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
        <p className="text-xs text-dust">
          Use Twiggy from Claude, Cursor or any MCP assistant: connect to <code className="rounded bg-kadai px-1.5 py-0.5 text-rice">/mcp</code> with a token from your profile.
        </p>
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
  );
}
