import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
// Vong sua sau checker NO-GO 16/12: N2-N6.
describe("Trang Lumelle vong 2 (checker NO-GO)", () => {
  it("N3 gio trang .97 demo, sheet+footer toi .97 chu sang doc ro (ao toi 17/12)", () => {
    const s = read("app/(tabs)/sales.tsx");
    expect(s).not.toContain("rgba(17,22,34");
    expect(s).not.toContain("rgba(24,31,46");
    expect(s).toContain('mobileCartBar50');
    expect(s).toContain('backgroundColor: "rgba(255,255,255,0.14)"');
    expect(s).not.toContain('backgroundColor: "rgba(255,255,255,0.92)"');
    expect(s).toContain('backgroundColor: "rgba(13,20,33,0.97)"');
  });
  it("N2 Tong quan gon demo: hero Da thu giu rong, KPI demo, chart cot, di nhanh 4, khong Dang mo", () => {
    const s = read("components/dashboard-android.tsx");
    for (const x of ["ĐÃ THU · GIỮ RÒNG", "DOANH THU THỰC HIỆN", "CÒN NỢ · TOÀN THỜI GIAN", "PHIẾU ĐANG SỬA", "ĐƠN HÔM NAY", "Thu 7 ngày gần nhất", "Việc cần làm", "Bán chạy nhất", "barPill"]) expect(s).toContain(x);
    expect(s).not.toContain("Đang mở");
    expect(read("app/(tabs)/_layout.tsx")).not.toContain("<AndroidPeriodBar />");
    expect(read("components/android-shell.tsx")).not.toContain("android-chip-khach-no");
  });
  it("N4 viewport dung tren nav pill (marginBottom) cac man phone", () => {
    for (const f of ["components/dashboard-android.tsx", "app/(tabs)/repairs.tsx", "app/(tabs)/transactions.tsx", "app/(tabs)/inventory.tsx", "app/(tabs)/cashbook.tsx", "app/(tabs)/orders.tsx"])
      expect(read(f)).toContain("marginBottom: contentBottomPadding(bottomInset) - 12");
  });
  it("N5 Windows gon: bo thanh auth tren cung, avatar menu, search rong, shell SALES, khong vet cheo", () => {
    expect(read("components/internal-auth-gate.tsx")).not.toContain("Đổi tài khoản</Text></Pressable><Pressable");
    const shell = read("components/windows-main-tabs.tsx");
    for (const x of ["windows-avatar-menu", "windows-search-wide", "visibleGroups", 'x2="0" y2="1"']) expect(shell).toContain(x);
    expect(shell).not.toContain("lumelle-specular");
  });
  it("N6 SALES khong lo Goc: UI gate showCost + backend cost 0", () => {
    expect(read("app/(tabs)/repairs.tsx")).toContain("showCost ? `Gốc");
    const store = read("server/tiemmay-store.ts");
    expect(store).toContain("parts: (t.parts ?? []).map((x) => ({ ...x, cost: 0 }))");
    expect(store).not.toContain('p.kind === "pin" || p.kind === "linh_kien" ? p.cost');
  });
  it("icon Android SVG stroke demo, khong native module moi", () => {
    const s = read("components/android-nav-icon.tsx");
    expect(s).toContain("react-native-svg");
    expect(s).toContain("strokeWidth={1.9}");
    expect(read("app/(tabs)/_layout.tsx")).toContain("AndroidNavIcon");
  });
});
