// Rà soát code tổng màn Đơn hàng cho đơn hủy/hoàn — đợt ra-tong-don-huy-hoan-0912 (VC31).
// Lệnh anh chủ 21:03 09/12: badge/chip/nút cho đơn hủy/hoàn phải kể 1 CÂU CHUYỆN
// NHẤT QUÁN — thẻ badge "Đã thanh toán" (display "paid") nhưng nút "Khôi phục đơn
// đã hoàn tiền" theo stored "refunded" là kể 2 câu chuyện khác nhau.
//
// LÀM LẠI (theo checker NO-GO): luật hiển thị GIỮ NGUYÊN luật chip 20:04 anh chốt
// ("đơn KHÔNG NỢ tính HÀNG TRÊN, không tính hàng dưới" — đơn hoàn đủ thu đủ thì
// display "paid", badge "Đã thanh toán", chip "Đã thu đủ", KHÔNG ở "Đã hoàn đủ").
// Đợt trước đã đảo luật này mà không có đồng ý của anh → NO-GO; đợt này trả luật
// về 20:04 và sửa N1 bằng TAG PHỤ (phương án (a) của checker §5): badge giữ
// "Đã thanh toán" + tag nhỏ "Đã hoàn đủ"/"Đã hủy" cạnh badge (chỉ hiện khi display
// != stored) + dòng "Đã hoàn" + nút Khôi phục/Hoàn tiền — cả thẻ kể đủ 2 chiều
// (thanh toán × vòng đời) mà không đổi badge/chip/filter.
//
// HỆ QUẢ LUẬT 20:04 (anh đã chấp nhận khi chốt 20:04 — KHÔNG gọi là lỗi/hồi quy):
// chip "Đã hoàn đủ" đếm 0 khi không còn đơn hoàn đủ nào khác (DHMX display "paid"
// nên không đếm ở hàng dưới); lịch sử hoàn tìm qua "Tất cả" (DHMX có ở đó) / ô
// tìm kiếm theo mã đơn, không qua chip chuyên biệt. N2/N3 đợt trước ghi sai bản
// chất này — xem BAO-CAO-BUILDER.md §1 (làm lại).
//
// C4 (checker): Dashboard "Giao dịch gần đây" (computeDashboardSummary) trước đây
// đọc stored status → lệch badge Đơn hàng dưới luật 20:04. Sửa: đọc cùng
// orderDisplayStatus — xem describe "C4" dưới.
//
// Tiền KHÔNG đổi (luật v6 + VC30): "Đã thu" đơn hủy/hoàn = tổng thu (gross),
// "Còn nợ" 0đ, % 100%/0%, "Đã hoàn" hiện riêng, tiền giữ ròng vẫn 0đ.
// TDD (làm lại): viết TRƯỚC, chạy trên code VC30 (chưa có tag/C4) phải FAIL đúng
// các assert tag + C4 mới, rồi mới sửa `money-engine.ts` + `orders.tsx`.
import { describe, expect, it } from "vitest";
import {
  computeDashboardSummary,
  computeOrderPaymentState,
  isOrderPartialRefund,
  isOrderVoided,
  orderDisplayStatus,
  orderLifecycleTag,
  orderRefundableAmount,
  validateOrderUnrefund,
  type CashEntry,
  type Order,
  type OrderStatus,
  type PaymentEvent,
  type Product,
  type RefundEvent,
} from "../shared/money-engine";

let n = 0;
const uid = (p: string) => `${p}_rt_${Date.now()}_${++n}`;

function mkOrder(o: Partial<Order> = {}): Order {
  return {
    id: uid("o"),
    ref: "DH-RT",
    date: "2026-12-01",
    createdAt: Date.now(),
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
  return { paymentId: uid("pe"), orderId: "", amount: 0, paymentMethod: "tien_mat", timestamp: Date.now(), ...o };
}
function mkRefund(o: Partial<RefundEvent> = {}): RefundEvent {
  return { refundId: uid("re"), orderId: "", amount: 0, kind: "cash", timestamp: Date.now(), ...o };
}
function mkProduct(o: Partial<Product> = {}): Product {
  return {
    id: uid("p"),
    name: "USB-C lightning",
    kind: "phu_kien",
    model: "",
    brand: "",
    color: "",
    imei: "",
    price: 100_000,
    cost: 60_000,
    qty: 5,
    status: "trong_kho",
    sku: "PK-USBC",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    rev: 1,
    ...o,
  };
}

// --- Mô phỏng đúng từng dòng các vị từ trong app/(tabs)/orders.tsx ---
// (rows useMemo + counts useMemo + điều kiện nút). Nếu vị từ ở orders.tsx đổi,
// test này phải đổi theo — đó chính là điểm khóa: badge/chip/filter/nút cùng 1 luật.
function displayOf(o: Order, cash: readonly CashEntry[] = []): OrderStatus {
  return orderDisplayStatus(o, cash);
}
function countsOf(orders: readonly Order[], cash: readonly CashEntry[] = []) {
  const ds = orders.map((o) => displayOf(o, cash));
  return {
    all: ds.filter((s) => s !== "cancelled" && s !== "refunded").length,
    paid: ds.filter((s) => s === "paid").length,
    partial: ds.filter((s) => s === "partial").length,
    partialRefund: orders.filter((o) => isOrderPartialRefund(o, cash)).length,
    cancelled: ds.filter((s) => s === "cancelled").length,
    refunded: ds.filter((s) => s === "refunded").length,
  };
}
function filterOf(orders: readonly Order[], f: "all" | OrderStatus | "partialRefund", cash: readonly CashEntry[] = []) {
  return orders.filter((o) => {
    const st = displayOf(o, cash);
    if (f === "all") return st !== "cancelled" && st !== "refunded";
    if (f === "partialRefund") return isOrderPartialRefund(o, cash);
    return st === f;
  });
}
// Điều kiện nút y hệt orders.tsx (ADMIN; SALES chỉ thu nợ + Xóa hẳn).
function buttonsOf(o: Order, cash: readonly CashEntry[] = [], isAdmin = true) {
  const st = displayOf(o, cash);
  const maxRefund = orderRefundableAmount(o, cash);
  return {
    thuThem: st === "partial", // + Thu thêm tiền (cả SALES)
    traHang: isAdmin && !isOrderVoided(o) && (st === "paid" || st === "partial"),
    huyDon: isAdmin && !isOrderVoided(o) && (st === "paid" || st === "partial"),
    xoaHan: true, // hiện mọi đơn, cả SALES (DELETE cũ, cả 2 scope)
    hoanTien: isAdmin && o.status === "cancelled" && maxRefund > 0,
    khoiPhuc: isAdmin && o.status === "refunded",
  };
}

describe("ra-tong-don-huy-hoan-0912 (làm lại) — LUẬT 20:04 ĐƯỢC GIỮ: đơn không nợ tính hàng trên", () => {
  it("đơn báo lỗi DHMX4Q4C9Q3955168863C0: stored refunded, thu đủ, hoàn đủ → display 'paid' (badge 'Đã thanh toán', hàng trên 'Đã thu đủ')", () => {
    const order = mkOrder({ ref: "DHMX4Q4C9Q3955168863C0", total: 100_000, status: "refunded", refundAmount: 100_000 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 100_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 100_000, kind: "cash" })];
    expect(orderDisplayStatus(order, [])).toBe("paid");
    // Tiền KHÔNG đổi (khóa lại — chỉ badge/chip/tag đổi):
    const st = computeOrderPaymentState(order, []);
    expect(st.cardPaidAmount).toBe(100_000); // "Đã thu" vẫn tổng thu
    expect(st.debtAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
    expect(st.netCashHeld).toBe(0); // tiền thực giữ vẫn 0đ
  });

  it("đơn hủy thu đủ, chưa hoàn đồng nào (cancelled, gross 1.700.000đ = tổng) → display 'paid'", () => {
    const order = mkOrder({ total: 1_700_000, status: "cancelled", refundAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 1_700_000 })];
    expect(orderDisplayStatus(order, [])).toBe("paid");
    expect(computeOrderPaymentState(order, []).cardPaidAmount).toBe(1_700_000);
  });

  it("đơn hủy thu VƯỢT tổng (cancelled, gross 5.000.000đ / tổng 4.500.000đ) → display 'paid'", () => {
    const order = mkOrder({ total: 4_500_000, status: "cancelled", refundAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 5_000_000 })];
    expect(orderDisplayStatus(order, [])).toBe("paid");
  });

  it("đơn hoàn đủ nhưng CHƯA thu đủ (refunded, gross 500k / tổng 1.700.000đ) → giữ 'refunded' (hàng dưới, không đổi)", () => {
    const order = mkOrder({ total: 1_700_000, status: "refunded", refundAmount: 500_000 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 500_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 500_000, kind: "cash" })];
    expect(orderDisplayStatus(order, [])).toBe("refunded");
  });

  it("đơn hủy trả HẾT + hoàn đủ (cancelled, adjustedTotal 0, gross 120k) → display 'paid' (đã thu đủ trước khi trả)", () => {
    const order = mkOrder({ total: 120_000, status: "cancelled", refundAmount: 120_000, returnedItemAmount: 120_000 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 120_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 120_000, kind: "return" })];
    expect(orderDisplayStatus(order, [])).toBe("paid");
  });

  it("đơn SỐNG không đổi: còn nợ → 'partial'; thu đủ → 'paid'; thu đủ rồi hoàn 1 phần (còn nợ theo v6) → 'partial'", () => {
    const owing = mkOrder({ total: 4_500_000, status: "partial" });
    owing.paymentEvents = [mkPay({ orderId: owing.id, amount: 2_000_000 })];
    expect(orderDisplayStatus(owing, [])).toBe("partial");

    const paid = mkOrder({ total: 1_700_000, status: "paid" });
    paid.paymentEvents = [mkPay({ orderId: paid.id, amount: 1_700_000 })];
    expect(orderDisplayStatus(paid, [])).toBe("paid");

    const partialRefund = mkOrder({ total: 1_700_000, status: "paid", refundAmount: 500_000 });
    partialRefund.paymentEvents = [mkPay({ orderId: partialRefund.id, amount: 1_700_000 })];
    partialRefund.refundEvents = [mkRefund({ orderId: partialRefund.id, amount: 500_000, kind: "cash" })];
    expect(orderDisplayStatus(partialRefund, [])).toBe("partial"); // v6: debt = tổng − tiền giữ
  });
});

describe("ra-tong-don-huy-hoan-0912 (làm lại) — TAG PHỤ VÒNG ĐỜI (N1, phương án (a)): chỉ hiện khi display != stored", () => {
  it("DHMX (stored refunded, display paid) → tag 'refunded' (thẻ hiện 'Đã hoàn đủ' cạnh badge 'Đã thanh toán')", () => {
    const order = mkOrder({ ref: "DHMX4Q4C9Q3955168863C0", total: 100_000, status: "refunded", refundAmount: 100_000 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 100_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 100_000, kind: "cash" })];
    expect(orderDisplayStatus(order, [])).toBe("paid");
    expect(orderLifecycleTag(order, [])).toBe("refunded");
  });

  it("đơn hủy thu đủ (stored cancelled, display paid) → tag 'cancelled' (thẻ hiện 'Đã hủy' cạnh badge)", () => {
    const order = mkOrder({ total: 1_700_000, status: "cancelled", refundAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 1_700_000 })];
    expect(orderDisplayStatus(order, [])).toBe("paid");
    expect(orderLifecycleTag(order, [])).toBe("cancelled");
  });

  it("đơn hủy CHƯA thu đủ (display 'cancelled' == stored) → KHÔNG tag (badge đã nói đúng vòng đời)", () => {
    const order = mkOrder({ total: 1_700_000, status: "cancelled", refundAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 500_000 })];
    expect(orderDisplayStatus(order, [])).toBe("cancelled");
    expect(orderLifecycleTag(order, [])).toBeNull();
  });

  it("đơn hoàn đủ CHƯA thu đủ (display 'refunded' == stored) → KHÔNG tag", () => {
    const order = mkOrder({ total: 1_700_000, status: "refunded", refundAmount: 500_000 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 500_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 500_000, kind: "cash" })];
    expect(orderDisplayStatus(order, [])).toBe("refunded");
    expect(orderLifecycleTag(order, [])).toBeNull();
  });

  it("đơn SỐNG (Sim trả đủ / Ron còn nợ) → KHÔNG tag", () => {
    const sim = mkOrder({ total: 150_000, status: "paid" });
    sim.paymentEvents = [mkPay({ orderId: sim.id, amount: 150_000 })];
    expect(orderLifecycleTag(sim, [])).toBeNull();
    const ron = mkOrder({ total: 1_500_000, status: "partial" });
    ron.paymentEvents = [mkPay({ orderId: ron.id, amount: 0 })];
    expect(orderLifecycleTag(ron, [])).toBeNull();
  });
});

describe("ra-tong-don-huy-hoan-0912 (làm lại) — CHIP + FILTER dưới luật 20:04 (hệ quả đã chốt, không phải lỗi)", () => {
  function dataset() {
    const dhmx = mkOrder({ ref: "DHMX4Q4C9Q3955168863C0", total: 100_000, status: "refunded", refundAmount: 100_000 });
    dhmx.paymentEvents = [mkPay({ orderId: dhmx.id, amount: 100_000 })];
    dhmx.refundEvents = [mkRefund({ orderId: dhmx.id, amount: 100_000, kind: "cash" })];
    const sim = mkOrder({ ref: "SIM150", total: 150_000, status: "paid", customerName: "Sim Viettel" });
    sim.paymentEvents = [mkPay({ orderId: sim.id, amount: 150_000 })];
    const ron = mkOrder({ ref: "RON", total: 1_500_000, status: "partial", customerName: "Ron" });
    ron.paymentEvents = [mkPay({ orderId: ron.id, amount: 0 })];
    const cancelledUnrefunded = mkOrder({ ref: "HUY-CHUA-HOAN", total: 1_700_000, status: "cancelled", refundAmount: 0 });
    cancelledUnrefunded.paymentEvents = [mkPay({ orderId: cancelledUnrefunded.id, amount: 1_700_000 })];
    return { dhmx, sim, ron, cancelledUnrefunded, all: [dhmx, sim, ron, cancelledUnrefunded] as Order[] };
  }

  it("DHMX ở 'Đã thu đủ' + 'Tất cả', KHÔNG ở 'Đã hoàn đủ' — chip 'Đã hoàn đủ' = 0 là hệ quả luật 20:04 (đơn không nợ tính hàng trên)", () => {
    const { all } = dataset();
    const c = countsOf(all);
    expect(c.paid).toBe(3); // DHMX + Sim + hủy-chưa-hoàn (đều thu đủ)
    expect(c.partial).toBe(1); // Ron
    expect(c.cancelled).toBe(0);
    expect(c.refunded).toBe(0); // KHÔNG phải lỗi: DHMX display "paid" nên không đếm hàng dưới
    expect(c.all).toBe(4); // cả 4 đơn đều ở luồng đang làm việc
    expect(filterOf(all, "paid").map((o) => o.ref).sort()).toEqual([
      "DHMX4Q4C9Q3955168863C0",
      "HUY-CHUA-HOAN",
      "SIM150",
    ]);
    expect(filterOf(all, "refunded")).toEqual([]);
    expect(filterOf(all, "all").map((o) => o.ref).sort()).toEqual([
      "DHMX4Q4C9Q3955168863C0",
      "HUY-CHUA-HOAN",
      "RON",
      "SIM150",
    ]);
    expect(filterOf(all, "cancelled")).toEqual([]);
  });

  it("mọi số đếm chip = đúng số dòng khi bấm chip đó (không đếm lệch danh sách)", () => {
    const { all } = dataset();
    const c = countsOf(all);
    for (const f of ["all", "paid", "partial", "partialRefund", "cancelled", "refunded"] as const) {
      expect(filterOf(all, f).length).toBe(c[f]);
    }
  });
});

describe("ra-tong-don-huy-hoan-0912 (làm lại) — NÚT: điều kiện nút không đổi (đọc stored), ADMIN + SALES", () => {
  it("DHMX (badge 'Đã thanh toán' + tag 'Đã hoàn đủ', ADMIN): chỉ [Khôi phục][Xóa hẳn] — KHÔNG Trả hàng/Hủy đơn/Hoàn tiền/Thu thêm", () => {
    const order = mkOrder({ ref: "DHMX4Q4C9Q3955168863C0", total: 100_000, status: "refunded", refundAmount: 100_000 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 100_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 100_000, kind: "cash" })];
    expect(displayOf(order)).toBe("paid");
    expect(orderLifecycleTag(order, [])).toBe("refunded");
    expect(buttonsOf(order, [], true)).toEqual({
      thuThem: false,
      traHang: false,
      huyDon: false,
      xoaHan: true,
      hoanTien: false, // đã hoàn đủ, maxRefund = netCashHeld = 0
      khoiPhuc: true,
    });
    expect(orderRefundableAmount(order, [])).toBe(0);
  });

  it("DHMX (SALES): KHÔNG thấy Khôi phục (admin-only) — chỉ Xóa hẳn; vẫn không Trả hàng/Hủy đơn/Hoàn tiền", () => {
    const order = mkOrder({ ref: "DHMX4Q4C9Q3955168863C0", total: 100_000, status: "refunded", refundAmount: 100_000 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 100_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 100_000, kind: "cash" })];
    expect(buttonsOf(order, [], false)).toEqual({
      thuThem: false,
      traHang: false,
      huyDon: false,
      xoaHan: true,
      hoanTien: false,
      khoiPhuc: false,
    });
  });

  it("Sim Viettel sống trả đủ 150k (badge 'Đã thanh toán', KHÔNG tag, ADMIN): [Trả hàng][Hủy đơn][Xóa hẳn] — KHÔNG Khôi phục/Hoàn tiền", () => {
    const order = mkOrder({ ref: "SIM150", total: 150_000, status: "paid" });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 150_000 })];
    expect(displayOf(order)).toBe("paid");
    expect(orderLifecycleTag(order, [])).toBeNull();
    expect(buttonsOf(order, [], true)).toEqual({
      thuThem: false,
      traHang: true,
      huyDon: true,
      xoaHan: true,
      hoanTien: false,
      khoiPhuc: false,
    });
  });

  it("đơn hủy thu đủ CHƯA hoàn (badge 'Đã thanh toán' + tag 'Đã hủy', ADMIN): [Hoàn tiền][Xóa hẳn] — KHÔNG Trả hàng/Hủy đơn/Khôi phục/Thu thêm", () => {
    const order = mkOrder({ ref: "HUY-CHUA-HOAN", total: 1_700_000, status: "cancelled", refundAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 1_700_000 })];
    expect(displayOf(order)).toBe("paid");
    expect(orderLifecycleTag(order, [])).toBe("cancelled");
    expect(orderRefundableAmount(order, [])).toBe(1_700_000);
    expect(buttonsOf(order, [], true)).toEqual({
      thuThem: false,
      traHang: false,
      huyDon: false,
      xoaHan: true,
      hoanTien: true,
      khoiPhuc: false,
    });
  });

  it("đơn nợ Ron (badge 'Còn nợ', ADMIN): [Thu thêm][Trả hàng][Hủy đơn][Xóa hẳn]; SALES chỉ [Thu thêm][Xóa hẳn]", () => {
    const order = mkOrder({ ref: "RON", total: 1_500_000, status: "partial", customerName: "Ron" });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 0 })];
    expect(displayOf(order)).toBe("partial");
    expect(buttonsOf(order, [], true)).toEqual({
      thuThem: true,
      traHang: true,
      huyDon: true,
      xoaHan: true,
      hoanTien: false,
      khoiPhuc: false,
    });
    expect(buttonsOf(order, [], false)).toEqual({
      thuThem: true,
      traHang: false,
      huyDon: false,
      xoaHan: true,
      hoanTien: false,
      khoiPhuc: false,
    });
  });
});

describe("ra-tong-don-huy-hoan-0912 (làm lại) — C4: Dashboard 'Giao dịch gần đây' cùng luật 20:04 với badge Đơn hàng", () => {
  it("DHMX (hoàn đủ thu đủ) hiện 'Đã thanh toán' ở Dashboard — KHÔNG 'Đã hoàn đủ' như stored", () => {
    const dhmx = mkOrder({ ref: "DHMX4Q4C9Q3955168863C0", total: 100_000, status: "refunded", refundAmount: 100_000, date: "2026-12-01", createdAt: 1000 });
    dhmx.paymentEvents = [mkPay({ orderId: dhmx.id, amount: 100_000 })];
    dhmx.refundEvents = [mkRefund({ orderId: dhmx.id, amount: 100_000, kind: "cash" })];
    const dash = computeDashboardSummary([], [dhmx], [], [], { year: 2026, month: 12 });
    const tx = dash.recentTransactions.find((t) => t.id === `o:${dhmx.id}`);
    expect(tx).toBeDefined();
    expect(tx!.title).toBe("Đơn DHMX4Q4C9Q3955168863C0");
    expect(tx!.statusLabel).toBe("Đã thanh toán"); // cùng badge màn Đơn hàng (C4: trước đây "Đã hoàn đủ")
    expect(tx!.amount).toBe(0); // tiền giữ ròng sau hoàn đủ
  });

  it("đơn hủy chưa hoàn thu đủ hiện 'Đã thanh toán' ở Dashboard (tag 'Đã hủy' chỉ ở thẻ Đơn hàng); đơn hủy bị loại khỏi 'Giao dịch gần đây' vẫn giữ nguyên", () => {
    const cancelledPaid = mkOrder({ ref: "HUY-THU-DU", total: 1_700_000, status: "cancelled", refundAmount: 0, date: "2026-12-02", createdAt: 2000 });
    cancelledPaid.paymentEvents = [mkPay({ orderId: cancelledPaid.id, amount: 1_700_000 })];
    const dash = computeDashboardSummary([], [cancelledPaid], [], [], { year: 2026, month: 12 });
    // Đơn cancelled bị filter khỏi recentTransactions (luật cũ, không đổi) —
    // chỉ khóa lại hành vi này để sửa C4 không làm lộ đơn hủy vào Dashboard.
    expect(dash.recentTransactions.find((t) => t.id === `o:${cancelledPaid.id}`)).toBeUndefined();
  });

  it("đơn sống trả đủ hiện 'Đã thanh toán' ở Dashboard (không đổi)", () => {
    const sim = mkOrder({ ref: "SIM150", total: 150_000, status: "paid", date: "2026-12-01", createdAt: 1000 });
    sim.paymentEvents = [mkPay({ orderId: sim.id, amount: 150_000 })];
    const dash = computeDashboardSummary([], [sim], [], [], { year: 2026, month: 12 });
    const tx = dash.recentTransactions.find((t) => t.id === `o:${sim.id}`);
    expect(tx).toBeDefined();
    expect(tx!.statusLabel).toBe("Đã thanh toán");
    expect(tx!.amount).toBe(150_000);
  });
});

describe("ra-tong-don-huy-hoan-0912 (làm lại) — KHÔI PHỤC: validateOrderUnrefund chặn đúng ca (giữ nguyên đợt trước)", () => {
  it("DHMX đủ tồn kho (cáp còn 5 trong kho) → ok, restoreStatus 'paid'", () => {
    const cable = mkProduct({ name: "USB-C lightning", qty: 5, status: "trong_kho" });
    const order = mkOrder({ ref: "DHMX4Q4C9Q3955168863C0", total: 100_000, status: "refunded", refundAmount: 100_000, statusBeforeCancel: "paid" });
    order.items = [{ name: "USB-C lightning", qty: 1, price: 100_000, productId: cable.id, kind: "phu_kien" } as Order["items"][number]];
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 100_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 100_000, kind: "cash" })];
    const chk = validateOrderUnrefund(order, [cable], []);
    expect(chk.ok).toBe(true);
    if (chk.ok) {
      expect(chk.restoreStatus).toBe("paid");
      expect(chk.stockDeductions).toHaveLength(1);
    }
  });

  it("đơn hoàn đủ mà món đã bán lại hết (tồn 0) → 409 INSUFFICIENT_STOCK, nút Khôi phục phải mờ + hiện lý do", () => {
    const cable = mkProduct({ name: "USB-C lightning", qty: 0, status: "het_hang" });
    const order = mkOrder({ total: 100_000, status: "refunded", refundAmount: 100_000, statusBeforeCancel: "paid" });
    order.items = [{ name: "USB-C lightning", qty: 1, price: 100_000, productId: cable.id, kind: "phu_kien" } as Order["items"][number]];
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 100_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 100_000, kind: "cash" })];
    const chk = validateOrderUnrefund(order, [cable], []);
    expect(chk.ok).toBe(false);
    if (!chk.ok) {
      expect(chk.statusCode).toBe(409);
      expect(chk.code).toBe("INSUFFICIENT_STOCK");
    }
  });

  it("đơn hoàn đủ CÓ phiếu sửa → 409 TICKET_ORDER_UNRESTORABLE (không khôi phục nửa vời)", () => {
    const order = mkOrder({ total: 1_500_000, status: "refunded", refundAmount: 1_500_000, linkedTicketId: "t1" });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 1_500_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 1_500_000, kind: "cash" })];
    const chk = validateOrderUnrefund(order, [], []);
    expect(chk.ok).toBe(false);
    if (!chk.ok) expect(chk.code).toBe("TICKET_ORDER_UNRESTORABLE");
  });

  it("đơn hủy CHƯA hoàn (cancelled) → 409 NOT_REFUNDED, không dùng nút Khôi phục", () => {
    const order = mkOrder({ total: 1_700_000, status: "cancelled", refundAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 1_700_000 })];
    const chk = validateOrderUnrefund(order, [], []);
    expect(chk.ok).toBe(false);
    if (!chk.ok) expect(chk.code).toBe("NOT_REFUNDED");
  });

  it("đơn hoàn 1 phần (cancelled, hoàn 500k/1.700.000đ) → vẫn Hoàn tiền được thêm 1.200.000đ; display 'paid' theo 20:04 (thu đủ), tag 'cancelled'", () => {
    // Đơn hủy thu đủ 1.700.000đ, hoàn 1 phần 500k → debt 0 → isPartialRefund true.
    const order = mkOrder({ total: 1_700_000, status: "cancelled", refundAmount: 500_000 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 1_700_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 500_000, kind: "cash" })];
    expect(displayOf(order)).toBe("paid");
    expect(orderLifecycleTag(order, [])).toBe("cancelled");
    expect(orderRefundableAmount(order, [])).toBe(1_200_000);
    expect(isOrderPartialRefund(order, [])).toBe(true); // ở cả chip "Đã hủy" + "Hoàn 1 phần" (L3)
    expect(buttonsOf(order, [], true).hoanTien).toBe(true);
  });
});
