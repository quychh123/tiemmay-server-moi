/**
 * kiem-gia-von-1012.test.ts — Kiểm quy tắc giá vốn + ca 60%/40% (10/12).
 * Dữ liệu MẪU (không dữ liệu thật). Mục đích: PHÂN BIỆT 2 quy tắc:
 *   (a) LUẬT ĐANG CHẠY (allocateCostAcrossPayments, money-engine.ts:2164):
 *       lần thu thật ĐẦU TIÊN mang TOÀN BỘ giá vốn, lần sau vốn = 0.
 *   (b) PHÂN BỔ THEO TỶ LỆ (quy tắc đối chứng — KHÔNG phải luật hiện hành):
 *       lần thu i mang vốn = tỷ lệ thu_i × tổng vốn.
 * Ca 60/40 (đơn 4.500.000đ, vốn 3.000.000đ, thu 2.700.000đ rồi 1.800.000đ):
 *   (a) lần 1: vốn 3.000.000đ, lời −300.000đ (LÃI ÂM); lần 2: vốn 0, lời 1.800.000đ.
 *   (b) lần 1: vốn 1.800.000đ, lời 900.000đ;      lần 2: vốn 1.200.000đ, lời 600.000đ.
 * Tổng lãi cuối cả 2 quy tắc đều = 1.500.000đ nên CHỈ assert từng lần thu
 * mới phân biệt được — test này assert TỪNG DÒNG journal, không chỉ tổng.
 */
import { describe, expect, it } from "vitest";
import { addOrderPayment, checkoutOrder, loadStoreState, upsertProduct } from "../server/tiemmay-store";
import {
  allocateCostAcrossPayments,
  buildJournalEntries,
  computeCashbookSummary,
  computeDashboardSummary,
  computeDebtSummary,
  computeOperatingFlowSummary,
  computeOrderPaymentState,
  linkedTicketOverlap,
  orderDisplayStatus,
  type CashEntry,
  type Order,
  type RepairTicket,
} from "../shared/money-engine";

const DEC = { year: 2026, month: 12 as const };

/** Đơn mẫu 60/40: tổng 4.500.000đ, 1 món có vốn thật 3.000.000đ. */
function mkOrder6040(over: Partial<Order> = {}): Order {
  return {
    id: "o_6040",
    ref: "DH-6040",
    date: "2026-12-10",
    createdAt: 1765324800000,
    customerName: "Khách Mẫu 60/40",
    customerPhone: "0900000001",
    items: [
      {
        productId: "p_phone_6040",
        sku: "M-IP13-6040",
        name: "iPhone 13",
        kind: "may_iphone",
        price: 4_500_000,
        cost: 3_000_000,
        qty: 1,
        imei: "350000000000001",
        color: "Đen",
      },
    ],
    total: 4_500_000,
    method: "tien_mat",
    note: "",
    warrantyMonths: 0,
    touchWarranty: false,
    status: "partial",
    rev: 1,
    ...over,
  };
}

function mkCash6040(id: string, amount: number, date = "2026-12-10"): CashEntry {
  return { id, kind: "thu", amount, method: "tien_mat", note: `Thu đơn DH-6040`, date, orderId: "o_6040", createdAt: 1765324800000 };
}

describe("kiểm giá vốn 10/12 — ca 60/40 (đơn 4.500.000đ, vốn 3.000.000đ)", () => {
  it("(a) phân biệt trực tiếp: lần thu đầu ôm trọn vốn, lần sau vốn = 0", () => {
    const alloc = allocateCostAcrossPayments([{ amount: 2_700_000 }, { amount: 1_800_000 }], 4_500_000, 3_000_000);
    expect(alloc).toEqual([3_000_000, 0]);
    expect(alloc.reduce((s, x) => s + x, 0)).toBe(3_000_000);
    // Quy tắc (b) tỷ lệ sẽ cho [1.800.000, 1.200.000] — khẳng định KHÔNG phải luật đang chạy:
    expect(alloc).not.toEqual([1_800_000, 1_200_000]);
    // Dòng thu 0đ (ghi nợ) không ôm vốn — vốn dồn vào lần thu thật đầu tiên.
    expect(allocateCostAcrossPayments([{ amount: 0 }, { amount: 2_700_000 }], 4_500_000, 3_000_000)).toEqual([0, 3_000_000]);
  });

  it("BƯỚC 1 — thu 2.700.000đ (60%): thẻ đơn 60%/nợ 1.800.000đ; journal lời ÂM −300.000đ", () => {
    const order = mkOrder6040();
    const cash = [mkCash6040("c6040_1", 2_700_000)];

    // Thẻ đơn (cùng số computeOrderPaymentState + orderDisplayStatus vẽ lên thẻ):
    const st = computeOrderPaymentState(order, cash);
    expect(st.grossPaidAmount).toBe(2_700_000);
    expect(st.cardPaidAmount).toBe(2_700_000); // "Đã thu" trên thẻ
    expect(st.debtAmount).toBe(1_800_000); // "Còn nợ" trên thẻ
    expect(st.paidPercent).toBe(60);
    expect(st.debtPercent).toBe(40);
    expect(orderDisplayStatus(order, cash)).toBe("partial"); // badge "Còn nợ"
    expect(st.realizedRevenue).toBe(4_500_000); // v6: đơn bán rồi vẫn tính đủ doanh thu

    // Journal: đúng 1 dòng thu — vốn 3.000.000đ ôm trọn, LỜI ÂM −300.000đ.
    // Quy tắc (b) tỷ lệ sẽ cho cost 1.800.000đ / profit 900.000đ → FAIL ở 2 assert dưới.
    const entries = buildJournalEntries([order], [], cash).filter((e) => e.sourceType === "order");
    expect(entries).toHaveLength(1);
    expect(entries[0].thu).toBe(2_700_000);
    expect(entries[0].cost).toBe(3_000_000);
    expect(entries[0].profit).toBe(-300_000);

    // Chuỗi Dashboard T12: Thu thực tế → Giá vốn → Lãi gộp → Chi phí → Lãi ròng.
    const dash = computeDashboardSummary([], [order], [], cash, DEC);
    expect(dash.revenue).toBe(2_700_000); // Thu thực tế
    expect(dash.costOfGoods).toBe(3_000_000); // Giá vốn
    expect(dash.grossProfit).toBe(-300_000); // Lãi gộp ÂM
    expect(dash.expenses).toBe(0); // Chi phí
    expect(dash.netProfit).toBe(-300_000); // Lãi ròng ÂM
    expect(dash.realizedRevenue).toBe(4_500_000); // Doanh thu thực hiện vẫn đủ 4,5M
    expect(dash.debtTotal).toBe(1_800_000); // Công nợ chưa thu toàn thời gian

    // Sổ quỹ T12 (mode collect): dòng thu 2,7M; số dư 2,7M; vốn 3M; lời −300k.
    const cb = computeCashbookSummary([order], [], cash, DEC, "collect");
    expect(cb.thu).toBe(2_700_000);
    expect(cb.vonBan).toBe(3_000_000);
    expect(cb.profitGross).toBe(-300_000);
    expect(cb.profitNet).toBe(-300_000);
    expect(cb.endBalance).toBe(2_700_000);
    expect(cb.reconciled).toBe(true);

    // Hàm vận hành: row đơn mang đúng vốn/lời lần 1.
    const flow = computeOperatingFlowSummary([], [order], [], cash, DEC);
    expect(flow.orders[0].realizedCost).toBe(3_000_000);
    expect(flow.orders[0].realizedProfit).toBe(-300_000);
    expect(flow.orders[0].balanceDue).toBe(1_800_000);
  });

  it("BƯỚC 2 — thu nốt 1.800.000đ (40%): đủ 100%, tổng lãi = 1.500.000đ, lãi dồn vào lần 2", () => {
    const order = mkOrder6040({ status: "paid" });
    const cash = [mkCash6040("c6040_1", 2_700_000), mkCash6040("c6040_2", 1_800_000)];

    const st = computeOrderPaymentState(order, cash);
    expect(st.cardPaidAmount).toBe(4_500_000);
    expect(st.debtAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
    expect(orderDisplayStatus(order, cash)).toBe("paid"); // badge "Đã thu đủ"

    // Journal: dòng 1 vốn 3M lời −300k; dòng 2 vốn 0 lời 1,8M (toàn bộ là lời).
    // Quy tắc (b) tỷ lệ sẽ cho dòng 2 cost 1.200.000đ / profit 600.000đ → FAIL.
    const entries = buildJournalEntries([order], [], cash).filter((e) => e.sourceType === "order");
    expect(entries).toHaveLength(2);
    expect([entries[0].thu, entries[0].cost, entries[0].profit]).toEqual([2_700_000, 3_000_000, -300_000]);
    expect([entries[1].thu, entries[1].cost, entries[1].profit]).toEqual([1_800_000, 0, 1_800_000]);
    expect(entries.reduce((s, e) => s + e.thu, 0)).toBe(4_500_000);
    expect(entries.reduce((s, e) => s + (e.cost ?? 0), 0)).toBe(3_000_000);
    expect(entries.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(1_500_000); // tổng lãi cuối

    // Chuỗi Dashboard T12 bước 2: Thu 4,5M → Vốn 3M → Lãi gộp 1,5M → Chi 0 → Lãi ròng 1,5M.
    const dash = computeDashboardSummary([], [order], [], cash, DEC);
    expect(dash.revenue).toBe(4_500_000);
    expect(dash.costOfGoods).toBe(3_000_000);
    expect(dash.grossProfit).toBe(1_500_000);
    expect(dash.expenses).toBe(0);
    expect(dash.netProfit).toBe(1_500_000);
    expect(dash.debtTotal).toBe(0);

    const cb = computeCashbookSummary([order], [], cash, DEC, "collect");
    expect(cb.thu).toBe(4_500_000);
    expect(cb.vonBan).toBe(3_000_000);
    expect(cb.profitGross).toBe(1_500_000);
    expect(cb.endBalance).toBe(4_500_000);
    expect(cb.reconciled).toBe(true);

    const flow = computeOperatingFlowSummary([], [order], [], cash, DEC);
    expect(flow.orders[0].realizedCost).toBe(3_000_000);
    expect(flow.orders[0].realizedProfit).toBe(1_500_000);
  });

  it("BƯỚC 1+2 qua store thật (in-memory): checkout thu 60% rồi thu nốt 40% — 2 PaymentEvent, journal khớp", async () => {
    const prod = await upsertProduct({
      name: `TEST-6040-${Date.now()}`,
      kind: "may_iphone",
      cost: 3_000_000,
      price: 4_500_000,
      qty: 1,
    });
    const res = await checkoutOrder({
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 2_700_000,
    });
    const order1 = res.order;
    expect(order1.status).toBe("partial");
    expect(order1.paymentEvents).toHaveLength(1);
    expect(computeOrderPaymentState(order1, []).debtAmount).toBe(1_800_000);

    const after = await addOrderPayment({ orderId: order1.id, amount: 1_800_000, method: "tien_mat" });
    expect(after.order.paymentEvents).toHaveLength(2); // không đè khoản cũ
    expect(after.order.status).toBe("paid");
    expect(computeOrderPaymentState(after.order, []).debtAmount).toBe(0);

    // Journal trên cash thật của store: dòng 1 vốn 3M lời −300k; dòng 2 vốn 0 lời 1,8M.
    const state = await loadStoreState();
    const stored = state.orders.find((o) => o.id === order1.id)!;
    const orderCash = state.cash.filter((c) => c.orderId === order1.id && c.kind === "thu");
    expect(orderCash).toHaveLength(2);
    const entries = buildJournalEntries([stored], [], state.cash).filter((e) => e.sourceId === order1.id && e.kind === "thu");
    expect(entries).toHaveLength(2);
    expect([entries[0].thu, entries[0].cost, entries[0].profit]).toEqual([2_700_000, 3_000_000, -300_000]);
    expect([entries[1].thu, entries[1].cost, entries[1].profit]).toEqual([1_800_000, 0, 1_800_000]);
    expect(entries.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(1_500_000);
  });
});

describe("kiểm giá vốn 10/12 — phiếu liên kết đơn: thu/vốn/lời đếm đúng 1 lần", () => {
  function mkTicketN5b(): RepairTicket {
    return {
      id: "tk_6040",
      date: "2026-12-04",
      createdAt: 1764806400000,
      status: "da_tra",
      model: "iPhone 12",
      imei: "",
      color: "",
      customerName: "Khách Mẫu Link",
      customerPhone: "0900000002",
      intake: "",
      note: "",
      partsNote: "",
      unlockPassword: "",
      conditionTags: [],
      accessories: [],
      parts: [{ name: "Linh kiện", cost: 700_000, sale: 1_700_000, productId: null }],
      laborFee: 0,
      price: 1_700_000,
      warrantyMonths: 0,
      warrantyTest7: false,
      warrantyUntil: null,
      returnDate: "2026-12-07",
      paidAt: null,
      method: "tien_mat",
      linkedOrderId: "o_link_6040",
      rev: 1,
    } as unknown as RepairTicket;
  }

  it("N5b — trả trước phiếu 500k + đơn phần còn lại 1,2M: Σ thu 1,7M, Σ vốn 700k, Σ lời 1M (không trùng)", () => {
    const ticket = mkTicketN5b();
    const order: Order = {
      id: "o_link_6040",
      ref: "DH-LINK-6040",
      date: "2026-12-07",
      createdAt: 1765000000000,
      customerName: "Khách Mẫu Link",
      customerPhone: "0900000002",
      items: [
        {
          productId: null,
          ticketId: "tk_6040",
          sku: "",
          name: "Sửa chữa: iPhone 12",
          kind: "dich_vu",
          price: 1_200_000,
          cost: 494_118,
          qty: 1,
          imei: "",
          color: "",
        },
      ],
      total: 1_200_000,
      costBasisTotal: 1_200_000,
      method: "tien_mat",
      note: "",
      warrantyMonths: 0,
      touchWarranty: false,
      linkedTicketId: "tk_6040",
      status: "paid",
      rev: 1,
    };
    const cash: CashEntry[] = [
      { id: "cs_pre_6040", kind: "thu", amount: 500_000, method: "tien_mat", note: "Trả trước phiếu", date: "2026-12-04", ticketId: "tk_6040", ticketPaymentId: "tp-0", createdAt: 1764806400000 },
      { id: "cs_ord_6040", kind: "thu", amount: 1_200_000, method: "tien_mat", note: "Thu đơn DH-LINK-6040", date: "2026-12-07", orderId: "o_link_6040", createdAt: 1765000000000 },
    ];

    const entries = buildJournalEntries([order], [ticket], cash).filter((e) => e.kind === "thu");
    expect(entries).toHaveLength(2); // 1 dòng phiếu + 1 dòng đơn — không sinh dòng thứ 3
    expect(entries.reduce((s, e) => s + e.thu, 0)).toBe(1_700_000);
    expect(entries.reduce((s, e) => s + (e.cost ?? 0), 0)).toBe(700_000);
    expect(entries.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(1_000_000);

    // Vốn ôm ở dòng phiếu (lần thu thật đầu của phiếu), dòng đơn vốn 0:
    const ticketEntry = entries.find((e) => e.sourceId === "tk_6040")!;
    const orderEntry = entries.find((e) => e.sourceId === "o_link_6040")!;
    expect([ticketEntry.thu, ticketEntry.cost, ticketEntry.profit]).toEqual([500_000, 700_000, -200_000]);
    expect([orderEntry.thu, orderEntry.cost, orderEntry.profit]).toEqual([1_200_000, 0, 1_200_000]);

    // Hàm vận hành: phiếu mang vốn/lời, đơn mang 0 — cộng lại vẫn đúng 1 lần.
    const flow = computeOperatingFlowSummary([], [order], [ticket], cash, DEC);
    expect(flow.tickets[0].realizedCost).toBe(700_000);
    expect(flow.tickets[0].realizedProfit).toBe(-200_000);
    expect(flow.orders[0].realizedCost).toBe(0);
    expect(flow.orders[0].realizedProfit).toBe(1_200_000);
    expect(flow.orders[0].realizedCost + flow.tickets[0].realizedCost).toBe(700_000);
    expect(flow.orders[0].realizedProfit + flow.tickets[0].realizedProfit).toBe(1_000_000);
    expect(computeDebtSummary([order], [ticket], cash).totalDebt).toBe(0);
  });

  it("legacy mang NGUYÊN giá phiếu — đơn 550k + phiếu 550k (vốn pin 300k): chỉ 1 dòng thu, vốn 300k 1 lần", () => {
    const ticket = {
      id: "tk_pin_6040",
      date: "2026-12-05",
      createdAt: 1764900000000,
      status: "da_tra",
      model: "iPhone 13",
      customerName: "Khách Mẫu Pin",
      customerPhone: "0900000003",
      intake: "",
      note: "",
      partsNote: "",
      unlockPassword: "",
      conditionTags: [],
      accessories: [],
      parts: [{ name: "Pin", cost: 300_000, sale: 550_000, productId: null }],
      laborFee: 0,
      price: 550_000,
      warrantyMonths: 0,
      warrantyTest7: false,
      warrantyUntil: null,
      returnDate: "2026-12-05",
      paidAt: null,
      method: "tien_mat",
      linkedOrderId: "o_pin_6040",
      rev: 1,
    } as unknown as RepairTicket;
    const order: Order = {
      id: "o_pin_6040",
      ref: "DH-PIN-6040",
      date: "2026-12-05",
      createdAt: 1764900000000,
      customerName: "Khách Mẫu Pin",
      customerPhone: "0900000003",
      items: [
        { productId: null, ticketId: "tk_pin_6040", sku: "", name: "Pin", kind: "pin", price: 550_000, cost: 300_000, qty: 1, imei: "", color: "" },
      ],
      total: 550_000,
      method: "tien_mat",
      note: "",
      warrantyMonths: 0,
      touchWarranty: false,
      linkedTicketId: "tk_pin_6040",
      status: "paid",
      rev: 1,
    };
    const cash: CashEntry[] = [
      { id: "cs_pin_6040", kind: "thu", amount: 550_000, method: "tien_mat", note: "Phiếu sửa · iPhone 13", date: "2026-12-05", ticketId: "tk_pin_6040", createdAt: 1764900000000 },
    ];

    const overlap = linkedTicketOverlap(ticket, order.items, cash);
    expect(overlap.thuOverlap).toBe(550_000);
    expect(overlap.costOverlap).toBe(300_000);

    const entries = buildJournalEntries([order], [ticket], cash).filter((e) => e.kind === "thu");
    expect(entries).toHaveLength(1);
    expect(entries[0].thu).toBe(550_000);
    expect(entries[0].cost).toBe(300_000);
    expect(entries[0].profit).toBe(250_000);
    expect(computeDebtSummary([order], [ticket], cash).totalDebt).toBe(0);
  });
});
