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
  modalSurface: "#FFFFFF",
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
  glassRegular: "#FFFFFF",
  glassClear: "rgba(255,255,255,0.72)",
  glassIdentity: "#FFFFFF",
  glassProminent: "#1D4ED8",
  glassBorderDark: "#CBD5E1",
  glassSpecular: "rgba(255,255,255,0.65)",
  accent2: "#1D4ED8",
  onAccent: "#FFFFFF",
};

// Liquid Glass toàn app Android/màn hẹp (anh ra lệnh 23:05 14/12/2026:
// "Trong suốt toàn app mà"): scheme dark = kính trong trên nền tối mờ
// slate/xám/nâu của ThemeProvider; background trong suốt để đốm/vòng
// mờ hiện xuyên thẻ. Windows màn rộng giữ Sáng Coban (light).
const liquid = {
  primary: "#3B82F6",
  background: "transparent",
  surface: "rgba(255,255,255,0.13)",
  surface2: "rgba(255,255,255,0.09)",
  // Modal/sheet/form: kính gần đặc để chữ nền không xuyên qua (checker V1 14/12).
  modalSurface: "rgba(47,55,66,0.96)",
  foreground: "#FFFFFF",
  muted: "rgba(255,255,255,0.72)",
  border: "rgba(255,255,255,0.30)",
  success: "#4ADE80",
  warning: "#FACC15",
  error: "#FDA4AF",
  info: "#93C5FD",
  primarySoft: "rgba(59,130,246,0.22)",
  selectedBg: "rgba(250,204,21,0.20)",
  selectedBorder: "rgba(250,204,21,0.55)",
  successSoft: "rgba(74,222,128,0.18)",
  errorSoft: "rgba(253,164,175,0.18)",
  warningSoft: "rgba(250,204,21,0.18)",
  infoSoft: "rgba(147,197,253,0.18)",
  // SwiftUI Liquid Glass 15/12: Regular đặc cho chữ/số/form, Clear trong
  // cho header/nav/nút nổi, Identity giữ nội dung đặc (QR), Prominent vàng.
  glassRegular: "rgba(47,55,66,0.88)",
  glassClear: "rgba(255,255,255,0.13)",
  glassIdentity: "#FFFFFF",
  glassProminent: "rgba(250,204,21,0.92)",
  glassBorderDark: "rgba(0,0,0,0.42)",
  glassSpecular: "rgba(255,255,255,0.78)",
  accent2: "#FFD166",
  onAccent: "#35101F",
};

const themeColors = {
  primary: { light: cobalt.primary, dark: liquid.primary },
  background: { light: cobalt.background, dark: liquid.background },
  surface: { light: cobalt.surface, dark: liquid.surface },
  surface2: { light: cobalt.surface2, dark: liquid.surface2 },
  modalSurface: { light: cobalt.modalSurface, dark: liquid.modalSurface },
  foreground: { light: cobalt.foreground, dark: liquid.foreground },
  muted: { light: cobalt.muted, dark: liquid.muted },
  border: { light: cobalt.border, dark: liquid.border },
  success: { light: cobalt.success, dark: liquid.success },
  warning: { light: cobalt.warning, dark: liquid.warning },
  error: { light: cobalt.error, dark: liquid.error },
  info: { light: cobalt.info, dark: liquid.info },
  primarySoft: { light: cobalt.primarySoft, dark: liquid.primarySoft },
  selectedBg: { light: cobalt.selectedBg, dark: liquid.selectedBg },
  selectedBorder: { light: cobalt.selectedBorder, dark: liquid.selectedBorder },
  successSoft: { light: cobalt.successSoft, dark: liquid.successSoft },
  errorSoft: { light: cobalt.errorSoft, dark: liquid.errorSoft },
  warningSoft: { light: cobalt.warningSoft, dark: liquid.warningSoft },
  infoSoft: { light: cobalt.infoSoft, dark: liquid.infoSoft },
  glassRegular: { light: cobalt.glassRegular, dark: liquid.glassRegular },
  glassClear: { light: cobalt.glassClear, dark: liquid.glassClear },
  glassIdentity: { light: cobalt.glassIdentity, dark: liquid.glassIdentity },
  glassProminent: { light: cobalt.glassProminent, dark: liquid.glassProminent },
  glassBorderDark: { light: cobalt.glassBorderDark, dark: liquid.glassBorderDark },
  glassSpecular: { light: cobalt.glassSpecular, dark: liquid.glassSpecular },
  accent2: { light: cobalt.accent2, dark: liquid.accent2 },
  onAccent: { light: cobalt.onAccent, dark: liquid.onAccent },
};

module.exports = { themeColors };
