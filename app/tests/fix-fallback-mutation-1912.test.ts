// Rà độc lập 19/12: POST mutation lỗi mạng KHÔNG được gửi lại sang api cũ
// nếu không an toàn lặp — api-2 có thể đã xử lý xong nhưng response mất
// giữa đường, gửi lại cùng body trên cùng DB sẽ nhân đôi tiền/kho/phiếu.
// Chỉ fallback khi: GET/HEAD, POST an toàn lặp (đăng nhập/session/
// setupStatus/meLocal/unlock PIN), hoặc mutation có idempotencyKey mà
// server dedup (checkout/thu nợ/trả máy...). Kèm: cache dataset gắn role
// vào key — hạ ADMIN->SALES cùng username không đọc cache ADMIN cũ.
// Đối chứng âm: FAIL trên code 2252, PASS sau sửa.
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: { OS: "android", select: (s: Record<string, unknown>) => s.android ?? s.default },
}));
vi.mock("expo-linking", () => ({ createURL: (p: string) => `manus://test${p}`, canOpenURL: async () => true, openURL: async () => {} }));
vi.mock("expo-constants", () => ({ default: { expoConfig: undefined } }));
vi.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    default: {
      getItem: async (k: string) => store.get(k) ?? null,
      setItem: async (k: string, v: string) => { store.set(k, v); },
      removeItem: async (k: string) => { store.delete(k); },
      getAllKeys: async () => [...store.keys()],
      multiRemove: async (ks: string[]) => { ks.forEach((k) => store.delete(k)); },
    },
  };
});

import { fetchWithApiFallback } from "../lib/server-select";
import {
  clearDatasetCache,
  datasetCacheKey,
  loadDatasetCache,
  purgeDatasetCachesExcept,
  saveDatasetCache,
  type DatasetCacheStorage,
} from "../lib/dataset-cache";
import { toVietnameseErrorMessage } from "../lib/error-message";

const API2 = "https://tiemmay-api-2.onrender.com";
const API_OLD = "https://tiemmay-api.onrender.com";
const DEMO = "https://tiemmay-demo-api.onrender.com";

// fetch giả: lần 1 lỗi mạng (response mất), lần 2 (nếu có) thành công.
function networkFailThenOk() {
  const calls: Array<[string, RequestInit | undefined]> = [];
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push([url, init]);
    if (calls.length === 1) throw new TypeError("Failed to fetch");
    return new Response("ok", { status: 200 });
  });
  return { calls, fetchImpl: fetchImpl as unknown as typeof fetch };
}

const trpcBody = (input: unknown) => JSON.stringify({ "0": { json: input } });

describe("fallback api cũ: mutation không an toàn lặp thì KHÔNG gửi lại", () => {
  it("POST tạo phiếu (không idempotencyKey) lỗi mạng: ném lỗi gốc, gọi đúng 1 lần", async () => {
    const { calls, fetchImpl } = networkFailThenOk();
    await expect(
      fetchWithApiFallback(
        `${API2}/api/trpc/tiemmay.createTicket?batch=1`,
        { method: "POST", body: trpcBody({ customerName: "Khách mẫu", device: "iPhone 12" }) },
        fetchImpl,
      ),
    ).rejects.toThrow("Failed to fetch");
    expect(calls.map((c) => c[0])).toEqual([`${API2}/api/trpc/tiemmay.createTicket?batch=1`]);
  });

  it("POST thu/chi tay + nhập kho (không key) lỗi mạng: không gửi lại", async () => {
    for (const proc of ["tiemmay.addManualCash", "tiemmay.upsertProduct", "tiemmay.cancelOrder", "tiemmay.deleteTicket"]) {
      const { calls, fetchImpl } = networkFailThenOk();
      await expect(
        fetchWithApiFallback(`${API2}/api/trpc/${proc}?batch=1`, { method: "POST", body: trpcBody({ amount: 100000 }) }, fetchImpl),
      ).rejects.toThrow("Failed to fetch");
      expect(calls).toHaveLength(1);
    }
  });

  it("chữ idempotencyKey nằm trong ghi chú KHÔNG tính là key (parse JSON thật)", async () => {
    const { calls, fetchImpl } = networkFailThenOk();
    await expect(
      fetchWithApiFallback(
        `${API2}/api/trpc/tiemmay.createTicket?batch=1`,
        { method: "POST", body: trpcBody({ note: "idempotencyKey: abc", idempotencyKey: "   " }) },
        fetchImpl,
      ),
    ).rejects.toThrow("Failed to fetch");
    expect(calls).toHaveLength(1);
  });

  it("procedure không dedup dù body có idempotencyKey cũng không gửi lại (server bỏ qua key lạ)", async () => {
    const { calls, fetchImpl } = networkFailThenOk();
    await expect(
      fetchWithApiFallback(
        `${API2}/api/trpc/tiemmay.createTicket?batch=1`,
        { method: "POST", body: trpcBody({ customerName: "Khách mẫu", idempotencyKey: "key-1" }) },
        fetchImpl,
      ),
    ).rejects.toThrow("Failed to fetch");
    expect(calls).toHaveLength(1);
  });

  it("batch lẫn mutation không key: cả batch không gửi lại", async () => {
    const { calls, fetchImpl } = networkFailThenOk();
    const body = JSON.stringify({
      "0": { json: { items: [], idempotencyKey: "key-1" } },
      "1": { json: { customerName: "Khách mẫu" } },
    });
    await expect(
      fetchWithApiFallback(
        `${API2}/api/trpc/tiemmay.checkout,tiemmay.createTicket?batch=1`,
        { method: "POST", body },
        fetchImpl,
      ),
    ).rejects.toThrow("Failed to fetch");
    expect(calls).toHaveLength(1);
  });

  it("lỗi ném ra hiện câu tiếng Việt qua đường lỗi sẵn có, không mã thô", async () => {
    const { fetchImpl } = networkFailThenOk();
    const err = await fetchWithApiFallback(
      `${API2}/api/trpc/tiemmay.addManualCash?batch=1`,
      { method: "POST", body: trpcBody({ amount: 50000 }) },
      fetchImpl,
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(toVietnameseErrorMessage(err, "Thao tác thất bại.")).toBe("Thao tác thất bại.");
  });
});

describe("fallback api cũ: request an toàn lặp vẫn gửi lại đúng 1 lần", () => {
  it("POST checkout có idempotencyKey: fallback 1 lần, cùng body", async () => {
    const { calls, fetchImpl } = networkFailThenOk();
    const init: RequestInit = { method: "POST", body: trpcBody({ items: [], idempotencyKey: "key-checkout-1" }) };
    const res = await fetchWithApiFallback(`${API2}/api/trpc/tiemmay.checkout?batch=1`, init, fetchImpl);
    expect(res.status).toBe(200);
    expect(calls.map((c) => c[0])).toEqual([
      `${API2}/api/trpc/tiemmay.checkout?batch=1`,
      `${API_OLD}/api/trpc/tiemmay.checkout?batch=1`,
    ]);
    expect(calls[1][1]).toBe(init);
  });

  it("POST thu nợ / trả máy / hoàn tiền có key: fallback 1 lần", async () => {
    for (const proc of ["tiemmay.addOrderPayment", "tiemmay.addTicketPayment", "tiemmay.updateTicketStatus", "tiemmay.refundOrder", "tiemmay.returnOrderItems"]) {
      const { calls, fetchImpl } = networkFailThenOk();
      const res = await fetchWithApiFallback(
        `${API2}/api/trpc/${proc}?batch=1`,
        { method: "POST", body: trpcBody({ id: "x1", idempotencyKey: "key-1" }) },
        fetchImpl,
      );
      expect(res.status).toBe(200);
      expect(calls).toHaveLength(2);
      expect(calls[1][0].startsWith(API_OLD)).toBe(true);
    }
  });

  it("POST đăng nhập / unlock PIN / session: fallback 1 lần", async () => {
    for (const path of ["/api/trpc/auth.login?batch=1", "/api/trpc/auth.switchByPin?batch=1", "/api/auth/session"]) {
      const { calls, fetchImpl } = networkFailThenOk();
      const res = await fetchWithApiFallback(`${API2}${path}`, { method: "POST", body: trpcBody({ username: "hq6393" }) }, fetchImpl);
      expect(res.status).toBe(200);
      expect(calls).toHaveLength(2);
      expect(calls[1][0]).toBe(`${API_OLD}${path}`);
    }
  });

  it("GET getState/setupStatus/meLocal lỗi mạng: fallback 1 lần", async () => {
    for (const proc of ["tiemmay.getState", "auth.setupStatus", "auth.meLocal"]) {
      const { calls, fetchImpl } = networkFailThenOk();
      const res = await fetchWithApiFallback(`${API2}/api/trpc/${proc}?batch=1`, { method: "GET" }, fetchImpl);
      expect(res.status).toBe(200);
      expect(calls).toHaveLength(2);
    }
  });

  it("HTTP lỗi (500) không fallback kể cả checkout có key / login", async () => {
    for (const path of ["/api/trpc/tiemmay.checkout?batch=1", "/api/trpc/auth.login?batch=1"]) {
      const fetchImpl = vi.fn(async () => new Response("no", { status: 500 }));
      const res = await fetchWithApiFallback(
        `${API2}${path}`,
        { method: "POST", body: trpcBody({ idempotencyKey: "key-1" }) },
        fetchImpl as unknown as typeof fetch,
      );
      expect(res.status).toBe(500);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });

  it("demo lỗi mạng không fallback sang máy chủ thật (kể cả GET/login)", async () => {
    for (const [path, init] of [
      ["/api/trpc/tiemmay.getState?batch=1", { method: "GET" }],
      ["/api/trpc/auth.login?batch=1", { method: "POST", body: trpcBody({ username: "demo" }) }],
    ] as Array<[string, RequestInit]>) {
      const fetchImpl = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
      await expect(fetchWithApiFallback(`${DEMO}${path}`, init, fetchImpl as unknown as typeof fetch)).rejects.toThrow("Failed to fetch");
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });

  it("caller tự abort POST login thì không fallback", async () => {
    const ctl = new AbortController();
    const fetchImpl = vi.fn(async () => { ctl.abort(); throw new Error("aborted-by-caller"); });
    await expect(
      fetchWithApiFallback(`${API2}/api/trpc/auth.login?batch=1`, { method: "POST", body: "{}", signal: ctl.signal }, fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow("aborted-by-caller");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

const datasetAdmin = { products: [{ id: "p1", cost: 100 }], orders: [], tickets: [], cash: [], storeName: "Tiệm Máy" } as never;
const datasetSales = { products: [{ id: "p1" }], orders: [], tickets: [], cash: [], storeName: "Tiệm Máy" } as never;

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

describe("cache dataset gắn role: SALES không đọc cache ADMIN cùng username", () => {
  it("key tách theo role; hạ ADMIN->SALES cùng username đọc cache SALES (rỗng), không lộ vốn", async () => {
    expect(datasetCacheKey("real", "hq6393", "ADMIN")).not.toBe(datasetCacheKey("real", "hq6393", "SALES"));
    const storage = memStorage();
    await saveDatasetCache(storage, "real", "hq6393", "ADMIN", datasetAdmin, 1000);
    // Cùng username, role mới SALES: không thấy cache ADMIN chứa vốn.
    expect(await loadDatasetCache(storage, "real", "hq6393", "SALES", 2000)).toBeNull();
    // ADMIN vẫn đọc đúng cache của mình.
    expect(await loadDatasetCache(storage, "real", "hq6393", "ADMIN", 2000)).toEqual(datasetAdmin);
    // SALES lưu cache riêng (đã lược vốn) thì đọc đúng của SALES.
    await saveDatasetCache(storage, "real", "hq6393", "SALES", datasetSales, 1500);
    expect(await loadDatasetCache(storage, "real", "hq6393", "SALES", 2000)).toEqual(datasetSales);
  });

  it("vào app bằng role mới: purge giữ đúng key role đó, xóa cache ADMIN cũ + key cũ không role", async () => {
    const storage = memStorage();
    await saveDatasetCache(storage, "real", "hq6393", "ADMIN", datasetAdmin, 1000);
    await storage.setItem("tiemmay.dataset-cache.v1:real:hq6393", "cache-cu-khong-role");
    await purgeDatasetCachesExcept(storage, datasetCacheKey("real", "hq6393", "SALES"));
    expect(await loadDatasetCache(storage, "real", "hq6393", "ADMIN", 2000)).toBeNull();
    expect(storage.map.has("tiemmay.dataset-cache.v1:real:hq6393")).toBe(false);
  });

  it("đăng xuất xóa cache mọi role của tài khoản đó", async () => {
    const storage = memStorage();
    await saveDatasetCache(storage, "real", "hq6393", "ADMIN", datasetAdmin, 1000);
    await saveDatasetCache(storage, "real", "hq6393", "SALES", datasetSales, 1000);
    await clearDatasetCache(storage, "real", "hq6393");
    expect(await loadDatasetCache(storage, "real", "hq6393", "ADMIN", 2000)).toBeNull();
    expect(await loadDatasetCache(storage, "real", "hq6393", "SALES", 2000)).toBeNull();
  });
});
