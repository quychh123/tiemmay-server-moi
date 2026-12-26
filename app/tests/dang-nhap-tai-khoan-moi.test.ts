// Đăng nhập bằng tài khoản mới tạo (hqsale, 08/12) — probe hồi quy.
// NGUYÊN NHÂN GỐC: mật khẩu/PIN lúc TẠO được băm đúng như gõ, còn lúc
// ĐĂNG NHẬP phải gõ lại y hệt mới khớp — gõ lệch 1 ký tự (chữ hoa đầu
// do bàn phím tự viết hoa, khoảng trắng thừa do trượt tay trên điện
// thoại) là tài khoản tạo ra không bao giờ đăng nhập được, mà lúc tạo
// không có gì báo hỏng. Code cũ: createInternalUser băm đúng chuỗi gõ
// (kể cả khoảng trắng), authenticateInternal xác minh đúng chuỗi gõ —
// hai đầu lệch nhau là rớt, không ai phát hiện lúc tạo.
// SỬA (server/internal-auth.ts): trim mật khẩu/PIN ở MỌI cửa
// (tạo/setup/đăng nhập/đổi PIN/chuyển tài khoản cũ) rồi mới kiểm/băm/
// xác minh + tự kiểm sau khi tạo (hash vừa lưu phải xác minh được bằng
// đúng mật khẩu/PIN vừa nhận, không thì xóa hàng + báo lỗi ngay).
// Client (app/(tabs)/accounts.tsx, components/internal-auth-gate.tsx): ô mật
// khẩu form tạo/setup thêm autoCapitalize="none" + autoCorrect={false}
// y form đăng nhập (khóa bàn phím tự viết hoa chữ đầu).
// Trên code CŨ các test dưới đây FAIL (tạo với khoảng trắng thì hash
// lưu không khớp bản trim; insert hỏng thì vẫn trả thành công).
// Trên code MỚI PASS hết. Mọi giá trị đều là giá trị giả trong test,
// không đụng tài khoản thật/demo/HQ6393/sales/hqsale.
import { describe, expect, it, vi } from "vitest";
import {
  createInternalUser,
  hashSecret,
  verifySecret,
  type InternalUserRow,
  type ManageUsersDeps,
} from "../server/internal-auth";

function makeStore() {
  const rows: InternalUserRow[] = [];
  let nextId = 1;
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
      const idx = rows.findIndex((x) => x.id === id);
      if (idx >= 0) rows.splice(idx, 1);
    }),
  };
  return { rows, deps };
}

describe("createInternalUser — chuẩn hóa mật khẩu/PIN (trim)", () => {
  it("tạo với mật khẩu có khoảng trắng đầu/cuối -> hash lưu khớp bản trim (đăng nhập gõ không khoảng trắng vẫn được)", async () => {
    const { rows, deps } = makeStore();
    const created = await createInternalUser(
      { username: "nv1", displayName: "NV 1", password: "  MatkhauTest1  ", pin: "3333", role: "SALES" },
      deps,
    );
    expect(created.username).toBe("nv1");
    const stored = rows.find((x) => x.username === "nv1")!;
    // Đúng cái đăng nhập sẽ gõ (không khoảng trắng) phải xác minh được.
    // (verifySecret thuần không trim theo thiết kế — trim nằm ở
    // authenticateInternal; đường đăng nhập thật kiểm ở test DB bên dưới.)
    expect(verifySecret("MatkhauTest1", stored.passwordHash)).toBe(true);
    expect(verifySecret("4444", stored.pinHash)).toBe(false);
  });

  it("tạo với PIN có khoảng trắng -> chấp nhận + lưu bản trim", async () => {
    const { rows, deps } = makeStore();
    const created = await createInternalUser(
      { username: "nv2", displayName: "NV 2", password: "MatkhauTest2", pin: " 4444 ", role: "SALES" },
      deps,
    );
    expect(created.username).toBe("nv2");
    const stored = rows.find((x) => x.username === "nv2")!;
    expect(verifySecret("4444", stored.pinHash)).toBe(true);
  });

  it("mật khẩu chỉ toàn khoảng trắng -> từ chối (trim xong còn 0 ký tự)", async () => {
    const { deps } = makeStore();
    await expect(
      createInternalUser({ username: "nv3", displayName: "NV 3", password: "        ", pin: "3333", role: "SALES" }, deps),
    ).rejects.toThrow("Mật khẩu tối thiểu 8 ký tự");
  });
});

describe("createInternalUser — tự kiểm sau khi lưu", () => {
  it("hash lưu xuống bị hỏng (không xác minh được) -> báo lỗi NGAY + xóa hàng vừa tạo, không để lọt tài khoản brick", async () => {
    const { rows, deps } = makeStore();
    // Giả lập DB lưu hỏng (vd TiDB trả hash sai): insertUser ghi hash
    // của 1 chuỗi khác, không phải mật khẩu/PIN vừa nhận.
    deps.insertUser = vi.fn(async (row) => {
      const created: InternalUserRow = {
        ...row,
        id: 99,
        active: true,
        passwordHash: hashSecret("mat-khau-khac-hoan-toan"),
        pinHash: hashSecret("0000"),
      };
      rows.push(created);
      return created;
    });
    await expect(
      createInternalUser({ username: "nv9", displayName: "NV 9", password: "MatkhauTest9", pin: "9999", role: "SALES" }, deps),
    ).rejects.toThrow("xác minh sau khi lưu thất bại");
    expect(rows.find((x) => x.username === "nv9")).toBeUndefined();
  });

  it("hàng lưu xuống có active=false -> báo lỗi NGAY + xóa hàng", async () => {
    const { rows, deps } = makeStore();
    deps.insertUser = vi.fn(async (row) => {
      const created: InternalUserRow = { ...row, id: 100, active: false };
      rows.push(created);
      return created;
    });
    await expect(
      createInternalUser({ username: "nv10", displayName: "NV 10", password: "MatkhauTest0", pin: "0000", role: "SALES" }, deps),
    ).rejects.toThrow("xác minh sau khi lưu thất bại");
    expect(rows.find((x) => x.username === "nv10")).toBeUndefined();
  });
});

// Hành trình đầy đủ trên DB MySQL thật (local): chỉ chạy khi gọi vitest
// với TEST_DATABASE_URL trỏ localhost (vd MariaDB local ở cổng 3307).
// Không bao giờ chạy với URL từ xa: test tự chặn URL không chứa
// 127.0.0.1/localhost. Chạy: TEST_DATABASE_URL='mysql://root@127.0.0.1:3307/tiemmay_local'
// NODE_EXTRA_CA_CERTS=<ca.crt> npx vitest run tests/dang-nhap-tai-khoan-moi.test.ts
const TEST_DB_URL = process.env.TEST_DATABASE_URL || "";
const LOCAL_DB = /127\.0\.0\.1|localhost/.test(TEST_DB_URL) ? TEST_DB_URL : "";
const describeDb = LOCAL_DB ? describe : describe.skip;

describeDb("hành trình đầy đủ trên DB thật (local) — tạo -> đăng nhập -> đổi vai trò -> đăng nhập lại", () => {
  it("toàn bộ hành trình PASS", async () => {
    process.env.DATABASE_URL = LOCAL_DB;
    const { appRouter } = await import("../server/routers");
    const { getDb } = await import("../server/db");
    const { sql } = await import("drizzle-orm");
    const db = await getDb();
    expect(db).not.toBeNull();
    // Dọn sạch 2 bảng auth của DB TEST local trước khi chạy.
    await db!.execute(sql`TRUNCATE TABLE tm_internal_sessions`);
    await db!.execute(sql`TRUNCATE TABLE tm_internal_users`);
    const callerWith = (ctx: Record<string, unknown>) =>
      appRouter.createCaller({
        user: null,
        req: { protocol: "http", headers: {} },
        res: { clearCookie: () => {} },
        ...ctx,
      } as never);
    const pub = () => callerWith({});
    const asUser = (u: { id: number; username: string; displayName: string; role: "ADMIN" | "SALES" }) =>
      callerWith({ internalUser: u });
    const login = async (username: string, password: string, pin: string) => {
      try {
        const r = await pub().auth.login({ username, password, pin });
        return { ok: true as const, user: r.user };
      } catch (e) {
        return { ok: false as const, message: e instanceof Error ? e.message : String(e) };
      }
    };

    // Setup 2 tài khoản gốc (local).
    await pub().auth.setup({
      admin: { username: "demolocal", displayName: "Demo Local", password: "MatkhauLocal1", pin: "1111" },
      sales: { username: "saleslocal", displayName: "Ban Local", password: "MatkhauLocal2", pin: "2222" },
    });
    const adminLogin = await login("demolocal", "MatkhauLocal1", "1111");
    expect(adminLogin.ok).toBe(true);
    if (!adminLogin.ok) return;
    const admin = adminLogin.user;
    const adminCaller = asUser(admin);

    // Tạo SALES với mật khẩu có khoảng trắng đầu/cuối (đúng lỗi hqsale:
    // gõ lệch lúc tạo) -> đăng nhập gõ không khoảng trắng phải được.
    const t1 = await adminCaller.auth.createUser({
      username: "tlogin1", displayName: "Test Login 1",
      password: "  MatkhauTest1  ", pin: "3333", role: "SALES",
    });
    expect(t1.id).toBeGreaterThan(0);
    const l1 = await login("tlogin1", "MatkhauTest1", "3333");
    expect(l1.ok).toBe(true);
    expect(l1.ok && l1.user.role).toBe("SALES");

    // Tạo ADMIN -> đăng nhập ngay với quyền ADMIN.
    const t2 = await adminCaller.auth.createUser({
      username: "tlogin2", displayName: "Test Login 2",
      password: "MatkhauTest2", pin: "4444", role: "ADMIN",
    });
    expect(t2.id).toBeGreaterThan(0);
    const l2 = await login("tlogin2", "MatkhauTest2", "4444");
    expect(l2.ok).toBe(true);
    expect(l2.ok && l2.user.role).toBe("ADMIN");

    // Đổi vai trò SALES -> ADMIN -> đăng nhập lại phải là ADMIN; rồi về SALES.
    const ch1 = await adminCaller.auth.changeRole({ userId: t1.id, role: "ADMIN" });
    expect(ch1.role).toBe("ADMIN");
    const l1b = await login("tlogin1", "MatkhauTest1", "3333");
    expect(l1b.ok).toBe(true);
    expect(l1b.ok && l1b.user.role).toBe("ADMIN");
    const ch2 = await adminCaller.auth.changeRole({ userId: t1.id, role: "SALES" });
    expect(ch2.role).toBe("SALES");
    const l1c = await login("tlogin1", "MatkhauTest1", "3333");
    expect(l1c.ok).toBe(true);
    expect(l1c.ok && l1c.user.role).toBe("SALES");

    // Đường lỗi: sai mật khẩu / sai PIN -> báo đúng câu, không vào được.
    const w1 = await login("tlogin1", "SaiMatKhau9", "3333");
    expect(w1.ok).toBe(false);
    expect(!w1.ok && w1.message).toMatch(/không đúng/);
    const w2 = await login("tlogin1", "MatkhauTest1", "9999");
    expect(w2.ok).toBe(false);
    expect(!w2.ok && w2.message).toMatch(/không đúng/);

    // SALES gọi createUser -> 403.
    if (l1.ok) {
      await expect(
        asUser(l1.user).auth.createUser({ username: "tloginx", displayName: "X", password: "MatkhauTest9", pin: "5555", role: "SALES" }),
      ).rejects.toThrow(/Chỉ tài khoản ADMIN/);
      // switchByPin 2 chiều (chính <-> TEST) + sai PIN phải chặn.
      const s1 = await asUser(l1.user).auth.switchByPin({ username: "demolocal", pin: "1111" });
      expect(s1.user.username).toBe("demolocal");
      const s2 = await adminCaller.auth.switchByPin({ username: "tlogin1", pin: "3333" });
      expect(s2.user.username).toBe("tlogin1");
      await expect(adminCaller.auth.switchByPin({ username: "tlogin1", pin: "9999" })).rejects.toThrow(/không đúng/);
    } else {
      throw new Error("không có token TEST SALES để kiểm 403/switchByPin");
    }

    // Dọn sạch TEST.
    await adminCaller.auth.deleteUser({ userId: t1.id });
    await adminCaller.auth.deleteUser({ userId: t2.id });
    const rest = await adminCaller.auth.listUsers();
    expect(rest.map((u) => u.username)).toEqual(["demolocal", "saleslocal"]);
    await db!.execute(sql`TRUNCATE TABLE tm_internal_sessions`);
    await db!.execute(sql`TRUNCATE TABLE tm_internal_users`);
  }, 120_000);
});
