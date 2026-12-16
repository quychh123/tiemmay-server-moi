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

/** Windows Lumelle (demo 16/12): Tối/Sáng + 6 màu nhấn, nhớ lựa chọn. */
export type WinTheme = "dark" | "light";
export type LumelleAccent = { name: string; accent: string; accent2: string };
export const LUMELLE_ACCENTS: LumelleAccent[] = [
  { name: "Rose", accent: "#FF7A90", accent2: "#FFD166" },
  { name: "Coral", accent: "#FB7185", accent2: "#FDBA74" },
  { name: "Green", accent: "#34D399", accent2: "#A3E635" },
  { name: "Teal", accent: "#2DD4BF", accent2: "#67E8F9" },
  { name: "Ocean", accent: "#60A5FA", accent2: "#A78BFA" },
  { name: "Grape", accent: "#A78BFA", accent2: "#F0ABFC" },
];

export function isHexColor(v: string): boolean { return /^#[0-9a-fA-F]{6}$/.test(v); }
export function customAccent(accent: string, accent2: string): LumelleAccent | null {
  if (!isHexColor(accent) || !isHexColor(accent2)) return null;
  return { name: "Custom", accent: accent.toUpperCase(), accent2: accent2.toUpperCase() };
}
export function parseStoredAccent(v: string | null): LumelleAccent | null {
  if (!v) return null;
  const preset = LUMELLE_ACCENTS.find((a) => a.name === v);
  if (preset) return preset;
  try { const o = JSON.parse(v); return customAccent(String(o?.accent ?? ""), String(o?.accent2 ?? "")); } catch { return null; }
}
export function serializeAccent(a: LumelleAccent): string {
  return a.name === "Custom" ? JSON.stringify({ accent: a.accent, accent2: a.accent2 }) : a.name;
}

export type ThemeContextValue = {
  colorScheme: ColorScheme;
  setColorScheme: (scheme: ColorScheme) => void;
  glassDensity: GlassDensity;
  setGlassDensity: (density: GlassDensity) => void;
  reducedMotion: boolean;
  setReducedMotion: (v: boolean) => void;
  /** Chỉ Windows rộng dùng; điện thoại giữ tông trắng cao cấp. */
  winTheme: WinTheme;
  setWinTheme: (v: WinTheme) => void;
  accent: LumelleAccent;
  setAccent: (v: LumelleAccent) => void;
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
