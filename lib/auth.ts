import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { q } from "./db";
import { AppError } from "./api";
import { CITY_CENTRE, inCity, normalizeAllergens, ROLE_PERMISSIONS, type City, type Diet, type Permission, type StaffRole } from "./rules";

export type User = {
  id: string; email: string | null; phone: string | null; name: string; address: string; city: City; lat: number; lng: number;
  diet: Diet; allergens: string[]; budget: number; monthly_budget: number | null;
};

export const USER_COLS = "id, email, phone, name, address, city, lat, lng, diet, allergens, budget, monthly_budget"; // never password_hash
export const SESSION_COOKIE = "twiggy_session";
export const ADMIN_COOKIE = "twiggy_admin";
const SESSION_DAYS = 30;
const ADMIN_SESSION_HOURS = 8;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(scryptSync(password, Buffer.from(salt, "hex"), 64), Buffer.from(hash, "hex"));
}

// Tokens are random; only their SHA-256 is stored, so a database leak doesn't leak usable tokens.
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function issueToken(userId: string, kind: "session" | "mcp" | "admin" | "locate"): Promise<string> {
  const token = `tg_${randomBytes(32).toString("base64url")}`;
  const expires = kind === "session" ? new Date(Date.now() + SESSION_DAYS * 864e5)
    : kind === "admin" ? new Date(Date.now() + ADMIN_SESSION_HOURS * 36e5)
    : kind === "locate" ? new Date(Date.now() + 15 * 6e4)
    : null; // MCP tokens live until revoked
  await q("INSERT INTO tokens (hash, user_id, kind, expires_at) VALUES ($1, $2, $3, $4)", [sha256(token), userId, kind, expires]);
  return token;
}

export async function revokeToken(token: string): Promise<void> {
  await q("DELETE FROM tokens WHERE hash = $1", [sha256(token)]);
}

// "Revoke all my tokens" on the profile page: disconnects every assistant using this user's MCP tokens.
export async function revokeMcpTokens(userId: string): Promise<number> {
  return (await q("DELETE FROM tokens WHERE user_id = $1 AND kind = 'mcp' RETURNING hash", [userId])).length;
}

const U_COLS = USER_COLS.split(", ").map((c) => "u." + c).join(", ");

// Location link (from the share_my_location tool): sets the user's delivery point once, then stops working.
export async function setLocationFromLink(token: string, lat: number, lng: number, address?: string): Promise<User> {
  const [user] = await q<User>(
    `SELECT ${U_COLS} FROM tokens t JOIN users u ON u.id = t.user_id
     WHERE t.hash = $1 AND t.kind = 'locate' AND t.expires_at > now()`, [sha256(token)]);
  if (!user) throw new AppError("This location link has expired or was already used. Ask your assistant for a new one.", 410);
  if (!inCity(user.city as City, lat, lng)) {
    throw new AppError(`You seem to be outside ${user.city}. Change your city in Profile on the website, or type your address there.`, 422);
  }
  const [updated] = await q<User>(`UPDATE users SET lat = $2, lng = $3, address = COALESCE($4, address) WHERE id = $1 RETURNING ${USER_COLS}`,
    [user.id, lat, lng, address?.trim() || null]);
  await q("DELETE FROM tokens WHERE hash = $1", [sha256(token)]);
  return updated;
}


// Customer sessions and MCP tokens only. Admin sessions and location links never work here: a location link can set
// the user's location once and nothing else.
export async function userFromToken(token: string): Promise<User | null> {
  const rows = await q<User>(
    `SELECT ${U_COLS} FROM tokens t JOIN users u ON u.id = t.user_id
     WHERE t.hash = $1 AND t.kind IN ('session', 'mcp') AND (t.expires_at IS NULL OR t.expires_at > now())`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

// Bearer header (API and MCP clients) or a cookie (browser): the customer cookie by default, the admin one for admin routes.
export function tokenFromRequest(req: Request, cookie = SESSION_COOKIE): string | null {
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  const m = req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${cookie}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

export async function requireUser(req: Request): Promise<User> {
  const token = tokenFromRequest(req);
  const user = token ? await userFromToken(token) : null;
  if (!user) throw new AppError("Not logged in", 401);
  return user;
}

export async function getUserById(id: string): Promise<User> {
  const rows = await q<User>(`SELECT ${USER_COLS} FROM users WHERE id = $1`, [id]);
  if (!rows[0]) throw new AppError("User not found", 401);
  return rows[0];
}

type NewUser = {
  email?: string | null; phone?: string | null; passwordHash: string | null; name?: string; address?: string; city: City;
  lat?: number; lng?: number; diet: Diet; allergens: string[]; budget: number;
};

export async function createUser(u: NewUser): Promise<User> {
  const [lat, lng] = u.lat !== undefined && u.lng !== undefined ? [u.lat, u.lng] : CITY_CENTRE[u.city];
  const rows = await q<User>(
    `INSERT INTO users (email, phone, password_hash, name, address, city, lat, lng, diet, allergens, budget)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING ${USER_COLS}`,
    [u.email?.toLowerCase() ?? null, u.phone ?? null, u.passwordHash, u.name ?? "", u.address ?? "", u.city, lat, lng, u.diet, normalizeAllergens(u.allergens), u.budget],
  );
  return rows[0];
}

export async function loginUser(email: string, password: string): Promise<User> {
  const rows = await q<User & { password_hash: string | null }>(`SELECT ${USER_COLS}, password_hash FROM users WHERE email = $1 AND role = 'customer'`, [email.toLowerCase()]); // staff use /admin/login
  const row = rows[0];
  // ponytail: no rate limiting on login; add per-IP limits before real traffic
  if (!row?.password_hash || !verifyPassword(password, row.password_hash)) throw new AppError("Invalid email or password", 401);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- drop the hash before returning
  const { password_hash, ...user } = row;
  return user;
}

export function sessionCookie(token: string, maxAgeSeconds = SESSION_DAYS * 86400, name = SESSION_COOKIE): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  // The admin cookie is Strict: it is never sent when another site links or posts to Twiggy.
  const sameSite = name === ADMIN_COOKIE ? "Strict" : "Lax";
  return `${name}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${maxAgeSeconds}${secure}`;
}

// ---------- Admins (role-based) ----------
// The admin account is defined only on the server (ADMIN_EMAIL + ADMIN_PASSWORD), signs in only at /admin/login,
// and gets an 'admin' session in its own cookie. Customer logins (password or phone code) can never become admin.

const sameSecret = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export async function adminLogin(email: string, password: string): Promise<User> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD ?? "";
  if (!adminEmail || adminPassword.length < 12) throw new AppError("Admin login is not set up on this server (ADMIN_EMAIL, ADMIN_PASSWORD of 12+ characters).", 503);
  // Check both, always, so a wrong email and a wrong password take the same time.
  const ok = sameSecret(email.trim().toLowerCase(), adminEmail) && sameSecret(password, adminPassword);
  const staff = ok ? null : await staffLogin(email, password);
  if (staff) return staff;
  if (!ok) {
    await new Promise((r) => setTimeout(r, 1000)); // ponytail: fixed delay per failure; add per-IP lockout if exposed to real attackers
    throw new AppError("Wrong admin email or password", 401);
  }
  // The admin's own user row (role admin, no password: the customer login can't open it).
  const [existing] = await q<User & { role: string }>(`SELECT ${USER_COLS}, role FROM users WHERE email = $1`, [adminEmail]);
  if (existing && existing.role !== "admin") throw new AppError("ADMIN_EMAIL belongs to a customer account. Use a different email for the admin.", 409);
  if (existing) return existing;
  const [lat, lng] = CITY_CENTRE.Bengaluru;
  const [created] = await q<User>(
    `INSERT INTO users (email, name, city, lat, lng, diet, role) VALUES ($1, 'Admin', 'Bengaluru', $2, $3, 'nonveg', 'admin') RETURNING ${USER_COLS}`,
    [adminEmail, lat, lng],
  );
  return created;
}

// Staff added by the owner: a normal password account that works only at the admin login.
async function staffLogin(email: string, password: string): Promise<User | null> {
  const [row] = await q<{ id: string; password_hash: string }>(
    "SELECT id, password_hash FROM users WHERE email = $1 AND role = 'staff' AND disabled_at IS NULL", [email.trim().toLowerCase()]);
  return row && verifyPassword(password, row.password_hash) ? getUserById(row.id) : null;
}

export type Staff = { id: string; name: string; email: string; role: StaffRole; restaurant_id: string | null; restaurant_name: string | null };

// Every admin route goes through here: a valid admin session AND one of the permissions the route needs. The role is read
// from the database each time, so disabling someone or changing their role takes effect on their next click.
export async function requireStaff(req: Request, ...anyOf: Permission[]): Promise<Staff> {
  const token = tokenFromRequest(req, ADMIN_COOKIE);
  const [staff] = token ? await q<Staff>(
    `SELECT u.id, u.name, u.email, CASE WHEN u.role = 'admin' THEN 'owner' ELSE u.staff_role END AS role,
            u.staff_restaurant_id AS restaurant_id, r.name AS restaurant_name
     FROM tokens t JOIN users u ON u.id = t.user_id LEFT JOIN restaurants r ON r.id = u.staff_restaurant_id
     WHERE t.hash = $1 AND t.kind = 'admin' AND u.role IN ('admin', 'staff') AND u.disabled_at IS NULL AND t.expires_at > now()`,
    [sha256(token)],
  ) : [];
  if (!staff) throw new AppError("Admin login required", 401);
  if (anyOf.length && !anyOf.some((p) => ROLE_PERMISSIONS[staff.role].includes(p))) throw new AppError("Your role doesn't allow this.", 403);
  return staff;
}
