import { CITY_CENTRE, normalizeCity } from "./rules.ts";

// Time-of-day and weather context, so Genie's suggestions fit the moment ("it's raining in Pune, something hot?").

export function mealOfDay(hour: number): string {
  if (hour >= 5 && hour < 11) return "breakfast time";
  if (hour >= 11 && hour < 16) return "lunch time";
  if (hour >= 16 && hour < 19) return "evening snack time";
  if (hour >= 19 && hour < 23) return "dinner time";
  return "late night";
}

// WMO weather codes as used by Open-Meteo.
export function describeWeather(tempC: number, code: number, rainMm: number): string {
  const sky = code >= 95 ? "thunderstorm" : code >= 51 || rainMm > 0 ? "raining" : code >= 45 ? "foggy" : code >= 2 ? "cloudy" : "clear";
  const feel = tempC >= 33 ? "hot" : tempC <= 18 ? "cool" : "pleasant";
  return `${Math.round(tempC)}°C, ${sky}, ${feel}`;
}

const cache = new Map<string, { at: number; text: string | null }>();

// Current weather at the city centre (no user data is sent). Cached 30 min; null if the service is slow or down.
export async function currentWeather(city: string): Promise<string | null> {
  const c = normalizeCity(city);
  if (!c) return null;
  const hit = cache.get(c);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.text;
  const [lat, lng] = CITY_CENTRE[c];
  let text: string | null = null;
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation,weather_code`,
      { signal: AbortSignal.timeout(3000) },
    );
    const { current: w } = await res.json();
    text = describeWeather(w.temperature_2m, w.weather_code, w.precipitation);
  } catch {
    // Suggestions just skip the weather.
  }
  cache.set(c, { at: text ? Date.now() : Date.now() - 25 * 60_000, text }); // a failure is retried after 5 min
  return text;
}
