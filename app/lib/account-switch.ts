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
