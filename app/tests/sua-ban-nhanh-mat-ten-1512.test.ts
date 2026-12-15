import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Ảnh máy thật 12:54 15/12/2026 bản 1245: Bán nhanh tên món biến mất,
// stepper dồn trái, giá nằm trên nút +. Row outer row full-width, inner
// flexShrink:1 + minWidth:0 không flexGrow: Yoga native đo inner theo
// nội dung, cột tên flex:1 sập ~0. Web CSS không lộ.
// Sửa: inner row nhận bề rộng px đo thật từ onLayout outer (trừ padding/
// border) — row full-width lấp đúng, nút auto-width (Xem đơn/Nhập hàng)
// giữ nguyên bề rộng nội dung, không flexGrow/width% gây giãn họ cũ.
const root = join(__dirname, "..");
const read = (p: string) => (existsSync(join(root, p)) ? readFileSync(join(root, p), "utf8") : "");
const GLASS = read("components/liquid-glass.tsx");
const SALES = read("app/(tabs)/sales.tsx");

function block(src: string, marker: string, len = 900) {
  const i = src.indexOf(marker);
  return i < 0 ? "" : src.slice(i, i + len);
}

describe("Sửa Bán nhanh mất tên 15/12 bản 1245", () => {
  it("GlassPressable đo bề rộng outer bằng onLayout", () => {
    expect(GLASS).toContain("outerWidth");
    expect(GLASS).toContain("onLayout");
    expect(GLASS).toContain("nativeEvent.layout.width");
  });

  it("inner row dùng bề rộng px đo thật, không flexGrow/width%", () => {
    const inner = block(GLASS, 'testID="glass-press-inner"');
    expect(inner).toContain("innerWidth");
    expect(inner).not.toContain("flexGrow");
    expect(inner).not.toContain('width: "100%"');
  });

  it("row Bán nhanh giữ cột tên flex:1 + giá/stepper phải", () => {
    expect(SALES).toContain("mobileProductInfo: { flex: 1, minWidth: 0");
    expect(SALES).toContain("mobileProductRight");
    expect(SALES).toContain("mobileStepper");
  });
});
