import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

// Builder vong 2 (25/12): sua FULL NO-GO checker + ghost form phieu Android
// (video anh gui: ban phim mo sheet co con header + thanh Luu giua man).
describe("Sot cu vong 2 + ghost form phieu Android", () => {
  it("Android: KAV khong tru ban phim 2 lan, sheet khong can giua", () => {
    for (const f of ["app/(tabs)/repairs.tsx", "app/(tabs)/sales.tsx"]) {
      const s = read(f);
      // behavior="height" tren Android + adjustResize = tru 2 lan -> ghost.
      expect(s, f).not.toContain('Platform.OS === "ios" ? "padding" : "height"');
      expect(s, f).toContain('Platform.OS === "ios" ? "padding" : undefined');
    }
    const repairs = read("app/(tabs)/repairs.tsx");
    expect(repairs).toContain('justifyContent: "flex-start"');
    // Cuon toi o nhap + noi dung cuoi khong chong thanh Luu.
    expect(repairs).toContain("formScrollRef");
    expect(repairs).toContain("paddingBottom: 28");
  });

  it("Windows: Don/So quy thanh bang demo, Ban nhanh the/gio demo", () => {
    const orders = read("app/(tabs)/orders.tsx");
    expect(orders).toContain("windows-orders-table");
    for (const c of ["Mã đơn", "Khách", "Nội dung", "Tổng", "Đã thu", "Còn nợ", "Trạng thái"])
      expect(orders).toContain(c);
    const cash = read("app/(tabs)/cashbook.tsx");
    expect(cash).toContain("windows-cashbook-table");
    const sales = read("app/(tabs)/sales.tsx");
    expect(sales).toContain("thu đủ 100%, không ghi nợ");
    expect(sales).toContain("Xóa sạch giỏ");
  });

  it("Windows: Sua chua the gon + bang du cot, Tong quan cot nguon thu, rail badge", () => {
    const repairs = read("app/(tabs)/repairs.tsx");
    for (const c of ["Mã phiếu", "Máy · lỗi", "Còn nợ / thu khi lấy máy", "Bảo hành"])
      expect(repairs).toContain(c);
    expect(read("components/dashboard-web.tsx")).toContain("windows-source-bars");
    const shell = read("components/windows-main-tabs.tsx");
    expect(shell).toContain("navBadgeOverlay");
  });
});
