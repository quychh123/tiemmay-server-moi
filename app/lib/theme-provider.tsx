import { useCallback, useEffect, useMemo, useState } from "react";
import { Appearance, Platform, useWindowDimensions, View } from "react-native";
import { colorScheme as nativewindColorScheme, vars } from "nativewind";

import AsyncStorage from "@react-native-async-storage/async-storage";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { Colors, SchemeColors, type ColorScheme, type ThemeColorPalette } from "@/constants/theme";
import { LUMELLE_ACCENTS, parseStoredAccent, serializeAccent, ThemeContext, type GlassDensity, type LumelleAccent, type WinTheme } from "@/lib/theme-context";

export const GLASS_DENSITY_KEY = "tiemmay-liquid-glass-density";
// Context + hook đọc nằm ở theme-context nhẹ (không kéo nativewind vào
// chuỗi import của liquid-glass/use-colors — checker NO-GO 16/12).
// Re-export để import cũ từ theme-provider vẫn chạy.
export { useThemeContext, useThemeContextOptional } from "@/lib/theme-context";
export type { GlassDensity, LumelleAccent, ThemeContextValue, WinTheme } from "@/lib/theme-context";
export { LUMELLE_ACCENTS } from "@/lib/theme-context";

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
  // Windows Lumelle light/accent (vong 3, demo day du 16/12): chi man
  // rong web; dien thoai khong doc 2 state nay. Nho lua chon local.
  const [winTheme, setWinThemeState] = useState<WinTheme>("dark");
  const [accent, setAccentState] = useState<LumelleAccent>(LUMELLE_ACCENTS[0]);
  useEffect(() => {
    AsyncStorage.getItem("tiemmay-win-theme").then((v) => { if (v === "light" || v === "dark") setWinThemeState(v); }).catch(() => {});
    AsyncStorage.getItem("tiemmay-win-accent").then((v) => {
      const found = parseStoredAccent(v);
      if (found) setAccentState(found);
    }).catch(() => {});
  }, []);
  const setWinTheme = useCallback((v: WinTheme) => {
    setWinThemeState(v);
    AsyncStorage.setItem("tiemmay-win-theme", v).catch(() => {});
  }, []);
  const setAccent = useCallback((v: LumelleAccent) => {
    setAccentState(v);
    AsyncStorage.setItem("tiemmay-win-accent", serializeAccent(v)).catch(() => {});
  }, []);
  const setGlassDensity = useCallback((density: GlassDensity) => {
    setGlassDensityState(density);
    AsyncStorage.setItem(GLASS_DENSITY_KEY, density).catch(() => {});
  }, []);
  const colors = useMemo<ThemeColorPalette>(() => {
    const base = Colors[colorScheme];
    // Kinh trong hon 18/12 (anh uy quyen theo anh dashboard kinh):
    // nen #0B0C0E aurora sky/violet .46, the trang-alpha .045 vien
    // .30, chu #F4F7FA muted #A9B4BE, lens #F4F7FA. Kinh dac (regular)
    // = slate .96 nhu html.solid demo. Windows rong giu Lumelle.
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
      // Windows Lumelle token hoa (vong 3): NGUON TOKEN DUY NHAT cho
      // shell/dashboard/moi man trong (xoa vitreaColors cuc bo tung man).
      // Thong so demo: dark --bg #160d16 --text #fff8f3 --muted #e3c3ca
      // --glass .13/.055 --line .18 --field rgba(20,12,22,.34);
      // light --bg #fff4ec --text #2b1720 --muted #76545e --glass
      // .78/.48 --line rgba(90,40,55,.16) --field rgba(255,255,255,.65).
      const solid = glassDensity === "regular";
      const soft = `${accent.accent}2E`;
      if (winTheme === "light") {
        return {
          ...base,
          primary: accent.accent,
          accent2: accent.accent2,
          onAccent: "#35101F",
          background: "#FFF4EC",
          surface: solid ? "rgba(255,255,255,0.86)" : "rgba(255,255,255,0.62)",
          surface2: solid ? "rgba(255,255,255,0.74)" : "rgba(255,255,255,0.48)",
          modalSurface: "rgba(255,251,247,0.98)",
          foreground: "#2B1720",
          muted: "#76545E",
          border: "rgba(90,40,55,0.16)",
          success: "#047857",
          warning: "#B45309",
          error: "#BE123C",
          info: accent.accent,
          primarySoft: soft,
          selectedBg: soft,
          selectedBorder: `${accent.accent}59`,
          successSoft: "rgba(5,150,105,0.12)",
          errorSoft: "rgba(225,29,72,0.10)",
          warningSoft: "rgba(217,119,6,0.12)",
          infoSoft: soft,
          glassRegular: solid ? "rgba(255,255,255,0.92)" : "rgba(255,255,255,0.78)",
          glassClear: solid ? "rgba(255,255,255,0.80)" : "rgba(255,255,255,0.55)",
          glassIdentity: "#FFFFFF",
          glassProminent: accent.accent2,
          glassBorderDark: "rgba(90,40,55,0.22)",
          glassSpecular: "rgba(255,255,255,0.96)",
        };
      }
      return {
        ...base,
        primary: accent.accent,
        accent2: accent.accent2,
        onAccent: "#35101F",
        background: "rgba(20,12,22,0.34)",
        surface: solid ? "rgba(255,255,255,0.11)" : "rgba(255,255,255,0.07)",
        surface2: solid ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.10)",
        modalSurface: "rgba(32,18,32,0.97)",
        foreground: "#FFF8F3",
        muted: "#E3C3CA",
        border: solid ? "rgba(255,255,255,0.26)" : "rgba(255,255,255,0.18)",
        success: "#34D399",
        warning: "#FFD166",
        error: "#FB7185",
        info: accent.accent,
        primarySoft: soft,
        selectedBg: "rgba(255,255,255,0.16)",
        selectedBorder: "rgba(255,255,255,0.22)",
        successSoft: "rgba(74,222,128,0.16)",
        errorSoft: "rgba(251,113,133,0.16)",
        warningSoft: "rgba(255,209,102,0.16)",
        infoSoft: soft,
        glassRegular: solid ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.10)",
        glassClear: solid ? "rgba(255,255,255,0.11)" : "rgba(255,255,255,0.07)",
        glassIdentity: "#FFFFFF",
        glassProminent: accent.accent2,
        glassBorderDark: "rgba(0,0,0,0.42)",
        glassSpecular: "rgba(255,255,255,0.78)",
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
  }, [colorScheme, glassDensity, isPhone, winTheme, accent]);

  const applyScheme = useCallback((scheme: ColorScheme) => {
    nativewindColorScheme.set(scheme);
    Appearance.setColorScheme?.(scheme);
    if (Platform.OS === "web" && typeof document !== "undefined" && document.documentElement && document.body) {
      const root = document.documentElement;
      // Windows rong: data-theme theo Lumelle Tối/Sáng (input CSS doc
      // data-theme); phone giu dark (ao trang doc media hep rieng).
      const domTheme = isPhone ? scheme : winTheme;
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
      const pageBg = isPhone ? (scheme === "dark" ? "#D3E4F8" : palette.background) : winTheme === "light" ? "#FFF4EC" : "#160D16";
      root.style.backgroundColor = pageBg;
      document.body.style.backgroundColor = pageBg;
      // Nen suong Obsidian chi phone web hep (overscroll/chuyen tab);
      // Windows rong xoa anh nen, giu Lumelle phang nhu cu.
      const pageImg = isPhone && scheme === "dark"
        ? "linear-gradient(180deg, #9EC6F8 0, #D3E4F8 230px, #F1F2F5 440px)"
        : "";
      root.style.backgroundImage = pageImg;
      document.body.style.backgroundImage = pageImg;
    }
  }, [isPhone, winTheme]);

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
      winTheme,
      setWinTheme,
      accent,
      setAccent,
      colors,
    }),
    [colorScheme, setColorScheme, glassDensity, setGlassDensity, reducedMotion, setReducedMotion, winTheme, setWinTheme, accent, setAccent, colors],
  );

  return (
    <ThemeContext.Provider value={value}>
      <View
        style={[
          { flex: 1, backgroundColor: isPhone ? (colorScheme === "dark" ? "#F1F2F5" : undefined) : winTheme === "light" ? "#FFF4EC" : "#160D16" },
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
            <View pointerEvents="none" style={[liquidBackdrop, { backgroundColor: winTheme === "light" ? "#FFF4EC" : "#160D16" }]} />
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
