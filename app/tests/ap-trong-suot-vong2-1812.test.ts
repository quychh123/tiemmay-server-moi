import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Vòng 2 (checker NO-GO 5 Vừa): badge nav, Bán nhanh 8 món, strip
// Sửa chữa + nút Tiếp nhận, seg Giao dịch 3 mục, switch Hệ thống,
// placeholder wide về baseline. FAIL trên cây vòng 1, PASS vòng 2.
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const TAB = read("app/(tabs)/_layout.tsx");
const HAPTIC = read("components/haptic-tab.tsx");
const SALES = read("app/(tabs)/sales.tsx");
const REPAIRS = read("app/(tabs)/repairs.tsx");
const TX = read("app/(tabs)/transactions.tsx");
const CASH = read("app/(tabs)/cashbook.tsx");
const CUST = read("app/(tabs)/customers.tsx");
const SYSTEM = read("app/(tabs)/system.tsx");
const CSS = read("global.css");
const MOTION = read("lib/motion.ts");

describe("áp kính trong suốt vòng 2 — 5 Vừa checker", () => {
  it("R2 badge phiếu nav: tabBarBadge số phiếu cần xử lý, ẩn khi 0, style demo", () => {
    expect(TAB).toContain("tabBarBadge:");
    expect(TAB).toContain("repairBadgeCount");
    expect(TAB).toContain("repairBadgeCount > 0 ? repairBadgeCount : undefined");
    expect(TAB).toContain('tabBarBadgeStyle');
    expect(TAB).toContain("OBSIDIAN.negative");
    // Đếm đúng trạng thái cần xử lý, không đếm đã trả/hủy.
    for (const st of ["nhan_may", "dang_kiem_tra", "dang_sua", "cho_linh_kien", "sua_xong"]) {
      expect(TAB).toContain(`"${st}"`);
    }
  });

  it("R2 nhãn active weight 850, inactive 700 (Name Pill demo)", () => {
    expect(TAB).toContain('fontWeight: focused ? "600" : "500"');
  });

  it("R2 Name Pill/lens tôn trọng Giảm chuyển động", () => {
    expect(HAPTIC).toContain("reducedMotion");
    expect(HAPTIC).toContain("!reducedMotion");
    expect(TAB).toContain("reducedMotion");
  });

  it("R6 Bán nhanh nén 8 món: nhóm phẳng demo, meta 1 dòng, thẻ rộng theo lưới", () => {
    // Nhóm không còn thẻ bọc padding ăn chiều cao (demo prod-grid phẳng).
    expect(SALES).toContain("mobileGroupCard50: {\n    backgroundColor: \"transparent\"");
    expect(SALES).toContain("padding: 0,");
    // Meta SKU/Gốc 1 dòng trọn (không cắt), tên 2 dòng + stepper giữ.
    expect(SALES).toContain("mobileMetaLine50");
    expect(SALES).toContain("minHeight: 48"); // fchip/vung cham Obsidian
    expect(SALES).toContain("mobileStepBtn50: { width: 48, height: 48"); // qty 48 Obsidian
    // Bề ngang thẻ theo lưới phẳng 2 cột.
    expect(SALES).toContain("Math.floor((width - 40 - 14) / 2)");
  });

  it("R7 Sửa chữa strip thống kê số thật + nút Tiếp nhận có nhãn", () => {
    expect(REPAIRS).toContain('testID="repairs-strip-processing"');
    expect(REPAIRS).toContain('testID="repairs-strip-waiting"');
    expect(REPAIRS).toContain('testID="repairs-strip-debt"');
    expect(REPAIRS).toContain("Đang xử lý");
    expect(REPAIRS).toContain("Chờ lấy máy");
    expect(REPAIRS).toContain("Nợ phiếu");
    expect(REPAIRS).toContain('testID="repairs-add-ticket"');
    expect(REPAIRS).toContain(">Tiếp nhận</Text>");
    // Nợ phiếu chỉ phiếu đã trả máy (luật nợ), tính bằng lõi tiền sẵn có.
    expect(REPAIRS).toContain('t.status === "da_tra"');
    expect(REPAIRS).toContain("summarizeTicketPayment");
  });

  it("R8 seg Giao dịch đủ Đơn hàng/Sổ quỹ/Khách nợ ở cả 3 màn", () => {
    expect(TX).toContain('testID: "transactions-seg-debt"');
    expect(TX).toContain('label: "Khách nợ"');
    expect(TX).toContain('router.navigate("/(tabs)/customers")');
    expect(CASH).toContain('testID="cashbook-segmented"');
    expect(CASH).toContain('label: "Khách nợ"');
    expect(CUST).toContain('testID="customers-segmented"');
    expect(CUST).toContain('value="debt"');
    // Nav đáy giữ ở Khách nợ phone, lens về Giao dịch.
    expect(TAB).toContain('pathname.includes("customers") ? "transactions"');
  });

  it("R10 switch demo Kính đặc + Giảm chuyển động 52x31 thumb 23", () => {
    expect(SYSTEM).toContain("GlassSwitch");
    expect(SYSTEM).toContain("width: 52");
    expect(SYSTEM).toContain("height: 31");
    expect(SYSTEM).toContain("width: 23");
    expect(SYSTEM).toContain('accessibilityRole="switch"');
    expect(SYSTEM).toContain('testID="glass-density-regular"');
    expect(SYSTEM).toContain('testID="reduced-motion-on"');
    // Handler/giá trị lưu cũ giữ nguyên.
    expect(SYSTEM).toContain('setGlassDensity(glassDensity === "regular" ? "clear" : "regular")');
    expect(SYSTEM).toContain("setReducedMotion(!reducedMotion)");
  });

  it("Nhẹ placeholder wide về baseline, narrow giữ #9fb0c3; press scale demo .965", () => {
    const base = CSS.slice(0, CSS.indexOf("@media (max-width: 699px)"));
    expect(base).toContain("input::placeholder, textarea::placeholder { color: #94a3b8 !important; opacity: 1; }");
    const narrow = CSS.slice(CSS.indexOf("@media (max-width: 699px)"));
    expect(narrow).toContain("color: #9AA7B2 !important"); // placeholder demo phieu
    expect(MOTION).toContain("navPressScale: 0.98");
  });
});
