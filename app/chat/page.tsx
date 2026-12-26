"use client";
import { useChat } from "@ai-sdk/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  ConfirmCard, DishCarousel, MenuCard, OrderCard, ToolTrace, UsualCard, toolName, toolResult,
  type Dish, type Restaurant, type ToolPart,
} from "@/components/ChatParts";
import { DishArt } from "@/components/Food";
import { FoodChips } from "@/components/FoodChips";
import { PhotoDialog } from "@/components/PhotoDialog";
import { pickVoice, speakable } from "@/lib/speech";
import { apiFetch, type Profile } from "@/lib/client";
import { mealOfDay } from "@/lib/moment";

const MapSheet = dynamic(() => import("@/components/MapSheet"), { ssr: false });

type Cart = {
  restaurant: { id: string; name: string; is_open: boolean } | null; items: { dish_id: string; name: string; qty: number; line_total: number; added_by?: string[] }[];
  total: number; budget: number; eta_minutes: number | null; warnings: string[];
};
type SpeechRec = {
  lang: string; interimResults: boolean; start(): void;
  onresult: (e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void;
  onerror: (e: { error: string }) => void; onend: () => void;
};

const SUGGESTIONS = [
  ["🍛", "My usual, please"],
  ["🌶️", "Something spicy under ₹300 in 30 minutes"],
  ["🥗", "A light lunch, nothing fried"],
  ["🗣️", "Kuch teekha khilao, ₹300 ke andar"],
];

const Icon = {
  menu: <path d="M4 7h16M4 12h16M4 17h10" />,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  send: <path d="M12 19V5M5 12l7-7 7 7" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  speak: <path d="M11 5 6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  bag: <><path d="M5 8h14l-1 12H6L5 8z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></>,
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
};

// Voice input and read-aloud language. en-IN also understands Hinglish.
const VOICE_LANGS = [
  ["en-IN", "English / Hinglish"], ["hi-IN", "हिन्दी"], ["ta-IN", "தமிழ்"], ["te-IN", "తెలుగు"], ["kn-IN", "ಕನ್ನಡ"],
  ["ml-IN", "മലയാളം"], ["mr-IN", "मराठी"], ["bn-IN", "বাংলা"], ["gu-IN", "ગુજરાતી"],
] as const;

// Shrink a photo to at most 1024 px as a JPEG (~100 KB) before it goes to Genie.
async function shrinkPhoto(source: File | HTMLVideoElement): Promise<string> {
  const img = await createImageBitmap(source);
  const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}
const Svg = ({ d, className = "size-5" }: { d: React.ReactNode; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>{d}</svg>
);

// Genie writes **bold** now and then; render that and keep everything else as plain text.
// The model writes light markdown: keep **bold**, turn "- " lists into bullets, drop headings and *italics* markers.
function RichText({ text }: { text: string }) {
  text = text.replace(/^#+\s*/gm, "").replace(/^\s*[-*]\s+/gm, "• ").replace(/(?<!\*)\*(?!\*)/g, "");
  return <>{text.split(/\*\*(.+?)\*\*/g).map((t, i) => (i % 2 ? <strong key={i} className="font-semibold text-rice">{t}</strong> : <Fragment key={i}>{t}</Fragment>))}</>;
}

const textOf = (m: { parts: { type: string; text?: string }[] }) => m.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").trim();

let talking: SpeechSynthesisUtterance[] = []; // Chrome drops the "finished" event of an utterance nobody holds on to

// Reads a reply aloud with the best voice this device has. Returns a message if it can't, or null.
function speak(text: string, lang: string, onEnd: () => void): string | null {
  if (!("speechSynthesis" in window)) return "This browser can't read replies aloud.";
  const voices = speechSynthesis.getVoices(), voice = pickVoice(voices, lang);
  if (voices.length && !voice) return `This browser has no ${VOICE_LANGS.find(([id]) => id === lang)?.[1] ?? lang} voice. Microsoft Edge has natural voices for all these languages.`;
  speechSynthesis.cancel();
  const parts = speakable(text, lang).map((t) => new SpeechSynthesisUtterance(t));
  if (!parts.length) return "There is nothing to read aloud in this reply.";
  talking = parts;
  for (const u of parts) { u.lang = voice?.lang ?? lang; u.voice = voice ?? null; speechSynthesis.speak(u); }
  talking[talking.length - 1].onend = onEnd;
  return null;
}

type CartViewProps = { cart: Cart | null; busy: boolean; stale: boolean; note: string; onQty: (dishId: string, qty: number) => void; onReview: () => void };

function CartView({ cart, busy, stale, note, onQty, onReview }: CartViewProps) {
  if (!cart?.restaurant) {
    return <p className="text-sm text-dust">Your cart is empty. Tell Genie what you feel like eating.</p>;
  }
  const pct = Math.min(100, (cart.total / cart.budget) * 100);
  const step = "grid size-8 place-items-center rounded-full text-base hover:bg-steam active:scale-90 disabled:opacity-40";
  return (
    <div className="grid gap-3 text-sm">
      <p className="font-display font-semibold">{cart.restaurant.name}</p>
      {cart.items.map((i) => (
        <div key={i.dish_id} className="flex items-center gap-3">
          <DishArt name={i.name} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block leading-tight">{i.name}</span>
            {i.added_by?.length ? <span className="block text-xs text-dust">added by {i.added_by.join(", ")}</span> : null}
            <span className="font-mono text-xs text-dust">₹{i.line_total}</span>
          </span>
          {/* Quantity 0 removes the dish (PATCH /api/cart). A change voids any bill already shown: the server's cart hash no longer matches. */}
          <div role="group" aria-label={`Quantity of ${i.name}`} className="flex shrink-0 items-center rounded-full border border-steam">
            <button type="button" disabled={busy} onClick={() => onQty(i.dish_id, i.qty - 1)} aria-label={i.qty === 1 ? `Remove ${i.name}` : `One less ${i.name}`} className={step}>
              {i.qty === 1 ? <Svg d={Icon.trash} className="size-4" /> : "−"}
            </button>
            <span key={i.qty} className="pop w-5 text-center font-mono">{i.qty}</span>
            <button type="button" disabled={busy || i.qty >= 50} onClick={() => onQty(i.dish_id, i.qty + 1)} aria-label={`One more ${i.name}`} className={step}>+</button>
          </div>
        </div>
      ))}
      {note && <p role="alert" className="text-xs text-chilli">{note}</p>}
      {stale && <p className="rounded-xl bg-haldi/10 p-2 text-xs text-haldi">You changed the cart, so the last bill no longer counts. Review the bill again to order.</p>}
      <div className="flex justify-between border-t border-steam pt-3 font-semibold"><span>Total</span><span className="font-mono">₹{cart.total}</span></div>
      <div>
        <div className="h-1.5 overflow-hidden rounded-full bg-steam" role="meter" aria-valuemin={0} aria-valuemax={cart.budget} aria-valuenow={cart.total} aria-label="Budget used">
          <div className={`h-full rounded-full ${cart.total > cart.budget ? "bg-chilli" : "bg-mint"}`} style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1 text-xs text-dust">₹{cart.total} of your ₹{cart.budget} budget{cart.eta_minutes ? ` · about ${cart.eta_minutes} min` : ""}</p>
      </div>
      {cart.warnings.map((w) => <p key={w} className="rounded-xl bg-chilli/10 p-2 text-xs text-chilli">{w}</p>)}
      <button disabled={busy} onClick={onReview} className="rounded-full bg-haldi py-2.5 font-semibold text-ink hover:brightness-110 disabled:opacity-40">Review bill</button>
      <GroupInvite />
    </div>
  );
}

// Group order: a share link where friends add their own dishes to this cart (same restaurant, your diet rules).
function GroupInvite() {
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  async function invite() {
    try {
      const g = await apiFetch<{ share_url: string }>("/api/group", { body: {} });
      setLink(g.share_url);
      await navigator.clipboard?.writeText(g.share_url).then(() => setNote("Link copied. Send it to your friends."), () => setNote("Copy the link and send it to your friends."));
    } catch (e) {
      setNote((e as Error).message);
    }
  }
  return (
    <div className="grid gap-2">
      <button onClick={invite} className="rounded-full border border-steam py-2 hover:border-haldi hover:text-haldi">👥 Invite friends to add dishes</button>
      {link && <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Group order link" className="rounded-lg border border-steam bg-tawa px-2 py-1 font-mono text-xs" />}
      {note && <p className="text-xs text-dust">{note}</p>}
    </div>
  );
}

export default function ChatPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [input, setInput] = useState("");
  const [sheet, setSheet] = useState<"menu" | "cart" | null>(null);
  const [mapOf, setMapOf] = useState<Restaurant[] | null>(null);
  const [listening, setListening] = useState(false);
  const byVoiceRef = useRef(false); // the last message was spoken, so read the reply aloud too
  const [voiceError, setVoiceError] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [voiceLang, setVoiceLang] = useState("en-IN");
  const [photo, setPhoto] = useState<string | null>(null);
  const [addingPhoto, setAddingPhoto] = useState(false);
  const [saving, setSaving] = useState(false); // a quantity change is on its way to the server
  const [cartNote, setCartNote] = useState("");
  const [liveLoc, setLiveLoc] = useState(""); // set when the browser already allows location and we used it
  const [staleKey, setStaleKey] = useState(""); // the bill that was on screen when the user last changed the cart by hand
  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const { messages, sendMessage, setMessages, status, error } = useChat({ onFinish: ({ message }) => { if (byVoiceRef.current) readAloud(textOf(message)); } });
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    apiFetch<{ user: Profile }>("/api/profile").then((d) => setProfile(d.user)).catch(() => router.push("/login"));
  }, [router]);

  // Refresh the cart whenever a tool call finishes.
  const finishedTools = messages.flatMap((m) => m.parts).filter((p) => toolName(p as ToolPart) && toolResult(p as ToolPart).done).length;
  useEffect(() => {
    apiFetch<Cart>("/api/cart").then(setCart).catch(() => {});
  }, [finishedTools]);

  useEffect(() => {
    const saved = localStorage.getItem("voiceLang");
    if (saved) setVoiceLang(saved); // eslint-disable-line react-hooks/set-state-in-effect -- read once after mount
    // A food tile on the home page links to /chat?q=...: put that text in the message box, don't send it.
    const q = new URLSearchParams(location.search).get("q");
    if (q) { setInput(q.slice(0, 200)); history.replaceState(null, "", "/chat"); }
  }, []);

  // "Checkout" on the cart page lands on /chat?checkout=1 and asks Genie for the bill straight away (the bill card
  // then has Place order). Deferred and cancelled on cleanup, so React's dev double-run still sends it exactly once.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has("checkout")) return;
    const t = setTimeout(() => { history.replaceState(null, "", "/chat"); sendMessage({ text: "Show me the bill for my cart" }); }, 0);
    return () => clearTimeout(t);
  }, [sendMessage]);

  // Live location: only if the user has already allowed it for this site (never a surprise permission pop-up here;
  // the bill's "Use my current location" button is where we ask). The server refuses a point outside their city.
  useEffect(() => {
    navigator.permissions?.query({ name: "geolocation" }).then((perm) => {
      if (perm.state !== "granted") return;
      navigator.geolocation.getCurrentPosition(async (p) => {
        try {
          await apiFetch("/api/profile", { method: "PUT", body: { lat: p.coords.latitude, lng: p.coords.longitude } });
          setLiveLoc("📍 Live location on: the rider comes to where you are now.");
        } catch (e) {
          setLiveLoc(`📍 ${(e as Error).message}`);
        }
      }, () => {}, { timeout: 10000 });
    }).catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, status]);

  function send(text: string, byVoice = false) {
    if ((!text.trim() && !photo) || busy) return;
    if (photo) {
      sendMessage({ text: text.trim() || "What dish is this? Find it, or something similar I can order.", files: [{ type: "file", mediaType: "image/jpeg", url: photo }] });
      setPhoto(null);
    } else {
      sendMessage({ text });
    }
    setInput("");
    setSheet(null);
    hush();
    byVoiceRef.current = byVoice;
  }

  // Voice input with the browser's own speech recognition (Chrome, Edge, Safari). en-IN understands Hinglish.
  function listen() {
    const w = window as unknown as Record<string, (new () => SpeechRec) | undefined>;
    const Rec = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Rec) return setVoiceError("Voice input needs Chrome, Edge or Safari. You can type instead.");
    setVoiceError("");
    hush(); // or the microphone hears Genie
    const rec = new Rec();
    rec.lang = voiceLang;
    rec.interimResults = true;
    rec.onresult = (e) => {
      const text = Array.from(e.results).map((r) => r[0].transcript).join("");
      setInput(text);
      if (e.results[e.results.length - 1].isFinal) send(text, true);
    };
    rec.onerror = (e) => setVoiceError(e.error === "not-allowed" ? "Microphone access is blocked. Allow it in the address bar, or type instead." : `Couldn't hear that (${e.error}). Try again or type.`);
    rec.onend = () => setListening(false);
    rec.start();
    setListening(true);
  }

  function hush() {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }
  function readAloud(text: string) {
    const problem = speak(text, voiceLang, () => setSpeaking(false));
    setSpeaking(!problem);
    if (problem) setVoiceError(problem);
  }
  useEffect(() => {
    window.speechSynthesis?.getVoices(); // the first call only starts loading the list, so ask early
    return () => window.speechSynthesis?.cancel(); // stop talking when the user leaves the chat
  }, []);

  async function pickPhoto(source: File | HTMLVideoElement) {
    setVoiceError("");
    try {
      setPhoto(await shrinkPhoto(source));
    } catch {
      setVoiceError("Couldn't read that photo. Try a JPEG or PNG.");
    }
  }

  // Only the newest bill, with no order placed after it, gets the buttons.
  let lastPreviewKey = "";
  for (const m of messages) for (const [i, p] of m.parts.entries()) {
    const n = toolName(p as ToolPart);
    if (n === "preview_order" && toolResult(p as ToolPart).data?.confirmation_id) lastPreviewKey = `${m.id}-${i}`;
    if (n === "place_order" && !toolResult(p as ToolPart).error && toolResult(p as ToolPart).done) lastPreviewKey = "";
  }

  async function setQty(dishId: string, quantity: number) {
    setSaving(true);
    setCartNote("");
    try {
      setCart(await apiFetch<Cart>("/api/cart", { method: "PATCH", body: { dish_id: dishId, quantity } }));
      setStaleKey(lastPreviewKey);
    } catch (e) {
      setCartNote((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const billStale = lastPreviewKey !== "" && lastPreviewKey === staleKey;
  const cartView = (
    <CartView cart={cart} busy={busy || saving} stale={billStale} note={cartNote} onQty={setQty} onReview={() => send("Show me the bill for my cart")} />
  );

  if (!profile) return <main className="grid h-dvh md:h-[calc(100dvh-4rem)] place-items-center text-sm text-dust">Setting the table…</main>;

  const hour = Number(new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }));
  const itemCount = cart?.items.reduce((s, i) => s + i.qty, 0) ?? 0;
  const addDish = (d: Dish, r: Restaurant) => send(`Add 1 × ${d.name} from ${r.name} (dish ${d.id})`);

  return (
    <div className="flex h-dvh flex-col md:h-[calc(100dvh-4rem)]">
      <header className="flex items-center gap-3 px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button onClick={() => setSheet("menu")} aria-label="Open menu" className="grid size-10 place-items-center rounded-full bg-kadai hover:bg-steam"><Svg d={Icon.menu} /></button>
        <Link href="/profile" className="min-w-0 flex-1 text-center">
          <span className="font-display text-lg font-bold">Genie</span>
          <span className="block truncate text-[11px] text-dust">
            {profile.city} · {profile.diet}{profile.allergens.length ? ` · no ${profile.allergens.map((a) => a.replace("_", " ")).join(", ")}` : ""} · ₹{profile.budget}
          </span>
        </Link>
        <button onClick={() => setSheet("cart")} aria-label={`Cart, ${itemCount} items`}
          className={`flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold lg:invisible ${itemCount ? "bg-haldi text-ink" : "bg-kadai text-dust"}`}>
          <Svg d={Icon.bag} className="size-4" />{itemCount ? <span key={itemCount} className="pop font-mono">₹{cart?.total}</span> : null}
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto px-4">
            <div className="mx-auto grid max-w-2xl gap-5 py-4">
              {messages.length === 0 && (
                <section className="grid gap-6 pt-[8vh]">
                  <div>
                    <p className="text-sm text-haldi">{mealOfDay(hour).replace(/^./, (c) => c.toUpperCase())} in {profile.city}</p>
                    <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">
                      What are you<br />craving{profile.name ? `, ${profile.name.split(" ")[0]}` : ""}?
                    </h1>
                    <p className="mt-3 max-w-md text-sm text-dust">Say it the way you&apos;d tell a friend. Genie checks your diet and allergies, shows you the bill, and orders only when you say yes.</p>
                  </div>
                  <FoodChips onPick={(t) => { setInput(t); inputRef.current?.focus(); }} />
                  <div className="grid gap-2 sm:grid-cols-2">
                    {SUGGESTIONS.map(([e, s], i) => (
                      <button key={s} onClick={() => send(s)} style={{ animationDelay: `${i * 70}ms` }}
                        className="rise flex items-center gap-3 rounded-2xl border border-steam bg-kadai p-3 text-left text-sm hover:border-haldi">
                        <span className="text-xl">{e}</span>{s}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {messages.map((m, mi) => m.role === "user" ? (
                <div key={m.id} className="ml-auto grid max-w-[85%] justify-items-end gap-1.5">
                  {m.parts.map((p, i) => p.type === "file" && p.mediaType.startsWith("image/")
                    ? <img key={i} src={p.url} alt="Food photo you sent" className="max-h-56 rounded-3xl rounded-br-lg object-cover" /> // eslint-disable-line @next/next/no-img-element -- data URL
                    : null)}
                  {textOf(m) && <div className="rounded-3xl rounded-br-lg bg-steam px-4 py-2.5">{textOf(m)}</div>}
                </div>
              ) : (
                <div key={m.id} className="grid grid-cols-1 gap-2">
                  <div className="flex items-center gap-2 text-sm text-dust"><span className="grid size-6 place-items-center rounded-full bg-haldi text-xs text-ink">✦</span>Genie</div>
                  {m.parts.map((part, i) => {
                    const key = `${m.id}-${i}`;
                    if (part.type === "text") return part.text.trim() ? <p key={key} className="whitespace-pre-wrap leading-relaxed"><RichText text={part.text} /></p> : null;
                    const p = part as ToolPart;
                    const name = toolName(p);
                    if (!name) return null;
                    const r = toolResult(p);
                    const d = r.error ? undefined : r.data;
                    return (
                      <div key={key} className="grid grid-cols-1 gap-2">
                        <ToolTrace part={p} />
                        {name === "search_restaurants" && d && <DishCarousel data={d as never} busy={busy} onAdd={addDish} onMap={setMapOf} />}
                        {name === "get_menu" && d && <MenuCard data={d as never} busy={busy} onAdd={addDish} />}
                        {name === "get_my_usual" && d && (
                          <UsualCard data={d as never} busy={busy}
                            onOrder={(u) => send(`Order my usual: ${u.usual_qty} × ${u.name} from ${u.restaurant_name} (dish ${u.id})`)} />
                        )}
                        {name === "preview_order" && d?.confirmation_id ? (
                          <ConfirmCard data={d as never} active={key === lastPreviewKey && !billStale && !busy}
                            onYes={() => send("Yes, place the order")} onChange={() => inputRef.current?.focus()} onAsk={send} />
                        ) : null}
                        {["place_order", "cancel_order", "track_order"].includes(name) && d?.order_id ? <OrderCard initial={d as never} /> : null}
                      </div>
                    );
                  })}
                  {mi === messages.length - 1 && !busy && textOf(m) && (
                    <div className="flex gap-1 text-dust">
                      <button onClick={() => navigator.clipboard.writeText(textOf(m))} aria-label="Copy reply" className="grid size-8 place-items-center rounded-full hover:bg-kadai hover:text-rice"><Svg d={Icon.copy} className="size-4" /></button>
                      <button onClick={() => (speaking ? hush() : readAloud(textOf(m)))} aria-label={speaking ? "Stop reading" : "Read reply aloud"} title={speaking ? "Stop reading" : "Read reply aloud"} className={`grid size-8 place-items-center rounded-full hover:bg-kadai hover:text-rice ${speaking ? "animate-pulse text-haldi" : ""}`}><Svg d={speaking ? Icon.stop : Icon.speak} className="size-4" /></button>
                    </div>
                  )}
                </div>
              ))}

              {status === "submitted" && (
                <div className="flex items-center gap-2 text-sm text-dust" role="status">
                  <span className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-bounce rounded-full bg-haldi" style={{ animationDelay: `${i * 120}ms` }} />)}</span>
                  Genie is thinking
                </div>
              )}
              {voiceError && <p role="alert" className="rounded-2xl bg-haldi/10 p-3 text-sm text-haldi">{voiceError}</p>}
              {error && <p role="alert" className="rounded-2xl bg-chilli/10 p-3 text-sm text-chilli">{error.message}</p>}
              <div ref={bottomRef} />
            </div>
          </div>

          {/* Phones: a cart bar above the message box (the sidebar shows the cart on large screens). */}
          {itemCount > 0 && !sheet && (
            <div className="px-3 pt-2 lg:hidden">
              <button type="button" onClick={() => setSheet("cart")}
                className="rise mx-auto flex w-full max-w-2xl items-center gap-3 rounded-full bg-haldi py-2 pl-2 pr-5 text-sm font-semibold text-ink shadow-lg shadow-black/20 hover:brightness-110 active:scale-[0.98]">
                <span key={itemCount} className="pop grid size-7 place-items-center rounded-full bg-ink font-mono text-xs text-paper">{itemCount}</span>
                <span className="flex-1 text-left">View cart</span>
                <span className="font-mono">₹{cart?.total}</span>
              </button>
            </div>
          )}

          <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
            {liveLoc && <p className="mx-auto mb-1 max-w-2xl text-xs text-dust" aria-live="polite">{liveLoc}</p>}
            {photo && (
              <div className="mx-auto mb-2 flex max-w-2xl items-center gap-3 text-sm text-dust">
                <img src={photo} alt="Photo to send" className="size-14 rounded-2xl object-cover" /> {/* eslint-disable-line @next/next/no-img-element */}
                <span className="flex-1">Photo ready. Add a note or just send.</span>
                <button type="button" onClick={() => setPhoto(null)} className="rounded-full px-3 py-1 hover:bg-kadai hover:text-rice">Remove</button>
              </div>
            )}
            <div className="mx-auto flex max-w-2xl items-center gap-2 rounded-[28px] border border-steam bg-kadai p-1.5 pl-4 focus-within:border-haldi/60">
              <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} placeholder={listening ? "Listening…" : "Ask Genie…"}
                aria-label="Message to Genie" className="min-w-0 flex-1 border-0 bg-transparent px-0 focus:ring-0" />
              <button type="button" onClick={() => setAddingPhoto(true)} disabled={busy} aria-label="Send a food photo" title="Send a food photo"
                className="grid size-10 place-items-center rounded-full text-dust hover:text-rice disabled:opacity-40">
                <Svg d={Icon.camera} />
              </button>
              <button type="button" onClick={listen} disabled={busy || listening} aria-label="Speak your order" title="Speak your order (language in the menu)"
                className={`grid size-10 place-items-center rounded-full ${listening ? "animate-pulse bg-chilli text-ink" : "text-dust hover:text-rice"} disabled:opacity-40`}>
                <Svg d={Icon.mic} />
              </button>
              <button disabled={busy || (!input.trim() && !photo)} aria-label="Send" className="grid size-10 place-items-center rounded-full bg-haldi text-ink disabled:bg-steam disabled:text-dust">
                <Svg d={Icon.send} />
              </button>
            </div>
          </form>
          {addingPhoto && <PhotoDialog onPhoto={pickPhoto} onClose={() => setAddingPhoto(false)} />}
        </main>

        <aside className="hidden w-80 shrink-0 overflow-y-auto border-l border-steam p-5 lg:block">
          <h2 className="mb-4 font-display text-lg font-semibold">Your cart</h2>
          {cartView}
        </aside>
      </div>

      {sheet && (
        <div className="fixed inset-0 z-40 bg-black/60" onClick={() => setSheet(null)}>
          <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={sheet === "menu" ? "Menu" : "Your cart"}
            className={`rise absolute grid content-start gap-4 bg-kadai p-5 ${sheet === "menu" ? "inset-y-0 left-0 w-72 pt-[max(1.25rem,env(safe-area-inset-top))]" : "inset-x-0 bottom-0 max-h-[80dvh] overflow-y-auto rounded-t-3xl pb-[max(1.25rem,env(safe-area-inset-bottom))]"}`}>
            {sheet === "menu" ? (
              <>
                <p className="font-display text-xl font-bold">Twiggy</p>
                <button onClick={() => { setMessages([]); setSheet(null); }} className="linkpill w-full! text-left">New chat</button>
                <Link href="/orders" className="linkpill flex! w-full! justify-between">Your orders<span aria-hidden>›</span></Link>
                <Link href="/spending" className="linkpill flex! w-full! justify-between">Spending and budget<span aria-hidden>›</span></Link>
                <Link href="/profile" className="linkpill flex! w-full! justify-between">Profile, diet and allergies<span aria-hidden>›</span></Link>
                <Link href="/profile#mcp" className="linkpill flex! w-full! justify-between">Connect MCP (Claude, Cursor…)<span aria-hidden>›</span></Link>
                <ThemeToggle className="linkpill w-full! text-left" />
                <label className="grid gap-1 p-2 text-sm text-dust">
                  Voice language
                  <select value={voiceLang} onChange={(e) => { setVoiceLang(e.target.value); localStorage.setItem("voiceLang", e.target.value); }}
                    className="rounded-xl border-steam bg-tawa text-rice">
                    {VOICE_LANGS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                  </select>
                </label>
              </>
            ) : (
              <>
                <h2 className="font-display text-lg font-semibold">Your cart</h2>
                {cartView}
              </>
            )}
          </div>
        </div>
      )}

      {mapOf && (
        <MapSheet restaurants={mapOf} home={profile.lat != null && profile.lng != null ? { lat: profile.lat, lng: profile.lng } : undefined}
          onClose={() => setMapOf(null)} onMenu={(r) => { setMapOf(null); send(`Show me the menu of ${r.name} (${r.id})`); }} />
      )}
    </div>
  );
}
