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
  it("baseTabBarStyle định nghĩa 1 lần dùng chung, đủ nền/border/height", () => {
    expect(TAB_LAYOUT_SRC).toContain("const baseTabBarStyle = {");
    // Liquid Glass 14/12: tabBarStyle 3 nhánh — Windows ẩn, Tổng quan
    // pill nổi, còn lại nguyên baseTabBarStyle (không rơi nền trắng).
    expect(TAB_LAYOUT_SRC).toContain("const tabBarStyle = windowsAdmin");
    expect(TAB_LAYOUT_SRC).toContain(": baseTabBarStyle;");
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

  it("màn index dùng tabBarStyle chung, Windows ADMIN ẩn tab bar, Android giữ nền", () => {
    // Demo Windows mới 14/12: sidebar thay tab bar chỉ khi web màn rộng
    // + ADMIN. Style ẩn vẫn spread baseTabBarStyle nên không mất nền/
    // border/height; Android/SALES dùng nguyên baseTabBarStyle.
    expect(INDEX_BLOCK).toContain("tabBarStyle,");
    expect(INDEX_BLOCK).not.toContain("tabBarStyle: { display:");
    expect(TAB_LAYOUT_SRC).toContain('const windowsAdmin = Platform.OS === "web" && width >= 700 && roleLoaded && isAdmin;');
    expect(TAB_LAYOUT_SRC).toContain("{ ...baseTabBarStyle, display: \"none\" as const }");
  });

  it("không màn nào đặt tabBarStyle riêng", () => {
    const occurrences = TAB_LAYOUT_SRC.match(/tabBarStyle:/g) ?? [];
    expect(occurrences).toHaveLength(0);
    expect(INDEX_BLOCK).toContain("tabBarStyle,");
  });

  it("màu tint tab vẫn theo theme (tab chọn tím, tab thường mờ)", () => {
    // Không đổi: tint là option riêng, không nằm trong tabBarStyle nên
    // đã áp đúng từ 1937 (ảnh anh gửi: icon tím trên nền trắng).
    expect(TAB_LAYOUT_SRC).toContain('tabBarActiveTintColor: liquid ? OBSIDIAN.blueText : windowsSales ? "#FACC15" : colors.primary');
    expect(TAB_LAYOUT_SRC).toContain('tabBarInactiveTintColor: liquid ? OBSIDIAN.secondary : windowsSales ? "rgba(255,255,255,0.72)" : colors.muted');
  });
});
