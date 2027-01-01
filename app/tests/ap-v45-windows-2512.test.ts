import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WIN_MOTION } from "@/lib/motion";

const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");
const SHELL = read("components/windows-main-tabs.tsx");
const THEME = read("lib/theme-provider.tsx");
const DASH = read("components/dashboard-web.tsx");
const SYSTEM = read("app/(tabs)/system.tsx");
const SALES = read("app/(tabs)/sales.tsx");
const UPDATES = read("lib/app-updates.ts");
const GATE = read("components/internal-auth-gate.tsx");
const REPAIRS = read("app/(tabs)/repairs.tsx");
const CONTEXT = read("lib/theme-context.ts");
const LAYOUT = read("app/_layout.tsx");

describe("Áp V45 Windows 25/12, Android giữ nguyên", () => {
  it("token V45 tối cố định nhánh !isPhone, phone Taper nguyên", () => {
    for (const x of ['background: "#0E0F13"', 'surface: "#1E1F27"', 'primary: "#A31D7E"', 'accent2: "#F2760A"', 'foreground: "#F5F5F7"'])
      expect(THEME).toContain(x);
    expect(THEME).not.toContain("#160D16");
    expect(THEME).not.toContain("#FFF4EC");
    // Nhánh phone Taper không đổi.
    expect(THEME).toContain('primary: "#0A7AFF"');
    expect(THEME).toContain("#9EC6F8");
  });
  it("shell rail 62 nở 210 + dock + topbar V45, xóa Lumelle", () => {
    for (const x of ["windows-sidebar", "windows-dock", "windows-dock-indicator", "windows-topbar",
      "windows-screen-title", "windows-create-ticket", "Chủ tiệm", "marginLeft: 62"])
      expect(SHELL).toContain(x);
    expect(SHELL).not.toContain("windows-collapse");
    expect(SHELL).not.toContain("windows-glass-density");
    expect(SHELL).not.toContain("160D16");
  });
  it("motion V45 ~0,75s: rail/panel/dock/count/chart, reduced tắt", () => {
    expect(WIN_MOTION.sidebarMs).toBe(340);
    expect(WIN_MOTION.panelMs).toBe(620);
    expect(WIN_MOTION.lensMs).toBe(550);
    expect(WIN_MOTION.countMs).toBe(750);
    expect(SHELL).toContain("reduced");
  });
  it("dashboard lưới V45 số thật, không số mẫu demo", () => {
    for (const x of ["Đã thu theo tháng làm việc", "Lời theo tháng làm việc", "Phiếu đang sửa", "Việc cần làm",
      "Còn nợ", "Tồn kho sắp hết", "Báo cáo kỳ này", "dashboard-cash-collected", "dashboard-debt"])
      expect(DASH).toContain(x);
    expect(DASH).not.toContain("128.450.000");
    expect(DASH).not.toContain("Chào buổi sáng");
  });
  it("hệ thống bỏ Tối/Sáng/màu nhấn/kính Windows, giữ motion + stamp Windows riêng", () => {
    expect(SYSTEM).toContain("Giảm chuyển động");
    expect(SYSTEM).not.toContain("win-theme-light");
    expect(SYSTEM).not.toContain("win-accent-custom-a");
    expect(SYSTEM).toContain("version.json");
  });
  it("vòng 2 PIN Windows pin-box demo gate wide, phone giữ nguyên", () => {
    for (const x of ["windows-pin-box", "windows-pin-pad", "borderRadius: 28", "width: 340",
      "paddingVertical: 34", "height: 58", "borderRadius: 999"])
      expect(GATE).toContain(x);
    // Pad tròn chỉ nhánh wide; phone pad cũ (testID pin-key, cao 64) giữ.
    expect(GATE).toContain("isPhone ?");
    expect(GATE).toContain("pin-key-");
    expect(GATE).toContain("height: 64");
    expect(GATE).not.toContain("PIN mẫu");
  });
  it("vòng 2 Sửa chữa Windows pipeline 4 cột, giữ nút/luật phiếu", () => {
    for (const x of ["windows-repairs-pipeline", "Mới nhận", "Đang sửa",
      "Sửa xong · chờ lấy", "Đã trả máy", "pipe-col-"])
      expect(REPAIRS).toContain(x);
    // Mọi nút/luật cũ còn: sửa/chuyển/trả máy vào giỏ/thu/hủy/xóa/tìm mọi kỳ.
    for (const x of ["Sửa phiếu / Linh kiện", "Chuyển →", "Trả máy & kết sổ",
      "returnTicketId", "Khách trả trước", "Hủy phiếu", "Xóa phiếu",
      "filterRepairTickets", "Thu nốt nợ ở Đơn hàng"])
      expect(REPAIRS).toContain(x);
    // Sidebar Hôm nay cũ bỏ khỏi wide (không nồi thập cẩm).
    expect(REPAIRS).not.toContain('width: 340, flexShrink: 0');
  });
  it("vòng 2 xóa hẳn Lumelle winTheme/accent khỏi context/provider/layout", () => {
    for (const src of [CONTEXT, THEME, LAYOUT])
      for (const x of ["winTheme", "setWinTheme", "LUMELLE_ACCENTS", "LumelleAccent",
        "WinTheme", "tiemmay-win-theme", "tiemmay-win-accent", "winLight"])
        expect(src).not.toContain(x);
  });
  it("vòng 2 donut tâm có số + Bán nhanh Windows giữ chip Linh kiện/Điện thoại", () => {
    expect(DASH).toContain("dashboard-donut-center");
    expect(SALES).toContain('{ key: "linh_kien", label: "Linh kiện" }');
    expect(SALES).toContain('{ key: "may", label: "Điện thoại" }');
  });
  it("vòng 2 version.json nhiều đường dẫn Electron/SPA + kiểm định dạng stamp", () => {
    expect(SYSTEM).toContain("versionJsonCandidates");
    expect(SYSTEM).toContain("jsVersion");
    expect(SYSTEM).toMatch(/\\d\{4\}/);
  });
  it("vòng 3 đếm phiếu chưa trả dùng da_tra thật, cntNew/cntFixing khớp pipeline", () => {
    // Status thật là da_tra; "returned" không tồn tại nên lọc cũ đếm cả
    // phiếu đã trả (Dashboard/badge 143 thay vì 81, lệch pipeline).
    expect(DASH).not.toContain('"returned"');
    expect(SHELL).not.toContain('"returned"');
    expect(DASH).toContain('!["da_tra", "cancelled"].includes(t.status)');
    expect(SHELL).toContain('t.status !== "cancelled" && t.status !== "da_tra"');
    // dang_kiem_tra xếp Đang sửa như pipeline, không vào Mới nhận.
    expect(DASH).toContain('["nhan_may"].includes(t.status)');
    expect(DASH).toContain('["dang_kiem_tra", "cho_linh_kien", "dang_sua"].includes(t.status)');
    expect(REPAIRS).toContain('statuses: ["dang_kiem_tra", "cho_linh_kien", "dang_sua"]');
  });
  it("Bán nhanh Tiền mặt sáng sẵn cả Windows, stamp Android giữ 1249", () => {
    expect(SALES).toContain('useState<PaymentMethod | null>("tien_mat")');
    expect(UPDATES).toContain('APP_CODE_VERSION = "2027.01.01.1834"');
  });
});
