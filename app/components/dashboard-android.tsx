import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React, { useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Circle, Ellipse } from "react-native-svg";
import { ToastBanner } from "@/components/period-bar";
import {
  chartBarHeights,
  collectedProgress,
  ringFraction,
} from "@/lib/dashboard-liquid-glass";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { useShowCost } from "@/lib/counter-mode";
import type {
  CashbookSummary,
  DashboardSummary,
  LowStockItem,
  OperatingFlowSummary,
} from "@/shared/money-engine";
import {
  formatDisplayDate,
  formatVnd,
  LOW_STOCK_THRESHOLD,
  percentFromAmount,
} from "@/shared/money-engine";

// Dashboard Android Liquid Glass đầy đủ (Demo 8 anh chốt 22:21 14/12):
// nền tối mờ slate/xám/nâu, thẻ kính trong chữ trắng, viền sáng mỏng,
// bóng nhiều lớp, nhấn vàng, specular theo chạm. Chỉ đổi áo + nối số
// thật sẵn có (dash.chart, revenue/realizedRevenue); không đổi công
// thức tiền, quyền, route. Windows màn rộng giữ DashboardWeb.
const C = {
  bg: "#2F3742",
  panel: "rgba(255,255,255,0.13)",
  panel2: "rgba(255,255,255,0.09)",
  line: "rgba(255,255,255,0.34)",
  text: "#FFFFFF",
  muted: "rgba(255,255,255,0.72)",
  accent: "#FACC15",
  accent2: "#93C5FD",
  good: "#4ADE80",
  warn: "#FACC15",
  danger: "#FDA4AF",
  teal: "#5EEAD4",
  heroBg: "rgba(255,255,255,0.15)",
  heroBorder: "rgba(255,255,255,0.40)",
};

const glassShadow = {
  shadowColor: "#000000",
  shadowOffset: { width: 0, height: 14 },
  shadowOpacity: 0.34,
  shadowRadius: 24,
  elevation: 10,
} as const;

/** Vòng cảnh báo vàng: tỉ lệ từ mẫu số thật, không mẫu số thì vòng trống. */
function AlertRing({ count, total }: { count: number; total: number }) {
  const r = 15;
  const circumference = 2 * Math.PI * r;
  const fraction = ringFraction(count, total);
  return (
    <View style={styles.ringWrap}>
      <Svg width={38} height={38} viewBox="0 0 38 38">
        <Circle cx={19} cy={19} r={r} stroke="rgba(255,255,255,0.20)" strokeWidth={4} fill="none" />
        <Circle
          cx={19}
          cy={19}
          r={r}
          stroke="#FACC15"
          strokeWidth={4}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference * fraction} ${circumference}`}
          transform="rotate(-90 19 19)"
        />
      </Svg>
      <Text style={styles.ringNum}>{count}</Text>
    </View>
  );
}

export interface DashboardAndroidProps {
  dash: DashboardSummary | null;
  cashbook: CashbookSummary | null;
  totals: OperatingFlowSummary["totals"] | null;
  /** Món quản tồn sắp hết (đợt v2.0, thẻ "Món sắp hết") — tính ở index.tsx từ dataset.products. */
  lowStockItems: LowStockItem[];
  /** Phiếu đã sửa xong chờ trả máy (status sua_xong) + tổng phiếu chưa hủy — mẫu số vòng cảnh báo. */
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
  totals,
  lowStockItems,
  waitingTicketCount,
  totalTicketCount,
  loading,
  syncing,
  refreshState,
}: DashboardAndroidProps) {
  const router = useRouter();
  // Chế độ quầy: ô Giá vốn/Lãi ròng gate bằng showCost.
  const showCost = useShowCost();
  const ready = !loading && dash && cashbook;
  // Specular highlight chạy theo chạm trên hero (Demo 8), JS/RN sẵn có.
  const [specular, setSpecular] = useState({ x: 60, y: 0 });
  const progress = dash ? collectedProgress(dash.revenue, dash.realizedRevenue) : null;
  const bars = dash ? chartBarHeights(dash.chart) : [];
  const progressPct = progress
    ? `${progress.percent % 1 === 0 ? progress.percent.toFixed(0) : progress.percent.toFixed(1).replace(".", ",")}%`
    : "0%";

  // Demo Android 14/12: lưới 6 lối tắt (thêm Sổ quỹ + Sao lưu & TK).
  const shortcuts: Array<{
    label: string;
    icon: IconSymbolName;
    iconColor: string;
    iconBg: string;
    route: "/inventory" | "/customers" | "/(tabs)/sales" | "/(tabs)/repairs" | "/(tabs)/cashbook" | "/system";
  }> = [
    { label: "Kho hàng", icon: "shippingbox.fill", iconColor: "#FACC15", iconBg: "rgba(255,255,255,0.14)", route: "/inventory" },
    { label: "Khách nợ", icon: "person.2.fill", iconColor: "#FACC15", iconBg: "rgba(255,255,255,0.14)", route: "/customers" },
    { label: "Bán nhanh", icon: "cart.fill", iconColor: "#FACC15", iconBg: "rgba(255,255,255,0.14)", route: "/(tabs)/sales" },
    { label: "Sửa chữa", icon: "wrench.and.screwdriver.fill", iconColor: "#FACC15", iconBg: "rgba(255,255,255,0.14)", route: "/(tabs)/repairs" },
    { label: "Sổ quỹ", icon: "banknote.fill", iconColor: "#FACC15", iconBg: "rgba(255,255,255,0.14)", route: "/(tabs)/cashbook" },
    { label: "Sao lưu & TK", icon: "externaldrive.fill", iconColor: "#FACC15", iconBg: "rgba(255,255,255,0.14)", route: "/system" },
  ];

  return (
    <View style={styles.root}>
      {/* Nền tối mờ + đốm sáng/vòng cong mờ như ảnh mẫu Liquid Glass. */}
      <Svg style={styles.backdrop} viewBox="0 0 393 873" preserveAspectRatio="xMidYMid slice" pointerEvents="none">
        <Ellipse cx={40} cy={90} rx={230} ry={86} stroke="rgba(255,255,255,0.20)" strokeWidth={14} fill="none" transform="rotate(-24 40 90)" />
        <Ellipse cx={360} cy={360} rx={250} ry={96} stroke="rgba(217,180,120,0.20)" strokeWidth={10} fill="none" transform="rotate(28 360 360)" />
        <Ellipse cx={20} cy={680} rx={260} ry={106} stroke="rgba(255,255,255,0.14)" strokeWidth={16} fill="none" transform="rotate(-18 20 680)" />
        <Ellipse cx={370} cy={840} rx={230} ry={88} stroke="rgba(120,72,40,0.30)" strokeWidth={12} fill="none" transform="rotate(24 370 840)" />
      </Svg>
      <View style={[styles.orb, styles.orbTop]} pointerEvents="none" />
      <View style={[styles.orb, styles.orbBottom]} pointerEvents="none" />
      <ToastBanner />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={refreshState} tintColor={C.accent} />}
      >
        {/* Thẻ Kỳ dữ liệu chung ở khung Android (dọn sót cũ 14/12). */}

        {!ready ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={C.accent2} />
            <Text style={styles.loadingText}>Đang tính toán sổ cái...</Text>
          </View>
        ) : (
          <>
            {/* Hero Liquid Glass: doanh thu thực hiện + cột vàng tiền thu
                từng mốc (dash.chart thật) + pill đã thu/còn lại + 4 KPI. */}
            <View
              testID="liquid-hero"
              style={styles.heroCard}
              onTouchMove={(e) =>
                setSpecular({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY })
              }
            >
              <View
                pointerEvents="none"
                style={[styles.specular, { left: specular.x - 80, top: specular.y - 80 }]}
              />
              <View style={styles.heroHeadRow}>
                <Text style={styles.heroLabel}>DOANH THU THỰC HIỆN</Text>
                <Text style={styles.heroBadge}>
                  {dash.orderCount} đơn · {dash.repairCount} phiếu
                </Text>
              </View>
              <Text style={styles.heroValue}>{formatVnd(dash.realizedRevenue)}</Text>
              <View testID="liquid-chart" style={styles.chartRow}>
                {bars.map((b, i) => (
                  <View
                    key={`${b.label}-${i}`}
                    style={[styles.chartBar, { height: b.height, opacity: b.revenue > 0 ? 1 : 0.35 }]}
                  />
                ))}
              </View>
              <Text style={styles.chartCaption}>Cột vàng: tiền thu từng mốc trong kỳ</Text>
              <View testID="liquid-progress" style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${(progress?.fillRatio ?? 0) * 100}%` }]} />
                <Text style={styles.progressText}>
                  {dash.realizedRevenue > 0 ? `Đã thu ${progressPct}` : "Chưa có doanh thu thực hiện trong kỳ"}
                </Text>
                <Text style={styles.progressText}>Còn {formatVnd(progress?.remaining ?? 0)}</Text>
              </View>
              <View style={styles.grid2}>
                <View style={styles.heroTile}>
                  <View style={styles.kpiHead}>
                    <Text style={styles.flowLabel}>ĐÃ THU</Text>
                    <Text style={styles.kpiArrow}>↗</Text>
                  </View>
                  <Text style={[styles.heroTileVal, { color: C.good }]}>{formatVnd(dash.revenue)}</Text>
                  <Text style={styles.heroSub}>Tiền thu thật trong kỳ</Text>
                </View>
                <View style={styles.heroTile}>
                  <View style={styles.kpiHead}>
                    <Text style={styles.flowLabel}>{showCost ? "LÃI RÒNG" : "THU TIỀN MẶT"}</Text>
                    <Text style={styles.kpiArrow}>↗</Text>
                  </View>
                  <Text style={[styles.heroTileVal, { color: C.teal }]}>
                    {formatVnd(showCost ? dash.netProfit : dash.thuCash)}
                  </Text>
                  <Text style={styles.heroSub}>{showCost ? "Sau giá vốn" : "Tiền mặt trong kỳ"}</Text>
                </View>
                <View style={styles.heroTile}>
                  <View style={styles.kpiHead}>
                    <Text style={styles.flowLabel}>SỐ DƯ QUỸ</Text>
                    <Text style={styles.kpiArrow}>↗</Text>
                  </View>
                  <Text style={[styles.heroTileVal, { color: C.accent2 }]}>{formatVnd(dash.cashBalance)}</Text>
                  <Text style={styles.heroSub}>Đầu kỳ {formatVnd(cashbook.openingBalance)}</Text>
                </View>
                <View style={styles.heroTile}>
                  <View style={styles.kpiHead}>
                    <Text style={styles.flowLabel}>CÔNG NỢ CHƯA THU</Text>
                    <Text style={styles.kpiArrow}>↗</Text>
                  </View>
                  <Text style={[styles.heroTileVal, { color: dash.debtTotal > 0 ? C.danger : C.text }]}>
                    {formatVnd(dash.debtTotal)}
                  </Text>
                  <Text style={styles.heroSub}>Toàn thời gian</Text>
                </View>
              </View>
            </View>

            {/* Đi đến nghiệp vụ */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Đi nhanh</Text>
              <Text style={styles.sectionTag}>Chạm 1 lần</Text>
            </View>
            <View style={styles.hubGrid}>
              {shortcuts.map((s) => (
                <Pressable
                  key={s.label}
                  testID={`dashboard-shortcut-${s.label}`}
                  onPress={() => router.push(s.route)}
                  style={({ pressed }) => [styles.hubBtn, { opacity: pressed ? 0.82 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}
                >
                  <View style={[styles.hubIco, { backgroundColor: s.iconBg }]}>
                    <IconSymbol name={s.icon} size={18} color={s.iconColor} />
                  </View>
                  <Text style={styles.hubLbl} numberOfLines={1}>{s.label}</Text>
                </Pressable>
              ))}
            </View>

            {/* Hoạt động tài chính (Sổ quỹ, chế độ thu thật — cùng nguồn
                cashbook đã tính sẵn, không đổi chế độ). */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Hoạt động tài chính</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                {cashbook.reconciled ? (
                  <Text testID="recon-badge" style={{ color: C.good, fontSize: 10.5, fontWeight: "800" }}>
                    ✓ Khớp sổ cái
                  </Text>
                ) : null}
                <Text style={styles.sectionTag}>SỔ QUỸ</Text>
              </View>
            </View>
            <View style={styles.panel}>
              <View style={styles.finRow}>
                <View>
                  <Text style={styles.finLabel}>Đầu kỳ</Text>
                  <Text style={styles.finSub}>Số dư đầu kỳ</Text>
                </View>
                <Text style={styles.finValue}>{formatVnd(cashbook.openingBalance)}</Text>
              </View>
              <View style={styles.finRow}>
                <View>
                  <Text style={styles.finLabel}>Tổng thu</Text>
                  <Text style={styles.finSub}>Tiền đã ghi nhận</Text>
                </View>
                <Text style={[styles.finValue, { color: C.good }]}>+{formatVnd(cashbook.thu)}</Text>
              </View>
              <View style={styles.finRow}>
                <View>
                  <Text style={styles.finLabel}>Thu tiền mặt</Text>
                  <Text style={styles.finSub}>Tiền mặt trong kỳ</Text>
                </View>
                <Text style={[styles.finValue, { color: C.good }]}>+{formatVnd(cashbook.thuCash)}</Text>
              </View>
              <View style={styles.finRow}>
                <View>
                  <Text style={styles.finLabel}>Thu chuyển khoản</Text>
                  <Text style={styles.finSub}>Chuyển khoản trong kỳ</Text>
                </View>
                <Text style={[styles.finValue, { color: C.good }]}>+{formatVnd(cashbook.thuTransfer)}</Text>
              </View>
              <View style={styles.finRow}>
                <View>
                  <Text style={styles.finLabel}>Chi tiền / chuyển khoản</Text>
                  <Text style={styles.finSub}>Trong kỳ</Text>
                </View>
                <Text style={styles.finValue}>{formatVnd(cashbook.chiCash)}</Text>
              </View>
              <View style={[styles.finRow, styles.finRowLast]}>
                <View>
                  <Text style={styles.finLabel}>Cuối kỳ thực kết</Text>
                  <Text style={styles.finSub}>Đối soát số dư</Text>
                </View>
                <Text style={[styles.finValue, { color: C.good }]}>{formatVnd(cashbook.endBalance)}</Text>
              </View>
              {showCost ? (
                <View style={styles.finRow}>
                  <View>
                    <Text style={styles.finLabel}>Giá vốn</Text>
                    <Text style={styles.finSub}>Vốn hàng đã bán / sửa trong kỳ</Text>
                  </View>
                  <Text style={styles.finValue}>{formatVnd(dash.costOfGoods)}</Text>
                </View>
              ) : null}
              <View style={[styles.finRow, styles.finRowLast, { borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8 }]}>
                <View>
                  <Text style={styles.finLabel}>Đầu kỳ + Thu − Chi = Cuối kỳ</Text>
                  <Text style={styles.finSub}>Công thức đối soát</Text>
                </View>
                {showCost ? (
                  <Text style={[styles.finValue, { color: C.good }]}>Lãi ròng {formatVnd(cashbook.profitNet)}</Text>
                ) : null}
              </View>
            </View>

            {/* Cảnh báo Liquid Glass: vòng vàng theo mẫu số thật. */}
            <View style={styles.grid2}>
              <Pressable
                testID="liquid-alert-waiting"
                onPress={() => router.push("/(tabs)/repairs")}
                style={({ pressed }) => [styles.alertCard, { opacity: pressed ? 0.82 : 1 }]}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.alertTitle}>Phiếu chờ trả</Text>
                  <Text style={styles.alertSub}>Đã sửa xong · cần xử lý</Text>
                </View>
                <AlertRing count={waitingTicketCount} total={totalTicketCount} />
              </Pressable>
              <Pressable
                testID="liquid-alert-lowstock"
                onPress={() => router.push("/inventory")}
                style={({ pressed }) => [styles.alertCard, { opacity: pressed ? 0.82 : 1 }]}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.alertTitle}>Món sắp hết</Text>
                  <Text style={styles.alertSub}>Kiểm tra kho</Text>
                </View>
                <AlertRing count={totals?.lowStockCount ?? 0} total={dash.itemCount} />
              </Pressable>
            </View>

            {/* Doanh thu theo mảng kinh doanh (đợt v2.0, demo): tỉ lệ %
                doanh thu thực hiện theo nhóm Sửa chữa/Phụ kiện/Bán máy. */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Doanh thu theo mảng kinh doanh</Text>
              <Text style={styles.sectionTag}>DOANH THU THỰC HIỆN</Text>
            </View>
            <View style={styles.panel}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={styles.finLabel}>Doanh thu thực hiện</Text>
                <Text style={styles.finValue}>{formatVnd(dash.revenueBreakdown.total)}</Text>
              </View>
              <View style={styles.segBar}>
                {dash.revenueBreakdown.total > 0 ? (
                  <>
                    <View style={{ flex: dash.revenueBreakdown.repair, backgroundColor: C.accent }} />
                    <View style={{ flex: dash.revenueBreakdown.accessory, backgroundColor: C.good }} />
                    <View style={{ flex: dash.revenueBreakdown.device, backgroundColor: C.accent2 }} />
                  </>
                ) : (
                  <View style={{ flex: 1, backgroundColor: C.line }} />
                )}
              </View>
              {[
                { label: "Sửa chữa", color: C.accent, value: dash.revenueBreakdown.repair },
                { label: "Phụ kiện", color: C.good, value: dash.revenueBreakdown.accessory },
                { label: "Bán máy", color: C.accent2, value: dash.revenueBreakdown.device },
              ].map((g, idx) => (
                <View key={g.label} style={[styles.finRow, styles.segRow, idx === 2 && styles.finRowLast]}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <View style={[styles.segDot, { backgroundColor: g.color }]} />
                    <Text style={styles.finLabel}>{g.label}</Text>
                  </View>
                  <Text style={styles.finValue}>
                    {percentFromAmount(g.value, dash.revenueBreakdown.total)}% · {formatVnd(g.value)}
                  </Text>
                </View>
              ))}
            </View>

            {/* Tình trạng hàng hóa */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Tình trạng hàng hóa</Text>
              <Text style={styles.sectionTag}>THỐNG KÊ KHO</Text>
            </View>
            <View style={styles.grid2}>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>MÃ HÀNG QUẢN TỒN</Text>
                <Text style={styles.metricValue}>{dash.itemCount} mã</Text>
                <Text style={styles.metricSub}>Trong danh mục đang quản lý</Text>
              </View>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>MÃ HẾT TỒN</Text>
                <Text style={[styles.metricValue, { color: dash.outOfStockCount > 0 ? C.warn : C.text }]}>
                  {dash.outOfStockCount} mã
                </Text>
                <Text style={styles.metricSub}>Cần kiểm tra nhập hàng</Text>
              </View>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>SẮP HẾT HÀNG (≤{LOW_STOCK_THRESHOLD})</Text>
                <Text style={[styles.metricValue, { color: (totals?.lowStockCount ?? 0) > 0 ? C.warn : C.text }]}>
                  {totals?.lowStockCount ?? 0} mã
                </Text>
                <Text style={styles.metricSub}>Cần theo dõi</Text>
              </View>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>TIỀN HOÀN KỲ NÀY</Text>
                <Text style={styles.metricValue}>{formatVnd(totals?.refundedTotal ?? 0)}</Text>
                <Text style={styles.metricSub}>
                  {(totals?.refundedTotal ?? 0) > 0 ? "Phát sinh hoàn tiền" : "Không phát sinh"}
                </Text>
              </View>
            </View>

            {/* Món sắp hết (đợt v2.0, demo): tên + số lượng còn, bấm → Kho hàng. */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Món sắp hết hàng (Tồn ≤ {LOW_STOCK_THRESHOLD})</Text>
              <Pressable onPress={() => router.push("/inventory")}>
                <Text style={styles.sectionTag}>Mở kho</Text>
              </Pressable>
            </View>
            <View style={styles.panel}>
              {lowStockItems.length === 0 ? (
                <Text style={styles.emptyText}>Không có món sắp hết.</Text>
              ) : (
                lowStockItems.map((p, idx, arr) => (
                  <Pressable
                    key={p.id}
                    onPress={() => router.push("/inventory")}
                    style={[styles.txRow, idx === arr.length - 1 && styles.txRowLast]}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.txTitle} numberOfLines={1}>{p.name}</Text>
                      <Text style={styles.txSub}>Mã quản tồn · sắp hết hàng</Text>
                    </View>
                    <Text style={[styles.txAmt, { color: C.warn }]}>Còn {p.qty}</Text>
                  </Pressable>
                ))
              )}
            </View>

            {/* Hoạt động gần đây */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Hoạt động gần đây</Text>
              <Pressable onPress={() => router.push("/(tabs)/transactions")}>
                <Text style={styles.sectionTag}>MỞ SỔ QUỸ ›</Text>
              </Pressable>
            </View>
            <View style={styles.panel}>
              {dash.recentTransactions.length === 0 ? (
                <Text style={styles.emptyText}>Chưa có giao dịch nào trong kỳ.</Text>
              ) : (
                dash.recentTransactions.slice(0, 4).map((tx, idx, arr) => (
                  <View key={tx.id} style={[styles.txRow, idx === arr.length - 1 && styles.txRowLast]}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.txTitle} numberOfLines={1}>{tx.title}</Text>
                      <Text style={styles.txSub}>
                        {tx.person} · {formatDisplayDate(tx.dateYmd)} · {tx.statusLabel}
                      </Text>
                    </View>
                    <Text style={[styles.txAmt, { color: tx.amount > 0 ? C.good : C.muted }]}>
                      {tx.amount > 0 ? "+" : ""}{formatVnd(tx.amount)}
                    </Text>
                  </View>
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
  orb: { position: "absolute", borderRadius: 999 },
  orbTop: { width: 260, height: 260, top: -110, right: -70, backgroundColor: "rgba(217,180,120,0.16)" },
  orbBottom: { width: 300, height: 300, bottom: -140, left: -100, backgroundColor: "rgba(120,72,40,0.20)" },
  scroll: { flex: 1, backgroundColor: "transparent" },
  container: { padding: 10, paddingBottom: 132, gap: 7, maxWidth: 520, width: "100%", alignSelf: "center" },
  centerBox: { paddingVertical: 60, alignItems: "center", gap: 10 },
  loadingText: { color: C.muted, fontSize: 14 },
  heroCard: {
    backgroundColor: C.heroBg,
    borderWidth: 1,
    borderColor: C.heroBorder,
    borderRadius: 20,
    padding: 11,
    gap: 3,
    overflow: "hidden",
    ...glassShadow,
  },
  specular: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  heroLabel: { color: C.muted, fontSize: 10, fontWeight: "800", letterSpacing: 0.8, flexShrink: 1 },
  heroValue: { color: C.text, fontSize: 26, fontWeight: "900", letterSpacing: -0.7, fontVariant: ["tabular-nums"], marginVertical: 3 },
  heroSub: { color: C.muted, fontSize: 10 },
  chartRow: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: 22, marginTop: 1 },
  chartBar: { flex: 1, maxWidth: 7, alignSelf: "flex-end", borderRadius: 999, backgroundColor: "#F59E0B" },
  chartCaption: { color: C.muted, fontSize: 9, marginBottom: 4 },
  progressTrack: {
    height: 22,
    borderRadius: 999,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 11,
    backgroundColor: "rgba(255,255,255,0.10)",
    borderWidth: 1,
    borderColor: C.line,
    marginBottom: 6,
  },
  progressFill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: "rgba(34,197,94,0.55)", borderRadius: 999 },
  progressText: { color: C.text, fontSize: 10.5, fontWeight: "700" },
  kpiHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  kpiArrow: { color: C.accent, fontSize: 12, fontWeight: "900" },
  flowLabel: { color: C.muted, fontSize: 9, fontWeight: "800", letterSpacing: 0.5 },
  grid2: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  metricCard: {
    flexGrow: 1, flexBasis: "45%", flexShrink: 1, minWidth: 0,
    backgroundColor: C.panel, borderWidth: 1, borderColor: C.line,
    borderRadius: 17, padding: 10, gap: 3, minHeight: 76, ...glassShadow,
  },
  metricLabel: { color: C.muted, fontSize: 9, fontWeight: "800", letterSpacing: 0.7 },
  metricValue: { color: C.text, fontSize: 18, fontWeight: "900", letterSpacing: -0.7, fontVariant: ["tabular-nums"] },
  metricSub: { color: C.muted, fontSize: 9.5 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 3 },
  sectionTitle: { color: C.text, fontSize: 13, fontWeight: "800" },
  sectionTag: { color: C.accent, fontSize: 9.5, fontWeight: "800", letterSpacing: 0.4 },
  hubGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  hubBtn: {
    flexGrow: 1, flexBasis: "30%",
    backgroundColor: C.panel, borderWidth: 1, borderColor: C.line,
    borderRadius: 16, paddingVertical: 7, paddingHorizontal: 5,
    alignItems: "center", gap: 4, ...glassShadow,
  },
  hubIco: {
    width: 28, height: 28, borderRadius: 10, alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: C.line,
  },
  hubLbl: { color: C.text, fontSize: 11, fontWeight: "800", textAlign: "center" },
  heroHeadRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  heroBadge: {
    color: "#86EFAC",
    backgroundColor: "rgba(34,197,94,0.20)",
    borderWidth: 1,
    borderColor: "rgba(134,239,172,0.48)",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    fontSize: 10.5,
    fontWeight: "800",
    overflow: "hidden",
  },
  heroTile: {
    flexGrow: 1, flexBasis: "45%",
    backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line,
    borderRadius: 14, padding: 7, gap: 1,
  },
  heroTileVal: { fontSize: 14.5, fontWeight: "900", fontVariant: ["tabular-nums"] },
  panel: {
    backgroundColor: C.panel, borderWidth: 1, borderColor: C.line,
    borderRadius: 18, padding: 11, ...glassShadow,
  },
  alertCard: {
    flexGrow: 1, flexBasis: "45%", flexShrink: 1, minWidth: 0,
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: C.panel, borderWidth: 1, borderColor: C.line,
    borderRadius: 17, padding: 9, ...glassShadow,
  },
  alertTitle: { color: C.text, fontSize: 12.5, fontWeight: "800" },
  alertSub: { color: C.muted, fontSize: 10, marginTop: 2 },
  ringWrap: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  ringNum: { position: "absolute", color: C.accent, fontSize: 14, fontWeight: "900" },
  finRow: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.20)",
  },
  finRowLast: { borderBottomWidth: 0, paddingBottom: 0 },
  finLabel: { color: C.text, fontSize: 12, fontWeight: "700" },
  finSub: { color: C.muted, fontSize: 10, marginTop: 2 },
  finValue: { color: C.text, fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] },
  segBar: { flexDirection: "row", height: 10, borderRadius: 999, overflow: "hidden", marginTop: 10, backgroundColor: "rgba(255,255,255,0.16)" },
  segRow: { paddingTop: 8, paddingBottom: 8 },
  segDot: { width: 8, height: 8, borderRadius: 999 },
  emptyText: { color: C.muted, fontSize: 13, paddingVertical: 8 },
  txRow: {
    flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.20)",
  },
  txRowLast: { borderBottomWidth: 0, paddingBottom: 0 },
  txTitle: { color: C.text, fontSize: 12, fontWeight: "700" },
  txSub: { color: C.muted, fontSize: 10, marginTop: 2 },
  txAmt: { fontSize: 12.5, fontWeight: "800", fontVariant: ["tabular-nums"] },
});
