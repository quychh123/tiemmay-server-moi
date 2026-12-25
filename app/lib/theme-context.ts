import { createContext, useContext } from "react";

import type { ColorScheme, ThemeColorPalette } from "@/constants/theme";

/**
 * Context theme nhẹ, tách khỏi theme-provider (checker NO-GO 16/12):
 * theme-provider kéo nativewind, vitest không transform được nên mọi
 * màn import liquid-glass/use-colors vỡ nạp test. File này chỉ giữ
 * context + hook đọc; ThemeProvider (nativewind/AsyncStorage) vẫn ở
 * theme-provider.tsx và ghi vào đúng context này — một implementation.
 */
export type GlassDensity = "clear" | "regular";

export type ThemeContextValue = {
  colorScheme: ColorScheme;
  setColorScheme: (scheme: ColorScheme) => void;
  glassDensity: GlassDensity;
  setGlassDensity: (density: GlassDensity) => void;
  reducedMotion: boolean;
  setReducedMotion: (v: boolean) => void;
  colors: ThemeColorPalette;
};

export const ThemeContext = createContext<ThemeContextValue | null>(null);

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
