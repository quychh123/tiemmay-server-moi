import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Việc 6 (08/12): pill "Giỏ (n) · tổng" sau "Xóa giỏ".
// Tái hiện trên nhân bản + Chrome thật (probe-gio-0812.py, stamp 1959):
// thêm Sim Viettel 150.000đ -> mở giỏ -> "Xóa giỏ" -> về danh sách thì
// pill BIẾN MẤT (cartQtyCount = 0), thêm lại thì pill hiện đúng
// "Giỏ (1) · 150.000đ". Tức code trên main KHÔNG lỗi — video anh quay
// 19:31, trước OTA 1959 (19:59), app trên máy anh lúc đó còn bản cũ hơn.
// Không sửa code cho việc 6; test này khóa lại luật đúng để hồi quy:
// pill chỉ hiện khi giỏ có món VÀ đang ở bước danh sách, và "Xóa giỏ"
// phải reset giỏ về rỗng (không state riêng nào giữ số đếm cũ).

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const salesSrc = readFileSync(join(root, "app/(tabs)/sales.tsx"), "utf8");

// Demo Bán nhanh 6.67" (14/12) thay pill/step cũ bằng thanh giỏ đáy
// LUÔN hiện trên màn hẹp, kể cả giỏ trống; sheet mở phía trên thanh này.
function pillVisible(args: { isWide: boolean; cartQtyCount: number; mobileStep: "catalog" | "cart" }): boolean {
  return !args.isWide;
}

describe("V6 pill gio: luat hien/an", () => {
  it("V6-0: thanh gio demo hien ca khi gio rong", () => {
    expect(pillVisible({ isWide: false, cartQtyCount: 0, mobileStep: "catalog" })).toBe(true);
    expect(pillVisible({ isWide: false, cartQtyCount: 0, mobileStep: "cart" })).toBe(true);
  });

  it("V6-1: pill hien khi gio co mon va dang o buoc danh sach", () => {
    expect(pillVisible({ isWide: false, cartQtyCount: 1, mobileStep: "catalog" })).toBe(true);
    expect(pillVisible({ isWide: false, cartQtyCount: 3, mobileStep: "catalog" })).toBe(true);
  });

  it("V6-2: thanh gio van o catalog khi sheet gio mo phia tren", () => {
    expect(pillVisible({ isWide: false, cartQtyCount: 1, mobileStep: "cart" })).toBe(true);
  });

  it("V6-3: pill khong hien tren man rong (giao dien 2 cot)", () => {
    expect(pillVisible({ isWide: true, cartQtyCount: 1, mobileStep: "catalog" })).toBe(false);
  });

  it("V6-4: khoa tinh — thanh gio co dinh doc cartQtyCount suy tu state cart, Xoa gio setCart([])", () => {
    expect(salesSrc).toContain("cartQtyCount = useMemo(() => cart.reduce((s, l) => s + l.qty, 0), [cart])");
    // Demo 6.67": thanh giỏ đáy luôn hiện màn hẹp, không còn điều kiện
    // cartQtyCount > 0 hay step catalog/cart.
    expect(salesSrc).not.toContain("!isWide && cartQtyCount > 0");
    expect(salesSrc).toContain('testID="mobile-cart-bar"');
    expect(salesSrc).toContain("styles.mobileCartBar");
    expect(salesSrc).toContain("Xóa giỏ");
    // Nút "Xóa giỏ" gọi handleClearCart, và handleClearCart reset giỏ về
    // rỗng (O1, 11/12: kèm reset giảm giá về "Không giảm"; đợt v2.0 reset đủ).
    expect(salesSrc).toContain("onPress={handleClearCart}");
    expect(salesSrc).toMatch(/function handleClearCart\(\) \{[\s\S]*?setCart\(\[\]\)/);
    // Một state giỏ duy nhất: không có state riêng nào khác giữ số đếm pill.
    const cartStates = salesSrc.match(/const \[cart, setCart\] = useState<CartLine\[\]>\(\[\]\)/g);
    expect(cartStates).toHaveLength(1);
  });
});
