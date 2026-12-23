import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// Điểm 3 — Nút "Xóa hẳn" trên đơn đã thu tiền (10/12, kiem-truoc-dang-vc31-1012).
// Luật mới: đơn/phiếu đã phát sinh giao dịch tiền thì KHÔNG xóa cứng (server
// chặn 409 + UI ẩn nút); chỉ xóa hẳn khi chưa có giao dịch tiền. Hủy/Hoàn là
// đường giữ lịch sử cho trường hợp đã có tiền.
// Chạy ở chế độ bộ nhớ (không đụng DB clone): xóa DATABASE_URL trước mọi lần
// gọi store — getDb() chỉ đọc env lúc gọi lần đầu trong worker này.
delete (process.env as Record<string, string | undefined>).DATABASE_URL;

import {
  addTicketPayment,
  cancelOrder,
  checkoutOrder,
  createRepairTicket,
  deleteOrder,
  deleteRepairTicket,
  loadStoreState,
  upsertProduct,
} from "../server/tiemmay-store";
import {
  hasOrderMoneyTransaction,
  hasTicketMoneyTransaction,
  type CashEntry,
  type Order,
  type RepairTicket,
} from "../shared/money-engine";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ordersSrc = readFileSync(join(root, "app/(tabs)/orders.tsx"), "utf8");
const repairsSrc = readFileSync(join(root, "app/(tabs)/repairs.tsx"), "utf8");

async function mkProduct(): Promise<string> {
  const p = await upsertProduct({ name: "TEST-XHT iPhone 13", kind: "may_iphone", cost: 3_000_000, price: 4_500_000, qty: 5 });
  return p.product.id;
}

function cash(orderId?: string, ticketId?: string): CashEntry {
  return { id: `cs_${Math.random().toString(36).slice(2)}`, kind: "thu", amount: 100_000, method: "tien_mat", note: "test", date: "2026-12-10", orderId: orderId ?? null, ticketId: ticketId ?? null, createdAt: 1 };
}

function order(over: Partial<Order> = {}): Order {
  return {
    id: "o_xht",
    ref: "DH-XHT",
    date: "2026-12-10",
    createdAt: 1,
    customerName: "Khách",
    customerPhone: "",
    items: [],
    total: 100_000,
    method: "tien_mat",
    note: "",
    warrantyMonths: 0,
    touchWarranty: false,
    status: "partial",
    rev: 1,
    ...over,
  } as Order;
}

function ticket(over: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: "t_xht",
    date: "2026-12-10",
    createdAt: 1,
    status: "nhan_may",
    model: "iPhone 12",
    imei: "",
    color: "",
    customerName: "Khách",
    customerPhone: "",
    intake: "",
    note: "",
    partsNote: "",
    unlockPassword: "",
    conditionTags: [],
    accessories: [],
    parts: [],
    laborFee: 0,
    costTotal: 0,
    price: 0,
    warrantyMonths: 0,
    warrantyTest7: false,
    warrantyUntil: null,
    returnDate: null,
    paidAt: null,
    method: "tien_mat",
    rev: 1,
    ...over,
  } as RepairTicket;
}

describe("XHT-0: helper hasOrderMoneyTransaction — biên", () => {
  it("không dòng tiền nào → false (đơn mới, đơn hủy chưa thu)", () => {
    expect(hasOrderMoneyTransaction(order(), [])).toBe(false);
    expect(hasOrderMoneyTransaction(order({ status: "cancelled" }), [])).toBe(false);
  });
  it("dòng cash thu gắn orderId → true; dòng chi hoàn cũng true", () => {
    expect(hasOrderMoneyTransaction(order(), [cash("o_xht")])).toBe(true);
    expect(hasOrderMoneyTransaction(order(), [{ ...cash("o_xht"), kind: "chi", amount: 50_000 }])).toBe(true);
  });
  it("dòng cash của đơn KHÁC không tính", () => {
    expect(hasOrderMoneyTransaction(order(), [cash("o_khac")])).toBe(false);
  });
  it("chỉ có PaymentEvent / chỉ refundAmount > 0 → true", () => {
    expect(hasOrderMoneyTransaction(order({ paymentEvents: [{ paymentId: "pe1", orderId: "o_xht", amount: 1, paymentMethod: "tien_mat", timestamp: 1 }] }), [])).toBe(true);
    expect(hasOrderMoneyTransaction(order({ refundAmount: 50_000 }), [])).toBe(true);
  });
});

describe("XHT-1: helper hasTicketMoneyTransaction — biên", () => {
  it("không tiền, không đơn liên kết → false", () => {
    expect(hasTicketMoneyTransaction(ticket(), [], [])).toBe(false);
  });
  it("dòng cash trực tiếp ticketId → true; cashId còn giữ → true; refundAmount > 0 → true", () => {
    expect(hasTicketMoneyTransaction(ticket(), [], [cash(undefined, "t_xht")])).toBe(true);
    expect(hasTicketMoneyTransaction(ticket({ cashId: "cs_1" }), [], [])).toBe(true);
    expect(hasTicketMoneyTransaction(ticket({ refundAmount: 10_000 }), [], [])).toBe(true);
  });
  it("dòng cash của ĐƠN liên kết → true; đơn không liên kết → false", () => {
    const linked = order({ id: "o_link", linkedTicketId: "t_xht" });
    expect(hasTicketMoneyTransaction(ticket(), [linked], [cash("o_link")])).toBe(true);
    expect(hasTicketMoneyTransaction(ticket(), [linked], [cash("o_khac")])).toBe(false);
    expect(hasTicketMoneyTransaction(ticket(), [linked], [])).toBe(false);
  });
});

describe("XHT-2: deleteOrder — chặn đơn đã có tiền (409 + câu tiếng Việt), cho đơn chưa có tiền", () => {
  it("đơn đã thu tiền → 409, đơn + dòng tiền còn nguyên", async () => {
    const pid = await mkProduct();
    const co = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ productId: pid, qty: 1 }], method: "tien_mat", paidAmount: 4_500_000 });
    const oid = co.order.id;
    await expect(deleteOrder({ orderId: oid })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(deleteOrder({ orderId: oid })).rejects.toThrow("giao dịch tiền");
    const after = await loadStoreState();
    expect(after.orders.some((o) => o.id === oid)).toBe(true);
    expect(after.cash.some((c) => c.orderId === oid)).toBe(true);
    // Dọn: đơn đã có tiền không xóa hẳn được nữa — Hủy + Hoàn là đường giữ
    // lịch sử; ở bộ nhớ test chỉ cần hủy để không ảnh hưởng test sau.
    await cancelOrder({ orderId: oid, reason: "TEST dọn XHT-2" });
  });
  it("đơn chưa thu đồng nào → xóa hẳn được", async () => {
    const pid = await mkProduct();
    const co = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ productId: pid, qty: 1 }], method: "tien_mat", paidAmount: 0 });
    const oid = co.order.id;
    const del = await deleteOrder({ orderId: oid });
    expect(del.orderId).toBe(oid);
    const after = await loadStoreState();
    expect(after.orders.some((o) => o.id === oid)).toBe(false);
  });
  it("đơn hủy chưa hoàn + chưa thu đồng nào → xóa hẳn được; đơn hủy đã thu tiền → chặn", async () => {
    const pid = await mkProduct();
    const co1 = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ productId: pid, qty: 1 }], method: "tien_mat", paidAmount: 0 });
    await cancelOrder({ orderId: co1.order.id, reason: "TEST XHT-2 huy chua thu" });
    await expect(deleteOrder({ orderId: co1.order.id })).resolves.toMatchObject({ orderId: co1.order.id });
    const co2 = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ productId: pid, qty: 1 }], method: "tien_mat", paidAmount: 4_500_000 });
    await cancelOrder({ orderId: co2.order.id, reason: "TEST XHT-2 huy da thu" });
    await expect(deleteOrder({ orderId: co2.order.id })).rejects.toThrow("giao dịch tiền");
  });
});

describe("XHT-3: deleteRepairTicket — chặn phiếu đã có tiền, cho phiếu chưa có tiền", () => {
  it("phiếu đã thu tiền + có đơn thuần phiếu → 409, phiếu + đơn + tiền còn nguyên", async () => {
    const t = await createRepairTicket({ model: "TEST-XHT-DEL", customerName: "TEST XHT", price: 1_700_000 });
    const tid = t.ticket.id;
    await addTicketPayment({ ticketId: tid, amount: 500_000, method: "tien_mat" });
    const co = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: tid, qty: 1 }], method: "tien_mat", paidAmount: 1_200_000 });
    const oid = co.order.id;
    await expect(deleteRepairTicket({ ticketId: tid })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(deleteRepairTicket({ ticketId: tid })).rejects.toThrow("giao dịch tiền");
    const after = await loadStoreState();
    expect(after.tickets.some((x) => x.id === tid)).toBe(true);
    expect(after.orders.some((o) => o.id === oid)).toBe(true);
    expect(after.cash.filter((c) => c.ticketId === tid || c.orderId === oid).length).toBe(2);
  });
  it("phiếu chỉ có tiền trả trước trực tiếp (chưa có đơn) → chặn", async () => {
    const t = await createRepairTicket({ model: "TEST-XHT-PRE", customerName: "TEST XHT", price: 300_000 });
    const tid = t.ticket.id;
    await addTicketPayment({ ticketId: tid, amount: 100_000, method: "tien_mat" });
    await expect(deleteRepairTicket({ ticketId: tid })).rejects.toThrow("giao dịch tiền");
    expect((await loadStoreState()).tickets.some((x) => x.id === tid)).toBe(true);
  });
  it("phiếu chưa thu đồng nào, chưa liên kết đơn → xóa hẳn được", async () => {
    const t = await createRepairTicket({ model: "TEST-XHT-NONE", customerName: "TEST XHT", price: 300_000 });
    const tid = t.ticket.id;
    const del = await deleteRepairTicket({ ticketId: tid });
    expect(del.ticketId).toBe(tid);
    expect((await loadStoreState()).tickets.some((x) => x.id === tid)).toBe(false);
  });
});

describe("XHT-4: khóa tĩnh UI — nút Xóa chỉ hiện khi chưa có tiền", () => {
  it("orders.tsx: nút Xóa hẳn chốt bằng hasOrderMoneyTransaction", () => {
    expect(ordersSrc).toContain("hasOrderMoneyTransaction(order, dataset?.cash ?? [])");
    expect(ordersSrc).toContain("!hasOrderMoneyTransaction(order, dataset?.cash ?? [])");
  });
  it("repairs.tsx: canDeleteTicket chặn khi đã có tiền", () => {
    expect(repairsSrc).toContain("hasTicketMoneyTransaction(t, dataset?.orders ?? [], dataset?.cash ?? [])");
    expect(repairsSrc).toContain("!hasTicketMoneyTransaction(t, dataset?.orders ?? [], dataset?.cash ?? [])");
  });
});
