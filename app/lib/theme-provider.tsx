import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Appearance, Platform, useWindowDimensions, View } from "react-native";
import { colorScheme as nativewindColorScheme, vars } from "nativewind";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Colors, SchemeColors, type ColorScheme, type ThemeColorPalette } from "@/constants/theme";

export type GlassDensity = "clear" | "regular";
export const GLASS_DENSITY_KEY = "tiemmay-liquid-glass-density";
type ThemeContextValue = {
  colorScheme: ColorScheme;
  setColorScheme: (scheme: ColorScheme) => void;
  glassDensity: GlassDensity;
  setGlassDensity: (density: GlassDensity) => void;
  reducedMotion: boolean;
  setReducedMotion: (v: boolean) => void;
  colors: ThemeColorPalette;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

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
  const setGlassDensity = useCallback((density: GlassDensity) => {
    setGlassDensityState(density);
    AsyncStorage.setItem(GLASS_DENSITY_KEY, density).catch(() => {});
  }, []);
  const colors = useMemo<ThemeColorPalette>(() => {
    const base = Colors[colorScheme];
    if (colorScheme !== "dark" || glassDensity === "clear") return base;
    if (!isPhone) {
      // Windows rộng Kính đặc (redo W1): đặc hơn kính trong nhưng vẫn
      // tối gần đen, không xám #2F3742 dày như bản anh chê. Phone giữ cũ.
      return {
        ...base,
        surface: "rgba(255,255,255,0.1)",
        surface2: "rgba(255,255,255,0.08)",
        modalSurface: "rgba(10,14,22,0.985)",
        glassClear: "rgba(255,255,255,0.1)",
        glassRegular: "rgba(10,14,22,0.94)",
        border: "rgba(255,255,255,0.26)",
        muted: "rgba(255,255,255,0.82)",
      };
    }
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
      root.dataset.theme = scheme;
      root.classList.toggle("dark", scheme === "dark");
      const palette = SchemeColors[scheme];
      Object.entries(palette).forEach(([token, value]) => {
        root.style.setProperty(`--color-${token}`, value);
      });
      // Nền trang phải khớp tông theme: lúc chuyển tab mà navigator chưa
      // kịp render (đang tải chunk) thì phần hiện ra là body/html — mặc
      // định trắng nên lóe trắng chói trên nền tối của app (VC10.1).
      // Nay nền theme đã sáng (#F1F5F9) nên phần hiện ra vẫn khớp tông.
      const pageBg = scheme === "dark" ? ("#05070C") : palette.background;
      root.style.backgroundColor = pageBg;
      document.body.style.backgroundColor = pageBg;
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
          { flex: 1, backgroundColor: colorScheme === "dark" ? ("#05070C") : undefined },
          themeVariables,
        ]}
      >
        {colorScheme === "dark" ? (
          // Checker 15/12: bỏ orb/vòng ellipse nền (cạnh cứng tạo vòng
          // cong trên Android/Windows, demo là gradient mềm). Nền phẳng
          // tối demo: phone #0B1020, Windows #05070C, không đốm trang trí.
          <View pointerEvents="none" style={[liquidBackdrop, { backgroundColor: isPhone ? "#0B1020" : "#05070C" }]} />
        ) : null}
        {children}
      </View>
    </ThemeContext.Provider>
  );
}

export function useThemeContext(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useThemeContext must be used within ThemeProvider");
  }
  return ctx;
}
export function useThemeContextOptional() {
  return useContext(ThemeContext);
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
