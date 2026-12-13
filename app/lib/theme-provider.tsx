import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Appearance, View } from "react-native";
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
  const [colorScheme, setColorSchemeState] = useState<ColorScheme>("light");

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
      root.style.backgroundColor = palette.background;
      document.body.style.backgroundColor = palette.background;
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
      <View style={[{ flex: 1 }, themeVariables]}>{children}</View>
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
