// Chọn máy chủ — nền tảng (ticket 02, đợt chon-may-chu-demo-1112).
//
// Đúng 2 máy chủ cố định, KHÔNG ô nhập URL, KHÔNG máy chủ thứ 3:
// - real: máy chủ thật (mặc định)
// - demo: máy chủ demo (bản kép chọn máy chủ này để tự tạo tài khoản demo)
//
// Lựa chọn lưu theo từng bản app (bản kép có bộ nhớ riêng nên chọn độc lập
// với app thật), bằng đúng cơ chế lưu trữ của app/lib/_core/auth.ts:
// SecureStore trên native, localStorage trên web.
//
// Module này KHÔNG import tĩnh expo-secure-store / react-native: import
// tĩnh đó làm vỡ vitest node (expo kéo theo `__DEV__` chưa định nghĩa) và
// mọi test import transitively qua app/constants/oauth.ts. SecureStore chỉ
// được dynamic import bên trong hàm lưu trữ (đã mock trong test); phân
// biệt web/native bằng window.localStorage thay vì Platform.OS — 2 cách
// cho cùng kết quả trong môi trường thật (web: localStorage, native:
// SecureStore). Import duy nhất từ oauth.ts là hằng key lựa chọn —
// oauth.ts cũng import lại module này (getSelectedServerId /
// getServerBaseUrl), tạo chu trình nhưng CHỈ dùng trong thân hàm (không
// dùng lúc nạp module) nên an toàn với ESM/Metro/Vite.
import { createContext, useContext } from "react";
import { SELECTED_SERVER_KEY } from "@/constants/oauth";

export type ServerId = "real" | "demo";

export const REAL_SERVER_ID: ServerId = "real";
export const DEMO_SERVER_ID: ServerId = "demo";

/** URL live của 2 máy chủ cố định. */
export const REAL_SERVER_URL = "https://tiemmay-api.onrender.com";
export const DEMO_SERVER_URL = "https://tiemmay-demo-api.onrender.com";

export type ServerEntry = { id: ServerId; label: string; url: string };

/**
 * Build-time override chỉ để probe (mặc định = URL live trên):
 * EXPO_PUBLIC_DEMO_API_BASE_URL ghi đè entry demo. Entry thật giữ
 * EXPO_PUBLIC_API_BASE_URL như cũ (oauth.ts vẫn là nơi quyết URL thật
 * lúc chạy, kể cả suy từ hostname web khi dev — xem getApiBaseUrl()).
 */
function demoEntryUrl(): string {
  const override = (process.env.EXPO_PUBLIC_DEMO_API_BASE_URL ?? "").trim();
  return (override || DEMO_SERVER_URL).replace(/\/$/, "");
}

function realEntryUrl(): string {
  const override = (process.env.EXPO_PUBLIC_API_BASE_URL ?? "").trim();
  return (override || REAL_SERVER_URL).replace(/\/$/, "");
}

export function getServerEntries(): ServerEntry[] {
  return [
    { id: "real", label: "Máy chủ thật", url: realEntryUrl() },
    { id: "demo", label: "Máy chủ demo", url: demoEntryUrl() },
  ];
}

/** URL của 1 entry (đã qua build-time override nếu có). */
export function getServerBaseUrl(serverId: ServerId): string {
  return serverId === "demo" ? demoEntryUrl() : realEntryUrl();
}

/** Giá trị lạ / thiếu -> "real" (mặc định máy chủ thật). */
export function normalizeSelectedServer(value: unknown): ServerId {
  return value === "demo" ? "demo" : "real";
}

// ---------- Lựa chọn trong bộ nhớ (đồng bộ, để auth/oauth đọc được) ----------
// Nạp từ storage ở boot gate (_layout) trước khi tạo client; mọi lần đọc
// key phiên / URL sau đó đều bám giá trị này, không đọc storage lại.
let currentServerId: ServerId = "real";

export function getSelectedServerId(): ServerId {
  return currentServerId;
}

// ---------- Lưu trữ (cùng cơ chế với app/lib/_core/auth.ts) ----------
function isWebStorage(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.localStorage !== "undefined" &&
    window.localStorage !== null
  );
}

async function storageGet(key: string): Promise<string | null> {
  if (isWebStorage()) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  try {
    const SecureStore = await import("expo-secure-store");
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function storageSet(key: string, value: string): Promise<void> {
  if (isWebStorage()) {
    window.localStorage.setItem(key, value);
    return;
  }
  const SecureStore = await import("expo-secure-store");
  await SecureStore.setItemAsync(key, value);
}

/** Nạp lựa chọn đã lưu; chưa có / giá trị lạ -> "real". Luôn cập nhật bộ nhớ. */
export async function loadSelectedServer(): Promise<ServerId> {
  const stored = await storageGet(SELECTED_SERVER_KEY);
  currentServerId = normalizeSelectedServer(stored);
  return currentServerId;
}

/** Lưu lựa chọn (giá trị lạ được chuẩn hoá về "real") + cập nhật bộ nhớ. */
export async function saveSelectedServer(serverId: ServerId): Promise<ServerId> {
  const next = normalizeSelectedServer(serverId);
  await storageSet(SELECTED_SERVER_KEY, next);
  currentServerId = next;
  return next;
}

// ---------- Key phiên/tài khoản theo máy chủ ----------
// Máy chủ thật GIỮ NGUYÊN key cũ (phiên + tài khoản đã lưu không mất,
// không migration). Máy chủ demo dùng đúng key đó + hậu tố ":demo".
export function serverScopedKey(baseKey: string, serverId: ServerId = getSelectedServerId()): string {
  return serverId === "demo" ? `${baseKey}:demo` : baseKey;
}

// ---------- Context cho cửa (ticket 03 sẽ dùng; ticket này chỉ cung cấp) ----------
export type ServerSelectContextValue = {
  selectedServer: ServerId;
  serverReady: boolean;
  setSelectedServer: (serverId: ServerId) => Promise<ServerId>;
};

export const ServerSelectContext = createContext<ServerSelectContextValue>({
  selectedServer: "real",
  serverReady: false,
  setSelectedServer: async () => "real",
});

export function useServerSelect(): ServerSelectContextValue {
  return useContext(ServerSelectContext);
}
