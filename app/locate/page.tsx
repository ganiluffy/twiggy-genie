"use client";
import { useState } from "react";
import { apiFetch } from "@/lib/client";

// Opened from a link that Claude, ChatGPT, Cursor or another assistant gave the user (share_my_location tool).
// The token is in the URL fragment (#...), so it never reaches server logs or other sites.
export default function LocatePage() {
  const [address, setAddress] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "busy" | "done" | "error"; text?: string }>({ kind: "idle" });

  function share() {
    const token = location.hash.slice(1);
    if (!token) return setState({ kind: "error", text: "This link is missing its code. Ask your assistant for a new one." });
    if (!navigator.geolocation) return setState({ kind: "error", text: "This browser can't share your location." });
    setState({ kind: "busy", text: "Finding you…" });
    navigator.geolocation.getCurrentPosition(
      async (p) => {
        try {
          const r = await apiFetch<{ deliver_to: string }>("/api/locate", {
            method: "POST", body: { token, lat: p.coords.latitude, lng: p.coords.longitude, ...(address.trim() && { address: address.trim() }) },
          });
          history.replaceState(null, "", "/locate"); // the code is used up; drop it from the address bar
          setState({ kind: "done", text: r.deliver_to });
        } catch (e) {
          setState({ kind: "error", text: (e as Error).message });
        }
      },
      () => setState({ kind: "error", text: "Location is blocked. Allow it for this site in your browser, then tap the button again." }),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  return (
    <main className="mx-auto grid max-w-md gap-5 px-5 py-12">
      <p className="text-5xl" aria-hidden>📍</p>
      <h1 className="font-display text-3xl font-bold">Share where you are</h1>
      {state.kind === "done" ? (
        <div className="grid gap-2 rounded-3xl border border-mint/40 bg-mint/10 p-4">
          <p className="font-semibold">Done. Your food will come here.</p>
          <p className="text-sm text-dust">{state.text}</p>
          <p className="text-sm">Go back to your assistant and say <b>&ldquo;done&rdquo;</b>. It will show you a new bill with this location.</p>
        </div>
      ) : (
        <>
          <p className="text-dust">Your assistant asked for your live location so the rider comes to you. It&apos;s used once, as your delivery point, and this link then stops working.</p>
          <label className="grid gap-1 text-sm">
            <span>Flat, building, street <span className="text-dust">(optional, helps the rider)</span></span>
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Flat 4B, Lakeview Apartments"
              className="rounded-2xl border border-steam bg-kadai px-4 py-3 text-rice placeholder:text-dust focus:border-haldi focus:ring-0" />
          </label>
          <button onClick={share} disabled={state.kind === "busy"}
            className="rounded-full bg-haldi px-5 py-3 font-semibold text-ink disabled:opacity-60">
            {state.kind === "busy" ? state.text : "📍 Share my live location"}
          </button>
          {state.kind === "error" && <p role="alert" className="text-sm text-chilli">{state.text}</p>}
        </>
      )}
    </main>
  );
}
