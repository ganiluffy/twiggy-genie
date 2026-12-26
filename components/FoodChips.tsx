"use client";
import Link from "next/link";
import { dishPhoto } from "@/components/Food";

// Round food tiles. Each one starts an order with Genie; the photo is a dish that exists in the dataset.
const CHIPS = [
  ["Biryani", "veg dum biryani", "Show me biryani"],
  ["Dosa", "masala dosa", "A dosa, please"],
  ["Thali", "veg thali", "A full thali for lunch"],
  ["Chinese", "veg hakka noodles", "Something Chinese, like noodles"],
  ["Street food", "pani puri", "Street food like pani puri or pav bhaji"],
  ["Healthy", "quinoa salad", "Something light and healthy"],
  ["Desserts", "gulab jamun", "A dessert"],
] as const;

// With onPick (chat page) a tap fills the message box; without it (home page) it opens the chat with the text typed in.
export function FoodChips({ onPick }: { onPick?: (text: string) => void }) {
  return (
    <ul className="no-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 pb-1" aria-label="Start with a craving">
      {CHIPS.map(([label, photo, prompt], i) => {
        const p = dishPhoto(photo);
        const inner = (
          <>
            <span className="grid size-16 place-items-center overflow-hidden rounded-full bg-kadai ring-1 ring-steam transition duration-200 group-hover:-translate-y-0.5 group-hover:ring-2 group-hover:ring-haldi group-active:scale-95">
              {/* eslint-disable-next-line @next/next/no-img-element -- Wikimedia thumbnail, credited on /credits */}
              {p && <img src={p.url} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-110" />}
            </span>
            <span className="text-xs text-dust group-hover:text-rice">{label}</span>
          </>
        );
        const cls = "group grid w-16 justify-items-center gap-1.5 text-center";
        return (
          <li key={label} className="rise shrink-0" style={{ animationDelay: `${i * 50}ms` }}>
            {onPick
              ? <button type="button" onClick={() => onPick(prompt)} className={cls}>{inner}</button>
              : <Link href={`/chat?q=${encodeURIComponent(prompt)}`} className={cls}>{inner}</Link>}
          </li>
        );
      })}
    </ul>
  );
}
