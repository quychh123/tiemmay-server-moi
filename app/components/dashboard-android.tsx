import { useFocusEffect, useRouter } from "expo-router";
import { GlassPressable as Pressable, StaggerRise as Rise } from "@/components/liquid-glass";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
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
import { ToastBanner } from "@/components/period-bar";
import { collectedProgress } from "@/lib/dashboard-liquid-glass";
import { contentBottomPadding } from "@/lib/floating-nav";
import { useBottomInset } from "@/components/screen-container";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { useShowCost } from "@/lib/counter-mode";
import { useThemeContextOptional } from "@/lib/theme-context";
import type {
  CashbookSummary,
  DashboardSummary,
  OperatingFlowSummary,
} from "@/shared/money-engine";
import { formatDisplayDate, formatVnd } from "@/shared/money-engine";

// Tổng quan Android 5.0 (anh chốt demo 15/12, frame f002 video demo):
// eyebrow vàng + h1 + pill Đang mở; hero kính vàng gradient số đếm lên,
// Đã thu/còn + progress vàng→xanh; KPI 2x2 icon màu số đếm; chart đường
// SVG gradient vẽ animate từ dash.chart thật; actions 4+4 thẻ màu;
// Hoạt động gần đây thẻ item avatar. Áo cũ đã xóa khỏi Tổng quan: panel
// tài chính dài, cảnh báo vòng, doanh thu theo mảng, tình trạng hàng,
// badge khớp sổ — số vẫn ở Sổ quỹ / Kho / Giao dịch. Chỉ đổi áo + nối số
// thật sẵn có; không đổi công thức
// tiền, quyền (showCost gate lãi), route. Seg Tháng/Tuần lens nằm ở khung
// Android (period-bar), không dựng trùng trong màn này.
const C = {
  bg: "#2F3742",
  panel: "rgba(255,255,255,0.09)",
  panel2: "rgba(255,255,255,0.055)",
  line: "rgba(255,255,255,0.16)",
  text: "#F8FAFC",
  muted: "#AEB8C8",
  accent: "#FACC15",
  gold2: "#FFDF6B",
  good: "#34D399",
  goodText: "#6EE7B7",
  danger: "#FB7185",
  dangerText: "#FDA4AF",
  blue: "#60A5FA",
  blueText: "#93C5FD",
  violet: "#A78BFA",
  violetText: "#C4B5FD",
};

const glassShadow = {
  shadowColor: "#000000",
  shadowOffset: { width: 0, height: 18 },
  shadowOpacity: 0.28,
  shadowRadius: 42,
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

/** Đường cong mượt qua các điểm thật (Catmull-Rom → Bezier như demo). */
function smoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${pts[0].x} ${pts[0].y}`;
  let d = `M${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2.x} ${p2.y}`;
  }
  return d;
}

/** Chart đường SVG gradient vẽ animate (strokeDashoffset) từ dash.chart. */
function RevenueChart({
  chart,
  reducedMotion,
}: {
  chart: DashboardSummary["chart"];
  reducedMotion: boolean;
}) {
  const W = 340;
  const H = 118;
  const max = chart.reduce((m, b) => Math.max(m, b.revenue), 0);
  const pts = chart.map((b, i) => ({
    x: chart.length > 1 ? 4 + (i * (W - 8)) / (chart.length - 1) : W / 2,
    y: max > 0 && b.revenue > 0 ? 12 + (1 - b.revenue / max) * (H - 28) : H - 16,
  }));
  const line = smoothPath(pts);
  const area = pts.length > 1 ? `${line} L${pts[pts.length - 1].x} ${H} L${pts[0].x} ${H} Z` : "";
  // Độ dài gần đúng của đường để dashoffset vẽ hết trong 1 nhịp.
  const length = Math.max(
    1,
    Math.round(
      pts.reduce(
        (s, p, i) => (i === 0 ? s : s + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y)),
        0,
      ) * 1.15,
    ),
  );
  const [offset, setOffset] = useState(reducedMotion ? 0 : length);
  const [areaOpacity, setAreaOpacity] = useState(reducedMotion ? 1 : 0);
  const areaAnim = useRef(new Animated.Value(0)).current;
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reducedMotion) {
      setOffset(0);
      setAreaOpacity(1);
      return;
    }
    setOffset(length);
    setAreaOpacity(0);
    areaAnim.setValue(0);
    const areaId = areaAnim.addListener(({ value: t }) => setAreaOpacity(t));
    const areaTiming = Animated.timing(areaAnim, {
      toValue: 1, duration: 800, delay: 750,
      easing: Easing.bezier(0.25, 0.1, 0.25, 1), useNativeDriver: false,
    });
    areaTiming.start();
    anim.setValue(0);
    const id = anim.addListener(({ value: t }) => setOffset(length * (1 - t)));
    const timing = Animated.timing(anim, {
      toValue: 1,
      duration: 1150,
      delay: 200,
      easing: Easing.bezier(0.25, 0.1, 0.25, 1),
      useNativeDriver: false,
    });
    timing.start(({ finished }) => {
      if (finished) setOffset(0);
    });
    return () => {
      timing.stop();
      anim.removeListener(id);
      areaTiming.stop();
      areaAnim.removeListener(areaId);
    };
  }, [anim, areaAnim, length, reducedMotion]);
  const last = pts[pts.length - 1];
  // Nhãn ngày: ≤7 điểm hiện hết; kỳ tháng hiện thưa để không tràn 360.
  const labelStep = chart.length <= 7 ? 1 : Math.ceil(chart.length / 7);
  return (
    <View testID="liquid-chart">
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="dash50-line" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={C.blue} />
            <Stop offset="0.55" stopColor="#F5C518" />
            <Stop offset="1" stopColor={C.good} />
          </LinearGradient>
          <LinearGradient id="dash50-area" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#F5C518" stopOpacity={0.34} />
            <Stop offset="1" stopColor="#F5C518" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {area ? <Path d={area} fill="url(#dash50-area)" opacity={areaOpacity} /> : null}
        <Path
          d={line}
          fill="none"
          stroke="url(#dash50-line)"
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={`${length}`}
          strokeDashoffset={offset}
        />
        {last && max > 0 ? (
          <Circle cx={last.x} cy={last.y} r={5} fill={C.good} stroke="#FFFFFF" strokeWidth={2} />
        ) : null}
      </Svg>
      <View style={styles.daysRow}>
        {chart.map((b, i) =>
          i % labelStep === 0 || i === chart.length - 1 ? (
            <Text key={`${b.label}-${i}`} style={styles.dayLabel}>
              {b.label}
            </Text>
          ) : null,
        )}
      </View>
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
  loading,
  syncing,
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
    icon: IconSymbolName;
    iconColor: string;
    iconBg: string;
    cardBg: string;
    route: string;
    badge?: number;
  }> = [
    { label: "Bán nhanh", icon: "plus", iconColor: C.gold2, iconBg: "rgba(245,197,24,0.18)", cardBg: "rgba(245,197,24,0.16)", route: "/(tabs)/sales" },
    { label: "Sửa chữa", icon: "wrench.and.screwdriver.fill", iconColor: C.blueText, iconBg: "rgba(96,165,250,0.17)", cardBg: "rgba(96,165,250,0.15)", route: "/(tabs)/repairs", badge: waitingTicketCount },
    { label: "Kho hàng", icon: "shippingbox.fill", iconColor: C.violetText, iconBg: "rgba(167,139,250,0.18)", cardBg: "rgba(167,139,250,0.15)", route: "/(tabs)/inventory" },
    { label: "Sổ quỹ", icon: "banknote.fill", iconColor: C.goodText, iconBg: "rgba(52,211,153,0.16)", cardBg: "rgba(52,211,153,0.14)", route: "/(tabs)/cashbook" },
    { label: "Khách nợ", icon: "person.2.fill", iconColor: C.violetText, iconBg: "rgba(167,139,250,0.18)", cardBg: "rgba(167,139,250,0.15)", route: "/(tabs)/customers" },
    { label: "Đơn hàng", icon: "doc.text.fill", iconColor: C.blueText, iconBg: "rgba(96,165,250,0.17)", cardBg: "rgba(96,165,250,0.15)", route: "/(tabs)/transactions" },
    { label: "Sao lưu & TK", icon: "externaldrive.fill", iconColor: C.goodText, iconBg: "rgba(52,211,153,0.16)", cardBg: "rgba(52,211,153,0.14)", route: "/(tabs)/backup" },
    { label: "Hệ thống", icon: "gearshape.fill", iconColor: C.gold2, iconBg: "rgba(245,197,24,0.18)", cardBg: "rgba(245,197,24,0.16)", route: "/(tabs)/system" },
  ];

  const kpis = dash
    ? [
        {
          label: "ĐÃ THU",
          icon: "banknote.fill" as IconSymbolName,
          iconColor: C.goodText,
          iconBg: "rgba(52,211,153,0.16)",
          value: dash.cashCollectedNet,
          format: formatVnd,
          sub: "Tiền thu thật trong kỳ",
        },
        showCost
          ? {
              label: "LÃI RÒNG",
              icon: "chart.bar.fill" as IconSymbolName,
              iconColor: C.gold2,
              iconBg: "rgba(245,197,24,0.18)",
              value: dash.netProfit,
              format: formatVnd,
              sub:
                dash.realizedRevenue > 0
                  ? `Biên lãi ${Math.round((dash.netProfit / dash.realizedRevenue) * 100)}%`
                  : "Sau giá vốn",
            }
          : {
              label: "THU TIỀN MẶT",
              icon: "chart.bar.fill" as IconSymbolName,
              iconColor: C.gold2,
              iconBg: "rgba(245,197,24,0.18)",
              value: dash.thuCash,
              format: formatVnd,
              sub: "Tiền mặt trong kỳ",
            },
        {
          label: "CÔNG NỢ",
          icon: "creditcard.fill" as IconSymbolName,
          iconColor: C.dangerText,
          iconBg: "rgba(251,113,133,0.16)",
          value: dash.debtTotal,
          format: formatVnd,
          sub: "Toàn thời gian",
        },
        {
          label: "ĐƠN HÀNG",
          icon: "cart.fill" as IconSymbolName,
          iconColor: C.blueText,
          iconBg: "rgba(96,165,250,0.17)",
          value: dash.orderCount,
          format: (n: number) => `${n} đơn`,
          sub: `${dash.repairCount} phiếu sửa chữa`,
        },
      ]
    : [];

  const chartTotal = dash ? dash.chart.reduce((s, b) => s + b.revenue, 0) : 0;

  return (
    <View style={styles.root}>
      {/* Checker 15/12: không orb/vòng ellipse nền trên Tổng quan. */}
      <ToastBanner />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.container, { paddingBottom: contentBottomPadding(bottomInset) }]}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={refreshState} tintColor={C.accent} />}
      >
        {/* Thẻ Kỳ dữ liệu chung ở khung Android (seg Tháng/Tuần lens). */}
        <Rise active={staggerActive} index={0} reducedMotion={reducedMotion} style={styles.headRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.eyebrow}>TỔNG QUAN</Text>
            <Text style={styles.h1}>{"Chào anh,\ntiệm hôm nay ổn."}</Text>
          </View>
          <View style={styles.openPill}>
            <View style={styles.openDot} />
            <Text style={styles.openPillText}>Đang mở</Text>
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
                      <Stop offset="0" stopColor="#F5C518" stopOpacity={0.24} />
                      <Stop offset="0.48" stopColor="#FFFFFF" stopOpacity={0.08} />
                      <Stop offset="1" stopColor={C.blue} stopOpacity={0.13} />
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
                    DOANH THU THỰC HIỆN
                  </Text>
                  <Text style={styles.heroBadge} numberOfLines={1}>
                    ↗ Đã thu {progressPct}
                  </Text>
                </View>
                <CountUp
                  value={dash.realizedRevenue}
                  format={formatVnd}
                  reducedMotion={reducedMotion}
                  style={styles.heroValue}
                />
                <Text style={styles.heroSub} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  Đã thu <Text style={styles.heroSubStrong}>{formatVnd(dash.cashCollectedNet)}</Text>
                  {" · còn "}
                  {formatVnd(progress?.remaining ?? 0)}
                </Text>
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
                          <Stop offset="0" stopColor="#F5C518" />
                          <Stop offset="1" stopColor={C.goodText} />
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
                    <View style={[styles.kpiIcon, { backgroundColor: k.iconBg }]}>
                      <IconSymbol name={k.icon} size={17} color={k.iconColor} />
                    </View>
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
                      {dash.chart.length === 7 ? "Doanh thu 7 ngày" : "Doanh thu trong kỳ"}
                    </Text>
                    <Text style={styles.cardSub}>Thu thật theo ngày</Text>
                  </View>
                  <Text style={styles.heroBadge} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                    {formatVnd(chartTotal)}
                  </Text>
                </View>
                <RevenueChart chart={dash.chart} reducedMotion={reducedMotion} />
              </View>
            </Rise>

            {/* Actions 4+4 thẻ màu. */}
            {[actions.slice(0, 4), actions.slice(4, 8)].map((row, r) => (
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
                        <IconSymbol name={a.icon} size={19} color={a.iconColor} />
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

            {/* Hoạt động gần đây: thẻ item avatar. */}
            <Rise active={staggerActive} index={16} reducedMotion={reducedMotion} style={styles.groupTitle}>
              <Text style={styles.cardTitle}>Hoạt động gần đây</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Xem tất cả hoạt động"
                onPress={() => router.navigate("/(tabs)/transactions")}
              >
                <Text style={styles.groupLink}>Xem tất cả</Text>
              </Pressable>
            </Rise>
            <View style={styles.list}>
              {dash.recentTransactions.length === 0 ? (
                <View style={styles.itemCard}>
                  <Text style={styles.emptyText}>Chưa có giao dịch nào trong kỳ.</Text>
                </View>
              ) : (
                dash.recentTransactions.slice(0, 4).map((tx, i) => (
                  <Rise active={staggerActive} key={tx.id} index={17 + i} reducedMotion={reducedMotion}>
                    <View style={styles.itemCard}>
                      <View
                        style={[
                          styles.avatar,
                          {
                            backgroundColor:
                              tx.kind === "repair" ? "rgba(52,211,153,0.16)" : "rgba(245,197,24,0.18)",
                          },
                        ]}
                      >
                        <IconSymbol
                          name={tx.kind === "repair" ? "wrench.and.screwdriver.fill" : "cart.fill"}
                          size={19}
                          color={tx.kind === "repair" ? C.goodText : C.gold2}
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.txTitle} numberOfLines={1}>
                          {tx.title}
                        </Text>
                        <Text style={styles.txSub} numberOfLines={1}>
                          {tx.person} · {formatDisplayDate(tx.dateYmd)} · {tx.statusLabel}
                        </Text>
                      </View>
                      <Text
                        style={[styles.txAmt, { color: tx.amount > 0 ? C.goodText : C.muted }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                      >
                        {tx.amount > 0 ? "+" : ""}
                        {formatVnd(tx.amount)}
                      </Text>
                    </View>
                  </Rise>
                ))
              )}
            </View>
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
    backgroundColor: "rgba(52,211,153,0.16)", borderWidth: 1, borderColor: "rgba(52,211,153,0.25)",
    borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5,
  },
  openDot: { width: 7, height: 7, borderRadius: 999, backgroundColor: C.good },
  openPillText: { color: C.goodText, fontSize: 11, fontWeight: "800" },
  heroCard: {
    backgroundColor: C.panel2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 24,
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
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  heroHeadRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  heroLabel: { color: "#FDE68A", fontSize: 12, fontWeight: "800", letterSpacing: 1.4, flexShrink: 1 },
  heroBadge: {
    color: C.goodText,
    backgroundColor: "rgba(52,211,153,0.16)",
    borderWidth: 1,
    borderColor: "rgba(52,211,153,0.25)",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
    fontSize: 11,
    fontWeight: "800",
    overflow: "hidden",
    flexShrink: 1,
  },
  heroValue: {
    color: C.text, fontSize: 35, fontWeight: "900", letterSpacing: -1.4,
    fontVariant: ["tabular-nums"], marginTop: 7, marginBottom: 3,
  },
  heroSub: { color: C.muted, fontSize: 13 },
  heroSubStrong: { color: C.text, fontWeight: "800" },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.13)",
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
