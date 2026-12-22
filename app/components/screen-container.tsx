import { View, type ViewProps } from "react-native";
import { SafeAreaView, useSafeAreaInsets, type Edge } from "react-native-safe-area-context";

import { useColors } from "@/hooks/use-colors";
import { ScrollEdgeFade } from "@/components/liquid-glass";
import { cn } from "@/lib/utils";

export interface ScreenContainerProps extends ViewProps {
  /**
   * SafeArea edges to apply. Defaults to ["top", "left", "right"].
   * Bottom is typically handled by Tab Bar.
   */
  edges?: Edge[];
  /**
   * Tailwind className for the content area.
   */
  className?: string;
  /**
   * Additional className for the outer container (background layer).
   */
  containerClassName?: string;
  /**
   * Additional className for the SafeAreaView (content layer).
   */
  safeAreaClassName?: string;
}

/**
 * A container component that properly handles SafeArea and background colors.
 *
 * The outer View extends to full screen (including status bar area) with the background color,
 * while the inner SafeAreaView ensures content is within safe bounds.
 *
 * Usage:
 * ```tsx
 * <ScreenContainer className="p-4">
 *   <Text className="text-2xl font-bold text-foreground">
 *     Welcome
 *   </Text>
 * </ScreenContainer>
 * ```
 */
export function ScreenContainer({
  children,
  edges = ["top", "left", "right"],
  className,
  containerClassName,
  safeAreaClassName,
  style,
  ...props
}: ScreenContainerProps) {
  const colors = useColors();
  return (
    <View
      // Nền lấy thẳng từ bảng màu inline (colors.background) thay vì class
      // Tailwind bg-background: class đó đọc var(--color-background) mà
      // wrapper của ThemeProvider đang giữ giá trị LIGHT (#F1F5F9) dù app
      // đang ở dark — nên nền trang sáng chói trong khi thẻ nội dung tối
      // (VC10.1). Inline thì luôn khớp tông với mọi màu inline khác.
      style={{ backgroundColor: colors.background }}
      className={cn(
        "flex-1",
        containerClassName
      )}
      {...props}
    >
      <SafeAreaView
        edges={edges}
        className={cn("flex-1", safeAreaClassName)}
        style={style}
      >
        <View className={cn("flex-1", className)}>{children}<ScrollEdgeFade edge="top" /><ScrollEdgeFade edge="bottom" /></View>
      </SafeAreaView>
    </View>
  );
}

/** Inset đáy thật (thanh hệ thống) cho thanh giỏ/nav nổi màn hẹp. */
export function useBottomInset(): number {
  return useSafeAreaInsets().bottom;
}

/** Inset đỉnh thật (thanh trạng thái) cho tiêu đề form toàn màn phone. */
export function useTopInset(): number {
  return useSafeAreaInsets().top;
}
