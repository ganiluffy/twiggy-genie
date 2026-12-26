"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/explore", label: "Explore" },
  { href: "/chat", label: "Ask Genie" },
  { href: "/orders", label: "Orders" },
  { href: "/spending", label: "Spending" },
  { href: "/profile#mcp", label: "Connect MCP" },
];

// A serving dome with the Genie spark on top. Same drawing as the browser tab icon (app/icon.svg).
export function Logo({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <rect width="32" height="32" rx="9" fill="var(--color-haldi)" />
      <path d="M16 2.5c.6 3.7 1.8 4.9 5.5 5.5-3.7.6-4.9 1.8-5.5 5.5-.6-3.7-1.8-4.9-5.5-5.5 3.7-.6 4.9-1.8 5.5-5.5Z" fill="#fff"/>
      <path d="M5.5 23.5a10.5 9 0 0 1 21 0Z" fill="#fff"/>
      <rect x="3.5" y="25" width="25" height="3" rx="1.5" fill="#fff"/>
    </svg>
  );
}

const Icon = ({ d, className = "size-5" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}><path d={d} /></svg>
);
const PIN = "M12 21s-6-5.3-6-10.5a6 6 0 0 1 12 0C18 15.7 12 21 12 21Zm0-8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z";
const BAG = "M6 8h12l-1 12H7L6 8Zm3 0a3 3 0 0 1 6 0";
const SEARCH = "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 2-4-4";

// Top bar on every page except the chat on phones (the chat has its own header) and the admin area.
// Shows where you are (city), a dish search, and the real cart count, refreshed when a page adds to the cart.
export function SiteHeader() {
  const path = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<{ name: string; city: string } | null | undefined>(undefined); // undefined = still checking
  const [count, setCount] = useState(0);

  useEffect(() => {
    fetch("/api/profile").then((r) => (r.ok ? r.json() : null))
      .then((p: { user?: { name?: string; city: string } } | null) => setMe(p?.user ? { name: p.user.name?.split(" ")[0] || "You", city: p.user.city } : null))
      .catch(() => setMe(null));
  }, [path]);

  useEffect(() => {
    if (!me) return;
    const load = () => fetch("/api/cart").then((r) => (r.ok ? r.json() : null))
      .then((c: { items?: { qty: number }[] } | null) => setCount(c?.items?.reduce((s, i) => s + i.qty, 0) ?? 0)).catch(() => {});
    load();
    window.addEventListener("cart-changed", load);
    return () => window.removeEventListener("cart-changed", load);
  }, [me, path]);

  if (path.startsWith("/admin")) return null;
  const chat = path === "/chat";
  return (
    <header className={`sticky top-0 z-30 shrink-0 border-b border-steam bg-tawa/85 backdrop-blur-md ${chat ? "hidden md:block" : ""}`}>
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 md:gap-5 md:px-6">
        <Link href="/" className="flex items-center gap-2 font-display text-xl font-extrabold tracking-tight"><Logo />Twiggy</Link>
        <Link href="/profile" title="Delivery city: change it in Profile"
          className="flex min-w-0 items-center gap-1 rounded-full px-2 py-1 text-sm text-dust hover:text-rice">
          <Icon d={PIN} className="size-4 shrink-0 text-haldi" /><span className="truncate font-medium text-rice">{me?.city ?? "Bengaluru"}</span>
        </Link>
        <div className="hidden flex-1 items-center gap-1 text-sm lg:flex">
          {LINKS.map((l) => {
            const active = path === l.href;
            return (
              <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined}
                className={`rounded-full px-3 py-1.5 ${active ? "bg-haldi/12 font-semibold text-haldi" : "text-dust hover:text-rice"}`}>
                {l.label}
              </Link>
            );
          })}
        </div>
        <form role="search" onSubmit={(e) => { e.preventDefault(); const q = new FormData(e.currentTarget).get("q"); router.push(`/explore?q=${encodeURIComponent(String(q ?? ""))}`); }}
          className="ml-auto hidden items-center md:flex lg:hidden 2xl:flex">
          <label className="relative">
            <span className="sr-only">Search dishes</span>
            <Icon d={SEARCH} className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dust" />
            <input name="q" placeholder="Search biryani, dosa…" className="w-52 rounded-full! bg-kadai! py-2! pl-9! text-sm" />
          </label>
        </form>
        <ThemeToggle className="hidden rounded-full px-2 py-1.5 text-sm text-dust hover:text-rice xl:block" />
        <Link href="/cart" aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`} className="press relative ml-auto grid size-10 place-items-center rounded-full hover:bg-kadai md:ml-0">
          <Icon d={BAG} className="size-6" />
          {count > 0 && <span key={count} className="pop absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-haldi px-1 text-[11px] font-bold text-ink">{count}</span>}
        </Link>
        {me === null && <Link href="/login" className="press rounded-full bg-haldi px-4 py-2 text-sm font-semibold text-ink">Log in</Link>}
        {me && <Link href="/profile" className="grid size-9 shrink-0 place-items-center rounded-full bg-mint text-sm font-semibold text-white" title={`Logged in as ${me.name}`}>{me.name[0].toUpperCase()}</Link>}
      </nav>
    </header>
  );
}

// Phone-only bottom tabs, on the pages you browse between. The chat keeps the full height for messages and has its own menu.
const TABS = [
  { href: "/", label: "Home", d: "M4 11 12 4l8 7v9h-5v-6H9v6H4z" },
  { href: "/explore", label: "Explore", d: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 2-4-4" },
  { href: "/chat", label: "Genie", d: "M12 4c.7 4.8 2.7 6.8 7.5 7.5-4.8.7-6.8 2.7-7.5 7.5-.7-4.8-2.7-6.8-7.5-7.5C9.3 10.8 11.3 8.8 12 4Z" },
  { href: "/orders", label: "Orders", d: "M7 4h10v16l-2.5-1.5L12 20l-2.5-1.5L7 20zM10 9h4M10 13h4" },
  { href: "/spending", label: "Spending", d: "M5 20V10M10 20V5M15 20v-7M20 20V8" },
]; // Profile is the avatar in the top bar
const TAB_PAGES = ["/", "/explore", "/cart", "/orders", "/spending", "/profile"];

export function TabBar() {
  const path = usePathname();
  if (!TAB_PAGES.includes(path)) return null;
  return (
    <>
      <div aria-hidden className="h-20 md:hidden" />
      <nav aria-label="Tabs" className="fixed inset-x-0 bottom-0 z-30 border-t border-steam bg-tawa/90 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {TABS.map((t) => {
            const on = path === t.href;
            const genie = t.href === "/chat";
            return (
              <li key={t.href}>
                <Link href={t.href} aria-current={on ? "page" : undefined}
                  className={`grid justify-items-center gap-0.5 py-2 text-[11px] transition active:scale-90 ${on ? "font-semibold text-haldi" : "text-dust hover:text-rice"}`}>
                  <span className={genie ? "-mt-5 grid size-11 place-items-center rounded-full bg-haldi text-ink shadow-lg shadow-black/25 ring-4 ring-tawa" : ""}>
                    <svg viewBox="0 0 24 24" fill={genie ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="size-5"><path d={t.d} /></svg>
                  </span>
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
