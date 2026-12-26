"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";

const LINKS = [
  { href: "/chat", label: "Order with Genie" },
  { href: "/orders", label: "Your orders" },
  { href: "/spending", label: "Spending" },
  { href: "/profile", label: "Profile" },
];

export function Logo({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <rect width="32" height="32" rx="8" fill="var(--color-haldi)" />
      <path d="M15 5.5c.9 6.1 3.4 8.6 9.5 9.5-6.1.9-8.6 3.4-9.5 9.5-.9-6.1-3.4-8.6-9.5-9.5 6.1-.9 8.6-3.4 9.5-9.5Z" fill="var(--color-ink)" />
      <path d="M24 19.5c.4 2.3 1.2 3.1 3.5 3.5-2.3.4-3.1 1.2-3.5 3.5-.4-2.3-1.2-3.1-3.5-3.5 2.3-.4 3.1-1.2 3.5-3.5Z" fill="var(--color-ink)" />
    </svg>
  );
}

// Desktop-only top bar (md and up). Phones keep each page's own compact header and the chat menu.
export function SiteHeader() {
  const path = usePathname();
  const [name, setName] = useState<string | null | undefined>(undefined); // undefined = still checking

  useEffect(() => {
    fetch("/api/profile").then((r) => (r.ok ? r.json() : null))
      .then((p: { user?: { name?: string } } | null) => setName(p ? (p.user?.name?.split(" ")[0] || "You") : null))
      .catch(() => setName(null));
  }, [path]);

  if (path.startsWith("/admin")) return null;
  return (
    <header className="sticky top-0 z-30 hidden h-16 shrink-0 border-b border-steam bg-tawa/90 backdrop-blur md:block">
      <nav aria-label="Main" className="mx-auto flex h-full max-w-6xl items-center gap-6 px-6">
        <Link href="/" className="flex items-center gap-2 font-display text-lg font-bold"><Logo />Twiggy</Link>
        <div className="flex flex-1 items-center gap-1 text-sm">
          {LINKS.map((l) => {
            const active = path === l.href;
            return (
              <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined}
                className={`rounded-full px-3 py-1.5 ${active ? "bg-kadai font-semibold text-rice" : "text-dust hover:text-rice"}`}>
                {l.label}
              </Link>
            );
          })}
          <Link href="/profile#mcp" className="rounded-full px-3 py-1.5 text-dust hover:text-rice">Use in Claude</Link>
        </div>
        <ThemeToggle className="rounded-full px-3 py-1.5 text-sm text-dust hover:text-rice" />
        {name === null && <Link href="/login" className="rounded-full bg-haldi px-4 py-1.5 text-sm font-semibold text-ink hover:brightness-110">Log in</Link>}
        {name && <Link href="/profile" className="grid size-9 place-items-center rounded-full bg-steam text-sm font-semibold" title={`Logged in as ${name}`}>{name[0].toUpperCase()}</Link>}
      </nav>
    </header>
  );
}

// Phone-only bottom tabs, on the pages you browse between. The chat keeps the full height for messages and has its own menu.
const TABS = [
  { href: "/", label: "Home", d: "M4 11 12 4l8 7v9h-5v-6H9v6H4z" },
  { href: "/orders", label: "Orders", d: "M7 4h10v16l-2.5-1.5L12 20l-2.5-1.5L7 20zM10 9h4M10 13h4" },
  { href: "/chat", label: "Genie", d: "M12 4c.7 4.8 2.7 6.8 7.5 7.5-4.8.7-6.8 2.7-7.5 7.5-.7-4.8-2.7-6.8-7.5-7.5C9.3 10.8 11.3 8.8 12 4Z" },
  { href: "/spending", label: "Spending", d: "M5 20V10M10 20V5M15 20v-7M20 20V8" },
  { href: "/profile", label: "Profile", d: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 20a7 7 0 0 1 14 0" },
];
const TAB_PAGES = ["/", "/orders", "/spending", "/profile"];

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
