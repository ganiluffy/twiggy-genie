"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ProfileFields } from "@/components/ProfileFields";
import { apiFetch, type Profile } from "@/lib/client";

type Method = "phone" | "email";
type Sent = { phone: string; new_user: boolean; demo_code?: string };

export default function LoginPage() {
  const router = useRouter();
  const [method, setMethod] = useState<Method>("phone");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<Sent | null>(null);
  const [profile, setProfile] = useState<Profile>({ name: "", address: "", city: "Bengaluru", diet: "veg", allergens: [], budget: 500 });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  const sendCode = () => run(async () => {
    setSent(await apiFetch<Sent>("/api/auth/otp/send", { body: { phone } }));
    setCode("");
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (method === "phone" && !sent) return sendCode();
    run(async () => {
      if (method === "phone") {
        await apiFetch("/api/auth/otp/verify", { body: { phone, code, profile: sent?.new_user ? profile : undefined } });
      } else {
        await apiFetch(`/api/auth/${mode}`, { body: mode === "login" ? { email, password } : { email, password, ...profile } });
      }
      // Back to where login was asked for (e.g. the OAuth "Allow" page); only paths on this site, never another origin.
      const next = new URLSearchParams(location.search).get("next");
      router.push(next?.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/chat");
    });
  }

  const tab = (active: boolean) => `flex-1 rounded-full py-2 text-sm font-medium ${active ? "bg-haldi text-ink" : "bg-steam text-dust"}`;
  const showProfile = (method === "phone" && sent?.new_user) || (method === "email" && mode === "signup");
  const cta = method === "phone"
    ? !sent ? "Send code" : sent.new_user ? "Verify and create account" : "Verify and log in"
    : mode === "login" ? "Log in" : "Create account";

  return (
    <main className="mx-auto w-full max-w-md px-4 py-10 pt-[max(2.5rem,env(safe-area-inset-top))]">
      <h1 className="font-display text-4xl font-extrabold">Twiggy Genie</h1>
      <p className="mb-6 text-sm text-dust">Order food by just saying what you want.</p>
      <form onSubmit={submit} className="grid gap-3 rounded-3xl border border-steam bg-kadai p-6">
        <div className="mb-2 flex gap-2" role="tablist" aria-label="Log in with">
          <button type="button" role="tab" aria-selected={method === "phone"} onClick={() => { setMethod("phone"); setError(""); }} className={tab(method === "phone")}>Phone</button>
          <button type="button" role="tab" aria-selected={method === "email"} onClick={() => { setMethod("email"); setError(""); }} className={tab(method === "email")}>Email</button>
        </div>

        {method === "phone" ? (
          <>
            <label className="grid gap-1 text-sm">Mobile number
              <div className="flex items-center gap-2">
                <span className="rounded-xl bg-steam px-3 py-2 text-dust">+91</span>
                <input type="tel" inputMode="numeric" autoComplete="tel-national" required placeholder="98765 43210" className="flex-1"
                  value={phone} onChange={(e) => { setPhone(e.target.value); setSent(null); }} />
              </div>
            </label>
            {sent && (
              <>
                <label className="grid gap-1 text-sm">6-digit code sent to {sent.phone}
                  <input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus
                    className="font-mono tracking-[0.4em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
                </label>
                {sent.demo_code && (
                  <p className="rounded-xl border border-haldi/40 bg-haldi/10 p-3 text-xs text-haldi">
                    Demo mode, no SMS sent to this number: your code is <b className="font-mono text-sm">{sent.demo_code}</b>
                  </p>
                )}
                <button type="button" onClick={sendCode} disabled={busy} className="w-fit text-xs text-dust underline">Send a new code</button>
                {sent.new_user && <p className="text-sm text-dust">New here? Tell Genie about you so it only shows food you can eat.</p>}
              </>
            )}
          </>
        ) : (
          <>
            <div className="flex gap-4 text-sm">
              {(["login", "signup"] as const).map((m) => (
                <button type="button" key={m} onClick={() => setMode(m)} className={mode === m ? "font-semibold text-haldi underline" : "text-dust"}>
                  {m === "login" ? "I have an account" : "New account"}
                </button>
              ))}
            </div>
            <label className="grid gap-1 text-sm">Email
              <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="grid gap-1 text-sm">Password
              <input type="password" required minLength={mode === "signup" ? 8 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
          </>
        )}

        {showProfile && <ProfileFields value={profile} onChange={setProfile} />}
        {error && <p role="alert" className="text-sm text-chilli">{error}</p>}
        <button disabled={busy} className="mt-2 rounded-full bg-haldi py-2.5 font-semibold text-ink hover:brightness-110 disabled:opacity-50">
          {busy ? "Please wait…" : cta}
        </button>
      </form>
      <Link href="/admin/login" className="mt-6 block text-center text-xs text-dust underline">Twiggy staff? Admin sign in</Link>
    </main>
  );
}
