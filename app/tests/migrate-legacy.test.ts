// Chuyển tài khoản cũ qua máy chủ mới (08/12) — unit test, KHÔNG gọi
// máy chủ cũ thật, KHÔNG chạm DB thật: verifyLegacyCredentials nhận
// fetch giả; migrateLegacyAccount nhận deps giả (find/insert trong bộ nhớ).
import { describe, expect, it, vi } from "vitest";
import {
  LEGACY_LOGIN_URL,
  LegacyServerUnreachableError,
  migrateLegacyAccount,
  verifyLegacyCredentials,
  verifySecret,
} from "../server/internal-auth";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("verifyLegacyCredentials", () => {
  it("gọi đúng POST /api/login máy chủ cũ với app tiemmay, 401 -> false", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ error: "BAD_LOGIN" }, 401));
    const ok = await verifyLegacyCredentials("hq6393", "sai-mat-khau-gia", fetchFn as unknown as typeof fetch);
    expect(ok).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(LEGACY_LOGIN_URL);
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ username: "hq6393", app: "tiemmay" });
    expect(typeof body.password).toBe("string");
  });

  it("200 -> true", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ token: "gia" }, 200));
    await expect(verifyLegacyCredentials("hq6393", "mat-khau-gia", fetchFn as unknown as typeof fetch)).resolves.toBe(true);
  });

  it("lỗi mạng -> LegacyServerUnreachableError (không nhầm thành sai mật khẩu)", async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error("network down");
    });
    await expect(verifyLegacyCredentials("hq6393", "mat-khau-gia", fetchFn as unknown as typeof fetch)).rejects.toBeInstanceOf(
      LegacyServerUnreachableError,
    );
  });
});

function makeStore(existing: string[] = []) {
  const inserted: Array<{ username: string; displayName: string; role: string; passwordHash: string; pinHash: string }> = [];
  return {
    inserted,
    findUser: vi.fn(async (u: string) => (existing.includes(u) ? { username: u } : null)),
    insertUser: vi.fn(async (row: { username: string; displayName: string; role: "ADMIN" | "SALES"; passwordHash: string; pinHash: string }) => {
      inserted.push(row);
    }),
  };
}

describe("migrateLegacyAccount", () => {
  it("ĐỐI CHỨNG ÂM: mật khẩu cũ sai -> KHÔNG tạo user", async () => {
    const store = makeStore();
    const verifyLegacy = vi.fn(async () => false);
    await expect(
      migrateLegacyAccount({ username: "hq6393", password: "sai", pin: "1234" }, { ...store, verifyLegacy }),
    ).rejects.toThrow("Tên đăng nhập hoặc mật khẩu cũ không đúng");
    expect(store.insertUser).not.toHaveBeenCalled();
    expect(store.inserted).toHaveLength(0);
  });

  it("username đã tồn tại -> từ chối, KHÔNG gọi máy chủ cũ", async () => {
    const store = makeStore(["demo"]);
    const verifyLegacy = vi.fn(async () => true);
    await expect(
      migrateLegacyAccount({ username: "demo", password: "bat-ky", pin: "1234" }, { ...store, verifyLegacy }),
    ).rejects.toThrow("đã tồn tại");
    expect(verifyLegacy).not.toHaveBeenCalled();
    expect(store.insertUser).not.toHaveBeenCalled();
  });

  it("máy chủ cũ không tới được -> lỗi riêng, KHÔNG tạo user", async () => {
    const store = makeStore();
    const verifyLegacy = vi.fn(async () => {
      throw new LegacyServerUnreachableError();
    });
    await expect(
      migrateLegacyAccount({ username: "hq6393", password: "bat-ky", pin: "1234" }, { ...store, verifyLegacy }),
    ).rejects.toBeInstanceOf(LegacyServerUnreachableError);
    expect(store.insertUser).not.toHaveBeenCalled();
  });

  it("thành công: INSERT role ADMIN, username lowercase, hash chuẩn mới xác minh được", async () => {
    const store = makeStore();
    const verifyLegacy = vi.fn(async () => true);
    const result = await migrateLegacyAccount({ username: "HQ6393", password: "mat-khau-cu-gia", pin: "1234" }, { ...store, verifyLegacy });
    expect(result).toEqual({ success: true, username: "hq6393" });
    expect(store.insertUser).toHaveBeenCalledTimes(1);
    const row = store.inserted[0]!;
    expect(row.username).toBe("hq6393");
    expect(row.displayName).toBe("Quản trị viên");
    expect(row.role).toBe("ADMIN");
    expect(row.passwordHash).toMatch(/^120000\./);
    expect(row.pinHash).toMatch(/^120000\./);
    expect(verifySecret("mat-khau-cu-gia", row.passwordHash)).toBe(true);
    expect(verifySecret("1234", row.pinHash)).toBe(true);
    expect(verifySecret("sai", row.passwordHash)).toBe(false);
  });
});
