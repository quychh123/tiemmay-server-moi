/**
 * App chỉ có 1 theme duy nhất: tông tối mẫu 2 Retail Flow (anh chốt
 * 12/12, "Áp vào hết, kể cả tông màu app demo"). Light và dark dùng
 * chung palette để không màn nào sáng được theo chế độ sáng của máy —
 * trước đây Dashboard ép tối riêng còn các tab dùng useColors() theo
 * hệ thống nên lệch (video anh gửi 19:01: Dashboard tối, Bán nhanh /
 * Giao dịch sáng). ThemeProvider + hook web cũng ép scheme "dark"
 * (xem lib/theme-provider.tsx, hooks/use-color-scheme.web.ts) để
 * status bar / class dark khớp; 2 scheme giống nhau ở đây là lưới an
 * toàn cuối: mọi đường đọc màu đều ra tông mẫu 2.
 *
 * Tông mẫu 2 (DÙNG Y NGUYÊN): nền #101517, thẻ #192225, thẻ 2 #243033
 * (dùng cục bộ ở dashboard-android, không phải token theme), viền
 * #334144, chữ #eff5f2, mờ #9aa9a5, nhấn tím #b18be8, nhấn 2 xanh ngọc
 * #81d4bd, tốt #81d4bd, cảnh báo #e9c16e. Mẫu không định nghĩa màu lỗi
 * nên giữ đỏ đậm #EF4444 (đọc được trên nền tối).
 */
/** @type {const} */
const sample2 = {
  primary: "#b18be8",
  background: "#101517",
  surface: "#192225",
  foreground: "#eff5f2",
  muted: "#9aa9a5",
  border: "#334144",
  success: "#81d4bd",
  warning: "#e9c16e",
  error: "#EF4444",
};

const themeColors = {
  primary: { light: sample2.primary, dark: sample2.primary },
  background: { light: sample2.background, dark: sample2.background },
  surface: { light: sample2.surface, dark: sample2.surface },
  foreground: { light: sample2.foreground, dark: sample2.foreground },
  muted: { light: sample2.muted, dark: sample2.muted },
  border: { light: sample2.border, dark: sample2.border },
  success: { light: sample2.success, dark: sample2.success },
  warning: { light: sample2.warning, dark: sample2.warning },
  error: { light: sample2.error, dark: sample2.error },
};

module.exports = { themeColors };
