import React, { useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";
import { ErrorBoundary } from "@/components/error-boundary";
import { PeriodBar, ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore } from "@/lib/store-provider";
import {
  computeCashbookSummary,
  formatDisplayDate,
  formatVnd,
  summarizeTransactionsHub,
  type OrderStatus,
} from "@/shared/money-engine";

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
  const colors = useColors();
  const { syncing, refreshState } = useStore();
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
  const colors = useColors();
  const router = useRouter();
  const { setManualCashAddRequested } = useStore();
  return (
    <Pressable
      testID="transactions-create-cash"
      onPress={() => {
        setManualCashAddRequested(true);
        router.push("/(tabs)/cashbook");
      }}
      style={[styles.actionBtn, { backgroundColor: colors.selectedBg, borderWidth: 1, borderColor: colors.selectedBorder }]}
    >
      <Text style={[styles.actionBtnText, { color: colors.primary }]}>+ Thu / Chi sổ quỹ</Text>
    </Pressable>
  );
}

function TransactionsHubSummary({ showCashbook, phone = false }: { showCashbook: boolean; phone?: boolean }) {
  const colors = useColors();
  const router = useRouter();
  const { dataset, period, cashbookMode } = useStore();
  const [search, setSearch] = useState("");
  const [payFilter, setPayFilter] = useState<"all" | "paid" | "debt">("all");

  const hub = useMemo(
    () =>
      dataset
        ? summarizeTransactionsHub(dataset.orders, dataset.tickets, dataset.cash, period, cashbookMode)
        : null,
    [cashbookMode, dataset, period],
  );
  const cashSummary = useMemo(
    () =>
      dataset && showCashbook
        ? computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, period, cashbookMode)
        : null,
    [cashbookMode, dataset, period, showCashbook],
  );
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (hub?.rows ?? []).filter((r) => {
      if (phone && payFilter === "paid" && r.debt > 0) return false;
      if (phone && payFilter === "debt" && r.debt <= 0) return false;
      return !q || `${r.ref} ${r.customerName} ${r.customerPhone} ${r.content}`.toLowerCase().includes(q);
    });
  }, [hub, payFilter, phone, search]);
  const kpi = useMemo(
    () => ({
      total: rows.reduce((s, r) => s + r.total, 0),
      paid: rows.reduce((s, r) => s + r.paid, 0),
      debt: rows.reduce((s, r) => s + r.debt, 0),
    }),
    [rows],
  );

  const kpiCard = (label: string, value: string, color: string, testID: string) => (
    <View key={label} style={[styles.kpiCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.kpiLabel, { color: colors.muted }]}>{label}</Text>
      <Text testID={testID} style={[styles.kpiVal, { color }]}>
        {value}
      </Text>
    </View>
  );

  // Demo Android 14/12: segment Đơn hàng/Sổ quỹ kèm số đếm, KPI 3 ô,
  // tìm + lọc thu, thẻ đơn. Sổ quỹ vẫn màn riêng ADMIN (bấm segment qua),
  // thu nợ qua màn Đơn hàng thật (một phần/đủ), không thu đủ một chạm.
  if (phone) {
    return (
      <>
        <View style={[styles.seg, { backgroundColor: colors.surface2 }]}>
          <View style={[styles.segBtn, styles.segBtnActive, { backgroundColor: colors.surface }]}>
            <Text style={[styles.segText, { color: colors.primary }]}>
              Đơn hàng ({hub?.orderCount ?? 0})
            </Text>
          </View>
          {showCashbook ? (
            <Pressable
              testID="transactions-seg-cashbook"
              onPress={() => router.push("/(tabs)/cashbook")}
              style={styles.segBtn}
            >
              <Text style={[styles.segText, { color: colors.muted }]}>Sổ quỹ ({hub?.cashCount ?? 0})</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.kpiRowPhone}>
          {kpiCard("Tổng đơn", formatVnd(kpi.total), colors.foreground, "transactions-kpi-total")}
          {kpiCard("Đã thu", formatVnd(kpi.paid), colors.success, "transactions-kpi-paid")}
          {kpiCard("Còn nợ", formatVnd(kpi.debt), colors.error, "transactions-kpi-debt")}
        </View>

        <View style={[styles.searchCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <TextInput
            testID="transactions-search"
            value={search}
            onChangeText={setSearch}
            placeholder="Tìm mã đơn, tên khách, sản phẩm..."
            placeholderTextColor={colors.muted}
            style={[styles.searchInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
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
                    {
                      backgroundColor: active ? colors.selectedBg : colors.surface,
                      borderColor: active ? colors.selectedBorder : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? colors.primary : colors.foreground, fontSize: 12, fontWeight: "700" }}>
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {rows.length === 0 ? (
          <Text style={[styles.empty, { color: colors.muted }]}>Chưa có đơn nào trong kỳ này.</Text>
        ) : (
          rows.map((r) => (
            <View key={r.key} style={[styles.orderCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.hubTop}>
                <Text style={[styles.cellStrong, { color: colors.foreground }]}>
                  {r.customerName || "Khách lẻ"}{" "}
                  <Text style={[styles.cellSub, { color: colors.muted }]}>· {r.ref}</Text>
                </Text>
                {r.debt > 0 ? (
                  <Text style={[styles.debtBadge, { color: colors.error, backgroundColor: colors.errorSoft, borderColor: colors.error }]}>
                    Nợ {formatVnd(r.debt)}
                  </Text>
                ) : (
                  <Text style={[styles.debtBadge, { color: colors.success, backgroundColor: colors.successSoft, borderColor: colors.success }]}>
                    Đã thu đủ
                  </Text>
                )}
              </View>
              <Text numberOfLines={2} style={[styles.cellSub, { color: colors.muted }]}>
                {r.content}
              </Text>
              <View style={styles.hubTop}>
                <Text style={[styles.cellMoney, { color: colors.foreground }]}>{formatVnd(r.total)}</Text>
                {r.debt > 0 ? (
                  <Pressable
                    testID={`transactions-collect-${r.ref}`}
                    onPress={() => router.push("/(tabs)/orders")}
                    style={[styles.collectBtn, { backgroundColor: colors.primary }]}
                  >
                    <Text style={styles.collectBtnText}>+ Thu</Text>
                  </Pressable>
                ) : (
                  <Text style={[styles.cellSub, { color: colors.muted }]}>Hoàn tất</Text>
                )}
              </View>
            </View>
          ))
        )}
      </>
    );
  }

  return (
    <>
      <View style={styles.hubGrid}>
        <Pressable
          testID="transactions-open-orders"
          onPress={() => router.push("/(tabs)/orders")}
          style={[styles.hubCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <View style={styles.hubTop}>
            <Text style={[styles.hubTitle, { color: colors.foreground }]}>Mở Đơn hàng</Text>
            <Text style={[styles.openBadge, { color: colors.primary, backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}>
              Đang mở
            </Text>
          </View>
          <Text testID="transactions-order-count" style={[styles.hubCount, { color: colors.primary }]}>
            {hub?.orderCount ?? 0} đơn
          </Text>
          <Text style={[styles.hubText, { color: colors.muted }]}>Phụ kiện, dịch vụ, điện thoại và phiếu tiếp nhận</Text>
        </Pressable>
        {showCashbook ? (
          <Pressable
            testID="transactions-open-cashbook"
            onPress={() => router.push("/(tabs)/cashbook")}
            style={[styles.hubCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text style={[styles.hubTitle, { color: colors.foreground }]}>Mở Sổ quỹ</Text>
            <Text testID="transactions-cash-count" style={[styles.hubCount, { color: colors.success }]}>
              {hub?.cashCount ?? 0} dòng
            </Text>
            <Text style={[styles.hubText, { color: colors.muted }]}>Thu, chi, hoàn tiền và hai chế độ ngày lọc</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.kpiRow}>
        {kpiCard("Tổng giá trị đơn", formatVnd(kpi.total), colors.foreground, "transactions-kpi-total")}
        {kpiCard("Đã thu", formatVnd(kpi.paid), colors.success, "transactions-kpi-paid")}
        {kpiCard("Còn nợ", formatVnd(kpi.debt), colors.error, "transactions-kpi-debt")}
      </View>

      {showCashbook && cashSummary ? (
        <View style={styles.kpiRow}>
          {kpiCard("Tổng thu sổ quỹ", formatVnd(cashSummary.thu), colors.success, "transactions-cash-thu")}
          {kpiCard("Chi tiền / CK", formatVnd(cashSummary.chiCash), colors.error, "transactions-cash-chi")}
          {kpiCard("Chi tiền lẻ", formatVnd(cashSummary.chiTienLe), colors.error, "transactions-chi-tien-le")}
          {kpiCard("Cuối kỳ (thực két)", formatVnd(cashSummary.endBalance), colors.foreground, "transactions-cash-end")}
        </View>
      ) : null}

      <View style={[styles.searchCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <TextInput
          testID="transactions-search"
          value={search}
          onChangeText={setSearch}
          placeholder="Tìm theo mã đơn, khách hàng, nội dung..."
          placeholderTextColor={colors.muted}
          style={[styles.searchInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ width: "100%" }} contentContainerStyle={{ flexGrow: 1 }}>
        <View style={[styles.tableCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.tableHead, { backgroundColor: colors.surface2 }]}>
            <Text style={[styles.th, styles.colRef, { color: colors.muted }]}>ĐƠN HÀNG</Text>
            <Text style={[styles.th, styles.colCustomer, { color: colors.muted }]}>KHÁCH HÀNG</Text>
            <Text style={[styles.th, styles.colContent, { color: colors.muted }]}>NỘI DUNG</Text>
            <Text style={[styles.th, styles.colMoney, { color: colors.muted }]}>TỔNG ĐƠN</Text>
            <Text style={[styles.th, styles.colMoney, { color: colors.muted }]}>ĐÃ THU</Text>
            <Text style={[styles.th, styles.colMoney, { color: colors.muted }]}>CÒN NỢ</Text>
            <Text style={[styles.th, styles.colAction, { color: colors.muted }]}>THAO TÁC</Text>
          </View>
          {rows.length === 0 ? (
            <Text style={[styles.empty, { color: colors.muted }]}>Chưa có đơn nào trong kỳ này.</Text>
          ) : (
            rows.map((r) => (
              <View key={r.key} style={[styles.tableRow, { borderTopColor: colors.border }]}>
                <View style={styles.colRef}>
                  <Text style={[styles.cellStrong, { color: colors.foreground }]}>{r.ref}</Text>
                  <Text style={[styles.cellSub, { color: colors.muted }]}>{formatDisplayDate(r.originYmd)}</Text>
                </View>
                <View style={styles.colCustomer}>
                  <Text style={[styles.cellStrong, { color: colors.foreground }]}>{r.customerName || "Khách lẻ"}</Text>
                  {r.customerPhone ? <Text style={[styles.cellSub, { color: colors.muted }]}>{r.customerPhone}</Text> : null}
                </View>
                <Text numberOfLines={2} style={[styles.cell, styles.colContent, { color: colors.foreground }]}>
                  {r.content}
                </Text>
                <Text style={[styles.cellMoney, styles.colMoney, { color: colors.foreground }]}>{formatVnd(r.total)}</Text>
                <Text style={[styles.cellMoney, styles.colMoney, { color: colors.success }]}>{formatVnd(r.paid)}</Text>
                <Text style={[styles.cellMoney, styles.colMoney, { color: r.debt > 0 ? colors.error : colors.muted }]}>
                  {formatVnd(r.debt)}
                </Text>
                <View style={styles.colAction}>
                  {r.debt > 0 ? (
                    <Pressable
                      testID={`transactions-collect-${r.ref}`}
                      onPress={() => router.push("/(tabs)/orders")}
                      style={[styles.smallBtn, { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}
                    >
                      <Text style={[styles.smallBtnText, { color: colors.primary }]}>Thu</Text>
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
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const showCashbook = roleLoaded && isAdmin;
  const isWindows = Platform.OS === "web" && width >= 700;

  return (
    <ScreenContainer edges={["left", "right"]}>
      <ErrorBoundary fallback={null}>
        <ToastBanner />
      </ErrorBoundary>
      <ScrollView contentContainerStyle={[styles.container, isWindows && styles.containerWindows]}>
        {/* Dọn sót cũ Android 14/12: điện thoại theo demo Giao dịch
            (segment Đơn/Sổ ngay đầu màn) — bỏ tiêu đề cũ + nút Cập
            nhật/+ Tạo đơn/+ Thu Chi rải ở đây (+ Tạo đơn = tab Bán
            nhanh, thu/chi = nút trong Sổ quỹ, Cập nhật ở Hệ thống).
            Windows giữ hàng cũ. */}
        {isWindows ? (
        <View style={styles.headerRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.titleWindows, { color: colors.foreground }]}>Giao dịch</Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>Đơn hàng và dòng tiền trong cùng một khu vực</Text>
          </View>
          <ErrorBoundary fallback={null}>
            <TransactionsRefreshButton />
          </ErrorBoundary>
          <Pressable testID="transactions-create-order" onPress={() => router.push("/(tabs)/sales")} style={[styles.actionBtn, { backgroundColor: colors.primary }]}>
            <Text style={styles.actionBtnText}>+ Tạo đơn</Text>
          </Pressable>
          {showCashbook ? (
            <ErrorBoundary fallback={null}>
              <TransactionsCashButton />
            </ErrorBoundary>
          ) : null}
        </View>
        ) : null}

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
  container: { padding: 12, paddingBottom: 128, gap: 10 },
  containerWindows: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 48, gap: 12 },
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
  segBtnActive: { shadowColor: "#0F172A", shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  segText: { fontSize: 12.5, fontWeight: "700" },
  kpiRowPhone: { flexDirection: "row", gap: 8 },
  payPillRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  payPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  orderCard: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 13, gap: 8 },
  debtBadge: { fontSize: 11, fontWeight: "800", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, borderWidth: 1, overflow: "hidden", fontVariant: ["tabular-nums"] },
  collectBtn: { borderRadius: 9, paddingHorizontal: 10, paddingVertical: 5 },
  collectBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
});
