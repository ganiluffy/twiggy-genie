// One-off: finds a free-licensed photo of every dish on Wikimedia Commons (exact dish name first, then the
// Wikipedia article's photo) and writes
// data/dish-images.json (photo URL, author, license, source page) so the app never calls Wikipedia at runtime.
// Usage: node scripts/fetch-dish-images.mjs            (all dishes)
//        node scripts/fetch-dish-images.mjs "dish" …   (only these, keeping the rest of the file)
import { readFile, writeFile } from "node:fs/promises";

// Dish (without size/combo variant) -> Wikipedia articles to try, best first.
const CANDIDATES = {
  "mysore masala dosa": ["Mysore masala dosa", "Masala dosa"],
  "chettinad chicken": ["Chicken chettinad", "Chettinad cuisine"],
  "rava upma": ["Upma"],
  "idli sambar": ["Idli", "Sambar (dish)"],
  "medu vada": ["Medu vada"],
  "masala dosa": ["Masala dosa", "Dosa (food)"],
  "lemon rice": ["Lemon rice"],
  "veg manchurian": [], // pinned to a Gobi Manchurian photo in PICK
  "kung pao chicken": ["Kung Pao chicken"],
  "chilli paneer": ["Paneer"], // "Chilli paneer" redirects to a page whose photo is a text banner
  "schezwan fried rice": [], // veg dish: only a Commons photo without egg or meat
  "egg fried rice": ["Egg fried rice", "Fried rice"],
  "veg hakka noodles": ["Chow mein"],
  "paneer biryani": [], // pinned in PICK
  "egg biryani": ["Egg biryani", "Biryani"],
  "veg dum biryani": ["Vegetable biryani", "Biryani"],
  "mutton biryani": ["Kacchi biryani", "Biryani"],
  "hyderabadi chicken biryani": ["Hyderabadi biryani", "Biryani"],
  "pav bhaji": ["Pav bhaji"],
  "vada pav": ["Vada pav"],
  "pani puri": ["Pani puri", "Panipuri"],
  "dabeli": ["Dabeli"],
  "bhel puri": ["Bhelpuri", "Bhel puri"],
  "chicken kathi roll": ["Kati roll"],
  "sprouts chaat": ["Sprouting", "Chaat"],
  "paneer tikka salad": ["Paneer tikka"],
  "millet khichdi": ["Khichdi"],
  "grilled chicken bowl": ["Tandoori chicken"],
  "quinoa salad": ["Salad"], // the Quinoa article shows the plant
  "rasmalai": ["Ras malai", "Rasmalai"],
  "fruit custard": ["Fruit custard", "Custard"],
  "peanut chikki": ["Chikki"],
  "gulab jamun": ["Gulab jamun"],
  "chocolate brownie": ["Chocolate brownie"],
  "jeera rice": ["Jeera rice"],
  "chole bhature": ["Chole bhature"],
  "dal makhani": ["Dal makhani"],
  "aloo paratha": ["Aloo paratha", "Paratha"],
  "rogan josh": ["Rogan josh"],
  "butter chicken": ["Butter chicken"],
  "paneer butter masala": ["Paneer makhani", "Paneer butter masala"],
  "kadai paneer": ["Kadai paneer", "Kadai chicken"],
  "veg thali": ["Thali"],
  "fish fry": ["Fish fry", "Fried fish"],
  "crab masala": ["Crab curry", "Crab masala"],
  "prawn curry": ["Prawn curry", "Chingri malai curry"],
};

const API = "https://en.wikipedia.org/w/api.php";
const COMMONS = "https://commons.wikimedia.org/w/api.php";
const UA = { "user-agent": "TwiggyGenieDemo/1.0 (hackathon demo; dish thumbnails)" };
const strip = (html = "") => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Polite: one request at a time, a pause between them, and back off when Wikipedia says 429.
async function wiki(params, base = API) {
  for (let attempt = 1; ; attempt++) {
    await sleep(2500);
    const res = await fetch(`${base}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`, { headers: UA });
    const body = res.ok ? await res.json() : null;
    if (body && !body.error) return body;
    // Rate limits come back as HTTP 429 or as {"error": {"code": "ratelimited"}} with HTTP 200.
    const limited = res.status === 429 || /ratelimit|maxlag|busy/i.test(`${body?.error?.code} ${body?.error?.info}`);
    if (!limited || attempt === 10) throw new Error(`Wikimedia API: ${body?.error?.info ?? res.status}`);
    await sleep(Number(res.headers.get("retry-after") ?? 0) * 1000 || attempt * 10_000);
  }
}

// Lead image of an article, free licenses only (pilicense=free is the default, set here to be explicit).
async function leadImage(title) {
  const j = await wiki({ action: "query", titles: title, redirects: "1", prop: "pageimages", piprop: "thumbnail|name", pithumbsize: "480", pilicense: "free" });
  const page = j.query?.pages?.[0];
  return page?.thumbnail && page.pageimage ? { url: page.thumbnail.source, file: page.pageimage, article: page.title } : null;
}

// Commons only hosts free-licensed files. Search photos by the dish name and take the first whose file name
// contains every word of it ("paneer biryani" never matches a plain "chicken biryani" photo).
// PICK pins a specific Commons file for a dish after a visual check.
const PICK = {
  "veg manchurian": "gobi manchurian", // the Manchurian article photo is chicken: never on a veg dish
  "paneer biryani": "veg biryani", // no paneer biryani photo on Commons; a veg biryani is the closest
};
// Dishes whose best Commons name match looked wrong on a visual check: use the Wikipedia article photo.
const ARTICLE_ONLY = new Set(["peanut chikki"]); // its Commons match is an abstract caramel close-up
const SKIP_WORDS = /\b(logo|map|menu|poster|label|packet|sign|board|shop|stall|cart|recipe card|uncooked|raw|apple|mix|powder|making|preparation)\b/i;
// A veg dish never gets a photo whose file name says it has meat, fish or egg.
const NON_VEG = /\b(chicken|mutton|egg|eggs|fish|prawn|prawns|shrimp|meat|lamb|beef|pork|crab|keema|hyderabadi dum)\b/i;
async function commonsPhoto(name, isVeg) {
  // Step 1: search file names only (asking for metadata of many files at once returns it for just a few).
  const j = await wiki({
    action: "query", list: "search", srsearch: PICK[name] ? `intitle:"${PICK[name]}"` : `filetype:bitmap ${name}`,
    srnamespace: "6", srlimit: "20",
  }, COMMONS);
  const words = name.split(/\s+/).filter((w) => w !== "veg");
  const hit = (j.query?.search ?? []).find((r) => {
    const title = r.title.toLowerCase().replace(/[_-]/g, " ");
    return /\.(jpe?g|png|webp)$/.test(title) && !SKIP_WORDS.test(title) && !(isVeg && NON_VEG.test(title))
      && (PICK[name] ? title.includes(PICK[name].toLowerCase()) : words.every((w) => title.includes(w)));
  });
  if (!hit) return null;
  // Step 2: thumbnail, author and license of that one file.
  const k = await wiki({ action: "query", titles: hit.title, prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: "480" }, COMMONS);
  const info = k.query?.pages?.[0]?.imageinfo?.[0];
  if (!info?.thumburl) { console.log(`    (no thumbnail for ${hit.title})`); return null; }
  const meta = info.extmetadata ?? {};
  return {
    url: info.thumburl, article: hit.title,
    author: strip(meta.Artist?.value) || "Wikimedia Commons contributor",
    license: strip(meta.LicenseShortName?.value) || "see source",
    source: info.descriptionurl,
  };
}

async function credit(file) {
  const j = await wiki({ action: "query", titles: `File:${file}`, prop: "imageinfo", iiprop: "extmetadata|url" });
  const info = j.query?.pages?.[0]?.imageinfo?.[0];
  const meta = info?.extmetadata ?? {};
  return {
    author: strip(meta.Artist?.value) || "Wikimedia Commons contributor",
    license: strip(meta.LicenseShortName?.value) || "see source",
    source: info?.descriptionurl ?? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`,
  };
}

const dishes = JSON.parse(await readFile(new URL("../data/dishes.json", import.meta.url), "utf8"));
const base = (n) => n.toLowerCase().replace(/(\s*\([^)]*\))+\s*$/, "").trim();
const names = new Set(dishes.map((d) => base(d.name)));
const vegDishes = new Set(dishes.filter((d) => d.veg_type === "veg").map((d) => base(d.name)));
const only = process.argv.slice(2).map((s) => s.toLowerCase());
const file = new URL("../data/dish-images.json", import.meta.url);
// Resumable: keeps what is in the file, skips dishes that already have an exact Commons photo, saves after each.
const out = JSON.parse(await readFile(file, "utf8").catch(() => "{}"));
const save = () => writeFile(file, JSON.stringify(Object.fromEntries(Object.entries(out).sort()), null, 2) + "\n");
const todo = [...names].sort().filter((n) => (only.length ? only.includes(n) : !out[n]?.article?.startsWith("File:")));
for (const name of todo) {
  const exact = ARTICLE_ONLY.has(name) ? null : await commonsPhoto(name, vegDishes.has(name));
  if (exact) {
    out[name] = exact;
    console.log(`  ✓ ${name} <- ${exact.article} (${exact.license})`);
    await save();
    continue;
  }
  let found = null;
  for (const title of CANDIDATES[name] ?? []) {
    found = await leadImage(title);
    if (found) break;
  }
  if (!found) { console.log(`  - ${name}: no free photo found, keeps the drawn plate`); continue; }
  out[name] = { url: found.url, article: found.article, ...(await credit(found.file)) };
  console.log(`  ~ ${name} <- article "${found.article}" (${out[name].license})`);
  await save();
}
await save();
console.log(`${Object.keys(out).length} of ${names.size} dishes have photos -> data/dish-images.json`);
