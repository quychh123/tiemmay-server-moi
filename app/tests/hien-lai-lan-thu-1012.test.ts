/**
 * hien-lai-lan-thu-1012.test.ts — Hiện "lãi lần thu này" + "lãi lũy kế" (10/12).
 * Dữ liệu MẪU (không dữ liệu thật). Q1 anh chốt: GIỮ LUẬT VỐN v6
 * (allocateCostAcrossPayments: lần thu thật đầu ôm trọn vốn, lần sau vốn 0)
 * — đợt này CHỈ HIỂN THỊ rõ 2 số, không đổi công thức.
 * Hàm mới duy nhất: paymentProfitTimeline (money-engine.ts) — chỉ CỘNG LẠI
 * journal đã có (profit từng dòng thu đã = thu − vốn phân bổ).
 *
 * Ca của anh: đơn 4.500.000đ, vốn 3.000.000đ.
 *   Sau thu 60% (2.700.000đ): lãi lần thu này −300.000đ, lãi lũy kế −300.000đ,
 *   Còn nợ 1.800.000đ, badge "Còn nợ".
 *   Sau thu nốt 40% (1.800.000đ): lãi lần thu này +1.800.000đ,
 *   lãi lũy kế +1.500.000đ, Còn nợ 0đ, badge "Đã thanh toán".
 */
import { describe, expect, it } from "vitest";
import {
  buildJournalEntries,
  computeCashbookSummary,
  computeDashboardSummary,
  computeOrderPaymentState,
  daysOverdue,
  orderDisplayStatus,
  paymentProfitTimeline,
  shouldShowProfitLine,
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

function mkTicket(over: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: "t_hllt_1",
    date: "2026-12-10",
    createdAt: 1765324800000,
    status: "da_tra",
    model: "iPhone 12",
    imei: "",
    color: "",
    customerName: "Khách Mẫu Phiếu",
    customerPhone: "0900000002",
    intake: "",
    note: "",
    partsNote: "",
    unlockPassword: "",
    conditionTags: [],
    accessories: [],
    parts: [{ id: "tp1", name: "Màn hình", cost: 700_000, sale: 1_500_000, productId: null, src: "ngoai" }],
    laborFee: 0,
    costTotal: 700_000,
    price: 1_500_000,
    warrantyMonths: 0,
    warrantyTest7: false,
    warrantyUntil: null,
    returnDate: "2026-12-10",
    paidAt: null,
    method: "tien_mat",
    rev: 1,
    ...over,
  };
}

function mkTicketCash(id: string, amount: number, date = "2026-12-10"): CashEntry {
  return { id, kind: "thu", amount, method: "tien_mat", note: "Thu phiếu", date, ticketId: "t_hllt_1", createdAt: 1765324800000 };
}

describe("hiện lãi lần thu + lãi lũy kế 10/12 — ca của anh (đơn 4,5M/vốn 3M)", () => {
  it("BƯỚC 1 — thu 60% (2.700.000đ): lãi lần thu này −300.000đ, lãi lũy kế −300.000đ, Còn nợ 1.800.000đ", () => {
    const order = mkOrder6040();
    const cash = [mkCash6040("c6040_1", 2_700_000)];
    const journal = buildJournalEntries([order], [], cash);

    const tl = paymentProfitTimeline(order.id, journal);
    expect(tl.lines).toHaveLength(1);
    expect(tl.lines[0]).toMatchObject({ thu: 2_700_000, cost: 3_000_000, profitThisPayment: -300_000, cumulativeProfit: -300_000 });
    expect(tl.latestProfitThisPayment).toBe(-300_000);
    expect(tl.cumulativeProfit).toBe(-300_000);
    expect(tl.hasRealizedProfit).toBe(true);

    const st = computeOrderPaymentState(order, cash);
    expect(st.cardPaidAmount).toBe(2_700_000); // "Đã thu" trên thẻ
    expect(st.debtAmount).toBe(1_800_000); // "Còn nợ" trên thẻ
    expect(st.paidPercent).toBe(60);
    expect(st.debtPercent).toBe(40);
    expect(orderDisplayStatus(order, cash)).toBe("partial"); // badge "Còn nợ"
  });

  it("BƯỚC 2 — thu nốt 40% (1.800.000đ): lãi lần thu này +1.800.000đ, lãi lũy kế +1.500.000đ, Còn nợ 0đ, Đã thanh toán", () => {
    const order = mkOrder6040({ status: "paid" });
    const cash = [mkCash6040("c6040_1", 2_700_000), mkCash6040("c6040_2", 1_800_000)];
    const journal = buildJournalEntries([order], [], cash);

    const tl = paymentProfitTimeline(order.id, journal);
    expect(tl.lines).toHaveLength(2);
    expect(tl.lines[0]).toMatchObject({ thu: 2_700_000, cost: 3_000_000, profitThisPayment: -300_000, cumulativeProfit: -300_000 });
    // Lần thu thứ 2 vốn 0 → toàn bộ 1.800.000đ vào lãi; lũy kế = −300.000 + 1.800.000.
    expect(tl.lines[1]).toMatchObject({ thu: 1_800_000, cost: 0, profitThisPayment: 1_800_000, cumulativeProfit: 1_500_000 });
    expect(tl.latestProfitThisPayment).toBe(1_800_000);
    expect(tl.cumulativeProfit).toBe(1_500_000);
    expect(tl.hasRealizedProfit).toBe(true);

    const st = computeOrderPaymentState(order, cash);
    expect(st.cardPaidAmount).toBe(4_500_000);
    expect(st.debtAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
    expect(orderDisplayStatus(order, cash)).toBe("paid"); // badge "Đã thanh toán"
  });

  it("Ngày hẹn KHÔNG tự tạo dòng thu 40%: journal thu vẫn 2 dòng, nợ không đổi", () => {
    const order = mkOrder6040({ status: "paid", dueDate: "2026-12-20" });
    const cash = [mkCash6040("c6040_1", 2_700_000), mkCash6040("c6040_2", 1_800_000)];
    const journal = buildJournalEntries([order], [], cash);
    const thuEntries = journal.filter((e) => e.sourceId === order.id && e.kind === "thu");
    expect(thuEntries).toHaveLength(2); // ngày hẹn không sinh dòng thu thứ 3
    expect(thuEntries.reduce((s, e) => s + e.thu, 0)).toBe(4_500_000);
    expect(computeOrderPaymentState(order, cash).debtAmount).toBe(0);
    expect(daysOverdue("2026-12-20", "2026-12-10")).toBe(0); // chưa tới hạn
    expect(daysOverdue("2026-12-05", "2026-12-10")).toBe(5); // quá hạn 5 ngày
  });

  it("Đơn trả đủ 1 lần: lãi lần thu này = lãi lũy kế = +1.500.000đ", () => {
    const order = mkOrder6040({ status: "paid" });
    const cash = [mkCash6040("c6040_1", 4_500_000)];
    const tl = paymentProfitTimeline(order.id, buildJournalEntries([order], [], cash));
    expect(tl.lines).toHaveLength(1);
    expect(tl.latestProfitThisPayment).toBe(1_500_000);
    expect(tl.cumulativeProfit).toBe(1_500_000);
    expect(tl.hasRealizedProfit).toBe(true);
  });

  it("Đơn hủy/hoàn (đã thu rồi hủy + hoàn đủ): KHÔNG hiện lãi lần thu/lũy kế sai", () => {
    const order = mkOrder6040({ status: "cancelled" });
    const cash: CashEntry[] = [
      mkCash6040("c6040_1", 2_700_000),
      { id: "c6040_r1", kind: "chi", amount: 2_700_000, method: "tien_mat", note: "Hoàn đơn DH-6040", date: "2026-12-10", orderId: "o_6040", createdAt: 1765324800000 },
    ];
    const journal = buildJournalEntries([order], [], cash);
    // Journal giữ cặp thu gốc + chi hoàn (bút toán kép) nhưng profit = null → timeline rỗng.
    expect(journal.filter((e) => e.sourceId === order.id && e.profit !== null)).toHaveLength(0);
    const tl = paymentProfitTimeline(order.id, journal);
    expect(tl.lines).toHaveLength(0);
    expect(tl.latestProfitThisPayment).toBeNull();
    expect(tl.cumulativeProfit).toBe(0);
    expect(tl.hasRealizedProfit).toBe(false); // UI ẩn dòng lãi
  });

  it("Phiếu chưa trả máy có trả trước: profit 0, chưa kết chuyển → ẨN dòng lãi", () => {
    const ticket = mkTicket({ status: "dang_sua" });
    const cash = [mkTicketCash("ct1", 500_000)];
    const tl = paymentProfitTimeline(ticket.id, buildJournalEntries([], [ticket], cash));
    expect(tl.lines).toHaveLength(1);
    expect(tl.lines[0]).toMatchObject({ thu: 500_000, cost: 0, profitThisPayment: 0, cumulativeProfit: 0 });
    expect(tl.hasRealizedProfit).toBe(false); // UI ẩn — không hiện "lãi lũy kế 0đ"
  });

  it("Phiếu đã trả máy thu 2 lần (1.200.000đ + 300.000đ, vốn 700.000đ): lần đầu lãi 500.000đ, lũy kế 800.000đ", () => {
    const ticket = mkTicket({ status: "da_tra" });
    const cash = [mkTicketCash("ct1", 1_200_000), mkTicketCash("ct2", 300_000)];
    const tl = paymentProfitTimeline(ticket.id, buildJournalEntries([], [ticket], cash));
    expect(tl.lines).toHaveLength(2);
    expect(tl.lines[0]).toMatchObject({ thu: 1_200_000, cost: 700_000, profitThisPayment: 500_000, cumulativeProfit: 500_000 });
    expect(tl.lines[1]).toMatchObject({ thu: 300_000, cost: 0, profitThisPayment: 300_000, cumulativeProfit: 800_000 });
    expect(tl.latestProfitThisPayment).toBe(300_000);
    expect(tl.cumulativeProfit).toBe(800_000);
    expect(tl.hasRealizedProfit).toBe(true);
  });

  it("Số kỳ Dashboard/Sổ quỹ KHÔNG đổi (chỉ nhãn đổi): bước 1 lãi kỳ −300.000đ, bước 2 +1.500.000đ", () => {
    const order = mkOrder6040();
    const step1 = [mkCash6040("c6040_1", 2_700_000)];
    const step2 = [mkCash6040("c6040_1", 2_700_000), mkCash6040("c6040_2", 1_800_000)];
    // "Hôm nay" ở Dashboard = profitToday — số này đúng là lãi KỲ, nhãn mới ghi rõ "(lãi kỳ)".
    expect(computeDashboardSummary([], [order], [], step1, DEC).profitToday).toBe(-300_000);
    expect(computeDashboardSummary([], [order], [], step2, DEC).profitToday).toBe(1_500_000);
    expect(computeCashbookSummary([order], [], step1, DEC, "collect").profitNet).toBe(-300_000);
    expect(computeCashbookSummary([order], [], step2, DEC, "collect").profitNet).toBe(1_500_000);
  });

  it("CỔNG ROLE (sửa lỗi Nặng 10/12) — SALES KHÔNG thấy dòng lãi dù đơn có lãi thực hiện; ADMIN thấy", () => {
    const order = mkOrder6040();
    const cash = [mkCash6040("c6040_1", 2_700_000)];
    const tl = paymentProfitTimeline(order.id, buildJournalEntries([order], [], cash));
    expect(tl.hasRealizedProfit).toBe(true); // đơn có lãi thực hiện −300.000đ
    // SALES: ẩn — kể cả khi timeline có lãi thật.
    expect(shouldShowProfitLine(false, tl)).toBe(false);
    // ADMIN: hiện.
    expect(shouldShowProfitLine(true, tl)).toBe(true);
    // ADMIN + chưa có lãi thực hiện (đơn hủy/hoàn, timeline rỗng): vẫn ẩn.
    const empty = paymentProfitTimeline("o_khong_co", buildJournalEntries([order], [], cash));
    expect(empty.hasRealizedProfit).toBe(false);
    expect(shouldShowProfitLine(true, empty)).toBe(false);
    expect(shouldShowProfitLine(false, empty)).toBe(false);
  });

  it("TIỀN ĐỀ CỦA CỔNG ROLE — state SALES bị lược cost → 0 nên timeline SALES tính lãi = toàn bộ tiền thu (SAI), vì vậy phải chặn ở UI", () => {
    // Mô phỏng đúng luật 08/12 (filterStateForRole): SALES nhận items[].cost = 0.
    const salesOrder = mkOrder6040({ items: [{ ...mkOrder6040().items[0], cost: 0 }] });
    const cash = [mkCash6040("c6040_1", 2_700_000)];
    const tlSales = paymentProfitTimeline(salesOrder.id, buildJournalEntries([salesOrder], [], cash));
    // Vốn 0 → lãi = thu − 0 = 2.700.000đ — SAI tuyệt đối so với −300.000đ của ADMIN.
    expect(tlSales.lines[0]).toMatchObject({ thu: 2_700_000, cost: 0, profitThisPayment: 2_700_000, cumulativeProfit: 2_700_000 });
    // Nên cổng role phải chặn: SALES không được thấy dòng này dù timeline có số.
    expect(shouldShowProfitLine(false, tlSales)).toBe(false);
    // ADMIN trên state đầy đủ vẫn thấy đúng −300.000đ.
    const tlAdmin = paymentProfitTimeline("o_6040", buildJournalEntries([mkOrder6040()], [], cash));
    expect(tlAdmin.latestProfitThisPayment).toBe(-300_000);
    expect(shouldShowProfitLine(true, tlAdmin)).toBe(true);
  });
});
