import React, { useMemo, useState } from "react";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { OBSIDIAN, OBSIDIAN_FORM } from "@/lib/obsidian";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { ConfirmModal } from "@/components/confirm-modal";
import { MoneyInput } from "@/components/money-input";
import { ToastBanner } from "@/components/period-bar";
import { ScreenContainer, useBottomInset } from "@/components/screen-container";
import { contentBottomPadding } from "@/lib/floating-nav";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { SquircleIcon } from "@/components/squircle-icon";
import { VietQrModal } from "@/components/vietqr-modal";
import { V45, V45Head, V45Icon, V45Kpis, V45_PRIMARY_GRADIENT } from "@/components/v45-ui";
import { useBankPaymentQr } from "@/hooks/use-bank-payment-qr";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { copyText } from "@/lib/clipboard";
import { useShowCost } from "@/lib/counter-mode";
import { newIdemKey, useStore } from "@/lib/store-provider";
import {
  buildJournalEntries,
  buildOrderDisplayPaymentStates,
  buildTicketOnlyOrderRows,
  classifyOrderGroup,
  computeDebtSummary,
  computeOrderPaymentState,
  daysOverdue,
  formatDisplayDate,
  formatShortOrderCode,
  formatVnd,
  hasOrderMoneyTransaction,
  inPeriodYmd,
  isOrderVoided,
  isPhoneKind,
  isStockTracked,
  matchesSearch,
  ORDER_STATUS_LABELS,
  orderLifecycleTag,
  orderOriginYmd,
  orderRefundableAmount,
  paidDebtPercent,
  expectedProfitWhenPaidInFull,
  paymentProfitTimeline,
  shouldShowProfitLine,
  type PaymentProfitTimeline,
  toIntVnd,
  validateOrderUnrefund,
  type Order,
  type OrderStatus,
  type PeriodFilter,
  type PaymentMethod,
  type TicketOnlyOrderRow,
} from "@/shared/money-engine";

// ============================================================================
// Bảng tổng hợp thanh toán 2 nhóm (10/12, ap-2-nhom-vao-app-1012).
// Phân loại là hàm THUẦN trên Order/OrderRowVM (đọc kind món + link phiếu),
// KHÔNG phải hàm tiền: tiền lấy từ trường row đã tính sẵn bằng hàm lõi
// (computeOrderPaymentState / summarizeTicketPayment), không tính lại.
//   Nhóm 1 "Phụ kiện & dịch vụ": TẤT CẢ items có kind ∈ {phu_kien,
//   cuong_luc, sim, dich_vu} VÀ không dòng nào mang ticketId VÀ
//   linkedTicketId trống. Đơn hỗn hợp (ĐT + phụ kiện) vào nhóm 2 nguyên đơn.
//   Đơn chỉ pin/linh_kien vào nhóm 2, ô "Đơn khác".
//   Nhóm 1 KHÔNG BAO GIỜ hiện nợ: section nhóm 1 chỉ có Tổng / Đã thu.
//   classifyOrderGroup sống ở money-engine (1 implementation duy nhất, đợt
//   v2.0); re-export để test cũ import từ file này vẫn chạy.
export { classifyOrderGroup } from "@/shared/money-engine";
export type OrderGroupKindCounts = {
  phu_kien: number;
  cuong_luc: number;
  sim: number;
  dich_vu: number;
};

export type OrderGroupRow = {
  total: number;
  paidTotal: number;
  balanceDue: number;
  group: 1 | 2;
  hasPhone: boolean;
  hasTicketLink: boolean;
  isTicketRow: boolean;
  kindCounts: OrderGroupKindCounts;
};

export function orderGroupFlags(order: Pick<Order, "items" | "linkedTicketId">): {
  group: 1 | 2;
  hasPhone: boolean;
  hasTicketLink: boolean;
  kindCounts: OrderGroupKindCounts;
} {
  const kindCounts: OrderGroupKindCounts = { phu_kien: 0, cuong_luc: 0, sim: 0, dich_vu: 0 };
  let hasPhone = false;
  let hasTicketLink = Boolean(order.linkedTicketId);
  for (const it of order.items) {
    if (isPhoneKind(it.kind)) hasPhone = true;
    if (it.ticketId) hasTicketLink = true;
    if (it.kind === "phu_kien") kindCounts.phu_kien += 1;
    else if (it.kind === "cuong_luc") kindCounts.cuong_luc += 1;
    else if (it.kind === "sim") kindCounts.sim += 1;
    else if (it.kind === "dich_vu") kindCounts.dich_vu += 1;
  }
  return { group: classifyOrderGroup(order), hasPhone, hasTicketLink, kindCounts };
}

export type OrderGroupSummary = {
  count: number;
  total: number;
  paid: number;
  debt: number;
  paidPct: number;
  debtPct: number;
  /** Nhóm 1 — đếm MẶT HÀNG (mỗi item đếm đúng 1 ô theo kind). */
  phuKien: number;
  cuongLuc: number;
  sim: number;
  dichVu: number;
  /** Nhóm 2 — đếm đơn/phiếu.
   *  `tickets` chỉ đếm DÒNG PHIẾU (thẻ phiếu thật, có nhãn "Thu tiền phiếu"):
   *  đơn liên kết KHÔNG đếm lại ở ô này — 5 đơn liên kết đã có ô
   *  `linkedOrders` riêng. Đếm gộp (dòng phiếu + đơn liên kết) làm ô hiện
   *  12 trong khi cuộn xuống chỉ đếm được 7 thẻ phiếu (video 19:23 10/12,
   *  "Kì vậy. Cuộn xuống là biết") — đơn liên kết hiện thành THẺ ĐƠN, không
   *  có dấu hiệu phiếu nào trên thẻ. Luật phân loại/tiền không đổi, chỉ
   *  cách đếm ô này đổi để số ô khớp số thẻ đếm được. */
  phoneOrders: number;
  tickets: number;
  linkedOrders: number;
  otherOrders: number;
};

function orderGroupPct(amount: number, total: number, empty: number): number {
  if (total <= 0) return empty;
  return Math.min(100, Math.max(0, Math.round((amount / total) * 100)));
}

export function summarizeOrderGroups(rows: readonly OrderGroupRow[]): {
  g1: OrderGroupSummary;
  g2: OrderGroupSummary;
  totalRows: number;
  total: number;
  paid: number;
  debt: number;
} {
  const empty = (): OrderGroupSummary => ({
    count: 0,
    total: 0,
    paid: 0,
    debt: 0,
    paidPct: 100,
    debtPct: 0,
    phuKien: 0,
    cuongLuc: 0,
    sim: 0,
    dichVu: 0,
    phoneOrders: 0,
    tickets: 0,
    linkedOrders: 0,
    otherOrders: 0,
  });
  const g1 = empty();
  const g2 = empty();
  for (const r of rows) {
    const s = r.group === 1 ? g1 : g2;
    s.count += 1;
    s.total += r.total;
    s.paid += r.paidTotal;
    s.debt += r.balanceDue;
    if (r.group === 1) {
      s.phuKien += r.kindCounts.phu_kien;
      s.cuongLuc += r.kindCounts.cuong_luc;
      s.sim += r.kindCounts.sim;
      s.dichVu += r.kindCounts.dich_vu;
    } else {
      if (r.hasPhone) s.phoneOrders += 1;
      // Ô "Phiếu tiếp nhận": CHỈ dòng phiếu (isTicketRow). Đơn liên kết
      // (hasTicketLink) đã đếm ở ô linkedOrders — không đếm lại ở đây,
      // nếu không số ô (12) lệch số thẻ phiếu đếm được khi cuộn (7).
      if (r.isTicketRow) s.tickets += 1;
      if (!r.isTicketRow && r.hasTicketLink) s.linkedOrders += 1;
      if (!r.hasPhone && !r.isTicketRow && !r.hasTicketLink) s.otherOrders += 1;
    }
  }
  for (const s of [g1, g2]) {
    s.paidPct = orderGroupPct(s.paid, s.total, 100);
    s.debtPct = orderGroupPct(s.debt, s.total, 0);
  }
  return { g1, g2, totalRows: rows.length, total: g1.total + g2.total, paid: g1.paid + g2.paid, debt: g1.debt + g2.debt };
}

export type OrderGroupCountableRow = {
  group: 1 | 2;
  status: OrderStatus;
  isPartialRefund: boolean;
};

/** Lọc danh sách theo tab nhóm (chia 2 tab 10/12 tối): chỉ giữ dòng thuộc
 *  nhóm đang chọn. Hàm thuần để test được; màn áp sau statusFilter + tìm
 *  kiếm hiện có, KHÔNG reset statusFilter/tìm kiếm khi đổi tab. */
export function filterRowsByGroup<T extends { group: 1 | 2 }>(rows: readonly T[], group: 1 | 2): T[] {
  return rows.filter((r) => r.group === group);
}

export type OrderGroupChipCounts = {
  all: number;
  paid: number;
  partial: number;
  partialRefund: number;
  cancelled: number;
  refunded: number;
};

/** Số đếm chip THANH TOÁN / HOÀN-HỦY theo tab nhóm đang chọn — tính từ cùng
 *  tập allRowVms như chip toàn cục cũ (status hiển thị + isPartialRefund từ
 *  computeOrderPaymentState, bằng isOrderPartialRefund), chỉ thêm lọc nhóm.
 *  Nếu giữ đếm toàn cục thì nhãn "Tất cả (28)" sai khi tab 1 chỉ hiện 16 thẻ. */
export function countRowsByGroup(
  rows: readonly OrderGroupCountableRow[],
  group: 1 | 2,
): OrderGroupChipCounts {
  const rs = filterRowsByGroup(rows, group);
  return {
    all: rs.filter((r) => r.status !== "cancelled" && r.status !== "refunded").length,
    paid: rs.filter((r) => r.status === "paid").length,
    partial: rs.filter((r) => r.status === "partial").length,
    partialRefund: rs.filter((r) => r.isPartialRefund).length,
    cancelled: rs.filter((r) => r.status === "cancelled").length,
    refunded: rs.filter((r) => r.status === "refunded").length,
  };
}

/** Dòng Đơn hàng đủ trường để lọc tìm kiếm/trạng thái/nhóm (VM của màn). */
export type OrderSearchRow = {
  ref: string;
  customerName: string;
  customerPhone: string;
  originYmd: string;
  createdAt: number;
  status: OrderStatus;
  isPartialRefund: boolean;
  group: 1 | 2;
  items: Array<{ name: string }>;
};

/** Phạm vi đếm/tổng của Đơn hàng (20/12, anh lệnh tìm qua mọi kỳ, nối đợt
 *  tìm phiếu 1200): query có nội dung → tìm toàn bộ dataset bất kể kỳ
 *  tháng/tuần/năm; query trống/chỉ khoảng trắng → lọc kỳ y hệt cũ. Số đếm
 *  chip/pill tính trên phạm vi này nên khi tìm, số khớp kết quả tìm kiếm
 *  theo nhóm/trạng thái, không còn số của kỳ đang chọn. */
export function orderSearchScopeRows<T extends OrderSearchRow>(
  rows: readonly T[],
  period: PeriodFilter,
  query: string,
): T[] {
  if (query.trim().length === 0) {
    return rows.filter((row) => inPeriodYmd(row.originYmd, period));
  }
  return rows.filter((row) =>
    matchesSearch(
      `${row.ref} ${row.customerName} ${row.customerPhone} ${row.items.map((i) => i.name).join(" ")}`,
      query,
    ),
  );
}

/** Danh sách Đơn hàng đang hiển thị: phạm vi trên + chip trạng thái + tab
 *  nhóm (lọc tường minh cả khi tìm vượt kỳ), sắp xếp như cũ. Một
 *  implementation duy nhất — component dùng chính hàm này. */
export function filterOrderRows<T extends OrderSearchRow>(
  rows: readonly T[],
  period: PeriodFilter,
  query: string,
  statusFilter: "all" | OrderStatus | "partialRefund",
  groupTab: 1 | 2,
): T[] {
  return orderSearchScopeRows(rows, period, query)
    // Đơn đã hủy/hoàn vẫn giữ trên server để audit nhưng không hiện trong
    // luồng đang làm việc. Có thể chọn chip tương ứng để xem lịch sử.
    .filter((row) => {
      if (statusFilter === "all") return row.status !== "cancelled" && row.status !== "refunded";
      if (statusFilter === "partialRefund") return row.isPartialRefund;
      return row.status === statusFilter;
    })
    .filter((row) => row.group === groupTab)
    .slice()
    .sort((a, b) => b.originYmd.localeCompare(a.originYmd) || b.createdAt - a.createdAt);
}

// Demo Android 5.0 (15/12, anh chốt): màn phụ của Giao dịch đổi áo cùng
// tông kính tối + vàng trên điện thoại/màn hẹp; Windows dùng V45.
const DEMO = {
  gold: "#0A7AFF",
  gold2: OBSIDIAN.secondary,
  text: "#0A0B0F",
  muted: "#5F646E",
  card: "#FFFFFF",
  cardSoft: "transparent",
  line: "rgba(110,155,200,0.45)",
  dark: "#0A0B0F",
  green: "#14663F",
  red: "#C2493E",
};

// Windows V45: áo tối demo chỉ cho nhánh rộng
// (>=860, Bán hàng >=900) — nền gần đen, thẻ kính .055-.09 bo 20-24, viền
// .14, lens pill, tiền/badge màu, CTA vàng. Phone/màn hẹp giữ nguyên:
const BADGE_TONES = {
  green: { bg: "#D9F2E4", fg: "#14663F" },
  orange: { bg: "#FBEED3", fg: "#8A5A00" },
  red: { bg: "#FBE7E3", fg: "#C2493E" },
  violet: { bg: "#E4EFFD", fg: "#0A5FC2" },
} as const;

// Thanh tiến độ gradient demo (blue -> gold), vẽ đoạn nội suy thay native
// module gradient (luật OTA 14/12).
function GradientBar({ pct, height = 8 }: { pct: number; height?: number }) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <View style={{ height, borderRadius: 99, backgroundColor: "#E4EFFD", overflow: "hidden" }}>
      <View style={{ width: `${clamped}%`, height, backgroundColor: OBSIDIAN.blue }} />
    </View>
  );
}

export default function OrdersScreen() {
  const baseColors = useColors();
  const bottomInset = useBottomInset();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const isPhone = useIsPhoneFrame();
  const colors = baseColors;
  const { dataset, period, syncing, notify, refreshState, addOrderPayment, addTicketPayment, cancelOrder, deleteOrder, refundOrder, returnOrderItems, unrefundOrder } = useStore();
  const { isAdmin } = useIsAdmin();
  // Đợt v2.0 (chế độ quầy): dòng "Lãi lần thu này · Lãi lũy kế" gate bằng showCost.
  const showCost = useShowCost();

  const [query, setQuery] = useState("");
  // v6 (09/12): 2 nhóm — thanh toán (all/paid/partial) và hoàn/hủy
  // (partialRefund/cancelled/refunded). "partialRefund" = hoàn 1 phần.
  const [statusFilter, setStatusFilter] = useState<"all" | OrderStatus | "partialRefund">("all");

  // Chia 2 tab theo nhóm (10/12 tối): 1 = Phụ kiện & dịch vụ, 2 = Điện thoại
  // & phiếu tiếp nhận. Mặc định 1 (khớp thứ tự section từ trên xuống).
  // Đổi tab chỉ đổi phạm vi hiển thị, KHÔNG reset statusFilter / tìm kiếm.
  const [groupTab, setGroupTab] = useState<1 | 2>(1);

  // Modal Thu thêm tiền
  const [payOrder, setPayOrder] = useState<Order | null>(null);
  // Dòng phiếu không đơn: thu nốt bằng addTicketPayment (không có orderId).
  const [payTicketRow, setPayTicketRow] = useState<TicketOnlyOrderRow | null>(null);
  const [payAmt, setPayAmt] = useState(0);
  // 22/12 vong 2: khong mac dinh phuong thuc thu/hoan tien.
  const [payMethod, setPayMethod] = useState<PaymentMethod | null>(null);
  const [payError, setPayError] = useState("");
  // v6: ghi chú điều chỉnh riêng — bắt buộc khi ADMIN thu vượt nợ.
  const [payAdjustmentNote, setPayAdjustmentNote] = useState("");
  // 20/12 (lỗi nặng 2): key chống thu/hoàn/trả trùng sinh lúc MỞ modal,
  // giữ cho mọi lần bấm trong cùng modal — mất response bấm lại dùng
  // lại key cũ, server dedupe trả kết quả cũ thay vì thu/hoàn trùng.
  const [payIdemKey, setPayIdemKey] = useState("");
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
  const [refundMethod, setRefundMethod] = useState<PaymentMethod | null>(null);
  const [refundError, setRefundError] = useState("");
  const [refundIdemKey, setRefundIdemKey] = useState("");

  // Modal Khôi phục đơn đã hoàn tiền (Unrefund)
  const [unrefundTarget, setUnrefundTarget] = useState<Order | null>(null);

  // Modal Trả hàng 1 phần (v6, ADMIN, chỉ đơn sống)
  const [returnTarget, setReturnTarget] = useState<Order | null>(null);
  const [returnAmount, setReturnAmount] = useState(0);
  const [returnRefund, setReturnRefund] = useState(0);
  const [returnReason, setReturnReason] = useState("");
  // V3 (09/12): món + số lượng trả lại (productId → qty) — đơn có món quản
  // tồn bắt buộc chọn món, không trả chung chung.
  const [returnItems, setReturnItems] = useState<Record<string, number>>({});
  const [returnIdemKey, setReturnIdemKey] = useState("");
  const [returnMethod, setReturnMethod] = useState<PaymentMethod | null>(null);
  const [returnError, setReturnError] = useState("");

  // Modal Xóa hẳn đơn ghi nhầm (LK3) — cả 2 scope (DELETE cũ server.js:3345,
  // router internalProcedure), KHÔNG chỉ ADMIN — comment cũ ghi sai quyền.
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);

  // Modal Hóa đơn chỉ-đọc (đợt v2.0): xem mã đầy đủ + chép mã đơn.
  const [invoiceRow, setInvoiceRow] = useState<OrderRowVM | null>(null);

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
    /** v6: % đã thu / % còn nợ, tổng sau trả hàng, tiền thu vượt (cảnh báo admin). */
    paidPercent: number;
    debtPercent: number;
    /** Ngày hẹn trả phần còn lại + số ngày quá hạn (10/12, cong-thuc-van-hanh):
        CHỈ hiển thị/đánh dấu, không sinh tiền, không giảm nợ. */
    dueDate: string | null;
    daysOverdue: number;
    adjustedTotal: number;
    returnedItemAmount: number;
    overpaymentAmount: number;
    isPartialRefund: boolean;
    /** Lãi từng lần thu + lãi lũy kế (10/12, hien-lai-lan-thu-1012): cộng lại
        từ journal, không tính mới — ẩn khi chưa có lãi thực hiện (đơn hủy/
        hoàn, phiếu chưa trả máy, đơn chưa thu đồng nào). */
    profitTimeline: PaymentProfitTimeline;
    items: Array<{ name: string; qty: number; price: number; warrantyMonths?: number }>;
    /** Đơn thật — undefined khi là dòng phiếu không đơn. */
    order?: Order;
    /** Dòng phiếu gốc — chỉ có khi là dòng phiếu không đơn. */
    ticketRow?: TicketOnlyOrderRow;
    restoredAt?: number;
    /** Nhóm tổng hợp 2 nhóm (10/12): 1 = Phụ kiện & dịch vụ, 2 = Điện thoại
        & phiếu tiếp nhận. Kèm cờ phục vụ 4 ô phụ mỗi nhóm. */
    group: 1 | 2;
    hasPhone: boolean;
    hasTicketLink: boolean;
    isTicketRow: boolean;
    kindCounts: OrderGroupKindCounts;
  };

  // Vị thế hiển thị thành phần phiếu↔đơn (17/12 vòng 3): thẻ đơn/status/
  // %/chip/tổng nhóm/modal thu thêm/hóa đơn đọc cùng một map này — hoàn
  // gắn orderId thu lại qua phiếu/giỏ mới thì thẻ hết nợ như tổng nợ,
  // không còn nút Thu thêm thu trùng.
  const displayStates = useMemo(
    () =>
      buildOrderDisplayPaymentStates(
        dataset?.orders ?? [],
        dataset?.tickets ?? [],
        dataset?.cash ?? [],
      ),
    [dataset?.orders, dataset?.tickets, dataset?.cash],
  );

  const allRowVms = useMemo(() => {
    const allOrders = dataset?.orders ?? [];
    const cash = dataset?.cash ?? [];
    const ticketRows = buildTicketOnlyOrderRows(allOrders, dataset?.tickets ?? [], cash);
    // Journal build 1 lần cho cả danh sách — lãi từng lần thu + lãi lũy kế
    // của mỗi đơn/phiếu cộng lại từ đây (10/12, hien-lai-lan-thu-1012).
    const journal = buildJournalEntries(allOrders, dataset?.tickets ?? [], cash);
    const vms: OrderRowVM[] = [
      ...allOrders.map((o) => {
        const st = computeOrderPaymentState(o, cash);
        const d = displayStates.get(o.id)!;
        return {
          key: `order:${o.id}`,
          ref: o.ref,
          // Badge theo vị thế thành phần phiếu↔đơn (17/12 vòng 3), không
          // đọc o.status thô cũng không đọc nợ riêng đơn.
          status: d.status,
          customerName: o.customerName,
          customerPhone: o.customerPhone,
          originYmd: orderOriginYmd(o),
          createdAt: o.createdAt,
          total: d.totalDue,
          // "Đã thu" theo thành phần: thu lại chéo nhánh đủ thì đã thu đủ
          // tổng thẻ; đơn hủy/hoàn giữ luật tổng thu 09/12 trong builder.
          paidTotal: d.paidTotal,
          balanceDue: d.balanceDue,
          refundAmount: d.refundAmount,
          paidPercent: d.paidPercent,
          debtPercent: d.debtPercent,
          dueDate: o.dueDate ?? null,
          daysOverdue: daysOverdue(o.dueDate),
          adjustedTotal: d.totalDue,
          returnedItemAmount: st.returnedItemAmount,
          overpaymentAmount: st.overpaymentAmount,
          isPartialRefund: d.isPartialRefund,
          profitTimeline: paymentProfitTimeline(o.id, journal, {
            sourceIds: d.profitSourceIds,
            expectedProfitTotal: d.expectedProfitTotal,
          }),
          items: o.items.map((it) => ({
            name: it.name,
            qty: it.qty,
            price: it.price,
            warrantyMonths: it.warranty?.months,
          })),
          ...orderGroupFlags(o),
          isTicketRow: false,
          order: o,
          restoredAt: o.restoredAt,
        } satisfies OrderRowVM;
      }),
      ...ticketRows.map((r) => {
        // Dòng phiếu: luật phiếu KHÔNG đổi (summarizeTicketPayment); chỉ tính
        // thêm % để vẽ cùng layout thẻ.
        // P6 (09/12): phiếu tổng 0đ → không còn gì phải trả = 100%/0%,
        // cùng luật với computeOrderPaymentState (trước đây hiện 0%/100%).
        // 09/12 (đợt phan-tram-hoan-du): phiếu đã hủy/hoàn (status cancelled/
        // refunded, vd thu 1 phần rồi hủy + hoàn) cũng 100%/0% vì balanceDue
        // đã = 0 — công thức cũ paidTotal/total cho 88,2%/11,8% sai.
        // Dùng chung paidDebtPercent (1 luật = 1 implementation).
        // 09/12 (đợt doi-chieu, V1): % chốt theo STORED status hủy/hoàn
        // (r.storedStatus), không theo display — display "paid" của phiếu
        // hoàn đủ thu đủ mà tính theo tỷ lệ thì vẫn ra 100% nhờ paidTotal
        // đã kẹp bằng total, nhưng đó là trùng hợp số học, không phải luật.
        const { paidPercent, debtPercent } = paidDebtPercent({
          isVoided: r.storedStatus === "cancelled" || r.storedStatus === "refunded",
          paidAmount: r.paidTotal,
          total: r.total,
        });
        return {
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
          paidPercent,
          debtPercent,
          dueDate: r.dueDate ?? null,
          daysOverdue: daysOverdue(r.dueDate),
          adjustedTotal: r.total,
          returnedItemAmount: 0,
          overpaymentAmount: 0,
          isPartialRefund: false,
          profitTimeline: paymentProfitTimeline(r.ticketId, journal),
          items: [{ name: r.itemName, qty: 1, price: r.total }],
          group: 2,
          hasPhone: false,
          hasTicketLink: false,
          isTicketRow: true,
          kindCounts: { phu_kien: 0, cuong_luc: 0, sim: 0, dich_vu: 0 },
          ticketRow: r,
        } satisfies OrderRowVM;
      }),
    ];
    return vms;
  }, [dataset?.orders, dataset?.tickets, dataset?.cash, displayStates]);

  // 20/12 (anh lệnh tìm Đơn hàng qua mọi kỳ): query có nội dung → phạm vi
  // là toàn bộ dataset khớp tìm kiếm, bỏ lọc kỳ; query trống → tập trong kỳ
  // y hệt cũ. Số đếm pill/chip tính trên phạm vi này, bảng tổng hợp tính
  // trên `rows` đang hiển thị (phạm vi + chip + tab nhóm) nên tổng/đếm khi
  // tìm khớp kết quả tìm kiếm, nhãn đổi sang "Kết quả tìm kiếm · mọi kỳ".
  const searching = query.trim().length > 0;
  const scopeRows = useMemo(
    () => orderSearchScopeRows(allRowVms, period, query),
    [allRowVms, period, query],
  );
  const rows = useMemo(
    () => filterOrderRows(allRowVms, period, query, statusFilter, groupTab),
    [allRowVms, period, query, statusFilter, groupTab],
  );

  // Số đếm trên pill từng nhóm — theo trạng thái hiển thị, như chip hiện có
  // (`counts`): "Tất cả" loại cancelled/refunded.
  const groupPillCounts = useMemo(() => {
    const count = (group: 1 | 2, st: "all" | "paid" | "partial") =>
      scopeRows.filter(
        (r) =>
          r.group === group &&
          (st === "all" ? r.status !== "cancelled" && r.status !== "refunded" : r.status === st),
      ).length;
    return {
      g1All: count(1, "all"),
      g1Paid: count(1, "paid"),
      g2All: count(2, "all"),
      g2Paid: count(2, "paid"),
      g2Partial: count(2, "partial"),
    };
  }, [scopeRows]);

  const groupSummary = useMemo(() => summarizeOrderGroups(rows), [rows]);

  // 17/12 (rà Sổ quỹ): tổng Đơn hàng lọc theo kỳ đang chọn + tab/chip —
  // nhãn phải ghi đúng kỳ, không ghi "Toàn thời gian". 20/12: khi đang tìm
  // (query có nội dung) tổng gồm mọi kỳ nên nhãn là "Kết quả tìm kiếm ·
  // mọi kỳ", không ghi kỳ đang chọn cho số gồm tháng khác. Riêng KPI
  // Còn nợ Windows là nợ TOÀN THỜI GIAN thật (computeDebtSummary không
  // lọc kỳ, cùng số Dashboard/Sổ quỹ/Khách nợ), không theo bộ lọc.
  const periodLabel =
    period.month === "all"
      ? `Cả năm ${period.year}`
      : period.mode === "week" && period.weekStart && period.weekEnd
        ? `${formatDisplayDate(period.weekStart)} – ${formatDisplayDate(period.weekEnd)}`
        : `Tháng ${period.month}/${period.year}`;
  const debtTotalAllTime = useMemo(
    () => computeDebtSummary(dataset?.orders ?? [], dataset?.tickets ?? [], dataset?.cash ?? []).totalDebt,
    [dataset?.orders, dataset?.tickets, dataset?.cash],
  );

  // Số đếm chip THANH TOÁN / HOÀN-HỦY — theo TAB NHÓM đang chọn (chia 2 tab
  // 10/12 tối): tính từ allRowVms lọc theo groupTab, dùng trạng thái hiển
  // thị (suy từ PaymentEvent, như chip toàn cục cũ) + isPartialRefund.
  // N1/V6 (09/12): đếm theo trạng thái hiển thị (suy từ PaymentEvent).
  const counts = useMemo(() => countRowsByGroup(scopeRows, groupTab), [scopeRows, groupTab]);

  // v6: 2 hàng chip tách riêng thanh toán và hoàn/hủy (đúng ảnh mẫu).
  // 11/12 (an-no-phu-kien): đơn Nhóm 1 KHÔNG có khái niệm nợ — chip "Còn nợ"
  // chỉ hiện ở tab Nhóm 2; tab Nhóm 1 chỉ còn Tất cả / Đã thu đủ.
  // Vong 3: Windows chip "Con no" LUON hien nhu demo (checker vong 2
  // bat thieu o tab Phu kien); bam khi dang o Nhom 1 thi chuyen sang
  // Nhom 2 (dien thoai/phieu moi co no — luat phu kien thu du giu nguyen).
  // Phone giu nguyen: chi Nhom 2 moi co chip Con no.
  const windowsDebtChip = !isPhone;
  const paymentChips: Array<{ key: "all" | OrderStatus; label: string }> = [
    { key: "all", label: isPhone ? `Tất cả (${counts.all})` : "Tất cả" },
    { key: "paid", label: isPhone ? `Đã thu đủ (${counts.paid})` : "Đã thu đủ" },
    ...(groupTab === 2 || windowsDebtChip
      ? [{ key: "partial" as const, label: isPhone ? `Còn nợ (${counts.partial})` : "Còn nợ" }]
      : []),
  ];
  const refundChips: Array<{ key: "partialRefund" | OrderStatus; label: string }> = [
    { key: "partialRefund", label: isPhone ? `Hoàn 1 phần (${counts.partialRefund})` : "Hoàn 1 phần" },
    { key: "cancelled", label: isPhone ? `Đã hủy (${counts.cancelled})` : "Đã hủy" },
    { key: "refunded", label: isPhone ? `Đã hoàn đủ (${counts.refunded})` : "Đã hoàn đủ" },
  ];

  function statusTone(st: OrderStatus) {
    if (st === "paid") return BADGE_TONES.green;
    if (st === "partial") return BADGE_TONES.red;
    if (st === "refunded") return BADGE_TONES.violet;
    return BADGE_TONES.orange;
  }

  function statusColor(st: OrderStatus) {
    if (st === "paid") return colors.success;
    if (st === "partial") return colors.warning;
    if (st === "refunded") return colors.primary;
    return colors.error;
  }

  // Bảng tổng hợp 2 nhóm — 1 hàm vẽ chung cho cả 2 section (chỉ khác config).
  // Pill là shortcut của chip trạng thái hiện có (map về `statusFilter`),
  // không tạo hệ lọc riêng. Nhóm 1 KHÔNG có metric/chuỗi nợ (xem screen-map §7).
  type SummaryPill = { key: string; label: string; active: boolean; target: "all" | OrderStatus };
  type SummaryMetric = { label: string; value: string; pct?: string; color?: string };
  function renderGroupSummary(cfg: {
    testID: string;
    num: string;
    title: string;
    sub: string;
    pills: SummaryPill[];
    metrics: SummaryMetric[];
    paidPct: number;
    ratioRightLabel: string;
    ratioRightValue: string;
    tiles: Array<{ label: string; value: string }>;
    note?: string;
  }) {
    return (
      <View
        testID={cfg.testID}
        style={[
          styles.sumSection,
          isWide && styles.sumSectionWide,
          isPhone
            ? { backgroundColor: DEMO.card, borderColor: DEMO.line, borderRadius: 21 }
            : { backgroundColor: colors.surface, borderColor: isWide ? colors.border : colors.primary },
        ]}
      >
        <View style={styles.sumHead}>
          <View style={[styles.sumNum, isWide && styles.sumNumWide, { backgroundColor: isPhone ? DEMO.gold : isWide ? "rgba(255,255,255,0.10)" : colors.primary, ...(isPhone ? { width: 46, height: 46, borderRadius: 14 } : null) }]}>
            <Text style={[styles.sumNumText, { color: isPhone ? "#FFFFFF" : DEMO.dark, ...(isPhone ? { fontSize: 17, fontWeight: "600" } : null) }]}>{cfg.num}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.sumTitle, { color: isPhone ? DEMO.text : colors.foreground }]}>{cfg.title}</Text>
            <Text style={[styles.sumSub, { color: isPhone ? DEMO.muted : colors.muted }]}>{cfg.sub}</Text>
          </View>
        </View>

        <View style={styles.sumPillRow}>
          <Text style={[styles.sumPillLabel, { color: isPhone ? DEMO.text : colors.foreground }]}>Thanh toán:</Text>
          {cfg.pills.map((p) => (
            <Pressable
              key={p.key}
              testID={`${cfg.testID}-pill-${p.key}`}
              onPress={() => setStatusFilter(p.target)}
              style={[
                styles.sumPill,
                isWide && styles.chipWide,
                isPhone
                  ? p.active
                    ? { backgroundColor: OBSIDIAN.fchipOn, borderColor: "transparent" }
                    : { backgroundColor: "transparent", borderColor: DEMO.line }
                  : {
                      backgroundColor: p.active ? colors.selectedBg : colors.background,
                      borderColor: p.active ? colors.selectedBorder : colors.border,
                    },
              ]}
            >
              <Text
                style={[
                  styles.sumPillText,
                  { color: isPhone ? (p.active ? OBSIDIAN.ink : DEMO.muted) : p.active ? (isWide ? "#FFFFFF" : colors.primary) : colors.foreground },
                ]}
              >
                {p.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View
          style={[
            styles.sumBox,
            isWide && styles.sumBoxWide,
            isPhone
              ? { backgroundColor: "transparent", borderColor: "transparent", borderWidth: 0, borderRadius: 0, padding: 0 }
              : { backgroundColor: colors.background, borderColor: isWide ? colors.border : colors.primary },
          ]}
        >
          <View style={styles.sumMetrics}>
            {cfg.metrics.map((m, idx) => (
              <View
                key={m.label}
                style={[
                  styles.sumMetric,
                  idx < cfg.metrics.length - 1 && {
                    borderRightWidth: 1,
                    borderRightColor: isPhone ? DEMO.line : colors.border,
                  },
                ]}
              >
                <Text style={[styles.sumMetricLabel, { color: isPhone ? DEMO.muted : colors.muted }]}>{m.label}</Text>
                <Text
                  style={[
                    styles.sumMetricValue,
                    {
                      color: isPhone
                        ? m.color
                          ? DEMO.red
                          : m.label.includes("Đã thu")
                            ? DEMO.green
                            : DEMO.text
                        : (m.color ?? colors.foreground),
                      fontSize: isWide ? 24 : 14,
                    },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {m.value}
                  {m.pct && isWide ? <Text style={{ color: m.color ?? colors.primary }}> {m.pct}</Text> : null}
                </Text>
                {/* Màn hẹp: % xuống dòng riêng — "1.500.000đ (13%)" không vừa
                    1 dòng trong ô metric 3 cột ở 390px (bị cắt "1.500.000..."). */}
                {m.pct && !isWide ? (
                  <Text style={{ color: isPhone ? DEMO.gold2 : (m.color ?? colors.primary), fontSize: 12, fontWeight: "800" }}>
                    {m.pct}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
          {isPhone ? (
            <GradientBar pct={cfg.paidPct} />
          ) : (
            <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${cfg.paidPct}%`, backgroundColor: colors.primary },
                ]}
              />
            </View>
          )}
          <View style={styles.percentRow}>
            <Text style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: 12 }}>
              Đã thu đạt{" "}
              <Text style={{ color: isPhone ? DEMO.gold2 : colors.primary, fontWeight: "800" }}>{cfg.paidPct}%</Text>
            </Text>
            <Text style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: 12 }}>
              {cfg.ratioRightLabel}{" "}
              <Text style={{ color: isPhone ? DEMO.gold2 : colors.primary, fontWeight: "800" }}>{cfg.ratioRightValue}</Text>
            </Text>
          </View>
        </View>

        <View style={styles.sumTiles}>
          {cfg.tiles.map((t) => (
            <View
              key={t.label}
                style={[
                styles.sumTile,
                {
                  backgroundColor: isPhone ? DEMO.cardSoft : colors.background,
                  borderColor: isPhone ? OBSIDIAN.divider : colors.border,
                  borderRadius: isPhone ? 14 : isWide ? 18 : 12,
                  padding: isWide ? 16 : undefined,
                  flexBasis: isWide ? "23%" : "47%",
                },
              ]}
            >
              <Text style={[styles.sumTileLabel, { color: isPhone ? DEMO.muted : colors.foreground }]}>{t.label}</Text>
              <Text style={[styles.sumTileValue, { color: isPhone ? DEMO.text : colors.primary }]}>{t.value}</Text>
            </View>
          ))}
        </View>
        {cfg.note ? (
          <Text style={[styles.sumNote, { color: isPhone ? DEMO.muted : colors.muted }]}>{cfg.note}</Text>
        ) : null}
      </View>
    );
  }

  return (
    <ScreenContainer edges={["left", "right"]}>
      <ToastBanner />
      <ScrollView
        style={isWide && !isPhone ? styles.scrollWide : { flex: 1, marginBottom: contentBottomPadding(bottomInset) - 12 }}
        contentContainerStyle={[
          styles.container,
          isWide && styles.containerWide,
          // Fix 15/12: padding đáy theo insets.bottom thật, vượt đỉnh nav nổi.
          !isWide && { paddingBottom: 16 },
          isPhone && { paddingHorizontal: 18, paddingTop: 8 },
        ]}
      >
        {/* Dọn sót cũ Android 14/12: điện thoại Đơn hàng là pane trong
            Giao dịch demo — bỏ tiêu đề cũ + Nhân viên quầy + Cập nhật
            (gom vào Hệ thống), thẻ kỳ dùng thẻ chung. Windows giữ cũ. */}
        {!isPhone ? (
          <V45Head
            eyebrow="ĐƠN HÀNG"
            title="Đơn hàng"
            sub="Bấm dòng để xem chi tiết, thu nợ, hủy hoặc hoàn tiền."
            compact={width <= 1500}
            right={null}
          />
        ) : (
          <View>
            <Text style={styles.demoEyebrow}>Giao dịch</Text>
            <Text style={styles.demoH1}>Đơn hàng</Text>
          </View>
        )}

        <View testID={!isPhone ? "windows-orders-toolbar" : undefined} style={!isPhone ? { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" } : undefined}>
        <View
          style={[
            styles.searchBox,
            isWide && styles.searchBoxWide,
            isPhone
              ? { backgroundColor: OBSIDIAN.panel, borderColor: OBSIDIAN.rim, borderRadius: 999, height: 48, paddingHorizontal: 14 }
              : { backgroundColor: V45.inputBg, borderColor: V45.line, borderRadius: 10, height: 40, paddingHorizontal: 11, width: 340, maxWidth: "100%", minWidth: 220, flexShrink: 1 },
          ]}
        >
          {isPhone ? <SquircleIcon name="search" size={32} /> : <V45Icon name="search" size={16} color={V45.muted} />}
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Tìm mã / khách"
            placeholderTextColor={isPhone ? "rgba(195,208,226,0.75)" : colors.muted}
            style={[styles.searchInput, { color: isPhone ? DEMO.text : colors.foreground, backgroundColor: isWide ? "transparent" : undefined }]}
          />
        </View>

        {isPhone ? <Text style={[styles.groupLabel, { color: DEMO.muted }]}>THANH TOÁN</Text> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {paymentChips.map((c) => {
            const active = statusFilter === c.key;
            return (
              <Pressable
                key={c.key}
                testID={!isPhone ? `windows-orders-chip-${c.key}` : undefined}
                onPress={() => { if (c.key === "partial" && groupTab !== 2) setGroupTab(2); setStatusFilter(c.key); }}
                style={[
                  styles.chip,
                  isPhone && styles.demoChip,
                  isWide && styles.chipWide,
                  isPhone
                    ? active
                      ? { backgroundColor: OBSIDIAN.fchipOn, borderColor: "transparent" }
                      : { backgroundColor: "transparent", borderColor: DEMO.line }
                    : {
                        backgroundColor: active ? "#FFFFFF" : colors.surface2,
                        borderColor: active ? "#FFFFFF" : colors.border,
                      },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: isPhone ? (active ? OBSIDIAN.ink : DEMO.muted) : active ? "#17181E" : colors.foreground },
                    isPhone && { fontWeight: "700" },
                  ]}
                >
                  {c.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {isPhone ? <Text style={[styles.groupLabel, { color: DEMO.muted }]}>HOÀN / HỦY ĐƠN</Text> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {refundChips.map((c) => {
            const active = statusFilter === c.key;
            return (
              <Pressable
                key={c.key}
                onPress={() => setStatusFilter(c.key)}
                style={[
                  styles.chip,
                  isPhone && styles.demoChip,
                  isWide && styles.chipWide,
                  isPhone
                    ? active
                      ? { backgroundColor: OBSIDIAN.fchipOn, borderColor: "transparent" }
                      : { backgroundColor: "transparent", borderColor: DEMO.line }
                    : {
                        backgroundColor: active ? "#FFFFFF" : colors.surface2,
                        borderColor: active ? "#FFFFFF" : colors.border,
                      },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: isPhone ? (active ? OBSIDIAN.ink : DEMO.muted) : active ? "#17181E" : colors.foreground },
                    isPhone && { fontWeight: "700" },
                  ]}
                >
                  {c.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        </View>

        {/* Bang tong hop thanh toan 2 nhom (10/12, ap-2-nhom-vao-app-1012):
            tinh tren cung tap `rows` dang hien thi (ky loc + tab/chip/tim
            kiem) nen tong theo ky va bo loc dang hien thi. Nhom 1 KHONG
            BAO GIO hien no — no chi o nhom 2. */}
        {isPhone ? (
        <View style={styles.periodLine}>
          <Text style={[styles.periodLineText, { color: isPhone ? DEMO.muted : colors.muted }]}>
            {searching ? "Kết quả tìm kiếm · " : "Thời gian: "}
            <Text style={{ color: isPhone ? DEMO.text : colors.foreground, fontWeight: "800" }}>{searching ? "mọi kỳ" : periodLabel}</Text>
          </Text>
          <Text style={[styles.periodLineText, { color: isPhone ? DEMO.muted : colors.muted }]}>
            {searching ? "Tổng theo kết quả tìm kiếm và bộ lọc đang hiển thị" : "Tổng theo kỳ và bộ lọc đang hiển thị"}
          </Text>
        </View>
        ) : (
          <>
          {searching ? <Text style={{ color: V45.muted, fontSize: 12 }}>Kết quả tìm kiếm · mọi kỳ</Text> : null}
          <V45Kpis
            items={[
              { label: "TỔNG ĐƠN", value: String(counts.all) },
              { label: "TỔNG GIÁ TRỊ ĐƠN", value: formatVnd(groupSummary.total) },
              { label: "ĐÃ THU", value: formatVnd(groupSummary.g1.paid + groupSummary.g2.paid) },
              { label: "CÒN NỢ", value: formatVnd(debtTotalAllTime), tone: debtTotalAllTime > 0 ? "#FFC46B" : undefined },
              { label: "HOÀN TIỀN", value: formatVnd(rows.reduce((sum, r) => sum + (r.refundAmount || 0), 0)) },
            ]}
          />
          </>
        )}

        {/* Chia 2 tab theo nhóm (10/12 tối): danh sách dưới từng tab chỉ chứa
            dòng của nhóm đó — trước đây 1 danh sách chung trộn cả 2 nhóm
            (video 19:23: dưới section nhóm 2 là thẻ DH0121 Dây X89 nhóm 1).
            Số (N) là số "Tất cả" của từng nhóm; 2 nút chia đều chiều rộng,
            dùng lại style chip (primary khi active). */}
        <View style={[styles.groupTabRow, !isPhone && { alignSelf: "flex-start" }]}>
          {([1, 2] as const).map((g) => {
            const active = groupTab === g;
            const n = g === 1 ? groupPillCounts.g1All : groupPillCounts.g2All;
            return (
              <Pressable
                key={g}
                testID={`group-tab-${g}`}
                onPress={() => setGroupTab(g)}
                style={[
                  styles.groupTabBtn,
                  isWide && styles.groupTabBtnWide,
                  isPhone
                    ? active
                      ? { backgroundColor: OBSIDIAN.fchipOn, borderColor: "transparent", borderRadius: 999, minHeight: 48, justifyContent: "center" }
                      : { backgroundColor: "transparent", borderColor: DEMO.line, borderRadius: 999 }
                    : {
                        backgroundColor: active ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.06)",
                        borderColor: "transparent",
                        flex: 0, minWidth: 230, paddingHorizontal: 16, borderRadius: 999,
                      },
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit={isPhone}
                  style={[
                    styles.groupTabText,
                    { color: isPhone ? (active ? OBSIDIAN.ink : DEMO.muted) : active ? "#FFFFFF" : V45.muted },
                  ]}
                >
                  {g === 1 ? `Phụ kiện & dịch vụ (${n})` : `Điện thoại & phiếu (${n})`}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {isPhone ? (groupTab === 1 ? renderGroupSummary({
          testID: "summary-group-1",
          num: "1",
          title: "Phụ kiện & dịch vụ",
          sub: "Chỉ hiển thị đơn phụ kiện, cường lực, SIM hoặc dịch vụ",
          pills: [
            { key: "all", label: `Tất cả (${groupPillCounts.g1All})`, active: statusFilter === "all", target: "all" },
            { key: "paid", label: `Đã thanh toán (${groupPillCounts.g1Paid})`, active: statusFilter === "paid", target: "paid" },
          ],
          metrics: [
            { label: "Tổng giá trị đơn", value: formatVnd(groupSummary.g1.total) },
            { label: "Đã thu thực tế", value: formatVnd(groupSummary.g1.paid), pct: `(${groupSummary.g1.paidPct}%)` },
          ],
          paidPct: groupSummary.g1.paidPct,
          ratioRightLabel: "Thanh toán đủ",
          ratioRightValue: `${groupSummary.g1.paidPct}%`,
          tiles: [
            { label: "Mặt hàng phụ kiện", value: `${groupSummary.g1.phuKien} mặt hàng` },
            { label: "Mặt hàng cường lực", value: `${groupSummary.g1.cuongLuc} mặt hàng` },
            { label: "Mặt hàng SIM", value: `${groupSummary.g1.sim} mặt hàng` },
            { label: "Mặt hàng dịch vụ", value: `${groupSummary.g1.dichVu} mặt hàng` },
          ],
        }) : renderGroupSummary({
          testID: "summary-group-2",
          num: "2",
          title: "Điện thoại & phiếu tiếp nhận",
          sub: "Hiển thị đầy đủ đơn bán iPhone/Android và phiếu sửa chữa",
          pills: [
            { key: "all", label: `Tất cả (${groupPillCounts.g2All})`, active: statusFilter === "all", target: "all" },
            { key: "paid", label: `Đã thu đủ (${groupPillCounts.g2Paid})`, active: statusFilter === "paid", target: "paid" },
            { key: "debt", label: `Còn nợ (${groupPillCounts.g2Partial})`, active: statusFilter === "partial", target: "partial" },
          ],
          metrics: [
            { label: "Tổng giá trị đơn", value: formatVnd(groupSummary.g2.total) },
            { label: "Đã thu thực tế", value: formatVnd(groupSummary.g2.paid), pct: `(${groupSummary.g2.paidPct}%)` },
            { label: "Còn phải thu", value: formatVnd(groupSummary.g2.debt), pct: `(${groupSummary.g2.debtPct}%)`, color: colors.warning },
          ],
          paidPct: groupSummary.g2.paidPct,
          ratioRightLabel: "Còn nợ",
          ratioRightValue: `${groupSummary.g2.debtPct}%`,
          tiles: [
            { label: "Đơn bán điện thoại", value: `${groupSummary.g2.phoneOrders} đơn` },
            { label: "Phiếu tiếp nhận sửa chữa", value: `${groupSummary.g2.tickets} phiếu` },
            { label: "Đơn + sửa liên kết", value: `${groupSummary.g2.linkedOrders} trường hợp` },
            { label: "Đơn khác", value: `${groupSummary.g2.otherOrders} đơn` },
          ],
          note: "Số liệu phân loại có thể giao nhau; không cộng các ô phụ để suy ra tổng đơn.",
        })) : null}

        {rows.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              isWide && styles.emptyCardWide,
              isPhone
                ? { backgroundColor: DEMO.card, borderColor: DEMO.line, borderRadius: 21 }
                : { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: 14 }}>
              {searching ? "Không tìm thấy đơn hàng nào khớp tìm kiếm trong nhóm này." : "Không có đơn hàng nào trong nhóm này khớp bộ lọc."}
            </Text>
          </View>
        ) : !isPhone ? (
          <View testID="windows-orders-table" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 18, overflow: "hidden", backgroundColor: colors.surface }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: "rgba(255,255,255,0.035)" }}>
              <Text style={{ width: 84, color: V45.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Mã đơn</Text>
              <Text style={{ width: 160, color: V45.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Khách</Text>
              <Text style={{ flex: 1, minWidth: 120, color: V45.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Nội dung</Text>
              <Text style={{ width: 112, textAlign: "right", color: V45.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Tổng</Text>
              <Text style={{ width: 112, textAlign: "right", color: V45.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Đã thu</Text>
              <Text style={{ width: 104, textAlign: "right", color: V45.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Còn nợ</Text>
              <Text style={{ width: 124, color: V45.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Trạng thái</Text>
              <Text style={{ width: 252, color: V45.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Thao tác</Text>
            </View>
            {rows.map((row) => {
              const order = row.order;
              const cash = dataset?.cash ?? [];
              const products = dataset?.products ?? [];
              const maxRefund = order ? orderRefundableAmount(order, cash) : 0;
              const unrefundCheck = order && order.status === "refunded" ? validateOrderUnrefund(order, products, cash) : null;
              const badgeColor = statusColor(row.status);
              const lifecycleTag = order ? orderLifecycleTag(order, cash) : (row.ticketRow?.lifecycleTag ?? null);
              const btn = (label: string, onPress: () => void, fg = colors.foreground, bg = "rgba(255,255,255,0.07)") => (
                <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
                  style={{ borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6, backgroundColor: bg }}>
                  <Text style={{ color: fg, fontSize: 11.5, fontWeight: "700" }}>{label}</Text>
                </Pressable>
              );
              return (
                <View key={row.key} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
                  <Text style={{ width: 84, color: colors.foreground, fontSize: 12.5, fontWeight: "800" }} numberOfLines={1}>{formatShortOrderCode(row.ref)}</Text>
                  <View style={{ width: 160, minWidth: 0 }}>
                    <Text style={{ color: colors.foreground, fontSize: 12.5, fontWeight: "600" }} numberOfLines={1}>{row.customerName || "Khách lẻ"}</Text>
                    <Text style={{ color: V45.muted, fontSize: 11 }} numberOfLines={1}>{formatDisplayDate(row.originYmd)}{row.customerPhone ? ` · ${row.customerPhone}` : ""}</Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 120 }}>
                    <Text style={{ color: V45.muted, fontSize: 12.5 }} numberOfLines={1}>{row.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</Text>
                    {shouldShowProfitLine(showCost, row.profitTimeline) ? (
                      <Text style={{ color: V45.muted, fontSize: 11 }} numberOfLines={1}>
                        Lãi lần thu này {formatVnd(row.profitTimeline.latestProfitThisPayment)} · {row.balanceDue > 0 ? "Lãi lũy kế tới giờ" : "Lãi lũy kế"} {formatVnd(row.profitTimeline.cumulativeProfit)}
                        {expectedProfitWhenPaidInFull(row.profitTimeline, row.balanceDue) !== null ? ` · Lời dự kiến khi thu đủ ${formatVnd(expectedProfitWhenPaidInFull(row.profitTimeline, row.balanceDue) ?? 0)}` : ""}
                      </Text>
                    ) : null}
                    {row.group === 2 && row.dueDate && row.balanceDue > 0 ? (
                      <Text style={{ color: row.daysOverdue > 0 ? colors.warning : V45.muted, fontSize: 11, fontWeight: "700" }} numberOfLines={1}>
                        Hẹn trả: {formatDisplayDate(row.dueDate)}{row.daysOverdue > 0 ? ` · Quá hạn ${row.daysOverdue} ngày` : ""}
                      </Text>
                    ) : null}
                    {(row.refundAmount ?? 0) > 0 ? <Text style={{ color: V45.muted, fontSize: 11 }} numberOfLines={1}>Đã hoàn {formatVnd(row.refundAmount ?? 0)}</Text> : null}
                    {row.overpaymentAmount > 0 ? <Text style={{ color: colors.error, fontSize: 11, fontWeight: "700" }} numberOfLines={1}>Thu vượt {formatVnd(row.overpaymentAmount)}</Text> : null}
                  </View>
                  <Text style={{ width: 112, textAlign: "right", color: colors.foreground, fontSize: 12.5, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{formatVnd(row.total)}</Text>
                  <Text style={{ width: 112, textAlign: "right", color: V45.muted, fontSize: 12.5, fontVariant: ["tabular-nums"] }}>{formatVnd(row.paidTotal)}</Text>
                  <Text style={{ width: 104, textAlign: "right", color: row.group === 2 && row.balanceDue > 0 ? "#FFC46B" : V45.muted, fontSize: 12.5, fontWeight: row.balanceDue > 0 ? "800" : "400", fontVariant: ["tabular-nums"] }}>
                    {row.group === 2 ? formatVnd(row.balanceDue) : "0đ"}
                  </Text>
                  <View style={{ width: 124, gap: 4, alignItems: "flex-start" }}>
                    <View style={[styles.badge, styles.badgeWide, { backgroundColor: badgeColor + "20", borderColor: badgeColor }]}>
                      <Text style={[styles.badgeText, { color: badgeColor }]}>{ORDER_STATUS_LABELS[row.status]}</Text>
                    </View>
                    {lifecycleTag ? (
                      <View style={[styles.badge, styles.badgeWide, { backgroundColor: statusColor(lifecycleTag) + "20", borderColor: statusColor(lifecycleTag) }]}>
                        <Text style={[styles.badgeText, { color: statusColor(lifecycleTag) }]}>{ORDER_STATUS_LABELS[lifecycleTag]}</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={{ width: 252, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {btn("Chi tiết", () => setInvoiceRow(row))}
                    {row.status === "partial" && order ? btn("+ Thu thêm", () => { setPayOrder(order); setPayIdemKey(newIdemKey()); setPayAmt(row.balanceDue); setPayMethod(null); setPayError(""); setPayAdjustmentNote(""); }, "#FFFFFF", "#164C39") : null}
                    {row.status === "partial" && row.ticketRow ? btn("+ Thu thêm", () => { setPayTicketRow(row.ticketRow ?? null); setPayIdemKey(newIdemKey()); setPayAmt(row.balanceDue); setPayMethod(null); setPayError(""); setPayAdjustmentNote(""); }, "#FFFFFF", "#164C39") : null}
                    {order && isAdmin && !isOrderVoided(order) && (row.status === "paid" || row.status === "partial") ? btn("Trả hàng", () => { setReturnTarget(order); setReturnIdemKey(newIdemKey()); setReturnAmount(0); setReturnRefund(0); setReturnReason(""); setReturnItems({}); setReturnMethod(null); setReturnError(""); }, colors.warning) : null}
                    {order && isAdmin && !isOrderVoided(order) && (row.status === "paid" || row.status === "partial") ? btn("Hủy đơn", () => { setCancelTarget(order); setCancelReason(""); }, "#FF8FB4", "rgba(255,92,92,0.14)") : null}
                    {order && !hasOrderMoneyTransaction(order, dataset?.cash ?? []) ? btn("Xóa hẳn", () => setDeleteTarget(order), "#FF8FB4", "rgba(255,92,92,0.14)") : null}
                    {order && isAdmin && order.status === "cancelled" && maxRefund > 0 ? btn(`Hoàn tiền ${formatVnd(maxRefund)}`, () => { setRefundTarget(order); setRefundIdemKey(newIdemKey()); setRefundAmt(maxRefund); setRefundMethod(null); setRefundError(""); }) : null}
                    {order && isAdmin && order.status === "refunded" && unrefundCheck?.ok ? btn("Khôi phục", () => setUnrefundTarget(order)) : null}
                  </View>
                </View>
              );
            })}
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
              // V1 (đợt doi-chieu 09/12): tag vòng đời cũng hiện cho dòng
              // phiếu (row.ticketRow.lifecycleTag) — như dòng đơn. Dòng đơn
              // đọc orderLifecycleTag, dòng phiếu đọc tag đã tính sẵn trong
              // buildTicketOnlyOrderRows (cùng luật display 20:04).
              const lifecycleTag = order ? orderLifecycleTag(order, cash) : (row.ticketRow?.lifecycleTag ?? null);

              return (
                <View
                  key={row.key}
                  style={[
                    styles.card,
                    isWide && styles.cardWide,
                    isPhone
                      ? { backgroundColor: DEMO.card, borderColor: DEMO.line, borderRadius: 18, padding: 16, gap: 14 }
                      : { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  {/* v6: thẻ đơn theo ảnh mẫu — tên khách, tổng lớn, thanh tiến độ, ô Đã thu (+ ô nợ ở Nhóm 2) */}
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.refRow}>
                        <Text style={[styles.custName, { color: isPhone ? DEMO.text : colors.foreground }]} numberOfLines={2}>
                          {row.customerName || "Khách lẻ"}
                        </Text>
                        <Text style={[styles.refTextSmall, { color: isPhone ? DEMO.gold2 : colors.primary }]}>
                          {formatShortOrderCode(row.ref)}
                        </Text>
                      </View>
                      <Text style={[styles.subLine, { color: isPhone ? DEMO.muted : colors.muted }]} numberOfLines={2}>
                        {row.items.map((i) => i.name).join(", ")}
                        {row.customerPhone ? ` · ${row.customerPhone}` : ""} · {formatDisplayDate(row.originYmd)}
                      </Text>
                      {row.ticketRow ? (
                        <Text style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: 11, fontWeight: "700" }}>
                          Thu tiền phiếu
                        </Text>
                      ) : null}
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <View
                        style={[
                          styles.badge, isWide && styles.badgeWide,
                          isPhone
                            ? [styles.demoBadge, { backgroundColor: statusTone(row.status).bg, borderColor: "transparent" }]
                            : { backgroundColor: badgeColor + "20", borderColor: badgeColor },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            isPhone && styles.demoBadgeText,
                            { color: isPhone ? statusTone(row.status).fg : badgeColor },
                          ]}
                        >
                          {ORDER_STATUS_LABELS[row.status]}
                        </Text>
                      </View>
                      {/* Tag phụ vòng đời (rà tổng 21:03 09/12, làm lại — phương án (a),
                          GIỮ luật 20:04): badge "Đã thanh toán" theo luật 20:04 nhưng
                          đơn đã hủy/hoàn thì thêm tag nhỏ ghi trạng thái vòng đời thật
                          ("Đã hoàn đủ"/"Đã hủy") để badge + tag + dòng "Đã hoàn" + nút
                          Khôi phục/Hoàn tiền kể cùng 1 câu chuyện. Chỉ hiện khi
                          display != stored (orderLifecycleTag). */}
                      {lifecycleTag ? (
                        <View
                          style={[
                            styles.badge, isWide && styles.badgeWide,
                            isPhone
                              ? [styles.demoBadge, { backgroundColor: statusTone(lifecycleTag).bg, borderColor: "transparent" }]
                              : {
                                  backgroundColor: statusColor(lifecycleTag) + "20",
                                  borderColor: statusColor(lifecycleTag),
                                },
                          ]}
                        >
                          <Text
                            style={[
                              styles.badgeText,
                              isPhone && styles.demoBadgeText,
                              { color: isPhone ? statusTone(lifecycleTag).fg : statusColor(lifecycleTag) },
                            ]}
                          >
                            {ORDER_STATUS_LABELS[lifecycleTag]}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>

                  <View>
                    <Text style={[styles.totalTextBig, isWide && { fontSize: 17 }, { color: isPhone ? DEMO.text : colors.foreground }]}>
                      {formatVnd(row.total)}
                    </Text>
                    <Text style={[styles.totalLabel, { color: isPhone ? DEMO.muted : colors.muted }]}>
                      Tổng đơn hàng
                      {row.returnedItemAmount > 0
                        ? ` · Đã trừ trả hàng ${formatVnd(row.returnedItemAmount)}`
                        : ""}
                    </Text>
                  </View>

                  {isPhone ? <GradientBar pct={row.paidPercent} /> : null}
                  {isPhone ? (
                  <View style={styles.percentRow}>
                    <Text style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: 12 }}>
                      Đã thanh toán{" "}
                      <Text style={{ color: isPhone ? DEMO.gold2 : colors.primary, fontWeight: "800" }}>
                        {row.paidPercent}%
                      </Text>
                    </Text>
                    {/* 11/12 (an-no-phu-kien): đơn Nhóm 1 KHÔNG có khái niệm
                        nợ — vế % phải chỉ hiện cho Nhóm 2. */}
                    {row.group === 2 ? (
                      <Text style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: 12 }}>
                        Còn nợ{" "}
                        <Text style={{ color: isPhone ? DEMO.red : colors.warning, fontWeight: "800" }}>
                          {row.debtPercent}%
                        </Text>
                      </Text>
                    ) : null}
                  </View>
                  ) : null}

                  <View style={styles.moneyBoxes}>
                    <View
                      style={[
                        styles.moneyBox,
                        isWide && styles.moneyBoxWide,
                        isPhone
                          ? { backgroundColor: "transparent", borderColor: "transparent", borderWidth: 0, borderRadius: 0, padding: 0 }
                          : { backgroundColor: "transparent", borderColor: "transparent" },
                      ]}
                    >
                      <Text style={[styles.moneyBoxLabel, { color: isPhone ? DEMO.muted : colors.muted }]}>Đã thu</Text>
                      <Text style={[styles.moneyBoxVal, { color: isPhone ? DEMO.green : colors.primary }]}>
                        {formatVnd(row.paidTotal)}
                      </Text>
                    </View>
                    {/* 11/12 (an-no-phu-kien): ô nợ chỉ hiện cho Nhóm 2;
                        Nhóm 1 chỉ còn ô "Đã thu" (flex: 1 nên tự rộng full). */}
                    {row.group === 2 ? (
                      <View
                        style={[
                          styles.moneyBox,
                          isWide && styles.moneyBoxWide,
                          isPhone
                            ? { backgroundColor: "transparent", borderColor: "transparent", borderWidth: 0, borderRadius: 0, padding: 0 }
                            : { backgroundColor: colors.background, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.moneyBoxLabel, { color: isPhone ? DEMO.muted : colors.muted }]}>Còn nợ</Text>
                        <Text style={[styles.moneyBoxVal, { color: isPhone ? DEMO.red : colors.warning }]}>
                          {formatVnd(row.balanceDue)}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Lãi lần thu này + lãi lũy kế (17/12 tỷ lệ tiền đã thu thật):
                      "lãi lần thu này" = lãi tỷ lệ của lần thu gần nhất;
                      "lãi lũy kế tới giờ" = lãi tổng × đã thu/tổng phải thu
                      (thu đủ mới là lãi cuối đơn). Ẩn khi chưa có lãi thực hiện (đơn
                      hủy/hoàn, phiếu chưa trả máy, đơn chưa thu đồng nào).
                      CHỈ ADMIN thấy (sửa lỗi Nặng 10/12): SALES không được
                      thấy vốn/lời (luật 08/12) — journal client-side của
                      SALES đã bị lược cost → 0 nên lãi tính lại sẽ sai. */}
                  {shouldShowProfitLine(showCost, row.profitTimeline) ? (
                    <Text style={{ color: colors.muted, fontSize: 12 }}>
                      Lãi lần thu này{" "}
                      <Text
                        style={{
                          color:
                            row.profitTimeline.latestProfitThisPayment >= 0
                              ? colors.success
                              : colors.error,
                          fontWeight: "800",
                        }}
                      >
                        {formatVnd(row.profitTimeline.latestProfitThisPayment)}
                      </Text>{" "}
                      · {row.balanceDue > 0 ? "Lãi lũy kế tới giờ" : "Lãi lũy kế"}{" "}
                      <Text
                        style={{
                          color:
                            row.profitTimeline.cumulativeProfit >= 0 ? colors.success : colors.error,
                          fontWeight: "800",
                        }}
                      >
                        {formatVnd(row.profitTimeline.cumulativeProfit)}
                      </Text>
                      {/* Còn nợ thì hiện thêm lãi tổng dự kiến khi thu đủ
                          cạnh lãi lũy kế tỷ lệ tới giờ. */}
                      {expectedProfitWhenPaidInFull(row.profitTimeline, row.balanceDue) !== null ? (
                        <>
                          {" "}· Lời dự kiến khi thu đủ{" "}
                          <Text
                            style={{
                              color:
                                (expectedProfitWhenPaidInFull(row.profitTimeline, row.balanceDue) ?? 0) >= 0
                                  ? colors.success
                                  : colors.error,
                              fontWeight: "800",
                            }}
                          >
                            {formatVnd(expectedProfitWhenPaidInFull(row.profitTimeline, row.balanceDue) ?? 0)}
                          </Text>
                        </>
                      ) : null}
                    </Text>
                  ) : null}

                  {/* Ngày hẹn trả + quá hạn (10/12, cong-thuc-van-hanh):
                      chỉ hiện khi còn nợ và có ngày hẹn; ngày hẹn KHÔNG tự
                      sinh tiền — nợ chỉ giảm khi nhập Payment thật.
                      11/12 (an-no-phu-kien): chỉ Nhóm 2 mới có khái niệm nợ. */}
                  {row.group === 2 && row.dueDate && row.balanceDue > 0 ? (
                    <Text
                      style={{
                        color: row.daysOverdue > 0 ? colors.warning : colors.muted,
                        fontSize: 12,
                        fontWeight: "700",
                      }}
                    >
                      Hẹn trả: {formatDisplayDate(row.dueDate)}
                      {row.daysOverdue > 0 ? ` · Quá hạn ${row.daysOverdue} ngày` : ""}
                    </Text>
                  ) : null}

                  {/* 11/12 (an-no-phu-kien): badge "Chưa thu đủ" là yếu tố nợ —
                      chỉ Nhóm 2 mới hiện; nhánh "Đã hoàn" sau đó giữ nguyên. */}
                  {row.status === "partial" && row.group === 2 ? (
                    <View style={{ flexDirection: "row" }}>
                      <View style={[styles.badge, isWide && styles.badgeWide, { backgroundColor: colors.warning + "20", borderColor: colors.warning }]}>
                        <Text style={[styles.badgeText, { color: colors.warning }]}>• Chưa thu đủ</Text>
                      </View>
                    </View>
                  ) : (row.refundAmount ?? 0) > 0 ? (
                    // V1c (đợt doi-chieu 09/12): dòng "Đã hoàn" hiện khi có
                    // tiền hoàn thật (refundAmount > 0), kể cả hoàn 1 phần.
                    // Trước đây chỉ hiện khi status stored = "refunded" nên
                    // đơn/phiếu hủy hoàn 1 phần (vd hoàn 500k/1.7M) không
                    // hiện số đã hoàn ở đâu trên thẻ. Đơn hoàn đủ thu đủ
                    // (display "paid") vẫn hiện nhờ nhánh này — không cần
                    // đọc stored riêng.
                    <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "700" }}>
                      Đã hoàn {formatVnd(row.refundAmount ?? 0)}
                    </Text>
                  ) : null}

                  {row.overpaymentAmount > 0 ? (
                    <Text style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>
                      ⚠ Thu vượt {formatVnd(row.overpaymentAmount)} so với tổng đơn — cần Quản trị viên xử lý.
                    </Text>
                  ) : null}

                  {/* Chi tiết dòng hàng */}
                  <View
                    style={[
                      styles.itemsBox,
                      isPhone
                        ? { backgroundColor: "transparent", borderColor: "transparent", borderWidth: 0, borderRadius: 0, padding: 0 }
                        : { backgroundColor: "transparent", borderColor: "transparent", borderWidth: 0, padding: 0 },
                    ]}
                  >
                    {row.items.map((it, idx) => (
                      <View key={`${row.key}-${idx}`} style={styles.itemLine}>
                        <Text style={[styles.itemName, { color: isPhone ? DEMO.text : colors.foreground }]}>
                          {it.qty}× {it.name}
                          {it.warrantyMonths ? ` (BH ${it.warrantyMonths}T)` : ""}
                        </Text>
                        <Text style={[styles.itemPrice, { color: isPhone ? DEMO.muted : colors.muted }]}>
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
                    <Pressable
                      onPress={() => setInvoiceRow(row)}
                      style={[
                        styles.actBtnOutline, isPhone && styles.obsidianBtnPhone,
                        isPhone
                          ? { borderColor: DEMO.line, backgroundColor: "transparent", borderRadius: 999 }
                          : { borderColor: colors.border },
                      ]}
                    >
                      <Text style={{ color: isPhone ? DEMO.text : colors.foreground, fontSize: 12, fontWeight: "700" }}>
                        Xem hóa đơn
                      </Text>
                    </Pressable>
                    {row.status === "partial" && order ? (
                      <Pressable
                        onPress={() => {
                          setPayOrder(order);
                          setPayIdemKey(newIdemKey());
                          setPayAmt(row.balanceDue);
                          setPayMethod(null);
                          setPayError("");
                          setPayAdjustmentNote("");
                        }}
                        style={[
                          styles.actBtnFull, isPhone && styles.obsidianBtnPhone,
                          isPhone
                            ? { backgroundColor: DEMO.gold, borderRadius: 999 }
                            : { backgroundColor: colors.primary },
                        ]}
                      >
                        <Text style={[styles.actBtnTextWhite, isPhone && { color: "#FFFFFF" }]}>+ Thu thêm tiền</Text>
                      </Pressable>
                    ) : null}

                    {row.status === "partial" && row.ticketRow ? (
                      <Pressable
                        onPress={() => {
                          setPayTicketRow(row.ticketRow ?? null);
                          setPayIdemKey(newIdemKey());
                          setPayAmt(row.balanceDue);
                          setPayMethod(null);
                          setPayError("");
                          setPayAdjustmentNote("");
                        }}
                        style={[
                          styles.actBtnFull, isPhone && styles.obsidianBtnPhone,
                          isPhone
                            ? { backgroundColor: DEMO.gold, borderRadius: 999 }
                            : { backgroundColor: colors.primary },
                        ]}
                      >
                        <Text style={[styles.actBtnTextWhite, isPhone && { color: "#FFFFFF" }]}>+ Thu thêm tiền</Text>
                      </Pressable>
                    ) : null}

                    {/* v6: Trả hàng 1 phần (ADMIN, đơn sống) — giảm tổng phải thu + hoàn kho.
                        09/12 (chip 20:04): chốt theo stored status (không
                        hủy/hoàn), không theo display — đơn hoàn đủ mà thu đủ
                        thì display "paid" nhưng KHÔNG được Trả hàng nữa. */}
                    {order && isAdmin && !isOrderVoided(order) && (row.status === "paid" || row.status === "partial") ? (
                      <Pressable
                        onPress={() => {
                          setReturnTarget(order);
                          setReturnIdemKey(newIdemKey());
                          setReturnAmount(0);
                          setReturnRefund(0);
                          setReturnReason("");
                          setReturnItems({});
                          setReturnMethod(null);
                          setReturnError("");
                        }}
                        style={[
                          styles.actBtnOutline, isPhone && styles.obsidianBtnPhone,
                          isPhone
                            ? { borderColor: DEMO.line, backgroundColor: BADGE_TONES.orange.bg, borderRadius: 999 }
                            : { borderColor: colors.warning },
                        ]}
                      >
                        <Text style={{ color: isPhone ? BADGE_TONES.orange.fg : colors.warning, fontSize: 12, fontWeight: "700" }}>
                          Trả hàng
                        </Text>
                      </Pressable>
                    ) : null}

                    {/* Hủy/Hoàn/Khôi phục đơn là mutation chỉ-ADMIN trên server
                        (cancelOrder/refundOrder/unrefundOrder — không có
                        trong server cũ) nên ẩn với SALES; SALES chỉ thu nốt
                        nợ (đơn qua addOrderPayment, dòng phiếu qua
                        addTicketPayment) ở trên. Riêng "Xóa hẳn" là DELETE
                        đơn kiểu cũ (server.js:3345, cả 2 scope) nên
                        hiện cho cả SALES. */}
                    {/* 09/12 (chip 20:04): "Hủy đơn" chỉ đơn sống (stored,
                        như Trả hàng) — đơn hoàn đủ mà thu đủ thì display
                        "paid" nhưng KHÔNG được Hủy nữa. */}
                    {order && isAdmin && !isOrderVoided(order) && (row.status === "paid" || row.status === "partial") ? (
                      <Pressable
                        onPress={() => {
                          setCancelTarget(order);
                          setCancelReason("");
                        }}
                        style={[
                          styles.actBtnOutline, isPhone && styles.obsidianBtnPhone,
                          isPhone
                            ? { borderColor: DEMO.line, backgroundColor: BADGE_TONES.red.bg, borderRadius: 999 }
                            : { borderColor: colors.error },
                        ]}
                      >
                        <Text style={{ color: isPhone ? BADGE_TONES.red.fg : colors.error, fontSize: 12, fontWeight: "700" }}>
                          Hủy đơn
                        </Text>
                      </Pressable>
                    ) : null}

                    {/* LK3 (07/12) — xóa hẳn đơn ghi nhầm: đơn + mọi dòng sổ
                        quỹ của đơn biến mất, phiếu liên kết (nếu có) sống
                        tiếp và gỡ link. Luật cũ DELETE /api/orders/:id cho
                        cả 2 scope nên hiện cho cả SALES. 10/12
                        (kiem-truoc-dang-vc31-1012, điểm 3): CHỈ hiện khi đơn
                        CHƯA phát sinh giao dịch tiền — đơn đã thu/hoàn tiền
                        thì ẩn, dùng Hủy đơn + Hoàn tiền để giữ lịch sử
                        (server cũng chặn 409). */}
                    {order && !hasOrderMoneyTransaction(order, dataset?.cash ?? []) ? (
                      <Pressable
                        onPress={() => setDeleteTarget(order)}
                        style={[
                          styles.actBtnOutline, isPhone && styles.obsidianBtnPhone,
                          isPhone
                            ? { borderColor: DEMO.line, backgroundColor: BADGE_TONES.red.bg, borderRadius: 999 }
                            : { borderColor: colors.error },
                        ]}
                      >
                        <Text style={{ color: isPhone ? BADGE_TONES.red.fg : colors.error, fontSize: 12, fontWeight: "700" }}>
                          Xóa hẳn
                        </Text>
                      </Pressable>
                    ) : null}

                    {/* 09/12 (chip 20:04): "Hoàn tiền" chốt theo stored
                        status — đơn hủy mà thu đủ thì display "paid" nhưng
                        vẫn được hoàn tiền (tiền giữ ròng > 0). */}
                    {order && isAdmin && order.status === "cancelled" && maxRefund > 0 ? (
                      <Pressable
                        onPress={() => {
                          setRefundTarget(order);
                          setRefundIdemKey(newIdemKey());
                          setRefundAmt(maxRefund);
                          setRefundMethod(null);
                          setRefundError("");
                        }}
                        style={[styles.actBtn, isPhone && styles.obsidianBtnPhone, { backgroundColor: colors.primary }]}
                      >
                        <Text style={[styles.actBtnTextWhite, isPhone && { color: "#FFFFFF" }]}>
                          Hoàn tiền (tối đa {formatVnd(maxRefund)})
                        </Text>
                      </Pressable>
                    ) : null}

                    {/* 09/12 (chip 20:04): "Khôi phục" chốt theo stored
                        status — đơn hoàn đủ mà thu đủ thì display "paid"
                        nhưng vẫn khôi phục được (unrefund). */}
                    {order && isAdmin && order.status === "refunded" ? (
                      <View style={{ flex: 1, gap: 6 }}>
                        <Pressable
                          disabled={!unrefundCheck?.ok}
                          onPress={() => setUnrefundTarget(order)}
                          style={[
                            styles.actBtn, isPhone && styles.obsidianBtnPhone,
                            {
                              // V1 (checker NO-GO pha 1): khi tắt, nền border nay là
                              // #E2E8F0 rất nhạt nên chữ/icon trắng tàng hình. Khi
                              // tắt dùng chữ + icon colors.muted (tương phản ~3.9:1
                              // trên nền border) và BỎ opacity 0.7 — opacity làm
                              // mờ cả chữ lẫn nền, kéo tương phản xuống ~2.2:1.
                              // Nền nhạt + chữ muted đã đủ nhận ra là nút tắt.
                              backgroundColor: unrefundCheck?.ok ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <IconSymbol
                            name="arrow.counterclockwise"
                            size={15}
                            color={unrefundCheck?.ok ? (isPhone ? "#FFFFFF" : "#FFFFFF") : colors.muted}
                          />
                          <Text style={[styles.actBtnTextWhite, isPhone && unrefundCheck?.ok && { color: "#FFFFFF" }, !unrefundCheck?.ok && { color: colors.muted }]}>
                            Khôi phục đơn đã hoàn tiền
                          </Text>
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

        {/* Hộp quy tắc hiển thị (ảnh mẫu) — Windows V45 bỏ chữ phụ */}
        {isPhone ? (
        <>
        <View
          style={[
            styles.ruleBox,
            isPhone
              ? { backgroundColor: DEMO.card, borderColor: DEMO.line, borderRadius: 21 }
              : { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.ruleTitle, { color: isPhone ? DEMO.text : colors.foreground }]}>Quy tắc hiển thị</Text>
          <Text style={[styles.ruleText, { color: isPhone ? DEMO.muted : colors.muted }]}>
            "Còn nợ" là tiền khách chưa thanh toán. "Hoàn 1 phần" là khách đã trả lại một phần hàng hoặc đã
            được hoàn một phần tiền. Chỉ "Còn nợ" với "Hoàn 1 phần" là không dùng chung — đơn đang còn nợ chỉ
            hiện ở "Còn nợ"; đơn đã thu đủ hoặc đã hủy mà hoàn 1 phần thì hiện ở cả 2 nhóm.
          </Text>
        </View>

        <View style={{ gap: 2 }}>
          <Text style={[styles.footLine, { color: isPhone ? DEMO.text : colors.foreground }]}>
            Đã thu đủ = <Text style={{ color: isPhone ? DEMO.muted : colors.muted }}>đã thu 100% tổng đơn.</Text>
          </Text>
          {/* 11/12 (an-no-phu-kien): dòng định nghĩa "Còn nợ" chỉ hiện ở tab
              Nhóm 2 — tab Nhóm 1 không có khái niệm nợ. */}
          {groupTab === 2 ? (
            <Text style={[styles.footLine, { color: isPhone ? DEMO.text : colors.foreground }]}>
              Còn nợ = <Text style={{ color: isPhone ? DEMO.muted : colors.muted }}>nợ đã xác nhận lúc trả tiền — trả thiếu hoặc chưa trả đồng nào lúc xác nhận thì phần thiếu thành nợ, còn số dư phải thu.</Text>
            </Text>
          ) : null}
          <Text style={[styles.footLine, { color: isPhone ? DEMO.text : colors.foreground }]}>
            Hoàn 1 phần = <Text style={{ color: isPhone ? DEMO.muted : colors.muted }}>phát sinh trả hàng hoặc hoàn tiền sau bán.</Text>
          </Text>
        </View>
        </>
        ) : null}
      </ScrollView>

      {/* Modal Thu thêm tiền */}
      <Modal statusBarTranslucent navigationBarTranslucent
        visible={Boolean(payOrder || payTicketRow)}
        transparent
        animationType="none"
        onRequestClose={() => {
          setPayOrder(null);
          setPayTicketRow(null);
          bankQr.reset();
        }}
      >
        <View style={[styles.modalBackdrop, !isPhone && styles.modalBackdropWide]}>
          <View style={[styles.modalCard, !isPhone && styles.modalCardWide, isPhone && styles.obsidianModalPhone, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, !isPhone && styles.modalTitleWide, { color: colors.foreground }]}>
              Thu thêm cho {payOrder ? `đơn ${payOrder.ref}` : payTicketRow?.ref}
            </Text>
            {/* 11/12 (an-no-phu-kien): dòng số nợ chỉ hiện khi đơn là Nhóm 2
                (hoặc dòng phiếu — luôn Nhóm 2); đơn Nhóm 1 không lộ số nợ. */}
            {(!payOrder || classifyOrderGroup(payOrder) === 2) ? (
              <Text style={{ color: colors.muted, fontSize: 13 }}>
                Còn nợ{" "}
                {formatVnd(
                  payOrder
                    ? displayStates.get(payOrder.id)?.balanceDue ?? 0
                    : payTicketRow?.balanceDue ?? 0,
                )}
              </Text>
            ) : null}
            {payOrder && computeOrderPaymentState(payOrder, dataset?.cash ?? []).returnedItemAmount > 0 ? (
              <Text style={{ color: colors.muted, fontSize: 13 }}>
                Tổng sau trả hàng{" "}
                {formatVnd(computeOrderPaymentState(payOrder, dataset?.cash ?? []).adjustedTotal)}
              </Text>
            ) : null}
            <MoneyInput label="Số tiền thu" value={payAmt} onChangeValue={setPayAmt} />
            {payError ? (
              <Text style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>{payError}</Text>
            ) : null}
            {payOrder &&
            payAmt > (displayStates.get(payOrder.id)?.balanceDue ?? 0) ? (
              <View style={{ gap: 6 }}>
                <Text style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>
                  Số tiền thu vượt quá công nợ còn lại. Chỉ Quản trị viên mới được thu vượt khi có ghi chú
                  điều chỉnh riêng.
                </Text>
                {isAdmin ? (
                  <TextInput
                    value={payAdjustmentNote}
                    onChangeText={setPayAdjustmentNote}
                    placeholder="Ghi chú điều chỉnh (bắt buộc khi thu vượt)..."
                    placeholderTextColor={colors.muted}
                    style={[styles.textInput, isPhone && styles.obsidianInputPhone, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                  />
                ) : null}
              </View>
            ) : null}
            <View style={styles.twoCol}>
              {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setPayMethod(m)}
                  style={[
                    styles.methodBtn, isPhone && styles.obsidianMethodPhone,
                    {
                      backgroundColor: payMethod === m ? colors.selectedBg : colors.background,
                      borderColor: payMethod === m ? colors.selectedBorder : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: payMethod === m ? colors.primary : colors.foreground, fontWeight: "700" }}>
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
                  styles.methodBtn, isPhone && styles.obsidianMethodPhone,
                  { borderColor: colors.primary, backgroundColor: colors.primary, opacity: bankQr.creating ? 0.6 : 1 },
                ]}
              >
                <Text style={{ color: isPhone ? "#FFFFFF" : "#FFFFFF", fontWeight: "700" }}>
                  {bankQr.creating ? "Đang tạo..." : "Tạo mã QR"}
                </Text>
              </Pressable>
            ) : null}
            {bankQr.createError ? (
              <Text style={{ color: colors.error, fontSize: 12 }}>{bankQr.createError}</Text>
            ) : null}
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => {
                  setPayOrder(null);
                  setPayTicketRow(null);
                  bankQr.reset();
                }}
                style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { borderColor: colors.border }]}
              >
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
              <Pressable
                disabled={syncing}
                onPress={async () => {
                  if (payAmt > 0 && !payMethod) {
                    setPayError("Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi thu tiền.");
                    notify("error", "Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi thu tiền.");
                    return;
                  }
                  setPayError("");
                  // Dòng phiếu không đơn: thu nốt bằng luồng thu phiếu đã có
                  // (addTicketPayment) — server chặn vượt dư nợ, không tạo
                  // đơn mới, không tạo dòng tiền trùng.
                  if (payTicketRow) {
                    await addTicketPayment({ ticketId: payTicketRow.ticketId, amount: payAmt, method: payMethod ?? "tien_mat", idempotencyKey: payIdemKey });
                    setPayTicketRow(null);
                    bankQr.reset();
                    return;
                  }
                  if (!payOrder) return;
                  await addOrderPayment({
                    orderId: payOrder.id,
                    amount: payAmt,
                    method: payMethod ?? "tien_mat",
                    adjustmentNote: payAdjustmentNote.trim() || undefined,
                    idempotencyKey: payIdemKey,
                  });
                  setPayOrder(null);
                  setPayAdjustmentNote("");
                  bankQr.reset();
                }}
                style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { backgroundColor: colors.success, borderColor: colors.success }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Xác nhận thu</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Hủy đơn */}
      <Modal statusBarTranslucent navigationBarTranslucent visible={Boolean(cancelTarget)} transparent animationType="none" onRequestClose={() => setCancelTarget(null)}>
        <View style={[styles.modalBackdrop, !isPhone && styles.modalBackdropWide]}>
          <View style={[styles.modalCard, !isPhone && styles.modalCardWide, isPhone && styles.obsidianModalPhone, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, !isPhone && styles.modalTitleWide, { color: colors.foreground }]}>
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
              style={[styles.textInput, isPhone && styles.obsidianInputPhone, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            />
            <View style={styles.modalActions}>
              <Pressable onPress={() => setCancelTarget(null)} style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Quay lại</Text>
              </Pressable>
              <Pressable
                disabled={syncing}
                onPress={async () => {
                  if (!cancelTarget) return;
                  await cancelOrder({ orderId: cancelTarget.id, reason: cancelReason || "Hủy đơn hàng" });
                  setCancelTarget(null);
                }}
                style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { backgroundColor: colors.error, borderColor: colors.error }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Xác nhận hủy</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Hoàn tiền */}
      <Modal statusBarTranslucent navigationBarTranslucent visible={Boolean(refundTarget)} transparent animationType="none" onRequestClose={() => setRefundTarget(null)}>
        <View style={[styles.modalBackdrop, !isPhone && styles.modalBackdropWide]}>
          <View style={[styles.modalCard, !isPhone && styles.modalCardWide, isPhone && styles.obsidianModalPhone, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, !isPhone && styles.modalTitleWide, { color: colors.foreground }]}>
              Hoàn tiền đơn {refundTarget?.ref}
            </Text>
            <MoneyInput
              label="Số tiền hoàn lại cho khách"
              value={refundAmt}
              onChangeValue={setRefundAmt}
              helperText="Hệ thống tự chặn không cho hoàn vượt quá số tiền khách đã thực đóng."
            />
            {refundError ? (
              <Text style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>{refundError}</Text>
            ) : null}
            <View style={styles.twoCol}>
              {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setRefundMethod(m)}
                  style={[
                    styles.methodBtn, isPhone && styles.obsidianMethodPhone,
                    {
                      backgroundColor: refundMethod === m ? colors.selectedBg : colors.background,
                      borderColor: refundMethod === m ? colors.selectedBorder : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: refundMethod === m ? colors.primary : colors.foreground, fontWeight: "700" }}>
                    {m === "tien_mat" ? "Tiền mặt" : "Chuyển khoản"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.modalActions}>
              <Pressable onPress={() => setRefundTarget(null)} style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
              <Pressable
                disabled={syncing}
                onPress={async () => {
                  if (!refundTarget) return;
                  if (refundAmt > 0 && !refundMethod) {
                    setRefundError("Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi hoàn tiền.");
                    notify("error", "Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi hoàn tiền.");
                    return;
                  }
                  setRefundError("");
                  await refundOrder({ orderId: refundTarget.id, amount: refundAmt, method: refundMethod ?? "tien_mat", idempotencyKey: refundIdemKey });
                  setRefundTarget(null);
                }}
                style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { backgroundColor: colors.primary, borderColor: colors.primary }, !isPhone && ({ backgroundImage: V45_PRIMARY_GRADIENT, borderColor: "transparent" } as never)]}
              >
                <Text style={{ color: isPhone ? "#FFFFFF" : "#FFFFFF", fontWeight: "700" }}>Ghi nhận hoàn tiền</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Trả hàng 1 phần (v6, ADMIN, chỉ đơn sống) */}
      <Modal statusBarTranslucent navigationBarTranslucent visible={Boolean(returnTarget)} transparent animationType="none" onRequestClose={() => setReturnTarget(null)}>
        <View style={[styles.modalBackdrop, !isPhone && styles.modalBackdropWide]}>
          <View style={[styles.modalCard, !isPhone && styles.modalCardWide, isPhone && styles.obsidianModalPhone, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, !isPhone && styles.modalTitleWide, { color: colors.foreground }]}>
              Trả hàng đơn {returnTarget?.ref}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              Tiệm đang giữ{" "}
              {formatVnd(returnTarget ? computeOrderPaymentState(returnTarget, dataset?.cash ?? []).netCashHeld : 0)}
              {" · "}Tổng sau trả hàng hiện tại{" "}
              {formatVnd(returnTarget ? computeOrderPaymentState(returnTarget, dataset?.cash ?? []).adjustedTotal : 0)}
            </Text>
            <MoneyInput
              label="Giá trị hàng trả lại"
              value={returnAmount}
              onChangeValue={setReturnAmount}
              helperText="Giảm tổng phải thu theo giá trị hàng trả; hàng trả về kho theo luật hiện có."
            />
            {/* V3 (09/12): chọn món + số lượng trả — đơn có món quản tồn bắt buộc chọn. */}
            {returnTarget && returnTarget.items.some((it) => it.productId && isStockTracked(it.kind)) ? (
              <View style={{ gap: 6 }}>
                <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>Món trả lại</Text>
                {returnTarget.items
                  .filter((it) => it.productId && isStockTracked(it.kind))
                  .map((it) => {
                    const maxQty = Math.max(
                      1,
                      toIntVnd(it.qty, 1) -
                        (returnTarget.returnedItems ?? [])
                          .filter((r) => r.productId === it.productId)
                          .reduce((s, r) => s + Math.max(0, toIntVnd(r.qty, 0)), 0),
                    );
                    const qty = returnItems[it.productId!] ?? 0;
                    const setQty = (next: number) => {
                      const clamped = Math.max(0, Math.min(maxQty, next));
                      const nextItems = { ...returnItems, [it.productId!]: clamped };
                      setReturnItems(nextItems);
                      // Giá trị hàng trả mặc định = Σ giá món đã chọn.
                      const total = returnTarget.items
                        .filter((x) => x.productId && isStockTracked(x.kind))
                        .reduce((s, x) => s + toIntVnd(x.price) * (nextItems[x.productId!] ?? 0), 0);
                      setReturnAmount(total);
                    };
                    return (
                      <View
                        key={it.productId}
                        style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 8 }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "600" }}>{it.name}</Text>
                          <Text style={{ color: colors.muted, fontSize: 12 }}>
                            {formatVnd(toIntVnd(it.price))} · còn trả được {maxQty}
                          </Text>
                        </View>
                        <Pressable onPress={() => setQty(qty - 1)} style={[styles.qtyBtn, isPhone && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                          <Text style={{ color: colors.foreground, fontWeight: "700" }}>−</Text>
                        </Pressable>
                        <Text style={{ color: colors.foreground, minWidth: 20, textAlign: "center", fontWeight: "700" }}>{qty}</Text>
                        <Pressable onPress={() => setQty(qty + 1)} style={[styles.qtyBtn, isPhone && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                          <Text style={{ color: colors.foreground, fontWeight: "700" }}>+</Text>
                        </Pressable>
                      </View>
                    );
                  })}
              </View>
            ) : null}
            <MoneyInput
              label="Số tiền hoàn kèm (không bắt buộc)"
              value={returnRefund}
              onChangeValue={setReturnRefund}
              helperText="Tối đa bằng số tiền tiệm đang giữ. Hoàn gắn hàng trả không trừ thêm vào doanh thu thực hiện."
            />
            {returnRefund > 0 ? (
              <View style={styles.twoCol}>
                {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setReturnMethod(m)}
                    style={[
                      styles.methodBtn, isPhone && styles.obsidianMethodPhone,
                      {
                        backgroundColor: returnMethod === m ? colors.selectedBg : colors.background,
                        borderColor: returnMethod === m ? colors.selectedBorder : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: returnMethod === m ? colors.primary : colors.foreground, fontWeight: "700" }}>
                      {m === "tien_mat" ? "Tiền mặt" : "Chuyển khoản"}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {returnError ? (
              <Text style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>{returnError}</Text>
            ) : null}
            <TextInput
              value={returnReason}
              onChangeText={setReturnReason}
              placeholder="Lý do trả hàng..."
              placeholderTextColor={colors.muted}
              style={[styles.textInput, isPhone && styles.obsidianInputPhone, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            />
            <View style={styles.modalActions}>
              <Pressable onPress={() => setReturnTarget(null)} style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
              <Pressable
                disabled={syncing}
                onPress={async () => {
                  if (!returnTarget) return;
                  if (returnRefund > 0 && !returnMethod) {
                    setReturnError("Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi hoàn tiền.");
                    notify("error", "Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi hoàn tiền.");
                    return;
                  }
                  setReturnError("");
                  await returnOrderItems({
                    orderId: returnTarget.id,
                    returnedAmount: returnAmount,
                    refundAmount: returnRefund > 0 ? returnRefund : undefined,
                    method: returnMethod ?? "tien_mat",
                    reason: returnReason.trim() || undefined,
                    idempotencyKey: returnIdemKey,
                    items: Object.entries(returnItems)
                      .filter(([, q]) => q > 0)
                      .map(([productId, qty]) => ({ productId, qty })),
                  });
                  setReturnTarget(null);
                }}
                style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { backgroundColor: colors.primary, borderColor: colors.primary }, !isPhone && ({ backgroundImage: V45_PRIMARY_GRADIENT, borderColor: "transparent" } as never)]}
              >
                <Text style={{ color: isPhone ? "#FFFFFF" : "#FFFFFF", fontWeight: "700" }}>Ghi nhận trả hàng</Text>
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
        message={`Thao tác này sẽ:\n1. Kiểm tra đủ tồn kho và trừ lại tồn cho các sản phẩm trong đơn.\n2. Xóa TẤT CẢ các dòng chi hoàn tiền của đơn (tổng ${formatVnd(unrefundTarget?.refundAmount ?? 0)} — gồm mọi lần hoàn 1 phần) khỏi Sổ quỹ và xóa các RefundEvent đã ghi.\n3. Đưa đơn trở lại trạng thái "${unrefundTarget?.statusBeforeCancel === "partial" ? "Còn nợ" : "Đã thanh toán"}" và giữ lại dấu vết lịch sử hoàn.`}
        confirmLabel="Khôi phục đơn"
        busy={syncing}
        onCancel={() => setUnrefundTarget(null)}
        onConfirm={async () => {
          if (!unrefundTarget) return;
          await unrefundOrder({ orderId: unrefundTarget.id, expectedRev: unrefundTarget.rev });
          setUnrefundTarget(null);
        }}
      />

      {/* Modal Hóa đơn chỉ-đọc (đợt v2.0, demo): mã đầy đủ + chép mã đơn. */}
      <Modal statusBarTranslucent navigationBarTranslucent visible={invoiceRow !== null} transparent animationType="none" onRequestClose={() => setInvoiceRow(null)}>
        <View style={[styles.modalBackdrop, !isPhone && styles.modalBackdropWide]}>
          <View style={[styles.modalCard, !isPhone && styles.modalCardWide, isPhone && styles.obsidianModalPhone, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, !isPhone && styles.modalTitleWide, { color: colors.foreground }]}>Hóa đơn</Text>
            {invoiceRow ? (
              <>
                <View style={{ gap: 4 }}>
                  <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: "700" }}>
                    Mã đơn: {invoiceRow.ref}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 13 }}>
                    {invoiceRow.customerName || "Khách lẻ"}
                    {invoiceRow.customerPhone ? ` · ${invoiceRow.customerPhone}` : ""} · {formatDisplayDate(invoiceRow.originYmd)}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 13 }}>
                    Trạng thái: {ORDER_STATUS_LABELS[invoiceRow.status]}
                  </Text>
                </View>
                <View style={{ gap: 4 }}>
                  {invoiceRow.items.map((it, idx) => (
                    <View key={`${invoiceRow.key}-inv-${idx}`} style={styles.itemLine}>
                      <Text style={[styles.itemName, { color: colors.foreground }]}>
                        {it.qty}× {it.name}
                      </Text>
                      <Text style={[styles.itemPrice, { color: colors.muted }]}>{formatVnd(it.price * it.qty)}</Text>
                    </View>
                  ))}
                </View>
                <View style={{ gap: 4 }}>
                  <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: "700" }}>
                    Tổng: {formatVnd(invoiceRow.total)}
                  </Text>
                  <Text style={{ color: colors.success, fontSize: 13 }}>
                    Đã thu: {formatVnd(invoiceRow.paidTotal)}
                  </Text>
                  {invoiceRow.balanceDue > 0 ? (
                    <Text style={{ color: colors.error, fontSize: 13 }}>
                      Còn nợ: {formatVnd(invoiceRow.balanceDue)}
                    </Text>
                  ) : null}
                </View>
              </>
            ) : null}
            <View style={styles.modalActions}>
              <Pressable
                onPress={async () => {
                  if (!invoiceRow) return;
                  const copied = await copyText(invoiceRow.ref);
                  notify(
                    copied ? "success" : "info",
                    copied
                      ? "Đã sao chép mã đơn"
                      : `Chưa chép tự động được trên bản này — mã đơn: ${invoiceRow.ref}`,
                  );
                }}
                style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { backgroundColor: colors.primary, borderColor: colors.primary }, !isPhone && ({ backgroundImage: V45_PRIMARY_GRADIENT, borderColor: "transparent" } as never)]}
              >
                <Text style={{ color: isPhone ? "#FFFFFF" : "#FFFFFF", fontWeight: "700" }}>Sao chép mã đơn</Text>
              </Pressable>
              <Pressable onPress={() => setInvoiceRow(null)} style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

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
  obsidianBtnPhone: { minHeight: OBSIDIAN_FORM.btnHeight, borderRadius: 999, paddingHorizontal: 16, justifyContent: "center", alignItems: "center" },
  obsidianModalPhone: { borderRadius: OBSIDIAN_FORM.sheetRadius, padding: OBSIDIAN_FORM.sheetPadding, gap: OBSIDIAN_FORM.sheetGap, maxHeight: "92%" },
  obsidianInputPhone: { borderRadius: OBSIDIAN_FORM.inputRadius, height: OBSIDIAN_FORM.inputHeight, paddingHorizontal: OBSIDIAN_FORM.inputPaddingH, backgroundColor: OBSIDIAN.inputBg, borderColor: OBSIDIAN.inputRim, color: OBSIDIAN.ink, fontSize: 15 },
  obsidianMethodPhone: { minHeight: OBSIDIAN_FORM.btnHeight, borderRadius: 999, justifyContent: "center" },

  container: { paddingHorizontal: 18, paddingTop: 8, gap: 12 },
  containerWide: { width: "100%", paddingHorizontal: 20, paddingTop: 6, paddingBottom: 96, gap: 14 },
  // Windows V45: chỉ gắn khi isWide (phone không chạm).
  scrollWide: { backgroundColor: "transparent" },
  pageTitleWide: { fontSize: 34, lineHeight: 38, letterSpacing: -0.5, fontWeight: "800" },
  chipWide: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: 999 },
  chipTextWide: { fontSize: 13, fontWeight: "700" },
  searchBoxWide: { height: 40, borderRadius: 10, paddingHorizontal: 11 },
  cardWide: { borderRadius: 14, padding: 12, gap: 6 },
  badgeWide: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  primaryBtnWide: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11, flexShrink: 0 },
  groupTabBtnWide: { borderRadius: 999, paddingVertical: 8 },
  sumSectionWide: { borderRadius: 18, padding: 16 },
  sumNumWide: { borderRadius: 999 },
  sumBoxWide: { borderRadius: 18, padding: 16 },
  emptyCardWide: { borderRadius: 18, padding: 24 },
  moneyBoxWide: { borderRadius: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent" },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10, minWidth: 0 },
  pageTitle: { fontSize: 22, fontWeight: "800" },
  searchBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, height: 42, gap: 8 },
  searchInput: { flex: 1, fontSize: 14 },
  chipRow: { gap: 6, paddingVertical: 2 },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: "600" },
  groupLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 0.8, marginTop: 4 },
  // Bảng tổng hợp 2 nhóm (10/12): theo demo, tông theme qua useColors().
  periodLine: { flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 4 },
  periodLineText: { fontSize: 12 },
  // Chia 2 tab theo nhóm (10/12 tối): 2 nút chia đều chiều rộng, dùng lại
  // tông chip (primary khi active, surface khi không).
  groupTabRow: { flexDirection: "row", gap: 8 },
  groupTabBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, alignItems: "center" },
  groupTabText: { fontSize: 13, fontWeight: "800" },
  sumSection: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 12 },
  sumHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  sumNum: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  sumNumText: { color: "#FFFFFF", fontSize: 20, fontWeight: "900" },
  sumTitle: { fontSize: 17, fontWeight: "800" },
  sumSub: { fontSize: 12, marginTop: 2 },
  sumPillRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  sumPillLabel: { fontSize: 13, fontWeight: "700" },
  sumPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  sumPillText: { fontSize: 12, fontWeight: "700" },
  sumBox: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  sumMetrics: { flexDirection: "row" },
  sumMetric: { flex: 1, gap: 2, paddingHorizontal: 8 },
  sumMetricLabel: { fontSize: 12 },
  sumMetricValue: { fontWeight: "800", fontVariant: ["tabular-nums"] },
  sumTiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  sumTile: { flexGrow: 1, borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  sumTileLabel: { fontSize: 12 },
  sumTileValue: { fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  sumNote: { fontSize: 11 },
  // L-b (đợt doi-chieu 09/12): tên khách ("Khách lẻ") bị cắt thành "Kh…"
  // ở thẻ hẹp 390 — flex: 1 (= basis 0%) làm tên co lại trước khi ref
  // (mã đơn dài) kịp xuống dòng: tên chỉ còn ~67px. Đổi sang basis "auto"
  // (giữ grow/shrink 1): tên giữ đúng độ rộng nội dung, mã đơn không vừa
  // thì tự xuống dòng 2 (refRow đã flexWrap: wrap); tên dài quá 1 dòng thì
  // vẫn co + cắt có dấu … như cũ. Màn rộng không đổi (vừa 1 dòng như trước).
  custName: { fontSize: 16, fontWeight: "800", flexGrow: 1, flexShrink: 1, flexBasis: "auto" },
  refTextSmall: { fontSize: 13, fontWeight: "800" },
  totalTextBig: { fontSize: 26, fontWeight: "800", fontVariant: ["tabular-nums"] },
  totalLabel: { fontSize: 12, marginTop: 2 },
  progressTrack: { height: 8, borderRadius: 999, overflow: "hidden", marginTop: 4 },
  progressFill: { height: 8, borderRadius: 999 },
  percentRow: { flexDirection: "row", justifyContent: "space-between" },
  moneyBoxes: { flexDirection: "row", gap: 10 },
  moneyBox: { flex: 1, borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  moneyBoxLabel: { fontSize: 12 },
  moneyBoxVal: { fontSize: 17, fontWeight: "800", fontVariant: ["tabular-nums"] },
  actBtnFull: {
    flex: 1,
    flexBasis: "100%", // v6: nut Thu them tien full-width 1 hang rieng (dung anh mau); cac nut khac xuong hang sau.
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 10,
  },
  ruleBox: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
  ruleTitle: { fontSize: 14, fontWeight: "800" },
  ruleText: { fontSize: 13, lineHeight: 19 },
  footLine: { fontSize: 12, fontWeight: "700" },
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
  modalBackdropWide: { backgroundColor: "rgba(5,6,9,0.66)", padding: 26, alignItems: "center" },
  modalCardWide: { maxWidth: 560, borderRadius: 22, padding: 22, gap: 12, backgroundColor: "#1C1D26", borderColor: "rgba(255,255,255,0.15)", shadowColor: "#000000", shadowOffset: { width: 0, height: 24 }, shadowOpacity: 0.55, shadowRadius: 60 },
  modalTitleWide: { fontSize: 18, fontWeight: "700", letterSpacing: -0.2 },
  mBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
  mBtnWide: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, minHeight: 38, justifyContent: "center" },
  qtyBtn: { width: 32, height: 32, borderRadius: 8, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  // Demo Android 5.0 điện thoại (15/12).
  demoEyebrow: { fontSize: 10, fontWeight: "500", letterSpacing: 0.8, textTransform: "uppercase", color: OBSIDIAN.tertiary },
  demoH1: { color: OBSIDIAN.ink, fontSize: 30, lineHeight: 33, letterSpacing: -0.5, fontWeight: "800", marginTop: 5 },
  demoChip: { paddingHorizontal: 14, minHeight: 48, justifyContent: "center" },
  demoBadge: { backgroundColor: OBSIDIAN.chip, borderRadius: 999, borderWidth: 1, borderColor: OBSIDIAN.rim, paddingHorizontal: 9, paddingVertical: 3 },
  demoBadgeText: { fontSize: 11, fontWeight: "600" },
});
