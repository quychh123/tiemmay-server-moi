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
import { VietQrModal } from "@/components/vietqr-modal";
import { useBankPaymentQr } from "@/hooks/use-bank-payment-qr";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore } from "@/lib/store-provider";
import {
  buildTicketOnlyOrderRows,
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
  type TicketOnlyOrderRow,
} from "@/shared/money-engine";

export default function OrdersScreen() {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const { dataset, syncing, refreshState, addOrderPayment, addTicketPayment, cancelOrder, deleteOrder, refundOrder, unrefundOrder } = useStore();
  const { isAdmin } = useIsAdmin();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | OrderStatus>("all");

  // Modal Thu nốt nợ
  const [payOrder, setPayOrder] = useState<Order | null>(null);
  // Dòng phiếu không đơn: thu nốt bằng addTicketPayment (không có orderId).
  const [payTicketRow, setPayTicketRow] = useState<TicketOnlyOrderRow | null>(null);
  const [payAmt, setPayAmt] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>("tien_mat");
  // Bank Open API — mã VietQR động cho khoản thu nợ + kiểm tra tiền về.
  // Chỉ tạo mã QR và kiểm tra; ghi sổ vẫn do Xác nhận thu làm.
  const [payQrOpen, setPayQrOpen] = useState(false);
  const bankQr = useBankPaymentQr();

  // Modal Hủy đơn
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  // Modal Hoàn tiền
  const [refundTarget, setRefundTarget] = useState<Order | null>(null);
  const [refundAmt, setRefundAmt] = useState(0);
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>("tien_mat");

  // Modal Khôi phục đơn đã hoàn tiền (Unrefund)
  const [unrefundTarget, setUnrefundTarget] = useState<Order | null>(null);

  // Modal Xóa hẳn đơn ghi nhầm (LK3) — chỉ ADMIN.
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);

  // Một dòng hiển thị trong Đơn hàng: đơn thật, hoặc khoản thu phiếu chưa
  // có đơn sống (dòng phiếu — xem buildTicketOnlyOrderRows). Hai loại gộp
  // chung 1 danh sách để lọc lịch sử ở đây, như app cũ (đơn phiếu qua
  // checkout cũng chỉ là 1 dòng trong danh sách này).
  type OrderRowVM = {
    key: string;
    ref: string;
    status: OrderStatus;
    customerName: string;
    customerPhone: string;
    originYmd: string;
    createdAt: number;
    total: number;
    paidTotal: number;
    balanceDue: number;
    refundAmount: number;
    items: Array<{ name: string; qty: number; price: number; warrantyMonths?: number }>;
    /** Đơn thật — undefined khi là dòng phiếu không đơn. */
    order?: Order;
    /** Dòng phiếu gốc — chỉ có khi là dòng phiếu không đơn. */
    ticketRow?: TicketOnlyOrderRow;
    restoredAt?: number;
  };

  const rows = useMemo(() => {
    const allOrders = dataset?.orders ?? [];
    const cash = dataset?.cash ?? [];
    const ticketRows = buildTicketOnlyOrderRows(allOrders, dataset?.tickets ?? [], cash);
    const vms: OrderRowVM[] = [
      ...allOrders.map((o) => {
        const sum = summarizeOrderPayment(o, cash);
        return {
          key: `order:${o.id}`,
          ref: o.ref,
          status: o.status,
          customerName: o.customerName,
          customerPhone: o.customerPhone,
          originYmd: orderOriginYmd(o),
          createdAt: o.createdAt,
          total: o.total,
          paidTotal: sum.paidTotal,
          balanceDue: sum.balanceDue,
          refundAmount: o.refundAmount ?? 0,
          items: o.items.map((it) => ({
            name: it.name,
            qty: it.qty,
            price: it.price,
            warrantyMonths: it.warranty?.months,
          })),
          order: o,
          restoredAt: o.restoredAt,
        } satisfies OrderRowVM;
      }),
      ...ticketRows.map((r) => ({
        key: `ticket:${r.ticketId}`,
        ref: r.ref,
        status: r.status,
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        originYmd: r.originYmd,
        createdAt: r.createdAt,
        total: r.total,
        paidTotal: r.paidTotal,
        balanceDue: r.balanceDue,
        refundAmount: r.refundAmount,
        items: [{ name: r.itemName, qty: 1, price: r.total }],
        ticketRow: r,
      } satisfies OrderRowVM)),
    ];
    return vms
      // Đơn đã hủy/hoàn vẫn giữ trên server để audit nhưng không hiện trong
      // luồng đang làm việc. Có thể chọn chip tương ứng để xem lịch sử.
      .filter((row) =>
        statusFilter === "all" ? row.status !== "cancelled" && row.status !== "refunded" : row.status === statusFilter,
      )
      .filter((row) =>
        matchesSearch(
          `${row.ref} ${row.customerName} ${row.customerPhone} ${row.items.map((i) => i.name).join(" ")}`,
          query,
        ),
      )
      .slice()
      .sort((a, b) => b.originYmd.localeCompare(a.originYmd) || b.createdAt - a.createdAt);
  }, [dataset?.orders, dataset?.tickets, dataset?.cash, query, statusFilter]);

  const counts = useMemo(() => {
    const all = dataset?.orders ?? [];
    const ticketRows = buildTicketOnlyOrderRows(all, dataset?.tickets ?? [], dataset?.cash ?? []);
    const combined: OrderStatus[] = [...all.map((o) => o.status), ...ticketRows.map((r) => r.status)];
    return {
      all: combined.filter((s) => s !== "cancelled" && s !== "refunded").length,
      paid: combined.filter((s) => s === "paid").length,
      partial: combined.filter((s) => s === "partial").length,
      cancelled: combined.filter((s) => s === "cancelled").length,
      refunded: combined.filter((s) => s === "refunded").length,
    };
  }, [dataset?.orders, dataset?.tickets, dataset?.cash]);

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

        {rows.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ color: colors.muted, fontSize: 14 }}>Không có đơn hàng nào khớp bộ lọc.</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {rows.map((row) => {
              const order = row.order;
              const cash = dataset?.cash ?? [];
              const products = dataset?.products ?? [];
              const maxRefund = order ? orderRefundableAmount(order, cash) : 0;
              const unrefundCheck =
                order && order.status === "refunded" ? validateOrderUnrefund(order, products, cash) : null;
              const badgeColor = statusColor(row.status);

              return (
                <View
                  key={row.key}
                  style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.refRow}>
                        <Text style={[styles.refText, { color: colors.foreground }]}>{row.ref}</Text>
                        <View style={[styles.badge, { backgroundColor: badgeColor + "20", borderColor: badgeColor }]}>
                          <Text style={[styles.badgeText, { color: badgeColor }]}>
                            {ORDER_STATUS_LABELS[row.status]}
                          </Text>
                        </View>
                        {row.ticketRow ? (
                          <Text style={{ color: colors.muted, fontSize: 11, fontWeight: "700" }}>
                            Thu tiền phiếu
                          </Text>
                        ) : null}
                      </View>
                      <Text style={[styles.subLine, { color: colors.muted }]}>
                        {row.customerName || "Khách lẻ"}
                        {row.customerPhone ? ` · ${row.customerPhone}` : ""} · {formatDisplayDate(row.originYmd)}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={[styles.totalText, { color: colors.foreground }]}>{formatVnd(row.total)}</Text>
                      {row.status === "partial" ? (
                        <Text style={{ color: colors.warning, fontSize: 12, fontWeight: "700" }}>
                          Còn nợ {formatVnd(row.balanceDue)}
                        </Text>
                      ) : row.status === "refunded" ? (
                        <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "700" }}>
                          Đã hoàn {formatVnd(row.refundAmount ?? 0)}
                        </Text>
                      ) : (
                        <Text style={{ color: colors.success, fontSize: 12, fontWeight: "600" }}>
                          Đã thu {formatVnd(row.paidTotal)}
                        </Text>
                      )}
                    </View>
                  </View>

                  {/* Chi tiết dòng hàng */}
                  <View style={[styles.itemsBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                    {row.items.map((it, idx) => (
                      <View key={`${row.key}-${idx}`} style={styles.itemLine}>
                        <Text style={[styles.itemName, { color: colors.foreground }]}>
                          {it.qty}× {it.name}
                          {it.warrantyMonths ? ` (BH ${it.warrantyMonths}T)` : ""}
                        </Text>
                        <Text style={[styles.itemPrice, { color: colors.muted }]}>
                          {formatVnd(it.price * it.qty)}
                        </Text>
                      </View>
                    ))}
                    {row.restoredAt ? (
                      <Text style={{ color: colors.success, fontSize: 11, fontWeight: "600", marginTop: 4 }}>
                        ✓ Đã từng khôi phục từ trạng thái hoàn tiền
                      </Text>
                    ) : null}
                  </View>

                  {/* Thanh thao tác theo trạng thái */}
                  <View style={styles.actionRow}>
                    {row.status === "partial" && order ? (
                      <Pressable
                        onPress={() => {
                          setPayOrder(order);
                          setPayAmt(row.balanceDue);
                          setPayMethod("tien_mat");
                        }}
                        style={[styles.actBtn, { backgroundColor: colors.success }]}
                      >
                        <Text style={styles.actBtnTextWhite}>Thu nốt nợ</Text>
                      </Pressable>
                    ) : null}

                    {row.status === "partial" && row.ticketRow ? (
                      <Pressable
                        onPress={() => {
                          setPayTicketRow(row.ticketRow ?? null);
                          setPayAmt(row.balanceDue);
                          setPayMethod("tien_mat");
                        }}
                        style={[styles.actBtn, { backgroundColor: colors.success }]}
                      >
                        <Text style={styles.actBtnTextWhite}>Thu nốt nợ</Text>
                      </Pressable>
                    ) : null}

                    {/* Hủy/Hoàn/Khôi phục đơn là mutation chỉ-ADMIN trên server
                        (cancelOrder/refundOrder/unrefundOrder — không có
                        trong server cũ) nên ẩn với SALES; SALES chỉ thu nốt
                        nợ (đơn qua addOrderPayment, dòng phiếu qua
                        addTicketPayment) ở trên. Riêng "Xóa hẳn" là DELETE
                        đơn kiểu cũ (server.js:3345, cả 2 scope) nên
                        hiện cho cả SALES. */}
                    {order && isAdmin && (row.status === "paid" || row.status === "partial") ? (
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

                    {/* LK3 (07/12) — xóa hẳn đơn ghi nhầm: đơn + mọi dòng sổ
                        quỹ của đơn biến mất, phiếu liên kết (nếu có) sống
                        tiếp và gỡ link. Luật cũ DELETE /api/orders/:id cho
                        cả 2 scope nên hiện cho cả SALES. Tiền đã thu thật
                        thì dùng Hủy đơn + Hoàn tiền, không dùng nút này. */}
                    {order ? (
                      <Pressable
                        onPress={() => setDeleteTarget(order)}
                        style={[styles.actBtnOutline, { borderColor: colors.error }]}
                      >
                        <Text style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>Xóa hẳn</Text>
                      </Pressable>
                    ) : null}

                    {order && isAdmin && row.status === "cancelled" && maxRefund > 0 ? (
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

                    {order && isAdmin && row.status === "refunded" ? (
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

                    {row.ticketRow ? (
                      <Text style={{ color: colors.muted, fontSize: 11, flex: 1 }}>
                        Thu tiền phiếu — hủy / hoàn tiền phiếu thực hiện ở tab Sửa chữa.
                      </Text>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Modal Thu nốt nợ */}
      <Modal
        visible={Boolean(payOrder || payTicketRow)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setPayOrder(null);
          setPayTicketRow(null);
          bankQr.reset();
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Thu thêm cho {payOrder ? `đơn ${payOrder.ref}` : payTicketRow?.ref}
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
            {payMethod === "chuyen_khoan" && payAmt > 0 && bankQr.configured ? (
              <Pressable
                disabled={bankQr.creating}
                onPress={async () => {
                  const ref = payOrder?.ref ?? payTicketRow?.ref ?? "TIEMMAY";
                  const result = await bankQr.createQr({
                    amount: payAmt,
                    ref,
                    kind: "debt",
                    description: `Thu nợ ${ref}`,
                  });
                  if (result) setPayQrOpen(true);
                }}
                style={[
                  styles.methodBtn,
                  { borderColor: colors.primary, backgroundColor: colors.primary, opacity: bankQr.creating ? 0.6 : 1 },
                ]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
                  {bankQr.creating ? "Đang tạo..." : "Tạo mã QR"}
                </Text>
              </Pressable>
            ) : null}
            {bankQr.createError ? (
              <Text style={{ color: "#DC2626", fontSize: 12 }}>{bankQr.createError}</Text>
            ) : null}
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => {
                  setPayOrder(null);
                  setPayTicketRow(null);
                  bankQr.reset();
                }}
                style={[styles.mBtn, { borderColor: colors.border }]}
              >
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
              <Pressable
                disabled={syncing}
                onPress={async () => {
                  // Dòng phiếu không đơn: thu nốt bằng luồng thu phiếu đã có
                  // (addTicketPayment) — server chặn vượt dư nợ, không tạo
                  // đơn mới, không tạo dòng tiền trùng.
                  if (payTicketRow) {
                    await addTicketPayment({ ticketId: payTicketRow.ticketId, amount: payAmt, method: payMethod });
                    setPayTicketRow(null);
                    bankQr.reset();
                    return;
                  }
                  if (!payOrder) return;
                  await addOrderPayment({ orderId: payOrder.id, amount: payAmt, method: payMethod });
                  setPayOrder(null);
                  bankQr.reset();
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

      {/* Xác nhận Xóa hẳn đơn ghi nhầm (LK3) */}
      <ConfirmModal
        visible={Boolean(deleteTarget)}
        title={`Xóa hẳn đơn ${deleteTarget?.ref || ""}?`}
        message={`Thao tác này sẽ xóa hẳn đơn và mọi dòng sổ quỹ của đơn (không khôi phục được), hoàn lại tồn kho, và gỡ link phiếu liên kết (phiếu sống tiếp). Chỉ dùng cho đơn ghi nhầm — tiền đã thu thật thì dùng Hủy đơn + Hoàn tiền thay vì xóa.`}
        confirmLabel="Xóa hẳn đơn"
        busy={syncing}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteOrder({ orderId: deleteTarget.id });
          setDeleteTarget(null);
        }}
      />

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

      {/* Mã VietQR động (Bank Open API) cho khoản thu nợ đang mở */}
      <VietQrModal
        visible={payQrOpen}
        bank={dataset?.bank}
        amount={payAmt}
        content={payOrder?.ref ?? payTicketRow?.ref ?? "TIEMMAY"}
        boaQrImageDataUrl={bankQr.boaQr?.qrImageDataUrl ?? null}
        boaCode={bankQr.boaQr?.code ?? null}
        boaHostedUrl={bankQr.boaQr?.hostedUrl ?? null}
        onCheckPayment={bankQr.boaQr ? () => void bankQr.check() : undefined}
        checking={bankQr.checking}
        checkMessage={bankQr.checkMessage}
        checkPaid={bankQr.checkPaid}
        onClose={() => {
          setPayQrOpen(false);
          bankQr.reset();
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
