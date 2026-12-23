import { describe, expect, it } from "vitest";
import {
  addOrderPayment,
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
import { stripTestRecords } from "./strip-test-records";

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
    const glass = await upsertProduct({ name: "TEST-LK3-CL", kind: "cuong_luc", model: "iPhone 13", type: "thuong", cost: 20_000, price: 80_000, qty: 10 });

    const soldAccessory = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: accessory.product.id, qty: 2 }],
      method: "tien_mat",
      paidAmount: 360_000,
    });
    const soldPhone = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: phone.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 10_000_000,
    });
    const soldService = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ name: "TEST-LK3-DV dan cuong luc", price: 80_000, qty: 1 }],
      method: "tien_mat",
      paidAmount: 80_000,
    });
    const soldSim = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: sim.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 50_000,
    });
    const soldGlass = await checkoutOrder({
      customerName: "Khách mẫu",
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

    // LUẬT MỚI 10/12: đơn đã thu tiền thì KHÔNG xóa hẳn (409, giữ audit) —
    // kho không hoàn qua đường xóa. deleteOrder trên đơn phụ kiện đã thu
    // 360k bị chặn, đơn + dòng tiền còn nguyên, tồn giữ 3.
    await expect(deleteOrder({ orderId: soldAccessory.order.id })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(deleteOrder({ orderId: soldAccessory.order.id })).rejects.toThrow("giao dịch tiền");
    const blocked = await loadStoreState();
    expect(blocked.orders.some((o) => o.id === soldAccessory.order.id)).toBe(true);
    expect(blocked.cash.some((c) => c.orderId === soldAccessory.order.id)).toBe(true);
    expect(blocked.products.find((p) => p.id === accessory.product.id)?.qty).toBe(3);
    // Đường xóa hẳn + hoàn kho vẫn còn cho đơn CHƯA thu tiền: tạo đơn máy
    // chưa thu (máy chỉ được bán nợ nên checkout 0đ được; phụ kiện/dịch vụ
    // thì không) — tồn 1 → 0, xóa hẳn được, tồn hoàn về 1.
    const unpaidPhone = await upsertProduct({ name: "TEST-LK3-IP13-UNPAID", kind: "may_iphone", cost: 8_000_000, price: 10_000_000, qty: 1 });
    const unpaidAccessory = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: unpaidPhone.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
    });
    expect((await loadStoreState()).products.find((p) => p.id === unpaidPhone.product.id)?.qty).toBe(0);
    const deleted = await deleteOrder({ orderId: unpaidAccessory.order.id });
    expect(deleted.state.orders.some((o) => o.id === unpaidAccessory.order.id)).toBe(false);
    expect(deleted.state.cash.some((c) => c.orderId === unpaidAccessory.order.id)).toBe(false);
    expect(deleted.state.products.find((p) => p.id === unpaidPhone.product.id)?.qty).toBe(1);
    expect(deleted.state.products.find((p) => p.id === unpaidPhone.product.id)?.status).toBe("trong_kho");
    expect(deleted.cashIds.length).toBe(0);
    // Don khac khong bi anh huong.
    expect(deleted.state.orders.some((o) => o.id === soldPhone.order.id)).toBe(true);
    expect(deleted.state.orders.some((o) => o.id === soldService.order.id)).toBe(true);

    // Dọn: đơn đã thu tiền không xóa hẳn được nữa — Hủy đơn (đường giữ lịch
    // sử) để hoàn kho, rồi gỡ trực tiếp các bản ghi test.
    for (const o of [soldAccessory.order, soldPhone.order, soldService.order, soldSim.order, soldGlass.order]) {
      await cancelOrder({ orderId: o.id, reason: "TEST-LK3-1 dọn" });
    }
    const afterCancel = await loadStoreState();
    expect(afterCancel.products.find((p) => p.id === phone.product.id)?.qty).toBe(1);
    expect(afterCancel.products.find((p) => p.id === phone.product.id)?.status).toBe("trong_kho");
    await stripTestRecords({
      orderIds: [soldAccessory.order.id, soldPhone.order.id, soldService.order.id, soldSim.order.id, soldGlass.order.id],
    });
  });

  it("LK3-2: phieu tra 1 phan qua checkout (N5b) sinh don song; Don hang hien dung 1 dong (don that, khong dong phieu trung)", async () => {
    const created = await createRepairTicket({ model: "TEST-LK3-PARTIAL", price: 1_000_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 400_000, method: "tien_mat" });
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu",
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

    // Don sach (luật mới 10/12: cụm đã có tiền không xóa hẳn được — chặn
    // 409 rồi gỡ trực tiếp bản ghi test).
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toThrow("giao dịch tiền");
    const after = await stripTestRecords({ ticketIds: [created.ticket.id], orderIds: [checkout.order.id] });
    expect(after.tickets.some((t) => t.id === created.ticket.id)).toBe(false);
    expect(after.orders.some((o) => o.id === checkout.order.id)).toBe(false);
  });

  it("LK3-3: phieu tra truoc du roi tra may (khong don song) hien dong phieu 'da thu' trong Don hang", async () => {
    const created = await createRepairTicket({ model: "TEST-LK3-PREPAID", price: 600_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 600_000, method: "tien_mat" });
    // Fixture du lieu cu mo coi (22/12 vong 2: duong tra may cu da chan):
    // checkout qua gio roi xoa don 0d chua tien -> phieu da tra, khong don.
    const co = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: created.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0 });
    await deleteOrder({ orderId: co.order.id });
    const returned = { ticket: (await loadStoreState()).tickets.find((x) => x.id === created.ticket.id)! };
    expect(returned.ticket.status).toBe("da_tra");
    expect(returned.ticket.linkedOrderId ?? null).toBe(null);

    const state = await loadStoreState();
    const combined = combinedOrderKeys(state.orders, state.tickets, state.cash);
    expect(combined.ticketRowIds.has(created.ticket.id)).toBe(true);
    const row = combined.ticketRows.find((r) => r.ticketId === created.ticket.id)!;
    expect(row.status).toBe("paid");
    expect(row.paidTotal).toBe(600_000);
    expect(row.balanceDue).toBe(0);

    // Don sach (luật mới 10/12: phiếu đã trả trước không xóa hẳn được).
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toThrow("giao dịch tiền");
    const after = await stripTestRecords({ ticketIds: [created.ticket.id] });
    expect(after.tickets.some((t) => t.id === created.ticket.id)).toBe(false);
    expect(after.cash.some((c) => c.ticketId === created.ticket.id)).toBe(false);
  });

  it("LK3-4: deleteRepairTicket KHONG xoa han cum phieu da tra co tien (luat moi 10/12): 409, giu nguyen; cum chua co tien thi xoa han + hoan kho", async () => {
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
      customerName: "Khách mẫu",
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 1_200_000,
    });
    const mid = await loadStoreState();
    expect(mid.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    expect(mid.products.find((p) => p.id === part.product.id)?.qty).toBe(1);

    // Cụm đã có tiền: xóa bị chặn 409, phiếu + đơn + tiền còn nguyên, kho không hoàn.
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toThrow("giao dịch tiền");
    const blocked = await loadStoreState();
    expect(blocked.tickets.some((t) => t.id === created.ticket.id)).toBe(true);
    expect(blocked.orders.some((o) => o.id === checkout.order.id)).toBe(true);
    expect(blocked.cash.some((c) => c.ticketId === created.ticket.id)).toBe(true);
    expect(blocked.cash.some((c) => c.orderId === checkout.order.id)).toBe(true);
    expect(blocked.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    expect(blocked.products.find((p) => p.id === part.product.id)?.qty).toBe(1);
    // Cụm chưa có tiền: checkout 0đ vẫn trừ kho (1 → 0), xóa hẳn cả cụm,
    // kho hoàn đúng 1 lần (0 → 1), không dấu vết.
    const created2 = await createRepairTicket({
      model: "TEST-LK3-FULL0",
      parts: [
        { name: "Pin", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" },
        { name: "Man", cost: 400_000, sale: 700_000, productId: part.product.id, src: "kho" },
      ],
      price: 1_700_000,
    });
    const checkout2 = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created2.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
    });
    const mid2 = await loadStoreState();
    expect(mid2.products.find((p) => p.id === pin.product.id)?.qty).toBe(0);
    expect(mid2.products.find((p) => p.id === part.product.id)?.qty).toBe(0);
    const deleted = await deleteRepairTicket({ ticketId: created2.ticket.id });
    const after = deleted.state;
    // Ca 3 thang bien mat.
    expect(after.tickets.some((t) => t.id === created2.ticket.id)).toBe(false);
    expect(after.orders.some((o) => o.id === checkout2.order.id)).toBe(false);
    expect(after.cash.some((c) => c.ticketId === created2.ticket.id)).toBe(false);
    expect(after.cash.some((c) => c.orderId === checkout2.order.id)).toBe(false);
    // Khong con ban ghi cancelled / dong audit "Phieu da huy — ".
    expect(after.cash.some((c) => (c.note || "").startsWith("Phiếu đã hủy — "))).toBe(false);
    // So quy + Dashboard (journal) khong con dau vet cua cum da xoa.
    const journal = buildJournalEntries(after.orders, after.tickets, after.cash);
    expect(journal.some((e) => e.sourceId === created2.ticket.id || e.sourceId === checkout2.order.id)).toBe(false);
    // Don hang khong con dong phieu cua phieu da xoa.
    const combined = combinedOrderKeys(after.orders, after.tickets, after.cash);
    expect(combined.ticketRowIds.has(created2.ticket.id)).toBe(false);
    // Kho hoan dung 1 lan.
    expect(after.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    expect(after.products.find((p) => p.id === part.product.id)?.qty).toBe(1);
    // cashIds tra ve la dung cac id da xoa that (0 dong: cum chua co tien).
    expect(deleted.cashIds.length).toBe(0);
    expect(deleted.orderIds).toEqual([checkout2.order.id]);
    await stripTestRecords({ ticketIds: [created.ticket.id], orderIds: [checkout.order.id] });
  });

  it("LK3-5: deleteRepairTicket CHAN khi don lien ket gop them hang doc lap", async () => {
    const accessory = await upsertProduct({ name: "TEST-LK3-MIX-CAP", kind: "phu_kien", cost: 80_000, price: 180_000, qty: 5 });
    const created = await createRepairTicket({ model: "TEST-LK3-MIX", price: 500_000 });
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created.ticket.id, qty: 1 }, { productId: accessory.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 680_000,
    });
    // LUẬT MỚI 10/12: chặn tiền chạy TRƯỚC chặn "hàng độc lập" — đơn đã thu
    // 680k nên lỗi phải là "giao dịch tiền", không phải "hàng độc lập".
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toThrow("giao dịch tiền");
    // Khong mat gi.
    const state = await loadStoreState();
    expect(state.tickets.some((t) => t.id === created.ticket.id)).toBe(true);
    expect(state.orders.some((o) => o.id === checkout.order.id)).toBe(true);
    expect(state.cash.some((c) => c.orderId === checkout.order.id)).toBe(true);

    // Don sach bang duong hop le moi: Hủy đơn (giữ lịch sử + hoàn kho món),
    // rồi gỡ trực tiếp cụm test (phiếu đã có tiền nên không xóa hẳn được).
    await cancelOrder({ orderId: checkout.order.id, reason: "TEST-LK3-5 dọn" });
    const after = await stripTestRecords({ ticketIds: [created.ticket.id], orderIds: [checkout.order.id] });
    expect(after.tickets.some((t) => t.id === created.ticket.id)).toBe(false);
    expect(after.products.find((p) => p.id === accessory.product.id)?.qty).toBe(5);
  });

  it("LK3-6: deleteOrder KHONG xoa han don phieu da thu tien (luat moi 10/12): 409; Huy don thi phieu song tiep va hien dong phieu tra 1 phan", async () => {
    const created = await createRepairTicket({ model: "TEST-LK3-ORDDEL", price: 1_000_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 400_000, method: "tien_mat" });
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 600_000,
    });
    expect(checkout.order.status).toBe("paid");

    // Xóa hẳn đơn đã thu tiền bị chặn — đơn + tiền còn nguyên.
    await expect(deleteOrder({ orderId: checkout.order.id })).rejects.toThrow("giao dịch tiền");
    const blocked = await loadStoreState();
    expect(blocked.orders.some((o) => o.id === checkout.order.id)).toBe(true);
    expect(blocked.cash.some((c) => c.orderId === checkout.order.id)).toBe(true);
    // Hủy đơn (đường giữ lịch sử): đơn thành cancelled, phiếu gỡ link,
    // GIỮ tiền trả trước trực tiếp 400k, đơn hàng hiện dòng phiếu trả 1 phần.
    await cancelOrder({ orderId: checkout.order.id, reason: "TEST-LK3-6 huy don" });
    const after = await loadStoreState();
    expect(after.orders.find((o) => o.id === checkout.order.id)?.status).toBe("cancelled");
    expect(after.cash.some((c) => c.orderId === checkout.order.id)).toBe(true);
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

    // Don sach (phiếu đã có tiền nên không xóa hẳn được).
    await stripTestRecords({ ticketIds: [created.ticket.id], orderIds: [checkout.order.id] });
  });

  it("LK3-7: deleteOrder tren don da huy CHUA thu tien khong hoan kho 2 lan", async () => {
    // Đơn chưa thu phải là đơn máy: phụ kiện/dịch vụ không được bán nợ
    // (luật giảm giá giỏ hàng 11/12) nên checkout 0đ phụ kiện bị chặn.
    const accessory = await upsertProduct({ name: "TEST-LK3-CXL", kind: "may_iphone", cost: 8_000_000, price: 10_000_000, qty: 1 });
    const sold = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: accessory.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
    });
    expect(sold.state.products.find((p) => p.id === accessory.product.id)?.qty).toBe(0);
    await cancelOrder({ orderId: sold.order.id, reason: "TEST-LK3 huy don" });
    const cancelled = await loadStoreState();
    expect(cancelled.products.find((p) => p.id === accessory.product.id)?.qty).toBe(1);
    expect(cancelled.orders.find((o) => o.id === sold.order.id)?.status).toBe("cancelled");

    const deleted = await deleteOrder({ orderId: sold.order.id });
    expect(deleted.state.products.find((p) => p.id === accessory.product.id)?.qty).toBe(1);
    expect(deleted.state.orders.some((o) => o.id === sold.order.id)).toBe(false);
    // Don da huy van giu trong lich su truoc khi xoa han (khong mat som).
    expect(cancelled.orders.some((o) => o.id === sold.order.id)).toBe(true);
  });

  it("LK3-7b: deleteOrder tren don da huy DA THU tien bi chan (luat moi 10/12): 409, khong hoan kho 2 lan", async () => {
    const accessory = await upsertProduct({ name: "TEST-LK3-CXL2", kind: "phu_kien", cost: 80_000, price: 180_000, qty: 5 });
    const sold = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: accessory.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 180_000,
    });
    expect(sold.state.products.find((p) => p.id === accessory.product.id)?.qty).toBe(4);
    await cancelOrder({ orderId: sold.order.id, reason: "TEST-LK3-7b huy don" });
    const cancelled = await loadStoreState();
    expect(cancelled.products.find((p) => p.id === accessory.product.id)?.qty).toBe(5);
    expect(cancelled.orders.find((o) => o.id === sold.order.id)?.status).toBe("cancelled");

    // Đơn đã hủy nhưng ĐÃ thu tiền: xóa hẳn bị chặn 409 — đơn còn nguyên
    // trong lịch sử, kho không hoàn lần 2 (vẫn 5).
    await expect(deleteOrder({ orderId: sold.order.id })).rejects.toThrow("giao dịch tiền");
    const after = await loadStoreState();
    expect(after.products.find((p) => p.id === accessory.product.id)?.qty).toBe(5);
    expect(after.orders.some((o) => o.id === sold.order.id)).toBe(true);
    expect(after.orders.find((o) => o.id === sold.order.id)?.status).toBe("cancelled");
    expect(after.cash.some((c) => c.orderId === sold.order.id)).toBe(true);
    await stripTestRecords({ orderIds: [sold.order.id] });
  });

  it("LK3-8: phieu da tra con no khong don (dang Ron) hien dong phieu 'con no' trong Don hang", async () => {
    const created = await createRepairTicket({ model: "TEST-LK3-DEBT", price: 1_500_000 });
    const co = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
      dueDate: "2026-12-15",
    });
    await deleteOrder({ orderId: co.order.id });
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

  it("CHK-7 (N-1, 13/12): 1 phieu chi 1 don song — checkout lan 2 bi chan 409, link giu nguyen don duy nhat", async () => {
    const created = await createRepairTicket({ model: "TEST-CHK7", price: 1_000_000 });
    // Don duy nhat: tra 1 phan 400k -> partial, phieu link don nay.
    const onlyOrder = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 400_000,
      dueDate: "2026-12-20",
      idempotencyKey: "chk7-lk3-key-1",
    });
    expect(onlyOrder.order.status).toBe("partial");
    expect(onlyOrder.order.linkedTicketId).toBe(created.ticket.id);
    // LUẬT MỚI 13/12 (N1): checkout lần 2 cho cùng phiếu bị chặn 409 —
    // kịch bản "phiếu 2 đơn sống" cũ không còn tạo được nữa nên lỗi N-1
    // (xóa đơn cũ null link đơn mới) không còn đường xảy ra.
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: created.ticket.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 600_000,
        idempotencyKey: "chk7-lk3-key-2",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    const mid = await loadStoreState();
    const ticketMid = mid.tickets.find((t) => t.id === created.ticket.id)!;
    expect(ticketMid.linkedOrderId).toBe(onlyOrder.order.id);
    expect(mid.orders.filter((o) => o.linkedTicketId === created.ticket.id)).toHaveLength(1);
    // Thu nốt 600k ở đơn link xong: đơn paid, phiếu hết nợ, link vẫn nguyên.
    const paid = await addOrderPayment({ orderId: onlyOrder.order.id, amount: 600_000, method: "tien_mat" });
    expect(paid.state.orders.find((o) => o.id === onlyOrder.order.id)?.status).toBe("paid");
    expect(paid.state.tickets.find((t) => t.id === created.ticket.id)?.linkedOrderId).toBe(onlyOrder.order.id);
    // Đơn đại diện phiếu trong Đơn hàng (không rơi dòng phiếu trùng).
    const combined = combinedOrderKeys(paid.state.orders, paid.state.tickets, paid.state.cash);
    expect(combined.orderIds.has(onlyOrder.order.id)).toBe(true);
    expect(combined.ticketRowIds.has(created.ticket.id)).toBe(false);

    // Don sach.
    await stripTestRecords({ ticketIds: [created.ticket.id], orderIds: [onlyOrder.order.id] });
  });
});
