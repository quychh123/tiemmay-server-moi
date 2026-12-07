import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { ConfirmModal } from "@/components/confirm-modal";
import { MoneyInput } from "@/components/money-input";
import { ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { useStore } from "@/lib/store-provider";
import {
  formatDisplayDate,
  formatVnd,
  matchesSearch,
  ORDER_STATUS_LABELS,
  orderOriginYmd,
  orderRefundableAmount,
  summarizeOrderPayment,
  validateOrderUnrefund,
  type Order,
  type OrderStatus,
  type PaymentMethod,
} from "@/shared/money-engine";

export default function OrdersScreen() {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const { dataset, syncing, refreshState, addOrderPayment, cancelOrder, refundOrder, unrefundOrder, renderConfig } = useStore();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | OrderStatus>("all");

  // Modal Thu nốt nợ
  const [payOrder, setPayOrder] = useState<Order | null>(null);
  const [payAmt, setPayAmt] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>("tien_mat");

  // Modal Hủy đơn
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  // Modal Hoàn tiền
  const [refundTarget, setRefundTarget] = useState<Order | null>(null);
  const [refundAmt, setRefundAmt] = useState(0);
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>("tien_mat");

  // Modal Khôi phục đơn đã hoàn tiền (Unrefund)
  const [unrefundTarget, setUnrefundTarget] = useState<Order | null>(null);

  const orders = useMemo(() => {
    return (dataset?.orders ?? [])
      // Đơn đã hủy/hoàn vẫn giữ trên server để audit nhưng không hiện trong
      // luồng đang làm việc. Có thể chọn chip tương ứng để xem lịch sử.
      .filter((o) =>
        statusFilter === "all" ? o.status !== "cancelled" && o.status !== "refunded" : o.status === statusFilter,
      )
      .filter((o) =>
        matchesSearch(
          `${o.ref} ${o.customerName} ${o.customerPhone} ${o.items.map((i) => i.name).join(" ")}`,
          query,
        ),
      )
      .slice()
      .sort((a, b) => orderOriginYmd(b).localeCompare(orderOriginYmd(a)) || b.createdAt - a.createdAt);
  }, [dataset?.orders, query, statusFilter]);

  const counts = useMemo(() => {
    const all = dataset?.orders ?? [];
    return {
      all: all.filter((o) => o.status !== "cancelled" && o.status !== "refunded").length,
      paid: all.filter((o) => o.status === "paid").length,
      partial: all.filter((o) => o.status === "partial").length,
      cancelled: all.filter((o) => o.status === "cancelled").length,
      refunded: all.filter((o) => o.status === "refunded").length,
    };
  }, [dataset?.orders]);

  const statusChips: Array<{ key: "all" | OrderStatus; label: string }> = [
    { key: "all", label: `Tất cả (${counts.all})` },
    { key: "paid", label: `Đã thu (${counts.paid})` },
    { key: "partial", label: `Trả 1 phần (${counts.partial})` },
    { key: "cancelled", label: `Đã hủy (${counts.cancelled})` },
    { key: "refunded", label: `Đã hoàn (${counts.refunded})` },
  ];

  function statusColor(st: OrderStatus) {
    if (st === "paid") return colors.success;
    if (st === "partial") return colors.warning;
    if (st === "refunded") return colors.primary;
    return colors.error;
  }

  return (
    <ScreenContainer>
      <ToastBanner />
      <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
        <View style={styles.headerRow}>
          <Text style={[styles.pageTitle, { color: colors.foreground, flex: 1 }]}>Đơn hàng</Text>
          <RefreshLatestButton
            color={colors.foreground}
            borderColor={colors.border}
            backgroundColor={colors.surface}
            syncing={syncing}
            serverUrl={renderConfig.baseUrl}
            onNativeRefresh={refreshState}
          />
        </View>

        <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <IconSymbol name="magnifyingglass" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Tìm mã đơn, tên khách, SĐT, sản phẩm..."
            placeholderTextColor={colors.muted}
            style={[styles.searchInput, { color: colors.foreground }]}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {statusChips.map((c) => {
            const active = statusFilter === c.key;
            return (
              <Pressable
                key={c.key}
                onPress={() => setStatusFilter(c.key)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? "#FFFFFF" : colors.foreground }]}>
                  {c.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {orders.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ color: colors.muted, fontSize: 14 }}>Không có đơn hàng nào khớp bộ lọc.</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {orders.map((order) => {
              const cash = dataset?.cash ?? [];
              const products = dataset?.products ?? [];
              const sum = summarizeOrderPayment(order, cash);
              const maxRefund = orderRefundableAmount(order, cash);
              const unrefundCheck =
                order.status === "refunded" ? validateOrderUnrefund(order, products, cash) : null;
              const badgeColor = statusColor(order.status);

              return (
                <View
                  key={order.id}
                  style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.refRow}>
                        <Text style={[styles.refText, { color: colors.foreground }]}>{order.ref}</Text>
                        <View style={[styles.badge, { backgroundColor: badgeColor + "20", borderColor: badgeColor }]}>
                          <Text style={[styles.badgeText, { color: badgeColor }]}>
                            {ORDER_STATUS_LABELS[order.status]}
                          </Text>
                        </View>
                      </View>
                      <Text style={[styles.subLine, { color: colors.muted }]}>
                        {order.customerName || "Khách lẻ"}
                        {order.customerPhone ? ` · ${order.customerPhone}` : ""} · {formatDisplayDate(orderOriginYmd(order))}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={[styles.totalText, { color: colors.foreground }]}>{formatVnd(order.total)}</Text>
                      {order.status === "partial" ? (
                        <Text style={{ color: colors.warning, fontSize: 12, fontWeight: "700" }}>
                          Còn nợ {formatVnd(sum.balanceDue)}
                        </Text>
                      ) : order.status === "refunded" ? (
                        <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "700" }}>
                          Đã hoàn {formatVnd(order.refundAmount ?? 0)}
                        </Text>
                      ) : (
                        <Text style={{ color: colors.success, fontSize: 12, fontWeight: "600" }}>
                          Đã thu {formatVnd(sum.paidTotal)}
                        </Text>
                      )}
                    </View>
                  </View>

                  {/* Chi tiết dòng hàng */}
                  <View style={[styles.itemsBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                    {order.items.map((it, idx) => (
                      <View key={`${order.id}-${idx}`} style={styles.itemLine}>
                        <Text style={[styles.itemName, { color: colors.foreground }]}>
                          {it.qty}× {it.name}
                          {it.warranty?.months ? ` (BH ${it.warranty.months}T)` : ""}
                        </Text>
                        <Text style={[styles.itemPrice, { color: colors.muted }]}>
                          {formatVnd(it.price * it.qty)}
                        </Text>
                      </View>
                    ))}
                    {order.restoredAt ? (
                      <Text style={{ color: colors.success, fontSize: 11, fontWeight: "600", marginTop: 4 }}>
                        ✓ Đã từng khôi phục từ trạng thái hoàn tiền
                      </Text>
                    ) : null}
                  </View>

                  {/* Thanh thao tác theo trạng thái */}
                  <View style={styles.actionRow}>
                    {order.status === "partial" ? (
                      <Pressable
                        onPress={() => {
                          setPayOrder(order);
                          setPayAmt(sum.balanceDue);
                          setPayMethod("tien_mat");
                        }}
                        style={[styles.actBtn, { backgroundColor: colors.success }]}
                      >
                        <Text style={styles.actBtnTextWhite}>Thu nốt nợ</Text>
                      </Pressable>
                    ) : null}

                    {order.status === "paid" || order.status === "partial" ? (
                      <Pressable
                        onPress={() => {
                          setCancelTarget(order);
                          setCancelReason("");
                        }}
                        style={[styles.actBtnOutline, { borderColor: colors.error }]}
                      >
                        <Text style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>Hủy đơn</Text>
                      </Pressable>
                    ) : null}

                    {order.status === "cancelled" && maxRefund > 0 ? (
                      <Pressable
                        onPress={() => {
                          setRefundTarget(order);
                          setRefundAmt(maxRefund);
                          setRefundMethod("tien_mat");
                        }}
                        style={[styles.actBtn, { backgroundColor: colors.primary }]}
                      >
                        <Text style={styles.actBtnTextWhite}>
                          Hoàn tiền (tối đa {formatVnd(maxRefund)})
                        </Text>
                      </Pressable>
                    ) : null}

                    {order.status === "refunded" ? (
                      <View style={{ flex: 1, gap: 6 }}>
                        <Pressable
                          disabled={!unrefundCheck?.ok}
                          onPress={() => setUnrefundTarget(order)}
                          style={[
                            styles.actBtn,
                            {
                              backgroundColor: unrefundCheck?.ok ? "#1E293B" : colors.border,
                              opacity: unrefundCheck?.ok ? 1 : 0.7,
                            },
                          ]}
                        >
                          <IconSymbol name="arrow.counterclockwise" size={15} color="#FFFFFF" />
                          <Text style={styles.actBtnTextWhite}>Khôi phục đơn đã hoàn tiền</Text>
                        </Pressable>
                        {unrefundCheck && !unrefundCheck.ok ? (
                          <Text style={{ color: colors.warning, fontSize: 11 }}>{unrefundCheck.message}</Text>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Modal Thu nốt nợ */}
      <Modal visible={Boolean(payOrder)} transparent animationType="fade" onRequestClose={() => setPayOrder(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Thu thêm cho đơn {payOrder?.ref}
            </Text>
            <MoneyInput label="Số tiền thu" value={payAmt} onChangeValue={setPayAmt} />
            <View style={styles.twoCol}>
              {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setPayMethod(m)}
                  style={[
                    styles.methodBtn,
                    {
                      backgroundColor: payMethod === m ? colors.foreground : colors.background,
                      borderColor: payMethod === m ? colors.foreground : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: payMethod === m ? colors.background : colors.foreground, fontWeight: "700" }}>
                    {m === "tien_mat" ? "Tiền mặt" : "Chuyển khoản"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.modalActions}>
              <Pressable onPress={() => setPayOrder(null)} style={[styles.mBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
              <Pressable
                disabled={syncing}
                onPress={async () => {
                  if (!payOrder) return;
                  await addOrderPayment({ orderId: payOrder.id, amount: payAmt, method: payMethod });
                  setPayOrder(null);
                }}
                style={[styles.mBtn, { backgroundColor: colors.success, borderColor: colors.success }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Xác nhận thu</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Hủy đơn */}
      <Modal visible={Boolean(cancelTarget)} transparent animationType="fade" onRequestClose={() => setCancelTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Hủy đơn {cancelTarget?.ref}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              Hủy đơn sẽ hoàn lại toàn bộ tồn kho máy/phụ kiện của đơn và chuyển sang trạng thái Đã hủy (bạn có thể Hoàn tiền ngay sau đó).
            </Text>
            <TextInput
              value={cancelReason}
              onChangeText={setCancelReason}
              placeholder="Lý do hủy đơn..."
              placeholderTextColor={colors.muted}
              style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            />
            <View style={styles.modalActions}>
              <Pressable onPress={() => setCancelTarget(null)} style={[styles.mBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Quay lại</Text>
              </Pressable>
              <Pressable
                disabled={syncing}
                onPress={async () => {
                  if (!cancelTarget) return;
                  await cancelOrder({ orderId: cancelTarget.id, reason: cancelReason || "Hủy đơn hàng" });
                  setCancelTarget(null);
                }}
                style={[styles.mBtn, { backgroundColor: colors.error, borderColor: colors.error }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Xác nhận hủy</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Hoàn tiền */}
      <Modal visible={Boolean(refundTarget)} transparent animationType="fade" onRequestClose={() => setRefundTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Hoàn tiền đơn {refundTarget?.ref}
            </Text>
            <MoneyInput
              label="Số tiền hoàn lại cho khách"
              value={refundAmt}
              onChangeValue={setRefundAmt}
              helperText="Hệ thống tự chặn không cho hoàn vượt quá số tiền khách đã thực đóng."
            />
            <View style={styles.twoCol}>
              {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setRefundMethod(m)}
                  style={[
                    styles.methodBtn,
                    {
                      backgroundColor: refundMethod === m ? colors.foreground : colors.background,
                      borderColor: refundMethod === m ? colors.foreground : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: refundMethod === m ? colors.background : colors.foreground, fontWeight: "700" }}>
                    {m === "tien_mat" ? "Tiền mặt" : "Chuyển khoản"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.modalActions}>
              <Pressable onPress={() => setRefundTarget(null)} style={[styles.mBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
              <Pressable
                disabled={syncing}
                onPress={async () => {
                  if (!refundTarget) return;
                  await refundOrder({ orderId: refundTarget.id, amount: refundAmt, method: refundMethod });
                  setRefundTarget(null);
                }}
                style={[styles.mBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Ghi nhận hoàn tiền</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Xác nhận Khôi phục đơn đã hoàn tiền (Unrefund) */}
      <ConfirmModal
        visible={Boolean(unrefundTarget)}
        title={`Khôi phục đơn ${unrefundTarget?.ref || ""}?`}
        message={`Thao tác này sẽ:\n1. Kiểm tra đủ tồn kho và trừ lại tồn cho các sản phẩm trong đơn.\n2. Xóa đúng 1 dòng chi hoàn tiền (${formatVnd(unrefundTarget?.refundAmount ?? 0)}) khỏi Sổ quỹ.\n3. Đưa đơn trở lại trạng thái "${unrefundTarget?.statusBeforeCancel === "partial" ? "Trả một phần" : "Đã thanh toán"}" và giữ lại dấu vết lịch sử hoàn.`}
        confirmLabel="Khôi phục đơn"
        busy={syncing}
        onCancel={() => setUnrefundTarget(null)}
        onConfirm={async () => {
          if (!unrefundTarget) return;
          await unrefundOrder({ orderId: unrefundTarget.id, expectedRev: unrefundTarget.rev });
          setUnrefundTarget(null);
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 32, gap: 12 },
  containerWide: { maxWidth: 1120, width: "100%", alignSelf: "center", paddingHorizontal: 28 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10, minWidth: 0 },
  pageTitle: { fontSize: 22, fontWeight: "800" },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 42,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14 },
  chipRow: { gap: 6, paddingVertical: 2 },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: "600" },
  emptyCard: { borderWidth: 1, borderRadius: 14, padding: 24, alignItems: "center" },
  list: { gap: 12 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  refRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  refText: { fontSize: 15, fontWeight: "800" },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1 },
  badgeText: { fontSize: 11, fontWeight: "700" },
  subLine: { fontSize: 12, marginTop: 4 },
  totalText: { fontSize: 16, fontWeight: "800", fontVariant: ["tabular-nums"] },
  itemsBox: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 4 },
  itemLine: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  itemName: { fontSize: 13, flex: 1 },
  itemPrice: { fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 9,
  },
  actBtnOutline: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
  },
  actBtnTextWhite: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: { width: "100%", maxWidth: 440, borderWidth: 1, borderRadius: 16, padding: 18, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  twoCol: { flexDirection: "row", gap: 8 },
  methodBtn: { flex: 1, height: 42, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  textInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 14 },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 4 },
  mBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
});
