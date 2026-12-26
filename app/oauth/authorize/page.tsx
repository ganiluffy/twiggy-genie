"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/SiteHeader";
import { apiFetch, type Profile } from "@/lib/client";

// OAuth consent screen: claude.ai, the Claude app or ChatGPT sends the user here to connect Twiggy.
// Not logged in -> login, then back here. Allow -> a single-use code goes back to the assistant.
type Info = { client_name: string; redirect_host: string };

export default function AuthorizePage() {
  const router = useRouter();
  const [info, setInfo] = useState<Info | null>(null);
  const [user, setUser] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const query = location.search;
    apiFetch<Info>(`/api/oauth/authorize${query}`)
      .then(setInfo)
      .then(() => apiFetch<{ user: Profile }>("/api/profile"))
      .then((d) => setUser(d.user))
      .catch((e: Error) => {
        if (e.message === "Not logged in") router.push(`/login?next=${encodeURIComponent(location.pathname + query)}`);
        else setError(e.message);
      });
  }, [router]);

  async function answer(approve: boolean) {
    setBusy(true);
    try {
      const params = Object.fromEntries(new URLSearchParams(location.search));
      const { redirect } = await apiFetch<{ redirect: string }>("/api/oauth/authorize", { body: { ...params, approve } });
      location.href = redirect;
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-md content-center px-4 py-10 md:min-h-[calc(100dvh-4rem)]">
      <section className="rise grid gap-5 rounded-3xl border border-steam bg-kadai p-6">
        <div className="flex items-center gap-2 font-display text-lg font-bold"><Logo />Twiggy</div>
        {error ? (
          <>
            <h1 className="font-display text-2xl font-bold">Can&apos;t connect</h1>
            <p role="alert" className="rounded-xl bg-chilli/10 p-3 text-sm text-chilli">{error}</p>
            <p className="text-sm text-dust">Go back to your assistant and try adding Twiggy again.</p>
          </>
        ) : !info || !user ? (
          <p className="text-sm text-dust" role="status">Checking the request…</p>
        ) : (
          <>
            <h1 className="font-display text-2xl font-bold leading-tight">
              Let <span className="text-haldi">{info.client_name}</span> order food for you?
            </h1>
            <p className="text-sm text-dust">Signed in as <b className="text-rice">{user.name || user.phone || user.email}</b> · {user.city} · {user.diet}</p>
            <ul className="grid gap-2 text-sm">
              <li>✓ Search restaurants and dishes that fit your diet and allergies</li>
              <li>✓ Fill your cart and show you the bill</li>
              <li>✓ Place an order <b>only after you confirm the bill</b></li>
              <li>✓ Track orders and see your spending</li>
              <li className="text-dust">✗ It can&apos;t change your address, diet or allergies</li>
            </ul>
            <div className="flex gap-2">
              <button onClick={() => answer(true)} disabled={busy} className="flex-1 rounded-full bg-haldi py-2.5 font-semibold text-ink hover:brightness-110 active:scale-[0.98] disabled:opacity-50">Allow</button>
              <button onClick={() => answer(false)} disabled={busy} className="rounded-full border border-steam px-5 hover:border-chilli hover:text-chilli disabled:opacity-50">Cancel</button>
            </div>
            <p className="text-xs text-dust">You&apos;ll go back to {info.redirect_host}. To disconnect later: Profile → Revoke all my tokens.</p>
          </>
        )}
      </section>
    </main>
  );
}
