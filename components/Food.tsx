"use client";
import photos from "@/data/dish-images.json";

// Food visuals. Dishes show a free-licensed photo from Wikimedia Commons (data/dish-images.json, made by
// scripts/fetch-dish-images.mjs, credited on /credits). Without one, or if it fails to load, the dish is drawn
// as a plate on a cuisine-coloured mat.

export type DishPhoto = { url: string; article: string; author: string; license: string; source: string };
export const PHOTOS = photos as Record<string, DishPhoto>;

// "Masala Dosa (Large)" and "Veg Thali (Coastal) (Combo)" -> the base dish name the photos are keyed by.
export function dishPhoto(name: string): DishPhoto | undefined {
  return PHOTOS[name.toLowerCase().replace(/(\s*\([^)]*\))+\s*$/, "").trim()];
}

const EMOJI: [RegExp, string][] = [
  [/thali/i, "🍱"], [/biryani/i, "🍛"], [/dosa|paratha|bhature/i, "🫓"], [/vada pav|dabeli/i, "🍔"], [/medu vada/i, "🍩"],
  [/idli|upma/i, "🥣"], [/noodle/i, "🍜"], [/fried rice|jeera rice/i, "🍚"], [/lemon rice/i, "🍋"], [/manchurian|kung pao/i, "🥡"],
  [/chilli paneer/i, "🌶️"], [/pav bhaji|kadai/i, "🥘"], [/pani puri/i, "🧆"], [/bhel/i, "🍿"], [/roll/i, "🌯"],
  [/salad|chaat|bowl/i, "🥗"], [/khichdi|dal/i, "🍲"], [/rasmalai/i, "🍮"], [/custard/i, "🍨"], [/chikki/i, "🥜"],
  [/gulab jamun/i, "🍡"], [/brownie/i, "🍫"], [/rogan josh|mutton/i, "🍖"], [/chicken/i, "🍗"], [/butter masala/i, "🧈"],
  [/fish/i, "🐟"], [/crab/i, "🦀"], [/prawn/i, "🦐"], [/paneer/i, "🧀"],
];

// Each cuisine gets the colour of how it's served: banana leaf, lacquer, saffron, copper...
const MAT: Record<string, string> = {
  "South Indian": "#2f5a35", Chinese: "#6a2a22", Biryani: "#7a5418", "Street Food": "#5a4a33",
  Healthy: "#35543f", Desserts: "#5e3a50", "North Indian": "#6b3d1f", Seafood: "#1f4757",
};

export function dishEmoji(name: string): string {
  return EMOJI.find(([re]) => re.test(name))?.[1] ?? "🍽️";
}

export function DishArt({ name, cuisine, size = "lg" }: { name: string; cuisine?: string; size?: "lg" | "sm" }) {
  const mat = MAT[cuisine ?? ""] ?? "#4a4036";
  const lg = size === "lg";
  const photo = dishPhoto(name);
  return (
    <div aria-hidden className={`relative grid shrink-0 place-items-center overflow-hidden ${lg ? "aspect-[4/3] w-full rounded-2xl" : "size-12 rounded-xl"}`}
      style={{ background: `radial-gradient(120% 90% at 30% 20%, ${mat}, #1c1a17 140%)` }}>
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element -- remote Wikimedia thumbnail, already sized (480 px)
        <img src={photo.url} alt="" loading="lazy" decoding="async"
          onError={(e) => { e.currentTarget.style.display = "none"; }} // fall back to the drawn plate underneath
          className={`absolute inset-0 z-10 size-full object-cover ${lg ? "transition-transform duration-500 group-hover:scale-105" : ""}`} />
      )}
      {/* steel thali: rim, inner plate, food */}
      <div className={`grid place-items-center rounded-full shadow-[0_8px_24px_rgb(0_0_0/0.45)] ${lg ? "aspect-square w-[52%] max-w-36" : "size-10"}`}
        style={{ background: "radial-gradient(circle at 35% 30%, #e9e6df, #9a958c 55%, #6d6961 75%, #b9b4aa 100%)" }}>
        <div className={`@container grid place-items-center rounded-full ${lg ? "aspect-square w-[78%]" : "size-8"}`}
          style={{ background: "radial-gradient(circle at 40% 35%, #d8d4cc, #a9a49b)" }}>
          <span className={`leading-none ${lg ? "text-[58cqw] drop-shadow-md transition-transform duration-300 group-hover:rotate-12" : "text-lg"}`}>{dishEmoji(name)}</span>
        </div>
      </div>
    </div>
  );
}

// The Indian packaging mark: green dot = veg, brown triangle = non-veg, amber dot = contains egg.
export function VegMark({ type }: { type: string }) {
  const color = type === "veg" ? "#3fae5a" : type === "egg" ? "#e0a32b" : "#a0522d";
  const label = type === "veg" ? "Vegetarian" : type === "egg" ? "Contains egg" : "Non-vegetarian";
  return (
    <span role="img" aria-label={label} title={label} className="inline-grid size-3.5 shrink-0 place-items-center rounded-[3px] border-[1.5px] bg-white" style={{ borderColor: color }}>
      {type === "nonveg"
        ? <span className="h-0 w-0 border-x-[3.5px] border-b-[6px] border-x-transparent" style={{ borderBottomColor: color }} />
        : <span className="size-1.5 rounded-full" style={{ background: color }} />}
    </span>
  );
}

export function Spice({ level }: { level: number }) {
  if (!level) return <span className="text-dust">not spicy</span>;
  return (
    <span role="img" aria-label={`Spice ${level} of 5`} title={`Spice ${level}/5`} className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className={`h-2.5 w-1 rounded-full ${i <= level ? "bg-chilli" : "bg-steam"}`} />)}
    </span>
  );
}
