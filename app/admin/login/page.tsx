"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "@/lib/client";

// Admin sign-in, separate from the customer login: email and password set on the server, no phone codes.
export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiFetch("/api/admin/login", { body: { email, password } });
      router.replace("/admin");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-sm px-4 py-16">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-haldi">Staff only</p>
      <h1 className="font-display text-3xl font-extrabold">Twiggy admin</h1>
      <p className="mb-6 mt-1 text-sm text-dust">Sign in to see every order across all customers.</p>
      <form onSubmit={submit} className="grid gap-3 rounded-3xl border border-haldi/30 bg-kadai p-6">
        <label className="grid gap-1 text-sm">Admin email
          <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">Password
          <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-chilli">{error}</p>}
        <button disabled={busy} className="mt-2 rounded-full bg-haldi py-2.5 font-semibold text-tawa hover:brightness-110 disabled:opacity-50">
          {busy ? "Signing in…" : "Sign in as admin"}
        </button>
      </form>
      <Link href="/login" className="mt-6 block text-center text-sm text-dust underline">Not an admin? Customer login</Link>
    </main>
  );
}
