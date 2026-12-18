import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { WIN_MOTION } from "@/lib/motion";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { useThemeContextOptional } from "@/lib/theme-context";
import { GlobalSearchTasks } from "@/components/global-search-tasks";
import { useAuthSession } from "@/components/internal-auth-gate";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore, useStoreData } from "@/lib/store-provider";
import {
  availableFilterYears,
  isInventoryVisible,
  weeksOfMonth,
  type PeriodFilter,
} from "@/shared/money-engine";

export type WindowsShellActive =
  | "dashboard"
  | "banhang"
  | "donhang"
  | "soquy"
  | "kho"
  | "khach"
  | "suachua"
  | "saoluu"
  | "taikhoan"
  | "hethong"
  | "caidat"
  | null;

function WindowsPeriodFilter() {
  const colors = useColors();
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

  const years = React.useMemo(() => availableFilterYears(dataset?.orders ?? [], dataset?.cash ?? []), [dataset]);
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
          backgroundColor: active ? "#FFF1F2" : "rgba(127,127,127,0.12)",
          borderColor: active ? "#FFF1F2" : colors.border,
          opacity: disabled ? 0.45 : 1,
        }]}
    >
      <Text style={[styles.pillText, { color: active ? "#35101F" : colors.muted }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View testID="windows-period-filter" style={[styles.periodCard, { borderColor: colors.border, backgroundColor: colors.background }]}>
      <View style={styles.periodTop}>
        <View style={styles.periodControls}>
          <Text style={[styles.periodLabel, { color: colors.muted }]}>Kỳ dữ liệu</Text>
          <Text style={[styles.periodBadge, { color: colors.accent2, backgroundColor: colors.warningSoft, borderColor: colors.selectedBorder }]}>{periodLabel}</Text>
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
            style={[styles.pill, { backgroundColor: colors.warningSoft, borderColor: colors.selectedBorder }]}
          >
            <Text style={[styles.pillText, { color: colors.accent2, fontWeight: "800" }]}>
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

// Demo Windows Lumelle day du (anh chot 16/12): sidebar trai 258->78 thu
// gon, 3 nhom Ban hang/Van hanh/He thong, lens gradient vang->hong truot
// doc .32s, topbar kinh breadcrumb + ky + Ctrl+K + Tao moi + avatar.
// Xoa han top pill + rail Vitrea cu. Panel dung san active (Tabs lazy/
// freeze giu nguyen), khong remount/fade toi/blur nang. Icon SVG net
// 1.9 dung path demo Lumelle (react-native-svg san co trong APK).
export type LumelleIconName = "home" | "pos" | "order" | "cash" | "repair" | "box" | "user" | "cloud" | "gear" | "menu" | "bell";
const LUMELLE_PATHS: Record<LumelleIconName, string> = {
  home: "M4 11 12 4l8 7v9h-6v-6H10v6H4z",
  pos: "M5 7h14l-1.5 9h-11zM8 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
  order: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  cash: "M4 7h16v10H4zM4 10h16M8 15h3",
  repair: "M14 6a4 4 0 0 1 5-4l-3 3 2 2 3-3a4 4 0 0 1-5 5L7 18a2 2 0 0 1-3-3l9-9z",
  box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  user: "M4 21c1-4 4-6 8-6s7 2 8 6",
  cloud: "M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11 2 3.5 3.5 0 0 0 1 6z",
  gear: "M12 3v3M12 18v3M3 12h3M18 12h3M5.5 5.5l2 2M16.5 16.5l2 2M18.5 5.5l-2 2M7.5 16.5l-2 2",
  menu: "M4 7h16M4 12h16M4 17h16",
  bell: "M6 16v-5a6 6 0 0 1 12 0v5l1.5 3h-15zM10 21a2 2 0 0 0 4 0",
};
export function LumelleIcon({ name, size = 20, color }: { name: LumelleIconName; size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "user" ? <Circle cx={12} cy={8} r={4} fill="none" stroke={color} strokeWidth={1.9} /> : null}
      {name === "gear" ? <Circle cx={12} cy={12} r={3} fill="none" stroke={color} strokeWidth={1.9} /> : null}
      <Path d={LUMELLE_PATHS[name]} fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

type NavItem = { key: Exclude<WindowsShellActive, null>; label: string; route: string; icon: LumelleIconName };
const NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  { label: "BÁN HÀNG", items: [
    { key: "dashboard", label: "Tổng quan", route: "/(tabs)", icon: "home" },
    { key: "banhang", label: "Bán nhanh", route: "/(tabs)/sales", icon: "pos" },
    { key: "donhang", label: "Đơn hàng", route: "/(tabs)/orders", icon: "order" },
    { key: "soquy", label: "Sổ quỹ", route: "/(tabs)/cashbook", icon: "cash" },
  ]},
  { label: "VẬN HÀNH", items: [
    { key: "suachua", label: "Sửa chữa", route: "/(tabs)/repairs", icon: "repair" },
    { key: "kho", label: "Kho hàng", route: "/(tabs)/inventory", icon: "box" },
    { key: "khach", label: "Khách & Công nợ", route: "/(tabs)/customers", icon: "user" },
  ]},
  { label: "HỆ THỐNG", items: [
    { key: "saoluu", label: "Sao lưu", route: "/(tabs)/backup", icon: "cloud" },
    { key: "taikhoan", label: "Tài khoản", route: "/(tabs)/accounts", icon: "user" },
    { key: "hethong", label: "Hệ thống", route: "/(tabs)/system", icon: "gear" },
    { key: "caidat", label: "Cài đặt", route: "/(tabs)/settings", icon: "gear" },
  ]},
];
const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

// 17/12: cong tac chuyen dong TRONG APP la chuan duy nhat. Ban cu con
// chan them theo he dieu hanh nen anh bat "Day du" trong app ma lens
// van nhay thang (khong thay chuyen dong) neu Windows tat animation.
const shellLensState = { y: 0, index: 0, has: false };
const shellLayouts: Record<string, { y: number }> = {};

export function WindowsShell({
  active,
  showPeriod = true,
  children,
}: {
  active: WindowsShellActive;
  showPeriod?: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const session = useAuthSession();
  const [avatarOpen, setAvatarOpen] = useState(false);
  const theme = useThemeContextOptional();
  const colors = useColors();
  const winLight = theme?.winTheme === "light";
  const { dataset } = useStoreData();
  const [collapsed, setCollapsed] = useState(false);
  const layouts = useRef(shellLayouts);
  const lensY = useRef(new Animated.Value(shellLensState.y)).current;
  const visibleGroups = isAdmin ? NAV_GROUPS : [
    { label: "BÁN HÀNG", items: NAV_ITEMS.filter((i) => ["banhang", "donhang"].includes(i.key)) },
    { label: "VẬN HÀNH", items: NAV_ITEMS.filter((i) => ["suachua", "hethong"].includes(i.key)) },
  ];
  const visibleItems = visibleGroups.flatMap((g) => g.items);
  const activeIndex = Math.max(0, visibleItems.findIndex((i) => i.key === active));
  const activeItem = visibleItems[activeIndex] ?? NAV_ITEMS.find((i) => i.key === active);

  const moveLensTo = useCallback((index: number) => {
    const item = visibleItems[index];
    if (!item) return;
    // Y tinh tu cau truc nhom (nhan 30 / thu gon 10 + item 48): onLayout
    // cua cac shell an ghi de nhau lam lens lech man (soi hinh vong 2).
    let y = 0, seen = 0, found = false;
    for (const g of visibleGroups) {
      y += collapsed ? 10 : 30;
      for (const it of g.items) {
        if (seen === index) { found = true; break; }
        y += 48; seen += 1;
      }
      if (found) break;
    }
    const box = { y };
    shellLensState.has = true;
    shellLensState.y = box.y;
    if (theme?.reducedMotion) { lensY.setValue(box.y); return; }
    Animated.timing(lensY, { toValue: box.y, useNativeDriver: true, duration: WIN_MOTION.lensMs, easing: Easing.bezier(...WIN_MOTION.easeLens) }).start();
  }, [lensY, theme?.reducedMotion, visibleGroups, visibleItems, collapsed]);
  const moveLens = useCallback(() => moveLensTo(activeIndex), [activeIndex, moveLensTo]);
  useEffect(() => { moveLens(); }, [moveLens, width, collapsed]);
  useEffect(() => { shellLensState.index = activeIndex; shellLensState.has = true; }, [activeIndex]);

  // Panel demo Lumelle: .panel.active hien ngay, chi truot transform
  // .26s tu +-14px theo huong tab. Truoc day windows-screen-enter la
  // View tinh nen bat chuyen dong chi lens chay, panel dung yen.
  const panelX = useRef(new Animated.Value(0)).current;
  const prevActiveIndex = useRef(activeIndex);
  useEffect(() => {
    const prev = prevActiveIndex.current;
    prevActiveIndex.current = activeIndex;
    if (prev === activeIndex || theme?.reducedMotion) { panelX.setValue(0); return; }
    panelX.setValue((activeIndex > prev ? 1 : -1) * WIN_MOTION.panelShiftPx);
    const anim = Animated.timing(panelX, {
      toValue: 0,
      duration: WIN_MOTION.panelMs,
      easing: Easing.bezier(...WIN_MOTION.easeLens),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [activeIndex, panelX, theme?.reducedMotion]);

  // Sidebar demo: grid-template-columns .28s khi thu gon/mo rong.
  const sideAnim = useRef(new Animated.Value(collapsed ? 78 : 258)).current;
  useEffect(() => {
    const target = collapsed ? 78 : 258;
    if (theme?.reducedMotion) { sideAnim.setValue(target); return; }
    const anim = Animated.timing(sideAnim, {
      toValue: target,
      duration: WIN_MOTION.sidebarMs,
      easing: Easing.bezier(...WIN_MOTION.easeLens),
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [collapsed, sideAnim, theme?.reducedMotion]);

  useEffect(() => {
    if (
      Platform.OS !== "web" ||
      typeof window === "undefined" ||
      typeof window.addEventListener !== "function" ||
      typeof window.removeEventListener !== "function" ||
      typeof document === "undefined" ||
      typeof document.querySelector !== "function"
    ) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.querySelector<HTMLElement>('[data-testid="global-search-open"]')?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); };
  }, []);

  if (Platform.OS !== "web" || width < 700 || !roleLoaded) {
    return <>{children}</>;
  }

  const go = (route: string, targetKey?: WindowsShellActive) => {
    const targetIndex = targetKey ? visibleItems.findIndex((i) => i.key === targetKey) : -1;
    if (targetIndex >= 0 && targetIndex !== activeIndex) moveLensTo(targetIndex);
    if (targetKey === "dashboard") router.replace(route as never);
    else router.navigate(route as never);
  };
  const badges: Partial<Record<string, number>> = dataset
    ? {
        donhang: dataset.orders.length,
        suachua: dataset.tickets.filter((t: any) => t.status !== "cancelled" && t.status !== "returned").length,
        kho: dataset.products.filter(isInventoryVisible).length,
      }
    : {};
  const sideW = sideAnim;

  return (
    <View testID="windows-shell" style={[styles.shell, { backgroundColor: winLight ? "#FFF4EC" : "#160D16" }]}>
      <View pointerEvents="none" testID="windows-shell-bg" style={styles.shellBg}>
        <Svg width="100%" height="100%" viewBox="0 0 1600 900" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="lumelle-bg" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={winLight ? "#FFF7ED" : "#21101F"} />
              <Stop offset="0.58" stopColor={winLight ? "#FFEEF4" : "#120D18"} />
              <Stop offset="1" stopColor={winLight ? "#E8FBF6" : "#0B1118"} />
            </LinearGradient>
            <LinearGradient id="lumelle-rose" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.primary} stopOpacity={winLight ? 0.42 : 0.34} />
              <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id="lumelle-orange" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.accent2} stopOpacity={winLight ? 0.38 : 0.26} />
              <Stop offset="1" stopColor={colors.accent2} stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id="lumelle-teal" x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor="#2DD4BF" stopOpacity={0.16} />
              <Stop offset="1" stopColor="#2DD4BF" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={1600} height={900} fill="url(#lumelle-bg)" />
          <Circle cx={128} cy={-90} r={620} fill="url(#lumelle-rose)" />
          <Circle cx={1536} cy={0} r={640} fill="url(#lumelle-orange)" />
          <Circle cx={880} cy={1035} r={680} fill="url(#lumelle-teal)" />
        </Svg>
      </View>
      <View style={styles.body}>
        <Animated.View testID="windows-sidebar" style={[styles.sidebar, { width: sideW, flexBasis: sideW, borderColor: colors.border, backgroundColor: colors.surface }]}>
          <View style={[styles.brand, collapsed && { justifyContent: "center" }]}>
            <View style={styles.brandMark}>
              <Svg width={44} height={44} viewBox="0 0 44 44" style={{ position: "absolute", top: 0, left: 0 }}>
                <Defs>
                  <LinearGradient id="lumelle-logo" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor={colors.accent2} />
                    <Stop offset="1" stopColor={colors.primary} />
                  </LinearGradient>
                </Defs>
                <Rect x={0} y={0} width={44} height={44} rx={15} fill="url(#lumelle-logo)" />
              </Svg>
              <Text style={styles.brandMarkText}>TM</Text>
            </View>
            {collapsed ? null : (
              <View>
                <Text style={[styles.brandTitle, { color: colors.foreground }]}>Tiệm Máy</Text>
                <Text style={[styles.brandSub, { color: colors.muted }]}>Quản lý cửa hàng</Text>
              </View>
            )}
          </View>
          <ScrollView style={{ flex: 1, minHeight: 0 }} showsVerticalScrollIndicator={false}>
            <View style={{ position: "relative" }}>
              <Animated.View pointerEvents="none" testID="windows-nav-lens" style={[styles.navLens, { transform: [{ translateY: lensY }] }]}>
                <Svg width="100%" height={44} viewBox="0 0 100 44" preserveAspectRatio="none" style={{ position: "absolute", top: 0, left: 0, right: 0 }}>
                  <Defs>
                    <LinearGradient id="lumelle-lens" x1="0" y1="0" x2="1" y2="0">
                      <Stop offset="0" stopColor={colors.accent2} />
                      <Stop offset="1" stopColor={colors.primary} />
                    </LinearGradient>
                  </Defs>
                  <Rect x={0} y={0} width={100} height={44} rx={16} fill="url(#lumelle-lens)" />
                </Svg>
              </Animated.View>
              {visibleGroups.map((group) => (
                <React.Fragment key={group.label}>
                  {collapsed ? <View style={{ height: 10 }} /> : <Text style={[styles.navLabel, { color: colors.muted }]}>{group.label}</Text>}
                  {group.items.map((item) => {
                    const selected = active === item.key;
                    const badge = badges[item.key];
                    return (
                      <Pressable
                        key={item.key}
                        testID={`windows-side-${item.key}`}
                        accessibilityRole="button"
                        accessibilityLabel={item.label}
                        accessibilityState={{ selected }}
                        onLayout={(e) => {
                          const { y } = e.nativeEvent.layout;
                          layouts.current[item.key] = { y };
                          if (selected) moveLens();
                        }}
                        onPress={() => go(item.route, item.key)}
                        style={({ hovered, pressed }: any) => [
                          styles.navItem,
                          collapsed && { justifyContent: "center", paddingHorizontal: 0 },
                          theme?.reducedMotion
                            ? null
                            : ({
                                transform: [{ translateX: hovered ? 2 : 0 }, { scale: pressed ? 0.98 : 1 }],
                                transitionProperty: "transform",
                                transitionDuration: "180ms",
                              } as any),
                        ]}
                      >
                        <LumelleIcon name={item.icon} size={20} color={selected ? colors.onAccent : colors.foreground} />
                        {collapsed ? null : (
                          <>
                            <Text numberOfLines={1} style={[styles.navItemText, { color: selected ? colors.onAccent : colors.foreground }]}>{item.label}</Text>
                            {badge ? (
                              <View style={styles.navBadge}><Text style={[styles.navBadgeText, { color: selected ? colors.onAccent : colors.muted }]}>{badge}</Text></View>
                            ) : null}
                          </>
                        )}
                      </Pressable>
                    );
                  })}
                </React.Fragment>
              ))}
            </View>
          </ScrollView>
          {theme ? (
            <Pressable
              testID="windows-glass-density"
              accessibilityRole="button"
              accessibilityLabel={theme.glassDensity === "clear" ? "Kính trong, bấm để đổi Kính đặc" : "Kính đặc, bấm để đổi Kính trong"}
              onPress={() => theme.setGlassDensity(theme.glassDensity === "clear" ? "regular" : "clear")}
              style={[styles.densityBtn, { borderColor: colors.border, backgroundColor: colors.surface2 }]}
            >
              <LumelleIcon name="gear" size={17} color={colors.muted} />
              {collapsed ? null : <Text style={[styles.densityText, { color: colors.foreground }]}>{theme.glassDensity === "clear" ? "Kính trong" : "Kính đặc"}</Text>}
            </Pressable>
          ) : null}
        </Animated.View>
        <View style={styles.main}>
          <View testID="windows-topbar" style={[styles.topBar, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Pressable
              testID="windows-collapse"
              accessibilityRole="button"
              accessibilityLabel={collapsed ? "Mở rộng sidebar" : "Thu gọn sidebar"}
              onPress={() => setCollapsed((v) => !v)}
              style={[styles.iconBtn, { borderColor: colors.border }]}
            >
              <LumelleIcon name="menu" size={20} color={colors.foreground} />
            </Pressable>
            <View style={{ flexShrink: 0 }}>
              <Text style={[styles.crumbSmall, { color: colors.muted }]}>Tiệm Máy / {isAdmin ? "ADMIN" : "SALES"}</Text>
              <Text style={[styles.crumbTitle, { color: colors.foreground }]}>{activeItem?.label ?? "Tổng quan"}</Text>
            </View>
            {showPeriod && isAdmin ? <WindowsPeriodFilter /> : null}
            <View style={{ flex: 1 }} />
            <Pressable testID="windows-search-wide" accessibilityRole="button" accessibilityLabel="Tìm kiếm toàn cục Ctrl K"
              onPress={() => { if (typeof document !== "undefined") document.querySelector<HTMLElement>('[data-testid="global-search-open"]')?.click(); }}
              style={[styles.searchWide, { borderColor: colors.border, backgroundColor: colors.background }]}>
              <Text style={[styles.searchWideText, { color: colors.muted }]}>⌕  Tìm khách, phiếu, SKU, IMEI, đơn…</Text>
              <Text style={[styles.searchKbd, { color: colors.muted, borderColor: colors.border }]}>Ctrl K</Text>
            </Pressable>
            <GlobalSearchTasks hideSearchButton />
            <Pressable
              testID="windows-create-order"
              accessibilityRole="button"
              accessibilityLabel="Tạo mới Bán nhanh"
              onPress={() => go("/(tabs)/sales", "banhang")}
              style={styles.createBtn}
            >
              <Svg width="100%" height={46} viewBox="0 0 120 46" preserveAspectRatio="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
                <Defs>
                  <LinearGradient id="lumelle-create" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor={colors.accent2} />
                    <Stop offset="1" stopColor={colors.primary} />
                  </LinearGradient>
                </Defs>
                <Rect x={0} y={0} width={120} height={46} rx={16} fill="url(#lumelle-create)" />
              </Svg>
              <Text style={[styles.createText, { color: colors.onAccent }]}>+ Tạo mới</Text>
            </Pressable>
            <View style={{ position: "relative", zIndex: 40, flexShrink: 0 }}>
              <Pressable testID="windows-avatar" accessibilityRole="button" accessibilityLabel="Tài khoản" onPress={() => setAvatarOpen((v) => !v)} style={styles.avatar}>
                <Text style={styles.avatarText}>{(session.user?.displayName || "A").slice(0, 1).toUpperCase()}</Text>
              </Pressable>
              {avatarOpen ? (
                <View testID="windows-avatar-menu" style={[styles.avatarMenu, { borderColor: colors.border, backgroundColor: colors.modalSurface }]}>
                  <Text style={[styles.avatarMenuName, { color: colors.foreground }]} numberOfLines={1}>{session.user?.displayName} · {session.user?.role}</Text>
                  <Pressable testID="windows-switch-account" accessibilityRole="button" onPress={() => { setAvatarOpen(false); session.switchAccount(); }} style={styles.avatarMenuBtn}>
                    <Text style={[styles.avatarMenuText, { color: colors.foreground }]}>Đổi tài khoản</Text>
                  </Pressable>
                  <Pressable testID="windows-logout" accessibilityRole="button" onPress={() => { setAvatarOpen(false); session.logout(); }} style={styles.avatarMenuBtn}>
                    <Text style={[styles.avatarMenuText, { color: colors.error }]}>Đăng xuất</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </View>
          <Animated.View testID="windows-screen-enter" style={{ flex: 1, minHeight: 0, transform: [{ translateX: panelX }] }}>
            {children}
          </Animated.View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, minHeight: 0, padding: 14, overflow: "hidden" },
  shellBg: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  body: { flex: 1, minHeight: 0, flexDirection: "row", gap: 14 },
  sidebar: { flexShrink: 0, alignSelf: "stretch", borderWidth: 1, borderRadius: 26, paddingVertical: 18, paddingHorizontal: 14, gap: 6, shadowColor: "#000000", shadowOffset: { width: 0, height: 24 }, shadowOpacity: 0.24, shadowRadius: 60 },
  brand: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 6, paddingBottom: 14 },
  brandMark: { width: 44, height: 44, borderRadius: 15, alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 },
  brandMarkText: { fontSize: 15, fontWeight: "900", color: "#2A1020" },
  brandTitle: { fontSize: 19, fontWeight: "800" },
  brandSub: { fontSize: 12, marginTop: 2 },
  navLabel: { fontSize: 11, letterSpacing: 1.8, paddingHorizontal: 12, paddingTop: 11, paddingBottom: 6, fontWeight: "700" },
  navLens: { position: "absolute", left: 0, right: 0, top: 0, height: 44, borderRadius: 16, overflow: "hidden", shadowColor: "#000000", shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.35, shadowRadius: 28, zIndex: 0 },
  navItem: { shadowOpacity: 0, elevation: 0, height: 44, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 13, borderRadius: 16, marginBottom: 4, zIndex: 1 },
  navItemText: { fontSize: 14.5, fontWeight: "650" } as never,
  navBadge: { marginLeft: "auto", backgroundColor: "rgba(127,127,127,0.22)", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  navBadgeText: { fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  densityBtn: { flexDirection: "row", alignItems: "center", gap: 9, borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, height: 42, justifyContent: "center" },
  densityText: { fontSize: 12.5, fontWeight: "700" },
  main: { flex: 1, minWidth: 0, minHeight: 0, gap: 14 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 26, paddingHorizontal: 14, paddingVertical: 10, minHeight: 68, zIndex: 30, shadowColor: "#000000", shadowOffset: { width: 0, height: 24 }, shadowOpacity: 0.24, shadowRadius: 60 },
  iconBtn: { width: 44, height: 44, flexShrink: 0, borderRadius: 15, borderWidth: 1, backgroundColor: "rgba(127,127,127,0.12)", alignItems: "center", justifyContent: "center" },
  crumbSmall: { fontSize: 12 },
  crumbTitle: { fontSize: 17, fontWeight: "800" },
  createBtn: { height: 46, width: 124, borderRadius: 16, paddingHorizontal: 0, alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 },
  createText: { fontSize: 14, fontWeight: "800", color: "#35101F" },
  searchWide: { flexDirection: "row", alignItems: "center", gap: 10, width: 280, flexShrink: 1, minWidth: 170, minHeight: 44, borderRadius: 15, borderWidth: 1, paddingHorizontal: 14 },
  searchWideText: { flex: 1, fontSize: 13 },
  searchKbd: { fontSize: 11, fontWeight: "700", borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: "hidden" },
  avatarMenu: { position: "absolute", right: 0, top: 52, width: 220, borderRadius: 18, borderWidth: 1, padding: 10, gap: 4, zIndex: 50, shadowColor: "#000000", shadowOffset: { width: 0, height: 18 }, shadowOpacity: 0.4, shadowRadius: 36 },
  avatarMenuName: { fontSize: 13, fontWeight: "800", paddingHorizontal: 10, paddingVertical: 8 },
  avatarMenuBtn: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 10 },
  avatarMenuText: { fontSize: 13, fontWeight: "700" },
  avatar: { width: 44, height: 44, borderRadius: 999, backgroundColor: "#2DD4BF", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  avatarText: { fontSize: 16, fontWeight: "900", color: "#06251F" },
  periodCard: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5, gap: 8, maxWidth: "100%" },
  periodTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  periodControls: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 7 },
  periodLabel: { fontSize: 12.5, fontWeight: "700" },
  pill: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  pillText: { fontSize: 12.5, fontWeight: "650" } as never,
  periodBadge: { fontSize: 11, fontWeight: "800", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, borderWidth: 1, overflow: "hidden" },
  monthRow: { flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 2 },
});
