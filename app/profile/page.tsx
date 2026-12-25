"use client";
import { ThemeToggle } from "@/components/ThemeToggle";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ProfileFields } from "@/components/ProfileFields";
import { apiFetch, type Profile } from "@/lib/client";

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [status, setStatus] = useState("");
  const [token, setToken] = useState("");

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
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  // The token goes in env, not in args: on Windows, Claude Desktop can split an argument that contains spaces.
  const config = JSON.stringify({ mcpServers: { twiggy: {
    command: "npx", args: ["-y", "mcp-remote", `${origin}/mcp`, "--header", "Authorization:${AUTH_HEADER}"],
    env: { AUTH_HEADER: `Bearer ${token || "<token>"}` },
  } } }, null, 2);

  return (
    <main className="mx-auto grid w-full max-w-2xl gap-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-3xl font-bold">Your profile</h1>
        <div className="flex gap-3 text-sm">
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

      <section id="mcp" className="grid gap-3 rounded-3xl border border-steam bg-kadai p-6">
        <h2 className="font-display text-lg font-semibold">Connect Claude, Cursor or any MCP assistant</h2>
        <p className="text-sm text-dust">
          Create a personal token, then add Twiggy to your assistant. It uses your profile, diet and allergens, and the same safety checks as Genie.
        </p>
        <button onClick={async () => setToken((await apiFetch<{ token: string }>("/api/mcp-token", { method: "POST" })).token)}
          className="w-fit rounded-full border border-haldi px-4 py-2 text-sm font-medium text-haldi hover:bg-haldi/10">
          Create MCP token
        </button>
        {token && <p className="text-xs text-chilli">Copy it now: it is shown only once. Anyone with it can order as you.</p>}
        <p className="text-sm text-dust">MCP URL: <code className="rounded bg-steam px-1.5 py-0.5">{origin}/mcp</code></p>
        <pre className="overflow-x-auto rounded-2xl border border-steam bg-tawa p-3 font-mono text-xs text-rice">{config}</pre>
      </section>
    </main>
  );
}
