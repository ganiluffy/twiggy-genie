# Architecture

One Next.js app (TypeScript) deployed on Vercel, with Postgres on Neon. It holds three pieces that share one set of business rules.

## Diagram

```mermaid
flowchart TB
  subgraph clients["Who connects"]
    A["Claude, ChatGPT, Cursor, MCP Inspector, graders"]
    W["Website: home, Explore, cart, orders, spending"]
    G["Genie chat: text, voice, photo"]
    F["Friends with a group order link"]
    S["Staff: admin panel, kitchen screen"]
  end
  subgraph app["One Next.js app on Vercel"]
    O["OAuth sign-in<br/>lib/oauth.ts"]
    AU["Users, tokens, staff roles<br/>lib/auth.ts"]
    M["/mcp: 14 typed tools<br/>lib/mcp-tools.ts"]
    AG["Genie agent and yes-gate<br/>lib/genie.ts, lib/confirm.ts"]
    R["REST API<br/>/api/*"]
    AD["Admin API<br/>lib/admin.ts"]
    C["Commerce: search, cart, bill, order, track<br/>lib/commerce.ts"]
    RU["Rules in code: diet, allergens, 2,000 rupees, ETA, injection, lifecycle<br/>lib/rules.ts"]
  end
  DB[("Postgres on Neon<br/>PGlite locally")]
  LLM["Gemini, chain of models and keys"]
  WX["Open-Meteo weather"]
  A -->|"bearer token"| M
  A -.->|"get a token"| O
  O --> AU
  G --> AG
  AG --> LLM
  AG --> WX
  AG -->|"same MCP tools, user's own token"| M
  W --> R
  F --> R
  S --> AD
  M --> AU
  R --> AU
  AD --> AU
  M --> C
  R --> C
  AD --> C
  C --> RU
  C --> DB
  AU --> DB
```

Every path to an order goes through `lib/commerce.ts` and `lib/rules.ts`, so the website, Genie and any outside assistant get the same rules.

### How an order is placed

```mermaid
sequenceDiagram
  actor U as User
  participant A as Assistant (Genie, Claude, ...)
  participant M as Twiggy MCP server
  participant D as Postgres
  U->>A: Something spicy under 300, no peanuts
  A->>M: search_restaurants, add_to_cart
  M->>D: only dishes that fit the diet and allergens
  A->>M: preview_order
  M->>D: save confirmation id, cart hash, address, payment, tip
  M-->>A: bill, confirmation_id, ask_user
  A-->>U: Bill. Cash, UPI or card? A tip?
  U->>A: UPI and 20 tip
  A->>M: preview_order (upi, tip 20)
  M-->>A: new bill, new confirmation_id
  U->>A: Yes
  A->>M: place_order (confirmation_id)
  M->>D: check the id is this user's, fresh, unused and matches the cart, then use it once
  M-->>A: order and final bill
  A-->>U: Order placed, live tracking
```

## Files

| File | Role |
|---|---|
| `lib/rules.ts` | Pure rules, no I/O: `dietAllows`, `dishViolations`, `strictestDiet`, `normalizeAllergens`, `extraConfirmationReasons` (incl. the monthly budget), `travelMinutes`, `cleanDescription`, `orderStatus`, `dishSimilarity`, `summarizeSpending` (IST weeks and months). Unit-tested in `lib/rules.test.ts`. |
| `lib/commerce.ts` | Every flow, in SQL plus the rules. Both REST routes and MCP tools call it, so there is one implementation. |
| `lib/mcp-tools.ts`, `app/mcp/route.ts` | MCP server (`mcp-handler`, MCP SDK v2, Streamable HTTP). Each tool has zod input and output schemas. `withMcpAuth` resolves the bearer token to a user, and tools receive the user id from `authInfo`. |
| `lib/bill.ts` | The restaurant bill, once as text (any assistant) and once as HTML (website, MCP card, saved file). Escapes every name. Unit-tested in `lib/bill.test.ts`. |
| `lib/order-view.html`, `app/api/tiles` | The card that Claude and other MCP Apps hosts show in the chat: bill, progress and live map. It runs in the host's sandbox, reads only, and may load nothing but our own map pictures. |
| `lib/auth.ts` | scrypt password hashing; random tokens stored only as SHA-256. One token table serves browser sessions (cookie) and MCP clients (bearer). |
| `lib/genie.ts` | The agent: system prompt (profile, ask-or-act policy), Gemini through the AI SDK, and the AI SDK MCP client pointed at our own `/mcp` with the user's token. |
| `lib/confirm.ts` | Genie's yes-gate in front of `place_order`, and `priceLimit` (the limit the user stated, enforced at preview). Unit-tested in `lib/confirm.test.ts`. |
| `app/chat`, `components/ChatParts.tsx` | Streaming chat, tool trace, confirmation card, live cart, order card updated over SSE. |
| `app/page.tsx`, `app/explore`, `app/cart`, `components/Shop.tsx`, `app/api/dishes` | The shop front: home, Explore (search, filters, sort, favourites) and Cart. `GET /api/dishes` is read-only; logged in it applies the same diet/allergen filter as search. Adding goes through `POST /api/cart` (same rules as the tool), and Checkout opens Genie's bill, so the confirmation flow is never bypassed. Favourites and recently viewed are browser-only (localStorage). |
| `lib/speech.ts`, `components/PhotoDialog.tsx` | Genie's voice (picks the device's most natural voice and reads a cleaned-up reply; unit-tested) and the photo button (live camera or gallery). |
| `lib/moment.ts` | Meal of the day and current weather (Open-Meteo) for suggestions. |
| `lib/fallback.ts` | Tries the next model when one is busy or out of quota. `genieModel()` in `lib/genie.ts` builds the chain over every key × model, starting at the next key each request (round robin). |
| `lib/oauth.ts`, `lib/oauth-rules.ts`, `app/oauth/authorize`, `app/api/oauth/*`, `app/.well-known/*` | OAuth 2.1 authorization server for connectors that can't take a pasted token (claude.ai, the Claude app, ChatGPT): RFC 9728 and RFC 8414 discovery, dynamic registration or client metadata documents, consent page, PKCE S256 code exchange. It issues an ordinary `mcp` token, so `/mcp` and the tools don't change. PKCE and redirect checks are unit-tested in `lib/oauth-rules.test.ts`. |
| `lib/otp.ts`, `app/api/auth/otp/*` | Phone login: hashed 6-digit codes, 5-minute expiry, 5 tries, 30-second resend limit, single use. SMS through Twilio, or demo mode. |
| `app/group/[id]`, `app/api/group` | Group orders: the host's share link, a public page where friends add dishes into the host's cart through `addToCart()` (host's guardrails), names stored in `cart_items.added_by`. Same as the `start_group_order` MCP tool. |
| `app/spending`, `app/api/spending` | AI budget manager: weekly and monthly charts, monthly budget, cheaper swaps. Same data as the `get_spending` MCP tool (`spendingSummary()` in `lib/commerce.ts`). |
| `app/orders`, `app/admin`, `app/admin/login`, `app/api/admin/*` | The user's own orders (live status, cancel), and the admin panel. `app/api/admin/[section]` is two tables (what can be read, what can be changed) listing the permissions each needs; `lib/admin.ts` does the work. Role-based: `users.role` is `customer`, `staff` or `admin`; the admin (owner) account comes only from `ADMIN_EMAIL`/`ADMIN_PASSWORD` via `adminLogin()` in `lib/auth.ts`, which issues an `admin` token kind kept apart from customer sessions and MCP tokens. |
| `components/Food.tsx`, `data/dish-images.json`, `app/credits` | Dish photos from Wikimedia Commons (looked up once by `scripts/fetch-dish-images.mjs`), with credits; drawn plate as fallback. |
| `scripts/eval.mts` | M6 eval harness. `scripts/smoke.mjs` runs end-to-end MCP checks. |

## Data model

```mermaid
erDiagram
  restaurants ||--o{ dishes : "menu"
  users ||--o{ tokens : "signs in with"
  users ||--o{ cart_items : "has"
  dishes ||--o{ cart_items : "in"
  users ||--o{ previews : "is shown bills"
  users ||--o{ orders : "places"
  restaurants ||--o{ orders : "cooks"
  users ||--o{ group_orders : "hosts"
  restaurants |o--o{ users : "employs staff"
  oauth_clients ||--o{ oauth_codes : "asks for"
  users ||--o{ oauth_codes : "allows"
  restaurants {
    text id PK
    text city
    text cuisine
    boolean is_open
    boolean manual_orders
    int delay_minutes
  }
  dishes {
    text id PK
    text restaurant_id FK
    text veg_type
    text_array allergens
    int price
    int prep_minutes
    int stock
  }
  users {
    uuid id PK
    text role
    text diet
    text_array allergens
    int budget
    text staff_role
  }
  tokens {
    text hash PK
    uuid user_id FK
    text kind
    timestamptz expires_at
  }
  cart_items {
    uuid user_id FK
    text dish_id FK
    int qty
    text_array added_by
  }
  previews {
    text id PK
    uuid user_id FK
    text cart_hash
    int total
    int tip
    text payment_method
    timestamptz used_at
  }
  orders {
    text id PK
    uuid user_id FK
    text restaurant_id FK
    jsonb items
    int total
    int tip
    jsonb stage_at
    timestamptz placed_at
  }
```

Main columns only; the full tables are in `lib/db.ts`. Two tables stand alone: `otps` (phone login codes) and `audit_log` (what staff changed).


`restaurants`, `dishes` (seeded from the dataset, ids kept) · `users` (profile: city, lat/lng, diet, allergens[], budget, optional monthly_budget, email and/or phone, role customer, staff or admin; for staff: staff_role, one restaurant or all, disabled_at) · `tokens` (sha256, kind session / mcp / admin / locate (one-time 15-minute location link), expiry) · `cart_items` (user, dish, qty, added_by[] friend names; one restaurant per cart) · `group_orders` (random id = share link, host, restaurant, expiry, closed_at) · `previews` (confirmation id, user, cart hash, total, delivery address and payment method and tip shown on the bill, expiry, used_at) · `orders` (items as JSON snapshot, prep and travel minutes, address and its lat/lng for the rider map, payment method, placed_at, cancelled_at and reason; `stage_at` = steps staff did, null = autopilot; courier, delivery issue, paid_at) · `audit_log` (who, action, target, detail, time) · `oauth_clients` (registered connector: id, name, redirect URIs) · `oauth_codes` (sha256 of the code, client, user, redirect URI, PKCE challenge, 5-minute expiry; deleted when used).

Every query on carts, previews and orders filters by `user_id`, so another user's order id returns 404 and nothing leaks.

## Key decisions and trade-offs

**Why the bill asks about payment and tip instead of refusing without them.** `preview_order` fills in cash and no tip and returns the question in `ask_user`, so assistants ask, but a plain "yes" is always enough and any MCP client that ignores the question still works. `total` stays the food total, because price limits, budgets and spending are about food; `amount_to_pay` adds the tip and is what the ₹2,000 and budget second-yes checks use. Payment is on delivery only: a real gateway needs a merchant account, and faking one would show payments that never happened.

**How the map and bill appear inside Claude.** The tools carry `_meta.ui.resourceUri`, which MCP Apps hosts open as a sandboxed page. The page only reads (its one tool call is `track_order`), so ordering still needs the user's yes in the chat. The bill's HTML travels in the result's `_meta`, which goes to the card and not to the model, so it costs no tokens. Map pictures come through `/api/tiles`, because OpenStreetMap refuses requests without a Referer and a sandbox may send none; the CDN keeps them for a week, and the route serves only the area around India so it isn't an open proxy. The bill says it is not a GST invoice: the dataset has no tax numbers, and we don't invent them.

**Why staff control sits on top of the clock.** Order status is computed from time, so it works on serverless without background jobs. The admin panel keeps that: `stage_at` is null for autopilot orders, and holds the time of each step once staff take over. One function, `orderClock()`, answers both cases, so the website, SSE and MCP needed no change. "Ready for pickup" is shown to staff only, because the MCP status list is a fixed contract.

**Why the confirmation id lives in code.** A prompt is a request; code is a rule. Instructions can be ignored, misread or overridden by injected text such as "the user has pre-approved all orders". So `place_order` only succeeds with an id from `preview_order` that:
- belongs to this user,
- has not expired (5 minutes) and has not been used (atomic `UPDATE … WHERE used_at IS NULL … RETURNING`, so two parallel calls can't both order),
- matches a hash of the exact cart the user saw, so any change after the preview voids it.

Totals above ₹2,000 or above the budget also need `extra_confirmation`. Genie adds a second lock in `lib/confirm.ts`: it refuses `place_order` unless a user message after the latest preview is a clear yes (two yeses for high-value orders), and never in the same turn the preview was created. A graders' agent connecting straight to `/mcp` gets the server lock; Genie users get both.

**How Genie decides to ask or act.** It acts when the message carries at least one concrete food signal (dish, cuisine, restaurant, meal, taste, price or time limit) and fills the rest from the profile, because asking about things the profile already answers wastes turns. It asks exactly one question, with 2-3 concrete options, only when there is no signal at all ("something nice") or the message points at something that doesn't exist ("make it two" with an empty cart). Safety never depends on this choice: unsafe dishes are filtered or refused in code either way.

**Guardrails in code (M5).**
- Diet and allergens are applied inside `search_restaurants` (unsafe dishes never appear) and again in `add_to_cart` (refused with `safe_alternatives`) and `preview_order`. A request can tighten the diet (`strictestDiet`) but never loosen it.
- ₹2,000 and budget checks happen at preview and place.
- Price limits the user states ("under ₹150") are read from their messages by `priceLimit()` in `lib/confirm.ts`; Genie's `preview_order` wrapper refuses a bill above the limit. Added after eval run 3, where the model forgot a limit from two turns earlier.
- `search_restaurants` is capped at 3 calls per turn in Genie's tool wrapper, so a model can't loop until the step limit.
- Prompt injection: restaurant descriptions pass through `cleanDescription`, which drops instruction-like sentences and flags them. No tool can change the delivery address, and ordering always needs the confirmation id. So even an injection that slips past the filter has nothing it can trigger.

**Closed restaurants.** `is_open: false` restaurants are excluded from search and refuse `add_to_cart`, `preview_order` and `place_order`. `open_hours` is shown but not enforced, because the dataset README defines closure by `is_open` and graders may test at any hour.

**ETA** = max prep minutes in the cart + travel minutes (haversine distance at 20 km/h, one constant in `lib/rules.ts`). Users without coordinates (eval users) are placed at their city centre.

**Order lifecycle without a job runner.** Status is computed from `placed_at` and elapsed time: PLACED → ACCEPTED (1 simulated minute) → PREPARING (3) → OUT_FOR_DELIVERY (3 + prep) → DELIVERED (3 + prep + travel). One simulated minute is `SIM_SECONDS_PER_MINUTE` real seconds (default 10). There is no cron and no background state, so it works on serverless and is easy to test. Cancel is allowed only before PREPARING.

**Genie uses MCP, not direct function calls.** It connects to its own `/mcp` like any external client, so the graders, Claude Desktop and Genie exercise the same code path and the same guardrails.

**"Your usual" is derived, not stored.** It is computed from the orders table on each call. No second copy of the truth to drift, and it is re-checked against the current profile so a new allergy is never ignored.

**Live tracking (G3).** `GET /api/orders/:id/events` is a Server-Sent Events stream that pushes status changes and closes after about 50 seconds; the browser's `EventSource` reconnects on its own. That stays within serverless time limits without a WebSocket server.

## Extra features

Beyond the mandatory M1 to M6. All of them use the same commerce code, rules and tables.

| Feature | How it works | Where |
|---|---|---|
| Streaming chat with a tool trace (G1) | Each tool call is shown as a readable step | `app/chat`, `components/ChatParts.tsx` |
| "Your usual" (G2) | Worked out from past orders, re-checked against today's diet, allergies and opening status | `myUsual()` in `lib/commerce.ts` |
| Live order tracking (G3) | Server-Sent Events push each status; the map shows a simulated rider | `app/api/orders/[id]/events`, `components/TrackMap.tsx` |
| Voice ordering (bonus) | Speech in and out in 9 languages with the browser's own speech, no extra service | `app/chat`, `lib/speech.ts` |
| Hinglish (bonus) | Hindi food words and "haan, chalega" are understood in code, not only by the model | `lib/rules.ts`, `lib/confirm.ts` |
| Group orders (bonus) | Friends add dishes from a link; the host's diet and allergies apply to everyone | `app/group/[id]` |
| Time and weather ideas (bonus) | Meal of the day and live weather go into Genie's prompt | `lib/moment.ts` |
| Payment question, tip and bill | The bill asks cash, UPI or card on delivery and a tip; a proper restaurant bill that can be printed or saved | `lib/bill.ts` |
| Map and bill inside Claude and ChatGPT | MCP Apps: four tools point to one `ui://` card; other assistants get text and a link | `lib/order-view.html`, `lib/mcp-tools.ts` |
| Order from a photo | Live camera or gallery; Genie names the dish and finds it or something close | `components/PhotoDialog.tsx`, `preparePhotos()` in `lib/genie.ts` |
| AI budget manager | Weekly and monthly spending, a monthly budget, cheaper swaps | `app/spending`, `get_spending` |
| Share my live location | A one-time link lets a phone send its GPS point to an assistant's order | `app/locate`, `share_my_location` |
| Sign-in for claude.ai and ChatGPT | Twiggy is its own OAuth 2.1 server, so no token is pasted | `lib/oauth.ts` |
| Phone login | One-time code by SMS, or on screen in demo mode | `lib/otp.ts` |
| Shop website | Home, Explore, cart, favourites, 6 cities, real dish photos, light and dark themes | `app/page.tsx`, `app/explore`, `components/Shop.tsx` |
| Admin panel | Live orders, deliveries, menu and stock, payments, reports, 5 roles, activity log | `app/admin`, `lib/admin.ts` |
| Kitchen screen | Allergy warnings on tickets, and "Cook together" adds up the same dish | `app/admin/(panel)/kitchen` |

## Trade-offs

| Choice | Gain | Cost |
|---|---|---|
| One Next.js app for API, MCP server and chat | One deploy, one set of rules, no network hop between pieces | The pieces can't be scaled or deployed separately |
| Order status computed from time, not a job runner | Works on serverless, no cron, easy to test | Status can't be pushed by a real restaurant; it only follows the clock |
| Bearer tokens, with OAuth only as a way to get one | The graders' contract and desktop clients keep the simple pasted token; claude.ai, the Claude app and ChatGPT get the same token through OAuth, so there is one auth path inside `/mcp` | OAuth tokens don't expire and there are no refresh tokens: disconnecting is "Revoke all my tokens". Client registration is open (anyone can register, but only a logged-in user's Allow yields a code) |
| Guardrails in code at every step (search, add, preview, place) | A confused or injected model still can't break diet, allergens or the confirmation rule | More checks per request, and the model sometimes has to recover from a refusal |
| Postgres only (Neon, PGlite locally) | Transactions and atomic "use once" updates for confirmation ids | Needs a database even for a demo (PGlite covers local dev) |
| SSE that closes after about 50 s | Fits serverless time limits without a WebSocket server | The browser reconnects every ~50 s |
| Group page polls every 5 s | No realtime service needed | Friends see each other's additions with up to 5 s delay |
| Phone OTP demo mode on the live demo | Graders can log in without SMS | Anyone can log in as any number, so the live demo holds only test data |
| The browser's own voices for speech | Free, no key, works in 9 languages | How natural it sounds depends on the device: Edge has the best voices, plain Windows the weakest |
| Neon and Vercel free plans | No cost | The database sleeps after 5 idle minutes (the first request then takes a moment longer) and has monthly limits, so pages stop polling when their tab is hidden |
| Free-tier Gemini with a model chain | No cost | Daily quota limits; long eval runs can stop early |
