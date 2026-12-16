/**
 * viec-can-lam-no-gia-1512.test.ts — Việc cần làm ghi còn nợ sai (ảnh 15/12).
 *
 * Ảnh: chú Hùng 1.650.000đ, Anh realme c65s 550.000đ, Chị Cúc 650.000đ,
 * Đăng Khương 1.150.000đ, Bé Nhung 200.000đ, O Thiện 1.400.000đ,
 * A,Hùng 650.000đ — nợ thật toàn thời gian chỉ Nhung 200.000đ.
 *
 * Nguyên nhân: global-search-tasks tự tính owed = ticket.price − Σ cash
 * (ticketId, thu), bỏ qua tiền đã thu ở đơn link (PaymentEvent của đơn,
 * dòng cash gắn orderId không gắn ticketId) và data cũ da_tra đã thu
 * không có dòng cash riêng; đồng thời liệt kê cả phiếu lẫn đơn partial
 * (trùng phiếu↔đơn) và đọc o.status thô.
 *
 * Luật: nợ chỉ sau trả máy/kết sổ qua giỏ + xác nhận nợ; phiếu chờ lấy
 * máy chưa nợ; đã thu đủ (kể cả payment ở đơn link / data cũ) không hiện
 * nợ; trừ trùng phiếu-đơn; phụ kiện/dịch vụ không nợ; PaymentEvent là
 * nguồn tiền duy nhất. Một logic nợ: buildDebtTaskRows (money-engine)
 * phải khớp computeDebtSummary = Dashboard = Sổ quỹ = Σ Khách nợ.
 *
 * Fixture dựng lại đúng số tiền trong ảnh, SĐT mẫu 090000000x.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildDebtTaskRows,
  computeCashbookSummary,
  computeDashboardSummary,
  computeDebtSummary,
  groupCustomers,
  summarizeTransactionsHub,
  type CashEntry,
  type Order,
  type RepairTicket,
} from "../shared/money-engine";

const APP_DIR = path.join(__dirname, "..");
const DEC = { year: 2026, month: 12 as const };

function mkTicket(over: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: "t_x",
    date: "2026-11-20",
    createdAt: 1763600000000,
    status: "da_tra",
    model: "iPhone 12",
    imei: "",
    color: "",
    customerName: "Khách Mẫu",
    customerPhone: "0900000001",
    intake: "",
    note: "",
    partsNote: "",
    unlockPassword: "",
    conditionTags: [],
    accessories: [],
    parts: [],
    laborFee: 0,
    costTotal: 0,
    price: 1_000_000,
    warrantyMonths: 0,
    warrantyTest7: false,
    warrantyUntil: null,
    returnDate: "2026-11-25",
    paidAt: null,
    method: "tien_mat",
    paymentModel: null,
    linkedOrderId: null,
    payOrderId: null,
    cashId: null,
    rev: 1,
    ...over,
  };
}

function mkOrder(over: Partial<Order> = {}): Order {
  return {
    id: "o_x",
    ref: "DHX",
    date: "2026-11-25",
    createdAt: 1764000000000,
    customerName: "Khách Mẫu",
    customerPhone: "0900000001",
    items: [],
    total: 1_000_000,
    method: "tien_mat",
    note: "",
    warrantyMonths: 0,
    touchWarranty: false,
    cashId: null,
    linkedTicketId: null,
    status: "paid",
    paymentEvents: [],
    refundEvents: [],
    rev: 1,
    ...over,
  };
}

/** Đơn link phiếu đã thu `paid` qua PaymentEvent (nguồn tiền duy nhất). */
function ticketOrder(
  id: string,
  ticket: RepairTicket,
  paid: number,
  over: Partial<Order> = {},
): { order: Order; cash: CashEntry[] } {
  const order = mkOrder({
    id,
    ref: `DH-${id}`,
    customerName: ticket.customerName,
    customerPhone: ticket.customerPhone,
    total: ticket.price,
    linkedTicketId: ticket.id,
    items: [
      {
        productId: null,
        ticketId: ticket.id,
        sku: "",
        name: `Sửa chữa: ${ticket.model}`,
        kind: "sua_chua",
        price: ticket.price,
        cost: 0,
        qty: 1,
        imei: "",
        color: "",
        paidTicketPrice: ticket.price,
      },
    ],
    status: paid >= ticket.price ? "paid" : "partial",
    paymentEvents:
      paid > 0
        ? [
            {
              paymentId: `pe_${id}`,
              orderId: id,
              sourceType: "cart",
              amount: paid,
              paymentMethod: "tien_mat",
              timestamp: 1764000000000,
              idemKey: `pe:pe_${id}`,
            },
          ]
        : [],
    ...over,
  });
  // Dòng Sổ quỹ sinh từ PaymentEvent: gắn orderId, KHÔNG gắn ticketId —
  // đúng chỗ công thức cũ của Việc cần làm bỏ sót.
  const cash: CashEntry[] =
    paid > 0
      ? [
          {
            id: `c_${id}`,
            kind: "thu",
            amount: paid,
            method: "tien_mat",
            note: "",
            date: "2026-11-25",
            orderId: id,
            ticketId: null,
            ticketPaymentId: null,
            idemKey: `pe:pe_${id}`,
            createdAt: 1764000000000,
          },
        ]
      : [];
  return { order, cash };
}

function mkTicketCash(id: string, ticketId: string, amount: number): CashEntry {
  return {
    id,
    kind: "thu",
    amount,
    method: "tien_mat",
    note: "Thu nợ phiếu",
    date: "2026-11-25",
    orderId: null,
    ticketId,
    ticketPaymentId: `tp_${id}`,
    idemKey: `pe:tp_${id}`,
    createdAt: 1764000000000,
  };
}

/** Fixture giống ảnh 15/12: 6 phiếu đã thu đủ + Nhung còn 200.000đ. */
function anhFixture() {
  const orders: Order[] = [];
  const tickets: RepairTicket[] = [];
  const cash: CashEntry[] = [];

  // 1. Chú Hùng 1.650.000đ — da_tra, thu đủ ở đơn link (linkedOrderId).
  const hung = mkTicket({
    id: "t_hung",
    customerName: "Chú Hùng",
    customerPhone: "0900000002",
    model: "Xsm",
    price: 1_650_000,
    linkedOrderId: "o_hung",
  });
  tickets.push(hung);
  const hungOrder = ticketOrder("o_hung", hung, 1_650_000);
  orders.push(hungOrder.order);
  cash.push(...hungOrder.cash);

  // 2. Anh realme c65s 550.000đ — data cũ da_tra đã thu, không link,
  //    không dòng cash riêng, paymentModel null (legacy đã trả).
  tickets.push(
    mkTicket({
      id: "t_realme",
      customerName: "Anh realme",
      customerPhone: "0900000003",
      model: "realme c65s",
      price: 550_000,
    }),
  );

  // 3. Chị Cúc 650.000đ — link chỉ qua order.items[].ticketId, thu đủ ở đơn.
  const cuc = mkTicket({
    id: "t_cuc",
    customerName: "Chị Cúc",
    customerPhone: "0900000004",
    model: "Xsm",
    price: 650_000,
  });
  tickets.push(cuc);
  const cucOrder = ticketOrder("o_cuc", cuc, 650_000, { linkedTicketId: null });
  orders.push(cucOrder.order);
  cash.push(...cucOrder.cash);

  // 4. Đăng Khương 1.150.000đ — đơn link thu đủ nhưng status thô kẹt partial.
  const khuong = mkTicket({
    id: "t_khuong",
    customerName: "Đăng Khương",
    customerPhone: "0900000005",
    model: "iPhone 13 Pro Max",
    price: 1_150_000,
    linkedOrderId: "o_khuong",
  });
  tickets.push(khuong);
  const khuongOrder = ticketOrder("o_khuong", khuong, 1_150_000, { status: "partial" });
  orders.push(khuongOrder.order);
  cash.push(...khuongOrder.cash);

  // 5. Bé Nhung — giá 1.700.000đ, đã thu 1.500.000đ, còn nợ thật 200.000đ.
  const nhung = mkTicket({
    id: "t_nhung",
    customerName: "Bé Nhung",
    customerPhone: "0900000006",
    model: "iPhone 12",
    price: 1_700_000,
    paymentModel: "debt",
  });
  tickets.push(nhung);
  cash.push(mkTicketCash("c_nhung", nhung.id, 1_500_000));

  // 6. O Thiện 1.400.000đ — link qua payOrderId, thu đủ ở đơn.
  const thien = mkTicket({
    id: "t_thien",
    customerName: "O Thiện",
    customerPhone: "0900000007",
    model: "iPhone 11",
    price: 1_400_000,
    payOrderId: "o_thien",
  });
  tickets.push(thien);
  const thienOrder = ticketOrder("o_thien", thien, 1_400_000);
  orders.push(thienOrder.order);
  cash.push(...thienOrder.cash);

  // 7. A,Hùng 650.000đ — đơn link qua order.linkedTicketId, thu đủ.
  const ahung = mkTicket({
    id: "t_ahung",
    customerName: "A,Hùng",
    customerPhone: "0900000008",
    model: "iPhone Xs",
    price: 650_000,
  });
  tickets.push(ahung);
  const ahungOrder = ticketOrder("o_ahung", ahung, 650_000);
  orders.push(ahungOrder.order);
  cash.push(...ahungOrder.cash);

  return { orders, tickets, cash };
}

describe("Việc cần làm — nợ giả trong ảnh 15/12", () => {
  it("1. fixture ảnh: chỉ Nhung còn nợ 200.000đ, 6 người đã thu đủ không hiện", () => {
    const { orders, tickets, cash } = anhFixture();
    const rows = buildDebtTaskRows(orders, tickets, cash);
    expect(rows).toHaveLength(1);
    expect(rows[0].customerName).toBe("Bé Nhung");
    expect(rows[0].amount).toBe(200_000);
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBe(200_000);
  });

  it("2. đối chiếu liên màn: Việc cần làm = computeDebtSummary = Dashboard = Sổ quỹ = Σ Khách nợ = 200.000đ", () => {
    const { orders, tickets, cash } = anhFixture();
    const tasksTotal = buildDebtTaskRows(orders, tickets, cash).reduce((s, r) => s + r.amount, 0);
    expect(computeDebtSummary(orders, tickets, cash).totalDebt).toBe(200_000);
    expect(computeDashboardSummary([], orders, tickets, cash, DEC).debtTotal).toBe(200_000);
    expect(computeCashbookSummary(orders, tickets, cash, DEC, "collect").debtTotal).toBe(200_000);
    expect(computeCashbookSummary(orders, tickets, cash, DEC, "order").debtTotal).toBe(200_000);
    expect(groupCustomers(orders, tickets, cash).reduce((s, g) => s + g.debt, 0)).toBe(200_000);
    expect(tasksTotal).toBe(200_000);
  });

  it("3. phiếu chờ lấy máy (sua_xong) chưa thu đồng nào → không nợ; phiếu da_tra xác nhận nợ chưa thu → nợ đủ", () => {
    const waiting = mkTicket({
      id: "t_wait",
      customerName: "Khách Chờ",
      status: "sua_xong",
      price: 900_000,
      returnDate: null,
    });
    const debt = mkTicket({
      id: "t_debt",
      customerName: "Khách Nợ",
      customerPhone: "0900000009",
      price: 900_000,
      paymentModel: "debt",
    });
    const rows = buildDebtTaskRows([], [waiting, debt], []);
    expect(rows).toHaveLength(1);
    expect(rows[0].customerName).toBe("Khách Nợ");
    expect(rows[0].amount).toBe(900_000);
  });

  it("4. trừ trùng phiếu-đơn: phiếu 1.500.000đ link đơn thu 500.000đ → đúng 1 dòng 1.000.000đ", () => {
    const t = mkTicket({ id: "t_dup", price: 1_500_000, paymentModel: "debt", linkedOrderId: "o_dup" });
    const { order, cash } = ticketOrder("o_dup", t, 500_000);
    const rows = buildDebtTaskRows([order], [t], cash);
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(1_000_000);
    expect(rows[0].amount).toBe(computeDebtSummary([order], [t], cash).totalDebt);
  });

  it("5. giỏ trộn phiếu 1.500.000đ + phụ kiện 500.000đ, thu 500.000đ (phụ kiện đủ) → 1 dòng nợ phiếu 1.500.000đ", () => {
    const t = mkTicket({ id: "t_mix", price: 1_500_000, paymentModel: "debt", linkedOrderId: "o_mix" });
    const { order, cash } = ticketOrder("o_mix", t, 500_000, {
      total: 2_000_000,
      items: [
        {
          productId: null,
          ticketId: t.id,
          sku: "",
          name: `Sửa chữa: ${t.model}`,
          kind: "sua_chua",
          price: 1_500_000,
          cost: 0,
          qty: 1,
          imei: "",
          color: "",
          paidTicketPrice: 1_500_000,
        },
        {
          productId: "p_cap",
          ticketId: null,
          sku: "CAP1",
          name: "Cáp sạc",
          kind: "phu_kien",
          price: 500_000,
          cost: 0,
          qty: 1,
          imei: "",
          color: "",
        },
      ],
    });
    const rows = buildDebtTaskRows([order], [t], cash);
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(1_500_000);
    expect(rows[0].amount).toBe(computeDebtSummary([order], [t], cash).totalDebt);
  });

  it("6. đơn chỉ phụ kiện/dịch vụ còn thiếu (data cũ) → không nợ ở mọi màn", () => {
    const order = mkOrder({
      id: "o_acc",
      ref: "DH-ACC",
      customerName: "Khách Phụ Kiện",
      total: 300_000,
      status: "partial",
      items: [
        {
          productId: "p_cap",
          ticketId: null,
          sku: "CAP1",
          name: "Cáp sạc",
          kind: "phu_kien",
          price: 300_000,
          cost: 0,
          qty: 1,
          imei: "",
          color: "",
        },
      ],
      paymentEvents: [
        {
          paymentId: "pe_acc",
          orderId: "o_acc",
          sourceType: "cart",
          amount: 100_000,
          paymentMethod: "tien_mat",
          timestamp: 1764000000000,
          idemKey: "pe:pe_acc",
        },
      ],
    });
    expect(buildDebtTaskRows([order], [], [])).toHaveLength(0);
    expect(computeDebtSummary([order], [], []).totalDebt).toBe(0);
    expect(groupCustomers([order], [], []).reduce((s, g) => s + g.debt, 0)).toBe(0);
    expect(summarizeTransactionsHub([order], [], [], { year: 2026, month: "all" }).debt).toBe(0);
    const customersSrc = fs.readFileSync(path.join(APP_DIR, "app/(tabs)/customers.tsx"), "utf8");
    expect(customersSrc).toContain("classifyOrderGroup(o) === 1");
  });

  it("7. đơn bán máy còn nợ nhưng status thô kẹt paid → vẫn hiện đúng phần thiếu", () => {
    const order = mkOrder({
      id: "o_phone",
      ref: "DH-PHONE",
      customerName: "Khách Mua Máy",
      total: 4_500_000,
      status: "paid",
      items: [
        {
          productId: "p_phone",
          ticketId: null,
          sku: "IP12",
          name: "iPhone 12",
          kind: "dien_thoai",
          price: 4_500_000,
          cost: 0,
          qty: 1,
          imei: "",
          color: "",
        },
      ],
      paymentEvents: [
        {
          paymentId: "pe_phone",
          orderId: "o_phone",
          sourceType: "cart",
          amount: 2_000_000,
          paymentMethod: "tien_mat",
          timestamp: 1764000000000,
          idemKey: "pe:pe_phone",
        },
      ],
    });
    const rows = buildDebtTaskRows([order], [], []);
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(2_500_000);
    expect(rows[0].amount).toBe(computeDebtSummary([order], [], []).totalDebt);
  });

  it("8. phiếu hủy / đơn hủy-hoàn không hiện nợ", () => {
    const cancelled = mkTicket({ id: "t_can", customerName: "Khách Hủy Phiếu", status: "cancelled", price: 800_000, paymentModel: "debt" });
    const t = mkTicket({ id: "t_ref", customerName: "Khách Hoàn Đơn", price: 800_000, paymentModel: "debt", linkedOrderId: "o_ref" });
    const { order, cash } = ticketOrder("o_ref", t, 0, { status: "refunded" });
    expect(buildDebtTaskRows([order], [cancelled], cash).filter((r) => r.customerName === cancelled.customerName)).toHaveLength(0);
  });

  it("9. component Việc cần làm dùng logic nợ chung, không tự tính price − cash / status thô", () => {
    const src = fs.readFileSync(path.join(APP_DIR, "components/global-search-tasks.tsx"), "utf8");
    expect(src).toContain("buildDebtTaskRows");
    expect(src).not.toContain("paidByTicket");
    expect(src).not.toMatch(/t\.price\s*-/);
    expect(src).not.toContain('o.status === "partial"');
  });

  it("10. shared/server money-engine vẫn giống hệt nhau", () => {
    const shared = fs.readFileSync(path.join(APP_DIR, "shared/money-engine.ts"), "utf8");
    const server = fs.readFileSync(path.join(APP_DIR, "server/money-engine.ts"), "utf8");
    expect(shared).toBe(server);
  });
});
