import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Ảnh máy thật 11:08 15/12/2026 bản 1100: Kho hàng giãn — nút "+ Nhập hàng"
// full chiều ngang nằm giữa màn, khoảng trống nửa màn phía trên, tổng vốn +
// ô tìm kiếm bị đẩy xuống sau nav. Nguyên nhân: inner GlassPressable có
// width:"100%" — Yoga native tính % theo hàng cha (headerRow) khi Pressable
// ngoài auto-width, nút chiếm hết hàng, cột tiêu đề flex:1 bị bóp ~0, chữ
// quấn dọc từng ký tự làm headerRow cao nửa màn. Web CSS tính % theo
// content box Pressable nên probe không lộ.
// Luật đúng theo trục: outer row -> inner flexGrow ngang (bounded theo hàng,
// auto-width thì không có free space); outer column -> inner alignSelf
// stretch ngang, cao theo nội dung. Không width % ở inner.
const root = join(__dirname, "..");
const read = (p: string) => (existsSync(join(root, p)) ? readFileSync(join(root, p), "utf8") : "");
const GLASS = read("components/liquid-glass.tsx");
const INVENTORY = read("app/(tabs)/inventory.tsx");

function block(src: string, marker: string, len = 900) {
  const i = src.indexOf(marker);
  return i < 0 ? "" : src.slice(i, i + len);
}

describe("Sửa Kho giãn máy thật 15/12 bản 1100", () => {
  it("inner GlassPressable không width/maxWidth % gây giãn Yoga", () => {
    const inner = block(GLASS, 'testID="glass-press-inner"');
    expect(inner).not.toContain('width: "100%"');
    expect(inner).not.toContain('maxWidth: "100%"');
    expect(inner).not.toContain("flexShrink: 1,\n              flexDirection");
  });

  it("inner grow theo trục ngang khi outer row, stretch ngang khi outer column", () => {
    const inner = block(GLASS, 'testID="glass-press-inner"');
    // flexGrow chỉ khi flexDirection row (ngang), không bao giờ dọc.
    expect(inner).toContain("isRow ? { flexGrow: 1, flexShrink: 1 }");
    expect(inner).toContain('isRow ? undefined : "stretch"');
    expect(GLASS).toContain('flat.flexDirection === "row"');
  });

  it("Kho header giữ tiêu đề flex:1 + nút Nhập hàng primaryBtn row", () => {
    expect(INVENTORY).toContain("headerRow");
    expect(INVENTORY).toContain("+ Nhập hàng");
    expect(INVENTORY).toContain("primaryBtn: { flexDirection: \"row\"");
  });
});
