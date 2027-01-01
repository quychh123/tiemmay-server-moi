import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { WIN_MOTION } from "@/lib/motion";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { V45, V45Icon, type V45IconName } from "@/components/v45-ui";
import { useCounterMode } from "@/lib/counter-mode";
import { useThemeContextOptional } from "@/lib/theme-context";
import { GlobalSearchTasks } from "@/components/global-search-tasks";
import { useAuthSession } from "@/components/internal-auth-gate";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore, useStoreData } from "@/lib/store-provider";
import {
  availableFilterYears,
  buildDebtTaskRows,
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
  // Kỳ gọn 1 hàng như demo V45 (demo không có thẻ kỳ
  // chiếm đầu màn); Năm/Toàn năm/T1-T12/tuần thu trong nút Đổi kỳ.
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
      ? `Toàn năm / ${period.year}`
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
          backgroundColor: active ? "rgba(255,255,255,0.16)" : "transparent",
          borderColor: "transparent",
          opacity: disabled ? 0.45 : 1,
        }]}
    >
      <Text style={[styles.pillText, { color: active ? "#FFFFFF" : V45.muted, fontWeight: active ? "600" : "500" }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View testID="windows-period-filter" style={[styles.periodCard, { borderColor: colors.border, backgroundColor: "rgba(255,255,255,0.06)" }]}>
      <View style={styles.periodTop}>
        <View style={styles.periodControls}>
          <Text style={[styles.periodBadge, { color: V45.muted, backgroundColor: "transparent", borderColor: "transparent" }]}>{periodLabel}</Text>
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
            style={[styles.pill, { backgroundColor: "rgba(255,255,255,0.09)", borderColor: "transparent" }]}
          >
            <Text style={[styles.pillText, { color: V45.text, fontWeight: "600" }]}>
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
          {pill("Toàn năm", period.month === "all", () => applyPeriod({ ...period, month: "all" }), "windows-period-all-year")}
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
type NavItem = { key: Exclude<WindowsShellActive, null>; label: string; route: string; icon: V45IconName; dockBg: string; dockFg?: string };
const NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  { label: "BÁN HÀNG", items: [
    { key: "dashboard", label: "Tổng quan", route: "/(tabs)", icon: "grid", dockBg: "#2F6FDE" },
    { key: "banhang", label: "Bán nhanh", route: "/(tabs)/sales", icon: "bolt", dockBg: "#F2760A" },
    { key: "donhang", label: "Đơn hàng", route: "/(tabs)/orders", icon: "file", dockBg: "#EDEEF2", dockFg: "#333333" },
    { key: "soquy", label: "Sổ quỹ", route: "/(tabs)/cashbook", icon: "chart", dockBg: "#7C3AED" },
  ]},
  { label: "VẬN HÀNH", items: [
    { key: "suachua", label: "Sửa chữa", route: "/(tabs)/repairs", icon: "wrench", dockBg: "#C2187A" },
    { key: "kho", label: "Kho hàng", route: "/(tabs)/inventory", icon: "box", dockBg: "#1D9D63" },
    { key: "khach", label: "Khách & Công nợ", route: "/(tabs)/customers", icon: "users", dockBg: "#6D28D9" },
  ]},
  { label: "HỆ THỐNG", items: [
    { key: "saoluu", label: "Sao lưu", route: "/(tabs)/backup", icon: "save", dockBg: "#2F6FDE" },
    { key: "taikhoan", label: "Tài khoản", route: "/(tabs)/accounts", icon: "user", dockBg: "#2F6FDE" },
    { key: "hethong", label: "Hệ thống", route: "/(tabs)/system", icon: "gear", dockBg: "#2F6FDE" },
    { key: "caidat", label: "Cài đặt", route: "/(tabs)/settings", icon: "sliders", dockBg: "#2F6FDE" },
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
  const [online, setOnline] = useState(true);
  const theme = useThemeContextOptional();
  const colors = useColors();
  const { dataset } = useStoreData();
  const { counterMode, toggleCounterMode } = useCounterMode();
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
      // Demo 2 nhip: man cu mo 260ms -> nhip trong -> man moi hien dan
      // stagger the (330-900ms). Panel moi chi transform/opacity, delay
      // ngan de rail no truoc; bam nhanh animation cu bi ghi de.
      Animated.parallel([
        Animated.timing(panelX, { toValue: 0, duration: 440, delay: 140, easing: Easing.bezier(...WIN_MOTION.easeLens), useNativeDriver: true }),
        Animated.timing(panelO, { toValue: 1, duration: 440, delay: 140, easing: Easing.out(Easing.ease), useNativeDriver: true }),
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
    // Vien focus tim Windows: global.css @media min-width 700 (#8B5CF6).
    const syncOnline = () => setOnline(navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAvatarOpen(false);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.querySelector<HTMLElement>('[data-testid="global-search-open"]')?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("online", syncOnline); window.removeEventListener("offline", syncOnline); };
  }, []);

  if (Platform.OS !== "web" || width < 700 || !roleLoaded) {
    return <>{children}</>;
  }

  const go = (route: string) => {
    if (route === "/(tabs)") router.replace(route as never);
    else router.navigate(route as never);
  };
  const debtRows = dataset ? buildDebtTaskRows(dataset.orders, dataset.tickets, dataset.cash) : [];
  const taskCount = dataset
    ? dataset.tickets.filter((t: any) => t.status === "sua_xong").length + debtRows.length
    : 0;
  const badges: Partial<Record<string, number>> = dataset
    ? {
        suachua: dataset.tickets.filter((t: any) => t.status !== "cancelled" && t.status !== "da_tra").length,
        khach: debtRows.length,
      }
    : {};

  return (
    <View testID="windows-shell" style={[styles.shell, { backgroundColor: "#0E0F13" }]}>
      <View testID="windows-window" style={styles.window}>
        {!online ? (
          <View testID="windows-offline-banner" style={{ position: "absolute", top: 14, left: "50%", transform: [{ translateX: -260 }], width: 520, maxWidth: "92%", zIndex: 96, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#3A1D24", borderWidth: 1, borderColor: "rgba(255,92,92,0.5)", borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12 }}>
            <Text style={{ color: "#FFD7D7", fontSize: 13, fontWeight: "700" }}>Mất kết nối mạng</Text>
            <Text style={{ color: "#FFD7D7", fontSize: 12.5, flex: 1, minWidth: 0 }}>Chưa ghi được dữ liệu mới. Kiểm tra mạng rồi thử lại.</Text>
          </View>
        ) : null}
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
              <Text numberOfLines={1} style={styles.brandSub}>{isAdmin ? "Chủ tiệm" : "Nhân viên"}</Text>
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
                    <View style={{ position: "relative", flexShrink: 0 }}>
                      <V45Icon name={item.icon} size={21} strokeWidth={2.1} color={selected ? "#FFFFFF" : "#F5F5F7"} />
                      {badge ? (
                        <View testID={`windows-rail-badge-${item.key}`} style={[styles.navBadgeOverlay, item.key === "suachua" && { backgroundColor: "#EC2C6D" }]}>
                          <Text style={styles.navBadgeOverlayText}>{badge}</Text>
                        </View>
                      ) : null}
                    </View>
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
            <Text numberOfLines={1} style={[styles.sideFootText, { color: "#6FE3AE" }]}>● Đang kết nối</Text>
          </Animated.View>
        </Animated.View>

        <View style={styles.main}>
          <View testID="windows-topbar" style={styles.topBar}>
            <Text testID="windows-screen-title" numberOfLines={1} style={styles.screenTitle}>{activeItem?.label ?? "Tổng quan"}</Text>
            <Pressable testID="windows-search-wide" accessibilityRole="button" accessibilityLabel="Tìm kiếm toàn cục Ctrl K"
              onPress={() => { if (typeof document !== "undefined") document.querySelector<HTMLElement>('[data-testid="global-search-open"]')?.click(); }}
              style={styles.searchWide}>
              <V45Icon name="search" size={15} color={V45.muted} />
              <Text numberOfLines={1} style={styles.searchWideText}>Tìm khách, phiếu, đơn, IMEI…</Text>
              <Text style={styles.searchKbd}>Ctrl K</Text>
            </Pressable>
            <View style={{ flex: 1 }} />
            {showPeriod && isAdmin ? <WindowsPeriodFilter /> : null}
            <Pressable testID="windows-create-ticket" accessibilityRole="button" accessibilityLabel="Phiếu mới"
              onPress={() => go("/(tabs)/repairs?tao=1")} style={styles.createTicketBtn}>
              <Text style={styles.createTicketText}>+ Phiếu mới</Text>
            </Pressable>
            <GlobalSearchTasks hideSearchButton />
            <View style={{ position: "relative", zIndex: 40, flexShrink: 0 }}>
              <Pressable testID="windows-avatar" accessibilityRole="button" accessibilityLabel="Tài khoản" onPress={() => setAvatarOpen((v) => !v)} style={styles.avatar}>
                <Text style={styles.avatarText}>{(session.user?.displayName || "A").slice(0, 1).toUpperCase()}</Text>
              </Pressable>
              {avatarOpen ? (
                <View testID="windows-avatar-menu" style={styles.avatarMenu}>
                  <Text style={styles.avatarMenuName} numberOfLines={1}>{session.user?.displayName} · {session.user?.role}</Text>
                  {isAdmin ? (
                    <Pressable testID="counter-mode-toggle" accessibilityRole="button" accessibilityLabel="Nhân viên quầy ẩn vốn lãi"
                      onPress={() => { toggleCounterMode(); setAvatarOpen(false); }} style={styles.avatarMenuBtn}>
                      <Text style={styles.avatarMenuText}>{counterMode ? "Chế độ Admin — hiện vốn/lời" : "Nhân viên quầy — ẩn vốn/lời"}</Text>
                    </Pressable>
                  ) : null}
                  {isAdmin ? (
                    <Pressable testID="windows-avatar-accounts" accessibilityRole="button" onPress={() => { setAvatarOpen(false); go("/(tabs)/accounts"); }} style={styles.avatarMenuBtn}>
                      <Text style={styles.avatarMenuText}>Tài khoản & phân quyền</Text>
                    </Pressable>
                  ) : null}
                  <Pressable testID="windows-switch-account" accessibilityRole="button" onPress={() => { setAvatarOpen(false); session.switchAccount(); }} style={styles.avatarMenuBtn}>
                    <Text style={styles.avatarMenuText}>Đổi tài khoản</Text>
                  </Pressable>
                  <Pressable testID="windows-lock" accessibilityRole="button" onPress={() => { setAvatarOpen(false); session.switchAccount(); }} style={styles.avatarMenuBtn}>
                    <Text style={styles.avatarMenuText}>Khóa app (về PIN)</Text>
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

        <View testID="windows-dock" style={[styles.dock, { marginLeft: -((dockItems.length * 53 + 230) / 2) }]}>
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
                  {...({ title: item.label } as any)}
                  accessibilityState={{ selected }}
                  onPress={() => go(item.route)}
                  style={({ hovered }: any) => [styles.dockBtn, { backgroundColor: item.dockBg }, hovered && !reduced ? ({ transform: [{ translateY: -4 }, { scale: 1.06 }], transitionProperty: "transform", transitionDuration: "150ms" } as any) : null]}
                >
                  <V45Icon name={item.icon} size={20} color={item.dockFg ?? "#FFFFFF"} strokeWidth={1.9} />
                  {badge ? <View style={styles.dockBadge}><Text style={styles.dockBadgeText}>{badge}</Text></View> : null}
                </Pressable>
              </Animated.View>
            );
          })}
          <View style={styles.dockSep} />
          <Pressable testID="windows-dock-tasks" accessibilityRole="button" accessibilityLabel={`Việc cần làm ${taskCount}`} {...({ title: "Việc cần làm" } as any)}
            onPress={() => { if (typeof document !== "undefined") document.querySelector<HTMLElement>('[data-testid="tasks-open"]')?.click(); }} style={styles.dockCall}>
            <View style={styles.dockCallPh}><V45Icon name="phone" size={16} color="#FFFFFF" /></View>
            <View>
              <Text style={styles.dockCallTitle}>Việc cần làm · {taskCount}</Text>
              <Text style={styles.dockCallSub}>{debtRows[0] ? `Thu nợ ${debtRows[0].customerName}` : "Không có việc chờ"}</Text>
            </View>
          </Pressable>
          <Pressable testID="windows-dock-lock" accessibilityRole="button" accessibilityLabel="Khóa PIN" {...({ title: "Khóa PIN" } as any)}
            onPress={() => session.switchAccount()} style={[styles.dockBtn, { backgroundColor: "rgba(255,255,255,0.10)" }]}>
            <V45Icon name="shield" size={20} color="#FFFFFF" strokeWidth={1.9} />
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
  logoBadge: { width: 38, height: 38, borderRadius: 12, backgroundColor: "#C2187A", backgroundImage: "linear-gradient(135deg,#A31D7E,#F2760A)" as any, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  logoBadgeText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  brandTitle: { color: "#F5F5F7", fontSize: 16, fontWeight: "700", lineHeight: 18 },
  brandSub: { color: "#A9ACB8", fontSize: 11 },
  navLens: { position: "absolute", left: 0, right: 0, top: 0, height: 40, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.13)", zIndex: 0 },
  navItem: { height: 40, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, borderRadius: 11, marginBottom: 2, zIndex: 1, overflow: "hidden" },
  navItemText: { fontSize: 13.5, flex: 1 },
  navBadgeOverlay: { position: "absolute", top: -7, right: -12, backgroundColor: "rgba(255,255,255,0.22)", borderRadius: 999, paddingHorizontal: 5, paddingVertical: 0, borderWidth: 2, borderColor: "#131419", zIndex: 3 },
  navBadgeOverlayText: { color: "#FFFFFF", fontSize: 9.5, fontWeight: "800", fontVariant: ["tabular-nums"] },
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
  searchWide: { flexDirection: "row", alignItems: "center", gap: 8, width: 260, flexShrink: 1, minWidth: 150, height: 36, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "rgba(255,255,255,0.06)", paddingHorizontal: 14 },
  searchWideText: { flex: 1, fontSize: 12.5, color: "#A9ACB8" },
  searchKbd: { fontSize: 10.5, fontWeight: "700", color: "#A9ACB8", backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1, overflow: "hidden" },
  avatarMenu: { position: "absolute", right: 0, top: 46, width: 260, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", backgroundColor: "#23242E", padding: 8, gap: 4, zIndex: 50, shadowColor: "#000000", shadowOffset: { width: 0, height: 22 }, shadowOpacity: 0.55, shadowRadius: 50 },
  avatarMenuName: { color: "#F5F5F7", fontSize: 13, fontWeight: "700", paddingHorizontal: 10, paddingVertical: 8 },
  avatarMenuBtn: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 10 },
  avatarMenuText: { color: "#F5F5F7", fontSize: 13, fontWeight: "600" },
  avatar: { width: 36, height: 36, borderRadius: 999, backgroundColor: "#F2760A", backgroundImage: "linear-gradient(135deg,#F6A21E,#EC2C6D)" as any, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  avatarText: { fontSize: 13, fontWeight: "800", color: "#FFFFFF" },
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
  periodCard: { borderWidth: 0, borderRadius: 999, paddingHorizontal: 3, paddingVertical: 3, gap: 8, maxWidth: "100%" },
  periodTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  periodControls: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 7 },
  periodLabel: { fontSize: 12.5, fontWeight: "700" },
  pill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 0 },
  pillText: { fontSize: 12.5, fontWeight: "650" } as never,
  periodBadge: { fontSize: 11, fontWeight: "800", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, borderWidth: 1, overflow: "hidden" },
  monthRow: { flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 2 },
});
