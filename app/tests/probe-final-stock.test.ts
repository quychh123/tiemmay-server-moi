import { describe, expect, it } from "vitest";
import {
  cancelOrder,
  checkoutOrder,
  createRepairTicket,
  deleteRepairTicket,
  loadStoreState,
  upsertProduct,
} from "../server/tiemmay-store";

// Probe độc lập của checker — KHÔNG thuộc source giao.
describe("probe audit-fix deleteRepairTicket", () => {
  it("A: checkout 1.7M pin+man roi xoa phieu", async () => {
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
    const checkout = await checkoutOrder({ items: [{ ticketId: created.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 1_700_000 });
    const mid = await loadStoreState();
    console.log("A AFTER checkout pin:", mid.products.find((p) => p.id === pin.product.id)?.qty, "screen:", mid.products.find((p) => p.id === screen.product.id)?.qty, "ticket:", mid.tickets.find((t) => t.id === created.ticket.id)?.status, "order:", mid.orders.find((o) => o.id === checkout.order.id)?.status, "partUsedIds:", JSON.stringify(mid.tickets.find((t) => t.id === created.ticket.id)?.partUsedIds));
    console.log("A AFTER checkout thu:", JSON.stringify(mid.cash.filter((c) => c.orderId === checkout.order.id)));
    const deleted = await deleteRepairTicket({ ticketId: created.ticket.id });
    const after = deleted.state;
    console.log("A AFTER delete pin:", after.products.find((p) => p.id === pin.product.id)?.qty, "screen:", after.products.find((p) => p.id === screen.product.id)?.qty);
    console.log("A AFTER delete ticket present:", after.tickets.some((t) => t.id === created.ticket.id), "order:", after.orders.find((o) => o.id === checkout.order.id)?.status);
    console.log("A AFTER delete cash:", JSON.stringify(after.cash.filter((c) => c.orderId === checkout.order.id || c.ticketId === created.ticket.id)));
    console.log("A AFTER delete tomb:", JSON.stringify(after.tomb?.[`deleted_repair:${created.ticket.id}`]));
    expect(after.tickets.some((t) => t.id === created.ticket.id)).toBe(false);
    expect(after.orders.find((o) => o.id === checkout.order.id)?.status).toBe("cancelled");
    const thu = after.cash.find((c) => c.orderId === checkout.order.id && c.kind === "thu");
    expect(thu?.amount).toBe(1_700_000);
    expect(thu?.note).toMatch(/^Phiếu đã hủy — /);
    expect(after.cash.filter((c) => c.orderId === checkout.order.id && c.kind === "chi")).toHaveLength(0);
    expect(after.products.find((p) => p.id === pin.product.id)?.qty).toBe(3);
    expect(after.products.find((p) => p.id === screen.product.id)?.qty).toBe(3);
  });

  it("B: huy don truoc roi xoa phieu", async () => {
    const pin = await upsertProduct({ name: "PROBE2-PIN-12", kind: "pin", cost: 300_000, price: 500_000, qty: 3 });
    const created = await createRepairTicket({
      model: "iPhone 12",
      parts: [{ name: "Pin iPhone 12", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" }],
      price: 500_000,
    });
    const checkout = await checkoutOrder({ items: [{ ticketId: created.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 500_000 });
    const mid1 = await loadStoreState();
    console.log("B AFTER checkout pin:", mid1.products.find((p) => p.id === pin.product.id)?.qty);
    await cancelOrder({ orderId: checkout.order.id, reason: "probe B huy don" });
    const mid2 = await loadStoreState();
    console.log("B AFTER cancelOrder pin:", mid2.products.find((p) => p.id === pin.product.id)?.qty, "order:", mid2.orders.find((o) => o.id === checkout.order.id)?.status, "ticket:", mid2.tickets.find((t) => t.id === created.ticket.id)?.status);
    const deleted = await deleteRepairTicket({ ticketId: created.ticket.id });
    const after = deleted.state;
    console.log("B AFTER delete pin:", after.products.find((p) => p.id === pin.product.id)?.qty, "order:", after.orders.find((o) => o.id === checkout.order.id)?.status);
    expect(after.products.find((p) => p.id === pin.product.id)?.qty).toBe(3);
  });
});
