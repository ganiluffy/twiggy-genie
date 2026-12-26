import Link from "next/link";

const PAGES = [["/chat", "Genie"], ["/orders", "Orders"], ["/spending", "Spending"], ["/profile", "Profile"]] as const;

// The rounded bar of links at the top of the account pages. The page you are on is filled in orange.
export function PageLinks({ here }: { here?: (typeof PAGES)[number][0] }) {
  return (
    <nav aria-label="Your pages" className="linkbar">
      {PAGES.map(([href, label]) => <Link key={href} href={href} aria-current={href === here ? "page" : undefined}>{label}</Link>)}
    </nav>
  );
}
