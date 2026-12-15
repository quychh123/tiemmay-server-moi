import { Colors, type ColorScheme, type ThemeColorPalette } from "@/constants/theme";
import { useThemeContextOptional } from "@/lib/theme-provider";
import { useColorScheme } from "./use-color-scheme";

/** Palette hiện tại, gồm mật độ Kính trong/Kính đặc từ ThemeProvider. */
export function useColors(colorSchemeOverride?: ColorScheme): ThemeColorPalette {
  const ctx = useThemeContextOptional();
  const colorSchema = useColorScheme();
  if (!colorSchemeOverride && ctx) return ctx.colors;
  const scheme = (colorSchemeOverride ?? colorSchema ?? "light") as ColorScheme;
  return Colors[scheme];
}
