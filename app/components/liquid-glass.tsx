import React, { startTransition, useEffect, useRef, useState } from "react";
import * as RN from "react-native";
import type {
  LayoutChangeEvent,
  PressableProps,
  StyleProp,
  ViewStyle,
} from "react-native";

const Pressable: any = "Pressable" in RN ? (RN as any).Pressable : ViewFallback;
const Text: any = "Text" in RN ? (RN as any).Text : ViewFallback;
const View: any = "View" in RN ? (RN as any).View : ViewFallback;
const StyleSheet: any = "StyleSheet" in RN ? (RN as any).StyleSheet : { create: (x: any) => x, flatten: (x: any) => (Array.isArray(x) ? Object.assign({}, ...x.filter(Boolean)) : x) };
function ViewFallback(props: any) { return props.children ?? null; }
// Test mock react-native không có Animated: fallback tĩnh để import không vỡ.
const Animated: any = ("Animated" in RN ? (RN as any).Animated : undefined) ?? {
  Value: class { constructor(_v: number) {} setValue(_v: number) {} interpolate() { return 0; } },
  View,
  createAnimatedComponent: (c: any) => c,
  spring: () => ({ start: (cb?: any) => cb?.() }),
  timing: () => ({ start: (cb?: any) => cb?.() }),
  parallel: (a: any[]) => ({ start: (cb?: any) => { a.forEach((x) => x.start?.()); cb?.(); } }),
};
import { useColors } from "@/hooks/use-colors";
import { useThemeContextOptional } from "@/lib/theme-context";
import { DEMO_MOTION } from "@/lib/motion";
import { OBSIDIAN } from "@/lib/obsidian";

/**
 * Liquid Glass kiểu SwiftUI giả lập bằng JS/RN sẵn có (anh chốt 15/12):
 * Regular/Clear/Identity/Prominent, interactive press, union segmented
 * lens trượt, materialize modal/sheet, scroll-edge fade. Không blur thật,
 * không native module mới; Windows V45 giữ hành vi Pressable cũ.
 */
export type GlassVariant = "regular" | "clear" | "identity" | "prominent";

/**
 * Nền mờ/trong suốt: Android elevation vẽ bóng sau view và bóng lộ qua
 * nền mờ bên trong bounds thành khối chữ nhật cứng (ảnh máy thật
 * 1812: khối trắng trong thẻ KPI/chart/nav; CSS box-shadow bị cắt
 * ngoài border-box nên web không lộ). Nền đặc mới được elevation.
 */
export function isTranslucentBg(color: unknown): boolean {
  if (typeof color !== "string" || color === "transparent") return true;
  const m = color.match(/^rgba?\(([^)]+)\)$/i);
  if (m) {
    const parts = m[1].split(",").map((x) => x.trim());
    return parts.length < 4 ? false : Number(parts[3]) < 0.98;
  }
  const hex = color.match(/^#([0-9a-f]{8})$/i);
  if (hex) return parseInt(hex[1].slice(6), 16) < 250;
  return false;
}

export function GlassPressable({
  style,
  children,
  disabled,
  onPressIn,
  onPressOut,
  onLayout,
  glassVariant,
  ...props
}: PressableProps & { glassVariant?: GlassVariant }) {
  const colors = useColors();
  const reducedMotion = useThemeContextOptional()?.reducedMotion ?? false;
  const liquid = colors.background === "transparent";
  // Windows (web rong, khong liquid): demo V45 nav/button active
  // scale(.98); truoc day press scale chi chay o liquid nen Windows
  // bat chuyen dong van dung yen. Giam chuyen dong thi tat.
  const pressAnim = liquid || (RN as any).Platform?.OS === "web";
  // Kinh trong suot: phone foreground #F4F7FA; Windows rong
  // foreground V45 khac -> prominent/shadow giu nguyen ben wide.
  const phoneDark = colors.foreground === "#0A0B0F";
  const scale = useRef(new Animated.Value(1)).current;
  // Bat Giam giua luc dang nhan: animate() bi chan nen scale
  // ket o trang thai nhan. Reset ngay khi reducedMotion bat.
  useEffect(() => {
    if (!reducedMotion) return;
    scale.setValue(1);
  }, [reducedMotion, scale]);
  const [outerWidth, setOuterWidth] = useState(0);
  const animate = (pressed: boolean) => {
    if (!pressAnim || disabled || reducedMotion) return;
    Animated.parallel([
      Animated.timing(scale, {
        toValue: pressed ? 0.98 : 1,
        duration: pressed ? (phoneDark ? DEMO_MOTION.pressMs : 180) : 220,
        easing: pressed
          ? (RN as any).Easing?.bezier(...DEMO_MOTION.easeOut)
          : (RN as any).Easing?.bezier(...(phoneDark ? DEMO_MOTION.easeIcon : DEMO_MOTION.easeOut)),
        useNativeDriver: true,
      }),
    ]).start();
  };
  // NO-GO V1 15/12: Animated wrapper quanh Pressable + style
  // function làm mất flex/width của caller trên web (nút segmented thành
  // flex 0 0 auto, nhãn dồn trái chồng chữ, lens lệch). Kiến trúc đúng:
  // Pressable THƯỜNG ở ngoài giữ nguyên style layout caller (flex/width/
  // align/padding/nền), Animated.View ở trong chỉ scale nội dung và copy
  // hướng trục/căn/gap của caller để row card/chip/stepper không vỡ.
  // Máy thật 15/12 bản 0927: inner flexGrow:1 + alignSelf stretch khiến
  // Yoga native trong ScrollView kéo nút/thẻ giãn hết chiều cao còn lại
  // (nút "+ Nhập thêm" selectedBg thành cột vàng full màn, Kho trống).
  // Bản 1100 đổi sang width:"100%" lại giãn kiểu khác: Yoga tính % theo
  // hàng cha khi Pressable ngoài auto-width, nút "+ Nhập hàng" chiếm hết
  // headerRow, cột tiêu đề flex:1 bị bóp ~0, chữ quấn dọc làm header cao
  // nửa màn, tổng vốn/tìm kiếm rơi sau nav. Web CSS không lộ cả hai.
  // Bản 1132 lại lộ họ thứ ba: inner flexGrow NGANG khi outer row làm
  // nút auto-width "Xem đơn" giãn tràn phải, bóp info giỏ về ~0, thanh
  // giỏ cao phủ danh sách (ảnh 11:41). Luật cuối: inner KHÔNG flexGrow
  // bất kỳ trục nào, KHÔNG width/height %; chỉ alignSelf stretch NGANG
  // (Pressable mặc định cột nên stretch là chiều ngang), cao theo nội
  // dung. Outer definite/full-width vẫn lấp ngang nhờ stretch, outer
  // auto-width shrink-wrap theo nội dung. Inner giữ flexShrink:1 +
  // minWidth:0 (chỉ co): bỏ shrink thì thẻ row meta dài (SKU·model·IMEI)
  // lấy min-content đẩy giá/nút ra ngoài mép phải (NO-GO checker 15/12).
  // Bản 1245 lộ họ thứ tư (ảnh 12:54): outer ROW full-width (dòng món
  // Bán nhanh) mà inner chỉ shrink không grow thì Yoga đo inner theo nội
  // dung, cột tên flex:1 sập ~0, tên biến mất, stepper dồn trái. Luật
  // cuối: inner row nhận bề rộng PX đo thật từ onLayout outer trừ
  // padding/border — row full-width lấp đúng để cột flex:1 phân phối,
  // nút auto-width (Xem đơn/Nhập hàng) giữ đúng bề rộng nội dung đã đo,
  // không flexGrow/width% nên không giãn họ cũ. Outer cột: stretch ngang.
  const baseStyle = typeof style === "function" ? (style as any)({ pressed: false }) : style;
  const flat = StyleSheet.flatten(baseStyle) ?? {};
  const prominent =
    liquid &&
    (glassVariant === "prominent" ||
      flat.backgroundColor === colors.primary ||
      flat.backgroundColor === "#0F766E" || flat.backgroundColor === "#0A7AFF");
  const padH = flat.paddingHorizontal ?? flat.padding ?? 0;
  const padLeft = flat.paddingLeft ?? padH;
  const padRight = flat.paddingRight ?? padH;
  // Prominent tự thêm borderWidth:1 ở outerStyle: phải trừ cả border đó,
  // thiếu 2px thì inner rộng hơn content box, outer auto-width nở 2px mỗi
  // vòng onLayout thành vòng lặp giãn (probe Kho/giỏ FAIL 15/12).
  const borderEach = flat.borderWidth ?? (prominent ? 1 : 0);
  const borderH = (flat.borderLeftWidth ?? borderEach) + (flat.borderRightWidth ?? borderEach);
  const innerWidth =
    flat.flexDirection === "row" && outerWidth > 0
      ? Math.max(0, outerWidth - padLeft - padRight - borderH)
      : undefined;
  // Fix khoi trang 16/12: Android nen mo -> elevation 0 (moi nut kinh).
  const androidTranslucent =
    (RN as any).Platform?.OS === "android" && !prominent && isTranslucentBg(flat.backgroundColor);
  const outerStyle = (state: any) => {
    const base = typeof style === "function" ? (style as any)(state) : style;
    return [
      base,
      liquid
        ? {
            // Caller dat shadowColor rieng (glow glacier nut Luu phieu
            // demo Obsidian 21/12) thi giu, khong de den.
            shadowColor: flat.shadowColor ?? (phoneDark ? "#1F3A5F" : "#000000"),
            shadowOffset: flat.shadowOffset ?? { width: 0, height: prominent ? 8 : 4 },
            shadowOpacity: flat.shadowOpacity ?? (phoneDark ? 0.12 : prominent ? 0.32 : 0.18),
            shadowRadius: phoneDark ? 10 : prominent ? 16 : 10,
            ...(androidTranslucent ? { elevation: 0 } : { elevation: flat.elevation ?? (phoneDark ? 2 : prominent ? 7 : 3) }),
            ...(prominent
              ? {
                  backgroundColor: phoneDark ? OBSIDIAN.cta : "rgba(250,204,21,0.30)",
                  borderColor: phoneDark ? OBSIDIAN.rim : "rgba(255,255,255,0.55)",
                  borderWidth: 1,
                }
              : null),
            ...(disabled ? { opacity: 0.45 } : null),
          }
        : null,
    ];
  };
  return (
    <Pressable
      {...props}
      disabled={disabled}
      onPressIn={(e: any) => {
        animate(true);
        onPressIn?.(e);
      }}
      onPressOut={(e: any) => {
        animate(false);
        onPressOut?.(e);
      }}
      onLayout={(e: LayoutChangeEvent) => {
        // Sua lag 16/12: be rong inner chi can cho liquid (dien thoai).
        // Windows rong moi hang/nut setState sau layout = rerender hang
        // loat khi mount panel; bo qua khi khong liquid.
        // Fix lag 18/12: innerWidth chi dung khi outer ROW; the cot
        // (luoi Ban nhanh/KPI) setState sau layout = rerender tung the
        // moi lan man hien. Chi row moi do.
        if (liquid) {
          if (flat.flexDirection === "row") {
            const w = e.nativeEvent.layout.width;
            if (w > 0 && Math.abs(w - outerWidth) > 0.5) setOuterWidth(w);
          }
        }
        onLayout?.(e);
      }}
      style={outerStyle}
    >
      {(state: any) => (
        <>
          <Animated.View
            testID="glass-press-inner"
            style={{
              alignSelf: "stretch",
              flexShrink: 1,
              minWidth: 0,
              ...(innerWidth !== undefined ? { width: innerWidth } : null),
              flexDirection: flat.flexDirection,
              alignItems: flat.alignItems,
              justifyContent: flat.justifyContent,
              gap: flat.gap,
              flexWrap: flat.flexWrap,
              transform: pressAnim ? [{ scale }] : undefined,
            }}
          >
            {typeof children === "function" ? children(state) : children}
          </Animated.View>
        </>
      )}
    </Pressable>
  );
}

export function GlassMaterialize({
  children,
  style,
  testID,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const reducedMotion = useThemeContextOptional()?.reducedMotion ?? false;
  const colors = useColors();
  const phoneDark = colors.foreground === "#0A0B0F";
  const progress = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reducedMotion) { progress.setValue(1); return; }
    // Phone giữ sheet trượt transform; Windows modal demo modalIn
    // opacity + scale .96->1 + translateY 10->0 trong .28s.
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: phoneDark ? DEMO_MOTION.sheetMs : 280,
      easing: (RN as any).Easing?.bezier(...(phoneDark ? DEMO_MOTION.easeSheet : DEMO_MOTION.easeOut)),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [progress, reducedMotion, phoneDark]);
  return (
    <Animated.View
      testID={testID}
      style={[
        style,
        phoneDark
          ? {
              transform: [
                {
                  translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [DEMO_MOTION.cartShiftPx, 0] }),
                },
              ],
            }
          : {
              opacity: progress,
              transform: [
                { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) },
                { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
              ],
            },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Rise demo trang (.panel.active .rise): .34s delay min(i,2)*22ms,
 * CHI translateY 8px, hien ngay tu frame dau (fade cu = ghost trang).
 * Màn truyền
 * active theo focus (tab lazy:false mount ẩn từ đầu, mount-only sẽ
 * chạy xong trước khi anh nhìn thấy; liquid-glass không import
 * expo-router vì kéo expo-modules-core vỡ vitest). Một implementation
 * cho Tổng quan + Bán nhanh/Sửa chữa/Giao dịch/Kho. Windows bật
 * stagger và replay khi active false->true; phone giữ chạy lần đầu.
 * Transform không chiếm chỗ Yoga nên không phá layout.
 */
export function StaggerRise({
  index,
  reducedMotion,
  enabled = true,
  active = true,
  style,
  testID,
  motion,
  children,
}: {
  index: number;
  reducedMotion?: boolean;
  enabled?: boolean;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Thong so rise rieng (Windows V45); mac dinh demo Android. */
  motion?: { ms: number; stepMs: number; shiftPx: number };
  children: React.ReactNode;
}) {
  const themeReduced = useThemeContextOptional()?.reducedMotion ?? false;
  const reduced = reducedMotion ?? themeReduced;
  // V-1 17/12: deps theo so nguyen thuy, khong theo object motion —
  // caller truyen object literal moi render thi effect chay lai,
  // the rise lai moi re-render (resize/dong bo/doi ky deu giat).
  const motionMs = motion?.ms;
  const motionStepMs = motion?.stepMs;
  const v = useRef(new Animated.Value(reduced || !enabled ? 1 : 0)).current;
  // Phone: rise chỉ chạy lần đầu để tránh lag quay tab. Windows V45:
  // demo replay stagger mỗi lần panel active; caller Windows truyền
  // motion riêng nên dùng motionMs làm dấu phân biệt, không đổi phone.
  const playedRef = useRef(false);
  const wasActiveRef = useRef(false);
  useEffect(() => {
    const becameActive = active && !wasActiveRef.current;
    wasActiveRef.current = active;
    if (!active) return;
    if (motionMs === undefined && playedRef.current) return;
    if (motionMs !== undefined && !becameActive && playedRef.current) return;
    playedRef.current = true;
    if (reduced || !enabled) {
      v.setValue(1);
      return;
    }
    v.setValue(0);
    const anim = Animated.timing(v, {
      toValue: 1,
      duration: motionMs ?? DEMO_MOTION.staggerMs,
      delay: motionStepMs !== undefined ? index * motionStepMs : Math.min(index, 2) * DEMO_MOTION.staggerStepMs,
      easing: (RN as any).Easing?.bezier(...DEMO_MOTION.easeOut),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [active, enabled, index, motionMs, motionStepMs, reduced, v]);
  if (!enabled) {
    return (
      <View testID={testID} style={style}>
        {children}
      </View>
    );
  }
  return (
    <Animated.View
      testID={testID}
      style={[
        style,
        {
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [motion?.shiftPx ?? 8, 0] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

export type GlassSegmentOption = {
  key: string;
  label: string;
  count?: number;
  disabled?: boolean;
  testID?: string;
};

/** Union segmented: một mảnh kính chung, lens vàng trượt/biến hình. */
export function GlassSegmented({
  options,
  value,
  onChange,
  testID,
  compact,
  style,
  glassLens,
  changeDelayMs = 0,
  blur = false,
}: {
  options: GlassSegmentOption[];
  value: string;
  onChange: (key: string) => void;
  testID?: string;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Demo 5.0 kỳ Tháng/Tuần: lens kính sáng thay vàng đặc. */
  glassLens?: boolean;
  /**
   * Fix lag 18/12: lens lạc quan trượt NGAY khi chạm (transform native),
   * onChange nặng (đổi kỳ tính lại summary / điều hướng hub) hoãn sau
   * 1 frame (+ changeDelayMs cho hub để lens trượt tới nơi rồi mới
   * chuyển màn) — trước đây onChange đồng bộ khóa JS thread nên lens
   * đứng im ~0,5s mới bắt đầu trượt (probe throttle 4x).
   */
  changeDelayMs?: number;
  /** Blur 1 lop nho chi thanh ky (Obsidian 10%); mac dinh khong blur. */
  blur?: boolean;
}) {
  const colors = useColors();
  const liquid = colors.background === "transparent";
  const phoneDark = colors.foreground === "#0A0B0F";
  const [width, setWidth] = useState(0);
  // Lens lạc quan: chạm là lens + nhãn active đổi ngay ở render rẻ của
  // riêng segmented; value thật bắt kịp sau onChange. Pending chỉ xóa
  // khi value khớp (effect dưới). Riêng hub điều hướng (changeDelayMs>0,
  // value cứng theo màn) mới thêm timeout 700ms để quay lại màn cũ lens
  // về đúng ô của màn đó — đổi kỳ commit có thể >700ms (checker đo hero
  // 767ms throttle 4x), timeout vô điều kiện làm lens bật ngược (V1).
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fireTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (pendingKey !== null && pendingKey === value) setPendingKey(null);
  }, [pendingKey, value]);
  useEffect(() => () => {
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    if (fireTimer.current) clearTimeout(fireTimer.current);
  }, []);
  const effectiveValue = pendingKey ?? value;
  const index = Math.max(
    0,
    options.findIndex((o) => o.key === effectiveValue),
  );
  const handleChange = (key: string) => {
    if (key === effectiveValue) return;
    setPendingKey(key);
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    // N2: bấm hub qua lại trong 160ms hủy timer điều hướng trước,
    // chỉ lần bấm cuối mới chuyển màn (không nhấp nháy màn trung gian).
    if (fireTimer.current) clearTimeout(fireTimer.current);
    if (changeDelayMs > 0) {
      pendingTimer.current = setTimeout(() => setPendingKey(null), 700);
    }
    // Đổi kỳ/tính lại summary là render nặng: startTransition để React
    // cắt lát render, lens (urgent, lạc quan ở trên) vẽ trước và trượt
    // mượt, số cập nhật ngay khi render xong — không khóa 1 frame dài.
    // Hub điều hướng (changeDelayMs>0) giữ đồng bộ sau khi lens tới nơi.
    const fire = () => {
      if (changeDelayMs > 0) onChange(key);
      else startTransition(() => onChange(key));
    };
    if (changeDelayMs > 0) fireTimer.current = setTimeout(fire, changeDelayMs);
    else requestAnimationFrame(fire);
  };
  const lensX = useRef(new Animated.Value(0)).current;
  const reducedMotion = useThemeContextOptional()?.reducedMotion ?? false;
  const segmentWidth = width > 0 ? (width - 6) / Math.max(options.length, 1) : 0;
  useEffect(() => {
    if (reducedMotion) { lensX.setValue(index * segmentWidth); return; }
    Animated.timing(lensX, {
      toValue: index * segmentWidth,
      duration: DEMO_MOTION.segLensMs,
      easing: (RN as any).Easing?.bezier(...DEMO_MOTION.easeOut),
      useNativeDriver: true,
    }).start();
  }, [index, segmentWidth, lensX, reducedMotion]);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  return (
    <View
      testID={testID}
      onLayout={onLayout}
      style={[
        styles.segmented,
        style,
        {
          // Kinh trong hon 18/12: seg track .04 vien .30,
          // elevation 0 Android moi nen mo (nen mo + elevation =
          // khoi trang trong seg, anh 1812).
          backgroundColor: liquid
            ? phoneDark
              ? "rgba(255,255,255,0.62)"
              : colors.glassClear
            : "rgba(255,255,255,0.06)",
          // Blur DUY NHAT cua ban moi (Obsidian 10%): 1 lop nho o thanh
          // ky/segmented phone, web backdrop-filter; native bo qua.
          ...(phoneDark && blur ? ({ backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" } as any) : null),
          borderColor: liquid ? (phoneDark ? OBSIDIAN.rim : "rgba(255,255,255,0.34)") : "transparent",
          borderRadius: liquid ? 999 : 14,
          minHeight: phoneDark ? 48 : compact ? 30 : 40,
          ...((RN as any).Platform?.OS === "android" && liquid ? { elevation: 0 } : null),
        },
      ]}
    >
      {segmentWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          testID="glass-segment-lens"
          style={[
            styles.segmentLens,
            {
              borderRadius: liquid ? 999 : 11,
              width: segmentWidth,
              backgroundColor: liquid ? (phoneDark ? "#FFFFFF" : glassLens ? "rgba(255,255,255,0.24)" : colors.glassProminent) : "rgba(255,255,255,0.15)",
              borderColor: liquid ? (phoneDark ? "transparent" : "rgba(255,255,255,0.55)") : "transparent",
              transform: [{ translateX: lensX }],
            },
          ]}
        />
      ) : null}
      {options.map((option) => {
        const active = option.key === effectiveValue;
        return (
          <GlassPressable
            key={option.key}
            testID={option.testID}
            disabled={option.disabled}
            onPress={() => handleChange(option.key)}
            style={styles.segmentButton}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.segmentLabel,
                compact && styles.segmentLabelCompact,
                {
                  color: active
                    ? liquid
                      ? (phoneDark ? OBSIDIAN.ink : glassLens ? "#FFFFFF" : "#1C1917")
                      : "#FFFFFF"
                    : liquid
                      ? (phoneDark ? "#3E5A7A" : "#FFFFFF")
                      : colors.muted,
                },
              ]}
            >
              {option.label}
            </Text>
            {option.count !== undefined ? (
              <Text
                style={[
                  styles.segmentCount,
                  { color: active && liquid ? (phoneDark ? OBSIDIAN.secondary : "#44403C") : liquid ? (phoneDark ? OBSIDIAN.tertiary : "rgba(255,255,255,0.72)") : colors.muted },
                ]}
              >
                {option.count}
              </Text>
            ) : null}
          </GlassPressable>
        );
      })}
    </View>
  );
}

/** Mép cuộn mờ dần dưới header/kỳ hoặc trên nav/giỏ. */
export function ScrollEdgeFade({ edge }: { edge: "top" | "bottom" }) {
  const colors = useColors();
  if (colors.background !== "transparent") return null;
  const phoneDark = colors.foreground === "#0A0B0F";
  const strips = [0.34, 0.22, 0.12, 0.05];
  const ordered = edge === "top" ? strips : [...strips].reverse();
  return (
    <View
      pointerEvents="none"
      testID={`scroll-edge-${edge}`}
      style={[styles.scrollEdge, edge === "top" ? styles.scrollEdgeTop : styles.scrollEdgeBottom]}
    >
      {ordered.map((alpha, i) => (
        <View
          key={i}
          style={{ height: 5, backgroundColor: phoneDark ? (edge === "top" ? `rgba(158,198,248,${alpha})` : `rgba(241,242,245,${alpha})`) : `rgba(47,55,66,${alpha})` }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  segmented: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 999,
    padding: 3,
    position: "relative",
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0,
    shadowRadius: 18,
    elevation: 0,
  },
  segmentLens: {
    position: "absolute",
    top: 3,
    bottom: 3,
    left: 3,
    maxHeight: "100%",
    overflow: "hidden",
    borderRadius: 999,
    borderWidth: 1,
  },
  segmentButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    paddingVertical: 4,
    zIndex: 1,
  },
  segmentLabel: { fontSize: 13, lineHeight: 16, fontWeight: "600" },
  segmentLabelCompact: { fontSize: 11, lineHeight: 14 },
  segmentCount: { fontSize: 10, lineHeight: 12, fontWeight: "700" },
  scrollEdge: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 20,
    maxHeight: 20,
    overflow: "hidden",
    zIndex: 20,
  },
  scrollEdgeTop: { top: 0 },
  scrollEdgeBottom: { bottom: 0 },
});
