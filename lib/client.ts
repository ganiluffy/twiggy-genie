// Browser-side helper: JSON fetch that throws the server's error message.
export async function apiFetch<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: init.body ? { "content-type": "application/json" } : undefined,
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const issues = (data.issues as { path: string[]; message: string }[] | undefined)?.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(issues?.join("; ") || data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export type Profile = {
  id?: string; email?: string | null; phone?: string | null; name: string; address: string; city: string; diet: string; allergens: string[]; budget: number; monthly_budget?: number | null; lat?: number; lng?: number;
};

// Logged out, the city picked in the top bar is kept in a cookie so GET /api/dishes can read it.
export const savedCity = () => (typeof document === "undefined" ? undefined : document.cookie.match(/(?:^|; )city=(\w+)/)?.[1]) ?? "Bengaluru";
export const saveCity = (city: string) => { document.cookie = `city=${city}; path=/; max-age=31536000; SameSite=Lax`; };
