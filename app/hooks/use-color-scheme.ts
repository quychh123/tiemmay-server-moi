import { useThemeContext } from "@/lib/theme-context";

export function useColorScheme() {
  return useThemeContext().colorScheme;
}
