// Đợt fix-5-loi-nang-2012 (20/12): 5 lỗi nặng rà soát tuần.
// Luật anh chốt: trả 1 món hoàn đúng tiền món đó, lãi trừ đúng MỘT lần;
// bấm lại/mất mạng không trùng; 409 không hồi máy đã bán; BH từ ngày trả
// máy thật; pin chưa giá bán không thêm được, giá pin lấy từ kho.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildJournalEntries,
  buildOrderDisplayPaymentStates,
  computeCashbookSummary,
  computeDashboardSummary,
  todayYmd,
  type CashEntry,
  type Order,
  type RepairTicket,
} from "../shared/money-engine";
import {
  addOrderPayment,
  checkoutOrder,
  createRepairTicket,
  loadStoreState,
  refundOrder,
  returnOrderItems,
  cancelOrder,
  updateRepairTicket,
  upsertProduct,
} from "../server/tiemmay-store";
import { stripTestRecords } from "./strip-test-records";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const ts = (d: number) => Date.UTC(2026, 11, d);
const DEC = { year: 2026, month: 12 };

const mkOrder = (o: Partial<Order> = {}): Order =>
  ({
    id: "o1", ref: "DH1", date: "2026-12-17", createdAt: ts(17),
    customerName: "Khách", customerPhone: "",
    items: [
      { productId: "pa", sku: "A", name: "Món A", kind: "phu_kien", price: 600_000, cost: 400_000, qty: 1, imei: "", color: "" },
      { productId: "pb", sku: "B", name: "Món B", kind: "phu_kien", price: 400_000, cost: 200_000, qty: 1, imei: "", color: "" },
    ],
    total: 1_000_000, method: "tien_mat", note: "", warrantyMonths: 0,
    touchWarranty: false, linkedTicketId: null, status: "partial", rev: 1, ...o,
  }) as Order;
const mkCash = (o: Partial<CashEntry> = {}): CashEntry =>
  ({
    id: "c", kind: "thu", amount: 0, method: "tien_mat", note: "",
    date: "2026-12-17", createdAt: ts(17), ...o,
  }) as CashEntry;
const journalProfit = (orders: Order[], tickets: RepairTicket[], cash: CashEntry[]) =>
  buildJournalEntries(orders, tickets, cash).reduce((s, e) => s + (e.profit ?? 0), 0);

describe("fix 5 lỗi nặng 20/12", () => {
  it("1a lãi đơn thường: thu 600k, trả món B 400k không hoàn tiền (hết nợ) → lời 200k đúng 1 lần", () => {
    const order = mkOrder({
      status: "paid", returnedItemAmount: 400_000,
      returnedItems: [{ productId: "pb", qty: 1 }],
      paymentEvents: [{ paymentId: "pe1", orderId: "o1", amount: 600_000, paymentMethod: "tien_mat", timestamp: ts(17) }],
    } as Partial<Order>);
    const cash = [mkCash({ id: "c1", amount: 600_000, orderId: "o1" })];
    expect(journalProfit([order], [], cash)).toBe(200_000);
    expect(computeDashboardSummary([], [order], [], cash, DEC).netProfit).toBe(200_000);
    expect(computeCashbookSummary([order], [], cash, DEC, "collect").profitNet).toBe(200_000);
    expect(computeCashbookSummary([order], [], cash, DEC, "order").profitNet).toBe(200_000);
  });

  it("1b lãi đơn thường còn nợ: thu 300k, trả món B 400k → lời tỷ lệ 100k (tổng sau trả 600k, vốn còn 400k)", () => {
    const order = mkOrder({
      returnedItemAmount: 400_000, returnedItems: [{ productId: "pb", qty: 1 }],
      paymentEvents: [{ paymentId: "pe1", orderId: "o1", amount: 300_000, paymentMethod: "tien_mat", timestamp: ts(17) }],
    } as Partial<Order>);
    const cash = [mkCash({ id: "c1", amount: 300_000, orderId: "o1" })];
    expect(journalProfit([order], [], cash)).toBe(100_000);
  });

  it("1c lãi phiếu↔đơn: phiếu 500k vốn 0 + món 600k vốn 100k, thu đủ, trả món hoàn 600k → lời 500k, không trừ 2 lần", () => {
    const ticket = {
      id: "t1", status: "da_tra", model: "iPhone", imei: "", color: "",
      price: 500_000, parts: [], laborFee: 500_000, costTotal: 0,
      date: "2026-12-10", createdAt: ts(10), customerName: "Khách", customerPhone: "",
      intake: "", note: "", partsNote: "", unlockPassword: "", conditionTags: [],
      accessories: [], warrantyMonths: 0, warrantyTest7: false, warrantyUntil: null,
      returnDate: "2026-12-17", paidAt: "2026-12-17", method: "tien_mat", rev: 1,
      linkedOrderId: "o2",
    } as unknown as RepairTicket;
    const order = mkOrder({
      id: "o2", status: "paid", total: 1_100_000, linkedTicketId: "t1",
      items: [
        { productId: null, ticketId: "t1", sku: "SC", name: "Sửa chữa", kind: "dich_vu", price: 500_000, cost: 0, qty: 1, imei: "", color: "", paidTicketPrice: 500_000 },
        { productId: "pb", sku: "B", name: "Món B", kind: "phu_kien", price: 600_000, cost: 100_000, qty: 1, imei: "", color: "" },
      ],
      returnedItemAmount: 600_000, returnedItems: [{ productId: "pb", qty: 1 }],
      refundAmount: 600_000,
      refundEvents: [{ refundId: "rf1", orderId: "o2", amount: 600_000, timestamp: ts(18), kind: "return", linkedReturnedItemId: "ret1" }],
      paymentEvents: [{ paymentId: "pe1", orderId: "o2", amount: 1_100_000, paymentMethod: "tien_mat", timestamp: ts(17) }],
    } as Partial<Order>);
    const cash = [
      mkCash({ id: "c1", amount: 1_100_000, orderId: "o2" }),
      mkCash({ id: "cr", kind: "chi", amount: 600_000, orderId: "o2", date: "2026-12-18", createdAt: ts(18), idemKey: "re:rf1" }),
    ];
    expect(journalProfit([order], [ticket], cash)).toBe(500_000);
    expect(computeDashboardSummary([], [order], [ticket], cash, DEC).netProfit).toBe(500_000);
    const disp = buildOrderDisplayPaymentStates([order], [ticket], cash).get("o2")!;
    expect(disp.expectedProfitTotal).toBe(500_000);
    expect(disp.balanceDue).toBe(0);
    expect(disp.refundAmount).toBe(600_000);
  });

  it("2a server dedupe trước kiểm nợ: thu đủ rồi retry cùng key trả kết quả cũ, không lỗi oan, không thu trùng", async () => {
    const prod = await upsertProduct({ name: "TEST-5LOI-THU", kind: "may_iphone", cost: 100_000, price: 300_000, qty: 1 });
    const co = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ productId: prod.product.id, qty: 1 }], method: "tien_mat", paidAmount: 100_000 });
    const first = await addOrderPayment({ orderId: co.order.id, amount: 200_000, method: "tien_mat", idempotencyKey: "5loi-thu-1" });
    expect(first.order.status).toBe("paid");
    const cashBefore = first.state.cash.filter((c) => c.orderId === co.order.id).length;
    const retry = await addOrderPayment({ orderId: co.order.id, amount: 200_000, method: "tien_mat", idempotencyKey: "5loi-thu-1" });
    expect(retry.state.cash.filter((c) => c.orderId === co.order.id).length).toBe(cashBefore);
    expect(retry.order.paymentEvents?.length).toBe(first.order.paymentEvents?.length);
    await stripTestRecords({ orderIds: [co.order.id], productIds: [prod.product.id] });
  });

  it("2b server dedupe hoàn: hoàn đủ rồi retry cùng key không lỗi oan, không hoàn trùng", async () => {
    const prod = await upsertProduct({ name: "TEST-5LOI-HOAN", kind: "phu_kien", cost: 50_000, price: 100_000, qty: 2 });
    const co = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ productId: prod.product.id, qty: 1 }], method: "tien_mat", paidAmount: 100_000 });
    await cancelOrder({ orderId: co.order.id, reason: "test" });
    const first = await refundOrder({ orderId: co.order.id, amount: 100_000, method: "tien_mat", idempotencyKey: "5loi-hoan-1" });
    expect(first.order.status).toBe("refunded");
    const retry = await refundOrder({ orderId: co.order.id, amount: 100_000, method: "tien_mat", idempotencyKey: "5loi-hoan-1" });
    expect(retry.order.refundEvents?.length).toBe(1);
    expect(retry.state.cash.filter((c) => c.orderId === co.order.id && c.kind === "chi").length).toBe(1);
    await stripTestRecords({ orderIds: [co.order.id], productIds: [prod.product.id] });
  });

  it("2c màn Đơn hàng giữ idempotencyKey ổn định cho thu/hoàn/trả hàng (không sinh mới mỗi lần bấm)", () => {
    const orders = read("app/(tabs)/orders.tsx");
    expect(orders).toContain("payIdemKey");
    expect(orders).toContain("refundIdemKey");
    expect(orders).toContain("returnIdemKey");
    expect(orders).toContain("idempotencyKey: payIdemKey");
    expect(orders).toContain("idempotencyKey: refundIdemKey");
    expect(orders).toContain("idempotencyKey: returnIdemKey");
  });

  it("3a 2 tab sửa sản phẩm: form cũ expectedRev lệch → 409 tiếng Việt, máy đã bán không hồi trong_kho", async () => {
    const prod = await upsertProduct({ name: "TEST-5LOI-MAY", kind: "may_iphone", cost: 100_000, price: 300_000, qty: 1 });
    const staleRev = prod.product.rev;
    const co = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ productId: prod.product.id, qty: 1 }], method: "tien_mat", paidAmount: 300_000 });
    const sold = co.state.products.find((p) => p.id === prod.product.id)!;
    expect(sold.status).toBe("da_ban");
    await expect(
      upsertProduct(
        { id: prod.product.id, name: prod.product.name, kind: "may_iphone", cost: 100_000, price: 999_000, qty: 1, expectedRev: staleRev } as never,
        "ADMIN",
      ),
    ).rejects.toThrow(/đã bị sửa|tải lại/);
    const after = (await loadStoreState()).products.find((p) => p.id === prod.product.id)!;
    expect(after.status).toBe("da_ban");
    expect(after.qty).toBe(0);
    expect(after.price).toBe(300_000);
    await stripTestRecords({ orderIds: [co.order.id], productIds: [prod.product.id] });
  });

  it("3b 2 tab sửa phiếu: expectedRev lệch → 409, không ghi đè", async () => {
    const created = await createRepairTicket({ model: "TEST-5LOI-PHIEU", customerName: "Khách", price: 500_000 });
    const staleRev = created.ticket.rev;
    await updateRepairTicket({ ticketId: created.ticket.id, customerName: "Khách Mới" });
    await expect(
      updateRepairTicket({ ticketId: created.ticket.id, customerName: "Form Cũ", expectedRev: staleRev } as never),
    ).rejects.toThrow(/đã bị sửa|tải lại/);
    const after = (await loadStoreState()).tickets.find((t) => t.id === created.ticket.id)!;
    expect(after.customerName).toBe("Khách Mới");
    await stripTestRecords({ ticketIds: [created.ticket.id] });
  });

  it("3c client Kho/Bán nhanh/Phiếu gửi expectedRev của form lúc mở", () => {
    expect(read("app/(tabs)/inventory.tsx")).toContain("expectedRev: editRev");
    expect(read("app/(tabs)/sales.tsx")).toContain("expectedRev: p.rev");
    expect(read("app/(tabs)/repairs.tsx")).toContain("expectedRev: editingTicketRev");
  });

  it("4 trả máy qua checkout: ngày trả = hôm nay (ngày thao tác), BH từ ngày trả, ngày nhận giữ nguyên", async () => {
    const created = await createRepairTicket({
      model: "TEST-5LOI-TRA", customerName: "Khách", price: 1_000_000,
      warrantyMonths: 1, date: "2026-11-01",
    });
    // Client cũ gửi date = ngày nhận; server không được đóng ngày trả theo đó.
    const co = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat", paidAmount: 1_000_000, date: "2026-11-01",
    });
    const ticket = co.state.tickets.find((t) => t.id === created.ticket.id)!;
    expect(ticket.date).toBe("2026-11-01");
    expect(ticket.returnDate).toBe(todayYmd());
    expect(ticket.paidAt).toBe(todayYmd());
    expect(ticket.warrantyUntil).not.toBe("2026-12-01");
    await stripTestRecords({ ticketIds: [created.ticket.id], orderIds: [co.order.id] });
  });

  it("4b client không gửi ngày nhận làm ngày đơn khi trả máy qua checkout", () => {
    const provider = read("lib/store-provider.tsx");
    expect(provider).not.toContain("resolvePureTicketCheckoutDate");
  });

  it("5a server chặn pin chưa giá bán và pin giá khác giá kho (tạo + sửa phiếu)", async () => {
    const pin0 = await upsertProduct({ name: "TEST-5LOI-PIN0", kind: "pin", cost: 100_000, price: 0, qty: 3 });
    await expect(
      createRepairTicket({
        model: "TEST-5LOI-PIN", customerName: "Khách",
        parts: [{ name: pin0.product.name, cost: 100_000, sale: 0, productId: pin0.product.id, src: "kho" }],
        laborFee: 0,
      }),
    ).rejects.toThrow(/pin/i);
    const pin = await upsertProduct({ name: "TEST-5LOI-PIN1", kind: "pin", cost: 100_000, price: 250_000, qty: 3 });
    await expect(
      createRepairTicket({
        model: "TEST-5LOI-PIN", customerName: "Khách",
        parts: [{ name: pin.product.name, cost: 100_000, sale: 999_000, productId: pin.product.id, src: "kho" }],
        laborFee: 0,
      }),
    ).rejects.toThrow(/pin/i);
    // Giá đúng giá kho thì qua.
    const ok = await createRepairTicket({
      model: "TEST-5LOI-PIN-OK", customerName: "Khách",
      parts: [{ name: pin.product.name, cost: 100_000, sale: 250_000, productId: pin.product.id, src: "kho" }],
      laborFee: 0,
    });
    expect(ok.ticket.price).toBe(250_000);
    await stripTestRecords({ ticketIds: [ok.ticket.id], productIds: [pin0.product.id, pin.product.id] });
  });

  it("5b client chặn pin chưa giá bán + ô giá pin không gõ tay (native + web)", () => {
    const repairs = read("app/(tabs)/repairs.tsx");
    expect(repairs).toContain("chưa có giá bán");
    expect(read("components/repairs-form-native.tsx")).toContain("editable={");
    expect(read("components/repairs-form-web.tsx")).toContain("editable={");
  });
});
