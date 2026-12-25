import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { WIN_MOTION } from "@/lib/motion";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { SquircleIcon, type SquircleIconName } from "@/components/squircle-icon";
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
          backgroundColor: active ? "#FFFFFF" : "rgba(255,255,255,0.06)",
          borderColor: active ? "#FFFFFF" : colors.border,
          opacity: disabled ? 0.45 : 1,
        }]}
    >
      <Text style={[styles.pillText, { color: active ? "#17181E" : colors.muted }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View testID="windows-period-filter" style={[styles.periodCard, { borderColor: colors.border, backgroundColor: "rgba(255,255,255,0.06)" }]}>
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


// Windows V45 (anh chot ap 25/12, demo motion v3): rail icon 62px
// no overlay 210px co chu khi chuyen tab roi thu lai (noi dung
// margin-left co dinh 62, khong reflow), dock tron day giua nay
// icon + indicator truot, topbar tieu de + ky + Ctrl+K + phieu moi
// + chuong viec + avatar. Panel dung san (Tabs lazy/freeze giu
// nguyen), chi transform/opacity, bam nhanh dung animation cu.
type NavItem = { key: Exclude<WindowsShellActive, null>; label: string; route: string; icon: SquircleIconName };
const NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  { label: "BÁN HÀNG", items: [
    { key: "dashboard", label: "Tổng quan", route: "/(tabs)", icon: "home" },
    { key: "banhang", label: "Bán nhanh", route: "/(tabs)/sales", icon: "bolt" },
    { key: "donhang", label: "Đơn hàng", route: "/(tabs)/orders", icon: "receipt" },
    { key: "soquy", label: "Sổ quỹ", route: "/(tabs)/cashbook", icon: "wallet" },
  ]},
  { label: "VẬN HÀNH", items: [
    { key: "suachua", label: "Sửa chữa", route: "/(tabs)/repairs", icon: "wrench" },
    { key: "kho", label: "Kho hàng", route: "/(tabs)/inventory", icon: "box" },
    { key: "khach", label: "Khách & Công nợ", route: "/(tabs)/customers", icon: "people" },
  ]},
  { label: "HỆ THỐNG", items: [
    { key: "saoluu", label: "Sao lưu", route: "/(tabs)/backup", icon: "cloud" },
    { key: "taikhoan", label: "Tài khoản", route: "/(tabs)/accounts", icon: "user" },
    { key: "hethong", label: "Hệ thống", route: "/(tabs)/system", icon: "gear" },
    { key: "caidat", label: "Cài đặt", route: "/(tabs)/settings", icon: "sliders" },
  ]},
];
const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);
const DOCK_KEYS: Array<Exclude<WindowsShellActive, null>> = ["dashboard", "banhang", "suachua", "donhang", "soquy", "kho", "khach"];
const NAV_ITEM_H = 42;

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
  const { dataset } = useStoreData();
  const reduced = theme?.reducedMotion ?? false;
  const visibleGroups = isAdmin ? NAV_GROUPS : [
    { label: "BÁN HÀNG", items: NAV_ITEMS.filter((i) => ["banhang", "donhang"].includes(i.key)) },
    { label: "VẬN HÀNH", items: NAV_ITEMS.filter((i) => ["suachua", "hethong"].includes(i.key)) },
  ];
  const visibleItems = visibleGroups.flatMap((g) => g.items);
  const activeIndex = Math.max(0, visibleItems.findIndex((i) => i.key === active));
  const activeItem = visibleItems[activeIndex] ?? NAV_ITEMS.find((i) => i.key === active);
  const dockItems = DOCK_KEYS.map((k) => visibleItems.find((i) => i.key === k)).filter(Boolean) as NavItem[];
  const dockIndex = dockItems.findIndex((i) => i.key === active);

  // Rail no/thu + lens doc + panel truot-mo + dock indicator/nay.
  const railW = useRef(new Animated.Value(62)).current;
  const labelO = useRef(new Animated.Value(0)).current;
  const lensY = useRef(new Animated.Value(activeIndex * NAV_ITEM_H)).current;
  const panelX = useRef(new Animated.Value(0)).current;
  const panelO = useRef(new Animated.Value(1)).current;
  const dockX = useRef(new Animated.Value(0)).current;
  const dockBounce = useRef(new Animated.Value(0)).current;
  const prevIndex = useRef(activeIndex);
  const railTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setRail = useCallback((open: boolean) => {
    if (reduced) { railW.setValue(open ? 210 : 62); labelO.setValue(open ? 1 : 0); return; }
    Animated.parallel([
      Animated.timing(railW, { toValue: open ? 210 : 62, duration: WIN_MOTION.sidebarMs, easing: Easing.bezier(...WIN_MOTION.easeLens), useNativeDriver: false }),
      Animated.timing(labelO, { toValue: open ? 1 : 0, duration: 240, easing: Easing.out(Easing.ease), useNativeDriver: true }),
    ]).start();
  }, [labelO, railW, reduced]);

  useEffect(() => {
    const prev = prevIndex.current;
    prevIndex.current = activeIndex;
    if (reduced) {
      lensY.setValue(activeIndex * NAV_ITEM_H);
      panelX.setValue(0); panelO.setValue(1);
      dockX.setValue(Math.max(0, dockIndex) * 53);
      return;
    }
    Animated.timing(lensY, { toValue: activeIndex * NAV_ITEM_H, duration: WIN_MOTION.lensMs, easing: Easing.bezier(...WIN_MOTION.easeLens), useNativeDriver: true }).start();
    Animated.timing(dockX, { toValue: Math.max(0, dockIndex) * 53, duration: WIN_MOTION.lensMs, easing: Easing.bezier(...WIN_MOTION.easeLens), useNativeDriver: true }).start();
    if (prev !== activeIndex) {
      const dir = activeIndex > prev ? 1 : -1;
      panelX.setValue(dir * WIN_MOTION.panelShiftPx);
      panelO.setValue(0);
      Animated.parallel([
        Animated.timing(panelX, { toValue: 0, duration: WIN_MOTION.panelMs, easing: Easing.bezier(...WIN_MOTION.easeLens), useNativeDriver: true }),
        Animated.timing(panelO, { toValue: 1, duration: WIN_MOTION.panelMs, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      ]).start();
      dockBounce.setValue(0);
      Animated.sequence([
        Animated.timing(dockBounce, { toValue: -7, duration: 180, easing: Easing.out(Easing.ease), useNativeDriver: true }),
        Animated.timing(dockBounce, { toValue: 0, duration: 320, easing: Easing.bezier(0.34, 1.4, 0.4, 1), useNativeDriver: true }),
      ]).start();
      setRail(true);
      if (railTimer.current) clearTimeout(railTimer.current);
      railTimer.current = setTimeout(() => setRail(false), WIN_MOTION.sidebarMs + WIN_MOTION.railHoldMs);
    }
  }, [activeIndex, dockBounce, dockIndex, dockX, lensY, panelO, panelX, reduced, setRail]);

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

  const go = (route: string) => {
    if (route === "/(tabs)") router.replace(route as never);
    else router.navigate(route as never);
  };
  const badges: Partial<Record<string, number>> = dataset
    ? {
        suachua: dataset.tickets.filter((t: any) => t.status !== "cancelled" && t.status !== "da_tra").length,
        kho: dataset.products.filter(isInventoryVisible).length,
      }
    : {};

  return (
    <View testID="windows-shell" style={[styles.shell, { backgroundColor: "#0E0F13" }]}>
      <View testID="windows-window" style={styles.window}>
        <View pointerEvents="none" testID="windows-shell-bg" style={styles.shellBg}>
          <Svg width="100%" height="100%" viewBox="0 0 1600 900" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="v45-bg" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#1A1B22" />
                <Stop offset="1" stopColor="#15161C" />
              </LinearGradient>
              <LinearGradient id="v45-glow-purple" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#2A2138" stopOpacity={0.9} />
                <Stop offset="1" stopColor="#2A2138" stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id="v45-glow-green" x1="0" y1="1" x2="0" y2="0">
                <Stop offset="0" stopColor="#12352A" stopOpacity={0.8} />
                <Stop offset="1" stopColor="#12352A" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={1600} height={900} fill="url(#v45-bg)" />
            <Circle cx={1360} cy={-90} r={560} fill="url(#v45-glow-purple)" />
            <Circle cx={-80} cy={990} r={500} fill="url(#v45-glow-green)" />
          </Svg>
        </View>

        <Animated.View
          testID="windows-sidebar"
          style={[styles.sidebar, { width: railW }]}
          {...({ onMouseEnter: () => { if (railTimer.current) clearTimeout(railTimer.current); setRail(true); },
                onMouseLeave: () => setRail(false) } as any)}
        >
          <View style={styles.brand}>
            <View style={styles.logoBadge}><Text style={styles.logoBadgeText}>TM</Text></View>
            <Animated.View style={{ opacity: labelO }}>
              <Text numberOfLines={1} style={styles.brandTitle}>Tiệm Máy</Text>
              <Text numberOfLines={1} style={styles.brandSub}>Windows · kiểu V45</Text>
            </Animated.View>
          </View>
          <ScrollView style={{ flex: 1, minHeight: 0 }} showsVerticalScrollIndicator={false}>
            <View style={{ position: "relative" }}>
              <Animated.View pointerEvents="none" testID="windows-nav-lens"
                style={[styles.navLens, { transform: [{ translateY: lensY }] }]} />
              {visibleItems.map((item) => {
                const selected = active === item.key;
                const badge = badges[item.key];
                return (
                  <Pressable
                    key={item.key}
                    testID={`windows-side-${item.key}`}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected }}
                    onPress={() => go(item.route)}
                    style={({ hovered, pressed }: any) => [
                      styles.navItem,
                      reduced ? null : ({ transform: [{ scale: pressed ? 0.98 : 1 }], transitionProperty: "transform", transitionDuration: "150ms" } as any),
                      hovered && !selected ? { backgroundColor: "rgba(255,255,255,0.06)" } : null,
                    ]}
                  >
                    <SquircleIcon name={item.icon} size={28} />
                    <Animated.View style={{ opacity: labelO, flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text numberOfLines={1} style={[styles.navItemText, { color: selected ? "#FFFFFF" : "#CFD1DA", fontWeight: selected ? "700" : "500" }]}>{item.label}</Text>
                      {badge ? (
                        <View style={[styles.navBadge, item.key === "suachua" && { backgroundColor: "#EC2C6D" }]}>
                          <Text style={[styles.navBadgeText, { color: item.key === "suachua" ? "#FFFFFF" : "#D7D9E0" }]}>{badge}</Text>
                        </View>
                      ) : null}
                    </Animated.View>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
          <Animated.View style={[styles.sideFoot, { opacity: labelO }]}>
            <Text numberOfLines={1} style={styles.sideFootText}><Text style={{ color: "#FFFFFF", fontWeight: "700" }}>{isAdmin ? "ADMIN" : "SALES"}</Text> · {session.user?.displayName ?? ""}</Text>
            <Text numberOfLines={1} style={styles.sideFootText}>Server: tiemmay-api-2</Text>
            <Text numberOfLines={1} style={[styles.sideFootText, { color: "#6FE3AE" }]}>● Đang kết nối</Text>
          </Animated.View>
        </Animated.View>

        <View style={styles.main}>
          <View testID="windows-topbar" style={styles.topBar}>
            <Text testID="windows-screen-title" numberOfLines={1} style={styles.screenTitle}>{activeItem?.label ?? "Tổng quan"}</Text>
            {showPeriod && isAdmin ? <WindowsPeriodFilter /> : null}
            <View style={{ flex: 1 }} />
            <Pressable testID="windows-search-wide" accessibilityRole="button" accessibilityLabel="Tìm kiếm toàn cục Ctrl K"
              onPress={() => { if (typeof document !== "undefined") document.querySelector<HTMLElement>('[data-testid="global-search-open"]')?.click(); }}
              style={styles.searchWide}>
              <SquircleIcon name="search" size={24} />
              <Text numberOfLines={1} style={styles.searchWideText}>Tìm khách, phiếu, SKU, IMEI…</Text>
              <Text style={styles.searchKbd}>Ctrl K</Text>
            </Pressable>
            <GlobalSearchTasks hideSearchButton />
            <Pressable testID="windows-create-ticket" accessibilityRole="button" accessibilityLabel="Phiếu mới"
              onPress={() => go("/(tabs)/repairs?tao=1")} style={styles.createTicketBtn}>
              <Text style={styles.createTicketText}>+ Phiếu mới</Text>
            </Pressable>
            <Pressable testID="windows-create-order" accessibilityRole="button" accessibilityLabel="Tạo mới Bán nhanh"
              onPress={() => go("/(tabs)/sales")} style={styles.createBtn}>
              <Text style={styles.createText}>+ Tạo mới</Text>
            </Pressable>
            <View style={{ position: "relative", zIndex: 40, flexShrink: 0 }}>
              <Pressable testID="windows-avatar" accessibilityRole="button" accessibilityLabel="Tài khoản" onPress={() => setAvatarOpen((v) => !v)} style={styles.avatar}>
                <Text style={styles.avatarText}>{(session.user?.displayName || "A").slice(0, 1).toUpperCase()}</Text>
              </Pressable>
              {avatarOpen ? (
                <View testID="windows-avatar-menu" style={styles.avatarMenu}>
                  <Text style={styles.avatarMenuName} numberOfLines={1}>{session.user?.displayName} · {session.user?.role}</Text>
                  <Pressable testID="windows-switch-account" accessibilityRole="button" onPress={() => { setAvatarOpen(false); session.switchAccount(); }} style={styles.avatarMenuBtn}>
                    <Text style={styles.avatarMenuText}>Đổi tài khoản</Text>
                  </Pressable>
                  <Pressable testID="windows-logout" accessibilityRole="button" onPress={() => { setAvatarOpen(false); session.logout(); }} style={styles.avatarMenuBtn}>
                    <Text style={[styles.avatarMenuText, { color: "#FF8FB4" }]}>Đăng xuất</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </View>
          <Animated.View testID="windows-screen-enter" style={{ flex: 1, minHeight: 0, opacity: panelO, transform: [{ translateX: panelX }] }}>
            {children}
          </Animated.View>
        </View>

        <View testID="windows-dock" style={[styles.dock, { marginLeft: -((dockItems.length * 53 + 178) / 2) }]}>
          {dockIndex >= 0 ? (
            <Animated.View pointerEvents="none" testID="windows-dock-indicator"
              style={[styles.dockIndicator, { transform: [{ translateX: dockX }] }]} />
          ) : null}
          {dockItems.map((item, i) => {
            const selected = active === item.key;
            const badge = item.key === "suachua" ? badges.suachua : undefined;
            return (
              <Animated.View key={item.key} style={selected && !reduced ? { transform: [{ translateY: dockBounce }] } : undefined}>
                <Pressable
                  testID={`windows-dock-${item.key}`}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  accessibilityState={{ selected }}
                  onPress={() => go(item.route)}
                  style={({ hovered }: any) => [styles.dockBtn, hovered && !reduced ? ({ transform: [{ translateY: -4 }, { scale: 1.06 }], transitionProperty: "transform", transitionDuration: "150ms" } as any) : null]}
                >
                  <SquircleIcon name={item.icon} size={30} />
                  {badge ? <View style={styles.dockBadge}><Text style={styles.dockBadgeText}>{badge}</Text></View> : null}
                </Pressable>
              </Animated.View>
            );
          })}
          <View style={styles.dockSep} />
          <Pressable testID="windows-dock-ticket" accessibilityRole="button" accessibilityLabel="Phiếu mới"
            onPress={() => go("/(tabs)/repairs?tao=1")} style={styles.dockCall}>
            <View style={styles.dockCallPh}><SquircleIcon name="wrench" size={24} /></View>
            <View>
              <Text style={styles.dockCallTitle}>Phiếu mới</Text>
              <Text style={styles.dockCallSub}>Tiếp nhận sửa chữa</Text>
            </View>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, minHeight: 0, padding: 14, overflow: "hidden" },
  window: { flex: 1, minHeight: 0, position: "relative", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 26, overflow: "hidden", backgroundColor: "#17181E", shadowColor: "#000000", shadowOffset: { width: 0, height: 30 }, shadowOpacity: 0.55, shadowRadius: 80 },
  shellBg: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  sidebar: { position: "absolute", left: 0, top: 0, bottom: 0, zIndex: 30, backgroundColor: "rgba(19,20,25,0.97)", borderRightWidth: 1, borderRightColor: "rgba(255,255,255,0.08)", paddingTop: 16, paddingHorizontal: 12, paddingBottom: 12, overflow: "hidden" },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 14, height: 52 },
  logoBadge: { width: 38, height: 38, borderRadius: 12, backgroundColor: "#A31D7E", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  logoBadgeText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  brandTitle: { color: "#F5F5F7", fontSize: 16, fontWeight: "700", lineHeight: 18 },
  brandSub: { color: "#A9ACB8", fontSize: 11 },
  navLens: { position: "absolute", left: 0, right: 0, top: 0, height: 40, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.13)", zIndex: 0 },
  navItem: { height: 40, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 5, borderRadius: 11, marginBottom: 2, zIndex: 1, overflow: "hidden" },
  navItemText: { fontSize: 13.5, flex: 1 },
  navBadge: { marginLeft: "auto", backgroundColor: "rgba(255,255,255,0.14)", borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1 },
  navBadgeText: { fontSize: 10.5, fontWeight: "700", fontVariant: ["tabular-nums"] },
  sideFoot: { marginTop: "auto", paddingTop: 10, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)", gap: 2 },
  sideFootText: { color: "#A9ACB8", fontSize: 11.5 },
  main: { flex: 1, minWidth: 0, minHeight: 0, marginLeft: 62, paddingBottom: 84 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 10, zIndex: 30 },
  screenTitle: { color: "#F5F5F7", fontSize: 20, fontWeight: "700", flexShrink: 0 },
  createTicketBtn: { height: 38, borderRadius: 999, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#F2760A", flexShrink: 0 },
  createTicketText: { fontSize: 13, fontWeight: "700", color: "#2B1600" },
  createBtn: { height: 38, borderRadius: 999, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#A31D7E", flexShrink: 0 },
  createText: { fontSize: 13, fontWeight: "700", color: "#FFFFFF" },
  searchWide: { flexDirection: "row", alignItems: "center", gap: 8, width: 240, flexShrink: 1, minWidth: 150, height: 38, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "rgba(255,255,255,0.06)", paddingHorizontal: 14 },
  searchWideText: { flex: 1, fontSize: 12.5, color: "#A9ACB8" },
  searchKbd: { fontSize: 10.5, fontWeight: "700", color: "#A9ACB8", backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1, overflow: "hidden" },
  avatarMenu: { position: "absolute", right: 0, top: 46, width: 260, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", backgroundColor: "#23242E", padding: 8, gap: 4, zIndex: 50, shadowColor: "#000000", shadowOffset: { width: 0, height: 22 }, shadowOpacity: 0.55, shadowRadius: 50 },
  avatarMenuName: { color: "#F5F5F7", fontSize: 13, fontWeight: "700", paddingHorizontal: 10, paddingVertical: 8 },
  avatarMenuBtn: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 10 },
  avatarMenuText: { color: "#F5F5F7", fontSize: 13, fontWeight: "600" },
  avatar: { width: 36, height: 36, borderRadius: 999, backgroundColor: "#F2760A", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  avatarText: { fontSize: 13, fontWeight: "800", color: "#3A1C00" },
  dock: { position: "absolute", left: "50%", bottom: 24, flexDirection: "row", alignItems: "center", gap: 9, backgroundColor: "rgba(24,25,32,0.88)", borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", borderRadius: 999, paddingVertical: 9, paddingHorizontal: 12, zIndex: 40, shadowColor: "#000000", shadowOffset: { width: 0, height: 18 }, shadowOpacity: 0.55, shadowRadius: 44 },
  dockIndicator: { position: "absolute", left: 12, top: 9, width: 44, height: 44, borderRadius: 999, borderWidth: 2.5, borderColor: "#FFFFFF", zIndex: 2 },
  dockBtn: { width: 44, height: 44, borderRadius: 999, alignItems: "center", justifyContent: "center", position: "relative" },
  dockBadge: { position: "absolute", top: -2, right: -2, backgroundColor: "#EC2C6D", borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, borderWidth: 2, borderColor: "#181920", zIndex: 3 },
  dockBadgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  dockSep: { width: 1, height: 34, backgroundColor: "rgba(255,255,255,0.16)" },
  dockCall: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "rgba(255,255,255,0.07)", borderRadius: 999, paddingVertical: 6, paddingLeft: 6, paddingRight: 16 },
  dockCallPh: { width: 34, height: 34, borderRadius: 999, backgroundColor: "#EC2C6D", alignItems: "center", justifyContent: "center" },
  dockCallTitle: { color: "#F5F5F7", fontSize: 12.5, fontWeight: "700" },
  dockCallSub: { color: "#A9ACB8", fontSize: 10.5 },
  periodCard: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, gap: 8, maxWidth: "100%" },
  periodTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  periodControls: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 7 },
  periodLabel: { fontSize: 12.5, fontWeight: "700" },
  pill: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  pillText: { fontSize: 12.5, fontWeight: "650" } as never,
  periodBadge: { fontSize: 11, fontWeight: "800", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, borderWidth: 1, overflow: "hidden" },
  monthRow: { flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 2 },
});
