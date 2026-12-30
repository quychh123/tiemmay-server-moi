// Logic THUẦN cho đổi tài khoản 2 chiều + khóa PIN khi mở lại app
// (08/12, đợt VC17). Module này không import React Native / SecureStore
// nên test được bằng vitest (node) như lib/pin.ts của app cũ.
//
// - Tài khoản đã lưu trên máy: [{ username, displayName, role }] — KHÔNG
//   mật khẩu, KHÔNG PIN. Token mỗi tài khoản giữ riêng trong map
//   { username: token }; map chỉ là nơi giữ, không phải đường tắt: mọi
//   lần đổi đều phải qua auth.switchByPin (PIN kiểm tra qua server).
// - Khóa nền: app cũ KHÔNG có ngưỡng nền (chỉ khóa khi đóng hẳn vì cờ
//   unlocked trong bộ nhớ mất). Đợt này thêm ngưỡng 5 phút: chạy nền quá
//   5 phút rồi quay lại thì khóa lại.
// - Khóa tạm sai PIN: lấy đúng số app cũ (5 sai -> khóa 30 giây).

export type SavedAccount = { username: string; displayName: string; role: "ADMIN" | "SALES" };
export type SavedTokens = Record<string, string>;

export function upsertSavedAccount(list: SavedAccount[], user: SavedAccount): SavedAccount[] {
  const username = user.username.trim().toLowerCase();
  const next = list.filter((a) => a.username.trim().toLowerCase() !== username);
  next.unshift({ username, displayName: user.displayName, role: user.role });
  return next;
}

export function removeSavedAccount(list: SavedAccount[], username: string): SavedAccount[] {
  const target = username.trim().toLowerCase();
  return list.filter((a) => a.username.trim().toLowerCase() !== target);
}

export function setSavedToken(tokens: SavedTokens, username: string, token: string): SavedTokens {
  return { ...tokens, [username.trim().toLowerCase()]: token };
}

export function removeSavedToken(tokens: SavedTokens, username: string): SavedTokens {
  const next = { ...tokens };
  delete next[username.trim().toLowerCase()];
  return next;
}

/** Chạy nền quá ngưỡng này rồi quay lại thì khóa lại (màn PIN). */
export const BACKGROUND_LOCK_MS = 5 * 60 * 1000;

/** hiddenAt = mốc thời gian app chạy nền (ms); null = không ghi nhận. */
export function shouldLockOnReturn(hiddenAt: number | null | undefined, now: number): boolean {
  if (typeof hiddenAt !== "number" || !Number.isFinite(hiddenAt)) return false;
  return now - hiddenAt > BACKGROUND_LOCK_MS;
}

// ---------- Khóa tạm sau nhiều lần sai PIN (số lấy y app cũ) ----------

export const PIN_MAX_FAILS = 5;
export const PIN_LOCK_MS = 30_000;

export type PinFailState = { fails: number; lockedUntil: number };

export function pinLockRemainingMs(lock: PinFailState, now: number): number {
  return Math.max(0, (lock.lockedUntil || 0) - now);
}

/** Ghi 1 lần fail: fail thứ 5 -> khóa 30s và reset đếm (y app cũ). */
export function pinAfterFail(lock: PinFailState, now: number): PinFailState {
  const fails = (lock.fails || 0) + 1;
  if (fails >= PIN_MAX_FAILS) return { fails: 0, lockedUntil: now + PIN_LOCK_MS };
  return { fails, lockedUntil: 0 };
}

// ---------- Phân loại lỗi khi gửi PIN (fix 18/12, PIN 5xx) ----------
// Chỉ đếm fail khi máy chủ XÁC NHẬN PIN sai. Lỗi mạng/timeout/5xx/429/
// CORS/parse/lỗi lạ không phải sai PIN: không tăng fail, không khóa 30s,
// hiện câu kết nối. Trước đây gate chỉ soi chữ "network" trong message
// nên server trả 500 (DB hỏng — router ném plain Error, tRPC gói thành
// INTERNAL_SERVER_ERROR) hay 429/502/503 đều bị đếm sai PIN + hiện
// "Mã PIN không đúng".
//
// Nhận diện sai PIN bằng CÂU server trả ("Tên đăng nhập hoặc PIN không
// đúng") chứ không chỉ mã HTTP: server mới trả 401 UNAUTHORIZED, server
// cũ + api cũ fallback trả 500 cùng câu đó — cả hai đều phải đếm, không
// thì đường fallback thành lỗ hổng khóa PIN. Ngược lại 403
// origin_not_allowed (CORS) / 429 / 5xx không kèm câu PIN sai thì là
// lỗi máy chủ. 401 "login required" là phiên hết hạn: về đăng nhập,
// không đếm sai PIN.
export const PIN_WRONG_MESSAGE = "PIN không đúng";
export const PIN_SERVER_ERROR_MESSAGE = "Không kết nối được máy chủ, thử lại";

export type PinErrorKind = "wrong-pin" | "session-expired" | "server";

function pinErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && typeof (error as { message?: unknown }).message === "string") {
    return (error as { message: string }).message;
  }
  return "";
}

function pinErrorCode(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  const e = error as { data?: { code?: unknown }; shape?: { data?: { code?: unknown } } };
  const code = e.data?.code ?? e.shape?.data?.code;
  return typeof code === "string" ? code : "";
}

export function classifyPinError(error: unknown): PinErrorKind {
  const message = pinErrorMessage(error);
  if (/PIN không đúng/i.test(message)) return "wrong-pin";
  // DB/máy chủ lỗi lúc kiểm phiên (30/12): câu giữ phiên thắng mọi
  // dấu hiệu khác — không đếm sai PIN, không đá về đăng nhập.
  if (/máy chủ đang lỗi|vẫn được giữ|chưa kiểm tra được phiên/i.test(message)) return "server";
  if (/login required|đăng nhập lại/i.test(message) || pinErrorCode(error) === "UNAUTHORIZED" || /^UNAUTHORIZED$/i.test(message.trim())) {
    return "session-expired";
  }
  return "server";
}
