import { useFocusEffect, useRouter } from "expo-router";
import { GlassPressable as Pressable, StaggerRise as Rise } from "@/components/liquid-glass";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Platform,
  Easing,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
import { PeriodBar, ToastBanner } from "@/components/period-bar";
import { GlassSegmented } from "@/components/liquid-glass";
import { useStore } from "@/lib/store-provider";
import { collectedProgress, last7ChartBuckets } from "@/lib/dashboard-liquid-glass";
import { contentBottomPadding } from "@/lib/floating-nav";
import { useBottomInset } from "@/components/screen-container";
import { AndroidNavIcon, type AndroidNavIconName } from "@/components/android-nav-icon";
import { useShowCost } from "@/lib/counter-mode";
import { useThemeContextOptional } from "@/lib/theme-context";
import type {
  CashbookSummary,
  DashboardSummary,
  OperatingFlowSummary,
} from "@/shared/money-engine";
import { buildDebtTaskRows, formatVnd, todayYmd, weeksOfMonth } from "@/shared/money-engine";

// Tổng quan Android 5.0 (anh chốt demo 15/12, frame f002 video demo):
// N2 gon demo: Xin chào + Tổng quan hôm nay + seg kỳ, hero Đã thu giữ ròng,
// Đã thu/còn + progress vàng→xanh; KPI 2x2 icon màu số đếm; chart đường
// SVG gradient vẽ animate từ dash.chart thật; actions 4+4 thẻ màu;
// Hoạt động gần đây thẻ item avatar. Áo cũ đã xóa khỏi Tổng quan: panel
// tài chính dài, cảnh báo vòng, doanh thu theo mảng, tình trạng hàng,
// badge khớp sổ — số vẫn ở Sổ quỹ / Kho / Giao dịch. Chỉ đổi áo + nối số
// thật sẵn có; không đổi công thức
// tiền, quyền (showCost gate lãi), route. Seg Tháng/Tuần lens nằm ở khung
// Android (period-bar), không dựng trùng trong màn này.
// Demo trang cao cap 16/12: kinh trang trong, muc slate, accent indigo,
// hero navy->indigo->teal, chart indigo/lavender, badge pastel giam bao hoa.
const C = {
  bg: "#f7f9fc",
  // Fix khoi trang 16/12 (anh may that 1812): Android elevation 10
  // bong lo qua nen kinh mo .62 thanh khoi trang chu nhat trong the
  // KPI/chart. Native nen dac composite dung mau demo tren scene su
  // #f7f9fc (.62 trang = #fcfdfe), giu elevation bong ngoai the;
  // web giu kinh mo + shadow CSS nhu demo.
  panel: Platform.OS === "android" ? "#fcfdfe" : "rgba(255,255,255,0.62)",
  panel2: Platform.OS === "android" ? "#2447a8" : "rgba(255,255,255,0.46)",
  line: "rgba(100,116,139,0.18)",
  text: "#172033",
  muted: "rgba(55,65,85,0.64)",
  accent: "#3157d5",
  gold2: "#3157d5",
  good: "#059669",
  goodText: "#047857",
  danger: "#f43f5e",
  dangerText: "#be123c",
  blue: "#5b7fe8",
  blueText: "#3157d5",
  violet: "#a5b4fc",
  violetText: "#6d28d9",
};

const glassShadow = {
  shadowColor: "#334155",
  shadowOffset: { width: 0, height: 12 },
  shadowOpacity: 0.10,
  shadowRadius: 32,
  elevation: 10,
} as const;

/** Số đếm lên (demo data-count); reducedMotion thì hiện số thật ngay. */
export function CountUp({
  value,
  format,
  reducedMotion,
  style,
  testID,
}: {
  value: number;
  format: (n: number) => string;
  reducedMotion?: boolean;
  style?: React.ComponentProps<typeof Text>["style"];
  testID?: string;
}) {
  const themeReduced = useThemeContextOptional()?.reducedMotion ?? false;
  const reduced = reducedMotion ?? themeReduced;
  const [shown, setShown] = useState(reduced ? value : 0);
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) {
      setShown(value);
      return;
    }
    anim.setValue(0);
    const id = anim.addListener(({ value: t }) => setShown(Math.round(value * t)));
    const timing = Animated.timing(anim, {
      toValue: 1,
      duration: 900,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    timing.start(({ finished }) => {
      if (finished) setShown(value);
    });
    return () => {
      timing.stop();
      anim.removeListener(id);
    };
  }, [anim, reduced, value]);
  return (
    <Text testID={testID} style={style} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.68}>
      {format(shown)}
    </Text>
  );
}

/** Chart cột 7 ngày demo trắng: cột xếp chồng indigo/lavender từ dash.chart thật. */
function RevenueChart({
  cols,
}: {
  cols: DashboardSummary["chart"];
}) {
  const max = cols.reduce((m, b) => Math.max(m, b.revenue), 0);
  return (
    <View testID="liquid-chart" style={styles.barChart}>
      {cols.map((b, i) => {
        const h = max > 0 && b.revenue > 0 ? Math.max(10, Math.round((b.revenue / max) * 96)) : 4;
        // Ti le xep chong theo segment that (counter duoi indigo,
        // repair+accessory tren lavender); server cu thieu segment
        // thi giu 62/38 demo. Cot 0d mo, khong tick xanh nhu co tien.
        const segTotal = (b.counter ?? 0) + (b.repair ?? 0) + (b.accessory ?? 0);
        const bottomPct = segTotal > 0 ? Math.min(92, Math.max(8, Math.round(((b.counter ?? 0) / segTotal) * 100))) : 62;
        return (
          <View key={`${b.label}-${i}`} style={styles.barCol}>
            <View style={[styles.barStack, { height: h, opacity: b.revenue > 0 ? 1 : 0.28 }]}>
              <View style={[styles.barTop, { height: `${100 - bottomPct}%` }]} />
              <View style={[styles.barBottom, { height: `${bottomPct}%` }]} />
            </View>
            <Text style={styles.dayLabel} numberOfLines={1}>{b.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

export interface DashboardAndroidProps {
  dash: DashboardSummary | null;
  cashbook: CashbookSummary | null;
  totals: OperatingFlowSummary["totals"] | null;
  /** Phiếu đã sửa xong chờ trả máy (status sua_xong) — badge nút Sửa chữa. */
  waitingTicketCount: number;
  totalTicketCount: number;
  storeName: string;
  loading: boolean;
  syncing: boolean;
  hasData: boolean;
  error: string | null;
  refreshState: () => Promise<void>;
}

export function DashboardAndroid({
  dash,
  cashbook,
  waitingTicketCount,
  totalTicketCount,
  loading,
  refreshState,
}: DashboardAndroidProps) {
  // Stagger demo chạy khi màn active (tab mount ẩn từ đầu).
  const [staggerActive, setStaggerActive] = useState(false);
  useFocusEffect(useCallback(() => {
    setStaggerActive(true);
    return () => setStaggerActive(false);
  }, []));
  const router = useRouter();
  // Chế độ quầy: ô Lãi ròng gate bằng showCost, tắt thì Thu tiền mặt.
  const showCost = useShowCost();
  const reducedMotion = useThemeContextOptional()?.reducedMotion ?? false;
  const ready = !loading && dash && cashbook;
  // Specular highlight chạy theo chạm trên hero (Liquid Glass), JS/RN sẵn có.
  const [specular, setSpecular] = useState({ x: 60, y: 0 });
  const bottomInset = useBottomInset();
  const { dataset, period, setPeriod } = useStore();
  const [periodOpen, setPeriodOpen] = useState(false);
  // Fix refresh 16/12: spinner native chi khi anh KEO tay. Truoc day
  // refreshing theo syncing nen moi refresh/mutation nen deu hien vong
  // refresh khong lo giua seg ky (anh 1812), Render ngu 30-60s cang lau.
  const [pulling, setPulling] = useState(false);
  const today = todayYmd();
  const ordersToday = (dataset?.orders ?? []).filter((o) => o.status !== "cancelled" && o.date === today);
  const debtRows = dataset ? buildDebtTaskRows(dataset.orders, dataset.tickets, dataset.cash) : [];
  const waitingTickets = (dataset?.tickets ?? []).filter((t) => t.status === "sua_xong");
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
  // Fix 15/12: Đã thu = tiền giữ RÒNG (cashCollectedNet, đã trừ hoàn),
  // không phải thu gộp chưa trừ hoàn — khớp Windows + Sổ quỹ.
  const progress = dash ? collectedProgress(dash.cashCollectedNet, dash.realizedRevenue) : null;
  const progressPct = progress
    ? `${progress.percent % 1 === 0 ? progress.percent.toFixed(0) : progress.percent.toFixed(1).replace(".", ",")}%`
    : "0%";

  // Progress hero: width animate 0 → tỉ lệ đã thu thật (demo .progress i).
  const progressAnim = useRef(new Animated.Value(0)).current;
  const fillRatio = progress?.fillRatio ?? 0;
  useEffect(() => {
    if (reducedMotion) {
      progressAnim.setValue(fillRatio);
      return;
    }
    const timing = Animated.timing(progressAnim, {
      toValue: fillRatio,
      duration: 1000,
      delay: 250,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: false,
    });
    timing.start();
    return () => timing.stop();
  }, [fillRatio, progressAnim, reducedMotion]);

  // Actions 4+4 thẻ màu như demo; nhãn/route thật của app (Việc cần làm +
  // Tìm toàn cục đã có ở header khung Android nên không dựng trùng).
  const actions: Array<{
    label: string;
    icon: AndroidNavIconName;
    iconColor: string;
    iconBg: string;
    cardBg: string;
    route: string;
    badge?: number;
  }> = [
    { label: "Bán nhanh", icon: "bolt", iconColor: C.gold2, iconBg: "rgba(49,87,213,0.18)", cardBg: C.panel, route: "/(tabs)/sales" },
    { label: "Tạo phiếu", icon: "doc", iconColor: C.blueText, iconBg: "rgba(91,127,232,0.17)", cardBg: C.panel, route: "/(tabs)/repairs?tao=1" },
    { label: "Khách nợ", icon: "user", iconColor: C.dangerText, iconBg: "rgba(244,63,94,0.16)", cardBg: C.panel, route: "/(tabs)/customers", badge: debtRows.length },
    { label: "Đối soát kỳ", icon: "cash", iconColor: C.goodText, iconBg: "rgba(5,150,105,0.16)", cardBg: C.panel, route: "/(tabs)/cashbook?doisoat=1" },
  ];

  const kpis = dash
    ? [
        { label: "DOANH THU THỰC HIỆN", value: dash.realizedRevenue, format: formatVnd, sub: `${dash.orderCount} đơn · ${dash.repairCount} phiếu trong kỳ` },
        { label: "CÒN NỢ · TOÀN THỜI GIAN", value: dash.debtTotal, format: formatVnd, sub: debtRows.length ? `${debtRows.length} khoản đang nợ` : "Không ai đang nợ" },
        { label: "PHIẾU ĐANG SỬA", value: (dataset?.tickets ?? []).filter((t) => !["da_tra", "cancelled", "sua_xong"].includes(t.status)).length, format: (n: number) => `${n} phiếu`, sub: waitingTicketCount ? `${waitingTicketCount} máy xong chờ lấy` : "Chưa máy nào chờ lấy" },
        { label: "ĐƠN HÔM NAY", value: ordersToday.length, format: (n: number) => `${n} đơn`, sub: `Tổng ${formatVnd(ordersToday.reduce((sum, o) => sum + (o.total ?? 0), 0))}` },
      ]
    : [];

  const chartCols = dash ? last7ChartBuckets(dash.chart, period, today) : [];
  const chartTotal = chartCols.reduce((s, b) => s + b.revenue, 0);
  const chartIsYear = period.month === "all";

  return (
    <View style={styles.root}>
      {/* Checker 15/12: không orb/vòng ellipse nền trên Tổng quan. */}
      <ToastBanner />
      <ScrollView
        style={[styles.scroll, { marginBottom: contentBottomPadding(bottomInset) - 12 }]}
        contentContainerStyle={[styles.container, { paddingBottom: 16 }]}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={() => {
              setPulling(true);
              void refreshState().finally(() => setPulling(false));
            }}
            colors={[C.accent]}
            progressBackgroundColor="#ffffff"
            tintColor={C.accent}
          />
        }
      >
        {/* Thẻ Kỳ dữ liệu chung ở khung Android (seg Tháng/Tuần lens). */}
        <Rise active={staggerActive} index={0} reducedMotion={reducedMotion}>
          <Text style={styles.eyebrow}>Xin chào anh</Text>
          <Text style={styles.h1}>Tổng quan hôm nay</Text>
          <View style={{ marginTop: 12 }}>
            <GlassSegmented
              testID="dashboard-period-segmented"
              value={period.month === "all" ? "year" : period.mode === "week" ? "week" : "month"}
              onChange={(key) => {
                if (key === "year") setPeriod({ year: period.year, month: "all" });
                else if (key === "week") {
                  const m = period.month === "all" ? new Date().getMonth() + 1 : period.month;
                  const w = weeksOfMonth(period.year, m)[0];
                  if (w) setPeriod({ year: period.year, month: m, mode: "week", weekStart: w.start, weekEnd: w.end });
                } else setPeriod({ year: period.year, month: period.month === "all" ? new Date().getMonth() + 1 : period.month });
              }}
              options={[
                { key: "month", label: "Tháng", testID: "dashboard-period-month" },
                { key: "week", label: "Tuần", testID: "dashboard-period-week" },
                { key: "year", label: "Cả năm", testID: "dashboard-period-year" },
              ]}
            />
            <Pressable testID="dashboard-period-open" accessibilityRole="button" accessibilityLabel="Đổi kỳ dữ liệu" onPress={() => setPeriodOpen((v) => !v)} style={{ alignSelf: "flex-end", paddingVertical: 6 }}>
              <Text style={{ color: C.muted, fontSize: 12, fontWeight: "700" }}>{period.month === "all" ? `Cả năm ${period.year}` : `Tháng ${period.month}/${period.year}`} ›</Text>
            </Pressable>
            {periodOpen ? <PeriodBar variant="liquid" /> : null}
          </View>
        </Rise>

        {!ready ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={C.blueText} />
            <Text style={styles.loadingText}>Đang tính toán sổ cái...</Text>
          </View>
        ) : (
          <>
            {/* Hero kính vàng gradient bo24 padding16: doanh thu thực hiện
                đếm lên + Đã thu/còn + progress vàng→xanh animate. */}
            <Rise active={staggerActive} index={2} reducedMotion={reducedMotion}>
              <View
                testID="liquid-hero"
                style={styles.heroCard}
                onTouchMove={(e) =>
                  setSpecular({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY })
                }
              >
                <Svg style={styles.heroGradient} viewBox="0 0 100 100" preserveAspectRatio="none" pointerEvents="none">
                  <Defs>
                    <LinearGradient id="dash50-hero" x1="0" y1="0" x2="1" y2="1">
                      <Stop offset="0" stopColor="#16264f" stopOpacity={0.94} />
                      <Stop offset="0.58" stopColor="#3157d5" stopOpacity={0.86} />
                      <Stop offset="1" stopColor="#2f9e8f" stopOpacity={0.78} />
                    </LinearGradient>
                  </Defs>
                  <Rect x={0} y={0} width={100} height={100} fill="url(#dash50-hero)" />
                </Svg>
                <View
                  pointerEvents="none"
                  style={[styles.specular, { left: specular.x - 80, top: specular.y - 80 }]}
                />
                <View style={styles.heroHeadRow}>
                  <Text style={styles.heroLabel} numberOfLines={1}>
                    ĐÃ THU · GIỮ RÒNG
                  </Text>
                  <Text style={styles.heroBadge} numberOfLines={1}>{progressPct} doanh thu</Text>
                </View>
                <CountUp
                  value={dash.cashCollectedNet}
                  format={formatVnd}
                  reducedMotion={reducedMotion}
                  style={styles.heroValue}
                />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
                  {showCost ? <Text style={styles.heroBadge}>Lời ròng {formatVnd(dash.netProfit)}</Text> : null}
                  <Text style={styles.heroBadge}>Số dư quỹ {formatVnd(cashbook.allTimeBalance)}</Text>
                </View>
                <View testID="liquid-progress" style={styles.progressTrack}>
                  <Animated.View
                    style={[
                      styles.progressFill,
                      {
                        width: progressAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: ["0%", "100%"],
                        }),
                      },
                    ]}
                  >
                    <Svg width="100%" height="100%" viewBox="0 0 100 8" preserveAspectRatio="none">
                      <Defs>
                        <LinearGradient id="dash50-progress" x1="0" y1="0" x2="1" y2="0">
                          <Stop offset="0" stopColor="#ddd6fe" />
                          <Stop offset="1" stopColor="#7dd3fc" />
                        </LinearGradient>
                      </Defs>
                      <Rect x={0} y={0} width={100} height={8} fill="url(#dash50-progress)" />
                    </Svg>
                  </Animated.View>
                </View>
              </View>
            </Rise>

            {/* KPI 2x2 thẻ bo21 icon màu, số 19 đếm lên. */}
            <View style={styles.grid2}>
              {kpis.map((k, i) => (
                <Rise active={staggerActive} key={k.label} index={3 + i} reducedMotion={reducedMotion} style={styles.kpiWrap}>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel} numberOfLines={1}>
                      {k.label}
                    </Text>
                    <CountUp
                      value={k.value}
                      format={k.format}
                      reducedMotion={reducedMotion}
                      style={styles.kpiValue}
                    />
                    <Text style={styles.kpiSub} numberOfLines={1}>
                      {k.sub}
                    </Text>
                  </View>
                </Rise>
              ))}
            </View>

            {/* Chart Doanh thu 7 ngày (kỳ tuần) / theo mốc kỳ, đường
                gradient vẽ animate từ dash.chart thật + nhãn ngày. */}
            <Rise active={staggerActive} index={7} reducedMotion={reducedMotion}>
              <View style={styles.card}>
                <View style={styles.cardHeadRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {chartIsYear ? "Thu 7 tháng gần nhất" : "Thu 7 ngày gần nhất"}
                    </Text>
                    <Text style={styles.cardSub}>{chartIsYear ? "Thu gộp theo tháng gốc · chưa trừ hoàn" : "Thu gộp theo ngày gốc · chưa trừ hoàn"}</Text>
                  </View>
                  <Text style={styles.chartBadge} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                    {formatVnd(chartTotal)}
                  </Text>
                </View>
                <RevenueChart cols={chartCols} />
              </View>
            </Rise>

            {/* Actions 4+4 thẻ màu. */}
            {[actions].map((row, r) => (
              <View key={r} style={styles.actionsRow}>
                {row.map((a, i) => (
                  <Rise active={staggerActive}
                    key={a.label}
                    index={8 + r * 4 + i}
                    reducedMotion={reducedMotion}
                    style={styles.actionWrap}
                  >
                    <Pressable
                      testID={`dashboard-shortcut-${a.label}`}
                      accessibilityRole="button"
                      accessibilityLabel={a.label}
                      onPress={() => router.navigate(a.route as never)}
                      style={({ pressed }) => [
                        styles.actionCard,
                        { backgroundColor: a.cardBg, opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] },
                      ]}
                    >
                      <View style={[styles.actionIcon, { backgroundColor: a.iconBg }]}>
                        <AndroidNavIcon name={a.icon} size={19} color={a.iconColor} />
                        {a.badge && a.badge > 0 ? (
                          <View style={styles.actionBadge}>
                            <Text style={styles.actionBadgeText}>{a.badge}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.actionLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                        {a.label}
                      </Text>
                    </Pressable>
                  </Rise>
                ))}
              </View>
            ))}

            <Rise active={staggerActive} index={16} reducedMotion={reducedMotion}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Việc cần làm</Text>
                {waitingTickets.length === 0 && debtRows.length === 0 ? (
                  <Text style={[styles.emptyText, { marginTop: 8 }]}>Không có việc nào đang chờ.</Text>
                ) : (
                  <>
                    {waitingTickets.slice(0, 3).map((t) => (
                      <Pressable key={t.id} accessibilityRole="button" onPress={() => router.navigate("/(tabs)/repairs")} style={styles.taskRow}>
                        <Text style={styles.taskText} numberOfLines={1}>{t.customerName} · {t.model} xong chờ lấy</Text>
                        <Text style={styles.taskAmt}>{formatVnd(t.price)}</Text>
                      </Pressable>
                    ))}
                    {debtRows.slice(0, 3).map((r) => (
                      <Pressable key={r.id} accessibilityRole="button" onPress={() => router.navigate("/(tabs)/customers")} style={styles.taskRow}>
                        <Text style={styles.taskText} numberOfLines={1}>Thu nợ {r.customerName}</Text>
                        <Text style={[styles.taskAmt, { color: C.dangerText }]}>{formatVnd(r.amount)}</Text>
                      </Pressable>
                    ))}
                  </>
                )}
              </View>
            </Rise>
            <Rise active={staggerActive} index={17} reducedMotion={reducedMotion}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Bán chạy nhất</Text>
                {bestSellers.length === 0 ? (
                  <Text style={[styles.emptyText, { marginTop: 8 }]}>Chưa có món nào bán ra.</Text>
                ) : bestSellers.map((b) => (
                  <View key={b.name} style={styles.taskRow}>
                    <Text style={styles.taskText} numberOfLines={1}>{b.name} · {b.qty} món</Text>
                    <Text style={styles.taskAmt}>{formatVnd(b.amount)}</Text>
                  </View>
                ))}
              </View>
            </Rise>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "transparent" },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  scroll: { flex: 1, backgroundColor: "transparent" },
  container: { paddingHorizontal: 16, paddingTop: 4, gap: 11, maxWidth: 520, width: "100%", alignSelf: "center" },
  centerBox: { paddingVertical: 60, alignItems: "center", gap: 10 },
  loadingText: { color: C.muted, fontSize: 14 },
  headRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  eyebrow: { color: C.gold2, fontSize: 11, fontWeight: "800", letterSpacing: 1.8 },
  h1: { color: C.text, fontSize: 27, lineHeight: 30, fontWeight: "800", letterSpacing: -0.8, marginTop: 5 },
  openPill: {
    flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4,
    backgroundColor: "rgba(5,150,105,0.16)", borderWidth: 1, borderColor: "rgba(5,150,105,0.25)",
    borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5,
  },
  openDot: { width: 7, height: 7, borderRadius: 999, backgroundColor: C.good },
  openPillText: { color: C.goodText, fontSize: 11, fontWeight: "800" },
  heroCard: {
    backgroundColor: C.panel2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 28,
    padding: 19,
    overflow: "hidden",
    ...glassShadow,
  },
  heroGradient: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  specular: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  heroHeadRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  heroLabel: { color: "rgba(255,255,255,0.82)", fontSize: 12, fontWeight: "800", letterSpacing: 1.4, flexShrink: 1 },
  heroBadge: {
    color: "#FFFFFF",
    backgroundColor: "rgba(255,255,255,0.20)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
    fontSize: 11,
    fontWeight: "800",
    overflow: "hidden",
    flexShrink: 1,
  },
  heroValue: {
    color: "#FFFFFF", fontSize: 34, fontWeight: "800", letterSpacing: -1.4,
    fontVariant: ["tabular-nums"], marginTop: 7, marginBottom: 3,
  },
  heroSub: { color: "rgba(255,255,255,0.82)", fontSize: 13 },
  heroSubStrong: { color: "#FFFFFF", fontWeight: "800" },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.25)",
    marginTop: 15,
  },
  progressFill: { height: "100%", borderRadius: 999, overflow: "hidden" },
  grid2: { flexDirection: "row", flexWrap: "wrap", gap: 11 },
  kpiWrap: { flexGrow: 1, flexBasis: "45%", minWidth: 0 },
  kpiCard: {
    backgroundColor: C.panel, borderWidth: 1, borderColor: C.line,
    borderRadius: 21, padding: 13, ...glassShadow,
  },
  kpiIcon: {
    width: 31, height: 31, borderRadius: 12, alignItems: "center", justifyContent: "center",
    marginBottom: 7,
  },
  kpiLabel: { color: C.muted, fontSize: 11, fontWeight: "700", letterSpacing: 0.7 },
  kpiValue: {
    color: C.text, fontSize: 19, fontWeight: "900", letterSpacing: -0.5,
    fontVariant: ["tabular-nums"], marginTop: 3,
  },
  kpiSub: { color: C.muted, fontSize: 11, marginTop: 1 },
  card: {
    backgroundColor: C.panel, borderWidth: 1, borderColor: C.line,
    borderRadius: 24, padding: 16, ...glassShadow,
  },
  cardHeadRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  cardTitle: { color: C.text, fontSize: 17, fontWeight: "800", letterSpacing: -0.2 },
  cardSub: { color: C.muted, fontSize: 13, marginTop: 2, marginBottom: 4 },
  chartBadge: {
    color: C.blueText, backgroundColor: "rgba(49,87,213,0.10)",
    borderWidth: 1, borderColor: "rgba(49,87,213,0.22)", borderRadius: 999,
    paddingHorizontal: 9, paddingVertical: 4, fontSize: 11, fontWeight: "800",
    overflow: "hidden", flexShrink: 1,
  },
  barChart: { flexDirection: "row", alignItems: "flex-end", gap: 8, height: 124, paddingTop: 8 },
  barCol: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 6, minWidth: 0 },
  barStack: { width: "72%", borderRadius: 8, overflow: "hidden", justifyContent: "flex-start" },
  barTop: { backgroundColor: "#a5b4fc", width: "100%" },
  barBottom: { backgroundColor: "#3157d5", width: "100%" },
  taskRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  taskText: { flex: 1, minWidth: 0, color: C.text, fontSize: 13, fontWeight: "600" },
  taskAmt: { color: C.text, fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] },
  daysRow: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 2, marginTop: 2 },
  dayLabel: { color: C.muted, fontSize: 10 },
  actionsRow: { flexDirection: "row", gap: 10 },
  actionWrap: { flex: 1, minWidth: 0 },
  actionCard: {
    borderWidth: 1, borderColor: C.line, borderRadius: 20,
    paddingVertical: 13, paddingHorizontal: 4, alignItems: "center", gap: 7,
    ...glassShadow,
  },
  actionIcon: {
    width: 38, height: 38, borderRadius: 14, alignItems: "center", justifyContent: "center",
  },
  actionBadge: {
    position: "absolute", top: -5, right: -5, minWidth: 17, height: 17, borderRadius: 999,
    backgroundColor: C.danger, alignItems: "center", justifyContent: "center", paddingHorizontal: 4,
  },
  actionBadgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900" },
  actionLabel: { color: C.text, fontSize: 11, fontWeight: "700", textAlign: "center" },
  groupTitle: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    marginTop: 6, marginHorizontal: 2,
  },
  groupLink: { color: C.muted, fontSize: 12, fontWeight: "700" },
  list: { gap: 10 },
  itemCard: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: C.panel, borderWidth: 1, borderColor: C.line,
    borderRadius: 21, padding: 14, ...glassShadow,
  },
  avatar: {
    width: 44, height: 44, borderRadius: 15, alignItems: "center", justifyContent: "center",
    flexShrink: 0,
  },
  emptyText: { color: C.muted, fontSize: 13 },
  txTitle: { color: C.text, fontSize: 14, fontWeight: "800" },
  txSub: { color: C.muted, fontSize: 12, marginTop: 2 },
  txAmt: { fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"], flexShrink: 1, textAlign: "right" },
});
