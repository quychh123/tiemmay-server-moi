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
  bg: "#070b12",
  // Kinh trong suot 18/12: the trang-alpha .10 vien .17 bo20,
  // elevation 0 o glassShadow (nen mo Android khong bong khoi).
  panel: "rgba(255,255,255,0.045)",
  panel2: "rgba(255,255,255,0.03)",
  line: "rgba(255,255,255,0.32)",
  text: "#f4f7fb",
  muted: "#c3d0e2",
  accent: "#38bdf8",
  gold2: "#38bdf8",
  good: "#34d399",
  goodText: "#34d399",
  danger: "#fb7185",
  dangerText: "#fb7185",
  blue: "#38bdf8",
  blueText: "#38bdf8",
  violet: "#a78bfa",
  violetText: "#a78bfa",
  warn: "#fbbf24",
};

const glassShadow = {
  shadowColor: "#000000",
  shadowOffset: { width: 0, height: 12 },
  shadowOpacity: 0.35,
  shadowRadius: 32,
  // Nen kinh mo: elevation 0 (Android), bong slate chi con web/iOS.
  elevation: 0,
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
  // Fix lag 18/12: chi dem len LAN DAU. Moi refresh/doi so lieu dem
  // lai 950ms setState tung frame (useNativeDriver:false) x5 KPI chong
  // len chuyen tab = giat. Gia tri sau nhay thang so that.
  const countedRef = useRef(false);
  useEffect(() => {
    if (reduced || countedRef.current) {
      setShown(value);
      return;
    }
    countedRef.current = true;
    anim.setValue(0);
    const id = anim.addListener(({ value: t }) => setShown(Math.round(value * t)));
    const timing = Animated.timing(anim, {
      toValue: 1,
      duration: 950,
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

/** Chart cot pill 7 ngay demo toi: max24 cao140, active sky phat sang. */
function RevenueChart({
  cols,
}: {
  cols: DashboardSummary["chart"];
}) {
  const max = cols.reduce((m, b) => Math.max(m, b.revenue), 0);
  const activeIdx = cols.findIndex((b) => b.revenue === max && max > 0);
  return (
    <View testID="liquid-chart" style={styles.barChart}>
      {cols.map((b, i) => {
        const h = max > 0 && b.revenue > 0 ? Math.max(10, Math.round((b.revenue / max) * 108)) : 6;
        const active = i === activeIdx;
        return (
          <View key={`${b.label}-${i}`} style={styles.barCol}>
            <View
              style={[
                styles.barPill,
                { height: h },
                active
                  ? { backgroundColor: "#38bdf8", borderColor: "#38bdf8", shadowColor: "#38bdf8", shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 0 }, elevation: 0 }
                  : null,
              ]}
            />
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
    // Fix lag 18/12: khong tat khi blur — tat = rerender man an +
    // stagger replay moi lan quay lai tab. Chi bat 1 lan dau.
  }, []));
  const router = useRouter();
  // Chế độ quầy: ô Lãi ròng gate bằng showCost, tắt thì Thu tiền mặt.
  const showCost = useShowCost();
  const reducedMotion = useThemeContextOptional()?.reducedMotion ?? false;
  const ready = !loading && dash && cashbook;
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
    { label: "Bán nhanh", icon: "bolt", iconColor: C.gold2, iconBg: "rgba(56,189,248,0.12)", cardBg: C.panel, route: "/(tabs)/sales" },
    { label: "Tạo phiếu", icon: "doc", iconColor: C.blueText, iconBg: "rgba(56,189,248,0.12)", cardBg: C.panel, route: "/(tabs)/repairs?tao=1" },
    { label: "Khách nợ", icon: "user", iconColor: C.dangerText, iconBg: "rgba(248,113,113,0.14)", cardBg: C.panel, route: "/(tabs)/customers", badge: debtRows.length },
    { label: "Đối soát kỳ", icon: "cash", iconColor: C.goodText, iconBg: "rgba(52,211,153,0.14)", cardBg: C.panel, route: "/(tabs)/cashbook?doisoat=1" },
  ];

  const kpis = dash
    ? [
        { label: "DOANH THU THỰC HIỆN", value: dash.realizedRevenue, format: formatVnd, sub: `${dash.orderCount} đơn · ${dash.repairCount} phiếu trong kỳ`, subColor: C.accent, ratio: fillRatio },
        { label: "CÒN NỢ · TOÀN THỜI GIAN", value: dash.debtTotal, format: formatVnd, sub: debtRows.length ? `${debtRows.length} khoản đang nợ` : "Không ai đang nợ", subColor: dash.debtTotal > 0 ? C.warn : C.good, ratio: dash.debtTotal + dash.realizedRevenue > 0 ? dash.debtTotal / (dash.debtTotal + dash.realizedRevenue) : 0 },
        { label: "PHIẾU ĐANG SỬA", value: (dataset?.tickets ?? []).filter((t) => !["da_tra", "cancelled", "sua_xong"].includes(t.status)).length, format: (n: number) => `${n} phiếu`, sub: waitingTicketCount ? `${waitingTicketCount} máy xong chờ lấy` : "Chưa máy nào chờ lấy", subColor: C.accent, ratio: totalTicketCount > 0 ? waitingTicketCount / totalTicketCount : 0 },
        { label: "ĐƠN HÔM NAY", value: ordersToday.length, format: (n: number) => `${n} đơn`, sub: `Tổng ${formatVnd(ordersToday.reduce((sum, o) => sum + (o.total ?? 0), 0))}`, subColor: C.good, ratio: dash.orderCount > 0 ? Math.min(1, ordersToday.length / dash.orderCount) : 0 },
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
            progressBackgroundColor="#101726"
            tintColor={C.accent}
          />
        }
      >
        {/* Thẻ Kỳ dữ liệu chung ở khung Android (seg Tháng/Tuần lens). */}
        <Rise active={staggerActive} index={0} reducedMotion={reducedMotion}>
          <Text style={styles.h1}>Tổng quan</Text>
          <Text style={styles.headerSub}>Xin chào anh · {period.month === "all" ? `Cả năm ${period.year}` : period.mode === "week" ? "Tuần đang chọn" : `Tháng ${period.month}/${period.year}`}</Text>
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
            {/* Hero demo toi: the .72 bo18 padding16, nhan + pill %,
                so 30/700 dem 950ms, ring % da thu + con no that,
                3 nut mini (primary trang), progress sky->ok. */}
            <Rise active={staggerActive} index={2} reducedMotion={reducedMotion}>
              <View testID="liquid-hero" style={styles.heroCard}>
                <View style={styles.heroHeadRow}>
                  <Text style={styles.heroLabel} numberOfLines={1}>
                    ĐÃ THU · GIỮ RÒNG
                  </Text>
                  <Text style={styles.heroPill} numberOfLines={1}>{progressPct} doanh thu</Text>
                </View>
                <CountUp
                  value={dash.cashCollectedNet}
                  format={formatVnd}
                  reducedMotion={reducedMotion}
                  style={styles.heroValue}
                />
                <View style={styles.ringWrap}>
                  <View testID="liquid-hero-ring" style={styles.ringBox}>
                    <Svg width={84} height={84} viewBox="0 0 84 84">
                      <Circle cx={42} cy={42} r={36} fill="none" stroke="rgba(255,255,255,0.13)" strokeWidth={9} />
                      <Circle
                        cx={42} cy={42} r={36} fill="none"
                        stroke="#d9e64a" strokeWidth={9} strokeLinecap="round"
                        strokeDasharray={226}
                        strokeDashoffset={226 * (1 - Math.min(1, Math.max(0, fillRatio)))}
                        transform="rotate(-90 42 42)"
                      />
                    </Svg>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.ringNum}>{progressPct}</Text>
                    <Text style={styles.ringSub}>
                      doanh thu đã thu · còn nợ {formatVnd(dash.debtTotal)}
                    </Text>
                    {showCost ? <Text style={styles.ringSub}>Lời ròng {formatVnd(dash.netProfit)}</Text> : null}
                    <Text style={styles.ringSub}>Số dư quỹ {formatVnd(cashbook.allTimeBalance)}</Text>
                  </View>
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
                        <LinearGradient id="dash-toi-progress" x1="0" y1="0" x2="1" y2="0">
                          <Stop offset="0" stopColor="#38bdf8" />
                          <Stop offset="1" stopColor="#d9e64a" />
                        </LinearGradient>
                      </Defs>
                      <Rect x={0} y={0} width={100} height={8} fill="url(#dash-toi-progress)" />
                    </Svg>
                  </Animated.View>
                </View>
                <View style={styles.heroActions}>
                  <Pressable testID="dashboard-hero-create" accessibilityRole="button" accessibilityLabel="Tạo đơn" onPress={() => router.navigate("/(tabs)/sales" as never)} style={[styles.heroBtn, styles.heroBtnPrimary]}>
                    <Text style={styles.heroBtnPrimaryText}>+ Tạo đơn</Text>
                  </Pressable>
                  <Pressable testID="dashboard-hero-repairs" accessibilityRole="button" accessibilityLabel="Sửa chữa" onPress={() => router.navigate("/(tabs)/repairs" as never)} style={styles.heroBtn}>
                    <Text style={styles.heroBtnText}>Sửa chữa</Text>
                  </Pressable>
                  <Pressable testID="dashboard-hero-stock" accessibilityRole="button" accessibilityLabel="Tồn kho" onPress={() => router.navigate("/(tabs)/inventory" as never)} style={styles.heroBtn}>
                    <Text style={styles.heroBtnText}>Tồn kho</Text>
                  </Pressable>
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
                    <Text style={[styles.kpiSub, { color: k.subColor }]} numberOfLines={1}>
                      {k.sub}
                    </Text>
                    <View style={styles.kpiProgressTrack}>
                      <View style={[styles.kpiProgressFill, { width: `${Math.round(Math.min(1, Math.max(0, k.ratio)) * 100)}%` }]}>
                        <Svg width="100%" height="100%" viewBox="0 0 100 6" preserveAspectRatio="none">
                          <Defs>
                            <LinearGradient id={`dash-toi-kpi-${i}`} x1="0" y1="0" x2="1" y2="0">
                              <Stop offset="0" stopColor="#38bdf8" />
                              <Stop offset="1" stopColor="#d9e64a" />
                            </LinearGradient>
                          </Defs>
                          <Rect x={0} y={0} width={100} height={6} fill={`url(#dash-toi-kpi-${i})`} />
                        </Svg>
                      </View>
                    </View>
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
  container: { paddingHorizontal: 16, paddingTop: 4, gap: 14, maxWidth: 520, width: "100%", alignSelf: "center" },
  centerBox: { paddingVertical: 60, alignItems: "center", gap: 10 },
  loadingText: { color: C.muted, fontSize: 14 },
  headRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  eyebrow: { color: C.gold2, fontSize: 11, fontWeight: "800", letterSpacing: 1.8 },
  h1: { color: C.text, fontSize: 20, lineHeight: 24, fontWeight: "700", letterSpacing: -0.3 },
  headerSub: { color: C.muted, fontSize: 12, marginTop: 2 },
  openPill: {
    flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4,
    backgroundColor: "rgba(52,211,153,0.10)", borderWidth: 1, borderColor: "rgba(5,150,105,0.25)",
    borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5,
  },
  openDot: { width: 7, height: 7, borderRadius: 999, backgroundColor: C.good },
  openPillText: { color: C.goodText, fontSize: 11, fontWeight: "800" },
  heroCard: {
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 20,
    padding: 16,
    overflow: "hidden",
    ...glassShadow,
  },
  heroGradient: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  specular: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: "rgba(255,255,255,0.07)",
  },
  heroHeadRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  heroLabel: { color: C.muted, fontSize: 12, fontWeight: "600", flexShrink: 1 },
  heroPill: {
    color: C.good,
    backgroundColor: "rgba(52,211,153,0.10)",
    borderWidth: 1,
    borderColor: "rgba(52,211,153,0.28)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontSize: 11,
    fontWeight: "600",
    overflow: "hidden",
    flexShrink: 1,
  },
  ringWrap: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 4 },
  ringBox: { width: 84, height: 84, flexShrink: 0 },
  ringNum: { color: C.text, fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"] },
  ringSub: { color: C.muted, fontSize: 11, marginTop: 2 },
  heroActions: { flexDirection: "row", gap: 8, marginTop: 14 },
  heroBtn: {
    flex: 1, minHeight: 40, borderRadius: 12, borderWidth: 1, borderColor: C.line,
    backgroundColor: "rgba(255,255,255,0.03)", alignItems: "center", justifyContent: "center",
  },
  heroBtnPrimary: { backgroundColor: "#ffffff", borderColor: "#f4f7fb" },
  heroBtnText: { color: C.text, fontSize: 12, fontWeight: "600" },
  heroBtnPrimaryText: { color: "#0b1220", fontSize: 12, fontWeight: "700" },
  heroValue: {
    color: C.text, fontSize: 30, fontWeight: "700", letterSpacing: -0.8,
    fontVariant: ["tabular-nums"], marginTop: 8, marginBottom: 12,
  },
  heroSub: { color: "rgba(255,255,255,0.82)", fontSize: 13 },
  heroSubStrong: { color: "#FFFFFF", fontWeight: "800" },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.045)",
    marginTop: 12,
  },
  progressFill: { height: "100%", borderRadius: 999, overflow: "hidden" },
  grid2: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  kpiWrap: { flexGrow: 1, flexBasis: "45%", minWidth: 0 },
  kpiCard: {
    backgroundColor: C.panel, borderWidth: 1, borderColor: C.line,
    borderRadius: 20, padding: 14, ...glassShadow,
  },
  kpiIcon: {
    width: 31, height: 31, borderRadius: 12, alignItems: "center", justifyContent: "center",
    marginBottom: 7,
  },
  kpiLabel: { color: C.muted, fontSize: 11, fontWeight: "600" },
  kpiValue: {
    color: C.text, fontSize: 19, fontWeight: "700", letterSpacing: -0.3,
    fontVariant: ["tabular-nums"], marginTop: 6, marginBottom: 4,
  },
  kpiProgressTrack: { height: 6, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.045)", marginTop: 8, overflow: "hidden" },
  kpiProgressFill: { height: "100%", borderRadius: 999, backgroundColor: C.accent },
  kpiSub: { color: C.muted, fontSize: 11, marginTop: 1 },
  card: {
    backgroundColor: C.panel, borderWidth: 1, borderColor: C.line,
    borderRadius: 20, padding: 16, ...glassShadow,
  },
  cardHeadRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  cardTitle: { color: C.text, fontSize: 14, fontWeight: "600" },
  cardSub: { color: C.muted, fontSize: 13, marginTop: 2, marginBottom: 4 },
  chartBadge: {
    color: C.accent, backgroundColor: "rgba(56,189,248,0.10)",
    borderWidth: 1, borderColor: "rgba(56,189,248,0.30)", borderRadius: 999,
    paddingHorizontal: 9, paddingVertical: 4, fontSize: 11, fontWeight: "800",
    overflow: "hidden", flexShrink: 1,
  },
  barChart: { flexDirection: "row", alignItems: "flex-end", gap: 8, height: 140, paddingTop: 8 },
  barCol: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 6, minWidth: 0 },
  barPill: {
    width: "100%", maxWidth: 24, borderRadius: 999, borderWidth: 1,
    backgroundColor: "rgba(255,255,255,0.07)", borderColor: "rgba(255,255,255,0.30)",
  },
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
    borderRadius: 20, padding: 14, ...glassShadow,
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
