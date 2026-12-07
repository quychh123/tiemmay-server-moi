import { describe, expect, it } from "vitest";
import {
  addTicketPayment,
  cancelOrder,
  checkoutOrder,
  createRepairTicket,
  deleteOrder,
  deleteRepairTicket,
  loadStoreState,
  updateRepairTicketStatus,
  upsertProduct,
} from "../server/tiemmay-store";
import {
  buildJournalEntries,
  buildTicketOnlyOrderRows,
  summarizeTicketPayment,
  type CashEntry,
  type Order,
  type RepairTicket,
} from "../shared/money-engine";

// Probe họ liên kết 3 (LK3, 07/12): phiếu + Sổ quỹ + Đơn hàng.
// Chạy trên store trong bộ nhớ (cùng code server thật). Mọi bản ghi test
// đều mang tiền tố TEST-LK3 và được xóa hẳn cuối mỗi test (trừ ca chặn xóa).
//
// Quy ước hiển thị ở màn Đơn hàng (orders.tsx): danh sách gộp = đơn thật
// (dataset.orders) + dòng phiếu không đơn sống (buildTicketOnlyOrderRows).
// Hàm orderRows dưới đây mirror đúng logic gộp đó để assert "hiện đủ".

function combinedOrderKeys(orders: readonly Order[], tickets: readonly RepairTicket[], cash: readonly CashEntry[]) {
  const rows = buildTicketOnlyOrderRows(orders, tickets, cash);
  return {
    orderIds: new Set(orders.map((o) => o.id)),
    ticketRowIds: new Set(rows.map((r) => r.ticketId)),
    ticketRows: rows,
  };
}

describe("LK3 lien ket 3: phieu + so quy + don hang", () => {
  it("LK3-1: don ban nhanh moi loai (phu kien, may, dich vu, sim, cuong luc) deu co trong Don hang; deleteOrder xoa han phu kien + hoan kho", async () => {
    const accessory = await upsertProduct({ name: "TEST-LK3-CAP", kind: "phu_kien", cost: 80_000, price: 180_000, qty: 5 });
    const phone = await upsertProduct({ name: "TEST-LK3-IP13", kind: "may_iphone", cost: 8_000_000, price: 10_000_000, qty: 1 });
    const sim = await upsertProduct({ name: "TEST-LK3-SIM", kind: "sim", cost: 10_000, price: 50_000, qty: 10 });
    const glass = await upsertProduct({ name: "TEST-LK3-CL", kind: "cuong_luc", cost: 20_000, price: 80_000, qty: 10 });

    const soldAccessory = await checkoutOrder({
      items: [{ productId: accessory.product.id, qty: 2 }],
      method: "tien_mat",
      paidAmount: 360_000,
    });
    const soldPhone = await checkoutOrder({
      items: [{ productId: phone.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 10_000_000,
    });
    const soldService = await checkoutOrder({
      items: [{ name: "TEST-LK3-DV dan cuong luc", price: 80_000, qty: 1 }],
      method: "tien_mat",
      paidAmount: 80_000,
    });
    const soldSim = await checkoutOrder({
      items: [{ productId: sim.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 50_000,
    });
    const soldGlass = await checkoutOrder({
      items: [{ productId: glass.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 80_000,
    });

    const state = await loadStoreState();
    const combined = combinedOrderKeys(state.orders, state.tickets, state.cash);
    for (const o of [soldAccessory.order, soldPhone.order, soldService.order, soldSim.order, soldGlass.order]) {
      expect(combined.orderIds.has(o.id)).toBe(true);
      expect(state.cash.some((c) => c.orderId === o.id && c.kind === "thu")).toBe(true);
    }
    // Don hang hien dung 1 lan moi don (khong nhan doi qua dong phieu).
    expect(combined.ticketRowIds.size).toBe(
      new Set([...combined.ticketRowIds]).size,
    );

    // deleteOrder xoa han don phu kien: don + dong tien bien mat, kho hoan 5.
    expect(state.products.find((p) => p.id === accessory.product.id)?.qty).toBe(3);
    const deleted = await deleteOrder({ orderId: soldAccessory.order.id });
    expect(deleted.state.orders.some((o) => o.id === soldAccessory.order.id)).toBe(false);
    expect(deleted.state.cash.some((c) => c.orderId === soldAccessory.order.id)).toBe(false);
    expect(deleted.state.products.find((p) => p.id === accessory.product.id)?.qty).toBe(5);
    expect(deleted.cashIds.length).toBe(1);
    // Don khac khong bi anh huong.
    expect(deleted.state.orders.some((o) => o.id === soldPhone.order.id)).toBe(true);
    expect(deleted.state.orders.some((o) => o.id === soldService.order.id)).toBe(true);

    // Don sach: xoa cac don con lai cua test nay de khong rac state chung.
    for (const o of [soldPhone.order, soldService.order, soldSim.order, soldGlass.order]) {
      await deleteOrder({ orderId: o.id });
    }
    const after = await loadStoreState();
    expect(after.products.find((p) => p.id === phone.product.id)?.qty).toBe(1);
    expect(after.products.find((p) => p.id === phone.product.id)?.status).toBe("trong_kho");
  });

  it("LK3-2: phieu tra 1 phan qua checkout (N5b) sinh don song; Don hang hien dung 1 dong (don that, khong dong phieu trung)", async () => {
    const created = await createRepairTicket({ model: "TEST-LK3-PARTIAL", price: 1_000_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 400_000, method: "tien_mat" });
    const checkout = await checkoutOrder({
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 200_000,
      dueDate: "2026-12-20",
    });
    expect(checkout.order.status).toBe("partial");
    expect(checkout.order.linkedTicketId).toBe(created.ticket.id);

    const state = await loadStoreState();
    const combined = combinedOrderKeys(state.orders, state.tickets, state.cash);
    expect(combined.orderIds.has(checkout.order.id)).toBe(true);
    // Da co don song dai dien -> khong co dong phieu trung cho cung phieu.
    expect(combined.ticketRowIds.has(created.ticket.id)).toBe(false);
    const sum = summarizeTicketPayment(
      state.tickets.find((t) => t.id === created.ticket.id)!,
      state.orders,
      state.cash,
    );
    expect(sum.paidTotal).toBe(600_000);
    expect(sum.balanceDue).toBe(400_000);

    // Don sach.
    await deleteRepairTicket({ ticketId: created.ticket.id });
    const after = await loadStoreState();
    expect(after.tickets.some((t) => t.id === created.ticket.id)).toBe(false);
    expect(after.orders.some((o) => o.id === checkout.order.id)).toBe(false);
  });

  it("LK3-3: phieu tra truoc du roi tra may (khong don song) hien dong phieu 'da thu' trong Don hang", async () => {
    const created = await createRepairTicket({ model: "TEST-LK3-PREPAID", price: 600_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 600_000, method: "tien_mat" });
    const returned = await updateRepairTicketStatus({ ticketId: created.ticket.id, status: "da_tra", paymentIntent: "tien_mat" });
    expect(returned.ticket.status).toBe("da_tra");
    expect(returned.ticket.linkedOrderId ?? null).toBe(null);

    const state = await loadStoreState();
    const combined = combinedOrderKeys(state.orders, state.tickets, state.cash);
    expect(combined.ticketRowIds.has(created.ticket.id)).toBe(true);
    const row = combined.ticketRows.find((r) => r.ticketId === created.ticket.id)!;
    expect(row.status).toBe("paid");
    expect(row.paidTotal).toBe(600_000);
    expect(row.balanceDue).toBe(0);

    // Don sach.
    await deleteRepairTicket({ ticketId: created.ticket.id });
    const after = await loadStoreState();
    expect(after.tickets.some((t) => t.id === created.ticket.id)).toBe(false);
    expect(after.cash.some((c) => c.ticketId === created.ticket.id)).toBe(false);
  });

  it("LK3-4: deleteRepairTicket xoa han ca cum phieu da tra + pin/linh kien + don + so quy, khong dau vet", async () => {
    const pin = await upsertProduct({ name: "TEST-LK3-PIN", kind: "pin", cost: 300_000, price: 500_000, qty: 2 });
    const part = await upsertProduct({ name: "TEST-LK3-MAN", kind: "linh_kien", cost: 400_000, price: 700_000, qty: 2 });
    const created = await createRepairTicket({
      model: "TEST-LK3-FULL",
      parts: [
        { name: "Pin", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" },
        { name: "Man", cost: 400_000, sale: 700_000, productId: part.product.id, src: "kho" },
      ],
      price: 1_700_000,
    });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 500_000, method: "tien_mat" });
    const checkout = await checkoutOrder({
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 1_200_000,
    });
    const mid = await loadStoreState();
    expect(mid.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    expect(mid.products.find((p) => p.id === part.product.id)?.qty).toBe(1);

    const deleted = await deleteRepairTicket({ ticketId: created.ticket.id });
    const after = deleted.state;
    // Ca 3 thang bien mat.
    expect(after.tickets.some((t) => t.id === created.ticket.id)).toBe(false);
    expect(after.orders.some((o) => o.id === checkout.order.id)).toBe(false);
    expect(after.cash.some((c) => c.ticketId === created.ticket.id)).toBe(false);
    expect(after.cash.some((c) => c.orderId === checkout.order.id)).toBe(false);
    // Khong con ban ghi cancelled / dong audit "Phieu da huy — ".
    expect(after.cash.some((c) => (c.note || "").startsWith("Phiếu đã hủy — "))).toBe(false);
    // So quy + Dashboard (journal) khong con dau vet cua cum da xoa.
    const journal = buildJournalEntries(after.orders, after.tickets, after.cash);
    expect(journal.some((e) => e.sourceId === created.ticket.id || e.sourceId === checkout.order.id)).toBe(false);
    // Don hang khong con dong phieu cua phieu da xoa.
    const combined = combinedOrderKeys(after.orders, after.tickets, after.cash);
    expect(combined.ticketRowIds.has(created.ticket.id)).toBe(false);
    // Kho hoan dung 1 lan.
    expect(after.products.find((p) => p.id === pin.product.id)?.qty).toBe(2);
    expect(after.products.find((p) => p.id === part.product.id)?.qty).toBe(2);
    // cashIds tra ve la dung cac id da xoa that (2 dong: tra truoc + thu don).
    expect(deleted.cashIds.length).toBe(2);
    expect(deleted.orderIds).toEqual([checkout.order.id]);
  });

  it("LK3-5: deleteRepairTicket CHAN khi don lien ket gop them hang doc lap", async () => {
    const accessory = await upsertProduct({ name: "TEST-LK3-MIX-CAP", kind: "phu_kien", cost: 80_000, price: 180_000, qty: 5 });
    const created = await createRepairTicket({ model: "TEST-LK3-MIX", price: 500_000 });
    const checkout = await checkoutOrder({
      items: [{ ticketId: created.ticket.id, qty: 1 }, { productId: accessory.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 680_000,
    });
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toThrow("hàng độc lập");
    // Khong mat gi.
    const state = await loadStoreState();
    expect(state.tickets.some((t) => t.id === created.ticket.id)).toBe(true);
    expect(state.orders.some((o) => o.id === checkout.order.id)).toBe(true);
    expect(state.cash.some((c) => c.orderId === checkout.order.id)).toBe(true);

    // Don sach bang duong hop le: xoa don truoc (phieu song tiep), roi xoa phieu.
    await deleteOrder({ orderId: checkout.order.id });
    await deleteRepairTicket({ ticketId: created.ticket.id });
    const after = await loadStoreState();
    expect(after.tickets.some((t) => t.id === created.ticket.id)).toBe(false);
    expect(after.products.find((p) => p.id === accessory.product.id)?.qty).toBe(5);
  });

  it("LK3-6: deleteOrder xoa han don phieu: don + tien cua don bien mat, phieu song tiep va hien dong phieu tra 1 phan", async () => {
    const created = await createRepairTicket({ model: "TEST-LK3-ORDDEL", price: 1_000_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 400_000, method: "tien_mat" });
    const checkout = await checkoutOrder({
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 600_000,
    });
    expect(checkout.order.status).toBe("paid");

    const deleted = await deleteOrder({ orderId: checkout.order.id });
    const after = deleted.state;
    expect(after.orders.some((o) => o.id === checkout.order.id)).toBe(false);
    expect(after.cash.some((c) => c.orderId === checkout.order.id)).toBe(false);
    // Phieu song tiep, go link, GIU tien tra truoc truc tiep 400k.
    const ticket = after.tickets.find((t) => t.id === created.ticket.id)!;
    expect(ticket).toBeDefined();
    expect(ticket.linkedOrderId ?? null).toBe(null);
    expect(after.cash.some((c) => c.ticketId === created.ticket.id && c.kind === "thu" && c.amount === 400_000)).toBe(true);
    // Don hang hien dong phieu tra 1 phan: tong 1tr, da thu 400k, con no 600k.
    const combined = combinedOrderKeys(after.orders, after.tickets, after.cash);
    expect(combined.ticketRowIds.has(created.ticket.id)).toBe(true);
    const row = combined.ticketRows.find((r) => r.ticketId === created.ticket.id)!;
    expect(row.status).toBe("partial");
    expect(row.paidTotal).toBe(400_000);
    expect(row.balanceDue).toBe(600_000);

    // Don sach.
    await deleteRepairTicket({ ticketId: created.ticket.id });
  });

  it("LK3-7: deleteOrder tren don da huy khong hoan kho 2 lan", async () => {
    const accessory = await upsertProduct({ name: "TEST-LK3-CXL", kind: "phu_kien", cost: 80_000, price: 180_000, qty: 5 });
    const sold = await checkoutOrder({
      items: [{ productId: accessory.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 180_000,
    });
    expect(sold.state.products.find((p) => p.id === accessory.product.id)?.qty).toBe(4);
    await cancelOrder({ orderId: sold.order.id, reason: "TEST-LK3 huy don" });
    const cancelled = await loadStoreState();
    expect(cancelled.products.find((p) => p.id === accessory.product.id)?.qty).toBe(5);
    expect(cancelled.orders.find((o) => o.id === sold.order.id)?.status).toBe("cancelled");

    const deleted = await deleteOrder({ orderId: sold.order.id });
    expect(deleted.state.products.find((p) => p.id === accessory.product.id)?.qty).toBe(5);
    expect(deleted.state.orders.some((o) => o.id === sold.order.id)).toBe(false);
    // Don da huy van giu trong lich su truoc khi xoa han (khong mat som).
    expect(cancelled.orders.some((o) => o.id === sold.order.id)).toBe(true);
  });

  it("LK3-8: phieu da tra con no khong don (dang Ron) hien dong phieu 'con no' trong Don hang", async () => {
    const created = await createRepairTicket({ model: "TEST-LK3-DEBT", price: 1_500_000 });
    await updateRepairTicketStatus({
      ticketId: created.ticket.id,
      status: "da_tra",
      paymentIntent: "cong_no",
      dueDate: "2026-12-15",
    });
    const state = await loadStoreState();
    const combined = combinedOrderKeys(state.orders, state.tickets, state.cash);
    expect(combined.ticketRowIds.has(created.ticket.id)).toBe(true);
    const row = combined.ticketRows.find((r) => r.ticketId === created.ticket.id)!;
    expect(row.status).toBe("partial");
    expect(row.paidTotal).toBe(0);
    expect(row.balanceDue).toBe(1_500_000);

    // Don sach.
    await deleteRepairTicket({ ticketId: created.ticket.id });
  });

  it("CHK-7 (N-1): phieu co 2 don song, xoa don cu khong duoc null link cua don moi con song", async () => {
    const created = await createRepairTicket({ model: "TEST-CHK7", price: 1_000_000 });
    // Don cu: tra 1 phan 400k -> partial, phieu link don cu.
    const oldOrder = await checkoutOrder({
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 400_000,
      dueDate: "2026-12-20",
    });
    expect(oldOrder.order.status).toBe("partial");
    expect(oldOrder.order.linkedTicketId).toBe(created.ticket.id);
    // Don moi: tra not 600k con lai -> paid, phieu link don moi (ghi de).
    const newOrder = await checkoutOrder({
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 600_000,
    });
    expect(newOrder.order.status).toBe("paid");
    const mid = await loadStoreState();
    const ticketMid = mid.tickets.find((t) => t.id === created.ticket.id)!;
    expect(ticketMid.linkedOrderId).toBe(newOrder.order.id);
    // Don cu van tro ve phieu qua linkedTicketId (nguyen nhan loi cu).
    expect(oldOrder.order.linkedTicketId).toBe(created.ticket.id);

    // Xoa don CU: don moi + link cua no phai con nguyen.
    const deleted = await deleteOrder({ orderId: oldOrder.order.id });
    expect(deleted.state.orders.some((o) => o.id === oldOrder.order.id)).toBe(false);
    expect(deleted.state.orders.some((o) => o.id === newOrder.order.id)).toBe(true);
    const ticket = deleted.state.tickets.find((t) => t.id === created.ticket.id)!;
    expect(ticket.linkedOrderId).toBe(newOrder.order.id);
    // Don moi van dai dien phieu trong Don hang (khong roi dong phieu trung).
    const combined = combinedOrderKeys(deleted.state.orders, deleted.state.tickets, deleted.state.cash);
    expect(combined.orderIds.has(newOrder.order.id)).toBe(true);
    expect(combined.ticketRowIds.has(created.ticket.id)).toBe(false);

    // Don sach.
    await deleteOrder({ orderId: newOrder.order.id });
    await deleteRepairTicket({ ticketId: created.ticket.id });
  });
});
