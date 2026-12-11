/**
 * no-don-chua-tra-may-1112.test.ts — Nợ Dashboard chỉ tính nợ ĐÃ XÁC NHẬN.
 *
 * Luật anh chốt 17:13 11/12: nợ chỉ xác định lúc khách trả tiền (ở giỏ thanh
 * toán / lúc trả máy thu tiền); trước đó phiếu chỉ là "chưa thanh toán",
 * KHÔNG phải "còn nợ". Phiếu sửa xong (sua_xong) chưa trả máy, chưa thu đồng
 * nào thì KHÔNG được cộng vào tổng nợ Dashboard — dù balanceDue = toàn bộ giá.
 *
 * CHỈ dùng dữ liệu giả (tên mẫu, SĐT mẫu 090000000x). Không dùng dữ liệu
 * thật, tên thật, SĐT thật, IMEI thật. Ca backup 07/12 đọc file sao lưu đã
 * có trong workspace để tính lại bằng hàm thật, không sửa dữ liệu.
 */
import * as fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildTicketOnlyOrderRows,
  computeCashbookSummary,
  computeDashboardSummary,
  computeDebtSummary,
  ensureOrderPaymentEventsForDataset,
  groupCustomers,
  orderDisplayStatus,
  summarizeTicketPayment,
  type CashEntry,
  type Order,
  type RepairTicket,
} from "../shared/money-engine";

function mkTicket(over: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: "t_nd_1",
    date: "2026-12-11",
    createdAt: 1765400000000,
    status: "sua_xong",
    model: "iPhone 12",
    imei: "",
    color: "",
    customerName: "Khách Mẫu A",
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
    price: 1_500_000,
    warrantyMonths: 0,
    warrantyTest7: false,
    warrantyUntil: null,
    returnDate: null,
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

/** Dòng thu trước / thu nợ của phiếu (ticketPaymentId = tiền thật đã thu). */
function mkTicketCash(id: string, ticketId: string, amount: number): CashEntry {
  return {
    id,
    kind: "thu",
    amount,
    method: "tien_mat",
    note: "",
    date: "2026-12-11",
    orderId: null,
    ticketId,
    ticketPaymentId: `tp_${id}`,
    idemKey: `tp:${id}`,
    createdAt: 1765400000000,
  };
}

/** Đọc file sao lưu 07/12 (đã có trong workspace) thành dataset hàm thật dùng được. */
function loadBackup0712(): { orders: Order[]; tickets: RepairTicket[]; cash: CashEntry[] } {
  const raw = JSON.parse(
    fs.readFileSync("/home/hatch/workspace/build/deploy-moi-0712/sao-luu-moi-2026-12-07.json", "utf-8"),
  );
  const data = raw.data;
  const toInt = (v: unknown) => {
    const n = typeof v === "number" ? v : parseInt(String(v ?? "0"), 10);
    return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
  };
  const orders: Order[] = (data.orders ?? []).map((o: any) => ({
    id: String(o.id),
    ref: String(o.id),
    date: String(o.date ?? ""),
    createdAt: Number(o.createdAt ?? 0),
    customerName: String(o.customer ?? ""),
    customerPhone: String(o.customerPhone ?? ""),
    items: (o.items ?? []).map((it: any) => ({
      productId: it.productId ?? null,
      ticketId: it.ticketId ?? null,
      sku: String(it.sku ?? ""),
      name: String(it.name ?? ""),
      kind: String(it.kind ?? ""),
      price: toInt(it.price),
      cost: toInt(it.cost),
      qty: Math.max(1, toInt(it.qty ?? 1)),
      imei: String(it.imei ?? ""),
      color: String(it.color ?? ""),
      paidTicketPrice: it.paidTicketPrice ?? null,
    })),
    total: toInt(o.total),
    method: typeof o.payment === "string" ? o.payment : "",
    note: "",
    warrantyMonths: toInt(o.warrantyMonths),
    touchWarranty: Boolean(o.touchWarranty),
    cashId: null,
    linkedTicketId: o.linkedTicketId ?? null,
    status: o.status,
    dueDate: null,
    rev: 1,
  }));
  const tickets: RepairTicket[] = (data.tickets ?? []).map((t: any) => ({
    id: String(t.id),
    date: String(t.date ?? t.dateIn ?? ""),
    createdAt: Number(t.createdAt ?? 0),
    status: t.status,
    model: String(t.model ?? ""),
    imei: String(t.imei ?? ""),
    color: String(t.color ?? ""),
    customerName: String(t.customerName ?? t.customer ?? ""),
    customerPhone: String(t.customerPhone ?? ""),
    intake: "",
    note: "",
    partsNote: "",
    unlockPassword: "",
    conditionTags: [],
    accessories: [],
    parts: (t.parts ?? []).map((p: any) => ({
      name: String(p.name ?? ""),
      cost: toInt(p.cost),
      sale: toInt(p.sale),
      productId: p.productId ?? null,
    })),
    laborFee: toInt(t.laborFee),
    costTotal: toInt(t.costTotal),
    price: toInt(t.price),
    warrantyMonths: toInt(t.warrantyMonths),
    warrantyTest7: Boolean(t.warrantyTest7),
    warrantyUntil: t.warrantyUntil ?? null,
    returnDate: t.returnDate ?? null,
    paidAt: t.paidAt ?? null,
    dueDate: t.dueDate ?? null,
    method: "",
    paymentModel: t.paymentModel ?? null,
    linkedOrderId: t.linkedOrderId ?? null,
    payOrderId: t.payOrderId ?? null,
    cashId: t.cashId ?? null,
    rev: 1,
  }));
  const cash: CashEntry[] = (data.cash ?? []).map((c: any) => ({
    id: String(c.id),
    kind: c.kind,
    amount: toInt(c.amount),
    method: String(c.method ?? ""),
    note: String(c.note ?? ""),
    date: String(c.date ?? ""),
    orderId: c.orderId ?? null,
    ticketId: c.ticketId ?? null,
    ticketPaymentId: c.ticketPaymentId ?? null,
    idemKey: c.idemKey ?? undefined,
    createdAt: Number(c.createdAt ?? 0),
  }));
  ensureOrderPaymentEventsForDataset(orders, cash);
  return { orders, tickets, cash };
}

describe("nợ Dashboard 11/12 — chỉ nợ đã xác nhận (phiếu da_tra)", () => {
  it("1. phiếu sua_xong giá 1.500.000đ, chưa trả đồng nào → tổng nợ = 0", () => {
    const t = mkTicket({ status: "sua_xong", price: 1_500_000 });
    expect(summarizeTicketPayment(t, [], []).balanceDue).toBe(1_500_000);
    expect(summarizeTicketPayment(t, [], []).paymentStatus).toBe("unpaid");
    expect(computeDebtSummary([], [t], []).totalDebt).toBe(0);
    expect(computeDebtSummary([], [t], []).ticketDebt).toBe(0);
  });

  it("2. phiếu dang_sua / nhan_may giá > 0, chưa thu → tổng nợ = 0", () => {
    const tickets = [
      mkTicket({ id: "t_nd_2a", status: "dang_sua", price: 800_000 }),
      mkTicket({ id: "t_nd_2b", status: "nhan_may", price: 2_000_000 }),
    ];
    expect(computeDebtSummary([], tickets, []).totalDebt).toBe(0);
  });

  it("3. phiếu da_tra trả 0đ lúc trả máy (paymentModel=debt) → cộng toàn bộ 1.500.000đ", () => {
    const t = mkTicket({
      status: "da_tra",
      price: 1_500_000,
      returnDate: "2026-12-11",
      paymentModel: "debt",
    });
    expect(computeDebtSummary([], [t], []).totalDebt).toBe(1_500_000);
  });

  it("4. phiếu da_tra trả thiếu 500.000đ/1.500.000đ → chỉ cộng phần thiếu 1.000.000đ", () => {
    const t = mkTicket({
      status: "da_tra",
      price: 1_500_000,
      returnDate: "2026-12-11",
      paymentModel: "debt",
    });
    const cash = [mkTicketCash("c_nd_4", t.id, 500_000)];
    expect(summarizeTicketPayment(t, [], cash).balanceDue).toBe(1_000_000);
    expect(computeDebtSummary([], [t], cash).totalDebt).toBe(1_000_000);
  });

  it("5. phiếu da_tra trả đủ → không cộng", () => {
    const t = mkTicket({
      status: "da_tra",
      price: 1_500_000,
      returnDate: "2026-12-11",
      paymentModel: null,
    });
    const cash = [mkTicketCash("c_nd_5", t.id, 1_500_000)];
    expect(computeDebtSummary([], [t], cash).totalDebt).toBe(0);
  });

  it("6. phiếu da_tra đời cũ (không paymentModel) trả trước 500.000đ/1.500.000đ → cộng phần thiếu 1.000.000đ", () => {
    const t = mkTicket({
      status: "da_tra",
      price: 1_500_000,
      returnDate: "2026-12-11",
      paymentModel: null,
    });
    const cash = [mkTicketCash("c_nd_6", t.id, 500_000)];
    expect(summarizeTicketPayment(t, [], cash).balanceDue).toBe(1_000_000);
    expect(computeDebtSummary([], [t], cash).totalDebt).toBe(1_000_000);
  });

  it("7. phiếu chưa da_tra nhưng đã trả trước 500.000đ/1.500.000đ → trước trả máy không cộng, sau khi trả máy chỉ cộng phần thiếu 1.000.000đ", () => {
    const cash = [mkTicketCash("c_nd_7", "t_nd_7", 500_000)];
    const before = mkTicket({ id: "t_nd_7", status: "sua_xong", price: 1_500_000 });
    expect(summarizeTicketPayment(before, [], cash).balanceDue).toBe(1_000_000);
    expect(computeDebtSummary([], [before], cash).totalDebt).toBe(0);
    const after = mkTicket({
      id: "t_nd_7",
      status: "da_tra",
      price: 1_500_000,
      returnDate: "2026-12-11",
      paymentModel: "debt",
    });
    expect(computeDebtSummary([], [after], cash).totalDebt).toBe(1_000_000);
  });

  it("8. phiếu đã hủy không cộng dù còn thiếu", () => {
    const t = mkTicket({ status: "cancelled", price: 1_500_000 });
    expect(computeDebtSummary([], [t], []).totalDebt).toBe(0);
  });

  it("9. tổng hợp: phiếu da_tra nợ 1.500.000đ + phiếu sua_xong 1.700.000đ chưa trả → tổng nợ chỉ 1.500.000đ", () => {
    const tickets = [
      mkTicket({ id: "t_nd_9a", status: "da_tra", price: 1_500_000, returnDate: "2026-12-11", paymentModel: "debt" }),
      mkTicket({ id: "t_nd_9b", status: "sua_xong", price: 1_700_000 }),
    ];
    const ds = computeDebtSummary([], tickets, []);
    expect(ds.ticketDebt).toBe(1_500_000);
    expect(ds.totalDebt).toBe(1_500_000);
  });

  it("10. chip 'Còn nợ' vẫn đếm đúng: chỉ phiếu da_tra chưa thu đủ mới partial", () => {
    const tickets = [
      mkTicket({ id: "t_nd_10a", status: "da_tra", price: 1_500_000, returnDate: "2026-12-11", paymentModel: "debt" }),
      mkTicket({ id: "t_nd_10b", status: "sua_xong", price: 1_700_000 }),
    ];
    const rows = buildTicketOnlyOrderRows([], tickets, []);
    expect(rows.filter((r) => r.status === "partial")).toHaveLength(1);
    expect(rows.filter((r) => r.status === "partial")[0].ticketId).toBe("t_nd_10a");
  });

  it("11. backup 07/12 tính lại bằng hàm thật: tổng nợ Dashboard = 1.500.000đ (không phải 3.200.000đ)", () => {
    const { orders, tickets, cash } = loadBackup0712();
    const ds = computeDebtSummary(orders, tickets, cash);
    // Chỉ còn nợ đã xác nhận (phiếu da_tra trả 0đ): 1.500.000đ.
    // Phiếu sua_xong 1.700.000đ chưa trả máy không còn cộng vào.
    expect(ds.orderDebt).toBe(0);
    expect(ds.ticketDebt).toBe(1_500_000);
    expect(ds.overlap).toBe(0);
    expect(ds.totalDebt).toBe(1_500_000);
    // Chip "Còn nợ" vẫn = 1 (chỉ phiếu da_tra chưa thu đủ).
    const rows = buildTicketOnlyOrderRows(orders, tickets, cash);
    const chipTicketPartial = rows.filter((r) => r.status === "partial").length;
    const chipOrderPartial = orders.filter(
      (o) => orderDisplayStatus(o, cash) === "partial",
    ).length;
    expect(chipTicketPartial + chipOrderPartial).toBe(1);
  });

  it("12. (vòng 2) backup 07/12: 3 mặt khớp nhau — Dashboard = Sổ quỹ = Σ nợ Khách hàng = 1.500.000đ", () => {
    const { orders, tickets, cash } = loadBackup0712();
    const DEC = { year: 2026, month: 12 as const };
    // Mặt 1 — Dashboard (computeDashboardSummary.debtTotal, nợ toàn thời gian).
    const dashboardDebt = computeDashboardSummary([], orders, tickets, cash, DEC).debtTotal;
    // Mặt 2 — Sổ quỹ (computeCashbookSummary.debtTotal, "Nợ toàn thời gian").
    const cashbookDebt = computeCashbookSummary(orders, tickets, cash, DEC, "collect").debtTotal;
    // Mặt 3 — Khách hàng (groupCustomers Σ debt — vòng lặp phiếu riêng,
    // checker vòng 1 phát hiện vẫn cộng phiếu sua_xong 1.700.000đ).
    const customerDebt = groupCustomers(orders, tickets, cash).reduce((s, g) => s + g.debt, 0);
    expect(dashboardDebt).toBe(1_500_000);
    expect(cashbookDebt).toBe(1_500_000);
    expect(customerDebt).toBe(1_500_000);
    // Ô kiểm đối chiếu có sẵn trong app (customers.tsx / settings.tsx):
    // Công nợ Sổ quỹ === Tổng công nợ Khách hàng.
    expect(computeDebtSummary(orders, tickets, cash).totalDebt).toBe(customerDebt);
  });

  it("13. (vòng 2) groupCustomers tổng hợp: phiếu sua_xong 1.700.000đ chưa trả → nợ khách 0; phiếu da_tra nợ 1.500.000đ → cộng đủ", () => {
    const tickets = [
      mkTicket({ id: "t_nd_13a", status: "da_tra", price: 1_500_000, returnDate: "2026-12-11", paymentModel: "debt" }),
      mkTicket({ id: "t_nd_13b", status: "sua_xong", price: 1_700_000 }),
    ];
    const groups = groupCustomers([], tickets, []);
    const totalDebt = groups.reduce((s, g) => s + g.debt, 0);
    expect(totalDebt).toBe(1_500_000);
    // Phiếu sua_xong vẫn ghi nhận là khách (nhóm tồn tại) nhưng không mang nợ.
    expect(groups).toHaveLength(1);
    expect(groups[0].debt).toBe(1_500_000);
  });
});
