import { describe, expect, it } from "vitest";
import {
  cancelOrder,
  checkoutOrder,
  createRepairTicket,
  deleteRepairTicket,
  loadStoreState,
  upsertProduct,
} from "../server/tiemmay-store";
import { stripTestRecords } from "./strip-test-records";

// Probe độc lập của checker — KHÔNG thuộc source giao.
describe("probe audit-fix deleteRepairTicket", () => {
  it("A: checkout 1.7M pin+man roi xoa phieu — LUAT MOI 10/12: cum da co tien KHONG xoa han (409); cum chua co tien thi xoa han, kho hoan dung 1 lan", async () => {
    const pin = await upsertProduct({ name: "PROBE-PIN-12", kind: "pin", cost: 300_000, price: 500_000, qty: 3 });
    const screen = await upsertProduct({ name: "PROBE-MAN-GX-12", kind: "linh_kien", cost: 800_000, price: 1_200_000, qty: 3 });
    const created = await createRepairTicket({
      model: "iPhone 12",
      parts: [
        { name: "Pin iPhone 12", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" },
        { name: "Màn hình GX iPhone 12", cost: 800_000, sale: 1_200_000, productId: screen.product.id, src: "kho" },
      ],
      price: 1_700_000,
    });
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: created.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 1_700_000 });
    const mid = await loadStoreState();
    console.log("A AFTER checkout pin:", mid.products.find((p) => p.id === pin.product.id)?.qty, "screen:", mid.products.find((p) => p.id === screen.product.id)?.qty, "ticket:", mid.tickets.find((t) => t.id === created.ticket.id)?.status, "order:", mid.orders.find((o) => o.id === checkout.order.id)?.status, "partUsedIds:", JSON.stringify(mid.tickets.find((t) => t.id === created.ticket.id)?.partUsedIds));
    console.log("A AFTER checkout thu:", JSON.stringify(mid.cash.filter((c) => c.orderId === checkout.order.id)));
    // Cụm đã có tiền: xóa bị chặn 409, phiếu + đơn + tiền còn nguyên, kho không hoàn (2/2).
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toThrow("giao dịch tiền");
    const blocked = await loadStoreState();
    console.log("A BLOCKED pin:", blocked.products.find((p) => p.id === pin.product.id)?.qty, "screen:", blocked.products.find((p) => p.id === screen.product.id)?.qty);
    expect(blocked.tickets.some((t) => t.id === created.ticket.id)).toBe(true);
    expect(blocked.orders.some((o) => o.id === checkout.order.id)).toBe(true);
    expect(blocked.cash.filter((c) => c.orderId === checkout.order.id || c.ticketId === created.ticket.id)).toHaveLength(1);
    expect(blocked.products.find((p) => p.id === pin.product.id)?.qty).toBe(2);
    expect(blocked.products.find((p) => p.id === screen.product.id)?.qty).toBe(2);
    // Cụm chưa có tiền: checkout 0đ trừ kho (2 → 1), xóa hẳn cả cụm, kho
    // hoàn đúng 1 lần (1 → 2), không dấu vết.
    const created2 = await createRepairTicket({
      model: "iPhone 12",
      parts: [
        { name: "Pin iPhone 12", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" },
        { name: "Màn hình GX iPhone 12", cost: 800_000, sale: 1_200_000, productId: screen.product.id, src: "kho" },
      ],
      price: 1_700_000,
    });
    const checkout2 = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: created2.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0 });
    const deleted = await deleteRepairTicket({ ticketId: created2.ticket.id });
    const after = deleted.state;
    console.log("A AFTER delete pin:", after.products.find((p) => p.id === pin.product.id)?.qty, "screen:", after.products.find((p) => p.id === screen.product.id)?.qty);
    console.log("A AFTER delete ticket present:", after.tickets.some((t) => t.id === created2.ticket.id), "order present:", after.orders.some((o) => o.id === checkout2.order.id));
    console.log("A AFTER delete cash:", JSON.stringify(after.cash.filter((c) => c.orderId === checkout2.order.id || c.ticketId === created2.ticket.id)));
    console.log("A AFTER delete tomb:", JSON.stringify(after.tomb?.[`deleted_repair:${created2.ticket.id}`]));
    expect(after.tickets.some((t) => t.id === created2.ticket.id)).toBe(false);
    // LK3: xóa hẳn — đơn tự sinh + dòng tiền biến mất, không còn cancelled/audit.
    expect(after.orders.some((o) => o.id === checkout2.order.id)).toBe(false);
    expect(after.cash.filter((c) => c.orderId === checkout2.order.id || c.ticketId === created2.ticket.id)).toHaveLength(0);
    expect(after.cash.filter((c) => c.orderId === checkout2.order.id && c.kind === "chi")).toHaveLength(0);
    expect(after.products.find((p) => p.id === pin.product.id)?.qty).toBe(2);
    expect(after.products.find((p) => p.id === screen.product.id)?.qty).toBe(2);
    await stripTestRecords({ ticketIds: [created.ticket.id], orderIds: [checkout.order.id] });
  });

  it("B: huy don truoc roi xoa phieu — LUAT MOI 10/12: don da huy nhung DA thu tien thi xoa phieu bi chan 409; pin giu 2 (phieu con song, van giu pin — Huy don khong hoan linh kien cua phieu, chi hoan hang truc tiep cua don)", async () => {
    const pin = await upsertProduct({ name: "PROBE2-PIN-12", kind: "pin", cost: 300_000, price: 500_000, qty: 3 });
    const created = await createRepairTicket({
      model: "iPhone 12",
      parts: [{ name: "Pin iPhone 12", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" }],
      price: 500_000,
    });
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: created.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 500_000 });
    const mid1 = await loadStoreState();
    console.log("B AFTER checkout pin:", mid1.products.find((p) => p.id === pin.product.id)?.qty);
    await cancelOrder({ orderId: checkout.order.id, reason: "probe B huy don" });
    const mid2 = await loadStoreState();
    console.log("B AFTER cancelOrder pin:", mid2.products.find((p) => p.id === pin.product.id)?.qty, "order:", mid2.orders.find((o) => o.id === checkout.order.id)?.status, "ticket:", mid2.tickets.find((t) => t.id === created.ticket.id)?.status);
    // Xóa hẳn bị chặn: đơn đã hủy nhưng đã thu tiền — phiếu + đơn + dòng
    // tiền còn nguyên, pin giữ 2 (phiếu còn sống nên vẫn giữ pin; đường
    // hoàn kho cũ nằm ở deleteRepairTicket, nay đã bị chặn nên không hoàn).
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toThrow("giao dịch tiền");
    const after = await loadStoreState();
    console.log("B BLOCKED pin:", after.products.find((p) => p.id === pin.product.id)?.qty, "order present:", after.orders.some((o) => o.id === checkout.order.id));
    expect(after.products.find((p) => p.id === pin.product.id)?.qty).toBe(2);
    expect(after.orders.some((o) => o.id === checkout.order.id)).toBe(true);
    expect(after.orders.find((o) => o.id === checkout.order.id)?.status).toBe("cancelled");
    expect(after.cash.filter((c) => c.orderId === checkout.order.id || c.ticketId === created.ticket.id)).toHaveLength(1);
    expect(after.tickets.some((t) => t.id === created.ticket.id)).toBe(true);
    await stripTestRecords({ ticketIds: [created.ticket.id], orderIds: [checkout.order.id] });
  });
});
