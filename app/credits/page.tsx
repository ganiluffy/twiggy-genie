import Link from "next/link";
import photos from "@/data/dish-images.json";

type Photo = { url: string; article: string; author: string; license: string; source: string };

// Attribution for the dish photos (Creative Commons licenses require naming the author and license).
export default function CreditsPage() {
  const list = Object.entries(photos as Record<string, Photo>);
  return (
    <main className="mx-auto grid w-full grid-cols-1 max-w-2xl gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="font-display text-3xl font-bold">Photo credits</h1>
        <Link href="/chat" className="text-sm text-haldi underline">Back to Genie</Link>
      </div>
      <p className="text-sm text-dust">
        Dish photos come from Wikimedia Commons under free licenses and are shown unchanged, cropped to fit. Each photo
        illustrates the dish in general; it is not a picture from the restaurant. Map data © OpenStreetMap contributors.
      </p>
      <ul className="grid grid-cols-1 gap-3">
        {list.map(([dish, p]) => (
          <li key={dish} className="flex items-center gap-3 rounded-2xl border border-steam bg-kadai p-3 text-sm">
            {/* eslint-disable-next-line @next/next/no-img-element -- remote Wikimedia thumbnail */}
            <img src={p.url} alt={dish} loading="lazy" className="size-14 shrink-0 rounded-xl object-cover" />
            <div className="min-w-0">
              <p className="font-semibold capitalize">{dish}</p>
              <p className="truncate text-dust">
                <a href={p.source} className="underline" target="_blank" rel="noreferrer">Photo</a> by {p.author}, {p.license}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
