import React, { useEffect, useRef } from "react";
import { Animated, Easing, useWindowDimensions } from "react-native";
import { DEMO_MOTION } from "@/lib/motion";
import { useThemeContextOptional } from "@/lib/theme-context";
import type { BottomTabBarButtonProps } from "expo-router/js-tabs";
import { PlatformPressable } from "expo-router/react-navigation";
import * as Haptics from "expo-haptics";

/** Interactive Liquid Glass cho bottom nav: nảy khi chạm.
 *  PlatformPressable thường ở ngoài giữ nguyên style flex của tab bar
 *  (Animated wrapper làm mất flex — NO-GO V1 15/12), Animated.View
 *  ở trong chỉ scale nội dung icon+nhãn. */
export function HapticTab(props: BottomTabBarButtonProps) {
  const { width } = useWindowDimensions();
  const narrow = width < 700;
  const selected = !!(props as any).accessibilityState?.selected;
  // Name Pill 18/12: tab active phong 1.07 spring .3s (demo .nav-it.on
  // scale icon 1.08/ten 1.07), chi man hep; Windows rong giu nguyen.
  // Vong 2: Giam chuyen dong tat phong/nay Name Pill (demo html.reduced).
  const reducedMotion = useThemeContextOptional()?.reducedMotion ?? false;
  const restScale = narrow && selected && !reducedMotion ? 1.07 : 1;
  const scale = useRef(new Animated.Value(restScale)).current;
  useEffect(() => {
    if (reducedMotion) { scale.setValue(restScale); return; }
    Animated.timing(scale, { toValue: restScale, duration: DEMO_MOTION.navLensMs, easing: Easing.bezier(...DEMO_MOTION.easeLens), useNativeDriver: true }).start();
  }, [restScale, scale, reducedMotion]);
  const animate = (pressed: boolean) => {
    if (reducedMotion) { scale.setValue(restScale); return; }
    Animated.timing(scale, { toValue: pressed ? DEMO_MOTION.navPressScale : restScale, duration: pressed ? DEMO_MOTION.navPressMs : 220, easing: pressed ? Easing.bezier(...DEMO_MOTION.easeOut) : Easing.bezier(...DEMO_MOTION.easeIcon), useNativeDriver: true }).start();
  };
  const { children, style, onPressIn, onPressOut, ...rest } = props as any;
  return (
    <PlatformPressable
      {...rest}
      style={style}
      onPressIn={(ev: any) => {
        animate(true);
        if (process.env.EXPO_OS === "ios") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPressIn?.(ev);
      }}
      onPressOut={(ev: any) => {
        animate(false);
        onPressOut?.(ev);
      }}
    >
      <Animated.View
        testID="glass-nav-press-inner"
        style={{
          // Không width/height % (họ lỗi giãn Yoga 15/12): tab button
          // definite nên flex:1 + stretch lấp đúng ô tab.
          flex: 1,
          alignSelf: "stretch",
          alignItems: "center",
          justifyContent: "center",
          transform: [{ scale }],
        }}
      >
        {children}
      </Animated.View>
    </PlatformPressable>
  );
}
