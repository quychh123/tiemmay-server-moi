// Màn khởi tạo tài khoản demo bị kẹt (11/12, batch tao-tk-demo-1112).
//
// (1) Gate kẹt ở setup: useEffect cũ chỉ chuyển 1 CHIỀU sang setup khi
//     setupStatus lần đầu lỗi (máy chủ Render ngủ -> configured:false +
//     unavailable:true), không bao giờ về login khi status thành
//     configured:true. Hàm thuần nextAuthGateMode (mới) bám status CẢ 2
//     CHIỀU; test (i)+(ii) kiểm đúng kịch bản kẹt đó.
// (2) Router auth.setup map MỌI lỗi thành câu DB/migration, trong khi lỗi
//     thật trên máy chủ đã có tài khoản là "already configured" — test (iii)
//     kiểm câu tiếng Việt đúng sự thật, test (iii-b) giữ câu migration cho
//     lỗi DB thật.
// (iv) Hồi quy: máy chủ mới 0 tài khoản -> setup vẫn tạo được 2 tài khoản.
//
// Đối chứng âm: file này FAIL trên code cũ — hàm nextAuthGateMode chưa tồn
// tại (import undefined -> TypeError ở mọi test (i)/(ii)) và test (iii) nhận
// câu DB/migration thay vì câu "đã có tài khoản"; test (iv) + (iii-b) PASS
// cả trên code cũ (hành vi đã đúng, giữ làm lưới hồi quy).
// Dữ liệu GIẢ hoàn toàn (demo.admin/demo.sale, mật khẩu/PIN giả) — không
// tên/SĐT/IMEI/tài khoản thật, không chạm DB thật: createInitialInternalUsers
// được mock (y mẫu migrate-legacy-router.test.ts), gate chỉ import hàm
// thuần (mock mọi import UI/hook, y mẫu an-no-phu-kien-1112.test.ts).
import { describe, expect, it, vi } from "vitest";

// Màn React Native — mock mọi import UI/hook, chỉ giữ hàm thuần cần kiểm.
vi.mock("react-native", () => ({
  ActivityIndicator: () => null,
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  Platform: { OS: "android", select: (spec: Record<string, unknown>) => spec.android ?? spec.default },
  Pressable: () => null,
  ScrollView: () => null,
  Text: () => null,
  TextInput: () => null,
  View: () => null,
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("@/lib/trpc", () => ({ trpc: {} }));
vi.mock("@/lib/store-provider", () => ({ useStore: () => ({}) }));
// Ticket 03: gate import "@/lib/server-select" -> "@/constants/oauth" ->
// expo-linking / expo-constants thật (kéo expo-modules-core, cần __DEV__
// toàn cục, không có trong vitest node) nên mock tối thiểu 2 package này
// (y mẫu chon-may-chu-demo-1112.test.ts); chỉ để nạp được module, không
// đổi hành vi kiểm.
vi.mock("expo-linking", () => ({
  createURL: (path: string) => `manus://test${path}`,
  canOpenURL: async () => true,
  openURL: async () => {},
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: undefined } }));
vi.mock("@/lib/_core/auth", () => ({}));
vi.mock("@/hooks/use-colors", () => ({ useColors: () => ({}) }));
vi.mock("@/lib/account-switch", () => ({}));

// Router auth.setup — mock createInitialInternalUsers thật (không DB).
vi.mock("../server/internal-auth", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../server/internal-auth")>();
  return { ...orig, createInitialInternalUsers: vi.fn() };
});

import { nextAuthGateMode } from "../components/internal-auth-gate";
import { createInitialInternalUsers } from "../server/internal-auth";
import { appRouter } from "../server/routers";
import type { TrpcContext } from "../server/_core/context";

const setupMock = createInitialInternalUsers as unknown as ReturnType<typeof vi.fn>;

function publicCaller() {
  const ctx: TrpcContext = {
    user: null,
    internalUser: null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
  return appRouter.createCaller(ctx);
}

// Tài khoản GIẢ cho máy chủ mới 0 tài khoản (ca iv) — không phải tài khoản thật.
const ADMIN_GIA = { username: "demo.admin", displayName: "Quản trị demo", password: "matkhau123", pin: "1234" };
const SALES_GIA = { username: "demo.sale", displayName: "Bán hàng demo", password: "matkhau456", pin: "5678" };

describe("nextAuthGateMode — mode bám theo setupStatus cả 2 chiều", () => {
  it("(i) configured:true -> về login kể cả khi mode đang kẹt ở setup", () => {
    expect(nextAuthGateMode("setup", { configured: true, unavailable: false })).toBe("login");
    expect(nextAuthGateMode("login", { configured: true, unavailable: false })).toBe("login");
  });

  it("(i) chuỗi kẹt đầy đủ: mở app lúc máy chủ ngủ -> ở login, tỉnh lại đã có tài khoản -> vẫn login", () => {
    let mode = nextAuthGateMode("login", { configured: false, unavailable: true });
    expect(mode).toBe("login");
    mode = nextAuthGateMode(mode, { configured: true, unavailable: false });
    expect(mode).toBe("login");
  });

  it("(ii) unavailable:true -> ở lại mode hiện tại, không nhảy sang setup vì 1 lỗi nhất thời", () => {
    expect(nextAuthGateMode("login", { configured: false, unavailable: true })).toBe("login");
    // Đang ở setup hợp lệ (máy chủ mới) mà 1 lần refetch lỗi -> vẫn ở setup.
    expect(nextAuthGateMode("setup", { configured: false, unavailable: true })).toBe("setup");
  });

  it("máy chủ mới 0 tài khoản (query thành công, configured:false) -> sang setup", () => {
    expect(nextAuthGateMode("login", { configured: false, unavailable: false })).toBe("setup");
  });

  it("chưa có status (đang loading) -> giữ nguyên mode", () => {
    expect(nextAuthGateMode("login", undefined)).toBe("login");
    expect(nextAuthGateMode("setup", undefined)).toBe("setup");
  });

  it("đang chuyển tài khoản cũ (migrate) -> giữ nguyên, không bị refetch đá khỏi form", () => {
    expect(nextAuthGateMode("migrate", { configured: true, unavailable: false })).toBe("migrate");
    expect(nextAuthGateMode("migrate", { configured: false, unavailable: false })).toBe("migrate");
  });
});

describe("router auth.setup — phân biệt 'đã có tài khoản' với lỗi DB thật", () => {
  it("(iii) đã có tài khoản -> đúng câu 'Tài khoản đã được tạo rồi...', KHÔNG câu DB/migration", async () => {
    setupMock.mockRejectedValueOnce(new Error("Internal authentication is already configured"));
    const before = setupMock.mock.calls.length;
    const caller = publicCaller();
    let message = "";
    let code = "";
    try {
      await caller.auth.setup({ admin: ADMIN_GIA, sales: SALES_GIA });
    } catch (e) {
      message = (e as Error).message;
      code = (e as { code?: string }).code ?? "";
    }
    expect(setupMock.mock.calls.length).toBe(before + 1);
    expect(code).toBe("CONFLICT");
    expect(message).toBe("Tài khoản đã được tạo rồi. Bấm 'Đã có tài khoản, đăng nhập'.");
    expect(message).not.toContain("Cơ sở dữ liệu");
    expect(message).not.toContain("migration");
  });

  it("(iii-b) lỗi DB thật -> vẫn giữ câu migration", async () => {
    setupMock.mockRejectedValueOnce(new Error("Database is not configured"));
    const caller = publicCaller();
    await expect(caller.auth.setup({ admin: ADMIN_GIA, sales: SALES_GIA })).rejects.toThrow(
      "Cơ sở dữ liệu chưa sẵn sàng. Vui lòng chạy migration auth trên máy chủ.",
    );
  });

  it("(iv) hồi quy: máy chủ mới 0 tài khoản -> tạo được 2 tài khoản demo.admin (ADMIN) + demo.sale (SALES)", async () => {
    setupMock.mockClear();
    setupMock.mockResolvedValueOnce(undefined);
    const caller = publicCaller();
    await expect(caller.auth.setup({ admin: ADMIN_GIA, sales: SALES_GIA })).resolves.toEqual({ success: true });
    expect(setupMock).toHaveBeenCalledTimes(1);
    expect(setupMock).toHaveBeenCalledWith([
      { ...ADMIN_GIA, role: "ADMIN" },
      { ...SALES_GIA, role: "SALES" },
    ]);
  });
});
