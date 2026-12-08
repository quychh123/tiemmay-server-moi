// auth.migrateLegacy ở tầng router (08/12): zod chặn PIN sai định dạng
// (400) trước khi chạm DB; username đã tồn tại -> từ chối. migrateLegacyAccount
// thật được mock ở file này (đường thật đã test ở migrate-legacy.test.ts).
import { describe, expect, it, vi } from "vitest";
import { appRouter } from "../server/routers";
import type { TrpcContext } from "../server/_core/context";
import { migrateLegacyAccount } from "../server/internal-auth";

vi.mock("../server/internal-auth", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../server/internal-auth")>();
  return {
    ...orig,
    migrateLegacyAccount: vi.fn(async (input: { username: string; password: string; pin: string }) => {
      if (input.username === "demo") throw new Error("Tài khoản đã tồn tại trên máy chủ mới");
      return { success: true, username: input.username } as const;
    }),
  };
});

function publicCaller() {
  const ctx: TrpcContext = {
    user: null,
    internalUser: null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
  return appRouter.createCaller(ctx);
}

describe("auth.migrateLegacy (router)", () => {
  it("PIN sai định dạng -> BAD_REQUEST, không gọi migrateLegacyAccount", async () => {
    const caller = publicCaller();
    const before = (migrateLegacyAccount as unknown as ReturnType<typeof vi.fn>).mock.calls.length;
    let code = "";
    try {
      await caller.auth.migrateLegacy({ username: "hq6393", password: "mat-khau-gia", pin: "12" });
    } catch (e) {
      code = (e as { code?: string }).code ?? "";
    }
    expect(code).toBe("BAD_REQUEST");
    expect((migrateLegacyAccount as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(before);
  });

  it("PIN có chữ -> BAD_REQUEST", async () => {
    const caller = publicCaller();
    await expect(
      caller.auth.migrateLegacy({ username: "hq6393", password: "mat-khau-gia", pin: "12a4" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("username đã tồn tại -> từ chối với đúng câu", async () => {
    const caller = publicCaller();
    await expect(
      caller.auth.migrateLegacy({ username: "demo", password: "bat-ky", pin: "1234" }),
    ).rejects.toThrow("Tài khoản đã tồn tại trên máy chủ mới");
  });

  it("hợp lệ -> trả success + username", async () => {
    const caller = publicCaller();
    await expect(
      caller.auth.migrateLegacy({ username: "hq6393", password: "mat-khau-gia", pin: "1234" }),
    ).resolves.toEqual({ success: true, username: "hq6393" });
  });
});
