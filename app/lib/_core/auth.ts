import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { LOCAL_BACKGROUND_AT_KEY, LOCAL_PIN_LOCK_KEY, LOCAL_SAVED_ACCOUNTS_KEY, LOCAL_SAVED_TOKENS_KEY, LOCAL_SESSION_TOKEN_KEY, LOCAL_USER_INFO_KEY, SESSION_TOKEN_KEY, USER_INFO_KEY } from "@/constants/oauth";
import { getSelectedServerId, serverScopedKey } from "@/lib/server-select";
import type { PinFailState, SavedAccount, SavedTokens } from "@/lib/account-switch";

// Key theo máy chủ (11/12, đợt chon-may-chu-demo-1112): máy chủ thật GIỮ
// NGUYÊN key cũ (phiên + tài khoản đã lưu không mất, không migration);
// máy chủ demo dùng đúng key đó + hậu tố ":demo" để token/tài khoản 2 máy
// chủ không trộn vào nhau. Lựa chọn đọc từ bộ nhớ trong server-select
// (đã nạp ở boot gate trước khi cửa hiện ra).
function scoped(baseKey: string): string {
  return serverScopedKey(baseKey, getSelectedServerId());
}

export type InternalUser = { id: number; username: string; displayName: string; role: "ADMIN" | "SALES" };
export type User = { id: number; openId: string; name: string | null; email: string | null; loginMethod: string | null; lastSignedIn: Date; username?: string; displayName?: string; role?: "ADMIN" | "SALES" | "user" | "admin" };

function get(key: string) {
  return Platform.OS === "web"
    ? Promise.resolve(typeof window === "undefined" ? null : window.localStorage.getItem(key))
    : SecureStore.getItemAsync(key);
}
function set(key: string, value: string) {
  if (Platform.OS === "web") { window.localStorage.setItem(key, value); return Promise.resolve(); }
  return SecureStore.setItemAsync(key, value);
}
function remove(key: string) {
  if (Platform.OS === "web") { window.localStorage.removeItem(key); return Promise.resolve(); }
  return SecureStore.deleteItemAsync(key);
}

// Legacy Manus OAuth helpers remain separate for compatibility.
export async function getSessionToken() { try { return await get(scoped(SESSION_TOKEN_KEY)); } catch { return null; } }
export async function setSessionToken(token: string) { await set(scoped(SESSION_TOKEN_KEY), token); }
export async function removeSessionToken() { try { await remove(scoped(SESSION_TOKEN_KEY)); } catch {} }
export async function getUserInfo(): Promise<User | null> { try { const value = await get(scoped(USER_INFO_KEY)); return value ? JSON.parse(value) : null; } catch { return null; } }
export async function setUserInfo(user: User) { await set(scoped(USER_INFO_KEY), JSON.stringify(user)); }
export async function clearUserInfo() { try { await remove(scoped(USER_INFO_KEY)); } catch {} }

export async function getLocalSessionToken() { try { return await get(scoped(LOCAL_SESSION_TOKEN_KEY)); } catch { return null; } }
export async function setLocalSessionToken(token: string) { await set(scoped(LOCAL_SESSION_TOKEN_KEY), token); }
export async function removeLocalSessionToken() { try { await remove(scoped(LOCAL_SESSION_TOKEN_KEY)); } catch {} }
export async function getLocalUserInfo(): Promise<InternalUser | null> { try { const value = await get(scoped(LOCAL_USER_INFO_KEY)); return value ? JSON.parse(value) : null; } catch { return null; } }
export async function setLocalUserInfo(user: InternalUser) { await set(scoped(LOCAL_USER_INFO_KEY), JSON.stringify(user)); }
export async function clearLocalUserInfo() { try { await remove(scoped(LOCAL_USER_INFO_KEY)); } catch {} }

// ---------- Đổi tài khoản 2 chiều bằng PIN (08/12, đợt VC17) ----------
// Danh sách tài khoản đã lưu chỉ giữ username/displayName/role (KHÔNG mật
// khẩu, KHÔNG PIN). Map token giữ riêng theo tài khoản; token trong map
// không bao giờ được kích hoạt trực tiếp — mọi lần đổi đều qua
// auth.switchByPin (PIN kiểm tra qua server) rồi ghi token mới đè lên.
export async function getSavedAccounts(): Promise<SavedAccount[]> {
  try {
    const value = await get(scoped(LOCAL_SAVED_ACCOUNTS_KEY));
    if (!value) return [];
    const parsed = JSON.parse(value) as SavedAccount[];
    return Array.isArray(parsed) ? parsed.filter((a) => a && typeof a.username === "string") : [];
  } catch { return []; }
}
export async function setSavedAccounts(list: SavedAccount[]) { await set(scoped(LOCAL_SAVED_ACCOUNTS_KEY), JSON.stringify(list)); }
export async function getSavedTokens(): Promise<SavedTokens> {
  try {
    const value = await get(scoped(LOCAL_SAVED_TOKENS_KEY));
    if (!value) return {};
    const parsed = JSON.parse(value) as SavedTokens;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch { return {}; }
}
export async function setSavedTokens(tokens: SavedTokens) { await set(scoped(LOCAL_SAVED_TOKENS_KEY), JSON.stringify(tokens)); }

// ---------- Khóa PIN khi mở lại app (08/12) ----------
export async function getPinFailState(): Promise<PinFailState> {
  try {
    const value = await get(scoped(LOCAL_PIN_LOCK_KEY));
    if (!value) return { fails: 0, lockedUntil: 0 };
    const parsed = JSON.parse(value) as PinFailState;
    return { fails: typeof parsed.fails === "number" ? parsed.fails : 0, lockedUntil: typeof parsed.lockedUntil === "number" ? parsed.lockedUntil : 0 };
  } catch { return { fails: 0, lockedUntil: 0 }; }
}
export async function setPinFailState(lock: PinFailState) { await set(scoped(LOCAL_PIN_LOCK_KEY), JSON.stringify(lock)); }
export async function clearPinFailState() { try { await remove(scoped(LOCAL_PIN_LOCK_KEY)); } catch {} }
/** Mốc thời gian app chạy nền (ms); null = không ghi nhận. Chỉ timestamp. */
export async function getBackgroundHiddenAt(): Promise<number | null> {
  try {
    const value = await get(scoped(LOCAL_BACKGROUND_AT_KEY));
    if (!value) return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  } catch { return null; }
}
export async function setBackgroundHiddenAt(ts: number | null) {
  if (ts === null) { try { await remove(scoped(LOCAL_BACKGROUND_AT_KEY)); } catch {} return; }
  await set(scoped(LOCAL_BACKGROUND_AT_KEY), String(ts));
}
