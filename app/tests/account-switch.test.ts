// Đổi tài khoản 2 chiều bằng PIN + khóa PIN khi mở lại app (08/12, đợt VC17).
// Unit test, KHÔNG chạm DB thật: switchAccountByPin nhận deps giả (findUser /
// issueSession trong bộ nhớ); PIN băm thật bằng hashSecret (PBKDF2 120k)
// nên test chứng minh được đúng PIN qua / sai PIN chặn. Không ghi mật
// khẩu/PIN thật nào — mọi giá trị đều là giá trị giả trong test.
import { describe, expect, it, vi } from "vitest";
import { hashSecret, switchAccountByPin } from "../server/internal-auth";
import {
  BACKGROUND_LOCK_MS,
  pinAfterFail,
  pinLockRemainingMs,
  PIN_LOCK_MS,
  PIN_MAX_FAILS,
  removeSavedAccount,
  removeSavedToken,
  setSavedToken,
  shouldLockOnReturn,
  upsertSavedAccount,
} from "../lib/account-switch";
import { appRouter } from "../server/routers";
import type { TrpcContext } from "../server/_core/context";

const DEMO = { id: 1, username: "demo", displayName: "Quản trị viên", role: "ADMIN" as const, active: true, pinHash: hashSecret("1111") };
const SALES = { id: 2, username: "sales", displayName: "Nhân viên bán hàng", role: "SALES" as const, active: true, pinHash: hashSecret("2222") };

function makeDeps(users = [DEMO, SALES]) {
  const findUser = vi.fn(async (u: string) => users.find((x) => x.username === u) ?? null);
  const issueSession = vi.fn(async (userId: number) => `token-moi-cho-${userId}`);
  return { findUser, issueSession };
}

describe("switchAccountByPin — đổi bằng PIN qua server", () => {
  it("đúng PIN -> cấp token mới + đúng tài khoản đích (ADMIN)", async () => {
    const deps = makeDeps();
    const r = await switchAccountByPin({ username: "demo", pin: "1111" }, deps);
    expect(r.token).toBe("token-moi-cho-1");
    expect(r.user).toEqual({ id: 1, username: "demo", displayName: "Quản trị viên", role: "ADMIN" });
    expect(deps.issueSession).toHaveBeenCalledWith(1);
  });

  it("đổi sang SALES bằng PIN của SALES -> đúng quyền SALES", async () => {
    const deps = makeDeps();
    const r = await switchAccountByPin({ username: "sales", pin: "2222" }, deps);
    expect(r.user.role).toBe("SALES");
    expect(deps.issueSession).toHaveBeenCalledWith(2);
  });

  it("sai PIN -> FAIL 1 câu chung, KHÔNG cấp token", async () => {
    const deps = makeDeps();
    await expect(switchAccountByPin({ username: "demo", pin: "9999" }, deps)).rejects.toThrow("Tên đăng nhập hoặc PIN không đúng");
    expect(deps.issueSession).not.toHaveBeenCalled();
  });

  it("PIN của tài khoản KHÁC không mở được tài khoản này (SALES không tự đổi sang chủ)", async () => {
    const deps = makeDeps();
    // Lấy PIN SALES (2222) để mở tài khoản demo -> phải chặn.
    await expect(switchAccountByPin({ username: "demo", pin: "2222" }, deps)).rejects.toThrow("Tên đăng nhập hoặc PIN không đúng");
    expect(deps.issueSession).not.toHaveBeenCalled();
  });

  it("tài khoản không tồn tại -> cùng 1 câu chung (không lộ)", async () => {
    const deps = makeDeps();
    await expect(switchAccountByPin({ username: "khong-co", pin: "1111" }, deps)).rejects.toThrow("Tên đăng nhập hoặc PIN không đúng");
    expect(deps.issueSession).not.toHaveBeenCalled();
  });

  it("tài khoản bị khóa (active=false) -> FAIL", async () => {
    const deps = makeDeps([{ ...DEMO, active: false }]);
    await expect(switchAccountByPin({ username: "demo", pin: "1111" }, deps)).rejects.toThrow("Tên đăng nhập hoặc PIN không đúng");
    expect(deps.issueSession).not.toHaveBeenCalled();
  });

  it("username không phân biệt hoa thường (Demo -> demo)", async () => {
    const deps = makeDeps();
    const r = await switchAccountByPin({ username: "Demo", pin: "1111" }, deps);
    expect(r.user.username).toBe("demo");
    expect(deps.findUser).toHaveBeenCalledWith("demo");
  });
});

describe("auth.switchByPin ở router — phải đăng nhập rồi mới được đổi", () => {
  function callerWith(ctx: Partial<TrpcContext>) {
    return appRouter.createCaller({
      user: null,
      req: { protocol: "https", headers: {} },
      res: { clearCookie: () => {} },
      ...ctx,
    } as unknown as TrpcContext);
  }

  it("chưa đăng nhập -> UNAUTHORIZED (không cho đổi token tự do không cần phiên)", async () => {
    const caller = callerWith({});
    await expect(caller.auth.switchByPin({ username: "demo", pin: "1111" })).rejects.toThrow(/Internal Tiệm Máy login required/);
  });

  it("PIN sai định dạng (không đủ 4 số) -> lỗi validate, không tới server", async () => {
    const caller = callerWith({ internalUser: { id: 1, username: "demo", displayName: "Quản trị viên", role: "ADMIN" } });
    await expect(caller.auth.switchByPin({ username: "demo", pin: "12" })).rejects.toThrow();
  });
});

describe("tài khoản đã lưu trên máy — đổi xong token còn, đăng xuất 1 tài khoản không mất tài khoản còn lại", () => {
  it("upsert: thêm mới lên đầu, đăng nhập lại thì cập nhật + đưa lên đầu, không trùng", () => {
    const list = upsertSavedAccount([], DEMO);
    const list2 = upsertSavedAccount(list, SALES);
    expect(list2.map((a) => a.username)).toEqual(["sales", "demo"]);
    const list3 = upsertSavedAccount(list2, { ...DEMO, displayName: "Chủ cửa hàng" });
    expect(list3.map((a) => a.username)).toEqual(["demo", "sales"]);
    expect(list3[0]?.displayName).toBe("Chủ cửa hàng");
  });

  it("đổi xong token còn: token tài khoản cũ vẫn trong map, token mới khác token cũ", () => {
    const tokens = setSavedToken(setSavedToken({}, "demo", "token-demo-cu"), "sales", "token-sales-cu");
    const afterSwitch = setSavedToken(tokens, "sales", "token-sales-moi");
    expect(afterSwitch["demo"]).toBe("token-demo-cu");
    expect(afterSwitch["sales"]).toBe("token-sales-moi");
  });

  it("đăng xuất 1 tài khoản: chỉ xóa mục của tài khoản đó, tài khoản còn lại nguyên vẹn", () => {
    const accounts = [DEMO, SALES].map((u) => ({ username: u.username, displayName: u.displayName, role: u.role }));
    const tokens = { demo: "token-demo", sales: "token-sales" };
    expect(removeSavedAccount(accounts, "demo")).toEqual([{ username: "sales", displayName: "Nhân viên bán hàng", role: "SALES" }]);
    expect(removeSavedToken(tokens, "demo")).toEqual({ sales: "token-sales" });
  });
});

describe("khóa PIN khi mở lại app — chạy nền đủ lâu mới khóa", () => {
  it("ngưỡng nền là 5 phút", () => {
    expect(BACKGROUND_LOCK_MS).toBe(5 * 60 * 1000);
  });

  it("không ghi nhận mốc nền -> không khóa", () => {
    expect(shouldLockOnReturn(null, Date.now())).toBe(false);
    expect(shouldLockOnReturn(undefined, Date.now())).toBe(false);
  });

  it("nền 1 phút -> không khóa; nền 6 phút -> khóa", () => {
    const now = Date.now();
    expect(shouldLockOnReturn(now - 60_000, now)).toBe(false);
    expect(shouldLockOnReturn(now - 6 * 60_000, now)).toBe(true);
  });

  it("đúng 5 phút -> chưa khóa (phải QUÁ 5 phút mới khóa)", () => {
    const now = Date.now();
    expect(shouldLockOnReturn(now - BACKGROUND_LOCK_MS, now)).toBe(false);
    expect(shouldLockOnReturn(now - BACKGROUND_LOCK_MS - 1, now)).toBe(true);
  });
});

describe("khóa tạm sau nhiều lần sai PIN — y app cũ (5 sai -> khóa 30 giây)", () => {
  it("số lần + thời gian khóa đúng app cũ", () => {
    expect(PIN_MAX_FAILS).toBe(5);
    expect(PIN_LOCK_MS).toBe(30_000);
  });

  it("sai 4 lần chưa khóa; sai lần 5 khóa 30 giây", () => {
    const now = 1_000_000;
    let lock = { fails: 0, lockedUntil: 0 };
    for (let i = 0; i < 4; i++) {
      lock = pinAfterFail(lock, now);
      expect(pinLockRemainingMs(lock, now)).toBe(0);
    }
    lock = pinAfterFail(lock, now);
    expect(lock).toEqual({ fails: 0, lockedUntil: now + 30_000 });
    expect(pinLockRemainingMs(lock, now)).toBe(30_000);
    expect(pinLockRemainingMs(lock, now + 29_000)).toBe(1_000);
    expect(pinLockRemainingMs(lock, now + 30_000)).toBe(0);
  });
});
