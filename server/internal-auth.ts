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

// =========================================================================
// ĐỔI TÀI KHOẢN BẰNG PIN (08/12, đợt VC17 — y app cũ "ĐỔI TÀI KHOẢN" 2 chiều
// bằng PIN giữ token, nhưng PIN kiểm tra QUA SERVER, không lưu PIN trên máy)
// - Chỉ 1 endpoint dùng chung cho: đổi tài khoản, mở khóa PIN sau khi mở
//   lại app (username = tài khoản hiện tại), vào lại tài khoản đã lưu sau
//   khi đăng xuất 1 tài khoản.
// - Đúng PIN -> cấp token MỚI cho tài khoản đích (dùng lại
//   issueInternalSession); token cũ bị client ghi đè, không khôi phục được
//   từ máy. Không revoke phiên cũ (khớp ngữ nghĩa auth.login: nhiều phiên
//   cùng tồn tại, TTL 30 ngày).
// - Sai PIN / không tồn tại -> 1 câu chung, không lộ tài khoản có tồn tại
//   hay không. Không có endpoint liệt kê tài khoản (SALES không được thấy
//   danh sách tài khoản trên server); danh sách "đã đăng nhập trên máy"
//   chỉ lưu ở client.
// =========================================================================
export type SwitchAccountByPinDeps = {
  findUser?: (username: string) => Promise<{
    id: number;
    username: string;
    displayName: string;
    role: InternalRole;
    active: boolean;
    pinHash: string;
  } | null>;
  issueSession?: (userId: number) => Promise<string>;
};

export async function switchAccountByPin(
  input: { username: string; pin: string },
  deps: SwitchAccountByPinDeps = {},
) {
  const username = input.username.trim().toLowerCase();
  const findUser =
    deps.findUser ??
    (async (u: string) => {
      const db = await getDb();
      if (!db) throw new Error("Database is not configured");
      const rows = await db.select().from(internalUsers).where(eq(internalUsers.username, u)).limit(1);
      return rows[0] ?? null;
    });
  const issueSession = deps.issueSession ?? issueInternalSession;
  const account = await findUser(username);
  if (!account || !account.active || !verifySecret(input.pin, account.pinHash)) {
    throw new Error("Tên đăng nhập hoặc PIN không đúng");
  }
  const token = await issueSession(account.id);
  return {
    token,
    user: { id: account.id, username: account.username, displayName: account.displayName, role: account.role },
  } as const;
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

// =========================================================================
// CHUYỂN TÀI KHOẢN CŨ (máy chủ cũ hq-apple-server) QUA MÁY CHỦ MỚI (08/12)
// Chỉ dùng để xác minh mật khẩu cũ: gọi server-to-server POST /api/login
// của máy chủ cũ, KHÔNG ghi/sửa/xóa gì bên đó. Mật khẩu cũ được hash lại
// bằng đúng hashSecret chuẩn mới (PBKDF2-SHA256 120k vòng) rồi mới INSERT;
// PIN mới do chủ tự đặt lúc chuyển, không lấy từ máy chủ cũ (bên đó không
// có PIN). Sai mật khẩu cũ -> 1 câu chung, không lộ tài khoản có tồn tại
// hay không trên máy chủ cũ.
// =========================================================================
export const LEGACY_LOGIN_URL = "https://hq-apple-server.onrender.com/api/login";
export const LEGACY_LOGIN_APP = "tiemmay";

export class LegacyServerUnreachableError extends Error {
  constructor() {
    super("Không kết nối được máy chủ cũ, thử lại sau");
    this.name = "LegacyServerUnreachableError";
  }
}

/** Chỉ trả true khi máy chủ cũ xác nhận đúng tài khoản + mật khẩu (HTTP 2xx).
 *  Mọi non-2xx (401 sai mật khẩu, 429 rate-limit, ...) đều là false.
 *  Lỗi mạng/timeout -> ném LegacyServerUnreachableError (để phân biệt với
 *  "sai mật khẩu" và không cộng dồn lần sai bên máy chủ cũ một cách vô ích). */
export async function verifyLegacyCredentials(
  username: string,
  password: string,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  let res: Response;
  try {
    res = await fetchFn(LEGACY_LOGIN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, app: LEGACY_LOGIN_APP, password }),
      signal: AbortSignal.timeout(100_000),
    });
  } catch {
    throw new LegacyServerUnreachableError();
  }
  return res.ok;
}

export type MigrateLegacyDeps = {
  verifyLegacy?: (username: string, password: string) => Promise<boolean>;
  findUser?: (username: string) => Promise<{ username: string } | null>;
  insertUser?: (row: { username: string; displayName: string; role: InternalRole; passwordHash: string; pinHash: string }) => Promise<void>;
};

/** Chuyển 1 tài khoản cũ qua máy chủ mới, role ADMIN. Thứ tự bắt buộc:
 *  (1) username chưa tồn tại trên máy chủ mới -> (2) verify máy chủ cũ ->
 *  (3) INSERT bằng hash chuẩn mới. deps chỉ để test (mock DB/fetch);
 *  đường chạy thật luôn dùng getDb() + verifyLegacyCredentials(). */
export async function migrateLegacyAccount(
  input: { username: string; password: string; pin: string },
  deps: MigrateLegacyDeps = {},
) {
  const username = input.username.trim().toLowerCase();
  const verifyLegacy = deps.verifyLegacy ?? verifyLegacyCredentials;
  const findUser =
    deps.findUser ??
    (async (u: string) => {
      const db = await getDb();
      if (!db) throw new Error("Database is not configured");
      const rows = await db.select().from(internalUsers).where(eq(internalUsers.username, u)).limit(1);
      return rows[0] ?? null;
    });
  const insertUser =
    deps.insertUser ??
    (async (row: { username: string; displayName: string; role: InternalRole; passwordHash: string; pinHash: string }) => {
      const db = await getDb();
      if (!db) throw new Error("Database is not configured");
      await db.insert(internalUsers).values(row);
    });
  const existing = await findUser(username);
  if (existing) throw new Error("Tài khoản đã tồn tại trên máy chủ mới");
  let ok: boolean;
  try {
    ok = await verifyLegacy(username, input.password);
  } catch (error) {
    if (error instanceof LegacyServerUnreachableError) throw error;
    throw new LegacyServerUnreachableError();
  }
  if (!ok) throw new Error("Tên đăng nhập hoặc mật khẩu cũ không đúng");
  await insertUser({
    username,
    displayName: "Quản trị viên",
    role: "ADMIN",
    passwordHash: hashSecret(input.password),
    pinHash: hashSecret(input.pin),
  });
  return { success: true, username } as const;
}
