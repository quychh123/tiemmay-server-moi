// Tạo tài khoản mới + đổi vai trò ngay trong app (08/12) — tương đương
// màn Tài khoản app cũ (AccountPage: GET/POST/DELETE /api/users).
// Unit test, KHÔNG chạm DB thật: các hàm quản lý tài khoản nhận deps giả
// (bộ nhớ); mật khẩu/PIN băm thật bằng hashSecret (PBKDF2 120k) nên test
// chứng minh được băm đúng + response không lộ hash. Mọi giá trị đều là
// giá trị giả trong test, không đụng tài khoản thật/demo/HQ6393/sales.
// Trên code CŨ file này FAIL ngay từ import (chưa có createInternalUser /
// listInternalUsers / changeInternalUserRole / deleteInternalUser, router
// chưa có auth.createUser/listUsers/changeRole/deleteUser).
import { describe, expect, it, vi } from "vitest";
import {
  changeInternalUserRole,
  createInternalUser,
  deleteInternalUser,
  hashSecret,
  listInternalUsers,
  verifySecret,
  type InternalUserRow,
  type ManageUsersDeps,
} from "../server/internal-auth";
import { appRouter } from "../server/routers";
import type { TrpcContext } from "../server/_core/context";

const ADMIN = { id: 1, username: "demo", displayName: "Quản trị viên", role: "ADMIN" as const, active: true, passwordHash: hashSecret("matkhau1"), pinHash: hashSecret("1111") };
const ADMIN2 = { id: 2, username: "chu2", displayName: "Chủ thứ hai", role: "ADMIN" as const, active: true, passwordHash: hashSecret("matkhau2"), pinHash: hashSecret("2222") };
const SALES = { id: 3, username: "sales", displayName: "Nhân viên bán hàng", role: "SALES" as const, active: true, passwordHash: hashSecret("matkhau3"), pinHash: hashSecret("3333") };

function makeStore(users: InternalUserRow[] = [ADMIN, ADMIN2, SALES]) {
  const rows: InternalUserRow[] = users.map((u) => ({ ...u }));
  let nextId = Math.max(0, ...rows.map((u) => u.id)) + 1;
  const deletedSessions: number[] = [];
  const deps: ManageUsersDeps = {
    findByUsername: vi.fn(async (u: string) => rows.find((x) => x.username === u) ?? null),
    findById: vi.fn(async (id: number) => rows.find((x) => x.id === id) ?? null),
    listAll: vi.fn(async () => rows.slice()),
    countActiveAdmins: vi.fn(async () => rows.filter((x) => x.role === "ADMIN" && x.active).length),
    insertUser: vi.fn(async (row) => {
      const created: InternalUserRow = { ...row, id: nextId++, active: true };
      rows.push(created);
      return created;
    }),
    updateRole: vi.fn(async (id: number, role: "ADMIN" | "SALES") => {
      const row = rows.find((x) => x.id === id);
      if (row) row.role = role;
    }),
    deleteUserAndSessions: vi.fn(async (id: number) => {
      deletedSessions.push(id);
      const idx = rows.findIndex((x) => x.id === id);
      if (idx >= 0) rows.splice(idx, 1);
    }),
  };
  return { rows, deps, deletedSessions };
}

describe("createInternalUser — tạo tài khoản mới", () => {
  it("tạo SALES mới -> trả đúng trường công khai, KHÔNG lộ hash; băm kiểm được", async () => {
    const { rows, deps } = makeStore();
    const created = await createInternalUser({ username: "NV_Moi", displayName: "Nhân viên mới", password: "matkhau9", pin: "4444", role: "SALES" }, deps);
    expect(created.username).toBe("nv_moi");
    expect(created.id).toBeGreaterThan(0); // Hồi quy 08/12: default insertUser từng trả id 0 trên TiDB live
    expect(created).toEqual({ id: expect.any(Number), username: "nv_moi", displayName: "Nhân viên mới", role: "SALES" });
    expect(created).not.toHaveProperty("passwordHash");
    expect(created).not.toHaveProperty("pinHash");
    const stored = rows.find((x) => x.username === "nv_moi")!;
    expect(verifySecret("matkhau9", stored.passwordHash)).toBe(true);
    expect(verifySecret("4444", stored.pinHash)).toBe(true);
    expect(verifySecret("matkhau-sai", stored.passwordHash)).toBe(false);
  });

  it("tên trùng (không phân biệt hoa thường) -> 409 'Tên đăng nhập đã tồn tại'", async () => {
    const { deps } = makeStore();
    await expect(createInternalUser({ username: "DEMO", displayName: "Trùng", password: "matkhau9", pin: "4444", role: "SALES" }, deps)).rejects.toThrow("Tên đăng nhập đã tồn tại");
  });

  it("đường lỗi: tên có khoảng trắng / ngắn hơn 3 ký tự -> từ chối", async () => {
    const { deps } = makeStore();
    await expect(createInternalUser({ username: "a b", displayName: "X", password: "matkhau9", pin: "4444", role: "SALES" }, deps)).rejects.toThrow("Tên đăng nhập chỉ gồm");
    await expect(createInternalUser({ username: "ab", displayName: "X", password: "matkhau9", pin: "4444", role: "SALES" }, deps)).rejects.toThrow("Tên đăng nhập chỉ gồm");
  });

  it("đường lỗi: PIN không đúng 4 chữ số / mật khẩu ngắn hơn 8 ký tự -> từ chối", async () => {
    const { deps } = makeStore();
    await expect(createInternalUser({ username: "nv1", displayName: "X", password: "matkhau9", pin: "123", role: "SALES" }, deps)).rejects.toThrow("PIN phải đúng 4 chữ số");
    await expect(createInternalUser({ username: "nv1", displayName: "X", password: "matkhau9", pin: "12a4", role: "SALES" }, deps)).rejects.toThrow("PIN phải đúng 4 chữ số");
    await expect(createInternalUser({ username: "nv1", displayName: "X", password: "ngan", pin: "4444", role: "SALES" }, deps)).rejects.toThrow("Mật khẩu tối thiểu 8 ký tự");
  });
});

describe("listInternalUsers — danh sách tài khoản", () => {
  it("trả đủ tài khoản, xếp theo username, KHÔNG lộ hash", async () => {
    const { deps } = makeStore();
    const list = await listInternalUsers(deps);
    expect(list.map((u) => u.username)).toEqual(["chu2", "demo", "sales"]);
    for (const u of list) {
      expect(u).not.toHaveProperty("passwordHash");
      expect(u).not.toHaveProperty("pinHash");
    }
  });
});

describe("changeInternalUserRole — đổi vai trò", () => {
  it("SALES -> ADMIN được; ADMIN -> SALES được khi còn ADMIN khác", async () => {
    const { deps } = makeStore();
    const up = await changeInternalUserRole(3, "ADMIN", 1, deps);
    expect(up.role).toBe("ADMIN");
    const down = await changeInternalUserRole(2, "SALES", 1, deps);
    expect(down.role).toBe("SALES");
  });

  it("đổi chính mình -> chặn", async () => {
    const { deps } = makeStore();
    await expect(changeInternalUserRole(1, "SALES", 1, deps)).rejects.toThrow("Không thể đổi vai trò của chính mình");
  });

  it("hạ ADMIN cuối cùng -> chặn (y app cũ: còn ít nhất một tài khoản có quyền Kho)", async () => {
    const { deps } = makeStore([ADMIN, SALES]);
    await expect(changeInternalUserRole(1, "SALES", 3, deps)).rejects.toThrow("Phải còn ít nhất một tài khoản ADMIN");
  });

  it("tài khoản không tồn tại -> 'Không tìm thấy tài khoản'", async () => {
    const { deps } = makeStore();
    await expect(changeInternalUserRole(999, "SALES", 1, deps)).rejects.toThrow("Không tìm thấy tài khoản");
  });
});

describe("deleteInternalUser — xóa tài khoản", () => {
  it("xóa SALES -> thành công + thu hồi phiên của tài khoản đó", async () => {
    const { rows, deps, deletedSessions } = makeStore();
    const r = await deleteInternalUser(3, 1, deps);
    expect(r).toEqual({ success: true });
    expect(rows.map((u) => u.username)).toEqual(["demo", "chu2"]);
    expect(deletedSessions).toEqual([3]);
  });

  it("xóa ADMIN khi còn ADMIN khác -> được; xóa chính mình -> chặn", async () => {
    const { deps } = makeStore();
    await expect(deleteInternalUser(2, 1, deps)).resolves.toEqual({ success: true });
    await expect(deleteInternalUser(1, 1, deps)).rejects.toThrow("Không thể tự xóa tài khoản đang dùng");
  });

  it("xóa ADMIN cuối cùng -> chặn", async () => {
    const { deps } = makeStore([ADMIN, SALES]);
    await expect(deleteInternalUser(1, 3, deps)).rejects.toThrow("Phải còn ít nhất một tài khoản ADMIN");
  });

  it("tài khoản không tồn tại -> 'Không tìm thấy tài khoản'", async () => {
    const { deps } = makeStore();
    await expect(deleteInternalUser(999, 1, deps)).rejects.toThrow("Không tìm thấy tài khoản");
  });
});

describe("router auth.*Users — cổng quyền (không DB)", () => {
  function callerWith(ctx: Partial<TrpcContext>) {
    return appRouter.createCaller({
      user: null,
      req: { protocol: "https", headers: {} },
      res: { clearCookie: () => {} },
      ...ctx,
    } as unknown as TrpcContext);
  }
  const ADMIN_CTX = { internalUser: { id: 1, username: "demo", displayName: "Quản trị viên", role: "ADMIN" as const } };
  const SALES_CTX = { internalUser: { id: 3, username: "sales", displayName: "Nhân viên bán hàng", role: "SALES" as const } };

  it("router CÓ đủ 4 endpoint (code cũ không có -> test này FAIL trên code cũ)", () => {
    const caller = callerWith(ADMIN_CTX);
    expect(typeof caller.auth.listUsers).toBe("function");
    expect(typeof caller.auth.createUser).toBe("function");
    expect(typeof caller.auth.changeRole).toBe("function");
    expect(typeof caller.auth.deleteUser).toBe("function");
  });

  it("SALES gọi cả 4 endpoint -> 403 FORBIDDEN", async () => {
    const caller = callerWith(SALES_CTX);
    await expect(caller.auth.listUsers()).rejects.toThrow(/ADMIN role required/);
    await expect(caller.auth.createUser({ username: "nv1", displayName: "X", password: "matkhau9", pin: "4444", role: "SALES" })).rejects.toThrow(/ADMIN role required/);
    await expect(caller.auth.changeRole({ userId: 1, role: "SALES" })).rejects.toThrow(/ADMIN role required/);
    await expect(caller.auth.deleteUser({ userId: 1 })).rejects.toThrow(/ADMIN role required/);
  });

  it("chưa đăng nhập -> UNAUTHORIZED", async () => {
    const caller = callerWith({});
    await expect(caller.auth.listUsers()).rejects.toThrow(/Internal Tiệm Máy login required/);
  });

  it("ADMIN nhập PIN sai định dạng -> lỗi validate, không tới DB", async () => {
    const caller = callerWith(ADMIN_CTX);
    await expect(caller.auth.createUser({ username: "nv1", displayName: "X", password: "matkhau9", pin: "12", role: "SALES" })).rejects.toThrow();
  });
});
