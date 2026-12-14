/**
 * App chỉ có 1 theme duy nhất: tông SÁNG Coban (anh chốt 13/12, demo
 * "Demo Đổi Tông Màu App Quản Lý" — tông Sáng (Xanh Coban)).
 * Light và dark dùng chung palette để không màn nào tối được theo chế
 * độ sáng/tối của máy — trước đây Dashboard ép tối riêng còn các tab
 * dùng useColors() theo hệ thống nên lệch (video anh gửi 19:01 12/12).
 * ThemeProvider + hook web cũng ép scheme "light" (xem
 * lib/theme-provider.tsx, hooks/use-color-scheme.web.ts) để status bar /
 * class khớp; 2 scheme giống nhau ở đây là lưới an toàn cuối: mọi
 * đường đọc màu đều ra tông Sáng Coban.
 *
 * Tông Sáng Coban (theo đúng demo anh gửi):
 * nền #F1F5F9, thẻ trắng #FFFFFF, thẻ 2 #F8FAFC, viền #E2E8F0,
 * chữ #0F172A, mờ #64748B, nhấn coban #1D4ED8 (chữ trên nút vẫn trắng
 * #FFFFFF), phụ #0369A1, tốt #15803D, cảnh báo #B45309, lỗi #DC2626.
 * Nền nhạt (soft) dùng đúng rgba trong demo.
 * (Trước 13/12 là tông tối mẫu 2.)
 */
/** @type {const} */
const cobalt = {
  primary: "#1D4ED8",
  background: "#F1F5F9",
  surface: "#FFFFFF",
  surface2: "#F8FAFC",
  foreground: "#0F172A",
  muted: "#64748B",
  border: "#E2E8F0",
  success: "#15803D",
  warning: "#B45309",
  error: "#DC2626",
  info: "#0369A1",
  primarySoft: "rgba(29, 78, 216, 0.11)",
  // Đợt 3 tab Windows 14/12: trạng thái chọn xanh nhạt như demo.
  selectedBg: "#EFF6FF",
  selectedBorder: "#DBEAFE",
  successSoft: "rgba(21, 128, 61, 0.12)",
  errorSoft: "rgba(220, 38, 38, 0.11)",
  warningSoft: "rgba(180, 83, 9, 0.12)",
  infoSoft: "rgba(3, 105, 161, 0.11)",
};

const themeColors = {
  primary: { light: cobalt.primary, dark: cobalt.primary },
  background: { light: cobalt.background, dark: cobalt.background },
  surface: { light: cobalt.surface, dark: cobalt.surface },
  surface2: { light: cobalt.surface2, dark: cobalt.surface2 },
  foreground: { light: cobalt.foreground, dark: cobalt.foreground },
  muted: { light: cobalt.muted, dark: cobalt.muted },
  border: { light: cobalt.border, dark: cobalt.border },
  success: { light: cobalt.success, dark: cobalt.success },
  warning: { light: cobalt.warning, dark: cobalt.warning },
  error: { light: cobalt.error, dark: cobalt.error },
  info: { light: cobalt.info, dark: cobalt.info },
  primarySoft: { light: cobalt.primarySoft, dark: cobalt.primarySoft },
  selectedBg: { light: cobalt.selectedBg, dark: cobalt.selectedBg },
  selectedBorder: { light: cobalt.selectedBorder, dark: cobalt.selectedBorder },
  successSoft: { light: cobalt.successSoft, dark: cobalt.successSoft },
  errorSoft: { light: cobalt.errorSoft, dark: cobalt.errorSoft },
  warningSoft: { light: cobalt.warningSoft, dark: cobalt.warningSoft },
  infoSoft: { light: cobalt.infoSoft, dark: cobalt.infoSoft },
};

module.exports = { themeColors };
