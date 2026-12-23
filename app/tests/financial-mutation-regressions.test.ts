import { describe, expect, it } from "vitest";
import {
  addOrderPayment,
  addTicketPayment,
  cancelTicket,
  cancelOrder,
  checkoutOrder,
  deleteOrder,
  createRepairTicket,
  deleteRepairTicket,
  refundOrder,
  __setSaveStoreStateTestHook,
  loadStoreState,
  updateRepairTicket,
  updateRepairTicketStatus,
  upsertProduct,
} from "../server/tiemmay-store";
import { addMonthsYmd, buildJournalEntries, computeDashboardSummary, summarizeTicketPayment, todayYmd } from "../shared/money-engine";
import { stripTestRecords } from "./strip-test-records";

describe("financial mutation safety", () => {
  it("deletes an unpaid unlinked repair ticket so an incorrect intake can be recreated", async () => {
    const created = await createRepairTicket({ model: "TEST-DELETE-EMPTY", price: 100_000 });
    const result = await deleteRepairTicket({ ticketId: created.ticket.id });
    expect(result.state.tickets.some((ticket) => ticket.id === created.ticket.id)).toBe(false);
  });

  // LUẬT MỚI 10/12 (kiem-truoc-dang-vc31-1012, điểm 3): phiếu đã thu tiền thì
  // KHÔNG xóa hẳn — server chặn 409, giữ audit; dùng Hủy phiếu + Hoàn tiền.
  // Luật LK3 cũ (xóa hẳn cả cụm đã thu tiền) đã bị thay thế cho trường hợp
  // có tiền; chỉ phiếu chưa có tiền mới xóa hẳn được.
  it("KHONG xoa han phieu da thu tien (luat moi 10/12): 409, phieu + tien con nguyen", async () => {
    const created = await createRepairTicket({ model: "TEST-DELETE-PAID", price: 100_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 10_000, method: "tien_mat" });
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toThrow("giao dịch tiền");
    const after = await loadStoreState();
    expect(after.tickets.some((ticket) => ticket.id === created.ticket.id)).toBe(true);
    expect(after.cash.some((entry) => entry.ticketId === created.ticket.id)).toBe(true);
    await stripTestRecords({ ticketIds: [created.ticket.id] });
  });

  // LK3 (07/12) — đã sửa theo luật mới 10/12: phiếu đã trả máy + có đơn thu
  // tiền thì KHÔNG xóa hẳn (409, giữ audit). Đường xóa hẳn cả cụm + hoàn kho
  // chỉ còn cho cụm CHƯA có tiền (variant dưới).
  it("KHONG xoa han phieu da tra may co don thu tien (luat moi 10/12): 409, giu nguyen", async () => {
    const created = await createRepairTicket({ model: "TEST-DELETE-RETURNED", price: 100_000 });
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 100_000,
    });
    expect(checkout.order.linkedTicketId).toBe(created.ticket.id);
    expect(checkout.state.cash.some((entry) => entry.orderId === checkout.order.id)).toBe(true);

    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toThrow("giao dịch tiền");
    const after = await loadStoreState();
    expect(after.tickets.some((ticket) => ticket.id === created.ticket.id)).toBe(true);
    expect(after.orders.some((order) => order.id === checkout.order.id)).toBe(true);
    expect(after.cash.some((entry) => entry.orderId === checkout.order.id)).toBe(true);
    expect(after.tomb?.[`deleted_repair:${created.ticket.id}`]).toBeUndefined();

    // Variant chưa có tiền: xóa hẳn cả cụm được, đơn + phiếu biến mất, có tomb.
    const created2 = await createRepairTicket({ model: "TEST-DELETE-RETURNED0", price: 100_000 });
    const checkout2 = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created2.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
    });
    const deleted = await deleteRepairTicket({ ticketId: created2.ticket.id });
    expect(deleted.state.tickets.some((ticket) => ticket.id === created2.ticket.id)).toBe(false);
    expect(deleted.state.orders.some((order) => order.id === checkout2.order.id)).toBe(false);
    expect(deleted.state.cash.some((entry) => entry.orderId === checkout2.order.id)).toBe(false);
    expect(deleted.state.cash.some((entry) => entry.ticketId === created2.ticket.id)).toBe(false);
    expect(deleted.state.tomb?.[`deleted_repair:${created2.ticket.id}`]).toBeDefined();
    await stripTestRecords({ ticketIds: [created.ticket.id], orderIds: [checkout.order.id] });
  });

  // LUẬT MỚI 10/12: cụm đã thu tiền thì KHÔNG xóa hẳn (409). Hoàn kho 1 lần
  // khi xóa vẫn được kiểm ở variant chưa có tiền dưới đây (checkout 0đ vẫn
  // trừ kho như probe0 đã đo, xóa hẳn hoàn đủ 1 lần).
  it("restores consumed pin and warehouse parts once when deleting a returned ticket WITHOUT money (luat moi 10/12)", async () => {
    const pin = await upsertProduct({ name: "TEST-DELETE-PIN", kind: "pin", cost: 300_000, price: 500_000, qty: 2 });
    const part = await upsertProduct({ name: "TEST-DELETE-SCREEN", kind: "linh_kien", cost: 400_000, price: 700_000, qty: 2 });
    // Cụm đã thu tiền: xóa bị chặn, kho KHÔNG hoàn (pin/màn vẫn bị trừ 1).
    const paid = await createRepairTicket({
      model: "TEST-DELETE-STOCK-PAID",
      parts: [
        { name: "Pin", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" },
        { name: "Màn", cost: 400_000, sale: 700_000, productId: part.product.id, src: "kho" },
      ],
      price: 1_200_000,
    });
    await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: paid.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 1_200_000 });
    const paidOrderId = (await loadStoreState()).orders.find((o) => o.linkedTicketId === paid.ticket.id)!.id;
    const midPaid = await loadStoreState();
    expect(midPaid.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    expect(midPaid.products.find((p) => p.id === part.product.id)?.qty).toBe(1);
    await expect(deleteRepairTicket({ ticketId: paid.ticket.id })).rejects.toThrow("giao dịch tiền");
    const afterBlock = await loadStoreState();
    expect(afterBlock.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    expect(afterBlock.products.find((p) => p.id === part.product.id)?.qty).toBe(1);
    // Cụm chưa có tiền: checkout 0đ vẫn trừ kho, xóa hẳn hoàn đủ 1 lần.
    const created = await createRepairTicket({
      model: "TEST-DELETE-STOCK",
      parts: [
        { name: "Pin", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" },
        { name: "Màn", cost: 400_000, sale: 700_000, productId: part.product.id, src: "kho" },
      ],
      price: 1_200_000,
    });
    await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: created.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0 });
    const mid = await loadStoreState();
    expect(mid.products.find((p) => p.id === pin.product.id)?.qty).toBe(0);
    expect(mid.products.find((p) => p.id === part.product.id)?.qty).toBe(0);
    const deleted = await deleteRepairTicket({ ticketId: created.ticket.id });
    expect(deleted.state.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    expect(deleted.state.products.find((p) => p.id === part.product.id)?.qty).toBe(1);
    expect(deleted.state.tickets.some((t) => t.id === created.ticket.id)).toBe(false);
    await stripTestRecords({ ticketIds: [paid.ticket.id], orderIds: [paidOrderId] });
  });
  it("returns sold accessories to the main warehouse when an order is cancelled and refunded", async () => {
    const accessory = await upsertProduct({ name: "TEST-RETURN-CHARGER", kind: "phu_kien", cost: 80_000, price: 180_000, qty: 5 });
    const sold = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: accessory.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 180_000,
    });
    expect(sold.state.products.find((p) => p.id === accessory.product.id)?.qty).toBe(4);

    const cancelled = await cancelOrder({ orderId: sold.order.id, reason: "Khách trả bộ sạc" });
    expect(cancelled.order.status).toBe("cancelled");
    expect(cancelled.state.products.find((p) => p.id === accessory.product.id)?.qty).toBe(5);

    const refunded = await refundOrder({ orderId: sold.order.id, amount: 180_000, method: "tien_mat", note: "Hoàn tiền khách trả phụ kiện" });
    expect(refunded.order.status).toBe("refunded");
    expect(refunded.state.products.find((p) => p.id === accessory.product.id)?.qty).toBe(5);
    expect(refunded.state.cash.some((c) => c.orderId === sold.order.id && c.kind === "chi" && c.amount === 180_000)).toBe(true);
  });
  it("rejects reducing a repair ticket below money already collected", async () => {
    const created = await createRepairTicket({ model: "TEST-PRICE", price: 100_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 70_000, method: "tien_mat" });

    await expect(
      updateRepairTicket({ ticketId: created.ticket.id, price: 50_000 }),
    ).rejects.toThrow("đã thu 70.000đ");
  });

  it("keeps the collected cash row after cancelling an order", async () => {
    const result = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ name: "TEST-SERVICE", price: 120_000, cost: 0, qty: 1 }],
      method: "tien_mat",
      paidAmount: 120_000,
    });
    const before = result.state.cash.filter((c) => c.orderId === result.order.id && c.kind === "thu");
    expect(before).toHaveLength(1);

    const cancelled = await cancelOrder({ orderId: result.order.id, reason: "regression test" });
    const after = cancelled.state.cash.filter((c) => c.orderId === result.order.id && c.kind === "thu");
    expect(after.map((c) => c.id)).toEqual(before.map((c) => c.id));
    expect(after.reduce((sum, c) => sum + c.amount, 0)).toBe(120_000);
  });

  it("does not count a cancelled linked repair order as a second ticket payment", async () => {
    const ticket = await createRepairTicket({ model: "TEST-LINKED-CANCEL", customerName: "Linked", price: 100_000 });
    const order = await checkoutOrder({
      items: [{ ticketId: ticket.ticket.id, qty: 1 }],
      customerName: "Linked",
      method: "tien_mat",
    });
    const cancelled = await cancelOrder({ orderId: order.order.id, reason: "regression linked" });
    const linkedTicket = cancelled.state.tickets.find((t) => t.id === ticket.ticket.id)!;
    const journal = buildJournalEntries(cancelled.state.orders, cancelled.state.tickets, cancelled.state.cash);
    const ticketDerived = journal.filter((e) => e.sourceType === "ticket" && e.sourceId === linkedTicket.id);
    const orderCollected = journal.filter((e) => e.sourceId === order.order.id && e.kind === "thu");
    expect(linkedTicket.paymentModel).toBe("debt");
    expect(ticketDerived).toHaveLength(0);
    expect(orderCollected.reduce((sum, e) => sum + e.thu, 0)).toBe(100_000);
  });

  it("serializes concurrent ticket payments and never over-collects", async () => {
    const created = await createRepairTicket({ model: "TEST-CONCURRENT", price: 100_000 });
    const results = await Promise.allSettled([
      addTicketPayment({ ticketId: created.ticket.id, amount: 60_000, method: "tien_mat" }),
      addTicketPayment({ ticketId: created.ticket.id, amount: 60_000, method: "tien_mat" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const successful = results.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<any>;
    const ticket = successful.value.ticket;
    const sum = summarizeTicketPayment(ticket, successful.value.state.orders, successful.value.state.cash);
    expect(sum.paidTotal).toBe(60_000);
  });

  it("cancels an unpaid ticket without creating a zero-value refund or debt", async () => {
    const created = await createRepairTicket({ model: "TEST-CANCEL-UNPAID", price: 100_000 });
    const result = await cancelTicket({ ticketId: created.ticket.id, reason: "khách không sửa" });
    expect(result.ticket.status).toBe("cancelled");
    expect(result.ticket.totalCollected).toBe(0);
    expect(result.ticket.totalRefunded).toBe(0);
    expect(result.state.cash.filter((c) => c.ticketId === created.ticket.id && c.kind === "chi")).toHaveLength(0);
    expect(summarizeTicketPayment(result.ticket, result.state.orders, result.state.cash).balanceDue).toBe(0);
  });

  it("cancels a partially paid ticket with retained amount and one refund journal row", async () => {
    const created = await createRepairTicket({ model: "TEST-CANCEL-PARTIAL", price: 100_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 70_000, method: "tien_mat" });
    const result = await cancelTicket({
      ticketId: created.ticket.id,
      refundAmount: 40_000,
      method: "tien_mat",
      reason: "khách đổi ý",
    });
    expect(result.ticket.totalCollected).toBe(70_000);
    expect(result.ticket.totalRefunded).toBe(40_000);
    expect(result.ticket.remainingAmount).toBe(30_000);
    expect(result.ticket.retainedAmount).toBe(30_000);
    expect(result.state.cash.filter((c) => c.ticketId === created.ticket.id && c.kind === "chi")).toHaveLength(1);
    expect(buildJournalEntries(result.state.orders, result.state.tickets, result.state.cash).filter((e) => e.sourceType === "ticket_refund" && e.sourceId === created.ticket.id)).toHaveLength(1);
    expect(summarizeTicketPayment(result.ticket, result.state.orders, result.state.cash).balanceDue).toBe(0);
    await expect(cancelTicket({ ticketId: created.ticket.id, refundAmount: 1, method: "tien_mat", reason: "lần hai" })).rejects.toThrow("không hủy lần hai");
  });

  it("rejects cancelling a ticket while a live order still owns its payment", async () => {
    const ticket = await createRepairTicket({ model: "TEST-CANCEL-LIVE-LINK", price: 100_000 });
    const order = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: ticket.ticket.id, qty: 1 }], method: "tien_mat" });
    await expect(cancelTicket({ ticketId: ticket.ticket.id, reason: "không tiếp tục" })).rejects.toThrow("hủy đơn trước");
    await cancelOrder({ orderId: order.order.id, reason: "hủy đơn trước" });
    const result = await cancelTicket({ ticketId: ticket.ticket.id, reason: "đã xử lý đơn" });
    expect(result.ticket.status).toBe("cancelled");
    expect(buildJournalEntries(result.state.orders, result.state.tickets, result.state.cash).filter((e) => e.sourceType === "ticket" && e.sourceId === ticket.ticket.id)).toHaveLength(0);
    expect(buildJournalEntries(result.state.orders, result.state.tickets, result.state.cash).filter((e) => e.sourceType === "order_voided_in" && e.sourceId === order.order.id).reduce((sum, e) => sum + e.thu, 0)).toBe(100_000);
    expect(summarizeTicketPayment(result.ticket, result.state.orders, result.state.cash).balanceDue).toBe(0);
  });

  it("cancels a fully paid ticket with zero retained amount", async () => {
    const created = await createRepairTicket({ model: "TEST-CANCEL-FULL", price: 80_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 80_000, method: "chuyen_khoan" });
    const result = await cancelTicket({ ticketId: created.ticket.id, method: "chuyen_khoan", reason: "hoàn đủ" });
    expect(result.ticket.totalCollected).toBe(80_000);
    expect(result.ticket.totalRefunded).toBe(80_000);
    expect(result.ticket.retainedAmount).toBe(0);
    const entries = buildJournalEntries(result.state.orders, result.state.tickets, result.state.cash).filter((e) => e.sourceId === created.ticket.id);
    expect(entries.reduce((sum, e) => sum + e.thu - e.chi, 0)).toBe(0);
  });

  it("restores tracked parts and audits outside parts when cancelling", async () => {
    const product = await upsertProduct({ name: "TEST-PART-CANCEL", kind: "linh_kien", cost: 20_000, price: 40_000, qty: 2 });
    const created = await createRepairTicket({
      model: "TEST-CANCEL-STOCK",
      parts: [
        { name: "Trong kho", cost: 20_000, sale: 40_000, productId: product.product.id, src: "kho" },
        { name: "Hàng ngoài", cost: 10_000, sale: 20_000, productId: null, src: "ngoai" },
      ],
      price: 60_000,
    });
    const returned = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: created.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0 });
    expect(returned.state.products.find((p) => p.id === product.product.id)?.qty).toBe(1);
    // Fixture phieu mo coi du lieu cu: xoa don chua tien de huy phieu duoc.
    await deleteOrder({ orderId: returned.order.id });
    const cancelled = await cancelTicket({ ticketId: created.ticket.id, reason: "hoàn linh kiện" });
    expect(cancelled.state.products.find((p) => p.id === product.product.id)?.qty).toBe(2);
    expect(cancelled.ticket.refundedParts?.some((p) => p.productId === null && p.note === "không hoàn kho (hàng ngoài)")).toBe(true);
  });

  it("serializes concurrent ticket cancellation to one refund and one success", async () => {
    const created = await createRepairTicket({ model: "TEST-CANCEL-CONCURRENT", price: 50_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 50_000, method: "tien_mat" });
    const results = await Promise.allSettled([
      cancelTicket({ ticketId: created.ticket.id, method: "tien_mat", reason: "đồng thời A" }),
      cancelTicket({ ticketId: created.ticket.id, method: "tien_mat", reason: "đồng thời B" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const successful = results.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<any>;
    expect(successful.value.state.cash.filter((c: any) => c.ticketId === created.ticket.id && c.kind === "chi")).toHaveLength(1);
  });

  it("keeps the cancelled ticket reconciliation equation exact", async () => {
    const created = await createRepairTicket({ model: "TEST-CANCEL-RECON", price: 90_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 90_000, method: "tien_mat" });
    const result = await cancelTicket({ ticketId: created.ticket.id, refundAmount: 25_000, method: "tien_mat", reason: "đối chiếu" });
    const entries = buildJournalEntries(result.state.orders, result.state.tickets, result.state.cash).filter((e) => e.sourceId === created.ticket.id);
    expect(entries.every((e) => e.thu >= 0 && e.chi >= 0)).toBe(true);
    expect(entries.reduce((sum, e) => sum + e.thu - e.chi, 0)).toBe(result.ticket.retainedAmount);
    expect(summarizeTicketPayment(result.ticket, result.state.orders, result.state.cash).balanceDue).toBe(0);
  });

  it("does not publish a partial cancellation when persistence fails", async () => {
    const created = await createRepairTicket({ model: "TEST-CANCEL-DB-FAIL", price: 60_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 60_000, method: "tien_mat" });
    const before = await loadStoreState();
    __setSaveStoreStateTestHook(async () => {
      throw new Error("simulated DB write failure");
    });
    try {
      await expect(cancelTicket({ ticketId: created.ticket.id, method: "tien_mat", reason: "DB lỗi" })).rejects.toThrow("simulated DB write failure");
    } finally {
      __setSaveStoreStateTestHook(null);
    }
    const after = await loadStoreState();
    expect(after.tickets.find((t) => t.id === created.ticket.id)).toEqual(before.tickets.find((t) => t.id === created.ticket.id));
    expect(after.cash.filter((c) => c.ticketId === created.ticket.id && c.kind === "chi")).toHaveLength(0);
  });

  it("N5b: tra 1 phan qua checkout tao don partial + 1 dong thu, khong dem trung von/thu", async () => {
    // Ca Be Nhung iPhone 12 (07/12): phieu 1.700.000d, von linh kien
    // 700.000d, tra 1.500.000d luc nhan may, con thieu 200.000d.
    // Duong tra may dung checkout (port N5b tu legacy render-client):
    // 1 goi duy nhat tao du don + dong thu + tra may.
    const created = await createRepairTicket({
      model: "TEST-N5B-PARTIAL",
      date: "2026-11-25",
      warrantyMonths: 3,
      parts: [{ name: "Pin", cost: 700_000, sale: 1_700_000, productId: null, src: "ngoai" }],
      price: 1_700_000,
    });
    const result = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 1_500_000,
      dueDate: "2026-12-15",
      date: "2026-11-25",
    });
    // Don lien ket: partial, dung ngay tiep nhan, giu han tra
    expect(result.order.status).toBe("partial");
    expect(result.order.linkedTicketId).toBe(created.ticket.id);
    expect(result.order.date).toBe("2026-11-25");
    expect(result.order.dueDate).toBe("2026-12-15");
    expect(result.order.total).toBe(1_700_000);
    // Phieu: da tra, CHUA paidAt (con no 200k), BH kich hoat, han tra giu
    const ticket = result.state.tickets.find((t) => t.id === created.ticket.id)!;
    expect(ticket.status).toBe("da_tra");
    expect(ticket.paidAt).toBeNull();
    expect(ticket.dueDate).toBe("2026-12-15");
    expect(ticket.warrantyUntil).toBe(addMonthsYmd(todayYmd(), 3)); // 20/12: BH từ ngày trả thật (hôm nay), không theo ngày nhận/đơn
    expect(ticket.linkedOrderId).toBe(result.order.id);
    // Chi dung 1 dong thu 1.500.000d (gan don), khong dong thu gan phieu
    const cashForOrder = result.state.cash.filter((c) => c.orderId === result.order.id && c.kind === "thu");
    expect(cashForOrder).toHaveLength(1);
    expect(cashForOrder[0].amount).toBe(1_500_000);
    expect(result.state.cash.filter((c) => c.ticketId === created.ticket.id && c.kind === "thu")).toHaveLength(0);
    // Con no 200k, thu not o Don hang (addTicketPayment chan khi co don partial)
    expect(summarizeTicketPayment(ticket, result.state.orders, result.state.cash).balanceDue).toBe(200_000);
    await expect(
      addTicketPayment({ ticketId: created.ticket.id, amount: 200_000, method: "tien_mat" }),
    ).rejects.toThrow("Đơn hàng");
    // Journal: thu 1.500.000d, von/lai ty le tien da thu (17/12):
    // lai trunc(1.000.000 x 1,5/1,7) = 882.352d, von 617.648d, dung 1 lan
    const entries = buildJournalEntries(result.state.orders, result.state.tickets, result.state.cash);
    const ticketEntries = entries.filter((e) => e.sourceId === created.ticket.id || e.sourceId === result.order.id);
    expect(ticketEntries.reduce((sum, e) => sum + e.thu, 0)).toBe(1_500_000);
    expect(ticketEntries.reduce((sum, e) => sum + (e.cost ?? 0), 0)).toBe(617_648);
    const dash = computeDashboardSummary(result.state.products, result.state.orders, result.state.tickets, result.state.cash, { year: 2026, month: 11 });
    expect(dash.revenue).toBe(1_500_000);
    expect(dash.grossProfit).toBe(882_352);
    // Thu not 200k o Don hang xong: don paid, phieu paidAt co ngay, het no
    const paid = await addOrderPayment({ orderId: result.order.id, amount: 200_000, method: "tien_mat" });
    expect(paid.state.orders.find((o) => o.id === result.order.id)?.status).toBe("paid");
    expect(summarizeTicketPayment(paid.state.tickets.find((t) => t.id === created.ticket.id)!, paid.state.orders, paid.state.cash).balanceDue).toBe(0);
  });

  it("Vua #2: sua ngay tiep nhan — ngay qua khu duoc, ngay tuong lai bi chan", async () => {
    const created = await createRepairTicket({ model: "TEST-INTAKE-DATE", price: 100_000, date: "2026-12-01" });
    expect(created.ticket.date).toBe("2026-12-01");
    const past = await updateRepairTicket({ ticketId: created.ticket.id, date: "2026-11-28" });
    expect(past.ticket.date).toBe("2026-11-28");
    await expect(updateRepairTicket({ ticketId: created.ticket.id, date: "2999-01-01" })).rejects.toThrow("tương lai");
    await expect(updateRepairTicket({ ticketId: created.ticket.id, date: "28/11/2026" })).rejects.toThrow("định dạng");
    const after = await loadStoreState();
    expect(after.tickets.find((t) => t.id === created.ticket.id)?.date).toBe("2026-11-28");
  });
});
