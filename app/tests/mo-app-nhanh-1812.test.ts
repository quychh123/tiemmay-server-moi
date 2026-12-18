// Mở app nhanh (18/12): PIN/login hiện ngay từ dữ liệu local, không chặn
// quay vòng chờ setupStatus/meLocal; cache dataset phiên trước hiện trước
// rồi làm mới nền; timeout chỉ cho request đọc lúc mở app + fallback api cũ
// an toàn (mutation không gửi lại); ping health sớm.
// Đối chứng âm: FAIL trên code 2144 (chưa có các hàm/cache này, gate chặn
// `!ready || status.isLoading`, meLocal lỗi mạng là xóa token).
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: { OS: "android", select: (s: Record<string, unknown>) => s.android ?? s.default },
  ActivityIndicator: () => null,
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  ScrollView: () => null,
  Text: () => null,
  TextInput: () => null,
  View: () => null,
  useWindowDimensions: () => ({ width: 412, height: 880 }),
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("@/components/liquid-glass", () => ({ GlassPressable: () => null }));
vi.mock("@/components/auto-update-banner", () => ({ AutoUpdateBanner: () => null }));
vi.mock("@/lib/store-provider", () => ({
  useStoreData: () => ({ refreshState: async () => {}, clearState: () => {}, showCachedDataset: async () => false }),
}));
vi.mock("@/hooks/use-colors", () => ({ useColors: () => ({ primary: "#38bdf8", error: "#f00" }) }));
vi.mock("expo-linking", () => ({ createURL: (p: string) => `manus://test${p}`, canOpenURL: async () => true, openURL: async () => {} }));
vi.mock("expo-constants", () => ({ default: { expoConfig: undefined } }));
vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => {}),
  deleteItemAsync: vi.fn(async () => {}),
}));
vi.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    default: {
      getItem: async (k: string) => store.get(k) ?? null,
      setItem: async (k: string, v: string) => { store.set(k, v); },
      removeItem: async (k: string) => { store.delete(k); },
      getAllKeys: async () => [...store.keys()],
      multiRemove: async (ks: string[]) => { ks.forEach((k) => store.delete(k)); },
      __store: store,
    },
  };
});

import {
  bootTimeoutForUrl,
  fetchWithApiFallback,
  pingApiHealth,
} from "../lib/server-select";
import {
  isPinNetworkError,
  resolveMeLocalOutcome,
  shouldBlockBoot,
} from "../components/internal-auth-gate";
import {
  datasetCacheKey,
  loadDatasetCache,
  parseDatasetCache,
  purgeDatasetCachesExcept,
  saveDatasetCache,
  serializeDatasetCache,
  type DatasetCacheStorage,
} from "../lib/dataset-cache";

const API2 = "https://tiemmay-api-2.onrender.com";
const API_OLD = "https://tiemmay-api.onrender.com";
const dataset = { products: [{ id: "p1", cost: 100 }], orders: [], tickets: [], cash: [], storeName: "Tiệm Máy" } as never;

function memStorage(): DatasetCacheStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: async (k) => map.get(k) ?? null,
    setItem: async (k, v) => { map.set(k, v); },
    removeItem: async (k) => { map.delete(k); },
    getAllKeys: async () => [...map.keys()],
    multiRemove: async (ks) => { ks.forEach((k) => map.delete(k)); },
  };
}

describe("gate không chặn quay vòng chờ mạng", () => {
  it("đã đọc xong local thì hiện PIN/login ngay, setupStatus còn loading cũng không chặn", () => {
    expect(shouldBlockBoot(true, true)).toBe(false);
    expect(shouldBlockBoot(true, false)).toBe(false);
    expect(shouldBlockBoot(false, false)).toBe(true);
  });
  it("meLocal lỗi mạng/timeout thì giữ phiên local, chỉ null thật mới xóa phiên", () => {
    expect(resolveMeLocalOutcome({ id: 1 }, null)).toBe("valid");
    expect(resolveMeLocalOutcome(null, null)).toBe("invalid");
    expect(resolveMeLocalOutcome(undefined, new Error("Failed to fetch"))).toBe("keep-local");
    expect(resolveMeLocalOutcome(null, new Error("The operation was aborted"))).toBe("keep-local");
  });
  it("PIN sai khác lỗi mạng: lỗi mạng không đếm sai PIN", () => {
    expect(isPinNetworkError(new Error("Failed to fetch"))).toBe(true);
    expect(isPinNetworkError(new Error("Network request failed"))).toBe(true);
    expect(isPinNetworkError(new Error("Tên đăng nhập hoặc PIN không đúng"))).toBe(false);
    expect(isPinNetworkError(new Error("UNAUTHORIZED"))).toBe(false);
  });
});

describe("timeout request mở app + fallback an toàn", () => {
  it("timeout: auth nhỏ 8s, getState 20s, mutation POST không timeout (không gửi lại)", () => {
    expect(bootTimeoutForUrl(`${API2}/api/trpc/auth.setupStatus?batch=1`, "GET")).toBe(8000);
    expect(bootTimeoutForUrl(`${API2}/api/trpc/auth.meLocal?batch=1`, "GET")).toBe(8000);
    expect(bootTimeoutForUrl(`${API2}/api/trpc/tiemmay.getState?batch=1`, "GET")).toBe(20000);
    expect(bootTimeoutForUrl(`${API2}/api/trpc/auth.setupStatus,tiemmay.getState?batch=1`, "GET")).toBe(20000);
    expect(bootTimeoutForUrl(`${API2}/api/trpc/auth.login`, "POST")).toBeUndefined();
    expect(bootTimeoutForUrl(`${API2}/api/trpc/tiemmay.checkout`, "POST")).toBeUndefined();
  });

  it("GET treo quá timeout thì abort + fallback api cũ đúng 1 lần", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn((url: string, init?: RequestInit) => {
      calls.push(url);
      if (calls.length === 1) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        });
      }
      return Promise.resolve(new Response("ok", { status: 200 }));
    });
    const res = await fetchWithApiFallback(
      `${API2}/api/trpc/auth.setupStatus?batch=1`,
      { method: "GET" },
      fetchImpl as typeof fetch,
      { timeoutMs: 20 },
    );
    expect(res.status).toBe(200);
    expect(calls).toEqual([`${API2}/api/trpc/auth.setupStatus?batch=1`, `${API_OLD}/api/trpc/auth.setupStatus?batch=1`]);
  });

  it("POST mutation dù có timeoutMs cũng KHÔNG abort/gửi lại (giữ luật 2144)", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.signal).toBeUndefined();
      return new Response("ok", { status: 200 });
    });
    const init: RequestInit = { method: "POST", body: "{}" };
    const res = await fetchWithApiFallback(`${API2}/api/trpc/tiemmay.checkout`, init, fetchImpl as typeof fetch, { timeoutMs: 1 });
    expect(res.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("caller tự abort thì không fallback", async () => {
    const ctl = new AbortController();
    const fetchImpl = vi.fn((_url: string, init?: RequestInit) =>
      new Promise<Response>((_r, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted-by-caller")));
      }),
    );
    const p = fetchWithApiFallback(`${API2}/api/trpc/auth.meLocal`, { method: "GET", signal: ctl.signal }, fetchImpl as typeof fetch, { timeoutMs: 5000 });
    ctl.abort();
    await expect(p).rejects.toThrow("aborted-by-caller");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("ping health sớm: gọi /api/health của api chính, lỗi thì ping api cũ, không throw", async () => {
    const calls: string[] = [];
    const okFetch = vi.fn(async (url: string) => { calls.push(url); return new Response("{}", { status: 200 }); });
    await pingApiHealth(API2, okFetch as typeof fetch);
    expect(calls).toEqual([`${API2}/api/health`]);

    calls.length = 0;
    const failFetch = vi.fn(async (url: string) => {
      calls.push(url);
      if (calls.length === 1) throw new TypeError("Failed to fetch");
      return new Response("{}", { status: 200 });
    });
    await pingApiHealth(API2, failFetch as typeof fetch);
    expect(calls).toEqual([`${API2}/api/health`, `${API_OLD}/api/health`]);

    const deadFetch = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    await expect(pingApiHealth("https://tiemmay-demo-api.onrender.com", deadFetch as typeof fetch)).resolves.toBeUndefined();
    expect(deadFetch).toHaveBeenCalledTimes(1);
  });
});

describe("cache dataset phiên trước, tách tài khoản", () => {
  it("key tách theo máy chủ + tài khoản (SALES không đọc cache ADMIN)", async () => {
    expect(datasetCacheKey("real", "HQ6393", "ADMIN")).not.toBe(datasetCacheKey("real", "sales1", "SALES"));
    expect(datasetCacheKey("real", "hq6393", "ADMIN")).not.toBe(datasetCacheKey("demo", "hq6393", "ADMIN"));
    const storage = memStorage();
    await saveDatasetCache(storage, "real", "hq6393", "ADMIN", dataset, 1000);
    expect(await loadDatasetCache(storage, "real", "hq6393", "ADMIN", 2000)).toEqual(dataset);
    expect(await loadDatasetCache(storage, "real", "sales1", "SALES", 2000)).toBeNull();
    expect(await loadDatasetCache(storage, "demo", "hq6393", "ADMIN", 2000)).toBeNull();
  });

  it("đổi tài khoản: purge xóa cache tài khoản khác, giữ cache của mình + key lạ", async () => {
    const storage = memStorage();
    await saveDatasetCache(storage, "real", "hq6393", "ADMIN", dataset, 1000);
    await saveDatasetCache(storage, "real", "sales1", "SALES", dataset, 1000);
    await storage.setItem("key-khac", "x");
    await purgeDatasetCachesExcept(storage, datasetCacheKey("real", "sales1", "SALES"));
    expect(await loadDatasetCache(storage, "real", "hq6393", "ADMIN", 2000)).toBeNull();
    expect(await loadDatasetCache(storage, "real", "sales1", "SALES", 2000)).toEqual(dataset);
    expect(storage.map.get("key-khac")).toBe("x");
  });

  it("cache hỏng/quá cũ/sai hình dạng thì bỏ, không hiện số rác", () => {
    expect(parseDatasetCache("khong-phai-json", 2000)).toBeNull();
    expect(parseDatasetCache(serializeDatasetCache(dataset, 1000), 1000 + 8 * 24 * 3600 * 1000)).toBeNull();
    expect(parseDatasetCache(JSON.stringify({ savedAt: 1000, dataset: { products: [] } }), 2000)).toBeNull();
    expect(parseDatasetCache(serializeDatasetCache(dataset, 1000), 2000)).toEqual(dataset);
  });
});
