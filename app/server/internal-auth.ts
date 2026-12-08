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

// Đăng nhập đã thiết lập khi có ĐỦ 2 tài khoản nội bộ (ADMIN + SALES).
// PHẢI là >= 2, không phải === 2: tài khoản thứ 3 (vd tài khoản riêng của
// anh chủ chuyển qua máy chủ mới) không được lật app về màn khởi tạo —
// 08/12 setupStatus trả configured:false vì đếm được 3 tài khoản, cổng
// đăng nhập hiện "Khởi tạo đúng 2 tài khoản nội bộ" và không còn nút
// Đăng nhập dù đăng nhập API vẫn chạy.
export function isAuthConfigured(userCount: number) {
  return userCount >= 2;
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
