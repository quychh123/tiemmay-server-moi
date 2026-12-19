import { useFocusEffect, useRouter } from "expo-router";
import { GlassPressable as Pressable, StaggerRise } from "@/components/liquid-glass";
import React from "react";
import { ActivityIndicator, Animated, Easing, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Polyline, Stop } from "react-native-svg";
import { ToastBanner } from "@/components/period-bar";
import { SquircleIcon, type SquircleIconName } from "@/components/squircle-icon";
import { useColors } from "@/hooks/use-colors";
import { useShowCost } from "@/lib/counter-mode";
import { useThemeContextOptional } from "@/lib/theme-context";
import { WIN_MOTION, WIN_RISE_MOTION } from "@/lib/motion";
import { formatVnd, weeksOfMonth, type DashboardSummary } from "@/shared/money-engine";
import { useStore } from "@/lib/store-provider";

export interface DashboardWebProps {
  dash: DashboardSummary | null;
  loading: boolean;
}

// Vitrea redo W1 (anh chê xám dày/không giống demo 15/12): kính mỏng
// rgba trắng .045–.075 trên nền gần đen #05070C, viền sáng .14, bo 24;
// KHÔNG dùng colors.surface (trắng .13 trên shell xám #2F3742 = dày xám).
/** Rút gọn tiền cho cột bar 58px demo (18,45tr) — số đầy đủ ở KPI/big. */
export function shortMoney(v: number): string {
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${(v / 1_000_000).toFixed(2).replace(".", ",").replace(/,?0+$/, "")}tr`;
  if (a >= 1_000) return `${Math.round(v / 1_000)}k`;
  return formatVnd(v);
}

/**
 * Dashboard Windows Lumelle gon (N5 16/12): head 1 dong, 4 KPI, chart cot + Dang dien ra, Di nhanh/Món bán chạy/Số dư quỹ.
 * Số thật từ DashboardSummary, không số mẫu. Không animation opacity
 * toàn màn (gây chồng ma khi chuyển tab).
 */
export function DashboardWeb({ dash, loading }: DashboardWebProps) {
  const colors = useColors();
  const styles = React.useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const { width, height: winH } = useWindowDimensions();
  const compact = width <= 1500;
  // Cua so thap (1440x900): chart co nhu demo flex de the nhanh khong cat day.
  const chartH = winH <= 960 ? 118 : 208;
  const { dataset, period, setPeriod } = useStore();
  const showCost = useShowCost();
  const theme = useThemeContextOptional();
  const money = (v: number | undefined) => formatVnd(v ?? 0);
  const costMoney = (v: number | undefined) => (showCost ? money(v) : "—");
  const chart = dash?.chart ?? [];
  // Fix 15/12: Đã thu = tiền giữ RÒNG (cashCollectedNet, đã trừ hoàn),
  // không phải thu gộp chưa trừ hoàn — khớp Android + Sổ quỹ.
  const collectedPct = dash && dash.realizedRevenue > 0
    ? Math.min(100, Math.round((dash.cashCollectedNet / dash.realizedRevenue) * 1000) / 10)
    : 0;
  const collectedLabel = `${String(collectedPct).replace(".", ",")}%`;
  const marginPct = dash && dash.realizedRevenue > 0 ? Math.round((dash.netProfit / dash.realizedRevenue) * 100) : 0;
  const best = chart.length ? chart.reduce((a, c) => (c.revenue > a.revenue ? c : a), chart[0]) : null;
  const debt = dash?.debtTotal ?? 0;

  const kpis: Array<{
    testID: string;
    icon: SquircleIconName;
    value: string;
    raw: number | null;
    label: string;
    badge: string | null;
    badgeBg: string;
    badgeColor: string;
  }> = [
    {
      testID: "dashboard-realized-kpi",
      icon: "chart",
      value: money(dash?.realizedRevenue),
      raw: dash?.realizedRevenue ?? 0,
      label: "DOANH THU THỰC HIỆN",
      badge: `${dash?.orderCount ?? 0} đơn`,
      badgeBg: "rgba(255,209,102,0.85)",
      badgeColor: "#35101F",
    },
    {
      testID: "dashboard-cash-collected",
      icon: "cash",
      value: money(dash?.cashCollectedNet),
      raw: dash?.cashCollectedNet ?? 0,
      label: "ĐÃ THU GIỮ RÒNG",
      badge: collectedLabel,
      badgeBg: "rgba(74,222,128,0.85)",
      badgeColor: "#052E16",
    },
    {
      testID: "dashboard-net-profit",
      icon: "trend",
      value: showCost ? money(dash?.netProfit) : "—",
      raw: showCost ? (dash?.netProfit ?? 0) : null,
      label: "LỜI RÒNG",
      badge: showCost ? `${marginPct}%` : null,
      badgeBg: marginPct >= 0 ? "rgba(74,222,128,0.85)" : "rgba(251,113,133,0.8)",
      badgeColor: marginPct >= 0 ? "#052E16" : "#FFFFFF",
    },
    {
      testID: "dashboard-debt",
      icon: "clock",
      value: money(dash?.debtTotal),
      raw: dash?.debtTotal ?? 0,
      label: "CÒN NỢ TOÀN THỜI GIAN",
      badge: debt > 0 ? "chưa thu" : "đã thu đủ",
      badgeBg: debt > 0 ? "rgba(251,113,133,0.8)" : "rgba(74,222,128,0.85)",
      badgeColor: debt > 0 ? "#FFFFFF" : "#052E16",
    },
  ];

  const bestSellers = (() => {
    const map = new Map<string, { name: string; qty: number; amount: number }>();
    for (const o of dataset?.orders ?? []) {
      if (o.status === "cancelled") continue;
      for (const it of o.items ?? []) {
        const cur = map.get(it.name) ?? { name: it.name, qty: 0, amount: 0 };
        cur.qty += it.qty ?? 1; cur.amount += (it.price ?? 0) * (it.qty ?? 1); map.set(it.name, cur);
      }
    }
    return [...map.values()].sort((a, b) => b.qty - a.qty).slice(0, 3);
  })();
  const lastRevenueIndex = chart.reduce((last, c, i) => (c.revenue > 0 ? i : last), -1);
  const chartCols = chart.slice(Math.max(0, (lastRevenueIndex >= 0 ? lastRevenueIndex + 1 : chart.length) - 12), lastRevenueIndex >= 0 ? lastRevenueIndex + 1 : chart.length);
  const chartMax = Math.max(1, ...chartCols.map((c) => c.revenue));
  // Chuyen dong demo Lumelle (17/12): the rise .42s delay i*45ms moi lan
  // panel active (focus), cot chart cao dan .5s. Panel dung san mount an
  // tu dau nen phai kich hoat theo focus, khong theo mount. Giam chuyen
  // dong (cong tac trong app) thi dung yen ngay.
  const reducedMotion = theme?.reducedMotion ?? false;
  const [riseActive, setRiseActive] = React.useState(false);
  useFocusEffect(
    React.useCallback(() => {
      setRiseActive(true);
      return () => setRiseActive(false);
    }, []),
  );
  const chartProgress = React.useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  React.useEffect(() => {
    if (!riseActive) return;
    if (reducedMotion) { chartProgress.setValue(1); return; }
    chartProgress.setValue(0);
    const anim = Animated.timing(chartProgress, {
      toValue: 1,
      duration: WIN_MOTION.chartMs,
      easing: Easing.bezier(...WIN_MOTION.easeLens),
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [chartProgress, reducedMotion, riseActive]);

  return (
    <View testID="windows-hero-dashboard" style={styles.root}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
        <ToastBanner />
        <View testID="windows-hero-title">
          <Text style={styles.eyebrow}>KỲ ĐANG XEM · SỐ THẬT</Text>
          <Text style={[styles.title, compact && { fontSize: 30, lineHeight: 34 }]} numberOfLines={1}>Chào buổi sáng, anh</Text>
          <Text style={styles.sub}>Doanh thu, tiền đã thu, lời và việc cần làm trong một lượt.</Text>
        </View>
        {loading && !dash ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
            <Text style={{ color: colors.muted, fontSize: 13 }}>Đang tải dữ liệu...</Text>
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <View testID="windows-hero-kpis" style={styles.kpiGrid}>
              {kpis.map((k, i) => (
                <StaggerRise key={k.testID} index={i} active={riseActive} motion={WIN_RISE_MOTION} testID={`dashboard-rise-kpi-${i}`} style={{ flexGrow: 1, flexBasis: 220, minWidth: 200 }}>
                <View style={[styles.card, styles.kpiCard, { height: "100%" }]}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <SquircleIcon name={k.icon} size={36} />
                    <Text style={[styles.kpiLabel, { flex: 1 }]}>{k.label}</Text>
                  </View>
                  <Text testID={k.testID} style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit>{k.value}</Text>
                  {k.badge ? <Text style={[styles.badge, { backgroundColor: k.badgeBg, color: k.badgeColor, alignSelf: "flex-start" }]}>{k.badge}</Text> : null}
                </View>
                </StaggerRise>
              ))}
            </View>
            <View style={styles.gridMain}>
              <StaggerRise index={4} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-chart" style={{ flex: 2.15, minWidth: 460 }}>
              <View style={[styles.card, styles.chartCard, { height: "100%" }]}>
                <View style={styles.cardHead}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.cardTitle}>Thu theo nguồn</Text>
                    <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>Thu gộp theo nguồn · ngày gốc · chưa trừ hoàn</Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text testID="dashboard-chart-gross-total" style={{ color: colors.muted, fontSize: 13, fontWeight: "700" }}>{money(chartCols.reduce((s, c) => s + c.revenue, 0))}</Text>
                    <Text testID="dashboard-realized-revenue" style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>Doanh thu thực hiện {money(dash?.realizedRevenue)}</Text>
                  </View>
                </View>
                {chartCols.length === 0 ? (
                  <Text style={styles.empty}>Chưa có dữ liệu biểu đồ trong kỳ.</Text>
                ) : (
                  <View testID="dashboard-chart" style={styles.barChart}>
                    {chartCols.map((c, i) => (
                      <View key={`${c.label}-${i}`} style={styles.barCol}>
                        <Animated.View style={[styles.barStack, { height: chartProgress.interpolate({ inputRange: [0, 1], outputRange: [3, c.revenue > 0 ? Math.max(6, Math.round((c.revenue / chartMax) * (chartH - 30))) : 3] }), opacity: c.revenue > 0 ? 1 : 0.25 }]}>
                          {c.revenue > 0 ? (<>
                            <View style={{ height: `${(c.accessory / c.revenue) * 100}%`, backgroundColor: "#0D9488" }} />
                            <View style={{ height: `${(c.repair / c.revenue) * 100}%`, backgroundColor: colors.primary }} />
                            <View style={{ height: `${(c.counter / c.revenue) * 100}%`, backgroundColor: colors.accent2 }} />
                          </>) : <View style={{ height: "100%", backgroundColor: colors.muted }} />}
                        </Animated.View>
                        <Text style={styles.monthLabel} numberOfLines={1}>{c.label}</Text>
                      </View>
                    ))}
                  </View>
                )}
                <View style={styles.legendRow}>
                  <View style={styles.legend}><View style={[styles.legendDot, { backgroundColor: colors.accent2 }]} /><Text style={styles.legendText}>Bán tại quầy</Text></View>
                  <View style={styles.legend}><View style={[styles.legendDot, { backgroundColor: colors.primary }]} /><Text style={styles.legendText}>Sửa chữa</Text></View>
                  <View style={styles.legend}><View style={[styles.legendDot, { backgroundColor: "#0D9488" }]} /><Text style={styles.legendText}>Phụ kiện</Text></View>
                </View>
              </View>
              </StaggerRise>
              <StaggerRise index={5} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-side" style={{ flex: 1, minWidth: 300 }}>
              <View style={[styles.card, { flex: 1, minWidth: 300, height: "100%" }]}>
                <Text style={styles.cardTitle}>Đang diễn ra</Text>
                {(dash?.recentTransactions ?? []).length === 0 ? (
                  <Text style={styles.empty}>Chưa có giao dịch nào trong kỳ.</Text>
                ) : (dash?.recentTransactions ?? []).slice(0, 4).map((t) => (
                  <Pressable key={t.id} accessibilityRole="button" onPress={() => router.navigate("/(tabs)/transactions" as never)} style={styles.taskRow}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.taskTitle} numberOfLines={1}>{t.title}</Text>
                      <Text style={styles.taskSub} numberOfLines={1}>{t.person} · {t.statusLabel}</Text>
                    </View>
                    <Text style={styles.taskAmt}>{money(t.amount)}</Text>
                  </Pressable>
                ))}
              </View>
              </StaggerRise>
            </View>
            <View style={styles.cols3}>
              <StaggerRise index={6} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-col-6" style={{ flexGrow: 1, flexBasis: 280, minWidth: 260 }}>
              <View style={[styles.card, styles.colCard, { height: "100%" }]}>
                <Text style={styles.cardTitle}>Đi nhanh</Text>
                <View style={{ gap: 10, marginTop: 12 }}>
                  {[
                    { label: "Bán nhanh", route: "/(tabs)/sales", primary: true },
                    { label: "Tạo phiếu", route: "/(tabs)/repairs?tao=1", primary: false },
                    { label: "Nhập kho", route: "/(tabs)/inventory", primary: false },
                    { label: "Sổ quỹ", route: "/(tabs)/cashbook", primary: false },
                  ].map((b) => (
                    <Pressable key={b.label} testID={`dashboard-quick-${b.label}`} accessibilityRole="button" accessibilityLabel={b.label}
                      onPress={() => router.navigate(b.route as never)}
                      style={[styles.quickBtn, b.primary && styles.quickBtnPrimary]}>
                      <Text style={[styles.quickBtnText, b.primary && { color: colors.onAccent }]}>{b.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              </StaggerRise>
              <StaggerRise index={7} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-col-7" style={{ flexGrow: 1, flexBasis: 280, minWidth: 260 }}>
              <View style={[styles.card, styles.colCard, { height: "100%" }]}>
                <Text style={styles.cardTitle}>Món bán chạy</Text>
                {bestSellers.length === 0 ? <Text style={styles.empty}>Chưa có món nào bán ra.</Text> :
                  bestSellers.map((b) => (
                    <View key={b.name} style={styles.taskRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.taskTitle} numberOfLines={1}>{b.name}</Text>
                        <Text style={styles.taskSub}>{b.qty} món</Text>
                      </View>
                      <Text style={styles.taskAmt}>{money(b.amount)}</Text>
                    </View>
                  ))}
              </View>
              </StaggerRise>
              <StaggerRise index={8} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-col-8" style={{ flexGrow: 1, flexBasis: 280, minWidth: 260 }}>
              <View style={[styles.card, styles.colCard, { height: "100%" }]}>
                <Text style={styles.cardTitle}>Số dư quỹ</Text>
                <Text testID="dashboard-cash-balance" style={[styles.kpiValue, { marginTop: 10 }]}>{money(dash?.cashBalance)}</Text>
                <Text style={[styles.taskSub, { marginTop: 6 }]}>Tiền tiệm thực giữ. Đầu kỳ/Cuối kỳ nằm trong Đối soát kỳ.</Text>
                <Pressable testID="dashboard-open-reconcile" accessibilityRole="button" onPress={() => router.navigate("/(tabs)/cashbook?doisoat=1" as never)} style={[styles.quickBtn, { marginTop: 14 }]}>
                  <Text style={styles.quickBtnText}>Mở đối soát kỳ</Text>
                </Pressable>
              </View>
              </StaggerRise>
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useColors>) {
  const INK = colors.foreground;
  const MUTED = colors.muted;
  const FAINT = colors.muted;
  const GLASS = colors.surface;
  const GLASS_BORDER = colors.border;
  return StyleSheet.create({
  eyebrow: { color: colors.primary, fontSize: 11, fontWeight: "800", letterSpacing: 1.6, marginBottom: 6 },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  kpiCard: { flexGrow: 1, flexBasis: 220, minWidth: 200, padding: 18, gap: 8 },
  kpiValue: { color: INK, fontSize: 28, fontWeight: "800", letterSpacing: -0.5, fontVariant: ["tabular-nums"] },
  barChart: { flexDirection: "row", alignItems: "flex-end", gap: 12, paddingTop: 14, minHeight: 150 },
  barCol: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 7, minWidth: 0 },
  barStack: { width: "68%", maxWidth: 54, borderRadius: 10, overflow: "hidden" },
  taskRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.border },
  taskTitle: { color: INK, fontSize: 14, fontWeight: "700" },
  taskSub: { color: MUTED, fontSize: 12, marginTop: 2 },
  taskAmt: { color: INK, fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] },
  cols3: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  colCard: { flexGrow: 1, flexBasis: 280, minWidth: 260, padding: 18 },
  quickBtn: { minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  quickBtnPrimary: { backgroundColor: colors.accent2, borderColor: colors.accent2 },
  quickBtnText: { color: INK, fontSize: 14, fontWeight: "800" },
  root: { flex: 1, minHeight: 0, backgroundColor: "transparent", overflow: "hidden", fontFamily: Platform.OS === "web" ? '"Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif' : undefined } as never,
  rootOrb: { position: "absolute", width: 0, height: 0 },
  rootOrbInner: { position: "absolute", width: 0, height: 0 },
  scroll: { flex: 1, minHeight: 0 },
  container: { paddingHorizontal: 4, paddingTop: 2, paddingBottom: 24, gap: 16 },
  headerRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: 34, paddingHorizontal: 4, paddingTop: 2 },
  title: { fontSize: 40, lineHeight: 42, fontWeight: "750", letterSpacing: -0.5, color: INK } as never,
  sub: { fontSize: 13, marginTop: 7, color: MUTED, fontWeight: "600" },
  kpiRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 38, marginLeft: "auto", paddingBottom: 4 },
  kpi: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  kpiIcon: {
    width: 36,
    height: 36,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: GLASS_BORDER,
    backgroundColor: GLASS,
    alignItems: "center",
    justifyContent: "center",
  },
  kpiValueRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  kpiTop: { fontSize: 21, fontWeight: "750", letterSpacing: -0.2, color: INK, fontVariant: ["tabular-nums"] } as never,
  badge: { fontSize: 11, fontWeight: "700", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  kpiLabel: { fontSize: 12, marginTop: 3, color: MUTED },
  iceBtn: {
    borderWidth: 1,
    borderColor: GLASS_BORDER,
    backgroundColor: GLASS,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  iceBtnText: { fontSize: 13, fontWeight: "700", color: INK },
  loading: { alignItems: "center", gap: 10, paddingVertical: 40 },
  gridMain: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  card: {
    borderWidth: 1,
    borderColor: GLASS_BORDER,
    borderRadius: 22,
    backgroundColor: GLASS,
    paddingHorizontal: 22,
    paddingVertical: 20,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 22 },
    shadowOpacity: 0.38,
    shadowRadius: 48,
  } as never,
  chartCard: { flex: 2.15, minWidth: 460, paddingBottom: 14 },
  sideCard: { flex: 1, minWidth: 300 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  cardTitle: { fontSize: 13, fontWeight: "650", color: MUTED } as never,
  seg: { flexDirection: "row", padding: 3, borderRadius: 999, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border },
  segBtn: { paddingHorizontal: 13, paddingVertical: 5, borderRadius: 999 },
  segBtnActive: { backgroundColor: colors.selectedBg },
  segText: { fontSize: 12, fontWeight: "650", color: MUTED } as never,
  roundBtn: { width: 30, height: 30, borderRadius: 999, borderWidth: 1, borderColor: GLASS_BORDER, backgroundColor: colors.surface2, alignItems: "center", justifyContent: "center" },
  roundBtnText: { fontSize: 14, color: MUTED },
  legendRow: { flexDirection: "row", gap: 18, marginTop: 8 },
  legend: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 999 },
  legendText: { fontSize: 12, color: MUTED },
  bigMoneyRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: 12, marginTop: 12 },
  bigMoney: { fontSize: 34, fontWeight: "780", letterSpacing: -0.4, color: INK, fontVariant: ["tabular-nums"] } as never,
  sideBig: { fontSize: 32, fontWeight: "780", color: INK, fontVariant: ["tabular-nums"] } as never,
  bigMoneySub: { fontSize: 12.5, fontWeight: "600", color: MUTED },
  empty: { fontSize: 12.5, paddingVertical: 60, color: MUTED },
  monthsRow: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 2, paddingTop: 6, paddingBottom: 2 },
  monthLabel: { fontSize: 11, color: FAINT },
  chartFoot: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 28,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 14,
    marginTop: 10,
  },
  footStat: { gap: 2 },
  footLabel: { fontSize: 11.5, color: MUTED },
  footValue: { fontSize: 16, fontWeight: "800", color: INK, fontVariant: ["tabular-nums"] },
  bars: { marginTop: 18, gap: 13 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  barLabel: { width: 86, fontSize: 12.5, color: MUTED },
  barTrack: { flex: 1, height: 5, borderRadius: 999, backgroundColor: colors.border, overflow: "hidden" },
  barFill: { height: 5, borderRadius: 999 },
  barValue: { width: 58, textAlign: "right", fontSize: 12.5, fontWeight: "650", color: INK, fontVariant: ["tabular-nums"] } as never,
  sideFoot: {
    marginTop: "auto",
    paddingTop: 16,
    fontSize: 12.5,
    color: MUTED,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  quickCard: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 18 },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 14, marginTop: 14 },
  quickItem: {
    position: "relative",
    flex: 1,
    minWidth: 168,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    minHeight: 138,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.32,
    shadowRadius: 34,
  },
  quickTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  quickIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.88)",
    alignItems: "center",
    justifyContent: "center",
  },
  quickTag: {
    fontSize: 11,
    fontWeight: "700",
    color: "rgba(255,255,255,0.92)",
    backgroundColor: "rgba(0,0,0,0.28)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
  },
  quickLabel: { fontSize: 16.5, fontWeight: "730", color: "#FFFFFF", marginTop: 14 } as never,
  quickMore: { marginLeft: "auto", width: 26, height: 26, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.22)", alignItems: "center", justifyContent: "center" },
  quickMoreText: { color: "#FFFFFF", fontSize: 13 },
  quickSub: { fontSize: 12, color: "rgba(255,255,255,0.78)", marginTop: 2 },
  quickFoot: { marginTop: "auto", paddingTop: 14, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 8 },
  quickValue: { fontSize: 17, fontWeight: "780", color: "#FFFFFF", fontVariant: ["tabular-nums"] } as never,
  quickValueSub: { fontSize: 11, color: "rgba(255,255,255,0.8)", marginTop: 2 },
});
}
