import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Polyline, Stop } from "react-native-svg";
import { ToastBanner } from "@/components/period-bar";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { useShowCost } from "@/lib/counter-mode";
import { useThemeContextOptional } from "@/lib/theme-context";
import { WIN_MOTION } from "@/lib/motion";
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
export const VITREA = { ink: "#F4F6F8", muted: "rgba(235,240,245,0.62)", faint: "rgba(235,240,245,0.42)", blue: "#7CC4FF", green: "#4ADE80", yellow: "#FACC15", red: "#FB7185", glassBorder: "rgba(255,255,255,0.14)" } as const;
const GLASS = "rgba(255,255,255,0.05)";
const GLASS_BORDER = "rgba(255,255,255,0.14)";
const INK = "#F4F6F8";
const MUTED = "rgba(235,240,245,0.62)";
const FAINT = "rgba(235,240,245,0.42)";
const BLUE = "#7CC4FF";
const GREEN = "#4ADE80";
const YELLOW = "#FACC15";
const RED = "#FB7185";

// Sua lag 16/12: KPI/chart/bar chi animate dot intro dau tien trong
// phien (cua so 400ms cho ca batch mount cung luc); chuyen tab sau do
// hien so cuoi ngay, khong dem lai tu 0 lam cham cam giac nhu video.
let winIntroStart = 0;
export function winIntroShouldAnimate(now: number = Date.now()): boolean {
  if (!winIntroStart) winIntroStart = now;
  return now - winIntroStart < 400;
}

function smoothPath(pts: Array<{ x: number; y: number }>) {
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

/** Chart đường SVG gradient vẽ animate (strokeDashoffset) từ dash.chart thật — cùng mẫu dashboard-android. */
export function RevenueChart({ chart, reducedMotion, height = 208 }: { chart: DashboardSummary["chart"]; reducedMotion: boolean; height?: number }) {
  const W = 900;
  const H = 260;
  const max = chart.reduce((m, b) => Math.max(m, b.revenue), 0);
  const pts = chart.map((b, i) => ({
    x: chart.length > 1 ? 10 + (i * (W - 20)) / (chart.length - 1) : W / 2,
    y: max > 0 && b.revenue > 0 ? 24 + (1 - b.revenue / max) * (H - 64) : H - 28,
  }));
  const line = smoothPath(pts);
  const area = pts.length > 1 ? `${line} L${pts[pts.length - 1].x} ${H} L${pts[0].x} ${H} Z` : "";
  const length = Math.max(
    1,
    Math.round(
      pts.reduce((s, p, i) => (i === 0 ? s : s + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y)), 0) * 1.15,
    ),
  );
  const intro = winIntroShouldAnimate();
  const [offset, setOffset] = useState(reducedMotion || !intro ? 0 : length);
  const [areaOpacity, setAreaOpacity] = useState(reducedMotion || !intro ? 1 : 0);
  const areaAnim = useRef(new Animated.Value(0)).current;
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reducedMotion || !winIntroShouldAnimate()) {
      setOffset(0);
      setAreaOpacity(1);
      return;
    }
    setOffset(length);
    setAreaOpacity(0);
    areaAnim.setValue(0);
    const areaId = areaAnim.addListener(({ value: t }) => setAreaOpacity(t));
    const areaTiming = Animated.timing(areaAnim, {
      toValue: 1, duration: WIN_MOTION.chartFillMs, delay: WIN_MOTION.chartFillDelayMs,
      easing: Easing.bezier(0.25, 0.1, 0.25, 1), useNativeDriver: false,
    });
    areaTiming.start();
    anim.setValue(0);
    const id = anim.addListener(({ value: t }) => setOffset(length * (1 - t)));
    const timing = Animated.timing(anim, {
      toValue: 1,
      duration: WIN_MOTION.chartMs,
      delay: WIN_MOTION.chartDelayMs,
      easing: Easing.bezier(0.4, 0, 0.2, 1),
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
  const peak = pts.length ? pts.reduce((a, p) => (p.y < a.y ? p : a), pts[0]) : null;
  const labelStep = chart.length <= 12 ? 1 : Math.ceil(chart.length / 12);
  return (
    <View testID="dashboard-chart">
      <Svg width="100%" height={height} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="vitrea-line" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#5AA9F5" />
            <Stop offset="1" stopColor={BLUE} />
          </LinearGradient>
          <LinearGradient id="vitrea-area" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={BLUE} stopOpacity={0.34} />
            <Stop offset="1" stopColor={BLUE} stopOpacity={0.02} />
          </LinearGradient>
        </Defs>
        {[52, 117, 182, 247].map((y) => (
          <Line key={y} x1={0} x2={W} y1={y} y2={y} stroke="rgba(255,255,255,0.07)" strokeWidth={1} />
        ))}
        {max > 0 ? (
          <Line x1={0} x2={W} y1={24 + (1 - (chart.reduce((a, b) => a + b.revenue, 0) / Math.max(1, chart.length)) / max) * (H - 64)} y2={24 + (1 - (chart.reduce((a, b) => a + b.revenue, 0) / Math.max(1, chart.length)) / max) * (H - 64)} stroke="rgba(255,255,255,0.45)" strokeWidth={2} strokeDasharray="5 6" strokeLinecap="round" />
        ) : null}
        {area ? <Path d={area} fill="url(#vitrea-area)" opacity={areaOpacity} /> : null}
        <Path
          d={line}
          fill="none"
          stroke="url(#vitrea-line)"
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={`${length}`}
          strokeDashoffset={offset}
        />
        {peak && max > 0 ? <Circle cx={peak.x} cy={peak.y} r={5} fill="#0E141C" stroke="#9FD2FF" strokeWidth={2.6} /> : null}
      </Svg>
      <View style={styles.monthsRow}>
        {chart.map((b, i) =>
          i % labelStep === 0 || i === chart.length - 1 ? (
            <Text key={`${b.label}-${i}`} style={styles.monthLabel}>
              {b.label}
            </Text>
          ) : null,
        )}
      </View>
    </View>
  );
}

export function Sparkline({ chart }: { chart: DashboardSummary["chart"] }) {
  const max = Math.max(1, ...chart.map((c) => c.revenue));
  const pts = chart
    .map((c, i) => `${chart.length > 1 ? (i * 54) / (chart.length - 1) : 27},${17 - (c.revenue / max) * 14}`)
    .join(" ");
  if (chart.length < 2) return <View style={{ width: 54, height: 20 }} />;
  return (
    <Svg width={54} height={20} viewBox="0 0 54 20">
      <Polyline points={pts} fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** KPI đếm lên 780ms easeOutCubic như demo Vitrea countUp. */
export function WinCount({ value, format, reducedMotion, testID, style }: {
  value: number; format: (n: number) => string; reducedMotion: boolean;
  testID?: string; style?: React.ComponentProps<typeof Text>["style"];
}) {
  const [shown, setShown] = useState(reducedMotion || !winIntroShouldAnimate() ? value : 0);
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reducedMotion || !winIntroShouldAnimate()) { setShown(value); return; }
    anim.setValue(0);
    const id = anim.addListener(({ value: t }) => setShown(Math.round(value * t)));
    const timing = Animated.timing(anim, { toValue: 1, duration: WIN_MOTION.countMs, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    timing.start(({ finished }) => { if (finished) setShown(value); });
    return () => { timing.stop(); anim.removeListener(id); };
  }, [anim, reducedMotion, value]);
  return <Text testID={testID} style={style}>{format(shown)}</Text>;
}

/** Bar fill .85s delay .18s cubic-bezier(.22,1,.32,1) như demo Vitrea. */
export function WinBar({ ratio, color, reducedMotion }: { ratio: number; color: string; reducedMotion: boolean }) {
  const anim = useRef(new Animated.Value(reducedMotion || !winIntroShouldAnimate() ? ratio : 0)).current;
  useEffect(() => {
    if (reducedMotion || !winIntroShouldAnimate()) { anim.setValue(ratio); return; }
    const timing = Animated.timing(anim, { toValue: ratio, duration: WIN_MOTION.barMs, delay: WIN_MOTION.barDelayMs, easing: Easing.bezier(0.22, 1, 0.32, 1), useNativeDriver: false });
    timing.start();
    return () => timing.stop();
  }, [anim, ratio, reducedMotion]);
  return <Animated.View style={[styles.barFill, { backgroundColor: color, width: anim.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }) }]} />;
}

/** Rise .62s / qcard cardIn .62s overshoot như demo Vitrea. */
export function WinRise({ delay, card, reducedMotion, style, children }: {
  delay: number; card?: boolean; reducedMotion: boolean;
  style?: React.ComponentProps<typeof View>["style"]; children: React.ReactNode;
}) {
  const v = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reducedMotion) { v.setValue(1); return; }
    const anim = Animated.timing(v, {
      toValue: 1, duration: card ? WIN_MOTION.cardMs : WIN_MOTION.riseMs, delay,
      easing: card ? Easing.bezier(0.22, 1.3, 0.32, 1) : Easing.bezier(0.22, 1, 0.32, 1),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [card, delay, reducedMotion, v]);
  return (
    <Animated.View style={[style, {
      // Sua lag 16/12: khong fade opacity tu 0 (the mau hien muon/toi
      // trong video) — noi dung hien ngay, chi truot len nhe.
      opacity: 1,
      transform: [
        { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [card ? 16 : 12, 0] }) },
        ...(card ? [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] : []),
      ],
    }]}>{children}</Animated.View>
  );
}

export type QuickItem = {
  label: string; sub: string; route: string; icon: IconSymbolName;
  bg: string; tag: string; value: string; valueSub: string; valueTestID?: string;
};

/**
 * Thẻ Đi nhanh (qcard demo Vitrea): hover lift -3px + specular radial
 * theo chuột (--mx/--my của demo). RN Web Pressable cho trạng thái
 * hovered; transform không chiếm chỗ Yoga nên không phá layout hàng.
 * Specular là overlay pointerEvents none, backgroundImage web-only.
 */
export function QuickCard({ q, chart, onPress, minHeight = 138 }: { q: QuickItem; chart: DashboardSummary["chart"]; onPress: () => void; minHeight?: number }) {
  const [pos, setPos] = useState({ x: 120, y: 40 });
  return (
    <Pressable
      testID={`dashboard-quick-${q.label}`}
      accessibilityRole="button"
      accessibilityLabel={q.label}
      onPress={onPress}
      onPointerMove={(e: any) => {
        const ne = e?.nativeEvent;
        const rect = e?.currentTarget?.getBoundingClientRect?.();
        if (ne && rect && typeof ne.clientX === "number") {
          const nx = Math.round(ne.clientX - rect.left), ny = Math.round(ne.clientY - rect.top);
          // Chi re-render khi chuot di du xa (specular khong can tung px).
          if (Math.abs(nx - pos.x) > 24 || Math.abs(ny - pos.y) > 24) setPos({ x: nx, y: ny });
        }
      }}
      style={({ hovered, pressed }: any) => [
        styles.quickItem,
        {
          backgroundColor: q.bg.split("|")[0],
          backgroundImage: q.bg.includes("|") ? `linear-gradient(155deg, ${q.bg.split("|")[0]}, ${q.bg.split("|")[1]})` : undefined,
          minHeight,
          minWidth: undefined,
          transform: pressed ? [{ translateY: -1 }, { scale: 0.985 }] : hovered ? [{ translateY: WIN_MOTION.hoverLiftPx }] : undefined,
          borderColor: hovered ? "rgba(255,255,255,0.42)" : "rgba(255,255,255,0.16)",
          // transition web-only cho lift/specular mượt như demo
          transitionProperty: "transform, border-color",
          transitionDuration: "160ms",
        } as any,
      ]}
    >
      {({ hovered }: any) => (
        <>
          <View
            pointerEvents="none"
            testID={`dashboard-quick-specular-${q.label}`}
            style={{
              // inner của GlassPressable nằm trong padding 16 của thẻ:
              // nới -16 để specular phủ hết mặt thẻ như demo :before.
              position: "absolute", top: -16, left: -16, right: -16, bottom: -16,
              borderRadius: 18, overflow: "hidden",
              opacity: hovered ? 1 : 0,
              transitionProperty: "opacity",
              transitionDuration: `${WIN_MOTION.hoverMs}ms`,
              backgroundImage: `radial-gradient(420px 180px at ${pos.x}px ${pos.y}px, rgba(255,255,255,0.14), transparent 62%)`,
            } as any}
          />
          <View style={styles.quickTop}>
            <View style={styles.quickIcon}>
              <IconSymbol name={q.icon} size={16} color="#1F2937" />
            </View>
            <Text style={styles.quickTag}>{q.tag}</Text>
            <View style={styles.quickMore}><Text style={styles.quickMoreText}>···</Text></View>
          </View>
          <Text style={styles.quickLabel}>{q.label}</Text>
          <Text numberOfLines={1} style={styles.quickSub}>
            {q.sub}
          </Text>
          <View style={styles.quickFoot}>
            <View style={{ flexShrink: 1 }}>
              <Text testID={q.valueTestID} numberOfLines={1} style={styles.quickValue}>
                {q.value}
              </Text>
              <Text numberOfLines={1} style={styles.quickValueSub}>
                {q.valueSub}
              </Text>
            </View>
            <Sparkline chart={chart} />
          </View>
        </>
      )}
    </Pressable>
  );
}

/**
 * Dashboard Windows Vitrea (anh chốt demo 15/12, redo W1): tiêu đề lớn
 * 2 dòng + KPI phải icon tròn/số/badge, chart card lớn bo 24 đường SVG
 * gradient, thẻ Tình trạng thu tiền, hàng 6 thẻ màu Đi nhanh bo 20.
 * Số thật từ DashboardSummary, không số mẫu. Không animation opacity
 * toàn màn (gây chồng ma khi chuyển tab).
 */
export function DashboardWeb({ dash, loading }: DashboardWebProps) {
  const colors = useColors();
  const router = useRouter();
  const { width, height: winH } = useWindowDimensions();
  const compact = width <= 1500;
  // Cua so thap (1440x900): chart co nhu demo flex de the nhanh khong cat day.
  const chartH = winH <= 960 ? 118 : 208;
  const { period, setPeriod } = useStore();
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
    icon: IconSymbolName;
    value: string;
    raw: number | null;
    label: string;
    badge: string | null;
    badgeBg: string;
    badgeColor: string;
  }> = [
    {
      testID: "dashboard-cash-collected",
      icon: "banknote.fill",
      value: money(dash?.cashCollectedNet),
      raw: dash?.cashCollectedNet ?? 0,
      label: "Đã thu trong kỳ",
      badge: collectedLabel,
      badgeBg: "rgba(74,222,128,0.85)",
      badgeColor: "#052E16",
    },
    {
      testID: "dashboard-net-profit",
      icon: "chart.bar.fill",
      value: showCost ? money(dash?.netProfit) : "—",
      raw: showCost ? (dash?.netProfit ?? 0) : null,
      label: "Lãi ròng sau giá vốn",
      badge: showCost ? `${marginPct}%` : null,
      badgeBg: marginPct >= 0 ? "rgba(74,222,128,0.85)" : "rgba(251,113,133,0.8)",
      badgeColor: marginPct >= 0 ? "#052E16" : "#FFFFFF",
    },
    {
      testID: "dashboard-debt",
      icon: "creditcard.fill",
      value: money(dash?.debtTotal),
      raw: dash?.debtTotal ?? 0,
      label: "Công nợ chưa thu",
      badge: debt > 0 ? "chưa thu" : "đã thu đủ",
      badgeBg: debt > 0 ? "rgba(251,113,133,0.8)" : "rgba(74,222,128,0.85)",
      badgeColor: debt > 0 ? "#FFFFFF" : "#052E16",
    },
  ];

  const bars: Array<{ label: string; value: number; display: string; color: string; testID?: string }> = [
    { label: "Đã thu đủ", value: dash?.cashCollectedNet ?? 0, display: shortMoney(dash?.cashCollectedNet ?? 0), color: BLUE },
    ...(showCost
      ? [{ label: "Lãi ròng", value: Math.max(0, dash?.netProfit ?? 0), display: shortMoney(dash?.netProfit ?? 0), color: YELLOW }]
      : []),
    { label: "Còn nợ", value: debt, display: shortMoney(dash?.debtTotal ?? 0), color: RED },
    { label: "Số dư quỹ", value: Math.max(0, dash?.cashBalance ?? 0), display: shortMoney(dash?.cashBalance ?? 0), color: GREEN, testID: "dashboard-cash-balance" },
  ];
  const barMax = Math.max(1, ...bars.map((b) => b.value));

  const quick: QuickItem[] = [
    {
      label: "Bán nhanh",
      sub: "Phụ kiện · cường lực · SIM",
      route: "/(tabs)/sales",
      icon: "cart.fill",
      bg: "#33506E|#22384F",
      tag: `${dash?.orderCount ?? 0} đơn`,
      value: money((dash?.revenueBreakdown.accessory ?? 0) + (dash?.revenueBreakdown.device ?? 0)),
      valueSub: "Doanh thu bán hàng kỳ",
    },
    {
      label: "Sửa chữa",
      sub: "Phiếu tiếp nhận · trả máy",
      route: "/(tabs)/repairs",
      icon: "wrench.and.screwdriver.fill",
      bg: "#2E5C46|#1F4433",
      tag: `${dash?.repairCount ?? 0} phiếu`,
      value: money(dash?.revenueBreakdown.repair),
      valueSub: "Doanh thu sửa chữa kỳ",
    },
    {
      label: "Kho hàng",
      sub: "Phụ kiện · dịch vụ · linh kiện",
      route: "/inventory",
      icon: "shippingbox.fill",
      bg: "#6E5633|#4F3D22",
      tag: `${dash?.itemCount ?? 0} món`,
      value: costMoney(dash?.stockValue),
      valueSub: "Vốn tồn kho",
      valueTestID: "dashboard-stock-value",
    },
    {
      label: "Khách & Công nợ",
      sub: "Lịch sử mua · thu nợ",
      route: "/customers",
      icon: "person.2.fill",
      bg: "#6E3A3A|#4F2828",
      tag: debt > 0 ? "còn nợ" : "đã thu đủ",
      value: money(dash?.debtTotal),
      valueSub: "Còn phải thu",
    },
    {
      label: "Giao dịch",
      sub: "Đơn hàng & sổ quỹ",
      route: "/(tabs)/transactions",
      icon: "doc.text.fill",
      bg: "#2C5C4A|#1E4436",
      tag: `${dash?.orderCount ?? 0} đơn`,
      value: money(dash?.cashBalance),
      valueSub: "Số dư quỹ hiện tại",
    },
    {
      label: "Sao lưu",
      sub: "Xuất file · khôi phục",
      route: "/backup",
      icon: "externaldrive.fill",
      bg: "#4B5563|#333A44",
      tag: ".hqbak",
      value: "Xuất file",
      valueSub: "Khôi phục khi cần",
    },
  ];

  return (
    <View testID="windows-hero-dashboard" style={styles.root}>
      {/* Nền scene Tabs là surface trắng .13 -> panel xám sau Dashboard;
          root đặc gần đen phẳng che hẳn, khớp shell/demo. */}
      <View pointerEvents="none" style={styles.rootOrb} />
      <View pointerEvents="none" style={styles.rootOrbInner} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      <ToastBanner />
      <WinRise delay={0} reducedMotion={!!theme?.reducedMotion} style={styles.headerRow}>
        <View testID="windows-hero-title">
          <Text style={[styles.title, compact && { fontSize: 34, lineHeight: 36 }]}>Dashboard{"\n"}tài chính</Text>
          <Text style={styles.sub}>Trung tâm tài chính · số thật từ máy chủ cửa hàng</Text>
        </View>
        <View testID="windows-hero-kpis" style={[styles.kpiRow, compact && { gap: 24 }]}>
          {kpis.map((k) => (
            <View key={k.testID} style={styles.kpi}>
              <View style={styles.kpiIcon}>
                <IconSymbol name={k.icon} size={16} color={MUTED} />
              </View>
              <View>
                <View style={styles.kpiValueRow}>
                  {k.raw === null ? (
                    <Text testID={k.testID} style={[styles.kpiTop, compact && { fontSize: 18 }]}>{k.value}</Text>
                  ) : (
                    <WinCount testID={k.testID} value={k.raw} format={money} reducedMotion={!!theme?.reducedMotion} style={[styles.kpiTop, compact && { fontSize: 18 }]} />
                  )}
                  {k.badge ? (
                    <Text style={[styles.badge, { backgroundColor: k.badgeBg, color: k.badgeColor }]}>{k.badge}</Text>
                  ) : null}
                </View>
                <Text style={styles.kpiLabel}>{k.label}</Text>
              </View>
            </View>
          ))}
        </View>
      </WinRise>

      {loading && !dash ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} />
          <Text style={{ color: MUTED, fontSize: 13 }}>Đang tải dữ liệu...</Text>
        </View>
      ) : (
        <View style={{ gap: 16 }}>
          <WinRise delay={40} reducedMotion={!!theme?.reducedMotion} style={styles.gridMain}>
            <View {...({ className: "vitrea-card" } as any)} style={[styles.card, styles.chartCard]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle}>Doanh thu thực hiện</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginLeft: "auto" }}>
                  <View style={styles.seg}>
                    <Pressable testID="dashboard-seg-month" accessibilityRole="button" onPress={() => { if (period.month !== "all") setPeriod({ year: period.year, month: period.month }); }} style={[styles.segBtn, period.mode !== "week" && styles.segBtnActive]}>
                      <Text style={[styles.segText, period.mode !== "week" && { color: "#FFFFFF" }]}>Tháng</Text>
                    </Pressable>
                    <Pressable testID="dashboard-seg-week" accessibilityRole="button" onPress={() => { if (period.month !== "all") { const w = weeksOfMonth(period.year, period.month)[0]; if (w) setPeriod({ year: period.year, month: period.month, mode: "week", weekStart: w.start, weekEnd: w.end }); } }} style={[styles.segBtn, period.mode === "week" && styles.segBtnActive]}>
                      <Text style={[styles.segText, period.mode === "week" && { color: "#FFFFFF" }]}>Tuần</Text>
                    </Pressable>
                  </View>
                  <Pressable testID="dashboard-open-transactions" accessibilityRole="button" accessibilityLabel="Mở Giao dịch và Sổ quỹ" onPress={() => router.push("/(tabs)/transactions" as never)} style={styles.roundBtn}>
                    <Text style={styles.roundBtnText}>↗</Text>
                  </Pressable>
                </View>
              </View>
              <View style={styles.bigMoneyRow}>
                <WinCount testID="dashboard-realized-revenue" value={dash?.realizedRevenue ?? 0} format={money} reducedMotion={!!theme?.reducedMotion} style={styles.bigMoney} />
                {best && best.revenue > 0 ? (
                  <Text style={styles.bigMoneySub}>kỳ tốt nhất: {best.label} · {money(best.revenue)}</Text>
                ) : null}
              </View>
              <View style={styles.legendRow}>
                <View style={styles.legend}><View style={[styles.legendDot, { backgroundColor: BLUE }]} /><Text style={styles.legendText}>Doanh thu</Text></View>
                <View style={styles.legend}><View style={[styles.legendDot, { backgroundColor: "rgba(255,255,255,0.45)" }]} /><Text style={styles.legendText}>Trung bình kỳ</Text></View>
              </View>
              {chart.length === 0 ? (
                <Text style={styles.empty}>Chưa có dữ liệu biểu đồ trong kỳ.</Text>
              ) : (
                <RevenueChart chart={chart} reducedMotion={!!theme?.reducedMotion} height={chartH} />
              )}
              <View style={styles.chartFoot}>
                <View style={styles.footStat}>
                  <Text style={styles.footLabel}>Vốn đơn hàng thực tế</Text>
                  <Text testID="dashboard-order-cost" style={styles.footValue}>
                    {costMoney(dash?.costOfGoods)}
                  </Text>
                </View>
                <View style={styles.footStat}>
                  <Text style={styles.footLabel}>Giá trị bán dự kiến</Text>
                  <Text testID="dashboard-potential-value" style={[styles.footValue, { color: BLUE }]}>
                    {costMoney(dash?.potentialValue)}
                  </Text>
                </View>
              </View>
            </View>

            <View {...({ className: "vitrea-card" } as any)} style={[styles.card, styles.sideCard]}>
              <Text style={styles.cardTitle}>Tình trạng thu tiền</Text>
              <View style={styles.bigMoneyRow}>
                <Text style={styles.sideBig}>{collectedLabel}</Text>
                <Text style={styles.bigMoneySub}>đã thu trên doanh thu kỳ</Text>
              </View>
              <View style={styles.bars}>
                {bars.map((b) => (
                  <View key={b.label} style={styles.barRow}>
                    <Text numberOfLines={1} style={styles.barLabel}>
                      {b.label}
                    </Text>
                    <View style={styles.barTrack}>
                      <WinBar ratio={Math.min(1, b.value / barMax)} color={b.color} reducedMotion={!!theme?.reducedMotion} />
                    </View>
                    <Text testID={b.testID} numberOfLines={1} style={styles.barValue}>
                      {b.display}
                    </Text>
                  </View>
                ))}
              </View>
              <Text style={styles.sideFoot}>
                {dash?.orderCount ?? 0} đơn · {dash?.repairCount ?? 0} phiếu trong kỳ
              </Text>
            </View>
          </WinRise>
          <WinRise delay={80} reducedMotion={!!theme?.reducedMotion} style={[styles.card, styles.quickCard]} {...({ className: "vitrea-card" } as any)}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>Đi nhanh</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginLeft: "auto" }}>
                <Text style={{ fontSize: 12, color: MUTED }}>Số thật trong kỳ</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Tạo đơn Bán nhanh" onPress={() => router.push("/(tabs)/sales" as never)} style={styles.roundBtn}><Text style={styles.roundBtnText}>+</Text></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Mở Giao dịch" onPress={() => router.push("/(tabs)/transactions" as never)} style={styles.roundBtn}><Text style={styles.roundBtnText}>↗</Text></Pressable>
              </View>
            </View>
            <View style={styles.quickRow}>
              {quick.map((q, qi) => (
                <WinRise key={q.label} card delay={WIN_MOTION.cardDelayMs + qi * WIN_MOTION.cardStepMs} reducedMotion={!!theme?.reducedMotion} style={{ flex: 1, minWidth: 168 }}>
                  <QuickCard q={q} chart={chart} minHeight={compact ? 126 : 138} onPress={() => router.push(q.route as never)} />
                </WinRise>
              ))}
            </View>
          </WinRise>
        </View>
      )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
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
    backgroundImage: "linear-gradient(160deg, rgba(255,255,255,0.075), rgba(255,255,255,0.028) 55%)",
    paddingHorizontal: 22,
    paddingVertical: 20,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 22 },
    shadowOpacity: 0.38,
    shadowRadius: 48,
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.12), 0 22px 48px rgba(0,0,0,0.38)",
  } as never,
  chartCard: { flex: 2.15, minWidth: 460, paddingBottom: 14 },
  sideCard: { flex: 1, minWidth: 300 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  cardTitle: { fontSize: 13, fontWeight: "650", color: MUTED } as never,
  seg: { flexDirection: "row", padding: 3, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  segBtn: { paddingHorizontal: 13, paddingVertical: 5, borderRadius: 999 },
  segBtnActive: { backgroundColor: "rgba(255,255,255,0.16)" },
  segText: { fontSize: 12, fontWeight: "650", color: MUTED } as never,
  roundBtn: { width: 30, height: 30, borderRadius: 999, borderWidth: 1, borderColor: GLASS_BORDER, backgroundColor: "rgba(255,255,255,0.05)", alignItems: "center", justifyContent: "center" },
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
    borderTopColor: "rgba(255,255,255,0.07)",
    paddingTop: 14,
    marginTop: 10,
  },
  footStat: { gap: 2 },
  footLabel: { fontSize: 11.5, color: MUTED },
  footValue: { fontSize: 16, fontWeight: "800", color: INK, fontVariant: ["tabular-nums"] },
  bars: { marginTop: 18, gap: 13 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  barLabel: { width: 86, fontSize: 12.5, color: MUTED },
  barTrack: { flex: 1, height: 5, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.1)", overflow: "hidden" },
  barFill: { height: 5, borderRadius: 999 },
  barValue: { width: 58, textAlign: "right", fontSize: 12.5, fontWeight: "650", color: INK, fontVariant: ["tabular-nums"] } as never,
  sideFoot: {
    marginTop: "auto",
    paddingTop: 16,
    fontSize: 12.5,
    color: MUTED,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.07)",
  },
  quickCard: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 18 },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 14, marginTop: 14 },
  quickItem: {
    position: "relative",
    flex: 1,
    minWidth: 168,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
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
