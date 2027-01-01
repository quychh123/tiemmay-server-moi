// Đối chiếu code + sửa đầy đủ — đợt doi-chieu-tong-don-0912 (sau VC31).
// Lệnh anh chủ 22:19 09/12: "Coi lại đối chiếu code rồi fixed đầy đủ chứ /
// Tổng đơn nào hiện đâu" — liệt kê TỪNG chỗ tổng/số tiền/trạng thái của đơn
// xuất hiện (thẻ đơn, chip, Dashboard, Sổ quỹ, Khách hàng, dòng phiếu) và đối
// chiếu chéo trên CÙNG dataset.
//
// GIỮ NGUYÊN (không đảo): luật 20:04 (đơn không nợ tính hàng trên;
// orderDisplayStatus không đổi 1 dòng), tag VC31 (orderLifecycleTag), C4
// Dashboard, luật tiền v6, stored status.
//
// LỖI MỚI TÌM RA ĐỢT NÀY (xem BAO-CAO-BUILDER.md):
// - V1a: dòng phiếu (buildTicketOnlyOrderRows) dùng stored status, lệch badge
//   với dòng đơn cùng trạng thái (đơn hoàn đủ thu đủ → "Đã thanh toán" + tag,
//   phiếu hoàn đủ thu đủ → "Đã hoàn đủ", không tag). Sửa: dòng phiếu dùng
//   cùng luật display 20:04 (hủy/hoàn + thu đủ → "paid" + lifecycleTag),
//   theo hướng (c) checker vòng 1 §5.
// - V1b: phiếu hủy HOÀN 1 PHẦN (vd thu 1.500.000đ, hoàn 500.000đ) cũng bị gán
//   status "refunded" ("Đã hoàn đủ") — sai nhãn. Đơn thì chỉ thành "refunded"
//   khi hoàn đủ (server refundOrder: amt >= maxRefund). Sửa: phiếu chỉ
//   "refunded" khi refundAmount >= paidTotal (hoàn đủ phần đã thu).
// - F4: Khách hàng (groupCustomers) đếm GROSS tiền đã thu của phiếu HỦY
//   (vd phiếu hoàn đủ 1.500.000đ vẫn +1.500.000đ vào tổng mua), trong khi đơn
//   hủy/hoàn bị bỏ qua hẳn (0đ) và Dashboard/Sổ quỹ chỉ tính tiền thực giữ
//   (net 0đ). Sửa: bỏ qua phiếu hủy như đơn hủy/hoàn.
// - V1c / F2 / L-b (chỉ kiểm bằng probe Chrome, không có vị từ engine — xem
//   cuối file): dòng "Đã hoàn" thiếu trên thẻ hoàn 1 phần; nhãn "Nợ kỳ này"
//   ở Sổ quỹ nhưng số là toàn thời gian; "Khách lẻ" cắt thành "Kh…" ở 390.
//
// TDD: test này viết TRƯỚC, phải FAIL trên code VC31 (cây hiện tại) ở đúng
// các assert mới (V1a/V1b/F4/đối chiếu liên màn), PASS sau sửa. Các assert
// "đã đúng sẵn" (DHMX, Sim, Ron, Dashboard C4, Sổ quỹ cặp thu/chi) là neo
// hồi quy — phải xanh cả trước lẫn sau.
import { describe, expect, it } from "vitest";
import {
  buildTicketOnlyOrderRows,
  computeCashbookSummary,
  computeDashboardSummary,
  computeDebtSummary,
  computeOrderPaymentState,
  groupCustomers,
  isOrderPartialRefund,
  orderDisplayStatus,
  orderLifecycleTag,
  type CashEntry,
  type Order,
  type OrderStatus,
  type PaymentEvent,
  type Product,
  type RefundEvent,
  type RepairTicket,
  type TicketOnlyOrderRow,
} from "../shared/money-engine";

let n = 0;
const uid = (p: string) => `${p}_dc_${++n}`;
const ts = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);

function mkOrder(o: Partial<Order> = {}): Order {
  return {
    id: uid("o"),
    ref: "DH-DC",
    date: "2026-12-01",
    createdAt: ts(2026, 12, 1),
    customerName: "Khách lẻ",
    customerPhone: "",
    items: [],
    total: 0,
    method: "tien_mat",
    note: "",
    warrantyMonths: 0,
    touchWarranty: false,
    linkedTicketId: null,
    status: "paid",
    rev: 1,
    ...o,
  };
}
function mkPay(o: Partial<PaymentEvent> = {}): PaymentEvent {
  return { paymentId: uid("pe"), orderId: "", amount: 0, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 1), ...o };
}
function mkRefund(o: Partial<RefundEvent> = {}): RefundEvent {
  return { refundId: uid("re"), orderId: "", amount: 0, kind: "cash", timestamp: ts(2026, 12, 1), ...o };
}
function mkCash(o: Partial<CashEntry> = {}): CashEntry {
  return { id: uid("cs"), kind: "thu", amount: 0, method: "tien_mat", note: "", date: "2026-12-01", createdAt: ts(2026, 12, 1), ...o };
}
function mkTicket(o: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: uid("t"),
    status: "da_tra",
    model: "iPhone 12",
    imei: "",
    color: "",
    price: 0,
    parts: [],
    laborFee: 0,
    costTotal: 0,
    date: "2026-12-01",
    createdAt: ts(2026, 12, 1),
    customerName: "Khách lẻ",
    customerPhone: "",
    intake: "",
    note: "",
    partsNote: "",
    unlockPassword: "",
    conditionTags: [],
    accessories: [],
    warrantyMonths: 0,
    warrantyTest7: false,
    warrantyUntil: null,
    returnDate: null,
    paidAt: null,
    method: "tien_mat",
    rev: 1,
    ...o,
  };
}
const mkProduct = (): Product[] => [];

// --- Dataset đối chiếu chung (tháng 12/2026; phiếu hủy ở tháng 11) ---
// Đơn A (DHMX-like): hoàn đủ 100k. B (Sim-like): sống trả đủ 150k.
// C: hủy chưa hoàn 1.7M. D: hủy + hoàn 1 phần 500k/1.7M. E: P6 (trả hết).
// F: sống còn nợ 350k/550k. Phiếu R (Ron): nợ 1.5M. N (Nhung): nợ 200k.
// V: phiếu hủy, thu đủ 1.7M, hoàn đủ 1.7M. X: phiếu hủy, thu 1.5M/1.7M,
// hoàn đủ phần đã thu 1.5M. Y: phiếu hủy, thu 1.5M, hoàn 1 phần 500k.
// Z: phiếu hủy, thu đủ 1.3M, chưa hoàn. W: phiếu hủy, chưa thu đồng nào.
function dataset() {
  const orderA = mkOrder({ ref: "DH-A", total: 100_000, status: "refunded", refundAmount: 100_000, date: "2026-12-01",
    items: [{ name: "USB-C lightning", qty: 1, price: 100_000, cost: 30_000 } as never] });
  orderA.paymentEvents = [mkPay({ orderId: orderA.id, amount: 100_000, timestamp: ts(2026, 12, 1) })];
  orderA.refundEvents = [mkRefund({ orderId: orderA.id, amount: 100_000, timestamp: ts(2026, 12, 1) })];
  const orderB = mkOrder({ ref: "DH-B", total: 150_000, status: "paid", date: "2026-12-01",
    items: [{ name: "Sim Viettel", qty: 1, price: 150_000, cost: 80_000 } as never] });
  orderB.paymentEvents = [mkPay({ orderId: orderB.id, amount: 150_000, timestamp: ts(2026, 12, 1) })];
  const orderC = mkOrder({ ref: "DH-C", total: 1_700_000, status: "cancelled", customerName: "Khách C", date: "2026-12-02" });
  orderC.paymentEvents = [mkPay({ orderId: orderC.id, amount: 1_700_000, timestamp: ts(2026, 12, 2) })];
  const orderD = mkOrder({ ref: "DH-D", total: 1_700_000, status: "cancelled", customerName: "Khách D", refundAmount: 500_000, date: "2026-12-02" });
  orderD.paymentEvents = [mkPay({ orderId: orderD.id, amount: 1_700_000, timestamp: ts(2026, 12, 2) })];
  orderD.refundEvents = [mkRefund({ orderId: orderD.id, amount: 500_000, timestamp: ts(2026, 12, 3) })];
  const orderE = mkOrder({ ref: "DH-E", total: 120_000, status: "cancelled", customerName: "Khách E", returnedItemAmount: 120_000, date: "2026-12-02" });
  orderE.paymentEvents = [mkPay({ orderId: orderE.id, amount: 120_000, timestamp: ts(2026, 12, 2) })];
  const orderF = mkOrder({ ref: "DH-F", total: 550_000, status: "partial", customerName: "Khách F", date: "2026-12-09",
    items: [{ name: "Máy test", qty: 1, price: 550_000, cost: 300_000 } as never] });
  orderF.paymentEvents = [mkPay({ orderId: orderF.id, amount: 200_000, timestamp: ts(2026, 12, 9) })];

  const ticketR = mkTicket({ id: "tk_R", model: "12 pro max", customerName: "Ron", customerPhone: "0329593322",
    status: "da_tra", price: 1_500_000, paymentModel: "debt", returnDate: "2026-11-30", date: "2026-11-30", createdAt: ts(2026, 11, 30) });
  const ticketN = mkTicket({ id: "tk_N", model: "Iphone 12", customerName: "Bé nhung", status: "da_tra", price: 1_700_000,
    returnDate: "2026-12-04", date: "2026-12-04", createdAt: ts(2026, 12, 4),
    parts: [{ name: "màn hình GX + Pin", cost: 700_000, sale: 1_700_000, productId: null }] });
  const ticketV = mkTicket({ id: "tk_V", model: "13 pro max", customerName: "V khách", status: "cancelled", price: 1_700_000,
    refundAmount: 1_700_000, totalRefunded: 1_700_000, returnDate: null, date: "2026-11-20", createdAt: ts(2026, 11, 20) });
  const ticketX = mkTicket({ id: "tk_X", model: "13 pro max", customerName: "Chị trang", status: "cancelled", price: 1_700_000,
    refundAmount: 1_500_000, totalRefunded: 1_500_000, returnDate: null, date: "2026-11-20", createdAt: ts(2026, 11, 20) });
  const ticketY = mkTicket({ id: "tk_Y", model: "12 pro max", customerName: "Cu", status: "cancelled", price: 1_700_000,
    refundAmount: 500_000, totalRefunded: 500_000, returnDate: null, date: "2026-11-20", createdAt: ts(2026, 11, 20) });
  const ticketZ = mkTicket({ id: "tk_Z", model: "XSM", customerName: "Khách lẽ", status: "cancelled", price: 1_300_000,
    refundAmount: 0, returnDate: null, date: "2026-11-19", createdAt: ts(2026, 11, 19) });
  const ticketW = mkTicket({ id: "tk_W", model: "11 pro max", customerName: "anh bắc", status: "cancelled", price: 1_600_000,
    refundAmount: 0, returnDate: null, date: "2026-11-19", createdAt: ts(2026, 11, 19) });

  const cash: CashEntry[] = [
    mkCash({ orderId: orderA.id, amount: 100_000, date: "2026-12-01" }),
    mkCash({ orderId: orderA.id, kind: "chi", amount: 100_000, date: "2026-12-01", note: "Hoàn đơn DH-A" }),
    mkCash({ orderId: orderB.id, amount: 150_000, date: "2026-12-01" }),
    mkCash({ orderId: orderC.id, amount: 1_700_000, date: "2026-12-02" }),
    mkCash({ orderId: orderD.id, amount: 1_700_000, date: "2026-12-02" }),
    mkCash({ orderId: orderD.id, kind: "chi", amount: 500_000, date: "2026-12-03", note: "Hoàn đơn DH-D" }),
    mkCash({ orderId: orderE.id, amount: 120_000, date: "2026-12-02" }),
    mkCash({ orderId: orderF.id, amount: 200_000, date: "2026-12-09" }),
    mkCash({ ticketId: ticketN.id, ticketPaymentId: "tp_N1", amount: 1_500_000, date: "2026-12-04", note: "Phiếu sửa · Iphone 12" }),
    mkCash({ ticketId: ticketV.id, ticketPaymentId: "tp_V1", amount: 1_700_000, date: "2026-11-20" }),
    mkCash({ ticketId: ticketV.id, kind: "chi", amount: 1_700_000, date: "2026-11-21", note: "Hoàn phiếu · 13 pro max" }),
    mkCash({ ticketId: ticketX.id, ticketPaymentId: "tp_X1", amount: 1_500_000, date: "2026-11-20" }),
    mkCash({ ticketId: ticketX.id, kind: "chi", amount: 1_500_000, date: "2026-11-21", note: "Hoàn phiếu · 13 pro max" }),
    mkCash({ ticketId: ticketY.id, ticketPaymentId: "tp_Y1", amount: 1_500_000, date: "2026-11-20" }),
    mkCash({ ticketId: ticketY.id, kind: "chi", amount: 500_000, date: "2026-11-21", note: "Hoàn phiếu · 12 pro max" }),
    mkCash({ ticketId: ticketZ.id, ticketPaymentId: "tp_Z1", amount: 1_300_000, date: "2026-11-19" }),
  ];
  const orders = [orderA, orderB, orderC, orderD, orderE, orderF];
  const tickets = [ticketR, ticketN, ticketV, ticketX, ticketY, ticketZ, ticketW];
  return { orders, tickets, cash, orderA, orderB, orderC, orderD, orderE, orderF, ticketR, ticketN, ticketV, ticketX, ticketY, ticketZ, ticketW };
}

// Mô phỏng đúng orders.tsx: counts (đơn display + dòng phiếu) + filter.
function countsOf(orders: readonly Order[], tickets: readonly RepairTicket[], cash: readonly CashEntry[]) {
  const trows = buildTicketOnlyOrderRows(orders, tickets, cash);
  const combined: OrderStatus[] = [...orders.map((o) => orderDisplayStatus(o, cash)), ...trows.map((r) => r.status)];
  return {
    all: combined.filter((s) => s !== "cancelled" && s !== "refunded").length,
    paid: combined.filter((s) => s === "paid").length,
    partial: combined.filter((s) => s === "partial").length,
    partialRefund: orders.filter((o) => isOrderPartialRefund(o, cash)).length,
    cancelled: combined.filter((s) => s === "cancelled").length,
    refunded: combined.filter((s) => s === "refunded").length,
  };
}
function rowOf(orders: readonly Order[], tickets: readonly RepairTicket[], cash: readonly CashEntry[], ticketId: string): TicketOnlyOrderRow {
  const r = buildTicketOnlyOrderRows(orders, tickets, cash).find((x) => x.ticketId === ticketId);
  if (!r) throw new Error(`khong co dong phieu ${ticketId}`);
  return r;
}

describe("V1a — dòng phiếu dùng cùng luật display 20:04 như dòng đơn (hướng (c))", () => {
  it("phiếu hủy thu đủ + hoàn đủ (V: 1.7M/1.7M) → badge 'Đã thanh toán' + tag 'Đã hoàn đủ' (như đơn DHMX)", () => {
    const { orders, tickets, cash, ticketV } = dataset();
    const r = rowOf(orders, tickets, cash, ticketV.id);
    expect(r.status).toBe("paid");
    expect(r.lifecycleTag).toBe("refunded");
    expect(r.paidTotal).toBe(1_700_000);
    expect(r.balanceDue).toBe(0);
    expect(r.refundAmount).toBe(1_700_000);
  });
  it("phiếu hủy thu đủ chưa hoàn (Z: 1.3M/1.3M, hoàn 0đ) → 'Đã thanh toán' + tag 'Đã hủy' (như đơn hủy thu đủ)", () => {
    const { orders, tickets, cash, ticketZ } = dataset();
    const r = rowOf(orders, tickets, cash, ticketZ.id);
    expect(r.status).toBe("paid");
    expect(r.lifecycleTag).toBe("cancelled");
    expect(r.paidTotal).toBe(1_300_000);
    expect(r.refundAmount).toBe(0);
  });
  it("phiếu hủy hoàn đủ nhưng chưa thu đủ (X: thu 1.5M/1.7M, hoàn 1.5M) → giữ 'Đã hoàn đủ', không tag (badge đã nói đúng)", () => {
    const { orders, tickets, cash, ticketX } = dataset();
    const r = rowOf(orders, tickets, cash, ticketX.id);
    expect(r.status).toBe("refunded");
    expect(r.lifecycleTag).toBe(null);
  });
  it("phiếu hủy chưa thu đồng nào (W) → không có dòng phiếu (luật có sẵn: dòng phiếu chỉ hiện khi có tiền)", () => {
    const { orders, tickets, cash, ticketW } = dataset();
    expect(buildTicketOnlyOrderRows(orders, tickets, cash).some((r) => r.ticketId === ticketW.id)).toBe(false);
  });
  it("phiếu đã trả không đổi: Ron nợ → 'partial', Nhung nợ 200k → 'partial'", () => {
    const { orders, tickets, cash, ticketR, ticketN } = dataset();
    expect(rowOf(orders, tickets, cash, ticketR.id).status).toBe("partial");
    expect(rowOf(orders, tickets, cash, ticketR.id).paidTotal).toBe(0);
    expect(rowOf(orders, tickets, cash, ticketR.id).balanceDue).toBe(1_500_000);
    const n = rowOf(orders, tickets, cash, ticketN.id);
    expect(n.status).toBe("partial");
    expect(n.paidTotal).toBe(1_500_000);
    expect(n.balanceDue).toBe(200_000);
  });
  it("chip đếm theo display (đơn + phiếu): all 10 / paid 7 / partial 3 / Hoàn 1 phần 1 / Đã hủy 1 / Đã hoàn đủ 1 (W chưa thu đồng nào thì không có dòng)", () => {
    const { orders, tickets, cash } = dataset();
    expect(countsOf(orders, tickets, cash)).toEqual({
      all: 10, paid: 7, partial: 3, partialRefund: 1, cancelled: 1, refunded: 1,
    });
  });
});

describe("V1b — phiếu hủy hoàn 1 phần KHÔNG phải 'Đã hoàn đủ'", () => {
  it("phiếu Y: thu 1.5M, hoàn 500k → status 'cancelled' (không 'refunded'), số hoàn giữ 500k", () => {
    const { orders, tickets, cash, ticketY } = dataset();
    const r = rowOf(orders, tickets, cash, ticketY.id);
    expect(r.status).toBe("cancelled");
    expect(r.lifecycleTag).toBe(null);
    expect(r.refundAmount).toBe(500_000);
    expect(r.paidTotal).toBe(1_500_000);
    expect(r.balanceDue).toBe(0);
  });
  it("đối chứng: đơn hủy hoàn 1 phần (D: 1.7M, hoàn 500k) thì isPartialRefund = true, display 'paid' + tag 'cancelled'", () => {
    const { orders, cash, orderD } = dataset();
    expect(isOrderPartialRefund(orderD, cash)).toBe(true);
    expect(orderDisplayStatus(orderD, cash)).toBe("paid");
    expect(orderLifecycleTag(orderD, cash)).toBe("cancelled");
    expect(computeOrderPaymentState(orderD, cash).refundedAmount).toBe(500_000);
  });
});

describe("F4 — Khách hàng: phiếu hủy không tính vào tổng mua/nợ (như đơn hủy/hoàn)", () => {
  it("phiếu hủy hoàn đủ (V 1.7M, X 1.5M) → khách đóng góp 0đ tổng mua, 0đ nợ, 0 giao dịch", () => {
    const { orders, tickets, cash } = dataset();
    const gs = groupCustomers(orders, tickets, cash);
    const v = gs.find((g) => g.name === "V khách");
    const x = gs.find((g) => g.name === "Chị trang");
    expect(v?.totalPaid).toBe(0);
    expect(v?.debt).toBe(0);
    expect(v?.purchaseCount).toBe(0);
    expect(x?.totalPaid).toBe(0);
    expect(x?.debt).toBe(0);
    expect(x?.purchaseCount).toBe(0);
  });
  it("phiếu hủy hoàn 1 phần (Y) + chưa hoàn (Z) + chưa thu (W) → cũng 0đ (không tính gross đã thu)", () => {
    const { orders, tickets, cash } = dataset();
    const gs = groupCustomers(orders, tickets, cash);
    for (const name of ["Cu", "Khách lẽ", "anh bắc"]) {
      const g = gs.find((x) => x.name === name);
      expect(g?.totalPaid).toBe(0);
      expect(g?.debt).toBe(0);
      expect(g?.purchaseCount).toBe(0);
    }
  });
  it("không đổi: phiếu đã trả vẫn tính — Nhung 1.5M đã trả / nợ 200k; Ron nợ 1.5M", () => {
    const { orders, tickets, cash } = dataset();
    const gs = groupCustomers(orders, tickets, cash);
    const n = gs.find((g) => g.name === "Bé nhung");
    expect(n?.totalPaid).toBe(1_500_000);
    expect(n?.debt).toBe(200_000);
    expect(n?.purchaseCount).toBe(1);
    const ron = gs.find((g) => g.name === "Ron");
    expect(ron?.totalPaid).toBe(0);
    expect(ron?.debt).toBe(1_500_000);
    expect(ron?.purchaseCount).toBe(0);
  });
  it("không đổi: đơn hủy/hoàn vẫn 0đ ở Khách hàng — Khách lẻ (A+B) chỉ tính đơn sống B 150k", () => {
    const { orders, tickets, cash } = dataset();
    const gs = groupCustomers(orders, tickets, cash);
    const kl = gs.find((g) => g.key === "KHACH_LE");
    expect(kl?.totalPaid).toBe(150_000);
    expect(kl?.debt).toBe(0);
    expect(kl?.purchaseCount).toBe(1);
  });
  it("phiếu link đơn sống không đếm trùng: chỉ tính tiền trả trước, không cộng lại tiền đơn", () => {
    const { orders, tickets, cash, orderB } = dataset();
    const ticketL = mkTicket({ id: "tk_L", model: "Iphone 13", customerName: "Khách lẻ", status: "da_tra",
      price: 1_150_000, returnDate: "2026-12-01", date: "2026-12-01", createdAt: ts(2026, 12, 1),
      linkedOrderId: orderB.id, payOrderId: orderB.id });
    const cash2 = [...cash, mkCash({ ticketId: ticketL.id, ticketPaymentId: "tp_L1", amount: 50_000, date: "2026-12-01", note: "Trả trước phiếu" })];
    const gs = groupCustomers(orders, [...tickets, ticketL], cash2);
    const kl = gs.find((g) => g.key === "KHACH_LE");
    // Đơn B 150k + trả trước phiếu L 50k (tiền đơn không đếm lại qua phiếu).
    expect(kl?.totalPaid).toBe(200_000);
    expect(kl?.purchaseCount).toBe(2);
    // Dòng phiếu link không hiện riêng ở Đơn hàng.
    expect(buildTicketOnlyOrderRows(orders, [...tickets, ticketL], cash2).some((r) => r.ticketId === "tk_L")).toBe(false);
  });
});

describe("Đối chiếu liên màn — cùng dataset, số phải khớp nhau", () => {
  const DEC = { year: 2026, month: 12 as const };
  const NOV = { year: 2026, month: 11 as const };

  it("đơn DHMX-like (A): thẻ = Dashboard = Sổ quỹ = Khách hàng (doanh thu thực hiện 0, giữ 0, thu/chi 100k net 0, nợ 0)", () => {
    const { orders, tickets, cash, orderA } = dataset();
    const st = computeOrderPaymentState(orderA, cash);
    expect(orderDisplayStatus(orderA, cash)).toBe("paid");
    expect(orderLifecycleTag(orderA, cash)).toBe("refunded");
    expect(st.cardPaidAmount).toBe(100_000); // thẻ: "Đã thu" = tổng thu
    expect(st.netCashHeld).toBe(0); // tiền thực giữ
    expect(st.debtAmount).toBe(0);
    expect(st.realizedRevenue).toBe(0);
    const dash = computeDashboardSummary(mkProduct(), orders, tickets, cash, DEC);
    const txA = dash.recentTransactions.find((t) => t.id === `o:${orderA.id}`);
    expect(txA?.statusLabel).toBe("Đã thanh toán"); // C4: khớp badge thẻ
    expect(txA?.amount).toBe(0); // Dashboard: tiền thực giữ sau hoàn
    const cb = computeCashbookSummary(orders, tickets, cash, DEC, "collect");
    const legsA = cb.entries.filter((e) => e.sourceId === orderA.id);
    expect(legsA.map((e) => [e.sourceType, e.thu, e.chi])).toEqual([
      ["order_voided_in", 100_000, 0],
      ["order_refund", 0, 100_000],
    ]);
    const gs = groupCustomers(orders, tickets, cash);
    expect(gs.find((g) => g.key === "KHACH_LE")?.totalPaid).toBe(150_000); // A đóng 0đ
  });
  it("Dashboard T12 = Sổ quỹ T12 = Khách hàng (cùng 1 sổ cái): doanh thu/lời/số dư/nợ", () => {
    const { orders, tickets, cash } = dataset();
    const dash = computeDashboardSummary(mkProduct(), orders, tickets, cash, DEC);
    const cb = computeCashbookSummary(orders, tickets, cash, DEC, "collect");
    // Doanh thu theo tháng làm việc T12: B 150k + F 550k (đơn sống tính đủ tổng) + N 1.7M (phiếu đã trả).
    expect(dash.realizedRevenue).toBe(2_400_000);
    // Tiền thực giữ T12: B 150k + C 1.7M + D 1.2M + E 0 (P6 kẹp 0) + F 200k + N 1.5M.
    expect(dash.cashCollectedNet).toBe(4_750_000);
    expect(dash.orderCount).toBe(2);
    expect(dash.repairCount).toBe(1);
    // Doanh thu tiền thu (cash-based) = Σ dòng thu kinh doanh trong kỳ.
    expect(dash.revenue).toBe(1_850_000);
    expect(dash.grossProfit).toBe(cb.profitNet);
    // Lãi tỷ lệ 17/12: B 70k (thu đủ) + F trunc(250k×200/550)=90.909 + N trunc(1tr×1,5/1,7)=882.352.
    expect(cb.profitNet).toBe(1_043_261);
    expect(dash.cashBalance).toBe(cb.allTimeBalance);
    expect(dash.cashBalance).toBe(cb.endBalance);
    expect(cb.endBalance).toBe(7_170_000);
    expect(cb.reconciled).toBe(true);
    // Nợ: Dashboard = Sổ quỹ = Σ Khách hàng (Ron 1.5M + Nhung 200k + F 350k).
    expect(dash.debtTotal).toBe(2_050_000);
    expect(cb.debtTotal).toBe(2_050_000);
    const gs = groupCustomers(orders, tickets, cash);
    expect(gs.reduce((s, g) => s + g.debt, 0)).toBe(2_050_000);
    expect(computeDebtSummary(orders, tickets, cash).totalDebt).toBe(2_050_000);
    // Tổng mua Khách hàng: B 150k + F 200k + N 1.5M (đơn/phiếu hủy = 0).
    expect(gs.reduce((s, g) => s + g.totalPaid, 0)).toBe(1_850_000);
  });
  it("Sổ quỹ T12: đủ cặp thu/chi hoàn của D (1.7M/500k); T11: đủ cặp của V/X/Y; số dư khớp", () => {
    const { orders, tickets, cash, orderD } = dataset();
    const cbDec = computeCashbookSummary(orders, tickets, cash, DEC, "collect");
    expect(cbDec.thu).toBe(5_470_000);
    expect(cbDec.chiCash).toBe(600_000);
    const legsD = cbDec.entries.filter((e) => e.sourceId === orderD.id);
    // Sắp theo ngày giảm dần: chi hoàn 03/12 trước, thu gốc 02/12 sau.
    expect(legsD.map((e) => [e.sourceType, e.thu, e.chi])).toEqual([
      ["order_refund", 0, 500_000],
      ["order_voided_in", 1_700_000, 0],
    ]);
    const cbNov = computeCashbookSummary(orders, tickets, cash, NOV, "collect");
    expect(cbNov.thu).toBe(6_000_000);
    expect(cbNov.chiCash).toBe(3_700_000);
    expect(cbNov.profitNet).toBe(0); // phiếu hủy không tính lời
    expect(cbNov.endBalance).toBe(2_300_000);
    expect(cbDec.openingBalance).toBe(2_300_000); // đầu T12 = cuối T11
    // "Còn nợ" Sổ quỹ là TỔNG Còn nợ (luật V7 07/12) — giống hệt ở
    // cả 2 kỳ; nhãn hiển thị phải nói đúng điều này (F2 — kiểm bằng probe).
    expect(cbNov.debtTotal).toBe(cbDec.debtTotal);
    expect(cbDec.debtTotal).toBe(2_050_000);
  });
  it("Giao dịch gần đây: đơn hủy (C/D/E) không hiện (luật cũ); đơn sống + phiếu đã trả hiện đủ, đúng nhãn + đúng tiền", () => {
    const { orders, tickets, cash, orderA, orderB, orderF, ticketN, ticketR } = dataset();
    const dash = computeDashboardSummary(mkProduct(), orders, tickets, cash, DEC);
    const byId = new Map(dash.recentTransactions.map((t) => [t.id, t]));
    expect(byId.get(`o:${orderA.id}`)).toMatchObject({ statusLabel: "Đã thanh toán", amount: 0 });
    expect(byId.get(`o:${orderB.id}`)).toMatchObject({ statusLabel: "Đã thanh toán", amount: 150_000 });
    expect(byId.get(`o:${orderF.id}`)).toMatchObject({ statusLabel: "Còn nợ", amount: 200_000 });
    // Đơn hủy (stored cancelled) không có trong "Giao dịch gần đây" — luật cũ giữ nguyên (ghi rõ, không sửa đợt này).
    for (const o of [orders[2], orders[3], orders[4]]) expect(byId.has(`o:${o.id}`)).toBe(false);
    // Phiếu đã trả: hiện theo NHÃN TRẢ MÁY ("Đã trả máy"), không phải nhãn
    // thanh toán ("Còn nợ") như badge dòng phiếu ở Đơn hàng — 2 chiều khác
    // nhau (trả máy × thanh toán), cùng đúng; ghi rõ, không sửa đợt này.
    expect(byId.get(`t:${ticketN.id}`)).toMatchObject({ statusLabel: "Đã trả máy", amount: 1_500_000 });
    expect(byId.get(`t:${ticketR.id}`)).toMatchObject({ statusLabel: "Đã trả máy", amount: 0 });
  });
  it("neo hồi quy — Sim sống (B) + P6 (E) + đơn nợ (F) không đổi số", () => {
    const { orders, cash, orderB, orderE, orderF } = dataset();
    const stB = computeOrderPaymentState(orderB, cash);
    expect(stB.cardPaidAmount).toBe(150_000);
    expect(stB.debtAmount).toBe(0);
    expect(orderDisplayStatus(orderB, cash)).toBe("paid");
    expect(orderLifecycleTag(orderB, cash)).toBe(null);
    const stE = computeOrderPaymentState(orderE, cash);
    expect(stE.cardPaidAmount).toBe(0); // P6: tổng sau trả 0 → "Đã thu" 0đ
    expect(stE.paidPercent).toBe(100);
    expect(stE.debtPercent).toBe(0);
    expect(orderDisplayStatus(orderE, cash)).toBe("paid");
    expect(orderLifecycleTag(orderE, cash)).toBe("cancelled");
    const stF = computeOrderPaymentState(orderF, cash);
    expect(stF.debtAmount).toBe(350_000);
    expect(stF.paidPercent).toBe(36.4);
    expect(orders).toHaveLength(6);
  });
});

// --- V1c / F2 / L-b: chỉ kiểm bằng probe Chrome (vị từ nằm trong TSX, không
// có trong money-engine). Ghi rõ quy tắc đúng để probe assert theo:
// - V1c: dòng "Đã hoàn X" trên thẻ đơn/phiếu hiện khi refundAmount > 0 (kể cả
//   hoàn 1 phần — đơn D phải hiện "Đã hoàn 500.000đ", phiếu Y "Đã hoàn
//   500.000đ"; trước sửa chỉ hiện khi status stored = "refunded").
// - F2: Sổ quỹ formulaNote phải ghi "Nợ toàn thời gian" (số debtTotal là
//   toàn thời gian, giống hệt T11/T12), không ghi "Nợ kỳ này".
// - L-b: tên "Khách lẻ" trên thẻ đơn 390 phải hiện đủ, không cắt "Kh…".
describe("ghi chú — V1c/F2/L-b kiểm bằng probe (xem BAO-CAO-BUILDER.md §4)", () => {
  it("quy tắc đúng: dòng 'Đã hoàn' hiện khi refundAmount > 0 (kể cả hoàn 1 phần)", () => {
    const { orderD, ticketY } = dataset();
    expect(orderD.refundAmount).toBe(500_000);
    expect(ticketY.refundAmount).toBe(500_000);
  });
});
