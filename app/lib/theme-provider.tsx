import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Appearance, Platform, useWindowDimensions, View } from "react-native";
import { colorScheme as nativewindColorScheme, vars } from "nativewind";

import { SchemeColors, type ColorScheme } from "@/constants/theme";

type ThemeContextValue = {
  colorScheme: ColorScheme;
  setColorScheme: (scheme: ColorScheme) => void;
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
  // (native) hoặc web màn hẹp < 700 dùng scheme dark Liquid; Windows
  // màn rộng giữ Sáng Coban. setColorScheme (theme-lab dev) ghi đè tạm.
  const [override, setColorSchemeState] = useState<ColorScheme | null>(null);
  // Hydration web (checker V2): HTML tĩnh render với width=0 nên scheme
  // theo width làm server dark/backdrop, client 1440 light -> React #418.
  // Render đầu web xác định "light" (khớp HTML tĩnh), sau mount mới theo
  // width: màn hẹp Liquid, Windows rộng Coban. Native không hydration.
  const [hydrated, setHydrated] = useState(Platform.OS !== "web");
  useEffect(() => { setHydrated(true); }, []);
  const phoneScheme: ColorScheme =
    Platform.OS === "web" && !hydrated ? "light" : Platform.OS !== "web" || width < 700 ? "dark" : "light";
  const colorScheme = override ?? phoneScheme;

  const applyScheme = useCallback((scheme: ColorScheme) => {
    nativewindColorScheme.set(scheme);
    Appearance.setColorScheme?.(scheme);
    if (typeof document !== "undefined") {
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
      root.style.backgroundColor = scheme === "dark" ? "#2F3742" : palette.background;
      document.body.style.backgroundColor = scheme === "dark" ? "#2F3742" : palette.background;
    }
  }, []);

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
        "color-primary": SchemeColors[colorScheme].primary,
        "color-background": SchemeColors[colorScheme].background,
        "color-surface": SchemeColors[colorScheme].surface,
        "color-surface2": SchemeColors[colorScheme].surface2,
        "color-modalSurface": SchemeColors[colorScheme].modalSurface,
        "color-foreground": SchemeColors[colorScheme].foreground,
        "color-muted": SchemeColors[colorScheme].muted,
        "color-border": SchemeColors[colorScheme].border,
        "color-success": SchemeColors[colorScheme].success,
        "color-warning": SchemeColors[colorScheme].warning,
        "color-error": SchemeColors[colorScheme].error,
        "color-info": SchemeColors[colorScheme].info,
        "color-primarySoft": SchemeColors[colorScheme].primarySoft,
        "color-successSoft": SchemeColors[colorScheme].successSoft,
        "color-errorSoft": SchemeColors[colorScheme].errorSoft,
        "color-warningSoft": SchemeColors[colorScheme].warningSoft,
        "color-infoSoft": SchemeColors[colorScheme].infoSoft,
      }),
    [colorScheme],
  );

  const value = useMemo(
    () => ({
      colorScheme,
      setColorScheme,
    }),
    [colorScheme, setColorScheme],
  );

  return (
    <ThemeContext.Provider value={value}>
      <View
        style={[
          { flex: 1, backgroundColor: colorScheme === "dark" ? "#2F3742" : undefined },
          themeVariables,
        ]}
      >
        {colorScheme === "dark" ? (
          <View pointerEvents="none" style={liquidBackdrop}>
            <View pointerEvents="none" style={{ position: "absolute", width: 280, height: 280, borderRadius: 999, top: -120, right: -80, backgroundColor: "rgba(217,180,120,0.16)" }} />
            <View pointerEvents="none" style={{ position: "absolute", width: 320, height: 320, borderRadius: 999, bottom: -150, left: -110, backgroundColor: "rgba(120,72,40,0.20)" }} />
            <View pointerEvents="none" style={{ position: "absolute", width: 520, height: 190, borderRadius: 999, top: 180, left: -160, borderWidth: 14, borderColor: "rgba(255,255,255,0.10)", transform: [{ rotate: "-24deg" }] }} />
            <View pointerEvents="none" style={{ position: "absolute", width: 540, height: 200, borderRadius: 999, bottom: 120, right: -180, borderWidth: 10, borderColor: "rgba(217,180,120,0.14)", transform: [{ rotate: "28deg" }] }} />
          </View>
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
