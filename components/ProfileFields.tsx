"use client";
import type { Profile } from "@/lib/client";
import { ALLERGENS, CITIES } from "@/lib/rules";

const DIET_LABELS: Record<string, string> = { veg: "Vegetarian", jain: "Jain", eggetarian: "Eggetarian", nonveg: "Non-veg" };

// Shared by signup and the profile page.
export function ProfileFields({ value, onChange }: { value: Profile; onChange: (p: Profile) => void }) {
  const set = (patch: Partial<Profile>) => onChange({ ...value, ...patch });
  const toggle = (a: string) =>
    set({ allergens: value.allergens.includes(a) ? value.allergens.filter((x) => x !== a) : [...value.allergens, a] });

  return (
    <div className="grid gap-3">
      <label className="grid gap-1 text-sm">Name
        <input value={value.name} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-sm">City
          <select value={value.city} onChange={(e) => set({ city: e.target.value })}>
            {CITIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">Diet
          <select value={value.diet} onChange={(e) => set({ diet: e.target.value })}>
            {Object.entries(DIET_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      <label className="grid gap-1 text-sm">Delivery address
        <input value={value.address} placeholder="Flat, street, area" onChange={(e) => set({ address: e.target.value })} />
      </label>
      <fieldset className="grid gap-1 text-sm">
        <legend className="mb-1">Allergies</legend>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((a) => (
            <button type="button" key={a} onClick={() => toggle(a)} aria-pressed={value.allergens.includes(a)}
              className={`rounded-full border px-3 py-1 text-xs ${value.allergens.includes(a) ? "border-chilli bg-chilli/15 text-chilli" : "border-steam bg-kadai text-dust"}`}>
              {value.allergens.includes(a) ? "✕ " : ""}{a.replace("_", " ")}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1 text-sm">Default budget per order (₹)
        <input type="number" min={1} value={value.budget} onChange={(e) => set({ budget: Number(e.target.value) })} />
      </label>
    </div>
  );
}
