// Fix PIN 5xx (18/12): lỗi mạng/timeout/5xx/429 của máy chủ KHÔNG được
// đếm là sai PIN (5 lần khóa 30s) và không hiện "PIN không đúng".
// Chỉ server xác nhận PIN sai (câu "Tên đăng nhập hoặc PIN không đúng",
// mã 401 ở server mới / 500 ở server cũ + api cũ fallback) mới đếm fail.
// Đối chứng âm: FAIL trên code 2221 (chưa có classifyPinError; router
// switchByPin ném plain Error -> DB hỏng cũng 500 + lộ câu thô, client
// isPinNetworkError chỉ soi chữ network nên 5xx/429 bị đếm sai PIN).
import { describe, expect, it, vi } from "vitest";

const pinServer = vi.hoisted(() => ({
  impl: async (_input: { username: string; pin: string }): Promise<never> => {
    throw new Error("chưa đặt impl");
  },
}));

vi.mock("../server/internal-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../server/internal-auth")>();
  return {
    ...actual,
    switchAccountByPin: (input: { username: string; pin: string }) => pinServer.impl(input),
  };
});

import {
  classifyPinError,
  pinAfterFail,
  pinLockRemainingMs,
  PIN_SERVER_ERROR_MESSAGE,
  PIN_WRONG_MESSAGE,
  type PinFailState,
} from "../lib/account-switch";
import { appRouter } from "../server/routers";
import type { TrpcContext } from "../server/_core/context";

/** Lỗi tRPC phía client thật: TRPCClientError có .data {code, httpStatus}
 *  + .shape {message, code số, data {code, httpStatus}} (kiểm từ
 *  node_modules/@trpc/client + getErrorShape của @trpc/server). */
function trpcError(code: string, httpStatus: number, message: string) {
  const e = new Error(message) as Error & { data: unknown; shape: unknown };
  e.name = "TRPCClientError";
  e.data = { code, httpStatus, path: "auth.switchByPin" };
  e.shape = { message, code: -32603, data: { code, httpStatus, path: "auth.switchByPin" } };
  return e;
}

describe("classifyPinError — chỉ PIN sai thật mới đếm fail", () => {
  it("lỗi mạng/timeout/abort -> server (không đếm)", () => {
    for (const e of [
      new TypeError("Failed to fetch"),
      new Error("Network request failed"),
      new Error("Load failed"),
      Object.assign(new Error("The operation was aborted"), { name: "AbortError" }),
      Object.assign(new Error("The request timed out"), { name: "TimeoutError" }),
      new Error("Network Error"),
      new Error("ECONNRESET"),
    ]) {
      expect(classifyPinError(e), e.message).toBe("server");
    }
  });

  it("5xx/429/408 từ máy chủ/proxy -> server (không đếm, không khóa)", () => {
    for (const e of [
      trpcError("INTERNAL_SERVER_ERROR", 500, "Database is not configured"),
      trpcError("INTERNAL_SERVER_ERROR", 500, "Không kết nối được máy chủ, thử lại"),
      trpcError("BAD_GATEWAY", 502, "Bad Gateway"),
      trpcError("SERVICE_UNAVAILABLE", 503, "Service Unavailable"),
      trpcError("GATEWAY_TIMEOUT", 504, "Gateway Timeout"),
      trpcError("TOO_MANY_REQUESTS", 429, "Too Many Requests"),
      trpcError("TIMEOUT", 408, "Request Timeout"),
      // CORS 403 origin_not_allowed (lỗi thật đợt 2144) không phải sai PIN,
      // cũng không phải hết phiên.
      trpcError("FORBIDDEN", 403, "origin_not_allowed"),
      new Error("<html>502 Bad Gateway</html>"),
      new Error("Unexpected token '<', \"<html>\" is not valid JSON"),
    ]) {
      expect(classifyPinError(e), e.message).toBe("server");
    }
  });

  it("lỗi lạ/không rõ -> server (không đếm oan, chỉ đếm khi chắc chắn sai PIN)", () => {
    expect(classifyPinError(new Error("something broke"))).toBe("server");
    expect(classifyPinError(null)).toBe("server");
    expect(classifyPinError(undefined)).toBe("server");
    expect(classifyPinError("boom")).toBe("server");
  });

  it("PIN sai thật -> wrong-pin ở cả server mới (401), cũ/fallback (500) và 403 đúng câu", () => {
    expect(classifyPinError(trpcError("UNAUTHORIZED", 401, "Tên đăng nhập hoặc PIN không đúng"))).toBe("wrong-pin");
    expect(classifyPinError(trpcError("INTERNAL_SERVER_ERROR", 500, "Tên đăng nhập hoặc PIN không đúng"))).toBe("wrong-pin");
    expect(classifyPinError(trpcError("FORBIDDEN", 403, "Tên đăng nhập hoặc PIN không đúng"))).toBe("wrong-pin");
    expect(classifyPinError(new Error("Tên đăng nhập hoặc PIN không đúng"))).toBe("wrong-pin");
  });

  it("phiên hết hạn (401 login required) -> session-expired, không đếm sai PIN", () => {
    expect(classifyPinError(trpcError("UNAUTHORIZED", 401, "Internal Tiệm Máy login required"))).toBe("session-expired");
    expect(classifyPinError(new Error("UNAUTHORIZED"))).toBe("session-expired");
  });

  it("câu hiện màn hình tiếng Việt, phân biệt rõ, không mã thô", () => {
    expect(PIN_SERVER_ERROR_MESSAGE).toBe("Không kết nối được máy chủ, thử lại");
    expect(PIN_WRONG_MESSAGE).toBe("PIN không đúng");
    for (const m of [PIN_SERVER_ERROR_MESSAGE, PIN_WRONG_MESSAGE]) {
      expect(m).not.toMatch(/UNAUTHORIZED|INTERNAL_SERVER_ERROR|Failed to fetch|TOO_MANY/);
    }
  });
});

describe("đếm fail theo classifyPinError (luật gate dùng)", () => {
  // Mô phỏng đúng nhánh gate: chỉ wrong-pin mới gọi pinAfterFail.
  function submit(state: PinFailState, error: unknown, now: number): PinFailState {
    return classifyPinError(error) === "wrong-pin" ? pinAfterFail(state, now) : state;
  }
  const now = 1_700_000_000_000;
  const wrong = () => trpcError("UNAUTHORIZED", 401, "Tên đăng nhập hoặc PIN không đúng");
  const server500 = () => trpcError("INTERNAL_SERVER_ERROR", 500, "Database is not configured");

  it("5 lần 5xx liên tiếp: không tăng fail, không khóa 30s", () => {
    let s: PinFailState = { fails: 0, lockedUntil: 0 };
    for (let i = 0; i < 5; i++) s = submit(s, server500(), now);
    expect(s).toEqual({ fails: 0, lockedUntil: 0 });
    expect(pinLockRemainingMs(s, now)).toBe(0);
  });

  it("5 lần sai PIN thật: khóa đúng 30s", () => {
    let s: PinFailState = { fails: 0, lockedUntil: 0 };
    for (let i = 0; i < 4; i++) s = submit(s, wrong(), now);
    expect(s.fails).toBe(4);
    expect(pinLockRemainingMs(s, now)).toBe(0);
    s = submit(s, wrong(), now);
    expect(pinLockRemainingMs(s, now)).toBe(30_000);
  });

  it("xen kẽ: 4 sai + 5 lần 429/5xx + 1 sai -> chỉ khóa ở lần sai thứ 5", () => {
    let s: PinFailState = { fails: 0, lockedUntil: 0 };
    for (let i = 0; i < 4; i++) s = submit(s, wrong(), now);
    for (let i = 0; i < 5; i++) {
      s = submit(s, trpcError("TOO_MANY_REQUESTS", 429, "Too Many Requests"), now);
      s = submit(s, server500(), now);
    }
    expect(s.fails).toBe(4);
    expect(pinLockRemainingMs(s, now)).toBe(0);
    s = submit(s, wrong(), now);
    expect(pinLockRemainingMs(s, now)).toBe(30_000);
  });
});

describe("server auth.switchByPin — đúng mã lỗi (ADMIN + SALES)", () => {
  function caller(role: "ADMIN" | "SALES") {
    return appRouter.createCaller({
      user: null,
      internalUser: { id: role === "ADMIN" ? 1 : 2, username: role === "ADMIN" ? "demo" : "sales", displayName: "Probe", role },
      req: { protocol: "https", headers: {} },
      res: { clearCookie: () => {} },
    } as unknown as TrpcContext);
  }

  it.each(["ADMIN", "SALES"] as const)("%s sai PIN -> UNAUTHORIZED (401) + câu PIN không đúng", async (role) => {
    pinServer.impl = async () => { throw new Error("Tên đăng nhập hoặc PIN không đúng"); };
    const err = await caller(role).auth.switchByPin({ username: "demo", pin: "9999" }).catch((e: unknown) => e);
    expect((err as { code?: string }).code).toBe("UNAUTHORIZED");
    expect((err as Error).message).toBe("Tên đăng nhập hoặc PIN không đúng");
  });

  it.each(["ADMIN", "SALES"] as const)("%s DB/máy chủ hỏng -> INTERNAL_SERVER_ERROR + câu kết nối, không lộ câu thô", async (role) => {
    pinServer.impl = async () => { throw new Error("Database is not configured"); };
    const err = await caller(role).auth.switchByPin({ username: "demo", pin: "1111" }).catch((e: unknown) => e);
    expect((err as { code?: string }).code).toBe("INTERNAL_SERVER_ERROR");
    expect((err as Error).message).toBe("Không kết nối được máy chủ, thử lại");
    expect((err as Error).message).not.toContain("Database");
  });
});
