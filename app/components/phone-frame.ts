import { Platform, useWindowDimensions } from "react-native";

/**
 * Khung điện thoại: native hoặc web màn hẹp < 700. Tách riêng khỏi
 * android-shell để màn Đơn hàng/Sổ quỹ dùng mà không kéo PeriodBar/
 * store-provider vào chuỗi import (test vitest vỡ expo-modules-core).
 */
export function useIsPhoneFrame(): boolean {
  const { width } = useWindowDimensions();
  return Platform.OS !== "web" || width < 700;
}
