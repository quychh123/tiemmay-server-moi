import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "android", select: (spec: Record<string, unknown>) => spec.android ?? spec.default } }));
vi.mock("expo-linking", () => ({ createURL: (path: string) => `manus://test${path}`, canOpenURL: async () => true, openURL: async () => {} }));
vi.mock("expo-constants", () => ({ default: { expoConfig: undefined } }));
import {
  REAL_SERVER_FALLBACK_URL,
  REAL_SERVER_URL,
  fallbackApiUrl,
  fetchWithApiFallback,
  getServerBaseUrl,
} from "../lib/server-select";
import { getApiBaseUrlFor } from "../constants/oauth";
import { createCorsMiddleware } from "../server/_core/cors";

describe("chuyển API chính sang tiemmay-api-2, fallback tiemmay-api cũ", () => {
  it("API base thật là api-2 ở mọi đường đọc", () => {
    expect(REAL_SERVER_URL).toBe("https://tiemmay-api-2.onrender.com");
    expect(REAL_SERVER_FALLBACK_URL).toBe("https://tiemmay-api.onrender.com");
    expect(getServerBaseUrl("real")).toBe("https://tiemmay-api-2.onrender.com");
    expect(getApiBaseUrlFor("real")).toBe("https://tiemmay-api-2.onrender.com");
    expect(getServerBaseUrl("demo")).toBe("https://tiemmay-demo-api.onrender.com");
  });

  it("fallbackApiUrl chỉ đổi host api-2 sang host cũ, giữ nguyên path/query", () => {
    expect(fallbackApiUrl("https://tiemmay-api-2.onrender.com/api/trpc?batch=1")).toBe(
      "https://tiemmay-api.onrender.com/api/trpc?batch=1",
    );
    expect(fallbackApiUrl("https://tiemmay-demo-api.onrender.com/api/trpc")).toBeNull();
    expect(fallbackApiUrl("http://127.0.0.1:3000/api/trpc")).toBeNull();
    expect(fallbackApiUrl("https://tiemmay-api-2.onrender.com.evil.example/api")).toBeNull();
  });

  it("lỗi mạng ở api-2 thì thử lại đúng 1 lần ở api cũ, cùng method/body/headers", async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      if (calls.length === 1) throw new TypeError("Failed to fetch");
      return new Response("ok", { status: 200 });
    });
    const init: RequestInit = { method: "POST", body: "{}", headers: { Authorization: "Bearer x" } };
    const res = await fetchWithApiFallback(
      "https://tiemmay-api-2.onrender.com/api/trpc/auth.login",
      init,
      fetchImpl as typeof fetch,
    );
    expect(res.status).toBe(200);
    expect(calls.map((c) => c[0])).toEqual([
      "https://tiemmay-api-2.onrender.com/api/trpc/auth.login",
      "https://tiemmay-api.onrender.com/api/trpc/auth.login",
    ]);
    expect(calls[1][1]).toBe(init);
  });

  it("HTTP lỗi từ api-2 KHÔNG fallback (server đã trả lời, tránh gửi mutation 2 lần)", async () => {
    const fetchImpl = vi.fn(async () => new Response("no", { status: 500 }));
    const res = await fetchWithApiFallback(
      "https://tiemmay-api-2.onrender.com/api/trpc",
      { method: "POST", body: "{}" },
      fetchImpl as typeof fetch,
    );
    expect(res.status).toBe(500);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("demo/clone lỗi mạng KHÔNG fallback sang máy chủ thật", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(
      fetchWithApiFallback("https://tiemmay-demo-api.onrender.com/api/trpc", undefined, fetchImpl as typeof fetch),
    ).rejects.toThrow("Failed to fetch");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("CORS server mới cho Windows app://tiemmay + web tiemmay-web", () => {
  function run(origin: string, method = "OPTIONS") {
    const headers: Record<string, string> = {};
    let status = 0;
    let nexted = false;
    const req = { headers: { origin }, method, hostname: "tiemmay-api-2.onrender.com" } as never;
    const res = {
      vary: vi.fn(),
      header: (k: string, v: string) => {
        headers[k] = v;
      },
      status: (s: number) => {
        status = s;
        return { json: vi.fn() };
      },
      sendStatus: (s: number) => {
        status = s;
      },
    } as never;
    createCorsMiddleware(new Set())(req, res, () => {
      nexted = true;
    });
    return { headers, status, nexted };
  }

  it("preflight từ vỏ Windows app://tiemmay qua được dù thiếu env CORS", () => {
    const r = run("app://tiemmay");
    expect(r.status).toBe(204);
    expect(r.headers["Access-Control-Allow-Origin"]).toBe("app://tiemmay");
    expect(r.headers["Access-Control-Allow-Credentials"]).toBe("true");
  });

  it("origin web tiemmay-web qua được dù thiếu env CORS", () => {
    const r = run("https://tiemmay-web.onrender.com", "GET");
    expect(r.nexted).toBe(true);
    expect(r.headers["Access-Control-Allow-Origin"]).toBe("https://tiemmay-web.onrender.com");
  });

  it("origin lạ vẫn bị chặn 403", () => {
    const r = run("https://evil.example", "GET");
    expect(r.status).toBe(403);
    expect(r.nexted).toBe(false);
  });
});
