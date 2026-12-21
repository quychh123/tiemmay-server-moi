import React, { useCallback, useMemo, useState } from "react";
import { GlassPressable as Pressable, GlassSegmented, StaggerRise } from "@/components/liquid-glass";
import { CountUp } from "@/components/dashboard-android";
import { Animated, Dimensions, Easing, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { ErrorBoundary } from "@/components/error-boundary";
import { PeriodBar, ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { ScreenContainer, useBottomInset } from "@/components/screen-container";
import { contentBottomPadding } from "@/lib/floating-nav";
import { SquircleIcon, type SquircleIconName } from "@/components/squircle-icon";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore, useStoreData } from "@/lib/store-provider";
import { cachedSummary, periodCacheKey } from "@/lib/summary-cache";
import { DEMO_MOTION } from "@/lib/motion";
import {
  computeCashbookSummary,
  formatDisplayDate,
  formatVnd,
  summarizeTransactionsHub,
  type OrderStatus,
  type TransactionsHubOrderRow,
} from "@/shared/money-engine";

// Demo Android 5.0 (15/12, anh chốt): tông kính tối + vàng cho điện thoại/
// màn hẹp; Windows màn rộng giữ Sáng Coban qua useColors() như cũ.
const DEMO = {
  gold: "#F4F7FA",
  gold2: "#9DC5E3",
  text: "#F4F7FA",
  muted: "#A9B4BE",
  card: "rgba(255,255,255,0.06)",
  line: "rgba(255,255,255,0.12)",
  dark: "#FFFFFF",
  green: "#8FD3A6",
  red: "#E8948A",
};

// Windows Vitrea redo W2 (15/12): áo kính demo Windows chỉ cho nhánh rộng
// (>=860, Bán hàng >=900) — nền gần đen, thẻ kính .055-.09 bo 20-24, viền
// .14, lens pill, tiền/badge màu, CTA vàng. Phone/màn hẹp giữ nguyên:
const AVATAR_TONES = {
  green: { bg: "rgba(143,211,166,0.11)", fg: "#8FD3A6" },
  gold: { bg: "rgba(157,197,227,0.12)", fg: "#9DC5E3" },
  red: { bg: "rgba(251,113,133,0.11)", fg: "#E8948A" },
  violet: { bg: "rgba(157,197,227,0.12)", fg: "#9DC5E3" },
  orange: { bg: "rgba(251,146,60,0.12)", fg: "#F0A93B" },
} as const;

// Thanh Số dư quỹ gradient demo (gold -> green): không thêm native module
// gradient (luật OTA 14/12) nên vẽ 16 đoạn màu nội suy, cắt theo % thật.
function GradientBar({ pct, height = 8 }: { pct: number; height?: number }) {
  const clamped = Math.max(0, Math.min(100, pct));
  // Fix lag 18/12: scaleX transform native driver (gốc trái), thời
  // lượng DEMO_MOTION.progressMs thống nhất — trước đây width % JS
  // driver 1000ms+delay250, layout 16 đoạn màu từng frame mỗi đổi kỳ.
  const anim = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    const t = Animated.timing(anim, { toValue: clamped / 100, duration: DEMO_MOTION.progressMs, delay: DEMO_MOTION.progressDelayMs, easing: Easing.bezier(...DEMO_MOTION.easeOut), useNativeDriver: true });
    t.start();
    return () => t.stop();
  }, [anim, clamped]);
  const from = [49, 87, 213];
  const to = [110, 231, 183];
  return (
    <View style={{ height, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
      <Animated.View style={{ width: "100%", height, flexDirection: "row", transform: [{ scaleX: anim }], transformOrigin: "left center" } as any}>
        {Array.from({ length: 16 }, (_, i) => {
          const t = i / 15;
          const c = from.map((v, k) => Math.round(v + (to[k] - v) * t));
          return <View key={i} style={{ flex: 1, backgroundColor: `rgb(${c[0]},${c[1]},${c[2]})` }} />;
        })}
      </Animated.View>
    </View>
  );
}

const STATUS_LABEL: Record<OrderStatus, string> = {
  paid: "Đã thu đủ",
  partial: "Còn nợ",
  cancelled: "Đã hủy",
  refunded: "Đã hoàn đủ",
};

// Màn Giao dịch: Windows màn rộng áp nguyên demo tổng hợp mới 14/12
// (2 thẻ số đếm thật + KPI đơn/Sổ quỹ + bảng đơn). Số lấy từ
// summarizeTransactionsHub/computeCashbookSummary — cùng lõi Đơn hàng/Sổ
// quỹ, không công thức demo. Android/màn hẹp giữ hub hiện tại. Component
// đọc store tách riêng + ErrorBoundary để lỗi dữ liệu không trắng cả màn
// (bài học 12/12 màn Giao dịch trắng trên Android thật).
function TransactionsRefreshButton() {
  const baseColors = useColors();
  const { width } = useWindowDimensions();
  const colors = baseColors;
  const { syncing, refreshState } = useStoreData();
  return (
    <RefreshLatestButton
      color={colors.foreground}
      borderColor={colors.border}
      backgroundColor={colors.surface}
      syncing={syncing}
      onNativeRefresh={refreshState}
    />
  );
}

function TransactionsCashButton() {
  const baseColors = useColors();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const colors = baseColors;
  const router = useRouter();
  const { setManualCashAddRequested } = useStoreData();
  return (
    <Pressable
      testID="transactions-create-cash"
      onPress={() => {
        setManualCashAddRequested(true);
        router.navigate("/(tabs)/cashbook");
      }}
      style={[styles.actionBtn, isWide && styles.actionBtnWide, { backgroundColor: colors.selectedBg, borderWidth: 1, borderColor: colors.selectedBorder }]}
    >
      <Text style={[styles.actionBtnText, { color: isWide ? "#FFFFFF" : colors.primary }]}>+ Thu / Chi sổ quỹ</Text>
    </Pressable>
  );
}

/** Lọc danh sách Giao dịch theo ô tìm + chip thu/nợ (chip chỉ màn điện
 *  thoại, hành vi cũ). Phạm vi kỳ/mọi kỳ do summarizeTransactionsHub quyết
 *  (allPeriods khi đang tìm) — hàm này không lọc kỳ nữa. Một implementation
 *  duy nhất, component dùng chính nó. */
export function filterTransactionsHubRows(
  rows: readonly TransactionsHubOrderRow[],
  search: string,
  payFilter: "all" | "paid" | "debt",
  phone: boolean,
): TransactionsHubOrderRow[] {
  const q = search.trim().toLowerCase();
  return rows.filter((r) => {
    if (phone && payFilter === "paid" && r.debt > 0) return false;
    if (phone && payFilter === "debt" && r.debt <= 0) return false;
    return !q || `${r.ref} ${r.customerName} ${r.customerPhone} ${r.content}`.toLowerCase().includes(q);
  });
}

function TransactionsHubSummary({ showCashbook, phone = false }: { showCashbook: boolean; phone?: boolean }) {
  // Stagger demo chạy khi màn active (tab mount ẩn từ đầu).
  const [staggerActive, setStaggerActive] = useState(false);
  useFocusEffect(useCallback(() => {
    // Windows rong: stagger tat (enabled=false) — khong setState rerender
    // ca man moi lan doi tab (sua lag 16/12). Dien thoai giu nguyen.
    if (Platform.OS === "web" && Dimensions.get("window").width >= 700) return;
    setStaggerActive(true);
    // Fix lag 18/12: khong tat khi blur — tat = rerender man an +
    // stagger replay moi lan quay lai tab. Chi bat 1 lan dau.
  }, []));
  const baseColors = useColors();
  const { width } = useWindowDimensions();
  const isWide = !phone && width >= 860;
  const colors = baseColors;
  const router = useRouter();
  const { dataset, period, cashbookMode } = useStore();
  const [search, setSearch] = useState("");
  const [payFilter, setPayFilter] = useState<"all" | "paid" | "debt">("all");

  // 20/12 (anh lệnh tìm Giao dịch qua mọi kỳ): ô tìm có nội dung → hub lấy
  // đơn mọi kỳ rồi mới lọc tìm/chip; query trống → hub theo kỳ y hệt cũ.
  // KPI đơn tính trên `rows` đang hiển thị nên khi tìm là tổng kết quả tìm
  // kiếm; số Sổ quỹ (cashSummary/cashCount) giữ theo kỳ, nhãn kỳ giữ đúng.
  const searching = search.trim().length > 0;
  const hub = useMemo(
    () =>
      dataset
        ? cachedSummary(dataset, `hub:${periodCacheKey(period)}:${cashbookMode}:${searching ? "all" : "period"}`, () =>
          summarizeTransactionsHub(dataset.orders, dataset.tickets, dataset.cash, period, cashbookMode, { allPeriods: searching }),
        )
        : null,
    [cashbookMode, dataset, period, searching],
  );
  const cashSummary = useMemo(
    () =>
      dataset && showCashbook
        ? cachedSummary(dataset, `cashbook:${periodCacheKey(period)}:${cashbookMode}`, () =>
          computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, period, cashbookMode),
        )
        : null,
    [cashbookMode, dataset, period, showCashbook],
  );
  const rows = useMemo(
    () => filterTransactionsHubRows(hub?.rows ?? [], search, payFilter, phone),
    [hub, payFilter, phone, search],
  );
  const kpi = useMemo(
    () => ({
      total: rows.reduce((s, r) => s + r.total, 0),
      paid: rows.reduce((s, r) => s + r.paid, 0),
      debt: rows.reduce((s, r) => s + r.debt, 0),
    }),
    [rows],
  );
  // V-2 17/12: so don/Tong don o hub phone la so theo ky + tim kiem +
  // chip loc (rows da loc) — nhan phai ghi ky + pham vi ngay canh so,
  // ca ADMIN (so don) lan SALES (Tong don). Cung cong thuc ky nhu
  // orders.tsx periodLabel.
  const periodLabel =
    period.month === "all"
      ? `Cả năm ${period.year}`
      : period.mode === "week" && period.weekStart && period.weekEnd
        ? `${formatDisplayDate(period.weekStart)} – ${formatDisplayDate(period.weekEnd)}`
        : `Tháng ${period.month}/${period.year}`;

  const kpiCard = (label: string, value: string, color: string, testID: string) => (
    <View
      key={label}
      style={[
        styles.kpiCard,
        isWide && styles.kpiCardWide,
        phone
          ? { backgroundColor: DEMO.card, borderColor: DEMO.line, borderRadius: 21 }
          : { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.kpiLabel, { color: phone ? DEMO.muted : colors.muted }]}>{label}</Text>
      <Text testID={testID} style={[styles.kpiVal, isWide && styles.kpiValWide, { color }]}>
        {value}
      </Text>
    </View>
  );

  // Demo Android 14/12: segment Đơn hàng/Sổ quỹ kèm số đếm, KPI 3 ô,
  // tìm + lọc thu, thẻ đơn. Sổ quỹ vẫn màn riêng ADMIN (bấm segment qua),
  // thu nợ qua màn Đơn hàng thật (một phần/đủ), không thu đủ một chạm.
  if (phone) {
    // Demo 5.0 Giao dịch: seg Đơn/Sổ quỹ lens (GlassSegmented sẵn có) ->
    // summary 2 thẻ thu/chi -> thẻ Số dư quỹ -> tìm/lọc -> thẻ giao dịch.
    // Thu/chi/số dư là số Sổ quỹ (computeCashbookSummary) nên chỉ ADMIN;
    // SALES summary = Đã thu/Còn nợ của đơn, không hiện số dư quỹ.
    const balancePct =
      cashSummary && cashSummary.openingBalance + cashSummary.thu > 0
        ? (cashSummary.endBalance / (cashSummary.openingBalance + cashSummary.thu)) * 100
        : 0;
    return (
      <>
        <StaggerRise active={staggerActive} index={1} testID="stagger-transactions-1">
        <GlassSegmented
          testID="transactions-segmented"
          changeDelayMs={160}
          value="orders"
          onChange={(key) => {
            if (key === "cashbook") router.navigate("/(tabs)/cashbook");
            if (key === "debt") router.navigate("/(tabs)/customers");
          }}
          options={[
            { key: "orders", label: "Đơn hàng", testID: "transactions-seg-orders" },
            ...(showCashbook ? [{ key: "cashbook", label: "Sổ quỹ", testID: "transactions-seg-cashbook" }] : []),
            { key: "debt", label: "Khách nợ", testID: "transactions-seg-debt" },
          ]}
        />
        </StaggerRise>

        <StaggerRise active={staggerActive} index={5} testID="stagger-transactions-5" style={[styles.searchCard, { backgroundColor: DEMO.card, borderColor: DEMO.line, borderRadius: 21, padding: 12 }]}>
          <TextInput
            testID="transactions-search"
            value={search}
            onChangeText={setSearch}
            placeholder="Tìm mã đơn, tên khách, sản phẩm..."
            placeholderTextColor="#8f9bb0"
            style={[styles.searchInput, { color: DEMO.text, borderColor: DEMO.line, backgroundColor: colors.surface, borderRadius: 17, height: 50, paddingHorizontal: 14 }]}
          />
          <View style={styles.payPillRow}>
            {(
              [
                { key: "all", label: "Tất cả" },
                { key: "paid", label: "Đã thu đủ" },
                { key: "debt", label: "Còn nợ" },
              ] as Array<{ key: "all" | "paid" | "debt"; label: string }>
            ).map((chip) => {
              const active = payFilter === chip.key;
              return (
                <Pressable
                  key={chip.key}
                  testID={`transactions-pay-${chip.key}`}
                  onPress={() => setPayFilter(chip.key)}
                  style={[
                    styles.payPill,
                    active
                      ? { backgroundColor: DEMO.gold, borderColor: DEMO.gold }
                      : { backgroundColor: colors.surface, borderColor: DEMO.line },
                  ]}
                >
                  <Text style={{ color: active ? "#0B0C0E" : DEMO.muted, fontSize: 12, fontWeight: "700" }}>
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </StaggerRise>

        <StaggerRise active={staggerActive} index={6} testID="stagger-transactions-6" style={[styles.demoGroupTitle, { flexDirection: "column", alignItems: "stretch", justifyContent: "flex-start", gap: 2 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <Text style={{ color: DEMO.text, fontSize: 17, fontWeight: "800" }}>Đơn hàng</Text>
            {showCashbook && cashSummary ? (
              <Text testID="transactions-phone-order-count" style={{ color: DEMO.muted, fontSize: 12 }}>{rows.length} đơn</Text>
            ) : (
              <Text testID="transactions-kpi-total" style={{ color: DEMO.muted, fontSize: 12 }}>
                Tổng đơn {formatVnd(kpi.total)}
              </Text>
            )}
          </View>
          <Text testID="transactions-scope-label" style={{ color: DEMO.muted, fontSize: 12 }}>
            {searching ? "Kết quả tìm kiếm · mọi kỳ" : `Theo kỳ và bộ lọc đang hiển thị · ${periodLabel}`}
          </Text>
        </StaggerRise>

        {rows.length === 0 ? (
          <Text style={[styles.empty, { color: DEMO.muted }]}>{searching ? "Không tìm thấy đơn nào khớp tìm kiếm." : "Chưa có đơn nào trong kỳ này."}</Text>
        ) : (
          rows.map((r, ri) => {
            const tone =
              r.debt > 0
                ? AVATAR_TONES.red
                : r.status === "cancelled"
                  ? AVATAR_TONES.violet
                  : r.status === "refunded"
                    ? AVATAR_TONES.orange
                    : AVATAR_TONES.green;
            const avatarIcon: SquircleIconName = r.debt > 0 ? "clock" : r.status === "cancelled" ? "x" : r.status === "refunded" ? "update" : "check";
            return (
              <StaggerRise active={staggerActive} key={r.key} index={7 + Math.min(ri, 8)} testID={`stagger-transactions-order-${ri}`} style={[styles.orderCard, { backgroundColor: DEMO.card, borderColor: DEMO.line, borderRadius: 21, padding: 14 }]}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <SquircleIcon name={avatarIcon} size={44} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={2} style={{ color: DEMO.text, fontSize: 14, fontWeight: "800" }}>
                      {r.customerName || "Khách lẻ"}
                    </Text>
                    <Text numberOfLines={2} style={{ color: DEMO.muted, fontSize: 12, marginTop: 2 }}>
                      {r.ref} · {r.content}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={{ color: r.debt > 0 ? DEMO.text : DEMO.green, fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
                      +{formatVnd(r.paid)}
                    </Text>
                    <Text style={{ color: DEMO.muted, fontSize: 11, marginTop: 2 }}>
                      {r.debt > 0 ? `Tổng ${formatVnd(r.total)}` : STATUS_LABEL[r.status]}
                    </Text>
                  </View>
                </View>
                <View style={styles.hubTop}>
                  {r.debt > 0 ? (
                    <Text style={[styles.debtBadge, { color: DEMO.red, backgroundColor: AVATAR_TONES.red.bg, borderColor: "transparent" }]}>
                      Nợ {formatVnd(r.debt)}
                    </Text>
                  ) : (
                    <Text style={[styles.debtBadge, { color: DEMO.green, backgroundColor: AVATAR_TONES.green.bg, borderColor: "transparent" }]}>
                      Đã thu đủ
                    </Text>
                  )}
                  {r.debt > 0 ? (
                    <Pressable
                      testID={`transactions-collect-${r.ref}`}
                      onPress={() => router.navigate("/(tabs)/orders")}
                      style={[styles.collectBtn, { backgroundColor: DEMO.gold, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 }]}
                    >
                      <Text style={[styles.collectBtnText, { color: "#0B0C0E" }]}>+ Thu</Text>
                    </Pressable>
                  ) : (
                    <Text style={{ color: DEMO.muted, fontSize: 12 }}>Hoàn tất</Text>
                  )}
                </View>
              </StaggerRise>
            );
          })
        )}
      </>
    );
  }

  return (
    <>
      <View style={styles.hubGrid}>
        <Pressable
          testID="transactions-open-orders"
          onPress={() => router.navigate("/(tabs)/orders")}
          style={[styles.hubCard, isWide && styles.hubCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <View style={styles.hubTop}>
            <Text style={[styles.hubTitle, isWide && styles.hubTitleWide, { color: colors.foreground }]}>Mở Đơn hàng</Text>
            <Text style={[styles.openBadge, { color: colors.primary, backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}>
              Đang mở
            </Text>
          </View>
          <Text testID="transactions-order-count" style={[styles.hubCount, isWide && styles.hubCountWide, { color: colors.primary }]}>
            {searching ? rows.length : hub?.orderCount ?? 0} đơn
          </Text>
          <Text style={[styles.hubText, { color: colors.muted }]}>Phụ kiện, dịch vụ, điện thoại và phiếu tiếp nhận</Text>
        </Pressable>
        {showCashbook ? (
          <Pressable
            testID="transactions-open-cashbook"
            onPress={() => router.navigate("/(tabs)/cashbook")}
            style={[styles.hubCard, isWide && styles.hubCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text style={[styles.hubTitle, isWide && styles.hubTitleWide, { color: colors.foreground }]}>Mở Sổ quỹ</Text>
            <Text testID="transactions-cash-count" style={[styles.hubCount, isWide && styles.hubCountWide, { color: colors.success }]}>
              {hub?.cashCount ?? 0} dòng
            </Text>
            <Text style={[styles.hubText, { color: colors.muted }]}>Thu, chi, hoàn tiền và hai chế độ ngày lọc</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.kpiRow}>
        {kpiCard(searching ? "Tổng giá trị đơn (kết quả tìm kiếm · mọi kỳ)" : "Tổng giá trị đơn (kỳ lọc)", formatVnd(kpi.total), colors.foreground, "transactions-kpi-total")}
        {kpiCard(searching ? "Đã thu (kết quả tìm kiếm · mọi kỳ)" : "Đã thu (kỳ lọc)", formatVnd(kpi.paid), colors.success, "transactions-kpi-paid")}
        {kpiCard(searching ? "Còn nợ (kết quả tìm kiếm · mọi kỳ)" : "Còn nợ (kỳ lọc)", formatVnd(kpi.debt), colors.error, "transactions-kpi-debt")}
      </View>

      {showCashbook && cashSummary ? (
        <View style={styles.kpiRow}>
          {kpiCard("Thu gộp sổ quỹ (kỳ lọc)", formatVnd(cashSummary.thu), colors.success, "transactions-cash-thu")}
          {kpiCard("Chi + hoàn sổ quỹ", formatVnd(cashSummary.chiCash), colors.error, "transactions-cash-chi")}
          {kpiCard("Chi tiền lẻ", formatVnd(cashSummary.chiTienLe), colors.error, "transactions-chi-tien-le")}
          {kpiCard(cashbookMode === "collect" ? "Cuối kỳ (két thật)" : "Cuối kỳ theo ngày gốc", formatVnd(cashSummary.endBalance), colors.foreground, "transactions-cash-end")}
        </View>
      ) : null}

      <View style={[styles.searchCard, isWide && styles.searchCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <TextInput
          testID="transactions-search"
          value={search}
          onChangeText={setSearch}
          placeholder="Tìm theo mã đơn, khách hàng, nội dung..."
          placeholderTextColor={colors.muted}
          style={[styles.searchInput, isWide && styles.searchInputWide, { color: colors.foreground, borderColor: colors.border, backgroundColor: isWide ? colors.background : colors.surface }]}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ width: "100%" }} contentContainerStyle={isWide ? { flexGrow: 1, width: "100%" } : { flexGrow: 1 }}>
        <View style={[styles.tableCard, isWide && styles.tableCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.tableHead, isWide && styles.tableHeadWide, { backgroundColor: colors.surface2 }]}>
            <Text style={[styles.th, isWide && styles.thWide, styles.colRef, { color: colors.muted }]}>ĐƠN HÀNG</Text>
            <Text style={[styles.th, isWide && styles.thWide, styles.colCustomer, { color: colors.muted }]}>KHÁCH HÀNG</Text>
            <Text style={[styles.th, isWide && styles.thWide, styles.colContent, isWide && styles.colContentWide, { color: colors.muted }]}>NỘI DUNG</Text>
            <Text style={[styles.th, isWide && styles.thWide, styles.colMoney, { color: colors.muted }]}>TỔNG ĐƠN</Text>
            <Text style={[styles.th, isWide && styles.thWide, styles.colMoney, { color: colors.muted }]}>ĐÃ THU</Text>
            <Text style={[styles.th, isWide && styles.thWide, styles.colMoney, { color: colors.muted }]}>CÒN NỢ</Text>
            <Text style={[styles.th, isWide && styles.thWide, styles.colAction, { color: colors.muted }]}>THAO TÁC</Text>
          </View>
          {rows.length === 0 ? (
            <Text style={[styles.empty, { color: colors.muted }]}>{searching ? "Không tìm thấy đơn nào khớp tìm kiếm." : "Chưa có đơn nào trong kỳ này."}</Text>
          ) : (
            rows.map((r) => (
              <View key={r.key} style={[styles.tableRow, isWide && styles.tableRowWide, { borderTopColor: colors.border }]}>
                <View style={styles.colRef}>
                  <Text style={[styles.cellStrong, { color: colors.foreground }]}>{r.ref}</Text>
                  <Text style={[styles.cellSub, { color: colors.muted }]}>{formatDisplayDate(r.originYmd)}</Text>
                </View>
                <View style={styles.colCustomer}>
                  <Text style={[styles.cellStrong, { color: colors.foreground }]}>{r.customerName || "Khách lẻ"}</Text>
                  {r.customerPhone ? <Text style={[styles.cellSub, { color: colors.muted }]}>{r.customerPhone}</Text> : null}
                </View>
                <Text numberOfLines={2} style={[styles.cell, styles.colContent, isWide && styles.colContentWide, { color: colors.foreground }]}>
                  {r.content}
                </Text>
                <Text style={[styles.cellMoney, isWide && styles.cellWide, styles.colMoney, { color: colors.foreground }]}>{formatVnd(r.total)}</Text>
                <Text style={[styles.cellMoney, isWide && styles.cellWide, styles.colMoney, { color: colors.success }]}>{formatVnd(r.paid)}</Text>
                <Text style={[styles.cellMoney, isWide && styles.cellWide, styles.colMoney, { color: r.debt > 0 ? colors.error : colors.muted }]}>
                  {formatVnd(r.debt)}
                </Text>
                <View style={styles.colAction}>
                  {r.debt > 0 ? (
                    <Pressable
                      testID={`transactions-collect-${r.ref}`}
                      onPress={() => router.navigate("/(tabs)/orders")}
                      style={[styles.smallBtn, isWide && styles.smallBtnWide, { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}
                    >
                      <Text style={[styles.smallBtnText, { color: isWide ? "#FFFFFF" : colors.primary }]}>Thu</Text>
                    </Pressable>
                  ) : (
                    <Text style={[styles.doneText, { color: colors.success }]}>Hoàn tất</Text>
                  )}
                  <Text style={[styles.cellSub, { color: colors.muted }]}>{STATUS_LABEL[r.status]}</Text>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </>
  );
}

export default function TransactionsScreen() {
  // Stagger demo chạy khi màn active (tab mount ẩn từ đầu).
  const [staggerActive, setStaggerActive] = useState(false);
  useFocusEffect(useCallback(() => {
    // Windows rong: stagger tat (enabled=false) — khong setState rerender
    // ca man moi lan doi tab (sua lag 16/12). Dien thoai giu nguyen.
    if (Platform.OS === "web" && Dimensions.get("window").width >= 700) return;
    setStaggerActive(true);
    // Fix lag 18/12: khong tat khi blur — tat = rerender man an +
    // stagger replay moi lan quay lai tab. Chi bat 1 lan dau.
  }, []));
  const baseColors = useColors();
  const bottomInset = useBottomInset();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const showCashbook = roleLoaded && isAdmin;
  const isWindows = Platform.OS === "web" && width >= 700;
  const isWide = width >= 860;
  const colors = baseColors;

  return (
    <ScreenContainer edges={["left", "right"]}>
      <ErrorBoundary fallback={null}>
        <ToastBanner />
      </ErrorBoundary>
      <ScrollView
        style={isWide ? styles.scrollWide : { flex: 1, marginBottom: contentBottomPadding(bottomInset) - 12 }}
        contentContainerStyle={[
          styles.container,
          isWindows && styles.containerWindows,
          isWide && styles.containerWide,
          !isWindows && { paddingHorizontal: 16, paddingTop: 4 },
          // Fix 15/12: padding đáy theo insets.bottom thật, vượt đỉnh nav nổi.
          !isWide && { paddingBottom: 16 },
        ]}
      >
        {/* Dọn sót cũ Android 14/12: điện thoại theo demo Giao dịch
            (segment Đơn/Sổ ngay đầu màn) — bỏ tiêu đề cũ + nút Cập
            nhật/+ Tạo đơn/+ Thu Chi rải ở đây (+ Tạo đơn = tab Bán
            nhanh, thu/chi = nút trong Sổ quỹ, Cập nhật ở Hệ thống).
            Windows giữ hàng cũ. */}
        {isWindows ? (
        <View style={styles.headerRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.titleWindows, isWide && styles.pageTitleWide, { color: colors.foreground }]}>Giao dịch</Text>
            <Text style={[styles.subtitle, isWide && styles.subtitleWide, { color: colors.muted }]}>Đơn hàng và dòng tiền trong cùng một khu vực</Text>
          </View>
          <ErrorBoundary fallback={null}>
            <TransactionsRefreshButton />
          </ErrorBoundary>
          <Pressable testID="transactions-create-order" onPress={() => router.navigate("/(tabs)/sales")} style={[styles.actionBtn, isWide && styles.actionBtnWide, { backgroundColor: isWide ? colors.accent2 : colors.primary }]}>
            <Text style={[styles.actionBtnText, isWide && { color: colors.onAccent }]}>+ Tạo đơn</Text>
          </Pressable>
          {showCashbook ? (
            <ErrorBoundary fallback={null}>
              <TransactionsCashButton />
            </ErrorBoundary>
          ) : null}
        </View>
        ) : (
          <StaggerRise active={staggerActive} index={0} testID="stagger-transactions-0">
            <Text style={styles.demoH1}>Giao dịch</Text>
            <Text style={styles.demoSub}>Đơn hàng · Sổ quỹ · Khách nợ</Text>
          </StaggerRise>
        )}

        {isWindows ? (
          <ErrorBoundary fallback={null}>
            <PeriodBar />
          </ErrorBoundary>
        ) : null}

        <ErrorBoundary fallback={null}>
          <TransactionsHubSummary showCashbook={showCashbook} phone={!isWindows} />
        </ErrorBoundary>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, gap: 10 },
  containerWindows: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 48, gap: 12 },
  containerWide: { paddingHorizontal: 4, paddingTop: 2, gap: 16 },
  // Windows Vitrea W2: chỉ gắn khi isWide (phone không chạm).
  scrollWide: { backgroundColor: "transparent" },
  pageTitleWide: { fontSize: 34, lineHeight: 38, letterSpacing: -0.5, fontWeight: "800" },
  chipWide: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: 999 },
  chipTextWide: { fontSize: 13, fontWeight: "700" },
  searchBoxWide: { height: 48, borderRadius: 999, paddingHorizontal: 16 },
  cardWide: { borderRadius: 22, padding: 20 },
  badgeWide: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  primaryBtnWide: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11, flexShrink: 0 },
  subtitleWide: { fontSize: 13, marginTop: 6 },
  actionBtnWide: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11 },
  hubCardWide: { borderRadius: 22, paddingHorizontal: 22, paddingVertical: 20, minHeight: 128, justifyContent: "space-between" },
  hubTitleWide: { fontSize: 16 },
  hubCountWide: { fontSize: 28 },
  kpiCardWide: { borderRadius: 22, paddingHorizontal: 18, paddingVertical: 16 },
  kpiValWide: { fontSize: 22 },
  searchCardWide: { borderRadius: 22, padding: 14 },
  searchInputWide: { borderRadius: 999, height: 48, paddingHorizontal: 16 },
  tableCardWide: { borderRadius: 22, minWidth: 0, width: "100%" },
  colContentWide: { flex: 1, minWidth: 120, flexBasis: 0 },
  tableHeadWide: { paddingHorizontal: 20, paddingVertical: 14 },
  tableRowWide: { paddingHorizontal: 20, paddingVertical: 15 },
  thWide: { letterSpacing: 0.6 },
  cellWide: { fontSize: 14 },
  smallBtnWide: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  headerRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 },
  title: { fontSize: 17, fontWeight: "900" },
  titleWindows: { fontSize: 17, fontWeight: "800" },
  subtitle: { fontSize: 12, marginTop: 2 },
  actionBtn: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10 },
  actionBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  hubGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  hubCard: { flex: 1, minWidth: 260, borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 15, gap: 4 },
  hubTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  hubTitle: { fontSize: 14, fontWeight: "800" },
  openBadge: { fontSize: 10, fontWeight: "800", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, borderWidth: 1, overflow: "hidden" },
  hubCount: { fontSize: 19, fontWeight: "800", fontVariant: ["tabular-nums"] },
  hubText: { fontSize: 12 },
  kpiRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  kpiCard: { flex: 1, minWidth: 100, borderWidth: 1, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 12 },
  kpiLabel: { fontSize: 12, fontWeight: "600" },
  kpiVal: { fontSize: 14, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  searchCard: { borderWidth: 1, borderRadius: 16, padding: 12 },
  searchInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13 },
  tableCard: { flex: 1, minWidth: 860, borderWidth: 1, borderRadius: 16, overflow: "hidden" },
  tableHead: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10 },
  tableRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1 },
  th: { fontSize: 10.5, fontWeight: "800", textTransform: "uppercase" },
  cell: { fontSize: 13 },
  cellStrong: { fontSize: 13, fontWeight: "700" },
  cellSub: { fontSize: 11, marginTop: 2 },
  cellMoney: { fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  empty: { fontSize: 13, padding: 16 },
  colRef: { width: 110 },
  colCustomer: { width: 150 },
  colContent: { flex: 1, minWidth: 180 },
  colMoney: { width: 110 },
  colAction: { width: 90, alignItems: "flex-start", gap: 3 },
  smallBtn: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  smallBtnText: { fontSize: 12, fontWeight: "700" },
  doneText: { fontSize: 12, fontWeight: "700" },
  seg: { flexDirection: "row", padding: 4, borderRadius: 14, gap: 4 },
  segBtn: { flex: 1, minHeight: 38, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  segBtnActive: { shadowColor: "#0F172A", shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 0 },
  segText: { fontSize: 12.5, fontWeight: "700" },
  kpiRowPhone: { flexDirection: "row", gap: 8 },
  payPillRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  payPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  orderCard: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 13, gap: 8 },
  debtBadge: { fontSize: 11, fontWeight: "800", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, borderWidth: 1, overflow: "hidden", fontVariant: ["tabular-nums"] },
  collectBtn: { borderRadius: 9, paddingHorizontal: 10, paddingVertical: 5 },
  collectBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  // Demo Android 5.0 điện thoại (15/12).
  demoEyebrow: { fontSize: 11, letterSpacing: 1.8, color: "#9DC5E3", fontWeight: "800", textTransform: "uppercase" },
  demoH1: { color: "#F4F7FA", fontSize: 27, lineHeight: 30, letterSpacing: -0.8, fontWeight: "800", marginTop: 5 },
  demoSub: { color: "#A9B4BE", fontSize: 13, marginTop: 3 },
  demoSummaryRow: { flexDirection: "row", gap: 11 },
  demoSummaryCard: { flex: 1, borderWidth: 1, borderRadius: 21, padding: 15 },
  demoSummaryLabel: { fontSize: 13, fontWeight: "700" },
  demoSummaryVal: { fontSize: 20, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  demoSummarySub: { fontSize: 13, marginTop: 2 },
  demoBalanceCard: { borderWidth: 1, borderRadius: 24, padding: 16, gap: 10 },
  demoBalanceVal: { color: "#F4F7FA", fontSize: 32, fontWeight: "900", letterSpacing: -1, fontVariant: ["tabular-nums"] },
  demoPill: { fontSize: 11, fontWeight: "800", paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, borderWidth: 1, overflow: "hidden" },
  demoGroupTitle: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4, paddingHorizontal: 2 },
  demoAvatar: { width: 44, height: 44, borderRadius: 15, alignItems: "center", justifyContent: "center" },
});
