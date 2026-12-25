import { useCallback, useEffect, useMemo, useState } from "react";
import { Appearance, Platform, useWindowDimensions, View } from "react-native";
import { colorScheme as nativewindColorScheme, vars } from "nativewind";

import AsyncStorage from "@react-native-async-storage/async-storage";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { Colors, SchemeColors, type ColorScheme, type ThemeColorPalette } from "@/constants/theme";
import { ThemeContext, type GlassDensity } from "@/lib/theme-context";

export const GLASS_DENSITY_KEY = "tiemmay-liquid-glass-density";
// Context + hook đọc nằm ở theme-context nhẹ (không kéo nativewind vào
// chuỗi import của liquid-glass/use-colors — checker NO-GO 16/12).
// Re-export để import cũ từ theme-provider vẫn chạy.
export { useThemeContext, useThemeContextOptional } from "@/lib/theme-context";
export type { GlassDensity, ThemeContextValue } from "@/lib/theme-context";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // App chỉ có 1 theme duy nhất (Sáng Coban): luôn dùng scheme "light",
  // không theo chế độ sáng/tối của hệ thống — trước đây máy anh ở chế độ
  // sáng nên ThemeProvider khởi tạo "light", các màn dùng useColors()
  // sáng trong khi Dashboard ép tối riêng (video 19:01 12/12). setColorScheme
  // vẫn giữ cho theme-lab (dev) nhưng light/dark trong theme.config.js
  // đã giống nhau nên đổi scheme không đổi màu.
  const { width } = useWindowDimensions();
  // Liquid Glass toàn app Android/màn hẹp (23:05 14/12): điện thoại
  // (native) hoặc web màn hẹp < 700 dùng scheme dark Liquid; Windows rộng Vitrea kính tối (anh chốt 15/12). setColorScheme (theme-lab dev) ghi đè tạm.
  const [override, setColorSchemeState] = useState<ColorScheme | null>(null);
  // Hydration web (checker V2): HTML tĩnh render với width=0 nên scheme
  // theo width làm server dark/backdrop, client 1440 light -> React #418.
  // Render đầu web xác định "light" (khớp HTML tĩnh), sau mount mới theo
  // width: màn hẹp Liquid, Windows rộng Coban. Native không hydration.
  const [hydrated, setHydrated] = useState(Platform.OS !== "web");
  useEffect(() => { setHydrated(true); }, []);
  const phoneScheme: ColorScheme =
    Platform.OS === "web" && !hydrated ? "light" : "dark";
  // Nền demo Android 5.0 chỉ phone; Windows rộng giữ backdrop Vitrea.
  // Web chưa hydrate: isPhone=false khớp HTML tĩnh, mount xong mới theo width.
  const isPhone = Platform.OS !== "web" || (hydrated && width < 700);
  const colorScheme = override ?? phoneScheme;
  // Kính trong/Kính đặc (SwiftUI Liquid Glass 15/12): mặc định "clear"
  // đúng vẻ 2359; "regular" đặc hơn cho chữ dễ đọc. Lưu local bằng
  // AsyncStorage sẵn có trong APK VC19, không native module mới.
  const [glassDensity, setGlassDensityState] = useState<GlassDensity>("clear");
  useEffect(() => {
    AsyncStorage.getItem(GLASS_DENSITY_KEY)
      .then((v) => { if (v === "regular" || v === "clear") setGlassDensityState(v); })
      .catch(() => {});
  }, []);
  const [reducedMotion, setReducedMotionState] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem("tiemmay-reduced-motion").then((v) => setReducedMotionState(v === "1")).catch(() => {});
  }, []);
  const setReducedMotion = useCallback((v: boolean) => {
    setReducedMotionState(v);
    AsyncStorage.setItem("tiemmay-reduced-motion", v ? "1" : "0").catch(() => {});
  }, []);
  // Windows V45 toi co dinh (25/12 vong 2): Lumelle Toi/Sang + mau
  // nhan da xoa han — khong doc khoa luu giao dien cu,
  // may cu da luu Sang/mau van ra V45 toi.
  const setGlassDensity = useCallback((density: GlassDensity) => {
    setGlassDensityState(density);
    AsyncStorage.setItem(GLASS_DENSITY_KEY, density).catch(() => {});
  }, []);
  const colors = useMemo<ThemeColorPalette>(() => {
    const base = Colors[colorScheme];
    // Kinh trong hon 18/12 (anh uy quyen theo anh dashboard kinh):
    // nen #0B0C0E aurora sky/violet .46, the trang-alpha .045 vien
    // .30, chu #F4F7FA muted #A9B4BE, lens #F4F7FA. Kinh dac (regular)
    // = slate .96 nhu html.solid demo. Windows rong V45 toi.
    // background van "transparent" de nhanh liquid chay nhu cu.
    if (isPhone && colorScheme === "dark") {
      // Taper Latch 90% + Obsidian 10% (23/12): phone sang, the trang,
      // blue #0A7AFF hanh dong, rim xanh/xam manh. colorScheme "dark"
      // chi con la sentinel noi bo (phoneDark) — mau that la sang.
      // Kinh dac (regular) = trang dac nhu clear (khong blur toan man).
      return {
        ...base,
        primary: "#0A7AFF",
        background: "transparent",
        surface: "#FFFFFF",
        surface2: "#F7FAFD",
        modalSurface: "#FFFFFF",
        foreground: "#0A0B0F",
        muted: "#5F646E",
        border: "rgba(110,155,200,0.45)",
        success: "#14663F",
        warning: "#8A5A00",
        error: "#C2493E",
        info: "#0A5FC2",
        primarySoft: "#E4EFFD",
        selectedBg: "#E4EFFD",
        selectedBorder: "rgba(110,155,200,0.45)",
        successSoft: "#D9F2E4",
        errorSoft: "#FBE7E3",
        warningSoft: "#FBEED3",
        infoSoft: "#E4EFFD",
        glassRegular: "#FFFFFF",
        glassClear: "#FFFFFF",
        glassIdentity: "#0A7AFF",
        glassProminent: "#0A7AFF",
        glassBorderDark: "rgba(110,155,200,0.45)",
        glassSpecular: "rgba(255,255,255,0.9)",
        accent2: "#1C8FE6",
        onAccent: "#FFFFFF",
      };
    }
    if (!isPhone) {
      // Windows V45 (anh chot ap 25/12): token toi co dinh theo demo
      // V45, xoa han Lumelle Toi/Sang + mau nhan + kinh trong/dac o
      // Windows. Phone (Android/web hep) khong doc nhanh nay.
      return {
        ...base,
        primary: "#A31D7E",
        accent2: "#F2760A",
        onAccent: "#FFFFFF",
        background: "#0E0F13",
        surface: "#1E1F27",
        surface2: "#24252F",
        modalSurface: "#1C1D26",
        foreground: "#F5F5F7",
        muted: "#A9ACB8",
        border: "rgba(255,255,255,0.08)",
        success: "#6FE3AE",
        warning: "#FFC46B",
        error: "#FF8FB4",
        info: "#93C5FD",
        primarySoft: "rgba(168,85,247,0.20)",
        selectedBg: "rgba(255,255,255,0.13)",
        selectedBorder: "rgba(255,255,255,0.22)",
        successSoft: "rgba(46,204,133,0.16)",
        errorSoft: "rgba(236,44,109,0.18)",
        warningSoft: "rgba(246,162,30,0.18)",
        infoSoft: "rgba(96,165,250,0.18)",
        glassRegular: "#22232D",
        glassClear: "rgba(24,25,32,0.88)",
        glassIdentity: "#FFFFFF",
        glassProminent: "#A31D7E",
        glassBorderDark: "rgba(0,0,0,0.42)",
        glassSpecular: "rgba(255,255,255,0.14)",
      };
    }
    if (colorScheme !== "dark" || glassDensity === "clear") return base;
    return {
      ...base,
      surface: "rgba(255,255,255,0.22)",
      surface2: "rgba(255,255,255,0.16)",
      modalSurface: "rgba(47,55,66,0.985)",
      glassClear: "rgba(255,255,255,0.22)",
      glassRegular: "rgba(47,55,66,0.94)",
      border: "rgba(255,255,255,0.38)",
      muted: "rgba(255,255,255,0.82)",
    };
  }, [colorScheme, glassDensity, isPhone]);

  const applyScheme = useCallback((scheme: ColorScheme) => {
    nativewindColorScheme.set(scheme);
    Appearance.setColorScheme?.(scheme);
    if (Platform.OS === "web" && typeof document !== "undefined" && document.documentElement && document.body) {
      const root = document.documentElement;
      // Windows rong: data-theme toi V45 co dinh (input CSS doc
      // data-theme); phone giu dark (ao trang doc media hep rieng).
      const domTheme = isPhone ? scheme : "dark";
      root.dataset.theme = domTheme;
      root.classList.toggle("dark", domTheme === "dark");
      const palette = SchemeColors[scheme];
      Object.entries(palette).forEach(([token, value]) => {
        root.style.setProperty(`--color-${token}`, value);
      });
      // Nền trang phải khớp tông theme: lúc chuyển tab mà navigator chưa
      // kịp render (đang tải chunk) thì phần hiện ra là body/html — mặc
      // định trắng nên lóe trắng chói trên nền tối của app (VC10.1).
      // Nay nền theme đã sáng (#F1F5F9) nên phần hiện ra vẫn khớp tông.
      const pageBg = isPhone ? (scheme === "dark" ? "#D3E4F8" : palette.background) : "#0E0F13";
      root.style.backgroundColor = pageBg;
      document.body.style.backgroundColor = pageBg;
      // Nen suong Obsidian chi phone web hep (overscroll/chuyen tab);
      // Windows rong xoa anh nen, nen V45 phang.
      const pageImg = isPhone && scheme === "dark"
        ? "linear-gradient(180deg, #9EC6F8 0, #D3E4F8 230px, #F1F2F5 440px)"
        : "";
      root.style.backgroundImage = pageImg;
      document.body.style.backgroundImage = pageImg;
    }
  }, [isPhone]);

  const setColorScheme = useCallback((scheme: ColorScheme) => {
    setColorSchemeState(scheme);
    applyScheme(scheme);
  }, [applyScheme]);

  useEffect(() => {
    applyScheme(colorScheme);
  }, [applyScheme, colorScheme]);

  const themeVariables = useMemo(
    () =>
      vars({
        "color-primary": colors.primary,
        "color-background": colors.background,
        "color-surface": colors.surface,
        "color-surface2": colors.surface2,
        "color-modalSurface": colors.modalSurface,
        "color-foreground": colors.foreground,
        "color-muted": colors.muted,
        "color-border": colors.border,
        "color-success": colors.success,
        "color-warning": colors.warning,
        "color-error": colors.error,
        "color-info": colors.info,
        "color-primarySoft": colors.primarySoft,
        "color-successSoft": colors.successSoft,
        "color-errorSoft": colors.errorSoft,
        "color-warningSoft": colors.warningSoft,
        "color-infoSoft": colors.infoSoft,
      }),
    [colors],
  );

  const value = useMemo(
    () => ({
      colorScheme,
      setColorScheme,
      glassDensity,
      setGlassDensity,
      reducedMotion,
      setReducedMotion,
      colors,
    }),
    [colorScheme, setColorScheme, glassDensity, setGlassDensity, reducedMotion, setReducedMotion, colors],
  );

  return (
    <ThemeContext.Provider value={value}>
      <View
        style={[
          { flex: 1, backgroundColor: isPhone ? (colorScheme === "dark" ? "#F1F2F5" : undefined) : "#0E0F13" },
          themeVariables,
        ]}
      >
        {colorScheme === "dark" ? (
          // Taper sky 23/12: 1 lop linear tinh react-native-svg (da co
          // trong APK VC19, khong native module moi, khong blur/
          // animation): #9EC6F8 -> #D3E4F8 26% -> #F1F2F5 50%.
          isPhone ? (
            <View pointerEvents="none" style={liquidBackdrop}>
              <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
                <Defs>
                  <LinearGradient id="taper-sky" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#9EC6F8" />
                    <Stop offset="0.26" stopColor="#D3E4F8" />
                    <Stop offset="0.5" stopColor="#F1F2F5" />
                    <Stop offset="1" stopColor="#F1F2F5" />
                  </LinearGradient>
                </Defs>
                <Rect x={0} y={0} width={100} height={100} fill="url(#taper-sky)" />
              </Svg>
            </View>
          ) : (
            <View pointerEvents="none" style={[liquidBackdrop, { backgroundColor: "#0E0F13" }]} />
          )
        ) : null}
        {children}
      </View>
    </ThemeContext.Provider>
  );
}

// Backdrop trang trí bọc kín màn + overflow hidden (checker N1): đốm/vòng
// lệch âm không làm documentElement.scrollWidth vượt viewport.
const liquidBackdrop = {
  position: "absolute" as const,
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  overflow: "hidden" as const,
};
