/**
 * Web: luôn "dark" — app chỉ có 1 theme duy nhất (mẫu 2 tối).
 * Trước đây hook này đọc scheme hệ thống của trình duyệt nên các màn
 * dùng useColors() trên web sáng theo máy (trong khi ThemeProvider trên
 * native đã ép dark). Không cần hydration: giá trị là hằng số.
 */
export function useColorScheme() {
  return "dark" as const;
}
