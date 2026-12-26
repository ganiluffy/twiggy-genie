"use client";
import { ThemeToggle } from "@/components/ThemeToggle";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { McpConnect } from "@/components/McpConnect";
import { ProfileFields } from "@/components/ProfileFields";
import { apiFetch, type Profile } from "@/lib/client";

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    apiFetch<{ user: Profile }>("/api/profile").then((d) => setProfile(d.user)).catch(() => router.push("/login"));
  }, [router]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const { name, address, city, diet, allergens, budget } = profile!;
      const d = await apiFetch<{ user: Profile }>("/api/profile", { method: "PUT", body: { name, address, city, diet, allergens, budget } });
      setProfile(d.user);
      setStatus("Saved ✓");
    } catch (err) {
      setStatus((err as Error).message);
    }
  }

  async function logout() {
    await apiFetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  if (!profile) return <main className="p-10 text-sm text-dust">Loading…</main>;

  return (
    <main className="mx-auto grid w-full grid-cols-1 max-w-2xl gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="font-display text-3xl font-bold">Your profile</h1>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
          <Link href="/chat" className="text-haldi underline">Back to Genie</Link>
          <Link href="/orders" className="text-haldi underline">Your orders</Link>
          <Link href="/spending" className="text-haldi underline">Spending and budget</Link>
          <ThemeToggle className="text-dust underline" />
          <button onClick={logout} className="text-dust underline">Log out</button>
        </div>
      </div>

      <form onSubmit={save} className="grid gap-4 rounded-3xl border border-steam bg-kadai p-6">
        <p className="text-sm text-dust">{[profile.email, profile.phone].filter(Boolean).join(" · ")}</p>
        <ProfileFields value={profile} onChange={setProfile} />
        <div className="flex items-center gap-3">
          <button className="rounded-full bg-haldi px-5 py-2 font-semibold text-ink hover:brightness-110">Save</button>
          <span className="text-sm" role="status">{status}</span>
        </div>
      </form>

      <McpConnect />
    </main>
  );
}
