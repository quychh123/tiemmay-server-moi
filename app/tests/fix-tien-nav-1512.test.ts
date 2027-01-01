/**
 * fix-tien-nav-1512.test.ts — regression 4 lỗi Vừa kiểm app thật 2053 (15/12):
 * 1) giỏ trộn máy/phiếu + phụ kiện/dịch vụ vẫn nợ được phần phụ kiện;
 * 2) hoàn tiền một phần không trừ lãi gộp/ròng;
 * 3) KPI Đã thu Dashboard là thu gộp chưa trừ hoàn;
 * 4) nav/cart che safe-area (padding cố định, cart chồng nav).
 * Đối chứng âm: chạy trên code 2053 phải FAIL ở cả 4 nhóm.
 * Dữ liệu mẫu giả hoàn toàn.
 */
import { afterEach, describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  checkoutOrder,
  createRepairTicket,
  loadStoreState,
  upsertProduct,
} from "../server/tiemmay-store";
import * as money from "../shared/money-engine";
import {
  buildJournalEntries,
  computeCashbookSummary,
  computeDashboardSummary,
  paymentProfitTimeline,
  type CashEntry,
  type Order,
  type ProductKind,
  type RepairTicket,
} from "../shared/money-engine";
import { stripTestRecords } from "./strip-test-records";

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf-8");

let seq = 0;
const tag = () => `TEST-FTN-${Date.now()}-${++seq}`;
const created = { products: new Set<string>(), orders: new Set<string>(), tickets: new Set<string>() };
afterEach(async () => {
  await stripTestRecords({
    productIds: [...created.products],
    orderIds: [...created.orders],
    ticketIds: [...created.tickets],
  });
  created.products.clear();
  created.orders.clear();
  created.tickets.clear();
});

async function mkProduct(kind: ProductKind, price: number, cost: number, qty = 5) {
  const res = await upsertProduct({ name: tag(), kind, cost, price, qty });
  created.products.add(res.product.id);
  return res.product;
}

const TS_NOV = Date.UTC(2026, 10, 15, 3, 0, 0);
const TS_DEC = Date.UTC(2026, 11, 9, 3, 0, 0);
const NOV = { year: 2026, month: 11 as const };
const DEC = { year: 2026, month: 12 as const };

function mkOrder(over: Partial<Order> = {}): Order {
  return {
    id: "o_ftn",
    ref: "DH-FTN",
    date: "2026-11-15",
    createdAt: TS_NOV,
    customerName: "Khách mẫu",
    customerPhone: "",
    items: [
      { productId: null, sku: "MAY", name: "Máy mẫu", kind: "may_iphone", price: 2_000_000, cost: 600_000, qty: 1, imei: "", color: "" },
    ],
    total: 2_000_000,
    method: "tien_mat",
    note: "",
    warrantyMonths: 0,
    touchWarranty: false,
    status: "paid",
    rev: 1,
    ...over,
  } as Order;
}

function mkTicket(over: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: "t_ftn",
    date: "2026-11-15",
    createdAt: TS_NOV,
    status: "da_tra",
    model: "Máy mẫu",
    imei: "",
    color: "",
    customerName: "Khách mẫu",
    customerPhone: "",
    intake: "",
    note: "",
    partsNote: "",
    unlockPassword: "",
    conditionTags: [],
    accessories: [],
    parts: [{ id: "p1", name: "Pin mẫu", cost: 700_000, price: 1_500_000 } as never],
    laborFee: 0,
    costTotal: 700_000,
    price: 1_500_000,
    warrantyMonths: 0,
    warrantyTest7: false,
    warrantyUntil: null,
    returnDate: "2026-11-15",
    paidAt: null,
    method: "tien_mat",
    rev: 1,
    ...over,
  } as RepairTicket;
}

describe("1 — giỏ trộn: phụ kiện/dịch vụ thu đủ 100%, chỉ máy/phiếu được nợ", () => {
  it("helper chung minimumCheckoutPaidAmount: máy+PK, phiếu+PK, chỉ PK, chỉ phiếu", () => {
    const fn = (money as Record<string, unknown>).minimumCheckoutPaidAmount as
      | ((a: { phoneSubtotal: number; ticketSubtotal: number; accessorySubtotal: number; discountAmount: number }) => number)
      | undefined;
    expect(typeof fn).toBe("function");
    // Máy 10tr + PK 500k, không giảm → thu tối thiểu 500k.
    expect(fn!({ phoneSubtotal: 10_000_000, ticketSubtotal: 0, accessorySubtotal: 500_000, discountAmount: 0 })).toBe(500_000);
    // Giảm 1tr chỉ trên máy → PK vẫn thu đủ 500k (luật giảm giá hiện hành).
    expect(fn!({ phoneSubtotal: 10_000_000, ticketSubtotal: 0, accessorySubtotal: 500_000, discountAmount: 1_000_000 })).toBe(500_000);
    // Phiếu 1,5tr + PK 500k, không giảm → tối thiểu 500k.
    expect(fn!({ phoneSubtotal: 0, ticketSubtotal: 1_500_000, accessorySubtotal: 500_000, discountAmount: 0 })).toBe(500_000);
    // Phiếu+PK giảm 200k trên toàn giỏ không máy (base 2tr) → phần PK sau
    // giảm theo tỷ lệ: 500k − 200k×500/2000 = 450k.
    expect(fn!({ phoneSubtotal: 0, ticketSubtotal: 1_500_000, accessorySubtotal: 500_000, discountAmount: 200_000 })).toBe(450_000);
    // Chỉ PK 500k giảm 50k → thu đủ sau giảm 450k.
    expect(fn!({ phoneSubtotal: 0, ticketSubtotal: 0, accessorySubtotal: 500_000, discountAmount: 50_000 })).toBe(450_000);
    // Chỉ phiếu / chỉ máy → được nợ toàn bộ, tối thiểu 0.
    expect(fn!({ phoneSubtotal: 0, ticketSubtotal: 1_500_000, accessorySubtotal: 0, discountAmount: 100_000 })).toBe(0);
    expect(fn!({ phoneSubtotal: 10_000_000, ticketSubtotal: 0, accessorySubtotal: 0, discountAmount: 1_000_000 })).toBe(0);
  });

  it("server: máy 10tr + PK 500k trả 400k bị chặn tiếng Việt, tồn kho không đổi; trả 500k OK nợ đúng phần máy", async () => {
    const phone = await mkProduct("may_iphone", 10_000_000, 3_000_000, 1);
    const acc = await mkProduct("phu_kien", 500_000, 300_000, 5);
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [
          { productId: phone.id, qty: 1 },
          { productId: acc.id, qty: 1 },
        ],
        method: "tien_mat",
        paidAmount: 400_000,
      }),
    ).rejects.toThrow(/Phụ kiện\/dịch vụ phải thanh toán đủ/);
    const afterReject = await loadStoreState();
    expect(afterReject.products.find((p) => p.id === acc.id)?.qty).toBe(5);
    expect(afterReject.orders.some((o) => o.items.some((it) => it.productId === acc.id))).toBe(false);

    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [
        { productId: phone.id, qty: 1 },
        { productId: acc.id, qty: 1 },
      ],
      method: "tien_mat",
      paidAmount: 500_000,
    });
    created.orders.add(res.order.id);
    expect(res.order.total).toBe(10_500_000);
    expect(res.order.status).toBe("partial");
    expect(money.computeOrderPaymentState(res.order, res.state.cash).debtAmount).toBe(10_000_000);
  });

  it("server: máy giảm giá + PK — giảm chỉ trên máy, PK vẫn thu đủ gross", async () => {
    const phone = await mkProduct("may_iphone", 10_000_000, 3_000_000, 1);
    const acc = await mkProduct("phu_kien", 500_000, 300_000, 5);
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [
          { productId: phone.id, qty: 1 },
          { productId: acc.id, qty: 1 },
        ],
        method: "tien_mat",
        discountMode: "money",
        discountInput: 1_000_000,
        paidAmount: 499_999,
      }),
    ).rejects.toThrow(/Phụ kiện\/dịch vụ phải thanh toán đủ/);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [
        { productId: phone.id, qty: 1 },
        { productId: acc.id, qty: 1 },
      ],
      method: "tien_mat",
      discountMode: "money",
      discountInput: 1_000_000,
      paidAmount: 500_000,
    });
    created.orders.add(res.order.id);
    expect(res.order.total).toBe(9_500_000);
    expect(money.computeOrderPaymentState(res.order, res.state.cash).debtAmount).toBe(9_000_000);
  });

  it("server: phiếu + PK/dịch vụ ngoài — trả thiếu phần PK bị chặn, trả đủ PK thì nợ phần phiếu", async () => {
    const t = await createRepairTicket({ model: tag(), price: 1_500_000 });
    created.tickets.add(t.ticket.id);
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [
          { ticketId: t.ticket.id, qty: 1 },
          { name: "Dịch vụ mẫu", price: 200_000, cost: 50_000, qty: 1 },
        ],
        method: "tien_mat",
        paidAmount: 100_000,
      }),
    ).rejects.toThrow(/Phụ kiện\/dịch vụ phải thanh toán đủ/);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [
        { ticketId: t.ticket.id, qty: 1 },
        { name: "Dịch vụ mẫu", price: 200_000, cost: 50_000, qty: 1 },
      ],
      method: "tien_mat",
      paidAmount: 200_000,
    });
    created.orders.add(res.order.id);
    expect(res.order.total).toBe(1_700_000);
    expect(money.computeOrderPaymentState(res.order, res.state.cash).debtAmount).toBe(1_500_000);
  });

  it("client sales: khóa tiền thu tối thiểu bằng helper chung + lỗi tiếng Việt khi thiếu", () => {
    const src = read("app/(tabs)/sales.tsx");
    expect(src).toContain("minimumCheckoutPaidAmount");
    expect(src).toMatch(/Math\.max\(minimumPaid/);
    expect(src).toContain("Phụ kiện/dịch vụ phải thanh toán đủ");
  });
});

describe("2 — hoàn tiền một phần trừ lãi tỷ lệ (Dashboard + Sổ quỹ 2 chế độ)", () => {
  const order = mkOrder({
    paymentEvents: [{ paymentId: "pe1", orderId: "o_ftn", amount: 2_000_000, paymentMethod: "tien_mat", timestamp: TS_NOV }],
    refundEvents: [{ refundId: "re1", orderId: "o_ftn", amount: 500_000, timestamp: TS_DEC, kind: "cash", linkedReturnedItemId: null }],
    refundAmount: 500_000,
  });
  const cash: CashEntry[] = [
    { id: "c1", kind: "thu", amount: 2_000_000, method: "tien_mat", note: "", date: "2026-11-15", orderId: "o_ftn", createdAt: TS_NOV },
    { id: "c2", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn một phần", date: "2026-12-09", orderId: "o_ftn", createdAt: TS_DEC },
  ];

  it("dòng hoàn đơn sống mang profit âm theo tỷ lệ lãi (500k × 70%), két giảm", () => {
    const journal = buildJournalEntries([order], [], cash);
    const refund = journal.find((e) => e.sourceType === "order_refund");
    expect(refund?.chi).toBe(500_000);
    expect(refund?.profit).toBe(-350_000);
    const all = computeCashbookSummary([order], [], cash, { year: 2026, month: "all" }, "collect");
    expect(all.profitGross).toBe(1_050_000); // lãi tổng 1,4tr × đã thu ròng 1,5/2tr
    expect(all.profitNet).toBe(1_050_000);
    expect(all.allTimeBalance).toBe(1_500_000);
    expect(all.reconciled).toBe(true);
  });

  it("Sổ quỹ Tiền vào két: hoàn trừ lãi tháng hoàn; Theo đơn gốc: trừ lãi tháng làm việc", () => {
    const collectNov = computeCashbookSummary([order], [], cash, NOV, "collect");
    const collectDec = computeCashbookSummary([order], [], cash, DEC, "collect");
    expect(collectNov.profitGross).toBe(1_400_000);
    expect(collectDec.profitGross).toBe(-350_000);
    expect(collectDec.profitNet).toBe(-350_000);
    expect(collectDec.endBalance).toBe(1_500_000);
    const orderNov = computeCashbookSummary([order], [], cash, NOV, "order");
    const orderDec = computeCashbookSummary([order], [], cash, DEC, "order");
    expect(orderNov.profitGross).toBe(1_050_000);
    expect(orderNov.profitNet).toBe(1_050_000);
    expect(orderDec.profitGross).toBe(0);
    // So giữa các kỳ: lãi tháng làm việc ≠ lãi thu thật tháng 11 (hoàn gán gốc).
    expect(orderNov.profitGross).not.toBe(collectNov.profitGross);
  });

  it("Dashboard tháng làm việc: lãi gộp/ròng đã trừ hoàn, Đã thu ròng 1,5tr", () => {
    const dashNov = computeDashboardSummary([], [order], [], cash, NOV);
    expect(dashNov.grossProfit).toBe(1_050_000);
    expect(dashNov.netProfit).toBe(1_050_000);
    expect(dashNov.cashCollectedNet).toBe(1_500_000);
    const dashDec = computeDashboardSummary([], [order], [], cash, DEC);
    expect(dashDec.cashCollectedNet).toBe(0);
    expect(dashDec.grossProfit).toBe(0);
  });

  it("đơn legacy paid không dòng thu + chi hoàn: lãi vẫn trừ hoàn (data cũ)", () => {
    const legacy = mkOrder({ id: "o_legacy", refundAmount: 500_000 });
    const legacyCash: CashEntry[] = [
      { id: "cl1", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn", date: "2026-12-09", orderId: "o_legacy", createdAt: TS_DEC },
    ];
    const cb = computeCashbookSummary([legacy], [], legacyCash, { year: 2026, month: "all" }, "order");
    expect(cb.profitGross).toBe(1_050_000);
    expect(cb.entries.find((e) => e.sourceType === "order_refund")?.profit).toBe(-350_000);
  });

  it("đơn hủy/hoàn đủ: lãi gộp 0, không âm khống (cặp thu gốc + hoàn đều null)", () => {
    const voided = mkOrder({ id: "o_void", status: "refunded", refundAmount: 2_000_000 });
    const voidCash: CashEntry[] = [
      { id: "cv1", kind: "thu", amount: 2_000_000, method: "tien_mat", note: "", date: "2026-11-15", orderId: "o_void", createdAt: TS_NOV },
      { id: "cv2", kind: "chi", amount: 2_000_000, method: "tien_mat", note: "Hoàn đủ", date: "2026-12-09", orderId: "o_void", createdAt: TS_DEC },
    ];
    const cb = computeCashbookSummary([voided], [], voidCash, { year: 2026, month: "all" }, "collect");
    expect(cb.profitGross).toBe(0);
    expect(cb.allTimeBalance).toBe(0);
  });

  it("phiếu đã trả hoàn một phần: lãi phiếu giảm, tiền giữ ròng giảm", () => {
    const ticket = mkTicket();
    const tCash: CashEntry[] = [
      { id: "ct1", kind: "thu", amount: 1_500_000, method: "tien_mat", note: "", date: "2026-11-15", ticketId: "t_ftn", ticketPaymentId: "tp1", createdAt: TS_NOV },
      { id: "ct2", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn phiếu", date: "2026-12-09", ticketId: "t_ftn", createdAt: TS_DEC },
    ];
    const journal = buildJournalEntries([], [ticket], tCash);
    expect(journal.find((e) => e.sourceType === "ticket_refund")?.profit).toBe(-266_667);
    const cb = computeCashbookSummary([], [ticket], tCash, { year: 2026, month: "all" }, "order");
    expect(cb.profitGross).toBe(533_333); // lãi tổng 800k × đã thu ròng 1/1,5tr
    expect(cb.allTimeBalance).toBe(1_000_000);
    const dash = computeDashboardSummary([], [], [ticket], tCash, NOV);
    expect(dash.cashCollectedNet).toBe(1_000_000);
    expect(dash.grossProfit).toBe(533_333);
  });

  it("phiếu chưa trả máy hoàn trả trước: chưa kết chuyển lãi nên không trừ lãi", () => {
    const ticket = mkTicket({ id: "t_pre", status: "dang_sua", returnDate: null });
    const tCash: CashEntry[] = [
      { id: "cp1", kind: "thu", amount: 500_000, method: "tien_mat", note: "Trả trước phiếu", date: "2026-11-15", ticketId: "t_pre", ticketPaymentId: "tp9", createdAt: TS_NOV },
      { id: "cp2", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn trả trước", date: "2026-12-09", ticketId: "t_pre", createdAt: TS_DEC },
    ];
    const cb = computeCashbookSummary([], [ticket], tCash, { year: 2026, month: "all" }, "collect");
    expect(cb.profitGross).toBe(0);
    expect(cb.allTimeBalance).toBe(0);
    expect(cb.entries.find((e) => e.sourceType === "ticket_refund")).toBeDefined();
  });

  it("lãi lũy kế trên thẻ đơn trừ hoàn, lãi lần thu gần nhất giữ nguyên", () => {
    const tl = paymentProfitTimeline("o_ftn", buildJournalEntries([order], [], cash));
    expect(tl.latestProfitThisPayment).toBe(1_400_000);
    expect(tl.cumulativeProfit).toBe(1_050_000);
  });

  it("shared + server money-engine một implementation (2 file giống hệt)", () => {
    expect(read("shared/money-engine.ts")).toBe(read("server/money-engine.ts"));
  });
});

describe("3 — KPI Đã thu Dashboard dùng tiền giữ ròng cashCollectedNet", () => {
  it("Android: hero + progress + KPI ĐÃ THU đọc cashCollectedNet, không dash.revenue", () => {
    const src = read("components/dashboard-android.tsx");
    expect(src).toContain("collectedProgress(dash.cashCollectedNet, dash.realizedRevenue)");
    expect(src).toContain("dash.cashCollectedNet");
    expect(src).toContain("value={dash.cashCollectedNet}");
    expect(src).not.toMatch(/dash\.revenue(?![A-Za-z])/);
  });

  it("Windows: KPI + thanh Đã thu + % đọc cashCollectedNet, không dash.revenue", () => {
    const src = read("components/dashboard-web.tsx");
    expect(src).toContain("money(dash?.cashCollectedNet)");
    expect(src).toContain("dash.cashCollectedNet / dash.realizedRevenue");
    expect(src).not.toMatch(/dash\?\.revenue(?![A-Za-z])/);
    expect(src).not.toMatch(/dash\.revenue(?![A-Za-z])/);
  });
});

describe("4 — nav/cart safe-area theo insets.bottom thật", () => {
  it("helper hình học: padding nội dung + cart trên nav, inset 0/24/34/48", async () => {
    const mod = (await import("../lib/floating-nav").catch(() => null)) as
      | typeof import("../lib/floating-nav")
      | null;
    expect(mod).not.toBeNull();
    for (const inset of [0, 24, 34, 48]) {
      // Nav Obsidian: bottom inset+12, cao 60 → đỉnh nav ở inset+72 từ đáy màn.
      expect(mod!.floatingNavTopOffset(inset)).toBe(inset + 74);
      // Padding đáy nội dung phải vượt đỉnh nav (có khoảng thở 12).
      expect(mod!.contentBottomPadding(inset)).toBe(inset + 86);
      expect(mod!.contentBottomPadding(inset)).toBeGreaterThan(mod!.floatingNavTopOffset(inset));
      // Cart pill đáy nằm trên đỉnh nav, không chồng (khoảng 8).
      expect(mod!.cartBarBottomOffset(inset)).toBe(inset + 82);
      expect(mod!.cartBarBottomOffset(inset)).toBeGreaterThan(mod!.floatingNavTopOffset(inset));
    }
    expect(mod!.contentBottomPadding(48)).toBeGreaterThanOrEqual(132);
  });

  it("không còn padding đáy cố định 128/132 ở màn tab + Dashboard Android", () => {
    for (const f of [
      "app/(tabs)/cashbook.tsx",
      "app/(tabs)/inventory.tsx",
      "app/(tabs)/orders.tsx",
      "app/(tabs)/repairs.tsx",
      "app/(tabs)/transactions.tsx",
      "app/(tabs)/customers.tsx",
      "components/dashboard-android.tsx",
    ]) {
      const src = read(f);
      expect(src, f).not.toMatch(/paddingBottom: 12[82]\b/);
      expect(src, f).toContain("contentBottomPadding");
    }
  });

  it("cart pill + catalog sales dùng offset theo inset, không bottomInset + 76", () => {
    const src = read("app/(tabs)/sales.tsx");
    expect(src).toContain("cartBarBottomOffset(bottomInset)");
    expect(src).not.toContain("bottomInset + 76");
    expect(src).toContain("floatingNavTopOffset(bottomInset)");
  });
});

describe("5 — vòng sửa NO-GO checker: chi hoàn gắn phiếu/đơn link + legacy refundAmount", () => {
  // Phiếu 1,5tr vốn 700k đã trả, đơn link 1,5tr đã thu đủ tháng 11.
  const linkedTicket = (over: Partial<RepairTicket> = {}) =>
    mkTicket({ id: "t_link", linkedOrderId: "o_link", ...over });
  const linkedOrder = (over: Partial<Order> = {}) =>
    mkOrder({
      id: "o_link",
      ref: "DH-LINK",
      total: 1_500_000,
      linkedTicketId: "t_link",
      items: [
        { productId: null, sku: "DV", name: "Sửa chữa: Máy mẫu", kind: "dich_vu", price: 1_500_000, cost: 700_000, qty: 1, imei: "", color: "", ticketId: "t_link" },
      ],
      ...over,
    } as Partial<Order>);
  const thuOrder: CashEntry = {
    id: "c_thu", kind: "thu", amount: 1_500_000, method: "tien_mat", note: "",
    date: "2026-11-15", orderId: "o_link", createdAt: TS_NOV,
  };

  it("chi gắn cả orderId+ticketId: journal emit đúng 1 lần, két/lãi/Đã thu trừ 1 lần", () => {
    const cash: CashEntry[] = [
      thuOrder,
      { id: "c_ref", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn", date: "2026-12-09", orderId: "o_link", ticketId: "t_link", createdAt: TS_DEC },
    ];
    const journal = buildJournalEntries([linkedOrder()], [linkedTicket()], cash);
    const refunds = journal.filter((e) => e.cashEntryId === "c_ref");
    expect(refunds).toHaveLength(1);
    expect(refunds[0].profit).toBe(-266_667);
    const cb = computeCashbookSummary([linkedOrder()], [linkedTicket()], cash, { year: 2026, month: "all" }, "order");
    expect(cb.profitGross).toBe(533_333); // lãi tổng 800k × 1/1,5tr, trừ đúng 1 lần
    expect(cb.allTimeBalance).toBe(1_000_000);
    const dash = computeDashboardSummary([], [linkedOrder()], [linkedTicket()], cash, NOV);
    expect(dash.cashCollectedNet).toBe(1_000_000);
    expect(dash.grossProfit).toBe(533_333);
  });

  it("chi cả 2 id ở nhánh hủy: đơn voided + phiếu cancelled cũng chỉ emit 1 lần, lãi 0", () => {
    const order = linkedOrder({ status: "refunded", refundAmount: 500_000 });
    const ticket = linkedTicket({ status: "cancelled", refundAmount: 500_000, returnDate: null });
    const cash: CashEntry[] = [
      thuOrder,
      { id: "c_ref", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn", date: "2026-12-09", orderId: "o_link", ticketId: "t_link", createdAt: TS_DEC },
    ];
    const journal = buildJournalEntries([order], [ticket], cash);
    expect(journal.filter((e) => e.cashEntryId === "c_ref")).toHaveLength(1);
    const cb = computeCashbookSummary([order], [ticket], cash, { year: 2026, month: "all" }, "collect");
    expect(cb.profitGross).toBe(0);
    expect(cb.allTimeBalance).toBe(1_000_000); // thu 1,5tr − hoàn 500k đúng 1 lần
  });

  it("chi cả 2 id khi phiếu chưa trả máy: không emit thêm ticket_refund", () => {
    const ticket = linkedTicket({ status: "dang_sua", returnDate: null });
    const cash: CashEntry[] = [
      thuOrder,
      { id: "c_ref", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn", date: "2026-12-09", orderId: "o_link", ticketId: "t_link", createdAt: TS_DEC },
    ];
    const journal = buildJournalEntries([linkedOrder()], [ticket], cash);
    expect(journal.filter((e) => e.cashEntryId === "c_ref")).toHaveLength(1);
    const cb = computeCashbookSummary([linkedOrder()], [ticket], cash, { year: 2026, month: "all" }, "order");
    expect(cb.allTimeBalance).toBe(1_000_000);
    expect(cb.profitGross).toBe(533_333);
  });

  it("chi chỉ gắn ticketId trên phiếu có đơn link: Dashboard Đã thu ròng khớp Sổ quỹ", () => {
    const cash: CashEntry[] = [
      thuOrder,
      { id: "c_ref", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn phiếu", date: "2026-12-09", ticketId: "t_link", createdAt: TS_DEC },
    ];
    const dashNov = computeDashboardSummary([], [linkedOrder()], [linkedTicket()], cash, NOV);
    expect(dashNov.cashCollectedNet).toBe(1_000_000); // không phải 1.500.000 gộp
    expect(dashNov.grossProfit).toBe(533_333);
    const dashDec = computeDashboardSummary([], [linkedOrder()], [linkedTicket()], cash, DEC);
    expect(dashDec.cashCollectedNet).toBe(0); // gán tháng làm việc phiếu/đơn T11
    expect(dashDec.grossProfit).toBe(0);
    const cb = computeCashbookSummary([linkedOrder()], [linkedTicket()], cash, { year: 2026, month: "all" }, "order");
    expect(cb.profitGross).toBe(dashNov.grossProfit);
    expect(cb.allTimeBalance).toBe(dashNov.cashCollectedNet);
  });

  it("hoàn 2 lần khác nhánh (đơn 300k + phiếu 200k): Đã thu/lãi trừ đủ cả hai", () => {
    const order = linkedOrder({
      paymentEvents: [{ paymentId: "pe1", orderId: "o_link", amount: 1_500_000, paymentMethod: "tien_mat", timestamp: TS_NOV }],
      refundAmount: 300_000,
      refundEvents: [{ refundId: "re1", orderId: "o_link", amount: 300_000, timestamp: TS_DEC, kind: "cash", linkedReturnedItemId: null }],
    });
    const cash: CashEntry[] = [
      thuOrder,
      { id: "c_ref_o", kind: "chi", amount: 300_000, method: "tien_mat", note: "Hoàn đơn", date: "2026-12-09", orderId: "o_link", createdAt: TS_DEC },
      { id: "c_ref_t", kind: "chi", amount: 200_000, method: "tien_mat", note: "Hoàn phiếu", date: "2026-12-09", ticketId: "t_link", createdAt: TS_DEC + 1 },
    ];
    const dash = computeDashboardSummary([], [order], [linkedTicket()], cash, NOV);
    expect(dash.cashCollectedNet).toBe(1_000_000);
    expect(dash.grossProfit).toBe(533_333);
  });

  it("đối chứng chống trừ trùng: RefundEvent đơn + chi phiếu cùng 1 khoản hoàn thì trừ 1 lần", () => {
    const order = linkedOrder({
      paymentEvents: [{ paymentId: "pe1", orderId: "o_link", amount: 1_500_000, paymentMethod: "tien_mat", timestamp: TS_NOV }],
      refundAmount: 500_000,
      refundEvents: [{ refundId: "re1", orderId: "o_link", amount: 500_000, timestamp: TS_DEC, kind: "cash", linkedReturnedItemId: null }],
    });
    const cash: CashEntry[] = [
      thuOrder,
      { id: "c_ref", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn", date: "2026-12-09", ticketId: "t_link", idemKey: "re:re1", createdAt: TS_DEC },
    ];
    const dash = computeDashboardSummary([], [order], [linkedTicket()], cash, NOV);
    expect(dash.cashCollectedNet).toBe(1_000_000);
    expect(dash.grossProfit).toBe(533_333);
  });

  it("phiếu legacy refundAmount không dòng tiền: lãi/két/Đã thu đều trừ hoàn", () => {
    const ticket = mkTicket({ refundAmount: 500_000 });
    const journal = buildJournalEntries([], [ticket], []);
    const derived = journal.filter((e) => e.sourceType === "ticket_refund");
    expect(derived).toHaveLength(1);
    expect(derived[0].chi).toBe(500_000);
    expect(derived[0].profit).toBe(-266_667);
    const cb = computeCashbookSummary([], [ticket], [], { year: 2026, month: "all" }, "order");
    expect(cb.profitGross).toBe(533_333); // không phải 800.000 (chưa trừ hoàn)
    expect(cb.allTimeBalance).toBe(1_000_000);
    const dash = computeDashboardSummary([], [], [ticket], [], NOV);
    expect(dash.cashCollectedNet).toBe(1_000_000);
    expect(dash.grossProfit).toBe(533_333);
  });

  it("phiếu legacy refundAmount có dòng thu nhưng không dòng chi: vẫn trừ hoàn đủ", () => {
    const ticket = mkTicket({ refundAmount: 500_000 });
    const cash: CashEntry[] = [
      { id: "ct1", kind: "thu", amount: 1_500_000, method: "tien_mat", note: "", date: "2026-11-15", ticketId: "t_ftn", ticketPaymentId: "tp1", createdAt: TS_NOV },
    ];
    const cb = computeCashbookSummary([], [ticket], cash, { year: 2026, month: "all" }, "order");
    expect(cb.profitGross).toBe(533_333);
    expect(cb.allTimeBalance).toBe(1_000_000);
    const dash = computeDashboardSummary([], [], [ticket], cash, NOV);
    expect(dash.cashCollectedNet).toBe(1_000_000);
    expect(dash.grossProfit).toBe(533_333);
  });

  it("phiếu link đơn legacy refundAmount không dòng chi: Đã thu/lãi trừ hoàn 1 lần", () => {
    const ticket = linkedTicket({ refundAmount: 500_000 });
    const dash = computeDashboardSummary([], [linkedOrder()], [ticket], [thuOrder], NOV);
    expect(dash.cashCollectedNet).toBe(1_000_000);
    expect(dash.grossProfit).toBe(533_333);
    const cb = computeCashbookSummary([linkedOrder()], [ticket], [thuOrder], { year: 2026, month: "all" }, "order");
    expect(cb.allTimeBalance).toBe(1_000_000);
    expect(cb.profitGross).toBe(533_333);
  });

  it("đối chứng chống derived trùng: hoàn đã có chi gắn đơn + refundAmount phiếu gương thì trừ 1 lần", () => {
    const order = linkedOrder({
      paymentEvents: [{ paymentId: "pe1", orderId: "o_link", amount: 1_500_000, paymentMethod: "tien_mat", timestamp: TS_NOV }],
      refundAmount: 500_000,
      refundEvents: [{ refundId: "re1", orderId: "o_link", amount: 500_000, timestamp: TS_DEC, kind: "cash", linkedReturnedItemId: null }],
    });
    const ticket = linkedTicket({ refundAmount: 500_000 });
    const cash: CashEntry[] = [
      thuOrder,
      { id: "c_ref", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn đơn", date: "2026-12-09", orderId: "o_link", createdAt: TS_DEC },
    ];
    const dash = computeDashboardSummary([], [order], [ticket], cash, NOV);
    expect(dash.cashCollectedNet).toBe(1_000_000);
    expect(dash.grossProfit).toBe(533_333);
    const cb = computeCashbookSummary([order], [ticket], cash, { year: 2026, month: "all" }, "order");
    expect(cb.allTimeBalance).toBe(1_000_000);
  });
});

describe("6 — vòng sửa NO-GO 2: Đã thu ròng khớp két/lãi ở hình dạng kề (legacy không dòng thu, chi gắn đơn khác)", () => {
  const linkedTicket = (over: Partial<RepairTicket> = {}) =>
    mkTicket({ id: "t_link", linkedOrderId: "o_link", ...over });
  const linkedOrder = (over: Partial<Order> = {}) =>
    mkOrder({
      id: "o_link",
      ref: "DH-LINK",
      total: 1_500_000,
      linkedTicketId: "t_link",
      items: [
        { productId: null, sku: "DV", name: "Sửa chữa: Máy mẫu", kind: "dich_vu", price: 1_500_000, cost: 700_000, qty: 1, imei: "", color: "", ticketId: "t_link" },
      ],
      ...over,
    } as Partial<Order>);
  const otherOrder = (over: Partial<Order> = {}) =>
    mkOrder({
      id: "o_other",
      ref: "DH-OTHER",
      total: 1_500_000,
      items: [
        { productId: null, sku: "MAY", name: "Máy mẫu", kind: "may_iphone", price: 1_500_000, cost: 700_000, qty: 1, imei: "", color: "" },
      ],
      ...over,
    } as Partial<Order>);
  const thu = (id: string, orderId: string): CashEntry => ({
    id, kind: "thu", amount: 1_500_000, method: "tien_mat", note: "",
    date: "2026-11-15", orderId, createdAt: TS_NOV,
  });

  it("phiếu da_tra không link, chi hoàn gắn phiếu nhưng không dòng thu: Đã thu 1tr khớp két/lãi", () => {
    const ticket = mkTicket();
    const cash: CashEntry[] = [
      { id: "c_ref", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn phiếu", date: "2026-12-09", ticketId: "t_ftn", createdAt: TS_DEC },
    ];
    const dashNov = computeDashboardSummary([], [], [ticket], cash, NOV);
    expect(dashNov.cashCollectedNet).toBe(1_000_000); // không kẹp về 0, không gộp 1,5tr
    expect(dashNov.grossProfit).toBe(533_333);
    const dashDec = computeDashboardSummary([], [], [ticket], cash, DEC);
    expect(dashDec.cashCollectedNet).toBe(0);
    expect(dashDec.grossProfit).toBe(0);
    const cbOrder = computeCashbookSummary([], [ticket], cash, { year: 2026, month: "all" }, "order");
    expect(cbOrder.allTimeBalance).toBe(dashNov.cashCollectedNet);
    expect(cbOrder.profitGross).toBe(dashNov.grossProfit);
    // Sổ quỹ Tiền vào két: thu legacy suy ra tháng làm việc, hoàn tháng hoàn thật.
    const cbNov = computeCashbookSummary([], [ticket], cash, NOV, "collect");
    expect(cbNov.thu).toBe(1_500_000);
    expect(cbNov.profitGross).toBe(800_000);
    const cbDec = computeCashbookSummary([], [ticket], cash, DEC, "collect");
    expect(cbDec.chiCash).toBe(500_000);
    expect(cbDec.profitGross).toBe(-266_667);
    expect(cbDec.endBalance).toBe(1_000_000);
  });

  it("biến thể refundAmount 500k + chi phiếu 200k, không dòng thu: Đã thu/két/lãi vẫn 1tr/1tr/533.333", () => {
    const ticket = mkTicket({ refundAmount: 500_000 });
    const cash: CashEntry[] = [
      { id: "c_ref", kind: "chi", amount: 200_000, method: "tien_mat", note: "Hoàn phiếu", date: "2026-12-09", ticketId: "t_ftn", createdAt: TS_DEC },
    ];
    const journal = buildJournalEntries([], [ticket], cash);
    const derived = journal.filter((e) => e.id === "derived:ticket-refund:t_ftn");
    expect(derived).toHaveLength(1);
    expect(derived[0].chi).toBe(300_000); // phần thiếu, không trừ quá tay
    const dash = computeDashboardSummary([], [], [ticket], cash, NOV);
    expect(dash.cashCollectedNet).toBe(1_000_000);
    expect(dash.grossProfit).toBe(533_333);
    const cb = computeCashbookSummary([], [ticket], cash, { year: 2026, month: "all" }, "order");
    expect(cb.allTimeBalance).toBe(1_000_000);
    expect(cb.profitGross).toBe(533_333);
  });

  it("chi gắn orderId đơn KHÁC + ticketId phiếu link: Đã thu không trừ hoàn 2 lần", () => {
    const cash: CashEntry[] = [
      thu("c_thu_link", "o_link"),
      thu("c_thu_other", "o_other"),
      { id: "c_ref", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn", date: "2026-12-09", orderId: "o_other", ticketId: "t_link", createdAt: TS_DEC },
    ];
    const orders = [linkedOrder(), otherOrder()];
    const journal = buildJournalEntries(orders, [linkedTicket()], cash);
    expect(journal.filter((e) => e.cashEntryId === "c_ref")).toHaveLength(1);
    const dash = computeDashboardSummary([], orders, [linkedTicket()], cash, NOV);
    expect(dash.cashCollectedNet).toBe(2_500_000); // 1,5tr phiếu-link + (1,5tr − 500k) đơn kia
    expect(dash.grossProfit).toBe(1_333_333);
    const cb = computeCashbookSummary(orders, [linkedTicket()], cash, { year: 2026, month: "all" }, "order");
    expect(cb.allTimeBalance).toBe(dash.cashCollectedNet);
    expect(cb.profitGross).toBe(dash.grossProfit);
  });

  it("chi gắn orderId đơn khác đã voided + ticketId: Đã thu vẫn khớp két, không trừ 2 lần", () => {
    const cash: CashEntry[] = [
      thu("c_thu_link", "o_link"),
      thu("c_thu_other", "o_other"),
      { id: "c_ref", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn", date: "2026-12-09", orderId: "o_other", ticketId: "t_link", createdAt: TS_DEC },
    ];
    const orders = [linkedOrder(), otherOrder({ status: "refunded" })];
    const dash = computeDashboardSummary([], orders, [linkedTicket()], cash, NOV);
    expect(dash.cashCollectedNet).toBe(2_500_000);
    expect(dash.grossProfit).toBe(800_000); // cặp voided profit null, lãi phiếu-link nguyên
    const cb = computeCashbookSummary(orders, [linkedTicket()], cash, { year: 2026, month: "all" }, "order");
    expect(cb.allTimeBalance).toBe(2_500_000);
    expect(cb.profitGross).toBe(800_000);
  });

  it("đối chứng: chi gắn orderId không tồn tại + ticketId thì phía phiếu vẫn trừ (journal emit ticket_refund)", () => {
    const cash: CashEntry[] = [
      thu("c_thu_link", "o_link"),
      { id: "c_ref", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn", date: "2026-12-09", orderId: "o_gone", ticketId: "t_link", createdAt: TS_DEC },
    ];
    const dash = computeDashboardSummary([], [linkedOrder()], [linkedTicket()], cash, NOV);
    expect(dash.cashCollectedNet).toBe(1_000_000);
    expect(dash.grossProfit).toBe(533_333);
    const cb = computeCashbookSummary([linkedOrder()], [linkedTicket()], cash, { year: 2026, month: "all" }, "order");
    expect(cb.allTimeBalance).toBe(1_000_000);
  });

  it("Nhẹ: phiếu nợ chưa thu đồng nào + refundAmount không dòng tiền: két/lãi/Đã thu không âm khống", () => {
    const ticket = mkTicket({ paymentModel: "debt", refundAmount: 500_000 } as Partial<RepairTicket>);
    const journal = buildJournalEntries([], [ticket], []);
    expect(journal.filter((e) => e.sourceType === "ticket_refund")).toHaveLength(0);
    const cb = computeCashbookSummary([], [ticket], [], { year: 2026, month: "all" }, "order");
    expect(cb.allTimeBalance).toBe(0);
    expect(cb.profitGross).toBe(0);
    const dash = computeDashboardSummary([], [], [ticket], [], NOV);
    expect(dash.cashCollectedNet).toBe(0);
    expect(dash.grossProfit).toBe(0);
  });

  it("Nhẹ: phiếu cancelled legacy refundAmount có thu, không dòng chi: hoàn không mất tích", () => {
    const ticket = mkTicket({ status: "cancelled", refundAmount: 500_000, returnDate: null });
    const cash: CashEntry[] = [
      { id: "ct1", kind: "thu", amount: 1_500_000, method: "tien_mat", note: "", date: "2026-11-15", ticketId: "t_ftn", ticketPaymentId: "tp1", createdAt: TS_NOV },
    ];
    const journal = buildJournalEntries([], [ticket], cash);
    const derived = journal.filter((e) => e.id === "derived:ticket-refund:t_ftn");
    expect(derived).toHaveLength(1);
    expect(derived[0].chi).toBe(500_000);
    expect(derived[0].profit).toBeNull(); // cặp hủy: lãi 0, không âm khống
    const cb = computeCashbookSummary([], [ticket], cash, { year: 2026, month: "all" }, "order");
    expect(cb.allTimeBalance).toBe(1_000_000);
    expect(cb.profitGross).toBe(0);
    const dash = computeDashboardSummary([], [], [ticket], cash, NOV);
    expect(dash.cashCollectedNet).toBe(1_000_000);
    expect(dash.grossProfit).toBe(0);
  });

  it("Nhẹ biến thể: cancelled refundAmount 500k + chi 200k thì derived đúng phần thiếu; cancelled chưa thu thì không âm", () => {
    const ticket = mkTicket({ status: "cancelled", refundAmount: 500_000, returnDate: null });
    const cash: CashEntry[] = [
      { id: "ct1", kind: "thu", amount: 1_500_000, method: "tien_mat", note: "", date: "2026-11-15", ticketId: "t_ftn", ticketPaymentId: "tp1", createdAt: TS_NOV },
      { id: "ct2", kind: "chi", amount: 200_000, method: "tien_mat", note: "Hoàn", date: "2026-12-09", ticketId: "t_ftn", createdAt: TS_DEC },
    ];
    const dash = computeDashboardSummary([], [], [ticket], cash, NOV);
    expect(dash.cashCollectedNet).toBe(1_000_000);
    const cb = computeCashbookSummary([], [ticket], cash, { year: 2026, month: "all" }, "order");
    expect(cb.allTimeBalance).toBe(1_000_000);
    expect(cb.profitGross).toBe(0);
    // Chưa thu đồng nào + refundAmount: không suy chi âm két.
    const cbEmpty = computeCashbookSummary([], [ticket], [], { year: 2026, month: "all" }, "order");
    expect(cbEmpty.allTimeBalance).toBe(0);
    const dashEmpty = computeDashboardSummary([], [], [ticket], [], NOV);
    expect(dashEmpty.cashCollectedNet).toBe(0);
  });

  it("kề cùng họ: chi gắn đơn khác + ticketId, phiếu không link (có/không dòng thu) không trừ 2 lần", () => {
    const other = otherOrder();
    const chi2id: CashEntry = {
      id: "c_ref", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn",
      date: "2026-12-09", orderId: "o_other", ticketId: "t_ftn", createdAt: TS_DEC,
    };
    // Có dòng thu phiếu riêng.
    const cashThu: CashEntry[] = [
      { id: "ct1", kind: "thu", amount: 1_500_000, method: "tien_mat", note: "", date: "2026-11-15", ticketId: "t_ftn", ticketPaymentId: "tp1", createdAt: TS_NOV },
      thu("c_thu_other", "o_other"),
      chi2id,
    ];
    const dashThu = computeDashboardSummary([], [other], [mkTicket()], cashThu, NOV);
    expect(dashThu.cashCollectedNet).toBe(2_500_000);
    expect(dashThu.grossProfit).toBe(1_333_333);
    // Không dòng thu phiếu (thu legacy suy ra).
    const cashNoThu: CashEntry[] = [thu("c_thu_other", "o_other"), chi2id];
    const dashNoThu = computeDashboardSummary([], [other], [mkTicket()], cashNoThu, NOV);
    expect(dashNoThu.cashCollectedNet).toBe(2_500_000);
    const cb = computeCashbookSummary([other], [mkTicket()], cashNoThu, { year: 2026, month: "all" }, "order");
    expect(cb.allTimeBalance).toBe(2_500_000);
  });

  it("kề cùng họ: phiếu cancelled + chi gắn đơn khác + ticketId không trừ 2 lần ở retained", () => {
    const ticket = mkTicket({ status: "cancelled", returnDate: null });
    const cash: CashEntry[] = [
      { id: "ct1", kind: "thu", amount: 1_500_000, method: "tien_mat", note: "", date: "2026-11-15", ticketId: "t_ftn", ticketPaymentId: "tp1", createdAt: TS_NOV },
      thu("c_thu_other", "o_other"),
      { id: "c_ref", kind: "chi", amount: 500_000, method: "tien_mat", note: "Hoàn", date: "2026-12-09", orderId: "o_other", ticketId: "t_ftn", createdAt: TS_DEC },
    ];
    const dash = computeDashboardSummary([], [otherOrder()], [ticket], cash, NOV);
    expect(dash.cashCollectedNet).toBe(2_500_000);
    expect(dash.grossProfit).toBe(533_333);
    const cb = computeCashbookSummary([otherOrder()], [ticket], cash, { year: 2026, month: "all" }, "order");
    expect(cb.allTimeBalance).toBe(2_500_000);
  });
});
