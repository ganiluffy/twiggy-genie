"use client";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type { Restaurant } from "./ChatParts";
import { dishEmoji } from "./Food";

const pin = (r: Restaurant, active: boolean) => L.divIcon({
  className: "",
  iconSize: [40, 40],
  iconAnchor: [20, 20],
  html: `<div class="grid size-10 place-items-center rounded-full border-2 text-lg shadow-lg transition ${active ? "scale-125 border-tawa bg-haldi" : "border-haldi bg-kadai"}">${dishEmoji(r.dishes?.[0]?.name ?? r.cuisine)}</div>`,
});

// Restaurants from a search, on a dark street map, with swipeable cards like a food map app.
export default function MapSheet({ restaurants, home, onClose, onMenu }: {
  restaurants: Restaurant[]; home?: { lat: number; lng: number }; onClose: () => void; onMenu: (r: Restaurant) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef<Record<string, L.Marker>>({});
  const cards = useRef<Record<string, HTMLElement | null>>({});
  const [selected, setSelected] = useState(restaurants[0]?.id);
  const homeLat = home?.lat, homeLng = home?.lng; // primitives, so a re-render does not rebuild the map

  useEffect(() => {
    const m = L.map(el.current!, { zoomControl: false });
    // OpenStreetMap tiles, turned dark by a CSS filter in globals.css (no API key needed).
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    L.control.zoom({ position: "topright" }).addTo(m);
    const points: [number, number][] = restaurants.map((r) => [r.lat, r.lng]);
    if (homeLat != null && homeLng != null) {
      points.push([homeLat, homeLng]);
      L.marker([homeLat, homeLng], {
        icon: L.divIcon({ className: "", iconSize: [44, 22], html: '<div class="rounded-full bg-rice px-2 py-0.5 text-center text-xs font-bold text-tawa shadow-lg">You</div>' }),
      }).addTo(m);
    }
    for (const r of restaurants) {
      markers.current[r.id] = L.marker([r.lat, r.lng], { icon: pin(r, false) }).addTo(m)
        .on("click", () => { setSelected(r.id); cards.current[r.id]?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); });
    }
    m.fitBounds(L.latLngBounds(points).pad(0.35));
    map.current = m;
    return () => { m.remove(); };
  }, [restaurants, homeLat, homeLng]);

  useEffect(() => {
    for (const r of restaurants) markers.current[r.id]?.setIcon(pin(r, r.id === selected)).setZIndexOffset(r.id === selected ? 1000 : 0);
  }, [selected, restaurants]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function focus(r: Restaurant) {
    setSelected(r.id);
    map.current?.flyTo([r.lat, r.lng], Math.max(map.current.getZoom(), 14), { duration: 0.6 });
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Restaurants on a map" className="fixed inset-0 z-50 grid bg-black/70 md:place-items-center md:p-8">
      <div className="relative h-full w-full overflow-hidden md:h-[80vh] md:max-w-5xl md:rounded-3xl md:border md:border-steam">
        <div ref={el} className="absolute inset-0" />
        <button autoFocus onClick={onClose} aria-label="Close map"
          className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] z-[1000] grid size-10 place-items-center rounded-full bg-kadai text-xl shadow-lg">×</button>
        <div className="no-scrollbar absolute inset-x-0 bottom-6 z-[1000] flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-[env(safe-area-inset-bottom)]">
          {restaurants.map((r) => (
            <article key={r.id} ref={(n) => { cards.current[r.id] = n; }} onClick={() => focus(r)}
              className={`flex w-72 shrink-0 cursor-pointer snap-center items-center gap-3 rounded-3xl border bg-kadai/95 p-3 shadow-xl backdrop-blur ${r.id === selected ? "border-haldi" : "border-steam"}`}>
              <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-steam text-3xl">{dishEmoji(r.dishes?.[0]?.name ?? r.cuisine)}</div>
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-display font-semibold">{r.name}</h3>
                <p className="truncate text-xs text-dust">{r.cuisine} · ★ {r.rating} · {r.distance_km} km</p>
                <div className="mt-1 flex items-center justify-between">
                  <span className={`text-xs ${r.is_open ? "text-mint" : "text-chilli"}`}>{r.is_open ? "Open now" : "Closed"}</span>
                  <button onClick={(e) => { e.stopPropagation(); onMenu(r); }} className="rounded-full bg-rice px-3 py-1 text-xs font-semibold text-tawa hover:bg-haldi hover:text-ink">See menu</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
