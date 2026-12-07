import { createHash, pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { internalSessions, internalUsers } from "../drizzle/schema";
import { getDb } from "./db";

const PASSWORD_ITERATIONS = 120_000;
const KEY_LENGTH = 32;
const DIGEST = "sha256";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30;

export type InternalRole = "ADMIN" | "SALES";
export type InternalPrincipal = { id: number; username: string; displayName: string; role: InternalRole };

function normalizeLegacyUrl(value: string) {
  const url = String(value || "").trim().replace(/\/+$/, "");
  if (!url) throw new Error("Vui lòng nhập địa chỉ máy chủ cũ.");
  if (/^https?:\/\/dashboard\.render\.com/i.test(url) || /dashboard\.render\.com/i.test(url)) {
    throw new Error("Hãy dùng URL công khai dạng https://ten-server.onrender.com, không dùng link Render Dashboard.");
  }
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

export async function authenticateLegacyRest(baseUrl: string, username: string, password: string) {
  const root = normalizeLegacyUrl(baseUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  try {
    const response = await fetch(`${root}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ username: username.trim(), password, app: "tiemmay" }),
      signal: controller.signal,
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) throw new Error(String(data.error || data.message || `Đăng nhập máy chủ cũ thất bại (HTTP ${response.status}).`));
    const rawUser = (data.user as Record<string, unknown>) || data;
    const roles = Array.isArray(rawUser.roles) ? rawUser.roles.map(String) : [];
    const token = String(data.token || "");
    if (!token) throw new Error("Máy chủ cũ không trả về token.");
    return {
      token,
      username: String(rawUser.username || username).trim().toLowerCase(),
      displayName: String(rawUser.name || rawUser.displayName || rawUser.username || username),
      role: roles.includes("kho") ? ("ADMIN" as const) : ("SALES" as const),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function ensureLegacyInternalUser(input: { username: string; displayName: string; role: InternalRole; pin: string }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not configured");
  const existing = await db.select().from(internalUsers).where(eq(internalUsers.username, input.username)).limit(1);
  if (existing[0]) {
    if (existing[0].role !== input.role || existing[0].displayName !== input.displayName) {
      await db.update(internalUsers).set({ role: input.role, displayName: input.displayName, active: true }).where(eq(internalUsers.id, existing[0].id));
    }
    return existing[0].id;
  }
  const inserted = await db.insert(internalUsers).values({
    username: input.username,
    displayName: input.displayName,
    role: input.role,
    passwordHash: hashSecret(randomBytes(32).toString("hex")),
    pinHash: hashSecret(input.pin),
  });
  return Number(inserted[0].insertId);
}

function encode(value: Buffer) { return value.toString("base64url"); }
function decode(value: string) { return Buffer.from(value, "base64url"); }

export function hashSecret(secret: string, salt = randomBytes(16)) {
  const derived = pbkdf2Sync(secret, salt, PASSWORD_ITERATIONS, KEY_LENGTH, DIGEST);
  return `${PASSWORD_ITERATIONS}.${encode(salt)}.${encode(derived)}`;
}

export function verifySecret(secret: string, encoded: string) {
  const [iterations, salt, digest] = encoded.split(".");
  if (!iterations || !salt || !digest) return false;
  const expected = pbkdf2Sync(secret, decode(salt), Number(iterations), KEY_LENGTH, DIGEST);
  const actual = decode(digest);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createSessionToken() {
  return randomBytes(32).toString("base64url");
}

export async function getInternalUserCount() {
  const db = await getDb();
  if (!db) throw new Error("Database is not configured");
  const rows = await db.select({ id: internalUsers.id }).from(internalUsers);
  return rows.length;
}

export async function createInitialInternalUsers(input: Array<{ username: string; displayName: string; role: InternalRole; password: string; pin: string }>) {
  const db = await getDb();
  if (!db) throw new Error("Database is not configured");
  const existing = await getInternalUserCount();
  if (existing !== 0) throw new Error("Internal authentication is already configured");
  await db.insert(internalUsers).values(input.map((account) => ({
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    passwordHash: hashSecret(account.password),
    pinHash: hashSecret(account.pin),
  })));
}

export async function authenticateInternal(username: string, password: string, pin: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not configured");
  const rows = await db.select().from(internalUsers).where(eq(internalUsers.username, username)).limit(1);
  const account = rows[0];
  if (!account || !account.active || !verifySecret(password, account.passwordHash) || !verifySecret(pin, account.pinHash)) return null;
  return account;
}

export async function issueInternalSession(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not configured");
  const token = createSessionToken();
  await db.insert(internalSessions).values({ userId, tokenHash: hashSessionToken(token), expiresAt: new Date(Date.now() + SESSION_TTL_MS) });
  return token;
}

export async function getInternalPrincipal(token: string | null | undefined): Promise<InternalPrincipal | null> {
  if (!token) return null;
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select({
    id: internalUsers.id,
    username: internalUsers.username,
    displayName: internalUsers.displayName,
    role: internalUsers.role,
  }).from(internalSessions).innerJoin(internalUsers, eq(internalSessions.userId, internalUsers.id))
    .where(and(eq(internalSessions.tokenHash, hashSessionToken(token)), gt(internalSessions.expiresAt, new Date()), eq(internalUsers.active, true))).limit(1);
  return rows[0] ?? null;
}

export async function revokeInternalSession(token: string | null | undefined) {
  if (!token) return;
  const db = await getDb();
  if (!db) return;
  await db.delete(internalSessions).where(eq(internalSessions.tokenHash, hashSessionToken(token)));
}

export async function changeInternalCredentials(userId: number, currentPassword: string, currentPin: string, password?: string, pin?: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not configured");
  const rows = await db.select().from(internalUsers).where(eq(internalUsers.id, userId)).limit(1);
  const account = rows[0];
  if (!account || !verifySecret(currentPassword, account.passwordHash) || !verifySecret(currentPin, account.pinHash)) return false;
  await db.update(internalUsers).set({
    passwordHash: password ? hashSecret(password) : account.passwordHash,
    pinHash: pin ? hashSecret(pin) : account.pinHash,
  }).where(eq(internalUsers.id, userId));
  return true;
}
