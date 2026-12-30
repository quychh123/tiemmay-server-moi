import { useFocusEffect, useRouter } from "expo-router";
import { GlassPressable as Pressable, StaggerRise as Rise } from "@/components/liquid-glass";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { PeriodBar, ToastBanner } from "@/components/period-bar";
import { GlassSegmented } from "@/components/liquid-glass";
import { useStore } from "@/lib/store-provider";
import { OBSIDIAN, obsidianMicro } from "@/lib/obsidian";
import { collectedProgress, last7ChartBuckets } from "@/lib/dashboard-liquid-glass";
import { contentBottomPadding } from "@/lib/floating-nav";
import { useBottomInset } from "@/components/screen-container";
import { SquircleIcon, type SquircleIconName } from "@/components/squircle-icon";
import { useShowCost } from "@/lib/counter-mode";
import { useThemeContextOptional } from "@/lib/theme-context";
import type {
  CashbookSummary,
  DashboardSummary,
  OperatingFlowSummary,
} from "@/shared/money-engine";
import { buildDebtTaskRows, formatVnd, formatVndRoundedDisplay, lowStockCount, todayYmd, weeksOfMonth } from "@/shared/money-engine";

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
  bg: "#F1F2F5",
  panel: "#FFFFFF",
  panel2: "#FFFFFF",
  line: "rgba(110,155,200,0.45)",
  text: "#0A0B0F",
  muted: "#5F646E",
  accent: OBSIDIAN.glow,
  gold2: OBSIDIAN.tertiary,
  good: "#14663F",
  goodText: "#14663F",
  danger: "#C2493E",
  dangerText: "#C2493E",
  blue: OBSIDIAN.blueText,
  blueText: OBSIDIAN.blueText,
  violet: OBSIDIAN.blueText,
  violetText: OBSIDIAN.blueText,
  warn: "#8A5A00",
};

const glassShadow = {
  shadowColor: "#1F3A5F",
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.12,
  shadowRadius: 10,
  elevation: 2,
} as const;

/**
 * Số KPI/hero: hiện số thật NGAY (fix lag 18/12 — bỏ countup).
 * Trước đây đếm 950ms bằng setState từng frame (useNativeDriver:false)
 * x5 số chồng lên stagger/progress lúc mở Trang chủ; đổi kỳ đã nhảy
 * thẳng từ 1208 nhưng lần đầu vẫn giật. Anh chốt hiệu ứng mượt nhẹ:
 * số thật hiện ngay, lens/progress transform là chuyển động chính.
 */
export function CountUp({
  value,
  format,
  style,
  testID,
}: {
  value: number;
  format: (n: number) => string;
  reducedMotion?: boolean;
  style?: React.ComponentProps<typeof Text>["style"];
  testID?: string;
}) {
  return (
    <Text testID={testID} style={style} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.68}>
      {format(value)}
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
                  ? { backgroundColor: OBSIDIAN.blue, borderColor: OBSIDIAN.blue, shadowOpacity: 0, elevation: 0 }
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
  // Fix lag 18/12: các phép lọc/tổng theo dataset memo hóa — đổi kỳ
  // (period đổi) không tính lại nợ/bán chạy/đơn hôm nay vì chúng không
  // phụ thuộc kỳ; trước đây chạy lại mỗi render Trang chủ.
  const debtRows = useMemo(
    () => (dataset ? buildDebtTaskRows(dataset.orders, dataset.tickets, dataset.cash) : []),
    [dataset],
  );
  const waitingTickets = useMemo(
    () => (dataset?.tickets ?? []).filter((t) => t.status === "sua_xong"),
    [dataset],
  );
  const repairingCount = useMemo(
    () => (dataset?.tickets ?? []).filter((t) => !["da_tra", "cancelled", "sua_xong"].includes(t.status)).length,
    [dataset],
  );
  // Ton kho sap het khoi phuc theo demo anh duyet 23/12 (khac lenh xoa
  // 15/12): cung dinh nghia lowStockCount + loc phu kien/linh kien nhu
  // Ban nhanh/Kho de so lien man khop.
  const lowStock = useMemo(
    () => lowStockCount((dataset?.products ?? []).filter((pr) => pr.kind === "phu_kien" || pr.kind === "linh_kien")),
    [dataset],
  );
  const bestSellers = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; amount: number }>();
    for (const o of dataset?.orders ?? []) {
      if (o.status === "cancelled") continue;
      for (const it of o.items ?? []) {
        const cur = map.get(it.name) ?? { name: it.name, qty: 0, amount: 0 };
        cur.qty += it.qty ?? 1; cur.amount += (it.price ?? 0) * (it.qty ?? 1); map.set(it.name, cur);
      }
    }
    return [...map.values()].sort((a, b) => b.qty - a.qty).slice(0, 3);
  }, [dataset]);
  // Fix 15/12: Đã thu = tiền giữ RÒNG (cashCollectedNet, đã trừ hoàn),
  // không phải thu gộp chưa trừ hoàn — khớp Windows + Sổ quỹ.
  const progress = dash ? collectedProgress(dash.cashCollectedNet, dash.realizedRevenue) : null;
  const progressPct = progress
    ? `${progress.percent % 1 === 0 ? progress.percent.toFixed(0) : progress.percent.toFixed(1).replace(".", ",")}%`
    : "0%";


  // Actions 4+4 thẻ màu như demo; nhãn/route thật của app (Việc cần làm +
  // Tìm toàn cục đã có ở header khung Android nên không dựng trùng).
  const actions: Array<{
    label: string;
    icon: SquircleIconName;
    cardBg: string;
    route: string;
    badge?: number;
  }> = [
    { label: "Bán nhanh", icon: "bolt", cardBg: C.panel, route: "/(tabs)/sales" },
    { label: "Tạo phiếu", icon: "wrench", cardBg: C.panel, route: "/(tabs)/repairs?tao=1" },
    { label: "Khách nợ", icon: "people", cardBg: C.panel, route: "/(tabs)/customers", badge: debtRows.length },
    { label: "Đối soát kỳ", icon: "check", cardBg: C.panel, route: "/(tabs)/cashbook?doisoat=1" },
  ];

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
            progressBackgroundColor="#FFFFFF"
            tintColor={C.accent}
          />
        }
      >
        {/* Thẻ Kỳ dữ liệu chung ở khung Android (seg Tháng/Tuần lens). */}
        <Rise active={staggerActive} index={0} reducedMotion={reducedMotion}>
          <Text style={styles.h1}>Tổng quan</Text>
          <Text style={styles.headerSub}>Xin chào anh · {period.month === "all" ? `Cả năm ${period.year}` : period.mode === "week" ? "Tuần đang chọn" : `Tháng ${period.month}/${period.year}`}</Text>
          {/* Glow DUY NHAT dau Dashboard (Obsidian 10%): duong glacier
              #4F86B0 + cham trang, khong glow noi khac tren man nay. */}
          <Svg testID="dashboard-glow-line" width="100%" height={12} viewBox="0 0 380 12" preserveAspectRatio="none" style={{ marginTop: 6 }}>
            <Path d="M2,9 C90,2 190,11 270,5 L378,7" fill="none" stroke="#4F86B0" strokeWidth={2} strokeLinecap="round" />
            <Circle cx={270} cy={5} r={3.5} fill="#FFFFFF" stroke="#4F86B0" strokeWidth={1} />
          </Svg>
          <View style={{ marginTop: 12 }}>
            <GlassSegmented
              blur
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
            <Pressable testID="dashboard-period-open" accessibilityRole="button" accessibilityLabel="Đổi kỳ dữ liệu" onPress={() => setPeriodOpen((v) => !v)} style={{ alignSelf: "flex-end", minHeight: 48, justifyContent: "center", paddingHorizontal: 4 }}>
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
            {/* Taper stack demo 23/12, thu tu anh duyet: 1 Da thu that
                -> 2 Loi nhuan thuc hien -> Con no (chi phieu/dien thoai,
                an han khi khong no) -> 3 Phieu dang sua -> 4 Ton kho
                sap het -> 5 Viec can lam. Inset +10/bac, overlap -5,
                2 the duoi opacity .93/.88, shadow yeu dan. */}
            <Rise active={staggerActive} index={2} reducedMotion={reducedMotion}>
              <View>
                <View testID="liquid-hero" style={[styles.taperCard, styles.taper0]}>
                  <View style={styles.heroHeadRow}>
                    <Text style={styles.heroLabel} numberOfLines={1}>1 · Đã thu thật</Text>
                    <Text style={[styles.chip, styles.chipMint]} numberOfLines={1}>Tiền đã về tiệm</Text>
                  </View>
                  <CountUp value={dash.cashCollectedNet} format={formatVndRoundedDisplay} reducedMotion={reducedMotion} style={styles.heroValue} />
                  <Text style={styles.cardMeta}>{progressPct} doanh thu · Số dư quỹ {formatVndRoundedDisplay(cashbook.allTimeBalance)} · ≈100đ</Text>
                </View>
                {showCost ? (
                  <View testID="dashboard-profit" style={[styles.taperCard, styles.taper1]}>
                    <View style={styles.heroHeadRow}>
                      <Text style={styles.heroLabel} numberOfLines={1}>2 · Lợi nhuận thực hiện</Text>
                      <Text style={styles.chip} numberOfLines={1}>Chỉ ADMIN</Text>
                    </View>
                    <CountUp value={dash.grossProfit} format={formatVndRoundedDisplay} reducedMotion={reducedMotion} style={styles.midValue} />
                    <Text style={styles.cardMeta}>Doanh thu thực hiện {formatVndRoundedDisplay(dash.realizedRevenue)} · chưa trừ chi vận hành · ≈100đ</Text>
                    <Text testID="dashboard-net-profit" style={styles.cardMeta}>Chi vận hành {formatVndRoundedDisplay(dash.expenses)} · Lãi ròng sau chi {formatVndRoundedDisplay(dash.netProfit)}</Text>
                  </View>
                ) : null}
                {dash.debtTotal > 0 ? (
                  <View testID="dashboard-debt" style={[styles.taperCard, showCost ? styles.taper2 : styles.taper1]}>
                    <View style={styles.heroHeadRow}>
                      <Text style={styles.heroLabel} numberOfLines={1}>Còn nợ</Text>
                      <Text style={[styles.chip, styles.chipAmber]} numberOfLines={1}>{debtRows.length} khoản</Text>
                    </View>
                    <CountUp value={dash.debtTotal} format={formatVndRoundedDisplay} reducedMotion={reducedMotion} style={styles.debtValue} />
                    <Text style={styles.cardMeta}>Chỉ phiếu / điện thoại · ≈100đ, chi tiết ở Khách nợ</Text>
                  </View>
                ) : null}
              </View>
            </Rise>

            <View style={styles.grid2}>
              <Rise active={staggerActive} index={3} reducedMotion={reducedMotion} style={styles.kpiWrap}>
                <Pressable testID="dashboard-kpi-repairs" accessibilityRole="button" accessibilityLabel="Phiếu đang sửa" onPress={() => router.navigate("/(tabs)/repairs" as never)} style={styles.kpiCard}>
                  <SquircleIcon name="wrench" size={30} />
                  <Text style={[styles.kpiLabel, { marginTop: 6 }]} numberOfLines={1}>3 · Phiếu đang sửa</Text>
                  <Text style={styles.kpiValue}>{repairingCount} <Text style={styles.kpiUnit}>phiếu</Text></Text>
                  <Text style={styles.kpiSub} numberOfLines={1}>{waitingTicketCount ? `${waitingTicketCount} máy xong chờ lấy` : "Chưa máy nào chờ lấy"}</Text>
                </Pressable>
              </Rise>
              <Rise active={staggerActive} index={4} reducedMotion={reducedMotion} style={styles.kpiWrap}>
                <Pressable testID="dashboard-kpi-lowstock" accessibilityRole="button" accessibilityLabel="Tồn kho sắp hết" onPress={() => router.navigate("/(tabs)/inventory" as never)} style={styles.kpiCard}>
                  <SquircleIcon name="box" size={30} />
                  <Text style={[styles.kpiLabel, { marginTop: 6 }]} numberOfLines={1}>4 · Tồn kho sắp hết</Text>
                  <Text style={styles.kpiValue}>{lowStock} <Text style={styles.kpiUnit}>món</Text></Text>
                  <Text style={styles.kpiSub} numberOfLines={1}>{lowStock ? "Cần nhập thêm" : "Không món nào sắp hết"}</Text>
                </Pressable>
              </Rise>
            </View>

            <Rise active={staggerActive} index={5} reducedMotion={reducedMotion}>
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>5 · Việc cần làm</Text>
                {waitingTickets.length === 0 && debtRows.length === 0 && lowStock === 0 ? (
                  <Text style={[styles.emptyText, { marginTop: 8 }]}>Không có việc nào đang chờ.</Text>
                ) : (
                  <>
                    {waitingTickets.slice(0, 3).map((t) => (
                      <Pressable key={t.id} accessibilityRole="button" onPress={() => router.navigate("/(tabs)/repairs")} style={styles.taskRow}>
                        <SquircleIcon name="check" size={36} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.taskText} numberOfLines={1}>Phiếu sửa xong chờ trả máy · {t.customerName}</Text>
                          <Text style={styles.taskMeta} numberOfLines={1}>{t.model} · chưa thu thì chưa tính nợ</Text>
                        </View>
                        <Text style={styles.taskAmt}>{formatVnd(t.price)}</Text>
                        <Text style={styles.chev}>›</Text>
                      </Pressable>
                    ))}
                    {debtRows.slice(0, 3).map((r) => (
                      <Pressable key={r.id} accessibilityRole="button" onPress={() => router.navigate("/(tabs)/customers")} style={styles.taskRow}>
                        <SquircleIcon name="people" size={36} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.taskText} numberOfLines={1}>Thu nợ {r.customerName}</Text>
                          <Text style={styles.taskMeta} numberOfLines={1}>Chỉ phiếu tiếp nhận / bán điện thoại</Text>
                        </View>
                        <Text style={styles.taskAmt}>{formatVnd(r.amount)}</Text>
                        <Text style={styles.chev}>›</Text>
                      </Pressable>
                    ))}
                    {lowStock > 0 ? (
                      <Pressable accessibilityRole="button" onPress={() => router.navigate("/(tabs)/inventory" as never)} style={styles.taskRow}>
                        <SquircleIcon name="box" size={36} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.taskText} numberOfLines={1}>Nhập thêm {lowStock} món sắp hết</Text>
                          <Text style={styles.taskMeta} numberOfLines={1}>Xem trong Kho</Text>
                        </View>
                        <Text style={styles.chev}>›</Text>
                      </Pressable>
                    ) : null}
                  </>
                )}
              </View>
            </Rise>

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
                        { backgroundColor: a.cardBg, opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
                      ]}
                    >
                      <View style={styles.actionIcon}>
                        <SquircleIcon name={a.icon} size={44} />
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
  container: { paddingHorizontal: 14, paddingTop: 6, gap: 10, maxWidth: 520, width: "100%", alignSelf: "center" },
  centerBox: { paddingVertical: 60, alignItems: "center", gap: 10 },
  loadingText: { color: C.muted, fontSize: 14 },
  headRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  eyebrow: { ...obsidianMicro },
  h1: { color: C.text, fontSize: 26, lineHeight: 29, fontWeight: "800", letterSpacing: -0.5 },
  headerSub: { color: C.muted, fontSize: 13, marginTop: 3 },
  openPill: {
    flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4,
    backgroundColor: OBSIDIAN.chip, borderWidth: 1, borderColor: OBSIDIAN.rim,
    borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5,
  },
  openDot: { width: 7, height: 7, borderRadius: 999, backgroundColor: C.good },
  openPillText: { color: C.goodText, fontSize: 11, fontWeight: "600" },
  heroCard: {
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 16,
    ...glassShadow,
  },
  taperCard: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 14,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  taper0: { zIndex: 3, shadowColor: "#1F3A5F", shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.18, shadowRadius: 10, elevation: 3 },
  taper1: { zIndex: 2, marginTop: -5, marginHorizontal: 10, backgroundColor: "rgba(255,255,255,0.93)", shadowColor: "#1F3A5F", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.14, shadowRadius: 8, elevation: 2 },
  taper2: { zIndex: 1, marginTop: -5, marginHorizontal: 20, backgroundColor: "rgba(255,255,255,0.88)", shadowColor: "#1F3A5F", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.11, shadowRadius: 7, elevation: 1 },
  chip: { color: "#0A5FC2", backgroundColor: "#E4EFFD", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, fontSize: 11, fontWeight: "700", overflow: "hidden", flexShrink: 1 },
  chipMint: { color: "#14663F", backgroundColor: "#D9F2E4" },
  chipAmber: { color: "#8A5A00", backgroundColor: "#FBEED3" },
  cardMeta: { color: C.muted, fontSize: 12, lineHeight: 16, marginTop: 2 },
  midValue: { color: C.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.6, fontVariant: ["tabular-nums"], marginTop: 3 },
  debtValue: { color: C.text, fontSize: 21, fontWeight: "800", letterSpacing: -0.5, fontVariant: ["tabular-nums"], marginTop: 3 },
  sectionTitle: { color: C.text, fontSize: 17, fontWeight: "800", letterSpacing: -0.3, marginBottom: 4 },
  taskMeta: { color: C.muted, fontSize: 12.5, marginTop: 1 },
  chev: { color: "#A9ADB6", fontSize: 18, fontWeight: "600" },
  kpiUnit: { fontSize: 13, fontWeight: "700", color: C.muted },
  heroGradient: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  specular: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: "#FFFFFF",
  },
  heroHeadRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  heroLabel: { ...obsidianMicro, flexShrink: 1 },
  heroPill: {
    color: C.good,
    backgroundColor: OBSIDIAN.chip,
    borderWidth: 1,
    borderColor: OBSIDIAN.rim,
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
  ringNum: { color: C.text, fontSize: 36, fontWeight: "500", letterSpacing: -0.6, fontVariant: ["tabular-nums"] },
  ringSub: { color: C.muted, fontSize: 12, marginTop: 2 },
  heroActions: { flexDirection: "row", gap: 8, marginTop: 14 },
  heroBtn: {
    flex: 1, minHeight: 48, borderRadius: 999, borderWidth: 1, borderColor: OBSIDIAN.fchipRim,
    backgroundColor: "transparent", alignItems: "center", justifyContent: "center",
  },
  heroBtnPrimary: { backgroundColor: OBSIDIAN.cta, borderColor: "transparent" },
  heroBtnText: { color: OBSIDIAN.secondary, fontSize: 13, fontWeight: "600" },
  heroBtnPrimaryText: { color: OBSIDIAN.onCta, fontSize: 13, fontWeight: "600" },
  heroValue: {
    color: C.text, fontSize: 32, fontWeight: "800", letterSpacing: -1,
    fontVariant: ["tabular-nums"], marginTop: 4,
  },
  heroSub: { color: "#5F646E", fontSize: 13 },
  heroSubStrong: { color: "#FFFFFF", fontWeight: "800" },
  grid2: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  kpiWrap: { flexGrow: 1, flexBasis: "45%", minWidth: 0 },
  kpiCard: {
    backgroundColor: C.panel, borderWidth: 1, borderColor: C.line,
    borderRadius: 14, paddingVertical: 10, paddingHorizontal: 14, ...glassShadow,
  },
  kpiIcon: {
    width: 31, height: 31, borderRadius: 12, alignItems: "center", justifyContent: "center",
    marginBottom: 7,
  },
  kpiLabel: { ...obsidianMicro, lineHeight: 14 },
  kpiValue: {
    color: C.text, fontSize: 22, fontWeight: "800", letterSpacing: -0.5,
    fontVariant: ["tabular-nums"], marginTop: 2,
  },
  kpiSub: { color: C.muted, fontSize: 12, marginTop: 2 },
  card: {
    backgroundColor: C.panel, borderWidth: 1, borderColor: C.line,
    borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14, ...glassShadow,
  },
  cardHeadRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  cardTitle: { ...obsidianMicro, lineHeight: 14 },
  cardSub: { color: C.muted, fontSize: 12, marginTop: 4, marginBottom: 4 },
  chartBadge: {
    color: C.text, backgroundColor: OBSIDIAN.chip,
    borderWidth: 1, borderColor: OBSIDIAN.rim, borderRadius: 999,
    paddingHorizontal: 9, paddingVertical: 3, fontSize: 11, fontWeight: "600",
    overflow: "hidden", flexShrink: 1,
  },
  barChart: { flexDirection: "row", alignItems: "flex-end", gap: 8, height: 140, paddingTop: 8 },
  barCol: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 6, minWidth: 0 },
  barPill: {
    width: "100%", maxWidth: 24, borderRadius: 999, borderWidth: 1,
    backgroundColor: "#BBD6F7", borderColor: "transparent",
  },
  taskRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: OBSIDIAN.divider },
  taskText: { color: C.text, fontSize: 14.5, fontWeight: "600" },
  taskAmt: { color: C.text, fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] },
  daysRow: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 2, marginTop: 2 },
  dayLabel: { color: OBSIDIAN.tertiary, fontSize: 10, fontWeight: "500", letterSpacing: 0.8, textTransform: "uppercase" },
  actionsRow: { flexDirection: "row", gap: 12 },
  actionWrap: { flex: 1, minWidth: 0 },
  actionCard: {
    borderWidth: 1, borderColor: C.line, borderRadius: 18,
    paddingVertical: 12, paddingHorizontal: 4, alignItems: "center", gap: 6,
    ...glassShadow,
  },
  actionIcon: {
    width: 44, height: 44, alignItems: "center", justifyContent: "center",
  },
  actionBadge: {
    position: "absolute", top: -5, right: -18, minWidth: 17, height: 17, borderRadius: 999,
    backgroundColor: "#C2493E", alignItems: "center", justifyContent: "center", paddingHorizontal: 4,
  },
  actionBadgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "600" },
  actionLabel: { color: C.text, fontSize: 12, fontWeight: "600", textAlign: "center" },
  groupTitle: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    marginTop: 6, marginHorizontal: 2,
  },
  groupLink: { color: C.muted, fontSize: 12, fontWeight: "700" },
  list: { gap: 14 },
  itemCard: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: C.panel, borderWidth: 1, borderColor: C.line,
    borderRadius: 18, padding: 16, ...glassShadow,
  },
  avatar: {
    width: 48, height: 48, borderRadius: 14, backgroundColor: OBSIDIAN.tile, borderWidth: 1, borderColor: OBSIDIAN.rim, alignItems: "center", justifyContent: "center",
    flexShrink: 0,
  },
  emptyText: { color: C.muted, fontSize: 13 },
  txTitle: { color: C.text, fontSize: 15, fontWeight: "600", letterSpacing: -0.15 },
  txSub: { color: C.muted, fontSize: 12, marginTop: 2 },
  txAmt: { fontSize: 15, fontWeight: "500", fontVariant: ["tabular-nums"], flexShrink: 1, textAlign: "right" },
});
