import Link from "next/link";
import { DishShelf } from "@/components/DishShelf";
import { Logo } from "@/components/SiteHeader";
import { CATEGORIES, HERO_PHOTOS } from "@/lib/categories";

// An order is a real sequence, so these steps are numbered.
const STEPS = [
  { title: "Say what you want", body: "Type, speak or send a food photo, in English or Hinglish. \"Something spicy under ₹300\" is enough." },
  { title: "Only food you can eat", body: "Dishes that break your diet or contain your allergens are filtered out in code, before anyone sees them." },
  { title: "You check the bill", body: "Address, payment and total, on one card. Nothing is ordered until you say yes." },
  { title: "Track it live", body: "Watch the rider on the map, from the kitchen to your door." },
];

function Photo({ src, className }: { src: string; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- remote Wikimedia thumbnails, already sized
  return <img src={src} alt="" decoding="async" className={`object-cover shadow-[var(--shadow-lift)] ${className}`} />;
}

export default function Home() {
  return (
    <>
      {/* Hero */}
      <section className="backdrop relative overflow-hidden">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 pb-14 pt-8 md:grid-cols-[1.05fr_1fr] md:px-6 md:pb-20 md:pt-14 lg:gap-16">
          <div className="grid grid-cols-1 gap-6">
            <p className="w-fit rounded-full border border-steam bg-kadai px-3 py-1 text-xs font-semibold text-mint">● Delivering across 6 Indian cities</p>
            <h1 className="font-display text-[clamp(2.6rem,7vw,5rem)] font-extrabold leading-[0.95] tracking-tight">
              Cravings?<br />We&apos;ve got you <span className="relative whitespace-nowrap text-haldi">covered.
                <svg aria-hidden viewBox="0 0 200 12" className="absolute -bottom-2 left-0 w-full text-haldi/40"><path d="M2 9c50-6 140-8 196-3" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" /></svg>
              </span>
            </h1>
            <p className="max-w-md text-lg text-dust">Discover delicious food, explore your favourites, and get every bite delivered. Or just tell Genie what you feel like.</p>
            <form action="/explore" role="search" className="card flex max-w-lg items-center gap-2 rounded-full p-1.5 pl-5">
              <label htmlFor="hero-q" className="sr-only">Search for a dish or cuisine</label>
              <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-dust" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 2-4-4" strokeLinecap="round" /></svg>
              <input id="hero-q" name="q" placeholder="Biryani, masala dosa, paneer…" className="w-0 min-w-0 flex-1 border-0! bg-transparent! px-0! py-2! text-base ring-0! focus:ring-0!" />
              <button className="press rounded-full bg-haldi px-5 py-3 text-sm font-bold text-ink">Search</button>
            </form>
            <div className="flex flex-wrap gap-3">
              <Link href="/explore" className="press rounded-full bg-mint px-6 py-3 font-semibold text-white">Explore food</Link>
              <Link href="/chat" className="press rounded-full border border-steam bg-kadai px-6 py-3 font-semibold hover:border-haldi">✦ Ask Genie</Link>
            </div>
            <p className="text-sm text-dust"><b className="text-rice">120</b> restaurants · <b className="text-rice">3,000</b> dishes · checked for your diet and allergies</p>
          </div>

          {/* A thali-style arrangement: one big plate, three small bowls around it */}
          <div aria-hidden className="relative mx-auto aspect-square w-full max-w-[30rem]">
            <div className="absolute inset-[8%] rounded-full bg-haldi/10" />
            <Photo src={HERO_PHOTOS.main} className="absolute inset-[14%] size-[72%] rounded-full border-8 border-kadai" />
            <Photo src={HERO_PHOTOS.a} className="absolute right-[2%] top-[4%] size-[30%] rounded-full border-4 border-kadai" />
            <Photo src={HERO_PHOTOS.b} className="absolute bottom-[6%] right-[6%] size-[24%] rounded-full border-4 border-kadai" />
            <Photo src={HERO_PHOTOS.c} className="absolute bottom-[14%] left-0 size-[22%] rounded-full border-4 border-kadai" />
            <div className="card absolute left-[2%] top-[12%] rounded-2xl px-3 py-2 text-xs">
              <p className="font-semibold">Veg Thali</p>
              <p className="text-mint">✓ veg ✓ no peanuts</p>
            </div>
            <div className="card absolute bottom-[2%] left-[34%] flex items-center gap-2 rounded-2xl px-3 py-2 text-xs">
              <span className="text-lg">🛵</span><span><b>Rider on the way</b><br /><span className="text-dust">live on the map</span></span>
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto grid w-full grid-cols-1 max-w-7xl gap-16 px-4 py-14 md:px-6 md:py-20">
        {/* Categories: the dataset's real cuisines */}
        <section aria-labelledby="cats" className="grid grid-cols-1 gap-5">
          <h2 id="cats" className="font-display text-2xl font-bold tracking-tight md:text-3xl">What are you craving?</h2>
          <ul className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-8">
            {CATEGORIES.map((c) => (
              <li key={c.cuisine} className="w-28 shrink-0 snap-start sm:w-auto">
                <Link href={`/explore?cuisine=${encodeURIComponent(c.cuisine)}`} className="group grid justify-items-center gap-2 text-center">
                  <span className="lift block aspect-square w-full overflow-hidden rounded-full border-4 border-kadai shadow-[var(--shadow)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.photo} alt="" loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-110" />
                  </span>
                  <span className="text-sm font-semibold group-hover:text-haldi">{c.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <DishShelf title="Popular right now" subtitle="Top-rated dishes, one of each" params="distinct=1&limit=8" moreHref="/explore" />

        {/* Genie banner: a real feature, not an invented offer */}
        <section className="relative grid overflow-hidden rounded-[2rem] bg-[#242424] p-7 text-white md:grid-cols-[1.2fr_1fr] md:items-center md:p-12">
          <div aria-hidden className="absolute -right-16 -top-16 size-64 rounded-full bg-haldi/25 blur-2xl" />
          <div className="relative grid gap-4">
            <p className="text-sm font-semibold text-[#ff8a5c]">✦ Genie, your food assistant</p>
            <h2 className="font-display text-3xl font-bold leading-tight md:text-4xl">Too hungry to scroll?<br />Just say what you want.</h2>
            <p className="max-w-md text-white/70">&ldquo;Something spicy under ₹300, no peanuts&rdquo; is enough. Genie finds it, shows the bill, and orders only when you say yes. Works in Claude, ChatGPT and Cursor too.</p>
            <div className="flex flex-wrap gap-3">
              <Link href="/chat" className="press w-fit rounded-full bg-haldi px-6 py-3 font-bold text-ink">Ask Genie</Link>
              <Link href="/profile#mcp" className="press w-fit rounded-full border border-white/25 px-6 py-3 font-semibold hover:border-white/60">Connect your AI assistant</Link>
            </div>
          </div>
          <div aria-label="Example conversation" className="relative mt-8 grid gap-2 text-sm md:mt-0">
            <p className="ml-auto max-w-[85%] rounded-3xl rounded-br-md bg-white/10 px-4 py-2.5">a dosa, I&apos;m veg, under ₹300</p>
            <p className="max-w-[90%] rounded-3xl rounded-bl-md bg-white px-4 py-2.5 text-[#242424]"><span className="font-semibold text-[#245c43]">✓ veg ✓ under ₹300 ✓ 24 min.</span> Delivering to your home, paying cash on delivery. Shall I place it?</p>
            <p className="ml-auto rounded-3xl rounded-br-md bg-haldi px-4 py-2.5 font-semibold text-ink">Yes</p>
          </div>
        </section>

        <DishShelf title="Ready fastest" subtitle="Shortest cooking time" params="sort=fastest&distinct=1&limit=10" layout="row" moreHref="/explore?sort=fastest" />

        <section aria-labelledby="how" className="grid gap-8">
          <h2 id="how" className="font-display text-2xl font-bold tracking-tight md:text-3xl">How an order goes</h2>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="card grid content-start gap-2 rounded-3xl p-5">
                <span className="grid size-9 place-items-center rounded-full bg-haldi/12 font-display font-bold text-haldi">{i + 1}</span>
                <h3 className="font-display text-lg font-semibold leading-tight">{s.title}</h3>
                <p className="text-sm text-dust">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="border-t border-steam bg-kadai">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-8 text-sm text-dust md:px-6">
          <span className="flex items-center gap-2 font-display font-bold text-rice"><Logo className="size-5" />Twiggy</span>
          <Link href="/explore" className="hover:text-rice">Explore</Link>
          <Link href="/profile#mcp" className="hover:text-rice">Connect MCP</Link>
          {/* Wikimedia photos are CC BY / BY-SA: the licence requires credit, so one small link stays. */}
          <Link href="/credits" className="text-xs hover:text-rice">Photos: Wikimedia Commons</Link>
          <Link href="/admin/login" className="hover:text-rice">Staff login</Link>
          <a href="https://github.com/ganiluffy/twiggy-genie" className="hover:text-rice">Source on GitHub</a>
        </div>
      </footer>
    </>
  );
}
