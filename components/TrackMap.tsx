"use client";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { riderPosition } from "@/lib/rules";

type Point = { lat: number; lng: number };

const icon = (html: string, size = 36) => L.divIcon({ className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2], html });
const badge = (emoji: string, ring: string) =>
  icon(`<div class="grid size-9 place-items-center rounded-full border-2 ${ring} bg-kadai text-lg shadow-lg">${emoji}</div>`);

// Live delivery map: restaurant, home, and the rider moving between them. The rider's position comes from the same
// rule as the server's track_order (riderPosition in lib/rules.ts), recomputed every second so it glides.
export default function TrackMap({ route, leavesAt, arrivesAt }: { route: { restaurant: Point; deliver_to: Point }; leavesAt: number; arrivesAt: number }) {
  const el = useRef<HTMLDivElement>(null);
  // Primitives as effect dependencies, so a re-render with the same places doesn't rebuild the map.
  const [sLat, sLng, hLat, hLng] = [route.restaurant.lat, route.restaurant.lng, route.deliver_to.lat, route.deliver_to.lng];

  useEffect(() => {
    const m = L.map(el.current!, { zoomControl: false, scrollWheelZoom: false, zoomSnap: 0.25 });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    const shop = { lat: sLat, lng: sLng }, home = { lat: hLat, lng: hLng };
    const a: [number, number] = [sLat, sLng], b: [number, number] = [hLat, hLng];
    L.polyline([a, b], { color: "#a89f91", weight: 3, dashArray: "6 8" }).addTo(m);
    const done = L.polyline([a, a], { color: "#f2b233", weight: 4 }).addTo(m);
    L.marker(a, { icon: badge("🍳", "border-steam") }).addTo(m);
    L.marker(b, { icon: badge("🏠", "border-mint") }).addTo(m);
    const rider = L.marker(a, { icon: icon('<div class="grid size-10 place-items-center rounded-full bg-haldi text-xl shadow-lg ring-4 ring-haldi/30">🛵</div>', 40), zIndexOffset: 1000 }).addTo(m);
    m.fitBounds(L.latLngBounds([a, b]), { padding: [28, 28] });

    const move = () => {
      const p = riderPosition(shop, home, leavesAt, arrivesAt, Date.now());
      rider.setLatLng([p.lat, p.lng]);
      done.setLatLngs([a, [p.lat, p.lng]]);
    };
    move();
    const t = setInterval(move, 1000);
    return () => { clearInterval(t); m.remove(); };
  }, [sLat, sLng, hLat, hLng, leavesAt, arrivesAt]);

  return <div ref={el} className="h-56 w-full overflow-hidden rounded-2xl border border-steam" role="img" aria-label="Map: restaurant, rider and your home" />;
}
