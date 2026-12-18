// Cache dataset phiên trước (mở app nhanh 18/12): sau khi mở khóa PIN /
// đăng nhập, hiện ngay dataset của lần trước (AsyncStorage — đã có sẵn
// trong APK VC19, không native module mới) rồi refreshState làm mới nền,
// thay vì màn chính quay chờ getState (Render free ngủ thì rất lâu).
//
// An toàn tài khoản: key tách theo máy chủ + username + ROLE; SALES chỉ
// đọc được cache của chính SALES (dataset SALES do server đã lược vốn/lời
// qua filterStateForRole), không bao giờ đọc cache ADMIN — kể cả khi cùng
// username bị hạ ADMIN->SALES (rà độc lập 19/12: key cũ chỉ theo username
// nên SALES đọc cache ADMIN chứa vốn/lời tới khi refresh nền xong).
// Đổi/đăng nhập tài khoản khác thì purgeDatasetCachesExcept xóa cache mọi
// tài khoản/role khác trên máy (gồm key cũ không role); đăng xuất xóa
// cache mọi role của tài khoản đó.
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { StoreDataset } from "@/shared/money-engine";
import type { ServerId } from "@/lib/server-select";

export type DatasetCacheStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
  getAllKeys: () => Promise<readonly string[]>;
  multiRemove: (keys: string[]) => Promise<void>;
};

const CACHE_PREFIX = "tiemmay.dataset-cache.v1:";
/** Cache quá 7 ngày thì bỏ (số quá cũ, thà chờ nạp mới). */
export const DATASET_CACHE_MAX_AGE_MS = 7 * 24 * 3600 * 1000;

export type DatasetCacheRole = "ADMIN" | "SALES";

/** Role lạ/thiếu -> SALES (quyền thấp nhất, không bao giờ đọc cache ADMIN). */
export function normalizeDatasetCacheRole(role: unknown): DatasetCacheRole {
  return typeof role === "string" && role.trim().toUpperCase() === "ADMIN" ? "ADMIN" : "SALES";
}

export function datasetCacheKey(serverId: ServerId, username: string, role: unknown): string {
  return `${CACHE_PREFIX}${serverId}:${username.trim().toLowerCase()}:${normalizeDatasetCacheRole(role)}`;
}

export function serializeDatasetCache(dataset: StoreDataset, savedAt: number): string {
  return JSON.stringify({ savedAt, dataset });
}

/** Parse + kiểm hình dạng tối thiểu; hỏng/quá cũ/sai dạng -> null. */
export function parseDatasetCache(
  raw: string | null,
  now: number,
  maxAgeMs: number = DATASET_CACHE_MAX_AGE_MS,
): StoreDataset | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { savedAt?: unknown; dataset?: unknown };
    if (typeof parsed.savedAt !== "number" || now - parsed.savedAt > maxAgeMs) return null;
    const d = parsed.dataset as Partial<StoreDataset> | null;
    if (
      !d ||
      !Array.isArray(d.products) ||
      !Array.isArray(d.orders) ||
      !Array.isArray(d.tickets) ||
      !Array.isArray(d.cash)
    ) {
      return null;
    }
    return d as StoreDataset;
  } catch {
    return null;
  }
}

export async function loadDatasetCache(
  storage: DatasetCacheStorage,
  serverId: ServerId,
  username: string,
  role: unknown,
  now: number = Date.now(),
): Promise<StoreDataset | null> {
  try {
    return parseDatasetCache(await storage.getItem(datasetCacheKey(serverId, username, role)), now);
  } catch {
    return null;
  }
}

export async function saveDatasetCache(
  storage: DatasetCacheStorage,
  serverId: ServerId,
  username: string,
  role: unknown,
  dataset: StoreDataset,
  now: number = Date.now(),
): Promise<void> {
  try {
    await storage.setItem(datasetCacheKey(serverId, username, role), serializeDatasetCache(dataset, now));
  } catch {
    // Cache chỉ để mở nhanh; lưu lỗi thì lần sau nạp mạng như cũ.
  }
}

/** Xóa cache dataset của MỌI tài khoản/máy chủ/role khác, giữ đúng keepKey. */
export async function purgeDatasetCachesExcept(
  storage: DatasetCacheStorage,
  keepKey: string,
): Promise<void> {
  try {
    const keys = await storage.getAllKeys();
    const stale = keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== keepKey);
    if (stale.length > 0) await storage.multiRemove(stale);
  } catch {
    // Purge lỗi không chặn đăng nhập; key tách tài khoản vẫn bảo vệ SALES.
  }
}

/** Đăng xuất: xóa cache MỌI role (+ key cũ không role) của tài khoản. */
export async function clearDatasetCache(
  storage: DatasetCacheStorage,
  serverId: ServerId,
  username: string,
): Promise<void> {
  try {
    await storage.multiRemove([
      datasetCacheKey(serverId, username, "ADMIN"),
      datasetCacheKey(serverId, username, "SALES"),
      `${CACHE_PREFIX}${serverId}:${username.trim().toLowerCase()}`,
    ]);
  } catch {}
}

/** Storage thật của app (AsyncStorage có sẵn trong APK VC19). */
export const datasetCacheStorage: DatasetCacheStorage = AsyncStorage;
