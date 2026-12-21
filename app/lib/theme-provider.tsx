import { useCallback, useEffect, useMemo, useState } from "react";
import { Appearance, Platform, useWindowDimensions, View } from "react-native";
import { colorScheme as nativewindColorScheme, vars } from "nativewind";

import AsyncStorage from "@react-native-async-storage/async-storage";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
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
      const solid = glassDensity === "regular";
      return {
        ...base,
        primary: "#F4F7FA",
        background: "transparent",
        surface: solid ? "rgba(27,29,32,0.96)" : "rgba(255,255,255,0.06)",
        surface2: solid ? "rgba(27,29,32,0.92)" : "rgba(255,255,255,0.10)",
        modalSurface: "#15181C", // dac: modal phone khong xuyen chu man sau (21/12)
        foreground: "#F4F7FA",
        muted: "#A9B4BE",
        border: "rgba(255,255,255,0.12)",
        success: "#8FD3A6",
        warning: "#F0A93B",
        error: "#E8948A",
        info: "#A9B4BE",
        primarySoft: "rgba(255,255,255,0.10)",
        selectedBg: "rgba(255,255,255,0.14)",
        selectedBorder: "rgba(255,255,255,0.16)",
        successSoft: "rgba(255,255,255,0.10)",
        errorSoft: "rgba(255,255,255,0.10)",
        warningSoft: "rgba(255,255,255,0.10)",
        infoSoft: "rgba(255,255,255,0.10)",
        glassRegular: solid ? "rgba(27,29,32,0.96)" : "rgba(255,255,255,0.06)",
        glassClear: solid ? "rgba(27,29,32,0.92)" : "rgba(255,255,255,0.10)",
        glassIdentity: "#F4F7FA",
        glassProminent: "#F4F7FA",
        glassBorderDark: "rgba(255,255,255,0.12)",
        glassSpecular: "rgba(255,255,255,0.12)",
        accent2: "#F4F7FA",
        onAccent: "#0B0C0E",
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
      const pageBg = isPhone ? (scheme === "dark" ? "#0B0C0E" : palette.background) : winTheme === "light" ? "#FFF4EC" : "#160D16";
      root.style.backgroundColor = pageBg;
      document.body.style.backgroundColor = pageBg;
      // Nen suong Obsidian chi phone web hep (overscroll/chuyen tab);
      // Windows rong xoa anh nen, giu Lumelle phang nhu cu.
      const pageImg = isPhone && scheme === "dark"
        ? "radial-gradient(120% 60% at 50% -10%, #445664 0%, #1B1D20 42%, #0B0C0E 78%)"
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
          { flex: 1, backgroundColor: isPhone ? (colorScheme === "dark" ? "#0B0C0E" : undefined) : winTheme === "light" ? "#FFF4EC" : "#160D16" },
          themeVariables,
        ]}
      >
        {colorScheme === "dark" ? (
          // Checker 15/12: bỏ orb/vòng ellipse nền (cạnh cứng tạo vòng
          // cong trên Android/Windows, demo là gradient mềm). Nền phẳng
          // tối demo: phone #0B1020, Windows #05070C, không đốm trang trí.
          isPhone ? (
            // Obsidian Mist 21/12 (sua nen sau BAN 1119 anh bao "ra
            // den"): 2 lop tinh react-native-svg (da co trong APK
            // VC19, khong native module moi, khong blur/animation).
            // Lop 1 linear doc demo phieu #22303C -> #14181C 45% ->
            // #0B0C0E 75% toan chieu ngang de goc/hai ben khong den
            // phang. Lop 2 ellipse suong demo tong 120% x 60% tai
            // 50% -10% #445664 -> #1B1D20 42% -> trong 78%, dang %
            // nhu squircle-icon de native/web doc giong nhau (ban
            // 1119 dung r tron 0.85: ellipse hep/dai, hai ben den).
            <View pointerEvents="none" style={liquidBackdrop}>
              <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
                <Defs>
                  <LinearGradient id="obsidian-base" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#22303C" />
                    <Stop offset="0.45" stopColor="#14181C" />
                    <Stop offset="0.75" stopColor="#0B0C0E" />
                    <Stop offset="1" stopColor="#0B0C0E" />
                  </LinearGradient>
                  <RadialGradient id="obsidian-mist" cx="50%" cy="-10%" rx="120%" ry="60%">
                    <Stop offset="0" stopColor="#445664" stopOpacity={0.95} />
                    <Stop offset="0.42" stopColor="#2E3E4C" stopOpacity={0.55} />
                    <Stop offset="0.78" stopColor="#0B0C0E" stopOpacity={0} />
                    <Stop offset="1" stopColor="#0B0C0E" stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Rect x={0} y={0} width={100} height={100} fill="url(#obsidian-base)" />
                <Rect x={0} y={0} width={100} height={100} fill="url(#obsidian-mist)" />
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
