/**
 * fix-tabbar-trang-1212.test.ts — Tab bar dưới vẫn trắng trên Android thật
 * sau khi đã lên bản 1937.
 *
 * Anh báo 20:19 12/12 ("Update rồi / Fix cái này", kèm ảnh chụp):
 * Dashboard tối nhưng tab bar dưới (Tổng quan / Bán nhanh / Sửa chữa /
 * Giao dịch) vẫn TRẮNG, dù bản 1937 đã ép theme tối mẫu 2 toàn app.
 *
 * NGUYÊN NHÂN ĐÚNG (đọc code thật + source React Navigation đã vendor
 * trong expo-router): React Navigation gộp options bằng Object.assign
 * NÔNG (useDescriptors.js) — tabBarStyle riêng của 1 màn THAY HẲN
 * tabBarStyle của navigator, không gộp sâu. Màn index (Dashboard) chỉ
 * đặt `tabBarStyle: { display: ... }` để ẩn tab bar trên web, nên
 * backgroundColor/border/height của navigator bị mất trên màn đó; tab
 * bar rơi về màu card trắng của DefaultTheme (NavigationContainer không
 * đặt theme riêng; máy anh ở chế độ sáng). Bằng chứng trên ảnh anh gửi:
 * icon tab chọn TÍM (#b18be8 — primary mới đã áp, vì
 * tabBarActiveTintColor là option riêng, không nằm trong tabBarStyle)
 * nhưng nền vẫn trắng. Probe web đợt 1937 PASS 29/29 mà không bắt được
 * vì trên web tab bar màn index bị display:none — probe chỉ đo được các
 * màn khác, nơi screenOptions còn nguyên.
 *
 * SỬA: định nghĩa tabBarStyle 1 lần (dùng chung) rồi spread vào
 * tabBarStyle của màn index (web thêm display:none, native giữ y
 * nguyên), để nền/border/height không bị mất.
 *
 * Phạm vi: source-level (như dong-deu-tong-mau2-1212.test.ts).
 * Đo màu tab bar thật trên màn index được kiểm bằng probe Chrome trên
 * dist mới (xem BAO-CAO-BUILDER-FIX-TABBAR.md).
 *
 * Đối chứng âm: các assert dưới đây FAIL trên code cũ (màn index đặt
 * tabBarStyle { display: ... } riêng, không có const dùng chung, không
 * có spread).
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const APP_DIR = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(APP_DIR, rel), "utf8");

const TAB_LAYOUT_SRC = read("app/(tabs)/_layout.tsx");

// Khối options của màn index (Tổng quan): từ `name="index"` tới
// `<Tabs.Screen` tiếp theo (màn sales).
function indexOptionsBlock(src: string): string {
  const start = src.indexOf('name="index"');
  expect(start).toBeGreaterThan(-1);
  const end = src.indexOf("<Tabs.Screen", start + 10);
  expect(end).toBeGreaterThan(start);
  return src.slice(start, end);
}

const INDEX_BLOCK = indexOptionsBlock(TAB_LAYOUT_SRC);

describe("Fix tab bar trắng trên Android thật sau 1937", () => {
  it("tabBarStyle định nghĩa 1 lần dùng chung, đủ nền/border/height", () => {
    expect(TAB_LAYOUT_SRC).toContain("const tabBarStyle = {");
    expect(TAB_LAYOUT_SRC).toContain("backgroundColor: colors.surface");
    expect(TAB_LAYOUT_SRC).toContain("borderTopColor: colors.border");
    expect(TAB_LAYOUT_SRC).toContain("borderTopWidth: 1");
    expect(TAB_LAYOUT_SRC).toContain("height: tabBarHeight");
    expect(TAB_LAYOUT_SRC).toContain("paddingTop: 8");
  });

  it("screenOptions của navigator dùng đúng tabBarStyle dùng chung", () => {
    // Không còn object tabBarStyle viết riêng trong screenOptions.
    expect(TAB_LAYOUT_SRC).not.toContain(
      "tabBarStyle: {\n          paddingTop: 8,",
    );
    expect(TAB_LAYOUT_SRC).toContain("tabBarStyle,");
  });

  it("màn index spread tabBarStyle chung (không đặt { display } riêng)", () => {
    // Màn index PHẢI spread style chung — nếu chỉ đặt { display: ... }
    // riêng thì Object.assign nông sẽ thay hẳn style navigator, mất nền.
    expect(INDEX_BLOCK).toContain("...tabBarStyle");
    expect(INDEX_BLOCK).not.toContain("tabBarStyle: { display:");
    // Web vẫn ẩn tab bar ở màn index (sidebar riêng), native giữ nguyên.
    expect(INDEX_BLOCK).toContain('display: "none"');
    expect(INDEX_BLOCK).toContain('Platform.OS === "web"');
  });

  it("không màn nào khác đặt tabBarStyle riêng (chỉ index được phép, và đã spread)", () => {
    // Đếm số lần `tabBarStyle:` xuất hiện trong file: chỉ 2 chỗ — khai
    // báo const dùng chung không tính (đó là `const tabBarStyle =`),
    // còn lại là screenOptions (shorthand `tabBarStyle,` — không có dấu
    // hai chấm) và màn index (1 lần). Màn sales/repairs/transactions/
    // orders/cashbook không được đặt tabBarStyle riêng.
    const occurrences = TAB_LAYOUT_SRC.match(/tabBarStyle:/g) ?? [];
    expect(occurrences).toHaveLength(1);
    expect(INDEX_BLOCK).toContain("tabBarStyle:");
  });

  it("màu tint tab vẫn theo theme (tab chọn tím, tab thường mờ)", () => {
    // Không đổi: tint là option riêng, không nằm trong tabBarStyle nên
    // đã áp đúng từ 1937 (ảnh anh gửi: icon tím trên nền trắng).
    expect(TAB_LAYOUT_SRC).toContain("tabBarActiveTintColor: colors.primary");
    expect(TAB_LAYOUT_SRC).toContain("tabBarInactiveTintColor: colors.muted");
  });
});
