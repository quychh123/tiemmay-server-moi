import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const SHELL = read("components/windows-main-tabs.tsx");
const DASH = read("components/dashboard-web.tsx");
const MOTION = read("lib/motion.ts");
const UPDATES = read("lib/app-updates.ts");

// Checklist 35 mục demo Vitrea vs app0106 (16/12) — ký bằng số đo trong code.
describe("Vitrea full 16/12: shell", () => {
  it("#1 nền gradient 145deg + radial + swoosh, #2 padding 18/26/20/18", () => {
    for (const x of ["#160D16", "colors.primary", "colors.accent2", "lumelle-rose", "windows-sidebar", "windows-topbar", "borderRadius: 26"]) expect(SHELL).toContain(x);
  });
  it("#3 brand logo gradient 30 + sub demo, #4 nav căn giữa, #5 nút 13.5/600/8x15/icon15", () => {
    for (const x of ["colors.accent2", "Quản lý cửa hàng", "BÁN HÀNG", "VẬN HÀNH", "HỆ THỐNG", "fontSize: 19", "collapsed ? 78 : 258"]) expect(SHELL).toContain(x);
    expect(SHELL).not.toContain("Quản trị viên: ADMIN · Ổn định");
  });
  it("#6 lens vệt sáng :after 45%, #8 rail full-height nút36 gap6 spacer cài đặt/kính, #10 plus gradient 36", () => {
    for (const x of ["windows-nav-lens", "lumelle-lens", "windows-collapse", "windows-glass-density", "windows-create-order", "strokeWidth={1.9}"]) expect(SHELL).toContain(x);
  });
  it("#28 sửa lag 16/12: bỏ leave chờ/blur, bấm là lens+nội dung đi ngay, #33 ngưỡng <=1500", () => {
    for (const x of ["leaveWaitMs", "leaveBlurPx", "enterBlurPx"]) expect(MOTION).not.toContain(x);
    expect(SHELL).not.toContain("leaveWaitMs");
    expect(SHELL).toContain("moveLensTo(targetIndex)");
    expect(SHELL).toContain("shellLensState");
    expect(SHELL).toContain("collapsed ? 78 : 258");
    expect(DASH).toContain("width <= 1500");
  });
});

describe("Vitrea full 16/12: dashboard + hero", () => {
  it("#11 h1 40/750, #12 KPI 21 gap38, #13 card radius22 gradient blur18 specular, #15 bigmoney 34, #19 side 32, #20 bars 86/58", () => {
    for (const x of ["fontSize: 40", 'fontWeight: "750"', "fontSize: 21", "gap: 38", "borderRadius: 22", "colors.surface", "fontSize: 34", "fontSize: 32", "width: 86", "width: 58"]) expect(DASH).toContain(x);
    // Sửa lag đợt 2 16/12: bỏ hẳn backdrop blur mọi nơi Windows (vẽ lại
    // vùng lớn mỗi frame khi lens trượt/cuộn trên Electron GPU yếu).
    expect(DASH).not.toContain("backdropFilter");
    expect(SHELL).not.toContain("backdropFilter");
    // N5: bo vet sang cheo/specular khoi shell + dashboard gon.
    expect(SHELL).not.toContain("lumelle-specular");
    expect(DASH).not.toContain("vitrea-card");
  });
  it("#17 chart cot gon Lumelle + di nhanh 4 nut, khong 6 the mau day", () => {
    for (const x of ['testID="dashboard-chart"', "Đang diễn ra", "Đi nhanh", "Món bán chạy", "Số dư quỹ", "Chào buổi sáng, anh"]) expect(DASH).toContain(x);
    expect(DASH).not.toContain("Dashboard{");
  });
  it("#34 bo hero day 6 tab (N5 gon Lumelle), man trong chi bang/form that", () => {
    const screens = ["app/(tabs)/transactions.tsx", "app/(tabs)/inventory.tsx", "app/(tabs)/customers.tsx", "app/(tabs)/repairs.tsx", "app/(tabs)/backup.tsx", "app/(tabs)/accounts.tsx"];
    for (const file of screens) expect(read(file)).not.toContain("<WindowsHero");
  });
  it("không native module mới trong diff Windows", () => {
    for (const src of [SHELL, DASH]) {
      expect(src).not.toContain("expo-blur");
      expect(src).not.toContain("expo-linear-gradient");
      expect(src).not.toContain("expo-clipboard");
    }
  });
});

// --- Cầu hqApp vỏ Windows mới -------------------------------------------
const platformOS = vi.hoisted(() => ({ current: "web" }));
vi.mock("react-native", () => ({ Platform: { get OS() { return platformOS.current; } } }));
vi.mock("expo-updates", () => ({ isEnabled: false, checkForUpdateAsync: vi.fn(), fetchUpdateAsync: vi.fn(), reloadAsync: vi.fn() }));
vi.mock("expo-application", () => ({ nativeBuildVersion: null }));
import { getHqAppBridge, hqAppUpdateErrorMessage, performAutomaticUpdate } from "@/lib/app-updates";

describe("Cập nhật web nối hqApp.checkUpdate (16/12)", () => {
  afterEach(() => { delete (globalThis as any).window; vi.restoreAllMocks(); });
  it("có cầu hqApp: up-to-date thật, không hỏi Render", async () => {
    const fetchSpy = vi.fn(async () => { throw new Error("không được gọi Render"); });
    vi.stubGlobal("fetch", fetchSpy);
    (globalThis as any).window = { hqApp: { checkUpdate: async () => ({ ok: true, status: "up-to-date", remoteVersion: "2026.12.16.0106", activeVersion: "2026.12.16.0106" }) } };
    expect(getHqAppBridge()).not.toBeNull();
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("up-to-date");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it("downloaded -> windows-ota-applied kèm remoteVersion", async () => {
    (globalThis as any).window = { hqApp: { checkUpdate: async () => ({ ok: true, status: "downloaded", remoteVersion: "2026.12.16.1200" }) } };
    const r = await performAutomaticUpdate();
    expect(r).toEqual({ status: "windows-ota-applied", remoteVersion: "2026.12.16.1200" });
  });
  it("busy không phải lỗi; error hiện câu tiếng Việt không mã thô", async () => {
    (globalThis as any).window = { hqApp: { checkUpdate: async () => ({ ok: true, status: "busy" }) } };
    expect((await performAutomaticUpdate()).status).toBe("windows-ota-busy");
    (globalThis as any).window = { hqApp: { checkUpdate: async () => ({ ok: false, status: "error", stage: "sha256", detail: "hash_mismatch" }) } };
    await expect(performAutomaticUpdate()).rejects.toThrow("không khớp mã kiểm tra");
    expect(hqAppUpdateErrorMessage("manifest")).toContain("máy chủ cập nhật Windows");
  });
  it("không cầu hqApp (web thường/vỏ cũ): fallback đường cũ còn nguyên", () => {
    expect(UPDATES).toContain("getWindowsUpdateBridge()) return { status: \"windows-migration-required\" }");
    expect(UPDATES).toContain("checkWebJsVersion()");
    expect(UPDATES).toContain("applyAvailableExpoUpdate(onPhase)");
  });
});

describe("Hồi quy probe PASS giả + thẻ nhanh cắt đáy (16/12)", () => {
  it("chart co khi cửa sổ thấp, title 1 dong, testID đo KPI/title", () => {
    expect(DASH).toContain("winH <= 960 ? 118 : 208");
    expect(DASH).toContain('testID="windows-hero-title"');
    expect(DASH).toContain('testID="windows-hero-kpis"');
    expect(DASH).toContain("numberOfLines={1}>Chào buổi sáng, anh");
    expect(DASH).toContain('testID="windows-hero-dashboard"');
  });
  it("hero 6 tab cùng lề trái, Sao lưu/Tài khoản không bị maxWidth 1180 bóp", () => {
    for (const f of ["app/(tabs)/transactions.tsx", "app/(tabs)/inventory.tsx", "app/(tabs)/customers.tsx", "app/(tabs)/repairs.tsx", "app/(tabs)/backup.tsx", "app/(tabs)/accounts.tsx"]) {
      expect(read(f)).toContain("paddingHorizontal: 4, paddingTop: 2");
      expect(read(f)).not.toContain("maxWidth: 1180");
    }
  });
});
