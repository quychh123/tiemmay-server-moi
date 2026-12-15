import React, { useRef } from "react";
import { Animated } from "react-native";
import type { BottomTabBarButtonProps } from "expo-router/js-tabs";
import { PlatformPressable } from "expo-router/react-navigation";
import * as Haptics from "expo-haptics";

/** Interactive Liquid Glass cho bottom nav: nảy khi chạm.
 *  PlatformPressable thường ở ngoài giữ nguyên style flex của tab bar
 *  (Animated wrapper làm mất flex — NO-GO V1 15/12), Animated.View
 *  ở trong chỉ scale nội dung icon+nhãn. */
export function HapticTab(props: BottomTabBarButtonProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const animate = (pressed: boolean) =>
    Animated.spring(scale, { toValue: pressed ? 0.92 : 1, useNativeDriver: true, speed: 42, bounciness: pressed ? 0 : 8 }).start();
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
