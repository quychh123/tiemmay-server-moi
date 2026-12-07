import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { LOCAL_SESSION_TOKEN_KEY, LOCAL_USER_INFO_KEY, SESSION_TOKEN_KEY, USER_INFO_KEY } from "@/constants/oauth";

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
export async function getSessionToken() { try { return await get(SESSION_TOKEN_KEY); } catch { return null; } }
export async function setSessionToken(token: string) { await set(SESSION_TOKEN_KEY, token); }
export async function removeSessionToken() { try { await remove(SESSION_TOKEN_KEY); } catch {} }
export async function getUserInfo(): Promise<User | null> { try { const value = await get(USER_INFO_KEY); return value ? JSON.parse(value) : null; } catch { return null; } }
export async function setUserInfo(user: User) { await set(USER_INFO_KEY, JSON.stringify(user)); }
export async function clearUserInfo() { try { await remove(USER_INFO_KEY); } catch {} }

export async function getLocalSessionToken() { try { return await get(LOCAL_SESSION_TOKEN_KEY); } catch { return null; } }
export async function setLocalSessionToken(token: string) { await set(LOCAL_SESSION_TOKEN_KEY, token); }
export async function removeLocalSessionToken() { try { await remove(LOCAL_SESSION_TOKEN_KEY); } catch {} }
export async function getLocalUserInfo(): Promise<InternalUser | null> { try { const value = await get(LOCAL_USER_INFO_KEY); return value ? JSON.parse(value) : null; } catch { return null; } }
export async function setLocalUserInfo(user: InternalUser) { await set(LOCAL_USER_INFO_KEY, JSON.stringify(user)); }
export async function clearLocalUserInfo() { try { await remove(LOCAL_USER_INFO_KEY); } catch {} }
