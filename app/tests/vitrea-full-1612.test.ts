import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const SHELL = read("components/windows-main-tabs.tsx");
const DASH = read("components/dashboard-web.tsx");
const HERO = read("components/windows-hero.tsx");
const MOTION = read("lib/motion.ts");
const UPDATES = read("lib/app-updates.ts");

// Checklist 35 mục demo Vitrea vs app0106 (16/12) — ký bằng số đo trong code.
describe("Vitrea full 16/12: shell", () => {
  it("#1 nền gradient 145deg + radial + swoosh, #2 padding 18/26/20/18", () => {
    for (const x of ["#101216", "#171A1F", "#0C0E11", "vitrea-glow-blue", "M-80 640 C 420 520, 760 760, 1680 420", "paddingLeft: 18", "paddingRight: 26", "paddingBottom: 20"]) expect(SHELL).toContain(x);
  });
  it("#3 brand logo gradient 30 + sub demo, #4 nav căn giữa, #5 nút 13.5/600/8x15/icon15", () => {
    for (const x of ["#BFE3FF", "Quầy sửa chữa &amp; bán lẻ", 'marginLeft: "auto"', 'marginRight: "auto"', "fontSize: 13.5", 'fontWeight: "600"', "paddingHorizontal: 15", "paddingVertical: 8", "size={15}"]) expect(SHELL).toContain(x);
    expect(SHELL).not.toContain("Quản trị viên: ADMIN · Ổn định");
  });
  it("#6 lens vệt sáng :after 45%, #8 rail full-height nút36 gap6 spacer cài đặt/kính, #10 plus gradient 36", () => {
    for (const x of ["windows-nav-lens-specular", 'height: "45%"', 'alignSelf: "stretch"', "railSpacer", "windows-rail-settings", "windows-rail-glass", "windows-rail-search", "#9FD2FF", "#5AA9F5", "width: 36, height: 36"]) expect(SHELL).toContain(x);
  });
  it("#28 sửa lag 16/12: bỏ leave chờ/blur, bấm là lens+nội dung đi ngay, #33 ngưỡng <=1500", () => {
    for (const x of ["leaveWaitMs", "leaveBlurPx", "enterBlurPx"]) expect(MOTION).not.toContain(x);
    expect(SHELL).not.toContain("leaveWaitMs");
    expect(SHELL).toContain("moveLensTo(targetIndex)");
    expect(SHELL).toContain("shellLensState");
    expect(SHELL).toContain("width <= 1500");
    expect(DASH).toContain("width <= 1500");
    expect(HERO).toContain("width <= 1500");
  });
});

describe("Vitrea full 16/12: dashboard + hero", () => {
  it("#11 h1 40/750, #12 KPI 21 gap38, #13 card radius22 gradient blur18 specular, #15 bigmoney 34, #19 side 32, #20 bars 86/58", () => {
    for (const x of ["fontSize: 40", 'fontWeight: "750"', "fontSize: 21", "gap: 38", "borderRadius: 22", "linear-gradient(160deg, rgba(255,255,255,0.075)", "fontSize: 34", "fontSize: 32", "width: 86", "width: 58"]) expect(DASH).toContain(x);
    // Sửa lag đợt 2 16/12: bỏ hẳn backdrop blur mọi nơi Windows (vẽ lại
    // vùng lớn mỗi frame khi lens trượt/cuộn trên Electron GPU yếu).
    expect(DASH).not.toContain("backdropFilter");
    expect(HERO).not.toContain("backdropFilter");
    expect(SHELL).not.toContain("backdropFilter");
    expect(SHELL).toContain("radial-gradient(420px 180px");
    expect(DASH).toContain("vitrea-card");
  });
  it("#17 chart 900x260 fill .34 dashed 5/6, #23 qcard radius18 minH138/126, #26 màu 6 thẻ đúng hex", () => {
    for (const x of ["const W = 900", "const H = 260", "stopOpacity={0.34}", 'strokeDasharray="5 6"', "borderRadius: 18", "minHeight: 138", "compact ? 126 : 138",
      "#33506E|#22384F", "#2E5C46|#1F4433", "#6E5633|#4F3D22", "#6E3A3A|#4F2828", "#2C5C4A|#1E4436", "#4B5563|#333A44"]) expect(DASH).toContain(x);
  });
  it("#34 hero 6 tab ngoài Dashboard, số thật, không số mẫu", () => {
    for (const tab of ["giaodich", "kho", "khach", "suachua", "saoluu", "taikhoan"]) expect(HERO).toContain(`"${tab}"`);
    for (const x of ["computeOperatingFlowSummary", "dash.cashCollectedNet", "dash.stockValue", "dash.debtTotal", "summarizeOrderPayment", "TICKET_STATUS_LABELS", "windows-hero-"]) expect(HERO).toContain(x);
    for (const fake of ["24.680.000", "18.450.000", "Khách A", "128 món mẫu"]) expect(HERO).not.toContain(fake);
    // Hero chỉ web rộng + ADMIN (SALES/Android giữ nguyên).
    expect(HERO).toContain('Platform.OS !== "web" || width < 700 || !roleLoaded || !isAdmin');
    const screens: Array<[string, string]> = [
      ["app/(tabs)/transactions.tsx", "giaodich"], ["app/(tabs)/inventory.tsx", "kho"],
      ["app/(tabs)/customers.tsx", "khach"], ["app/(tabs)/repairs.tsx", "suachua"],
      ["app/(tabs)/backup.tsx", "saoluu"], ["app/(tabs)/accounts.tsx", "taikhoan"],
    ];
    for (const [file, tab] of screens) expect(read(file)).toContain(`<WindowsHero tab="${tab}" />`);
  });
  it("không native module mới trong diff Windows", () => {
    for (const src of [SHELL, DASH, HERO]) {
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
  it("chart co khi cửa sổ thấp, title compact lineHeight 36, testID đo KPI/title", () => {
    for (const src of [DASH, HERO]) {
      expect(src).toContain("winH <= 960 ? 118 : 208");
      expect(src).toContain('testID="windows-hero-title"');
      expect(src).toContain('testID="windows-hero-kpis"');
      expect(src).toContain("fontSize: 34, lineHeight: 36");
    }
    expect(DASH).toContain('testID="windows-hero-dashboard"');
    expect(DASH).toContain("height={chartH}");
    expect(HERO).toContain("height={chartH}");
  });
  it("hero 6 tab cùng lề trái, Sao lưu/Tài khoản không bị maxWidth 1180 bóp", () => {
    for (const f of ["app/(tabs)/transactions.tsx", "app/(tabs)/inventory.tsx", "app/(tabs)/customers.tsx", "app/(tabs)/repairs.tsx", "app/(tabs)/backup.tsx", "app/(tabs)/accounts.tsx"]) {
      expect(read(f)).toContain("paddingHorizontal: 4, paddingTop: 2");
      expect(read(f)).not.toContain("maxWidth: 1180");
    }
  });
});
