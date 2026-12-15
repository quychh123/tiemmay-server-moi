import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { WIN_MOTION } from "@/lib/motion";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { useThemeContextOptional } from "@/lib/theme-context";
import { GlobalSearchTasks } from "@/components/global-search-tasks";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore } from "@/lib/store-provider";
import {
  availableFilterYears,
  weeksOfMonth,
  type PeriodFilter,
} from "@/shared/money-engine";

export type WindowsShellActive =
  | "dashboard"
  | "kho"
  | "giaodich"
  | "khach"
  | "suachua"
  | "saoluu"
  | "taikhoan"
  | null;

function WindowsPeriodFilter() {
  const { dataset, period, setPeriod } = useStore();
  const [weekIntent, setWeekIntent] = useState(period.mode === "week");
  // Checker 15/12: kỳ gọn 1 hàng như demo Vitrea (demo không có thẻ kỳ
  // chiếm đầu màn); Năm/Cả năm/T1-T12/tuần thu trong nút Đổi kỳ.
  const [expanded, setExpanded] = useState(false);
  const chipsRef = React.useRef<any>(null);
  React.useEffect(() => {
    if (expanded && period.month !== "all") {
      const x = Math.max(0, (period.month + 1) * 54 - 160);
      const id = setTimeout(() => chipsRef.current?.scrollTo({ x, animated: false }), 50);
      return () => clearTimeout(id);
    }
  }, [expanded, period.month]);
  useEffect(() => {
    if (period.mode === "week") setWeekIntent(true);
  }, [period.mode]);

  const years = availableFilterYears(dataset?.orders ?? [], dataset?.cash ?? []);
  const weeks = period.month === "all" ? [] : weeksOfMonth(period.year, period.month);
  const selectedWeekIndex = period.mode === "week" ? weeks.findIndex((w) => w.start === period.weekStart) : -1;
  const periodLabel =
    period.month === "all"
      ? `Cả năm / ${period.year}`
      : `Tháng ${period.month} / ${period.year}${selectedWeekIndex >= 0 ? ` · Tuần W${selectedWeekIndex + 1}` : ""}`;

  const applyPeriod = (next: PeriodFilter) => {
    if (next.month === "all") {
      setPeriod({ year: next.year, month: "all" });
      return;
    }
    if (weekIntent && selectedWeekIndex >= 0) {
      const nextWeeks = weeksOfMonth(next.year, next.month);
      const w = nextWeeks[Math.min(selectedWeekIndex, nextWeeks.length - 1)];
      setPeriod({ year: next.year, month: next.month, mode: "week", weekStart: w.start, weekEnd: w.end });
      return;
    }
    setPeriod({ year: next.year, month: next.month });
  };

  const pill = (label: string, active: boolean, onPress: () => void, testID?: string, disabled = false) => (
    <Pressable
      key={label}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.pill,
        {
          backgroundColor: active ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.04)",
          borderColor: active ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.12)",
          opacity: disabled ? 0.45 : 1,
        }]}
    >
      <Text style={[styles.pillText, { color: active ? "#FFFFFF" : "rgba(235,240,245,0.72)" }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View testID="windows-period-filter" style={styles.periodCard}>
      <View style={styles.periodTop}>
        <View style={styles.periodControls}>
          <Text style={styles.periodLabel}>Kỳ dữ liệu</Text>
          <Text style={styles.periodBadge}>{periodLabel}</Text>
          {pill(
            "Tháng",
            !weekIntent,
            () => {
              setWeekIntent(false);
              if (period.month !== "all") setPeriod({ year: period.year, month: period.month });
            },
            "windows-period-month-mode",
          )}
          {pill(
            "Tuần",
            weekIntent,
            () => {
              if (period.month === "all") return;
              setWeekIntent(true);
              setExpanded(true);
            },
            "windows-period-week-mode",
            period.month === "all",
          )}
          <Pressable
            testID="windows-period-toggle"
            accessibilityRole="button"
            accessibilityLabel={`Đổi kỳ dữ liệu, đang chọn ${periodLabel}`}
            accessibilityState={{ expanded }}
            onPress={() => setExpanded((v) => !v)}
            style={[styles.pill, { backgroundColor: "rgba(250,204,21,0.12)", borderColor: "rgba(250,204,21,0.35)" }]}
          >
            <Text style={[styles.pillText, { color: "#FACC15", fontWeight: "800" }]}>
              Đổi kỳ {expanded ? "▴" : "▾"}
            </Text>
          </Pressable>
        </View>
      </View>
      {expanded ? (
        <ScrollView ref={chipsRef} testID="windows-period-chips" horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.monthRow}>
          {years.map((y) =>
            pill(`Năm ${y}`, period.year === y, () => applyPeriod({ ...period, year: y }), `windows-period-year-${y}`),
          )}
          {pill("Cả năm", period.month === "all", () => applyPeriod({ ...period, month: "all" }), "windows-period-all-year")}
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) =>
            pill(`T${m}`, period.month === m, () => applyPeriod({ ...period, month: m }), `windows-period-month-${m}`),
          )}
          {weekIntent && period.month !== "all" ? (
            <>
              {pill(
                "Tất cả tuần",
                selectedWeekIndex < 0,
                () => setPeriod({ year: period.year, month: period.month }),
                "windows-period-week-all",
              )}
              {weeks.map((w, i) =>
                pill(
                  `W${i + 1}`,
                  selectedWeekIndex === i,
                  () =>
                    setPeriod({
                      year: period.year,
                      month: period.month,
                      mode: "week",
                      weekStart: w.start,
                      weekEnd: w.end,
                    }),
                  `windows-period-week-${i + 1}`,
                ),
              )}
            </>
          ) : null}
        </ScrollView>
      ) : null}
    </View>
  );
}

// Nhãn top pill đầy đủ như demo Vitrea (checker 15/12: không rút
// "Dashboard Tổng/Khách nợ", không badge số chen nhãn).
const NAV_ITEMS: Array<{ key: Exclude<WindowsShellActive, null>; label: string; route: string; icon: IconSymbolName }> = [
  { key: "dashboard", label: "Dashboard", route: "/(tabs)", icon: "house.fill" },
  { key: "giaodich", label: "Giao dịch", route: "/(tabs)/transactions", icon: "doc.text.fill" },
  { key: "kho", label: "Kho hàng", route: "/inventory", icon: "shippingbox.fill" },
  { key: "khach", label: "Khách & Công nợ", route: "/customers", icon: "person.2.fill" },
  { key: "suachua", label: "Sửa chữa", route: "/(tabs)/repairs", icon: "wrench.and.screwdriver.fill" },
  { key: "saoluu", label: "Sao lưu", route: "/backup", icon: "externaldrive.fill" },
  { key: "taikhoan", label: "Tài khoản", route: "/accounts", icon: "gearshape.fill" }];

function systemReducedMotion() {
  // Native Hermes có global `window` nhưng không có DOM/matchMedia;
  // chỉ kiểm tra typeof window là chưa đủ (crash 1549 trên Xiaomi).
  return Platform.OS === "web" && typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}

/**
 * Khung Windows Vitrea (anh chốt demo 15/12): kính tối, top pill nav 7 mục
 * lens trượt morphing, rail icon trái lens trượt, chuyển cảnh theo hướng,
 * tìm kiếm thật + Tạo đơn + Kính trong/đặc. Chỉ web màn rộng + ADMIN;
 * SALES/Android hẹp giữ điều hướng hiện tại.
 */
export function WindowsShell({
  active,
  showPeriod = true,
  children,
}: {
  active: WindowsShellActive;
  showPeriod?: boolean;
  children: React.ReactNode;
}) {
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const theme = useThemeContextOptional();
  const layouts = useRef<Record<string, { x: number; w: number }>>({});
  const lensX = useRef(new Animated.Value(0)).current;
  const lensW = useRef(new Animated.Value(0)).current;
  const railY = useRef(new Animated.Value(0)).current;
  const enter = useRef(new Animated.Value(0)).current;
  // Blur enter demo Vitrea 7px: chỉ web (RN native không có filter,
  // cấm native module mới) — giá trị riêng vì filter không native-driver.
  const enterBlur = useRef(new Animated.Value(0)).current;
  const prevIndex = useRef(0);
  const activeIndex = Math.max(0, NAV_ITEMS.findIndex((i) => i.key === active));
  const direction = activeIndex >= prevIndex.current ? 1 : -1;

  const moveLens = useCallback(() => {
    const item = NAV_ITEMS[activeIndex];
    const box = item ? layouts.current[item.key] : undefined;
    if (!box) return;
    const cfg = { useNativeDriver: false, duration: WIN_MOTION.lensMs, easing: Easing.bezier(...WIN_MOTION.easeLens) } as const;
    if (systemReducedMotion() || theme?.reducedMotion) {
      lensX.setValue(box.x); lensW.setValue(box.w); railY.setValue(activeIndex * 42);
      return;
    }
    Animated.timing(lensX, { toValue: box.x, ...cfg }).start();
    Animated.timing(lensW, { toValue: box.w, ...cfg }).start();
    Animated.timing(railY, { toValue: activeIndex * 42, useNativeDriver: true, duration: WIN_MOTION.lensMs, easing: Easing.bezier(...WIN_MOTION.easeLens) }).start();
  }, [activeIndex, lensW, lensX, railY]);

  useEffect(() => { moveLens(); }, [moveLens, width]);
  useEffect(() => {
    // Chồng ma (anh báo 15/12): bản cũ key={active} remount toàn bộ Tabs
    // + fade opacity 0->1 420ms nên màn mới trong suốt chồng lên nền/màn
    // cũ. Nay KHÔNG remount, KHÔNG fade opacity: chỉ trượt nhẹ màn mới
    // 18px trên shell đặc #05070C nên không bao giờ
    // thấy màn cũ phía sau.
    const reduced = systemReducedMotion() || theme?.reducedMotion;
    enter.setValue(reduced ? 1 : 0);
    enterBlur.setValue(reduced ? 1 : 0);
    if (!reduced) {
      // Demo Vitrea enterR/L: .58s cubic-bezier(.22,1,.32,1) từ ±64px
      // scale .985 opacity 0 blur 7px (web-only). Không remount nên
      // không chồng màn cũ; nền shell đặc #05070C phía sau, fade
      // không lộ màn trước.
      Animated.timing(enter, { toValue: 1, duration: WIN_MOTION.enterMs, easing: Easing.bezier(...WIN_MOTION.easeOut), useNativeDriver: true }).start();
      if (Platform.OS === "web") {
        Animated.timing(enterBlur, { toValue: 1, duration: WIN_MOTION.enterMs, easing: Easing.bezier(...WIN_MOTION.easeOut), useNativeDriver: false }).start();
      }
    }
    prevIndex.current = activeIndex;
  }, [active, activeIndex, enter, enterBlur]);

  useEffect(() => {
    // Effect chạy trước early-return native bên dưới. Hermes có global
    // `window` nhưng window.addEventListener là undefined -> TypeError
    // crash 1549. Cmd+K là tính năng web-only, guard đủ platform + hàm.
    if (
      Platform.OS !== "web" ||
      typeof window === "undefined" ||
      typeof window.addEventListener !== "function" ||
      typeof window.removeEventListener !== "function" ||
      typeof document === "undefined" ||
      typeof document.querySelector !== "function"
    ) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.querySelector<HTMLElement>('[data-testid="global-search-open"]')?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);


  if (Platform.OS !== "web" || width < 700 || !roleLoaded || !isAdmin) {
    return <>{children}</>;
  }

  const go = (route: string) => { router.push(route as never); };
  // Co giãn top pill (checker 15/12: 1440 nhãn cắt "Giao d…/K…/Khách…"
  // vì navItem/Text shrink trong khi phải còn ~210px trống): nhãn +
  // badge không shrink, brand/actions gọn dần theo bề rộng để 7 nhãn
  // đọc đủ ở 1440/1920, lens vẫn đo onLayout từng nút nên khớp.
  const compact = width < 1600;
  const narrow = width < 1250;

  return (
    <View testID="windows-shell" style={styles.shell}>
      {/* Nền Vitrea gần đen phẳng trong shell đặc: che hẳn màn cũ của
          stack/tab phía dưới (chống chồng ma); checker 15/12 bỏ orb/
          vòng ellipse nền. */}
      <View style={[styles.topBar, compact && { gap: 10 }]}>
        <View style={[styles.brand, compact && { paddingHorizontal: 10, gap: 8 }]}>
          <View style={styles.brandMark}><Text style={styles.brandMarkText}>TM</Text></View>
          {narrow ? null : (
            <View>
              <Text style={[styles.brandTitle, { color: colors.foreground }]}>Tiệm Máy</Text>
              {compact ? null : (
                <Text style={[styles.brandSub, { color: colors.muted }]}>Quản trị viên: ADMIN · Ổn định</Text>
              )}
            </View>
          )}
        </View>
        <View testID="windows-top-nav" style={[styles.topNav]}>
          <Animated.View
            pointerEvents="none"
            testID="windows-nav-lens"
            style={[styles.navLens, { width: lensW, transform: [{ translateX: lensX }] }]}
          />
          {NAV_ITEMS.map((item) => {
            const selected = active === item.key;
            return (
              <Pressable
                key={item.key}
                testID={`windows-side-${item.key}`}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                accessibilityState={{ selected }}
                onLayout={(e) => {
                  layouts.current[item.key] = { x: e.nativeEvent.layout.x, w: e.nativeEvent.layout.width };
                  if (selected) moveLens();
                }}
                onPress={() => go(item.route)}
                style={[styles.navItem, compact && { paddingHorizontal: 10, gap: 5 }]}
              >
                <IconSymbol name={item.icon} size={16} color={selected ? "#FFFFFF" : colors.muted} />
                <Text numberOfLines={1} style={[styles.navLabel, compact && { fontSize: 13.5 }, { color: selected ? "#FFFFFF" : colors.muted }]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.topActions}>
          <GlobalSearchTasks />
          <Pressable
            testID="windows-create-order"
            accessibilityRole="button"
            accessibilityLabel="Tạo đơn Bán nhanh"
            onPress={() => go("/(tabs)/sales")}
            style={[styles.createBtn, compact && { paddingHorizontal: 11 }, { backgroundColor: colors.glassProminent }]}
          >
            <IconSymbol name="plus" size={15} color="#1C1917" />
            <Text style={styles.createText}>Tạo đơn</Text>
          </Pressable>
          {theme && !narrow ? (
            <Pressable
              testID="windows-glass-density"
              accessibilityRole="button"
              accessibilityLabel={theme.glassDensity === "clear" ? "Kính trong, bấm để đổi Kính đặc" : "Kính đặc, bấm để đổi Kính trong"}
              onPress={() => theme.setGlassDensity(theme.glassDensity === "clear" ? "regular" : "clear")}
              style={[styles.densityBtn, compact && { paddingHorizontal: 10 }]}
            >
              <Text style={[styles.densityText, { color: colors.foreground }]}>
                {theme.glassDensity === "clear" ? "Kính trong" : "Kính đặc"}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={styles.body}>
        <View testID="windows-rail" style={[styles.rail]}>
          <Animated.View
            pointerEvents="none"
            testID="windows-rail-lens"
            style={[styles.railLens, { transform: [{ translateY: railY }] }]}
          />
          <Pressable
            testID="windows-rail-create"
            accessibilityRole="button"
            accessibilityLabel="Tạo đơn Bán nhanh"
            onPress={() => go("/(tabs)/sales")}
            style={styles.railPlus}
          >
            <IconSymbol name="plus" size={17} color="#08131F" />
          </Pressable>
          {NAV_ITEMS.map((item) => (
            <Pressable
              key={item.key}
              testID={`windows-rail-${item.key}`}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active === item.key }}
              onPress={() => go(item.route)}
              style={styles.railItem}
            >
              <IconSymbol name={item.icon} size={17} color={active === item.key ? "#FFFFFF" : colors.muted} />
            </Pressable>
          ))}
        </View>
        <View style={styles.main}>
          {showPeriod ? (
            <View style={styles.periodWrap}>
              <WindowsPeriodFilter />
            </View>
          ) : null}
          <Animated.View
            testID="windows-screen-enter"
            style={{
              flex: 1, minHeight: 0, opacity: enter,
              // filter blur web-only (shell này chỉ render web rộng ADMIN)
              ...(Platform.OS === "web"
                ? { filter: enterBlur.interpolate({ inputRange: [0, 1], outputRange: [`blur(${WIN_MOTION.enterBlurPx}px)`, "blur(0px)"] }) }
                : null),
              transform: [
                { translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [direction * WIN_MOTION.enterShiftPx, 0] }) },
                { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [WIN_MOTION.enterScaleFrom, 1] }) },
              ],
            }}
          >
            {children}
          </Animated.View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, minHeight: 0, paddingHorizontal: 26, paddingTop: 18, paddingBottom: 16, gap: 16, backgroundColor: "#05070C", overflow: "hidden" },
  topBar: { flexDirection: "row", alignItems: "center", gap: 14, zIndex: 30 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", backgroundColor: "rgba(255,255,255,0.055)", borderRadius: 999, paddingHorizontal: 16, paddingVertical: 7, flexShrink: 0 },
  brandMark: { width: 32, height: 32, borderRadius: 999, backgroundColor: "#9FD2FF", alignItems: "center", justifyContent: "center" },
  brandMarkText: { fontSize: 12, fontWeight: "900", color: "#0F172A" },
  brandTitle: { fontSize: 15, fontWeight: "800" },
  brandSub: { fontSize: 10.5 },
  topNav: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", backgroundColor: "rgba(255,255,255,0.045)", borderRadius: 999, padding: 5, position: "relative", overflow: "hidden", flexShrink: 1, shadowColor: "#000000", shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.35, shadowRadius: 34 },
  navLens: { position: "absolute", top: 5, bottom: 5, left: 0, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.15)", borderWidth: 1, borderColor: "rgba(255,255,255,0.28)", shadowColor: "#000000", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 18 },
  navItem: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 999, flexShrink: 0 },
  navLabel: { fontSize: 14, fontWeight: "700", flexShrink: 0 },
  navBadge: { fontSize: 10, fontWeight: "800", fontVariant: ["tabular-nums"], flexShrink: 0 },
  topActions: { flexDirection: "row", alignItems: "center", gap: 8, marginLeft: "auto", flexShrink: 0 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 7, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, height: 38, width: 170 },
  searchInput: { flex: 1, fontSize: 12.5, outlineStyle: "none" } as never,
  createBtn: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 999, paddingHorizontal: 14, height: 38 },
  createText: { fontSize: 13, fontWeight: "800", color: "#1C1917" },
  densityBtn: { borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", backgroundColor: "rgba(255,255,255,0.055)", borderRadius: 999, paddingHorizontal: 12, height: 38, justifyContent: "center" },
  densityText: { fontSize: 12, fontWeight: "700" },
  searchResults: { position: "absolute", top: 48, right: 150, width: 340, borderWidth: 1, borderRadius: 16, padding: 8, zIndex: 40 },
  searchRow: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10 },
  searchTitle: { fontSize: 13, fontWeight: "700" },
  searchSub: { fontSize: 11.5 },
  searchEmpty: { fontSize: 12.5, padding: 10 },
  body: { flex: 1, minHeight: 0, flexDirection: "row", gap: 18 },
  rail: { width: 52, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", backgroundColor: "rgba(255,255,255,0.04)", borderRadius: 26, paddingVertical: 14, alignItems: "center", position: "relative", alignSelf: "flex-start" },
  railLens: { position: "absolute", top: 60, width: 38, height: 38, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.14)", borderWidth: 1, borderColor: "rgba(255,255,255,0.28)" },
  railPlus: { width: 38, height: 38, borderRadius: 999, backgroundColor: "#7CC4FF", alignItems: "center", justifyContent: "center", marginBottom: 6, shadowColor: "#5AA9F5", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 20 },
  railItem: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 999 },
  main: { flex: 1, minWidth: 0, minHeight: 0, overflow: "hidden" },
  periodWrap: { paddingBottom: 4 },
  periodCard: { borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.04)", borderRadius: 999, paddingHorizontal: 16, paddingVertical: 7, gap: 8, alignSelf: "flex-start", maxWidth: "100%" },
  periodTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 },
  periodControls: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, flex: 1 },
  periodLabel: { fontSize: 13, fontWeight: "700", color: "rgba(235,240,245,0.72)" },
  weekRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 },
  pill: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  pillText: { fontSize: 12.5, fontWeight: "600" },
  periodBadge: { fontSize: 11, fontWeight: "800", color: "#FACC15", backgroundColor: "rgba(250,204,21,0.12)", borderColor: "rgba(250,204,21,0.35)", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, borderWidth: 1, overflow: "hidden" },
  monthRow: { flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 2 },
});
