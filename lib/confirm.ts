// Genie's own "did the user really say yes?" check, in code. It sits in front of place_order,
// on top of the server's confirmation id, so even a confused model cannot order on its own.

type Part = { type: string; toolName?: string; state?: string; output?: unknown; errorText?: string; text?: string };
type Msg = { role: string; parts: Part[] };

const YES = /^\s*(yes|yeah|yep|yup|y|sure|ok(ay)?|confirm(ed)?|go ahead|place( it| the order)?|order it|do it|haan?|haanji|ji( haan)?|theek hai|thik hai|thik h|kar do|order kar do|karo|chalega|bilkul|pakka|done)\b/i;
const NOT_YET = /\b(no|not|don'?t|wait|change|instead|but|nahi|nahin|mat|ruko|ruk|badlo|abhi nahi)\b/i;

const NO_TIP = /\b(no|without( a| any)?|zero|skip( the)?)\s+tip\b|\btip\s+(nahi|nahin|mat)\b/i;

export function isAffirmative(text: string): boolean {
  const t = text.replace(NO_TIP, "").replace(/^[\s,.]+/, ""); // "yes, no tip" is a yes
  return YES.test(t) && !NOT_YET.test(t);
}

// "Yes, but by UPI" to a cash bill is not a yes to that bill. Returns what differs, or null.
export function differsFromBill(text: string, bill: { method?: string; tip: number }): string | null {
  const methods: string[] = [...text.toLowerCase().matchAll(/\b(cash|upi|gpay|google pay|phonepe|paytm|card)\b/g)].map((m) => (m[1] === "cash" || m[1] === "card" ? m[1] : "upi"));
  if (bill.method && methods.length && !methods.includes(bill.method)) return `pay by ${methods[0]}, but the bill says ${bill.method}`;
  if (NO_TIP.test(text)) return bill.tip ? `no tip, but the bill has a ₹${bill.tip} tip` : null;
  if (!/\btip\b/i.test(text)) return null;
  const m = text.match(/(\d{1,4})\s*(?:rs\.?|rupees|₹)?\s*(?:as\s+)?(?:a\s+)?tip\b|\btip\s*(?:of|is|:)?\s*(?:rs\.?|₹)?\s*(\d{1,4})/i);
  const wanted = m ? Number(m[1] ?? m[2]) : null;
  if (wanted === null ? bill.tip > 0 : wanted === bill.tip) return null;
  return `a ${wanted === null ? "" : `₹${wanted} `}tip, but the bill has ${bill.tip ? `₹${bill.tip}` : "no tip"}`;
}

function toolName(p: Part): string | undefined {
  return p.type === "dynamic-tool" ? p.toolName : p.type.startsWith("tool-") ? p.type.slice(5) : undefined;
}

// confirmation_id of the latest successful preview_order in the conversation, and where it was.
export function lastPreviewId(messages: Msg[]): { id: string; index: number; method?: string; tip: number } | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const parts = messages[i].parts ?? [];
    for (let j = parts.length - 1; j >= 0; j--) {
      const p = parts[j];
      if (toolName(p) !== "preview_order" || p.state !== "output-available") continue;
      const out = JSON.stringify(p.output ?? ""), id = out.match(/cnf_[A-Za-z0-9_-]+/)?.[0];
      if (id) return { id, index: i, method: out.match(/"payment_method\\*":\\*"(\w+)/)?.[1], tip: Number(out.match(/"tip\\*":(\d+)/)?.[1] ?? 0) };
    }
  }
  return null;
}

// Returns a reason to block place_order, or null if the user has confirmed the latest preview.
export function confirmationGate(
  history: Msg[], input: { confirmation_id?: string; extra_confirmation?: boolean }, previewedThisTurn: boolean,
): string | null {
  const ask = "Show the preview to the user and wait for their explicit yes.";
  if (previewedThisTurn) return `Blocked by Genie: the preview was just created in this turn. ${ask}`;
  const last = lastPreviewId(history);
  if (!last) return `Blocked by Genie: no order preview has been shown yet. Call preview_order. ${ask}`;
  if (input.confirmation_id !== last.id) return `Blocked by Genie: that is not the confirmation_id of the latest preview the user saw. ${ask}`;
  const said = history.slice(last.index + 1).filter((m) => m.role === "user")
    .map((m) => m.parts.filter((p) => p.type === "text").map((p) => p.text).join(" "));
  const yeses = said.filter(isAffirmative).length;
  if (yeses < 1) return `Blocked by Genie: the user has not said yes to the latest preview. ${ask}`;
  const change = said.map((t) => differsFromBill(t, last)).find(Boolean);
  if (change) return `Blocked by Genie: the user asked for ${change}. Call preview_order again with their payment_method and tip, then show the new bill and wait for their yes.`;
  if (input.extra_confirmation && yeses < 2) {
    return "Blocked by Genie: this order needs a second explicit yes for the amount. Tell the user the total and why, and ask again.";
  }
  return null;
}

// A place_order refusal that leaves the bill valid: our own gate, or the server asking for the second yes.
export const billStillGood = (refusal: string) => /Blocked by Genie|Needs a second confirmation/.test(refusal);

// The confirmation_id the user has already said yes to, if nothing changed since that bill; otherwise null.
// A new bill here would throw their yes away and ask again (eval #29: two yeses, no order).
export function agreedBill(history: Msg[], wanted: { payment_method?: string; tip?: number }): string | null {
  const bill = lastPreviewId(history);
  if (!bill || (wanted.payment_method ?? bill.method) !== bill.method || (wanted.tip ?? bill.tip) !== bill.tip) return null;
  const said = history.slice(bill.index + 1).filter((m) => m.role === "user").map((m) => m.parts.filter((p) => p.type === "text").map((p) => p.text).join(" "));
  if (!said.length || !said.every((t) => isAffirmative(t) && !differsFromBill(t, bill))) return null;
  // Since that bill, only refusals that leave the bill valid are fine. Anything else (cart edit, expired bill, order placed) needs a new bill.
  const tools = history.slice(bill.index).flatMap((m) => m.parts).filter(toolName);
  const since = tools.slice(tools.findLastIndex((p) => toolName(p) === "preview_order" && JSON.stringify(p.output ?? "").includes(bill.id)) + 1);
  return since.every((p) => toolName(p) === "place_order" && billStillGood(p.errorText ?? JSON.stringify(p.output ?? ""))) ? bill.id : null;
}

// The latest price limit the user stated in this chat ("under 150", "below ₹300", "300 ke andar"), or null.
// Lives in code because the model can forget a limit from an earlier turn (eval #34: "dessert under 150" -> ₹272).
const LIMIT = /(?:under|below|less than|within|upto|up to|max(?:imum)?|budget(?: of| is)?)\s*(?:rs\.?|₹|inr)?\s*(\d{2,5})(?!\s*(?:min|mins|minutes|km|\d))|(?:rs\.?|₹)?\s*(\d{2,5})\s*(?:ke andar|tak|se kam)/gi;
const NO_LIMIT = /\b(no (price )?limit|any price|forget the (price|limit|budget)|price doesn'?t matter|raise (it|the limit)|increase (it|the limit)|go over|over is (fine|ok))\b/i;

export const overLimit = (total: number, limit: number) =>
  `Blocked by Genie: the cart total ₹${total} is above the user's limit of ₹${limit}. Change the cart to fit the limit. If it can't fit, give the reason every time ("I can't choose over your limit: we don't have anything safe under ₹${limit}") and ask one yes/no question: is ₹${total} OK? If the user asked for this quantity, just say it goes over and ask. A plain yes allows it; then call preview_order again.`;

// The over-limit amount Genie asked about in this message: a refused bill, or the closest dish search found.
function askedTotal(m?: Msg): number | null {
  const bill = m?.parts.findLast((p) => toolName(p) === "preview_order");
  if (bill) return Number(bill.state === "output-error" && bill.errorText?.match(/cart total ₹(\d+) is above the user's limit/)?.[1]) || null;
  const search = m?.parts.findLast((p) => toolName(p) === "search_restaurants" && p.state === "output-available");
  const price = (search?.output as { structuredContent?: { closest_option?: { price: number } } })?.structuredContent?.closest_option?.price;
  return price && m!.parts.some((p) => p.type === "text" && p.text?.includes(`₹${price}`)) ? price : null; // only if the user was told it
}

export function priceLimit(messages: Msg[]): number | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    // A limit belongs to one order: stop at the last order that was placed.
    if (messages[i].parts.some((p) => toolName(p) === "place_order" && p.state === "output-available")) return null;
    if (messages[i].role !== "user") continue;
    const text = messages[i].parts.filter((p) => p.type === "text").map((p) => p.text).join(" ");
    const found = [...text.matchAll(LIMIT)].map((m) => Number(m[1] ?? m[2]));
    if (found.length) return found[found.length - 1];
    if (NO_LIMIT.test(text)) return null;
    // "Yes" to "that comes to ₹544, above your ₹300, is that OK?" raises the limit to exactly that amount.
    const asked = isAffirmative(text) ? askedTotal(messages[i - 1]) : null;
    if (asked) return asked;
  }
  return null;
}
