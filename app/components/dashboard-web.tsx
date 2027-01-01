import { useFocusEffect, useRouter } from "expo-router";
import { GlassPressable as Pressable, StaggerRise } from "@/components/liquid-glass";
import React from "react";
import { ActivityIndicator, Animated, Easing, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { ToastBanner } from "@/components/period-bar";
import { useColors } from "@/hooks/use-colors";
import { useShowCost } from "@/lib/counter-mode";
import { useThemeContextOptional } from "@/lib/theme-context";
import { WIN_MOTION, WIN_RISE_MOTION } from "@/lib/motion";
import { buildDebtTaskRows, formatVnd, formatVndRoundedDisplay, lowStockItems, type DashboardSummary } from "@/shared/money-engine";
import { useStore } from "@/lib/store-provider";

export interface DashboardWebProps {
  dash: DashboardSummary | null;
  loading: boolean;
}

/** Rút gọn tiền cho donut/bar demo (10,1tr) — số đầy đủ ở thẻ chính. */
export function shortMoney(v: number): string {
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${(v / 1_000_000).toFixed(2).replace(".", ",").replace(/,?0+$/, "")}tr`;
  if (a >= 1_000) return `${Math.round(v / 1_000)}k`;
  return formatVnd(v);
}

/** Số đếm lên như demo V45; reduced-motion hiện số cuối ngay. */
function CountMoney({ value, active, reduced, style, testID }: { value: number; active: boolean; reduced: boolean; style?: any; testID?: string }) {
  const [shown, setShown] = React.useState(reduced ? value : 0);
  React.useEffect(() => {
    if (!active) return;
    if (reduced) { setShown(value); return; }
    const anim = new Animated.Value(0);
    const id = anim.addListener(({ value: t }) => setShown(Math.round(value * t)));
    const a = Animated.timing(anim, { toValue: 1, duration: WIN_MOTION.countMs, easing: Easing.bezier(...WIN_MOTION.easeLens), useNativeDriver: false });
    a.start();
    return () => { a.stop(); anim.removeListener(id); setShown(value); };
  }, [active, reduced, value]);
  return <Text testID={testID} style={style} numberOfLines={1} adjustsFontSizeToFit>{formatVndRoundedDisplay(shown)}</Text>;
}

/**
 * Dashboard Windows V45 (anh chốt áp 25/12): lưới tím Đã thu theo tháng làm việc /
 * xanh dương Lợi nhuận / xanh lá Phiếu / Việc cần làm / cam Còn nợ
 * donut / Tồn sắp hết / Reports. Số thật DashboardSummary + dataset,
 * tháng làm việc, lời tỷ lệ đã thu; không số/% mẫu demo.
 */
export function DashboardWeb({ dash, loading }: DashboardWebProps) {
  const colors = useColors();
  const router = useRouter();
  const { width, height: winH } = useWindowDimensions();
  const { dataset, period } = useStore();
  const showCost = useShowCost();
  const theme = useThemeContextOptional();
  const reducedMotion = theme?.reducedMotion ?? false;
  const money = (v: number | undefined) => formatVnd(v ?? 0);
  const chart = dash?.chart ?? [];
  const collectedPct = dash && dash.realizedRevenue > 0
    ? Math.min(100, Math.round((dash.cashCollectedNet / dash.realizedRevenue) * 1000) / 10)
    : 0;
  const tickets = dataset?.tickets ?? [];
  const openTickets = tickets.filter((t) => !["da_tra", "cancelled"].includes(t.status));
  const cntNew = tickets.filter((t) => ["nhan_may"].includes(t.status)).length;
  const cntFixing = tickets.filter((t) => ["dang_kiem_tra", "cho_linh_kien", "dang_sua"].includes(t.status)).length;
  const cntWaiting = tickets.filter((t) => t.status === "sua_xong").length;
  const debtRows = React.useMemo(
    () => (dataset ? buildDebtTaskRows(dataset.orders, dataset.tickets, dataset.cash) : []),
    [dataset],
  );
  const debtTicket = debtRows.filter((r) => r.kind === "ticket").reduce((s, r) => s + r.amount, 0);
  const debtOrder = Math.max(0, (dash?.debtTotal ?? 0) - debtTicket);
  const lowStock = React.useMemo(
    () => lowStockItems((dataset?.products ?? []).filter((p) => p.kind === "phu_kien" || p.kind === "linh_kien")),
    [dataset],
  );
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
  const linePts = chartCols.map((c, i) => ({
    x: chartCols.length <= 1 ? 260 : (i / (chartCols.length - 1)) * 520,
    y: 104 - (c.revenue / chartMax) * 78,
  }));
  // Đường cong mượt kiểu demo (Catmull-Rom -> Bezier), không gãy khúc.
  const smoothPath = linePts.length < 2
    ? (linePts[0] ? `M${linePts[0].x},${linePts[0].y}` : "")
    : linePts.reduce((d, p, i) => {
        if (i === 0) return `M${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        const p0 = linePts[Math.max(0, i - 2)], p1 = linePts[i - 1], p3 = linePts[Math.min(linePts.length - 1, i + 1)];
        const c1x = p1.x + (p.x - p0.x) / 6, c1y = p1.y + (p.y - p0.y) / 6;
        const c2x = p.x - (p3.x - p1.x) / 6, c2y = p.y - (p3.y - p1.y) / 6;
        return `${d} C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      }, "");
  const breakdown = dash?.revenueBreakdown;
  const srcMax = Math.max(1, breakdown?.device ?? 0, breakdown?.repair ?? 0, breakdown?.accessory ?? 0);
  const periodLabel = period.month === "all" ? `toàn năm ${period.year}` : `tháng ${period.month}/${period.year}`;

  const [riseActive, setRiseActive] = React.useState(false);
  useFocusEffect(React.useCallback(() => { setRiseActive(true); return () => setRiseActive(false); }, []));
  const chartProgress = React.useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  React.useEffect(() => {
    if (!riseActive) return;
    if (reducedMotion) { chartProgress.setValue(1); return; }
    chartProgress.setValue(0);
    const anim = Animated.timing(chartProgress, { toValue: 1, duration: WIN_MOTION.chartMs, easing: Easing.bezier(...WIN_MOTION.easeLens), useNativeDriver: false });
    anim.start();
    return () => anim.stop();
  }, [chartProgress, reducedMotion, riseActive]);

  const bar = (label: string, value: number, max: number, fill: string, track: string, textColor: string, valueText: string) => (
    <View key={label} style={styles.barRow}>
      <Text style={[styles.barLabel, { color: textColor }]} numberOfLines={1}>{label}</Text>
      <View style={[styles.barTrack, { backgroundColor: track }]}>
        <Animated.View style={[styles.barFill, { backgroundColor: fill, width: chartProgress.interpolate({ inputRange: [0, 1], outputRange: ["0%", `${max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0}%`] }) }]} />
      </View>
      <Text style={[styles.barValue, { color: textColor }]} numberOfLines={1}>{valueText}</Text>
    </View>
  );

  return (
    <View testID="windows-hero-dashboard" style={styles.root}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
        <ToastBanner />
        <View testID="windows-hero-title">
          <Text style={styles.sub}>Số liệu {periodLabel}</Text>
        </View>
        {loading && !dash ? (
          <View style={styles.loading}>
            <ActivityIndicator color="#A31D7E" />
            <Text style={{ color: "#A9ACB8", fontSize: 13 }}>Đang tải dữ liệu...</Text>
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <View testID="windows-hero-kpis" style={styles.row}>
              <StaggerRise index={0} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-kpi-0" style={{ flex: 5, minWidth: 340 }}>
                <View style={[styles.card, styles.cardPurple, { height: "100%" }]}>
                  <Text style={styles.cardTitleLight}>Đã thu theo tháng làm việc ›</Text>
                  <CountMoney testID="dashboard-cash-collected" value={dash?.cashCollectedNet ?? 0} active={riseActive} reduced={reducedMotion} style={styles.big} />
                  <Text style={styles.subPurple}>Theo tháng làm việc · ≈ làm tròn hiển thị</Text>
                  {chartCols.length ? (
                    <Svg viewBox="0 0 520 118" style={{ width: "100%", height: winH <= 960 ? 64 : 82, marginTop: 6 }} preserveAspectRatio="none">
                      <Defs><LinearGradient id="v45-g-purple" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.32} /><Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} /></LinearGradient></Defs>
                      <Path d={`${smoothPath} L520,118 L0,118 Z`} fill="url(#v45-g-purple)" />
                      <Path d={smoothPath} fill="none" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" />
                    </Svg>
                  ) : <Text style={styles.subPurple}>Chưa có dữ liệu biểu đồ trong kỳ.</Text>}
                  <View style={styles.axisRow}>{chartCols.map((c, i) => <Text key={i} style={styles.axisText} numberOfLines={1}>{c.label}</Text>)}</View>
                </View>
              </StaggerRise>
              <StaggerRise index={1} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-kpi-1" style={{ flex: 4, minWidth: 300 }}>
                <View style={[styles.card, styles.cardBlue, { height: "100%" }]}>
                  <Text style={[styles.cardTitleLight, { color: "#173A56" }]}>Lời theo tháng làm việc ›</Text>
                  {/* 30/12 anh chốt: Lời theo tháng làm việc = doanh thu theo tháng làm việc
                      − giá vốn (grossProfit), cùng định nghĩa Android, KHÔNG
                      trừ chi vận hành trong cùng nhãn. Chi + lời ròng hiện
                      nhãn riêng ở dưới. */}
                  {showCost
                    ? <CountMoney testID="dashboard-gross-profit" value={dash?.grossProfit ?? 0} active={riseActive} reduced={reducedMotion} style={[styles.big, { color: "#173A56" }]} />
                    : <Text testID="dashboard-gross-profit" style={[styles.big, { color: "#173A56" }]}>—</Text>}
                  <Text style={[styles.sub, { color: "#3D6486" }]}>Theo tỷ lệ tiền đã thu · chưa trừ chi vận hành</Text>
                  {showCost ? (
                    <Text testID="dashboard-net-profit" style={[styles.sub, { color: "#3D6486", marginTop: 2 }]}>
                      Chi vận hành {money(dash?.expenses)} · Lời ròng sau chi {money(dash?.netProfit)}
                    </Text>
                  ) : null}
                  <Text style={[styles.sub, { color: "#3D6486", marginTop: 10, fontWeight: "700" }]}>Doanh thu theo tháng làm việc theo nhóm</Text>
                  <View style={{ marginTop: 2, gap: 2 }}>
                    {bar("Điện thoại", breakdown?.device ?? 0, srcMax, "#173A56", "rgba(23,58,86,0.16)", "#173A56", money(breakdown?.device))}
                    {bar("Sửa chữa", breakdown?.repair ?? 0, srcMax, "#2F7FC4", "rgba(23,58,86,0.16)", "#173A56", money(breakdown?.repair))}
                    {bar("Phụ kiện", breakdown?.accessory ?? 0, srcMax, "#5B9BD5", "rgba(23,58,86,0.16)", "#173A56", money(breakdown?.accessory))}
                  </View>
                  <Text testID="dashboard-realized-revenue" style={[styles.sub, { color: "#3D6486", marginTop: 8 }]}>Doanh thu theo tháng làm việc {money(dash?.realizedRevenue)}</Text>
                  <Text testID="dashboard-realized-kpi" style={{ height: 0, opacity: 0 }}>{money(dash?.realizedRevenue)}</Text>
                </View>
              </StaggerRise>
              <StaggerRise index={2} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-kpi-2" style={{ flex: 3, minWidth: 260 }}>
                <View style={[styles.card, styles.cardGreen, { height: "100%" }]}>
                  <Text style={styles.cardTitleLight}>Phiếu đang sửa ›</Text>
                  <Text style={styles.big}>{openTickets.length} <Text style={{ fontSize: 14, fontWeight: "600", color: "#B9ECD2" }}>phiếu chưa trả máy</Text></Text>
                  <View style={{ marginTop: 10, gap: 2 }}>
                    {bar("Mới nhận", cntNew, Math.max(1, openTickets.length), "#F2760A", "rgba(255,255,255,0.16)", "#F5F5F7", String(cntNew))}
                    {bar("Đang sửa", cntFixing, Math.max(1, openTickets.length), "#F2B28A", "rgba(255,255,255,0.16)", "#F5F5F7", String(cntFixing))}
                    {bar("Chờ lấy", cntWaiting, Math.max(1, openTickets.length), "#7FE3B1", "rgba(255,255,255,0.16)", "#F5F5F7", String(cntWaiting))}
                  </View>
                  <Pressable accessibilityRole="button" onPress={() => router.navigate("/(tabs)/repairs" as never)} style={styles.lightBtn}>
                    <Text style={styles.lightBtnText}>Xem pipeline phiếu</Text>
                  </Pressable>
                </View>
              </StaggerRise>
            </View>

            <View style={styles.row}>
              <StaggerRise index={3} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-side" style={{ flex: 5, minWidth: 340 }}>
                <View style={[styles.card, { height: "100%" }]}>
                  <View style={styles.cardHead}>
                    <Text style={styles.cardTitle}>Việc cần làm ›</Text>
                    <Text style={styles.mutedSmall}>Tất cả {cntWaiting + debtRows.length + (lowStock.length ? 1 : 0)}</Text>
                  </View>
                  {cntWaiting === 0 && debtRows.length === 0 && lowStock.length === 0 ? (
                    <Text style={styles.empty}>Không có việc cần làm lúc này.</Text>
                  ) : (
                    <View>
                      {debtRows.slice(0, 2).map((r) => (
                        <Pressable key={r.id} accessibilityRole="button" onPress={() => router.navigate("/(tabs)/customers" as never)} style={styles.todoRow}>
                          <View style={[styles.todoAva, { backgroundColor: "#EC2C6D" }]}><Text style={styles.todoAvaText}>{(r.customerName || "?").slice(0, 1).toUpperCase()}</Text></View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.todoTitle} numberOfLines={1}>Thu nợ {r.customerName}</Text>
                            <Text style={styles.todoSub} numberOfLines={1}>Còn {money(r.amount)} · {r.sub}</Text>
                          </View>
                          <Text style={styles.todoBtn}>THU NỢ</Text>
                        </Pressable>
                      ))}
                      {tickets.filter((t) => t.status === "sua_xong").slice(0, 2).map((t) => (
                        <Pressable key={t.id} accessibilityRole="button" onPress={() => router.navigate("/(tabs)/repairs" as never)} style={styles.todoRow}>
                          <View style={[styles.todoAva, { backgroundColor: "#1D7A4F" }]}><Text style={styles.todoAvaText}>{(t.customerName || "?").slice(0, 1).toUpperCase()}</Text></View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.todoTitle} numberOfLines={1}>Gọi {t.customerName} lấy máy</Text>
                            <Text style={styles.todoSub} numberOfLines={1}>{t.model} · sửa xong chờ lấy</Text>
                          </View>
                          <Text style={styles.todoBtn}>XEM PHIẾU</Text>
                        </Pressable>
                      ))}
                      {lowStock[0] ? (
                        <Pressable accessibilityRole="button" onPress={() => router.navigate("/(tabs)/inventory" as never)} style={styles.todoRow}>
                          <View style={[styles.todoAva, { backgroundColor: "#F2760A" }]}><Text style={styles.todoAvaText}>!</Text></View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.todoTitle} numberOfLines={1}>Nhập thêm {lowStock[0].name}</Text>
                            <Text style={styles.todoSub} numberOfLines={1}>Trong kho chỉ còn {lowStock[0].qty}</Text>
                          </View>
                          <Text style={styles.todoBtn}>MỞ KHO</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  )}
                </View>
              </StaggerRise>
              <StaggerRise index={4} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-kpi-3" style={{ flex: 4, minWidth: 300 }}>
                <View style={[styles.card, styles.cardOrange, { height: "100%" }]}>
                  <Text style={[styles.cardTitleLight, { color: "#331C00" }]}>Còn nợ ›</Text>
                  <Text style={[styles.sub, { color: "#6B4200", fontWeight: "600" }]}>Điện thoại + phiếu sửa · nợ hiện tại</Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 18, marginTop: 10 }}>
                    <View style={{ width: 104, height: 104 }}>
                      <Svg viewBox="0 0 110 110" style={{ width: 104, height: 104 }}>
                        <Circle cx={55} cy={55} r={44} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth={15} />
                        <Circle cx={55} cy={55} r={44} fill="none" stroke="#FFFFFF" strokeWidth={15}
                          strokeDasharray={`${(dash?.debtTotal ?? 0) > 0 ? Math.round((debtOrder / (dash?.debtTotal ?? 1)) * 276) : 0} 276`}
                          transform="rotate(-90 55 55)" strokeLinecap="round" />
                      </Svg>
                      <View testID="dashboard-donut-center" pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ color: "#331C00", fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{shortMoney(dash?.debtTotal ?? 0)}</Text>
                        <Text style={{ color: "#6B4200", fontSize: 10, fontWeight: "600" }}>còn nợ</Text>
                      </View>
                    </View>
                    <View style={{ minWidth: 0, flex: 1 }}>
                      <Text style={[styles.mutedSmall, { color: "#6B4200" }]}>{shortMoney(dash?.debtTotal ?? 0)} còn nợ</Text>
                      <CountMoney testID="dashboard-debt" value={dash?.debtTotal ?? 0} active={riseActive} reduced={reducedMotion} style={[styles.big, { color: "#331C00", fontSize: 23 }]} />
                      <Text style={[styles.sub, { color: "#331C00", lineHeight: 20 }]}>■ Điện thoại {money(debtOrder)}{"\n"}■ Phiếu sửa {money(debtTicket)}</Text>
                      <Pressable accessibilityRole="button" onPress={() => router.navigate("/(tabs)/customers" as never)} style={[styles.lightBtn, { backgroundColor: "rgba(0,0,0,0.16)" }]}>
                        <Text style={[styles.lightBtnText, { color: "#331C00" }]}>Xem khách nợ</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              </StaggerRise>
              <StaggerRise index={5} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-col-6" style={{ flex: 3, minWidth: 260 }}>
                <View style={[styles.card, { height: "100%" }]}>
                  <View style={styles.cardHead}>
                    <Text style={styles.cardTitle}>Tồn kho sắp hết ›</Text>
                    <Text style={styles.pillPink}>{lowStock.length} món</Text>
                  </View>
                  {lowStock.length === 0 ? <Text style={styles.empty}>Không món nào sắp hết.</Text> : lowStock.slice(0, 4).map((p) => (
                    <View key={p.id} style={styles.stockRow}>
                      <Text style={styles.stockName} numberOfLines={1}>{p.name}</Text>
                      <Text style={p.qty <= 1 ? styles.pillPink : styles.pillAmber}>còn {p.qty}</Text>
                    </View>
                  ))}
                  <Pressable accessibilityRole="button" onPress={() => router.navigate("/(tabs)/inventory" as never)} style={styles.ghostBtn}>
                    <Text style={styles.ghostBtnText}>Mở kho hàng</Text>
                  </Pressable>
                </View>
              </StaggerRise>
            </View>

            <StaggerRise index={6} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-chart">
              <View style={styles.card}>
                <View style={styles.cardHead}>
                  <Text style={styles.cardTitle}>Báo cáo kỳ này ›</Text>
                  <Text testID="dashboard-chart-gross-total" style={styles.mutedSmall}>Thu gộp biểu đồ {money(chartCols.reduce((s, c) => s + c.revenue, 0))}</Text>
                </View>
                <View style={styles.kpiRow}>
                  {[
                    { label: "Tổng đã thu", value: money(dash?.cashCollectedNet), sub: "theo tháng làm việc" },
                    { label: "Số đơn", value: String(dash?.orderCount ?? 0), sub: "đơn + phiếu đã kết sổ" },
                    { label: "Trung bình / đơn", value: money((dash?.orderCount ?? 0) > 0 ? Math.round((dash?.cashCollectedNet ?? 0) / (dash?.orderCount ?? 1)) : 0), sub: "tổng thu ÷ số đơn" },
                    { label: "Tỷ lệ thu đủ", value: `${String(collectedPct).replace(".", ",")}%`, sub: "đã thu ÷ doanh thu tháng làm việc" },
                    { label: "Phiếu sửa", value: String(dash?.repairCount ?? 0), sub: "phiếu trong kỳ" },
                  ].map((k) => (
                    <View key={k.label} style={styles.kpi}>
                      <Text style={styles.mutedSmall}>{k.label}</Text>
                      <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit>{k.value}</Text>
                      <Text style={styles.mutedSmall}>{k.sub}</Text>
                    </View>
                  ))}
                </View>
                {chartCols.length === 0 ? <Text style={styles.empty}>Chưa có dữ liệu biểu đồ trong kỳ.</Text> : (
                  <View testID="dashboard-chart" style={{ flexDirection: "row", flexWrap: "wrap", gap: 22, marginTop: 10, alignItems: "flex-end" }}>
                    <View style={{ flexGrow: 1, flexBasis: 420, minWidth: 280 }}>
                      <Text style={styles.mutedSmall}>Đã thu theo ngày làm việc</Text>
                      <Svg viewBox="0 0 520 118" style={{ width: "100%", height: 92, marginTop: 4 }} preserveAspectRatio="none">
                        <Defs><LinearGradient id="v45-g-pink" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#EC2C6D" stopOpacity={0.42} /><Stop offset="1" stopColor="#EC2C6D" stopOpacity={0} /></LinearGradient></Defs>
                        <Path d={`${smoothPath} L520,118 L0,118 Z`} fill="url(#v45-g-pink)" />
                        <Path d={smoothPath} fill="none" stroke="#EC2C6D" strokeWidth={2.6} strokeLinecap="round" />
                      </Svg>
                      <View style={styles.axisRow}>{chartCols.map((c, i) => <Text key={i} style={styles.axisText} numberOfLines={1}>{c.label}</Text>)}</View>
                    </View>
                    <View style={{ minWidth: 300 }}>
                      <Text style={[styles.mutedSmall, { fontWeight: "700", marginBottom: 6 }]}>Doanh thu theo tháng làm việc theo nhóm</Text>
                    <View testID="windows-source-bars" style={{ flexDirection: "row", alignItems: "flex-end", gap: 16, minWidth: 300 }}>
                      {[
                        { label: "Điện thoại", value: breakdown?.device ?? 0, color: "#F2760A" },
                        { label: "Sửa chữa", value: breakdown?.repair ?? 0, color: "#EC2C6D" },
                        { label: "Phụ kiện", value: breakdown?.accessory ?? 0, color: "#60A5FA" },
                      ].map((b) => (
                        <View key={b.label} style={{ alignItems: "center", gap: 6, width: 92 }}>
                          <Text style={{ color: "#F5F5F7", fontSize: 12, fontWeight: "800", fontVariant: ["tabular-nums"] }} numberOfLines={1} adjustsFontSizeToFit>{money(b.value)}</Text>
                          <Animated.View style={{ width: 72, borderRadius: 9, backgroundColor: b.color, height: chartProgress.interpolate({ inputRange: [0, 1], outputRange: [4, b.value > 0 ? Math.max(10, Math.round((b.value / srcMax) * 84)) : 4] }) }} />
                          <Text style={styles.mutedSmall}>{b.label}</Text>
                        </View>
                      ))}
                    </View>
                    </View>
                  </View>
                )}
              </View>
            </StaggerRise>

            <View style={styles.row}>
              <StaggerRise index={7} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-col-7" style={{ flexGrow: 1, flexBasis: 280, minWidth: 260 }}>
                <View style={[styles.card, { height: "100%" }]}>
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
                        style={[styles.quickBtn, b.primary && { backgroundColor: "#A31D7E", borderColor: "#A31D7E" }]}>
                        <Text style={styles.quickBtnText}>{b.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </StaggerRise>
              <StaggerRise index={8} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-col-8" style={{ flexGrow: 1, flexBasis: 280, minWidth: 260 }}>
                <View style={[styles.card, { height: "100%" }]}>
                  <Text style={styles.cardTitle}>Món bán chạy</Text>
                  {bestSellers.length === 0 ? <Text style={styles.empty}>Chưa có món nào bán ra.</Text> : bestSellers.map((b) => (
                    <View key={b.name} style={styles.todoRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.todoTitle} numberOfLines={1}>{b.name}</Text>
                        <Text style={styles.todoSub}>{b.qty} món</Text>
                      </View>
                      <Text style={styles.todoAmt}>{money(b.amount)}</Text>
                    </View>
                  ))}
                </View>
              </StaggerRise>
              <StaggerRise index={9} active={riseActive} motion={WIN_RISE_MOTION} testID="dashboard-rise-col-9" style={{ flexGrow: 1, flexBasis: 280, minWidth: 260 }}>
                <View style={[styles.card, { height: "100%" }]}>
                  <Text style={styles.cardTitle}>Số dư quỹ</Text>
                  <Text testID="dashboard-cash-balance" style={[styles.kpiValue, { marginTop: 10 }]}>{money(dash?.cashBalance)}</Text>
                  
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

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0, backgroundColor: "transparent", overflow: "hidden" },
  scroll: { flex: 1, minHeight: 0 },
  container: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 96, gap: 12 },
  sub: { fontSize: 12.5, color: "#A9ACB8" },
  subPurple: { fontSize: 12.5, color: "#F3C6E6", marginTop: 2 },
  loading: { alignItems: "center", gap: 10, paddingVertical: 40 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  card: { borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 18, backgroundColor: "#1E1F27", padding: 16, shadowColor: "#000000", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.28, shadowRadius: 26 },
  cardPurple: { backgroundColor: "#6D1660", borderColor: "rgba(255,255,255,0.14)" },
  cardBlue: { backgroundColor: "#8FC3E8", borderColor: "rgba(255,255,255,0.3)" },
  cardGreen: { backgroundColor: "#123B2C", borderColor: "rgba(255,255,255,0.12)" },
  cardOrange: { backgroundColor: "#C96A0A", borderColor: "rgba(255,255,255,0.25)" },
  cardTitle: { fontSize: 13, fontWeight: "600", color: "#E9EAEF" },
  cardTitleLight: { fontSize: 13, fontWeight: "600", color: "#F5F5F7" },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  big: { fontSize: 27, fontWeight: "800", letterSpacing: -0.4, color: "#FFFFFF", marginTop: 6, fontVariant: ["tabular-nums"] },
  mutedSmall: { fontSize: 11.5, color: "#A9ACB8" },
  axisRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 2 },
  axisText: { fontSize: 11, color: "#7E8190" },
  barRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 5 },
  barLabel: { width: 86, fontSize: 12 },
  barTrack: { flex: 1, height: 7, borderRadius: 999, overflow: "hidden" },
  barFill: { height: 7, borderRadius: 999 },
  barValue: { minWidth: 92, textAlign: "right", fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  lightBtn: { alignSelf: "flex-start", marginTop: 10, backgroundColor: "rgba(255,255,255,0.16)", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  lightBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  ghostBtn: { alignSelf: "flex-start", marginTop: 10, backgroundColor: "rgba(255,255,255,0.09)", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  ghostBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  todoRow: { flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.08)" },
  todoAva: { width: 34, height: 34, borderRadius: 999, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  todoAvaText: { color: "#FFFFFF", fontWeight: "800", fontSize: 12 },
  todoTitle: { color: "#F5F5F7", fontSize: 13, fontWeight: "700" },
  todoSub: { color: "#A9ACB8", fontSize: 11.5, marginTop: 1 },
  todoBtn: { color: "#F5F5F7", backgroundColor: "rgba(255,255,255,0.09)", fontSize: 11, fontWeight: "700", borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5, overflow: "hidden" },
  todoAmt: { color: "#F5F5F7", fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] },
  stockRow: { flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 7.5, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.08)" },
  stockName: { flex: 1, minWidth: 0, color: "#F5F5F7", fontSize: 12.5 },
  pillPink: { backgroundColor: "rgba(236,44,109,0.18)", color: "#FF8FB4", fontSize: 11, fontWeight: "700", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2, overflow: "hidden" },
  pillAmber: { backgroundColor: "rgba(246,162,30,0.18)", color: "#FFC46B", fontSize: 11, fontWeight: "700", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2, overflow: "hidden" },
  empty: { fontSize: 12.5, paddingVertical: 14, color: "#A9ACB8" },
  kpiRow: { flexDirection: "row", flexWrap: "wrap", gap: 14, marginTop: 12 },
  kpi: { flexGrow: 1, flexBasis: 170, minWidth: 150 },
  kpiValue: { color: "#F5F5F7", fontSize: 21, fontWeight: "800", fontVariant: ["tabular-nums"], marginVertical: 2 },
  barChart: { flexDirection: "row", alignItems: "flex-end", gap: 12, paddingTop: 14, minHeight: 104 },
  barCol: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 7, minWidth: 0 },
  barStack: { width: "68%", maxWidth: 54, borderRadius: 9, overflow: "hidden" },
  legendRow: { flexDirection: "row", gap: 18, marginTop: 8 },
  quickBtn: { minHeight: 42, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "rgba(255,255,255,0.09)", alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  quickBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
});
