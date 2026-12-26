import { createHash } from "node:crypto";
import { Pool } from "pg";
import restaurants from "@/data/restaurants.json";
import dishes from "@/data/dishes.json";

// Postgres (Neon) when DATABASE_URL is set; otherwise an embedded Postgres (PGlite) in ./.pglite for local dev.
// Both expose query(text, params) -> { rows }, so the rest of the app doesn't care which one runs.
type Db = { query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }>; exec?: (sql: string) => Promise<unknown> };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS restaurants (
  id text PRIMARY KEY, name text NOT NULL, city text NOT NULL, cuisine text NOT NULL, description text NOT NULL,
  lat double precision NOT NULL, lng double precision NOT NULL, rating double precision NOT NULL,
  open_hours text NOT NULL, is_open boolean NOT NULL, price_band int NOT NULL
);
CREATE TABLE IF NOT EXISTS dishes (
  id text PRIMARY KEY, restaurant_id text NOT NULL REFERENCES restaurants(id), name text NOT NULL,
  veg_type text NOT NULL CHECK (veg_type IN ('veg', 'egg', 'nonveg')), jain_friendly boolean NOT NULL,
  spice_level int NOT NULL, allergens text[] NOT NULL, price int NOT NULL, prep_minutes int NOT NULL,
  rating double precision NOT NULL
);
CREATE INDEX IF NOT EXISTS dishes_restaurant_idx ON dishes (restaurant_id);
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL, password_hash text,
  name text NOT NULL DEFAULT '', address text NOT NULL DEFAULT '', city text NOT NULL,
  lat double precision NOT NULL, lng double precision NOT NULL,
  diet text NOT NULL CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
  allergens text[] NOT NULL DEFAULT '{}', budget int NOT NULL DEFAULT 500 CHECK (budget > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Phone login: an account has an email (password login), a phone (OTP login) or both.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone text UNIQUE;
-- Roles: customers sign up in the app; admin accounts exist only through the admin login (ADMIN_EMAIL).
ALTER TABLE users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin'));
-- AI budget manager: an optional monthly food budget.
ALTER TABLE users ADD COLUMN IF NOT EXISTS monthly_budget int CHECK (monthly_budget > 0);
CREATE TABLE IF NOT EXISTS otps (
  phone text PRIMARY KEY, code_hash text NOT NULL, expires_at timestamptz NOT NULL,
  attempts int NOT NULL DEFAULT 0, sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS tokens (
  hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('session', 'mcp')), expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- 'admin' sessions come only from the admin login and are kept apart from customer sessions and MCP tokens.
ALTER TABLE tokens DROP CONSTRAINT IF EXISTS tokens_kind_check;
-- 'locate' = a one-time, 15-minute link an assistant gives the user to share their phone's location.
ALTER TABLE tokens ADD CONSTRAINT tokens_kind_check CHECK (kind IN ('session', 'mcp', 'admin', 'locate'));
CREATE TABLE IF NOT EXISTS cart_items (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, dish_id text NOT NULL REFERENCES dishes(id),
  qty int NOT NULL CHECK (qty BETWEEN 1 AND 50), added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dish_id)
);
-- Group orders: friends' names on the dishes they added to the host's cart.
ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS added_by text[] NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS group_orders (
  id text PRIMARY KEY, host_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES restaurants(id), created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL, closed_at timestamptz
);
CREATE TABLE IF NOT EXISTS previews (
  id text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_hash text NOT NULL, total int NOT NULL, needs_extra_confirmation boolean NOT NULL,
  expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE TABLE IF NOT EXISTS orders (
  id text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES restaurants(id), items jsonb NOT NULL, total int NOT NULL,
  prep_minutes int NOT NULL, travel_minutes int NOT NULL, address text NOT NULL,
  placed_at timestamptz NOT NULL DEFAULT now(), cancelled_at timestamptz
);
CREATE INDEX IF NOT EXISTS orders_user_idx ON orders (user_id, placed_at DESC);
-- Checkout: the bill fixes where the order goes and how it's paid (pay on delivery; no online payment).
ALTER TABLE previews ADD COLUMN IF NOT EXISTS deliver_to text;
ALTER TABLE previews ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'cash';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'cash';
-- Tip for the rider, chosen by the user on the bill. total stays the food total, so budgets and spending don't count tips.
ALTER TABLE previews ADD COLUMN IF NOT EXISTS tip int NOT NULL DEFAULT 0 CHECK (tip BETWEEN 0 AND 500);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS tip int NOT NULL DEFAULT 0 CHECK (tip BETWEEN 0 AND 500);
-- Where the order goes (for the live rider map); null on orders placed before this existed.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS lat double precision;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS lng double precision;
-- ---------- Admin panel ----------
-- New columns are nullable, so the dataset seed below and existing rows keep working unchanged.
-- Staff sign in at /admin/login. The owner is the ADMIN_EMAIL account; everyone else is added on the Staff page.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('customer', 'admin', 'staff'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS staff_role text CHECK (staff_role IN ('manager', 'order_manager', 'kitchen', 'delivery_manager'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS staff_restaurant_id text REFERENCES restaurants(id); -- null = every restaurant
ALTER TABLE users ADD COLUMN IF NOT EXISTS disabled_at timestamptz;
-- stage_at: null = autopilot (status follows the clock). Otherwise staff run the order: {"ACCEPTED": time, ...} for each step done.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS stage_at jsonb;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_reason text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS courier text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_issue text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at timestamptz; -- set only when staff confirm the money was collected
CREATE INDEX IF NOT EXISTS orders_placed_idx ON orders (placed_at DESC);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS manual_orders boolean; -- true = new orders wait for staff
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS delay_minutes int CHECK (delay_minutes BETWEEN 0 AND 120);
ALTER TABLE dishes ADD COLUMN IF NOT EXISTS sold_out_at timestamptz;
ALTER TABLE dishes ADD COLUMN IF NOT EXISTS removed_at timestamptz; -- hidden, not deleted: old orders still point at it
ALTER TABLE dishes ADD COLUMN IF NOT EXISTS stock int CHECK (stock >= 0); -- null = not counted
-- Every admin change: who, what, when. Written in the same statement as the change itself.
CREATE TABLE IF NOT EXISTS audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), actor_id uuid, actor text NOT NULL,
  role text NOT NULL, action text NOT NULL, target text NOT NULL, detail text NOT NULL DEFAULT '', restaurant_id text
);
CREATE INDEX IF NOT EXISTS audit_target_idx ON audit_log (target);
-- OAuth for claude.ai / ChatGPT connectors: registered clients and single-use authorization codes (stored hashed).
-- The access tokens they get are ordinary 'mcp' rows in tokens.
CREATE TABLE IF NOT EXISTS oauth_clients (
  id text PRIMARY KEY, name text NOT NULL, redirect_uris jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash text PRIMARY KEY, client_id text NOT NULL, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  redirect_uri text NOT NULL, code_challenge text NOT NULL, expires_at timestamptz NOT NULL
);
`;

// The dishes table carries a comment with this version once its tables and data are ready.
const VERSION = createHash("sha256").update(SCHEMA).digest("hex").slice(0, 16);

async function connect(): Promise<Db> {
  let db: Db;
  if (process.env.DATABASE_URL) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
    pool.on("error", (e) => console.error("Idle database connection closed:", e.message)); // Neon closes idle ones; without this Node exits
    db = pool;
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    db = new PGlite(".pglite") as unknown as Db;
  }
  // Every cold start comes here. ALTER TABLE locks whole tables, so parallel cold starts used to block each other and
  // fail requests. Now they only read the version, and the setup runs once per schema change.
  const { rows } = await db.query("SELECT obj_description(to_regclass('dishes'), 'pg_class') AS version");
  if ((rows[0] as { version: string | null }).version !== VERSION) await setUp(db);
  return db;
}

async function setUp(db: Db) {
  // Sent as one message, so Postgres runs it as one transaction and the lock lets one server do it at a time.
  const sql = `SELECT pg_advisory_xact_lock(7421); ${SCHEMA}`;
  await (db.exec ? db.exec(sql) : db.query(sql));
  // Seed once from the provided dataset; ON CONFLICT makes concurrent cold starts safe.
  const { rows } = await db.query("SELECT count(*)::int AS n FROM dishes");
  if ((rows[0] as { n: number }).n === 0) {
    await db.query("INSERT INTO restaurants SELECT * FROM jsonb_populate_recordset(null::restaurants, $1::jsonb) ON CONFLICT DO NOTHING", [JSON.stringify(restaurants)]);
    await db.query("INSERT INTO dishes SELECT * FROM jsonb_populate_recordset(null::dishes, $1::jsonb) ON CONFLICT DO NOTHING", [JSON.stringify(dishes)]);
  }
  await db.query(`COMMENT ON TABLE dishes IS '${VERSION}'`); // last, so a setup that stopped halfway runs again
}

// One connection per server process (survives Next.js hot reload in dev).
const g = globalThis as { _twiggyDb?: Promise<Db> };

export async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  g._twiggyDb ??= connect().catch((e) => {
    g._twiggyDb = undefined; // retry on the next request instead of caching the failure
    throw e;
  });
  const db = await g._twiggyDb;
  return (await db.query(text, params)).rows as T[];
}
