import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Ảnh máy thật 11:41 15/12/2026 bản 1132: Bán nhanh thanh giỏ — nút
// "Xem đơn" (outer row auto-width, minWidth 92) giãn tràn phải, info/tổng
// bị bóp mất, thanh giỏ cao phủ danh sách. Nguyên nhân: inner GlassPressable
// outer row còn flexGrow:1 ngang — Yoga native nới nút chiếm chỗ hàng cha.
// Luật cuối: inner KHÔNG flexGrow, KHÔNG width/height %; chỉ alignSelf
// stretch ngang (Pressable mặc định cột), cao theo nội dung. HapticTab
// inner cũng bỏ % — flex:1 trong tab button definite.
// NO-GO checker: bỏ flexShrink làm thẻ Kho hẹp tràn phải (meta dài
// SKU·model·IMEI đẩy giá/nút Nhập thêm ra ngoài) → inner phải giữ
// flexShrink:1 + minWidth:0 (chỉ co, không grow, không width%).
const root = join(__dirname, "..");
const read = (p: string) => (existsSync(join(root, p)) ? readFileSync(join(root, p), "utf8") : "");
const GLASS = read("components/liquid-glass.tsx");
const HAPTIC = read("components/haptic-tab.tsx");
const SALES = read("app/(tabs)/sales.tsx");
const DASH_ANDROID = read("components/dashboard-android.tsx");
const INDEX = read("app/(tabs)/index.tsx");
const INVENTORY = read("app/(tabs)/inventory.tsx");

function block(src: string, marker: string, len = 700) {
  const i = src.indexOf(marker);
  return i < 0 ? "" : src.slice(i, i + len);
}

describe("Rà toàn bộ kính 15/12 bản 1132 — Xem đơn tràn", () => {
  it("inner GlassPressable không flexGrow/width%/height%", () => {
    const inner = block(GLASS, 'testID="glass-press-inner"');
    expect(inner).not.toContain("flexGrow");
    expect(inner).not.toContain('width: "100%"');
    expect(inner).not.toContain('height: "100%"');
    expect(inner).toContain('alignSelf: "stretch"');
    expect(inner).toContain("flexShrink: 1");
    expect(inner).toContain("minWidth: 0");
  });

  it("thẻ Kho cột meta dài co được, giá/nút không tràn phải", () => {
    expect(INVENTORY).toContain("flex: 1, minWidth: 0, gap: 3");
  });

  it("HapticTab inner không width/height %, flex trong tab button", () => {
    const inner = block(HAPTIC, 'testID="glass-nav-press-inner"');
    expect(inner).not.toContain('width: "100%"');
    expect(inner).not.toContain('height: "100%"');
    expect(inner).not.toContain('maxWidth: "100%"');
    expect(inner).not.toContain('maxHeight: "100%"');
    expect(inner).toContain("flex: 1");
  });

  it("Tổng quan không còn mục Món sắp hết hàng (anh chốt xóa 12:04 15/12)", () => {
    expect(DASH_ANDROID).not.toContain("Món sắp hết hàng");
    expect(INDEX).not.toContain("lowStockItems");
  });

  it("thanh giỏ Bán nhanh giữ info flex + Xem đơn/Xóa", () => {
    expect(SALES).toContain("mobileCartBar");
    expect(SALES).toContain("Xem đơn");
    expect(SALES).toContain("Xóa");
  });
});
