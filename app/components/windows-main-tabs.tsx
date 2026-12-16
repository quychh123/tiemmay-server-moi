import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { WIN_MOTION } from "@/lib/motion";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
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

// Sua lag 16/12: shell bi remount khi qua tab stack (Khach/Sao luu/Tai
// khoan moi man mot shell) nen lens cu reset ve 0 roi truot lai tu mep
// trai, khong cung nhip voi noi dung. Giu vi tri lens/rail + layout nut
// + tab truoc o module: shell moi khoi tao lens dung cho dang truot do,
// truot tiep toi dich cung luc noi dung vao — nhu demo (lens di ngay khi
// bam, khong cho render man moi).
const shellLensState = { x: 0, w: 0, railY: 0, index: 0, has: false };
const shellLayouts: Record<string, { x: number; w: number }> = {};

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
  const layouts = useRef(shellLayouts);
  const lensX = useRef(new Animated.Value(shellLensState.x)).current;
  const lensW = useRef(new Animated.Value(shellLensState.w)).current;
  const railY = useRef(new Animated.Value(shellLensState.railY)).current;
  const activeIndex = Math.max(0, NAV_ITEMS.findIndex((i) => i.key === active));
  // Man moi (shell remount) ma tab khac tab truoc: bat dau truot ngay tu
  // frame dau, noi dung van hien du (opacity 1) — khong frame toi/ghost.
  const enter = useRef(new Animated.Value(shellLensState.has && shellLensState.index !== activeIndex ? 0 : 1)).current;
  const prevIndex = useRef(shellLensState.has ? shellLensState.index : activeIndex);
  const direction = activeIndex >= prevIndex.current ? 1 : -1;
  // Ghi vi tri lens dang truot vao module de shell sau noi tiep.
  useEffect(() => {
    // Shell an (stack giu man cu) co lens 0 — khong ghi de vi tri that.
    const ix = lensX.addListener(({ value }) => { if (value > 0) shellLensState.x = value; });
    const iw = lensW.addListener(({ value }) => { if (value > 0) shellLensState.w = value; });
    const ir = railY.addListener(({ value }) => { shellLensState.railY = value; });
    return () => { lensX.removeListener(ix); lensW.removeListener(iw); railY.removeListener(ir); };
  }, [lensW, lensX, railY]);

  const moveLensTo = useCallback((index: number) => {
    const item = NAV_ITEMS[index];
    const box = item ? layouts.current[item.key] : undefined;
    if (!box || box.w <= 0) return;
    shellLensState.has = true;
    if (systemReducedMotion() || theme?.reducedMotion) {
      lensX.setValue(box.x); lensW.setValue(box.w); railY.setValue(index * 42);
      shellLensState.x = box.x; shellLensState.w = box.w; shellLensState.railY = index * 42;
      return;
    }
    const ease = Easing.bezier(...WIN_MOTION.easeLens);
    Animated.timing(lensX, { toValue: box.x, useNativeDriver: false, duration: WIN_MOTION.lensMs, easing: ease }).start();
    Animated.timing(lensW, { toValue: box.w, useNativeDriver: false, duration: WIN_MOTION.lensMs, easing: ease }).start();
    Animated.timing(railY, { toValue: index * 42, useNativeDriver: true, duration: WIN_MOTION.lensMs, easing: ease }).start();
  }, [lensW, lensX, railY, theme?.reducedMotion]);
  const moveLens = useCallback(() => moveLensTo(activeIndex), [activeIndex, moveLensTo]);

  useEffect(() => { moveLens(); }, [moveLens, width]);
  // Sua lag 16/12: tab stack (Khach/Sao luu/Tai khoan) lan dau bam moi
  // tai chunk JS cua man do -> hero hien cham 0,4-0,9s du da bo animation
  // cho. Nap truoc chunk luc ranh sau khi shell hien (web-only, guard
  // Hermes), bam tab chi con mount/render.
  useEffect(() => {
    if (Platform.OS !== "web" || width < 700 || !roleLoaded || !isAdmin) return;
    const prefetch = () => {
      for (const route of ["/customers", "/backup", "/accounts", "/(tabs)/sales", "/settings", "/system"]) {
        try { router.prefetch(route as never); } catch { /* chunk nap khi bam nhu cu */ }
      }
    };
    const ric = (globalThis as any).requestIdleCallback as ((cb: () => void, opts?: object) => number) | undefined;
    if (typeof ric === "function") {
      const id = ric(prefetch, { timeout: 2500 });
      return () => (globalThis as any).cancelIdleCallback?.(id);
    }
    const t = setTimeout(prefetch, 900);
    return () => clearTimeout(t);
  }, [isAdmin, roleLoaded, router, width]);
  useEffect(() => {
    // Sua lag 16/12: bo leave cho 240ms + enter opacity 0/blur 7 toan
    // man (video: vung duoi toi trong 0,5-1s, ghost man cu, the mau
    // hien muon). Nay bam tab la di ngay, noi dung moi hien du tu frame
    // dau, chi truot 28px/300ms cung nhip lens .55s nhu demo.
    const reduced = systemReducedMotion() || theme?.reducedMotion;
    if (reduced) {
      enter.setValue(1);
    } else {
      enter.setValue(0);
      Animated.timing(enter, { toValue: 1, duration: WIN_MOTION.enterMs, easing: Easing.bezier(...WIN_MOTION.easeOut), useNativeDriver: true }).start();
    }
    prevIndex.current = activeIndex;
    shellLensState.index = activeIndex;
    shellLensState.has = true;
  }, [active, activeIndex, enter, theme?.reducedMotion]);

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
    // Specular demo .card:before radial 420x180 theo --mx/--my, hover
    // mới hiện. RN không có :before nên tiêm CSS web 1 lần trong shell
    // Windows; card gắn className vitrea-card (web-only, native bỏ qua).
    if (!document.getElementById("vitrea-specular")) {
      const st = document.createElement("style");
      st.id = "vitrea-specular";
      st.textContent = ".vitrea-card{position:relative;overflow:hidden}.vitrea-card:before{content:'';position:absolute;inset:0;background:radial-gradient(420px 180px at var(--mx,20%) var(--my,0%),rgba(255,255,255,.14),transparent 62%);opacity:0;transition:opacity .25s;pointer-events:none;z-index:1}.vitrea-card:hover:before{opacity:1}";
      document.head.appendChild(st);
    }
    let moveRaf = 0;
    const onMove = (e: PointerEvent) => {
      if (moveRaf) return;
      const { clientX, clientY, target } = e;
      moveRaf = requestAnimationFrame(() => {
        moveRaf = 0;
        const el = (target as HTMLElement)?.closest?.(".vitrea-card") as HTMLElement | null;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${((clientX - r.left) / r.width) * 100}%`);
        el.style.setProperty("--my", `${((clientY - r.top) / r.height) * 100}%`);
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointermove", onMove); };
  }, []);


  if (Platform.OS !== "web" || width < 700 || !roleLoaded || !isAdmin) {
    return <>{children}</>;
  }

  const go = (route: string, targetKey?: WindowsShellActive) => {
    // Bam la lens truot ngay + di ngay cung luc (nhu demo go() moveLens
    // truoc), khong cho leave/render man moi.
    const targetIndex = targetKey ? NAV_ITEMS.findIndex((i) => i.key === targetKey) : -1;
    if (targetIndex >= 0 && targetIndex !== activeIndex) moveLensTo(targetIndex);
    router.push(route as never);
  };
  // Co giãn top pill (checker 15/12: 1440 nhãn cắt "Giao d…/K…/Khách…"
  // vì navItem/Text shrink trong khi phải còn ~210px trống): nhãn +
  // badge không shrink, brand/actions gọn dần theo bề rộng để 7 nhãn
  // đọc đủ ở 1440/1920, lens vẫn đo onLayout từng nút nên khớp.
  // Ngưỡng demo Vitrea: @media (max-width:1500px) thu h1/KPI/nav/qcard.
  const compact = width <= 1500;
  const narrow = width < 1100;

  return (
    <View testID="windows-shell" style={styles.shell}>
      {/* Nền demo Vitrea (#1): gradient 145deg #101216→#171a1f→#0c0e11
          + 3 radial blue/yellow/green + swoosh cong opacity .55, vẽ SVG
          phủ kín shell đặc (vẫn che hẳn màn cũ, chống chồng ma). */}
      <View pointerEvents="none" testID="windows-shell-bg" style={styles.shellBg}>
        <Svg width="100%" height="100%" viewBox="0 0 1600 900" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="vitrea-bg" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#101216" />
              <Stop offset="0.46" stopColor="#171A1F" />
              <Stop offset="1" stopColor="#0C0E11" />
            </LinearGradient>
            <LinearGradient id="vitrea-glow-blue" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#7CC4FF" stopOpacity={0.16} />
              <Stop offset="1" stopColor="#7CC4FF" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={1600} height={900} fill="url(#vitrea-bg)" />
          <Circle cx={1408} cy={-90} r={560} fill="url(#vitrea-glow-blue)" />
          <Circle cx={-128} cy={972} r={520} fill="#FACC15" opacity={0.05} />
          <Circle cx={880} cy={1062} r={420} fill="#4ADE80" opacity={0.05} />
          <Path d="M-80 640 C 420 520, 760 760, 1680 420" fill="none" stroke="rgba(255,255,255,0.055)" strokeWidth={90} />
          <Path d="M-60 180 C 520 300, 980 -60, 1660 200" fill="none" stroke="rgba(255,255,255,0.033)" strokeWidth={130} />
          <Circle cx={1330} cy={180} r={150} fill="rgba(255,255,255,0.025)" />
          <Circle cx={240} cy={760} r={110} fill="rgba(255,255,255,0.022)" />
        </Svg>
      </View>
      <View style={[styles.topBar, compact && { gap: 10 }]}>
        <View style={[styles.brand, compact && { paddingHorizontal: 10, gap: 8 }]}>
          <View style={styles.brandMark}>
            <Svg width={30} height={30} viewBox="0 0 30 30" style={{ position: "absolute", top: 0, left: 0 }}>
              <Defs>
                <LinearGradient id="vitrea-logo" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#BFE3FF" />
                  <Stop offset="1" stopColor="#7CC4FF" />
                </LinearGradient>
              </Defs>
              <Circle cx={15} cy={15} r={15} fill="url(#vitrea-logo)" />
            </Svg>
            <Text style={styles.brandMarkText}>TM</Text>
          </View>
          {narrow ? null : (
            <View>
              <Text style={[styles.brandTitle, { color: colors.foreground }]}>Tiệm Máy</Text>
              <Text style={[styles.brandSub, { color: colors.muted }]}>Quầy sửa chữa &amp; bán lẻ</Text>
            </View>
          )}
        </View>
        <View testID="windows-top-nav" style={[styles.topNav]}>
          <Animated.View
            pointerEvents="none"
            testID="windows-nav-lens"
            style={[styles.navLens, { width: lensW, transform: [{ translateX: lensX }] }]}
          >
            {/* Vệt sáng :after demo: inset 1px 12% auto, cao 45%. */}
            <View pointerEvents="none" testID="windows-nav-lens-specular" style={styles.navLensSpecular} />
          </Animated.View>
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
                  const { x, width: w } = e.nativeEvent.layout;
                  if (w <= 0) return; // shell an: khong ghi de layout that
                  layouts.current[item.key] = { x, w };
                  if (selected) moveLens();
                }}
                onPress={() => go(item.route, item.key)}
                style={[styles.navItem, compact && { paddingHorizontal: 11, paddingVertical: 8, gap: 7 }]}
              >
                <IconSymbol name={item.icon} size={15} color={selected ? "#FFFFFF" : colors.muted} />
                <Text numberOfLines={1} style={[styles.navLabel, compact && { fontSize: 12.5 }, { color: selected ? "#FFFFFF" : colors.muted }]}>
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
            testID="windows-rail-search"
            accessibilityRole="button"
            accessibilityLabel="Tìm kiếm"
            onPress={() => {
              if (Platform.OS === "web" && typeof document !== "undefined") {
                document.querySelector<HTMLElement>('[data-testid="global-search-open"]')?.click();
              }
            }}
            style={styles.railItem}
          >
            <IconSymbol name="magnifyingglass" size={17} color={colors.muted} />
          </Pressable>
          <Pressable
            testID="windows-rail-create"
            accessibilityRole="button"
            accessibilityLabel="Tạo đơn Bán nhanh"
            onPress={() => go("/(tabs)/sales")}
            style={styles.railPlus}
          >
            <Svg width={36} height={36} viewBox="0 0 36 36" style={{ position: "absolute", top: 0, left: 0 }}>
              <Defs>
                <LinearGradient id="vitrea-plus" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#9FD2FF" />
                  <Stop offset="1" stopColor="#5AA9F5" />
                </LinearGradient>
              </Defs>
              <Circle cx={18} cy={18} r={18} fill="url(#vitrea-plus)" />
            </Svg>
            <IconSymbol name="plus" size={17} color="#08131F" />
          </Pressable>
          {NAV_ITEMS.map((item) => (
            <Pressable
              key={item.key}
              testID={`windows-rail-${item.key}`}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active === item.key }}
              onPress={() => go(item.route, item.key)}
              style={styles.railItem}
            >
              <IconSymbol name={item.icon} size={17} color={active === item.key ? "#FFFFFF" : colors.muted} />
            </Pressable>
          ))}
          <View style={styles.railSpacer} />
          <Pressable
            testID="windows-rail-settings"
            accessibilityRole="button"
            accessibilityLabel="Cài đặt"
            onPress={() => go("/settings")}
            style={styles.railItem}
          >
            <IconSymbol name="gearshape" size={17} color={colors.muted} />
          </Pressable>
          {theme ? (
            <Pressable
              testID="windows-rail-glass"
              accessibilityRole="button"
              accessibilityLabel={theme.glassDensity === "clear" ? "Kính trong, bấm để đổi Kính đặc" : "Kính đặc, bấm để đổi Kính trong"}
              onPress={() => theme.setGlassDensity(theme.glassDensity === "clear" ? "regular" : "clear")}
              style={styles.railItem}
            >
              <IconSymbol name="sun.max" size={17} color={colors.muted} />
            </Pressable>
          ) : null}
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
              flex: 1, minHeight: 0,
              opacity: 1,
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
  shell: { flex: 1, minHeight: 0, paddingLeft: 18, paddingRight: 26, paddingTop: 18, paddingBottom: 20, gap: 16, backgroundColor: "#0C0E11", overflow: "hidden" },
  shellBg: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 18, zIndex: 30 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", backgroundColor: "rgba(255,255,255,0.055)", borderRadius: 999, paddingLeft: 8, paddingRight: 16, paddingVertical: 7, flexShrink: 0, backdropFilter: "blur(14px)" } as never,
  brandMark: { width: 30, height: 30, borderRadius: 999, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  brandMarkText: { fontSize: 12, fontWeight: "800", color: "#0B1220" },
  brandTitle: { fontSize: 15, fontWeight: "700", letterSpacing: 0.2 },
  brandSub: { fontSize: 11 },
  topNav: { flexDirection: "row", alignItems: "center", gap: 2, marginLeft: "auto", marginRight: "auto", borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", backgroundColor: "rgba(255,255,255,0.045)", borderRadius: 999, padding: 5, position: "relative", overflow: "hidden", flexShrink: 1, backdropFilter: "blur(16px)", shadowColor: "#000000", shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.35, shadowRadius: 34 } as never,
  navLens: { position: "absolute", top: 5, bottom: 5, left: 0, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.15)", overflow: "hidden", shadowColor: "#000000", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 18, boxShadow: "inset 0 1px 0 rgba(255,255,255,0.28), inset 0 -8px 16px rgba(124,196,255,0.12), 0 6px 18px rgba(0,0,0,0.35)" } as never,
  navLensSpecular: { position: "absolute", top: 1, left: "12%", right: "12%", height: "45%", borderRadius: 999, backgroundImage: "linear-gradient(rgba(255,255,255,0.35), transparent)" } as never,
  navItem: { flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 15, paddingVertical: 8, borderRadius: 999, flexShrink: 0 },
  navLabel: { fontSize: 13.5, fontWeight: "600", flexShrink: 0 },
  navBadge: { fontSize: 10, fontWeight: "800", fontVariant: ["tabular-nums"], flexShrink: 0 },
  topActions: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 0 },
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
  rail: { width: 52, flexBasis: 52, flexShrink: 0, alignSelf: "stretch", gap: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", backgroundColor: "rgba(255,255,255,0.04)", borderRadius: 26, paddingVertical: 14, alignItems: "center", position: "relative", backdropFilter: "blur(16px)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.09)" } as never,
  railSpacer: { flex: 1 },
  railLens: { position: "absolute", top: 97, left: 7, width: 38, height: 38, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.14)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.28), 0 6px 16px rgba(0,0,0,0.3)" } as never,
  railPlus: { width: 36, height: 36, borderRadius: 999, alignItems: "center", justifyContent: "center", overflow: "hidden", shadowColor: "#5AA9F5", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 20 },
  railItem: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 999 },
  main: { flex: 1, minWidth: 0, minHeight: 0, overflow: "hidden", gap: 16 },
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
