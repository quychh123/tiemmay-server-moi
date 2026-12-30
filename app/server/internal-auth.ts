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
  // Chuẩn hóa mật khẩu/PIN (trim) y như lúc đăng nhập — xem ghi chú ở
  // createInternalUser: gõ lệch khoảng trắng lúc tạo mà không trim thì
  // tài khoản tạo ra không bao giờ đăng nhập được.
  await db.insert(internalUsers).values(input.map((account) => ({
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    passwordHash: hashSecret(account.password.trim()),
    pinHash: hashSecret(account.pin.trim()),
  })));
}

export async function authenticateInternal(username: string, password: string, pin: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not configured");
  // Trim mật khẩu/PIN trước khi xác minh: phải khớp đúng cái đã trim
  // lúc tạo (createInternalUser / createInitialInternalUsers /
  // migrateLegacyAccount). Username cũng trim + lowercase ở đây để
  // hàm đúng ngay cả khi gọi trực tiếp, không qua router.
  const rows = await db.select().from(internalUsers).where(eq(internalUsers.username, username.trim().toLowerCase())).limit(1);
  const account = rows[0];
  if (!account || !account.active || !verifySecret(password.trim(), account.passwordHash) || !verifySecret(pin.trim(), account.pinHash)) return null;
  return account;
}

export async function issueInternalSession(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not configured");
  const token = createSessionToken();
  await db.insert(internalSessions).values({ userId, tokenHash: hashSessionToken(token), expiresAt: new Date(Date.now() + SESSION_TTL_MS) });
  return token;
}

/** DB/máy chủ lỗi lúc kiểm phiên (30/12): KHÔNG phải token hết hạn.
 *  Client phải giữ phiên + báo thử lại, tuyệt đối không xóa token/user
 *  local như ca hết hạn thật (trước đây getInternalPrincipal trả null
 *  khi DB không sẵn sàng nên gate xóa phiên oan đúng lúc server lỗi). */
export const AUTH_UNAVAILABLE_MESSAGE =
  "Máy chủ đang lỗi, chưa kiểm tra được phiên. Phiên đăng nhập vẫn được giữ, thử lại sau.";
export class AuthUnavailableError extends Error {
  constructor() {
    super(AUTH_UNAVAILABLE_MESSAGE);
    this.name = "AuthUnavailableError";
  }
}

export async function getInternalPrincipal(token: string | null | undefined): Promise<InternalPrincipal | null> {
  if (!token) return null;
  const db = await getDb();
  if (!db) throw new AuthUnavailableError();
  let rows;
  try {
    rows = await db.select({
      id: internalUsers.id,
      username: internalUsers.username,
      displayName: internalUsers.displayName,
      role: internalUsers.role,
    }).from(internalSessions).innerJoin(internalUsers, eq(internalSessions.userId, internalUsers.id))
      .where(and(eq(internalSessions.tokenHash, hashSessionToken(token)), gt(internalSessions.expiresAt, new Date()), eq(internalUsers.active, true))).limit(1);
  } catch (error) {
    console.error("[InternalAuth] Session check failed (DB/server error, session kept)", error);
    throw new AuthUnavailableError();
  }
  // Không có hàng = token hết hạn/thu hồi/tài khoản khóa thật -> null.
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
/** Câu chung khi PIN sai/tài khoản không tồn tại/bị khóa. Router dựa
 *  vào đúng câu này để trả UNAUTHORIZED (401); mọi lỗi khác (DB hỏng)
 *  là INTERNAL_SERVER_ERROR — client chỉ đếm fail khi thấy câu này. */
export const WRONG_PIN_MESSAGE = "Tên đăng nhập hoặc PIN không đúng";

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
  // PIN trim cho khớp cái đã trim lúc tạo (y authenticateInternal).
  if (!account || !account.active || !verifySecret(input.pin.trim(), account.pinHash)) {
    throw new Error(WRONG_PIN_MESSAGE);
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
  // Trim mọi đầu vào y như lúc tạo/đăng nhập; mật khẩu/PIN mới chỉ
  // toàn khoảng trắng thì coi như không đổi (không ghi hash rỗng).
  const nextPassword = password?.trim() || undefined;
  const nextPin = pin?.trim() || undefined;
  if (!account || !verifySecret(currentPassword.trim(), account.passwordHash) || !verifySecret(currentPin.trim(), account.pinHash)) return false;
  await db.update(internalUsers).set({
    passwordHash: nextPassword ? hashSecret(nextPassword) : account.passwordHash,
    pinHash: nextPin ? hashSecret(nextPin) : account.pinHash,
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
  // Trim mật khẩu/PIN trước khi xác minh máy chủ cũ VÀ trước khi lưu:
  // mật khẩu/PIN lưu vào máy chủ mới phải là bản đã trim, khớp đúng
  // cái authenticateInternal trim lúc đăng nhập (y createInternalUser).
  const password = input.password.trim();
  const pin = input.pin.trim();
  let ok: boolean;
  try {
    ok = await verifyLegacy(username, password);
  } catch (error) {
    if (error instanceof LegacyServerUnreachableError) throw error;
    throw new LegacyServerUnreachableError();
  }
  if (!ok) throw new Error("Tên đăng nhập hoặc mật khẩu cũ không đúng");
  await insertUser({
    username,
    displayName: "Quản trị viên",
    role: "ADMIN",
    passwordHash: hashSecret(password),
    pinHash: hashSecret(pin),
  });
  return { success: true, username } as const;
}

// =========================================================================
// QUẢN LÝ TÀI KHOẢN TRONG APP (08/12, đợt tạo tài khoản + đổi vai trò) —
// tương đương màn Tài khoản app cũ (AccountPage: GET/POST/DELETE
// /api/users, quyền kho). Khác app cũ: (a) role ĐƠN (ADMIN/SALES) thay
// vì mảng [kho, ban]; (b) CÓ đổi vai trò (app cũ không có endpoint đổi
// quyền); (c) tạo mới bắt thêm PIN 4 số ngay lúc tạo (app cũ tạo chỉ
// username + tên hiển thị + mật khẩu + quyền, PIN/vân tay gắn sau).
// - Chỉ ADMIN gọi được (cổng internalAdminProcedure ở routers.ts); các
//   hàm dưới đây KHÔNG tự kiểm quyền — caller (router) chịu trách nhiệm.
// - Không bao giờ trả mật khẩu/PIN/hash ra ngoài: mọi đường trả về chỉ
//   có { id, username, displayName, role }.
// - Chuẩn hóa username y app cũ (normUser): lowercase, chỉ chữ không
//   dấu/số/. _ - ; app cũ 3–40 ký tự, app mới 3–64 (khớp zod setup).
// - Guard y app cũ: không tự đổi/xóa chính mình; không hạ/xóa ADMIN
//   cuối cùng (app cũ: "Phải còn ít nhất một tài khoản có quyền Kho").
// - Xóa tài khoản thì thu hồi toàn bộ phiên của tài khoản đó (y app cũ
//   thu hồi sessions + vân tay; app mới không có vân tay nên chỉ sessions).
// - Deps chỉ để test (mock DB trong bộ nhớ); đường chạy thật dùng getDb().
// =========================================================================
export type InternalUserRow = {
  id: number;
  username: string;
  displayName: string;
  role: InternalRole;
  active: boolean;
  passwordHash: string;
  pinHash: string;
};

export type InternalUserPublic = { id: number; username: string; displayName: string; role: InternalRole };

export function toPublicInternalUser(row: InternalUserRow): InternalUserPublic {
  return { id: row.id, username: row.username, displayName: row.displayName, role: row.role };
}

export type ManageUsersDeps = {
  findByUsername?: (username: string) => Promise<InternalUserRow | null>;
  findById?: (id: number) => Promise<InternalUserRow | null>;
  listAll?: () => Promise<InternalUserRow[]>;
  countActiveAdmins?: () => Promise<number>;
  insertUser?: (row: { username: string; displayName: string; role: InternalRole; passwordHash: string; pinHash: string }) => Promise<InternalUserRow>;
  updateRole?: (id: number, role: InternalRole) => Promise<void>;
  deleteUserAndSessions?: (id: number) => Promise<void>;
};

function defaultManageUserDeps(): Required<ManageUsersDeps> {
  const findByUsername = async (username: string) => {
    const db = await getDb();
    if (!db) throw new Error("Database is not configured");
    const rows = await db.select().from(internalUsers).where(eq(internalUsers.username, username)).limit(1);
    return (rows[0] as InternalUserRow | undefined) ?? null;
  };
  const findById = async (id: number) => {
    const db = await getDb();
    if (!db) throw new Error("Database is not configured");
    const rows = await db.select().from(internalUsers).where(eq(internalUsers.id, id)).limit(1);
    return (rows[0] as InternalUserRow | undefined) ?? null;
  };
  return {
    findByUsername,
    findById,
    listAll: async () => {
      const db = await getDb();
      if (!db) throw new Error("Database is not configured");
      const rows = await db.select().from(internalUsers);
      return rows as InternalUserRow[];
    },
    countActiveAdmins: async () => {
      const db = await getDb();
      if (!db) throw new Error("Database is not configured");
      const rows = await db.select({ id: internalUsers.id }).from(internalUsers)
        .where(and(eq(internalUsers.role, "ADMIN"), eq(internalUsers.active, true)));
      return rows.length;
    },
    insertUser: async (row: { username: string; displayName: string; role: InternalRole; passwordHash: string; pinHash: string }) => {
      const db = await getDb();
      if (!db) throw new Error("Database is not configured");
      await db.insert(internalUsers).values(row);
      // Không đọc insertId từ kết quả drizzle (shape theo driver, đã
      // trả 0 trên TiDB live 08/12 làm createUser trả id: 0 rồi
      // changeRole/deleteUser rớt zod userId > 0): đọc lại đúng hàng
      // vừa tạo bằng username (unique) — chắc chắn có id thật.
      const rows = await db.select().from(internalUsers).where(eq(internalUsers.username, row.username)).limit(1);
      const created = rows[0] as InternalUserRow | undefined;
      if (!created) throw new Error("Database is not configured");
      return created;
    },
    updateRole: async (id: number, role: InternalRole) => {
      const db = await getDb();
      if (!db) throw new Error("Database is not configured");
      await db.update(internalUsers).set({ role }).where(eq(internalUsers.id, id));
    },
    deleteUserAndSessions: async (id: number) => {
      const db = await getDb();
      if (!db) throw new Error("Database is not configured");
      await db.delete(internalSessions).where(eq(internalSessions.userId, id));
      await db.delete(internalUsers).where(eq(internalUsers.id, id));
    },
  };
}

function resolveManageDeps(deps: ManageUsersDeps): Required<ManageUsersDeps> {
  const d = defaultManageUserDeps();
  return { ...d, ...deps };
}

/** Chuẩn hóa + kiểm tên đăng nhập y app cũ (normUser), chỉ nới 40 -> 64 ký tự. */
export function normalizeInternalUsername(username: string): string {
  const name = username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,64}$/.test(name)) {
    throw new Error("Tên đăng nhập chỉ gồm chữ không dấu, số, . _ - (3–64 ký tự)");
  }
  return name;
}

export async function createInternalUser(
  input: { username: string; displayName: string; password: string; pin: string; role: InternalRole },
  deps: ManageUsersDeps = {},
) {
  const d = resolveManageDeps(deps);
  const username = normalizeInternalUsername(input.username);
  const displayName = input.displayName.trim();
  if (!displayName || displayName.length > 120) throw new Error("Tên hiển thị phải từ 1 đến 120 ký tự");
  // NGUYÊN NHÂN GỐC lỗi "tài khoản mới tạo không đăng nhập được"
  // (hqsale, 08/12): mật khẩu/PIN lúc TẠO được băm đúng như gõ, còn lúc
  // ĐĂNG NHẬP phải gõ lại y hệt mới khớp — gõ lệch 1 ký tự (chữ hoa
  // đầu do bàn phím tự viết hoa, khoảng trắng thừa do trượt tay) là
  // tài khoản tạo ra không bao giờ đăng nhập được, mà lúc tạo không
  // có gì báo hỏng. Sửa: trim mật khẩu/PIN ở CẢ hai đầu (tạo +
  // authenticateInternal) rồi mới kiểm độ dài / băm / xác minh, để
  // tạo và đăng nhập không bao giờ lệch nhau vì khoảng trắng.
  const password = typeof input.password === "string" ? input.password.trim() : "";
  const pin = typeof input.pin === "string" ? input.pin.trim() : "";
  if (password.length < 8) throw new Error("Mật khẩu tối thiểu 8 ký tự");
  if (!/^\d{4}$/.test(pin)) throw new Error("PIN phải đúng 4 chữ số");
  if (input.role !== "ADMIN" && input.role !== "SALES") throw new Error("Vai trò không hợp lệ");
  const existing = await d.findByUsername(username);
  if (existing) throw new Error("Tên đăng nhập đã tồn tại");
  const row = await d.insertUser({
    username,
    displayName,
    role: input.role,
    passwordHash: hashSecret(password),
    pinHash: hashSecret(pin),
  });
  // Tự kiểm sau khi lưu (08/12): xác minh ngay bằng đúng mật khẩu/PIN
  // vừa nhận — nếu hash lưu xuống DB không xác minh được (lưu hỏng,
  // cột active sai) thì XÓA hàng vừa tạo và báo lỗi ngay lúc tạo, chứ
  // không để lọt 1 tài khoản "tạo xong nhưng không đăng nhập được".
  if (!storedLoginVerifies(row, password, pin)) {
    try {
      await d.deleteUserAndSessions(row.id);
    } catch {
      // Đã báo lỗi tạo rồi; hàng lỗi còn sót sẽ thấy ở listUsers.
    }
    throw new Error("Không tạo được tài khoản (xác minh sau khi lưu thất bại), vui lòng thử lại");
  }
  return toPublicInternalUser(row);
}

// Hàng vừa lưu có đăng nhập được bằng đúng mật khẩu/PIN vừa nhận không.
// Mọi lỗi (hash sai định dạng, active false) đều là false, không throw.
function storedLoginVerifies(
  row: { active: boolean; passwordHash: string; pinHash: string },
  password: string,
  pin: string,
) {
  try {
    return row.active !== false && verifySecret(password, row.passwordHash) && verifySecret(pin, row.pinHash);
  } catch {
    return false;
  }
}

export async function listInternalUsers(deps: ManageUsersDeps = {}) {
  const d = resolveManageDeps(deps);
  const rows = await d.listAll();
  return rows
    .slice()
    .sort((a, b) => a.username.localeCompare(b.username))
    .map(toPublicInternalUser);
}

export async function changeInternalUserRole(
  targetId: number,
  role: InternalRole,
  actorId: number,
  deps: ManageUsersDeps = {},
) {
  const d = resolveManageDeps(deps);
  if (role !== "ADMIN" && role !== "SALES") throw new Error("Vai trò không hợp lệ");
  const target = await d.findById(targetId);
  if (!target) throw new Error("Không tìm thấy tài khoản");
  if (target.id === actorId) throw new Error("Không thể đổi vai trò của chính mình");
  if (target.role === "ADMIN" && role === "SALES" && target.active) {
    const admins = await d.countActiveAdmins();
    if (admins <= 1) throw new Error("Phải còn ít nhất một tài khoản ADMIN");
  }
  await d.updateRole(target.id, role);
  return { ...toPublicInternalUser(target), role };
}

export async function deleteInternalUser(targetId: number, actorId: number, deps: ManageUsersDeps = {}) {
  const d = resolveManageDeps(deps);
  const target = await d.findById(targetId);
  if (!target) throw new Error("Không tìm thấy tài khoản");
  if (target.id === actorId) throw new Error("Không thể tự xóa tài khoản đang dùng");
  if (target.role === "ADMIN" && target.active) {
    const admins = await d.countActiveAdmins();
    if (admins <= 1) throw new Error("Phải còn ít nhất một tài khoản ADMIN");
  }
  await d.deleteUserAndSessions(target.id);
  return { success: true } as const;
}
