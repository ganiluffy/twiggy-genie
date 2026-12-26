// Genie's speaking voice: the browser's own text-to-speech (free, no key), made to sound better by choosing the most
// natural voice the device has and by reading a cleaned-up version of the reply.

type Voice = { name: string; lang: string; localService: boolean };

const base = (lang: string) => lang.toLowerCase().split(/[-_]/)[0];

// The most natural voice for the language, or undefined if the device has none. Neural voices ("Natural" in Edge,
// "Premium"/"Enhanced" on Apple) first, then Google's and other online ones, then the right accent (en-IN over en-US).
export function pickVoice<V extends Voice>(voices: V[], lang: string): V | undefined {
  const score = (v: V) => (/natural|neural|premium|enhanced/i.test(v.name) ? 8 : 0) + (/google/i.test(v.name) || !v.localService ? 4 : 0)
    + (v.lang.toLowerCase().replace("_", "-") === lang.toLowerCase() ? 2 : 0) + (/\b(david|mark)\b/i.test(v.name) ? -1 : 0);
  return voices.filter((v) => base(v.lang) === base(lang)).sort((a, b) => score(b) - score(a))[0];
}

// What to say out loud: no emoji, markdown or order ids, "₹1,240" as "1240 rupees", "25 min" as "25 minutes".
// Returned in short sentences, because Chrome cuts off its online voices after about 15 seconds of one long text.
export function speakable(text: string, lang = "en-IN"): string[] {
  const rupees = ({ en: "rupees", hi: "रुपये", mr: "रुपये", bn: "টাকা", ta: "ரூபாய்", te: "రూపాయలు", kn: "ರೂಪಾಯಿ", ml: "രൂപ", gu: "રૂપિયા" } as Record<string, string>)[base(lang)] ?? "rupees";
  const clean = text
    .replace(/^.*\bORD-[A-Z0-9]+\b\W*$/gm, "").replace(/\(?\bORD-[A-Z0-9]+\b\)?/g, "")
    .replace(/₹\s?(\d+(?:,\d+)*)/g, (_, n: string) => `${n.replace(/,/g, "")} ${rupees}`)
    .replace(/(\d+)\s*[×x]\s/g, "$1 ")
    .replace(base(lang) === "en" ? /\b(\d+)\s?mins?\b/g : /(?!)/g, "$1 minutes")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/[*#_`|✓✔]|\p{Extended_Pictographic}|\u{FE0F}|\u{200D}/gu, " ");
  return clean.split(/\n+|(?<=[.!?।])\s+/).map((s) => s.replace(/\s+/g, " ").replace(/\s+([.,!?])/g, "$1").trim()).filter((s) => /[\p{L}\p{N}]/u.test(s));
}
