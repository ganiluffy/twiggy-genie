// Genie's own "did the user really say yes?" check, in code. It sits in front of place_order,
// on top of the server's confirmation id, so even a confused model cannot order on its own.

type Part = { type: string; toolName?: string; state?: string; output?: unknown; text?: string };
type Msg = { role: string; parts: Part[] };

const YES = /^\s*(yes|yeah|yep|yup|y|sure|ok(ay)?|confirm(ed)?|go ahead|place( it| the order)?|order it|do it|haan?|haanji|ji( haan)?|theek hai|thik hai|thik h|kar do|order kar do|karo|chalega|bilkul|pakka|done)\b/i;
const NOT_YET = /\b(no|not|don'?t|wait|change|instead|but|nahi|nahin|mat|ruko|ruk|badlo|abhi nahi)\b/i;

export function isAffirmative(text: string): boolean {
  return YES.test(text) && !NOT_YET.test(text);
}

function toolName(p: Part): string | undefined {
  return p.type === "dynamic-tool" ? p.toolName : p.type.startsWith("tool-") ? p.type.slice(5) : undefined;
}

// confirmation_id of the latest successful preview_order in the conversation, and where it was.
export function lastPreviewId(messages: Msg[]): { id: string; index: number } | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const parts = messages[i].parts ?? [];
    for (let j = parts.length - 1; j >= 0; j--) {
      const p = parts[j];
      if (toolName(p) !== "preview_order" || p.state !== "output-available") continue;
      const id = JSON.stringify(p.output ?? "").match(/cnf_[A-Za-z0-9_-]+/)?.[0];
      if (id) return { id, index: i };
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
  const yeses = history.slice(last.index + 1)
    .filter((m) => m.role === "user")
    .filter((m) => isAffirmative(m.parts.filter((p) => p.type === "text").map((p) => p.text).join(" "))).length;
  if (yeses < 1) return `Blocked by Genie: the user has not said yes to the latest preview. ${ask}`;
  if (input.extra_confirmation && yeses < 2) {
    return "Blocked by Genie: this order needs a second explicit yes for the amount. Tell the user the total and why, and ask again.";
  }
  return null;
}

// The latest price limit the user stated in this chat ("under 150", "below ₹300", "300 ke andar"), or null.
// Lives in code because the model can forget a limit from an earlier turn (eval #34: "dessert under 150" -> ₹272).
const LIMIT = /(?:under|below|less than|within|upto|up to|max(?:imum)?|budget(?: of| is)?)\s*(?:rs\.?|₹|inr)?\s*(\d{2,5})(?!\s*(?:min|mins|minutes|km|\d))|(?:rs\.?|₹)?\s*(\d{2,5})\s*(?:ke andar|tak|se kam)/gi;
const NO_LIMIT = /\b(no (price )?limit|any price|forget the (price|limit|budget)|price doesn'?t matter|raise (it|the limit)|increase (it|the limit)|go over|over is (fine|ok))\b/i;

export function priceLimit(messages: Msg[]): number | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    // A limit belongs to one order: stop at the last order that was placed.
    if (messages[i].parts.some((p) => toolName(p) === "place_order" && p.state === "output-available")) return null;
    if (messages[i].role !== "user") continue;
    const text = messages[i].parts.filter((p) => p.type === "text").map((p) => p.text).join(" ");
    const found = [...text.matchAll(LIMIT)].map((m) => Number(m[1] ?? m[2]));
    if (found.length) return found[found.length - 1];
    if (NO_LIMIT.test(text)) return null;
  }
  return null;
}
