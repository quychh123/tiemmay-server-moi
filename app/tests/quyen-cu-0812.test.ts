import { describe, expect, it } from "vitest";
import { appRouter } from "../server/routers";
import {
  createRepairTicket,
  deleteRepairTicket,
  loadStoreState,
  upsertProduct,
} from "../server/tiemmay-store";
import { stripTestRecords } from "./strip-test-records";

// Quyền nhân viên Y NHƯ APP CŨ (0749) — đợt quyền-cũ 09/12.
// Chạy trên store trong bộ nhớ (cùng code server thật) + router tRPC thật
// (createCaller với ctx SALES/ADMIN giả — chỉ kiểm cổng quyền, không DB).
// Mọi bản ghi test mang tiền tố TEST-QUYEN-0812; phiếu/đơn/dòng tiền test
// được xóa hẳn cuối mỗi test (món test ở lại bộ nhớ như các test khác,
// không có đường xóa món).
//
// PHẢI FAIL trên code cũ (main 3b073886):
//  - QC-1/2/3/4/5/6/7: SALES gọi createTicket/updateTicket/
//    updateTicketStatus/deleteTicket/deleteOrder/upsertProduct/
//    addManualCash/exportBackup bị FORBIDDEN (internalAdminProcedure).
//  - QC-9: SALES thấy cost pin = 0 (luật cũ: GIỮ), cost linh kiện
//    phiếu = 0 (luật cũ: GIỮ).
// QC-8 là đối chứng âm — phải chặn cả cũ lẫn mới.

const SALES_CTX = {
  req: {} as never,
  res: {} as never,
  user: null,
  internalUser: { id: 92, username: "sales-test", displayName: "Sales Test", role: "SALES" as const },
};
const ADMIN_CTX = {
  req: {} as never,
  res: {} as never,
  user: null,
  internalUser: { id: 91, username: "admin-test", displayName: "Admin Test", role: "ADMIN" as const },
};

const TAG = "TEST-QUYEN-0812";

async function seedProducts() {
  const state = await loadStoreState();
  const pin = state.products.find((p) => p.name === `${TAG}-PIN`);
  const lk = state.products.find((p) => p.name === `${TAG}-LK`);
  const pk = state.products.find((p) => p.name === `${TAG}-PK`);
  return {
    pin: pin ?? (await upsertProduct({ name: `${TAG}-PIN`, kind: "pin", cost: 145_000, price: 250_000, qty: 5 })).product,
    lk: lk ?? (await upsertProduct({ name: `${TAG}-LK`, kind: "linh_kien", cost: 400_000, price: 700_000, qty: 5 })).product,
    pk: pk ?? (await upsertProduct({ name: `${TAG}-PK`, kind: "phu_kien", cost: 245_000, price: 550_000, qty: 5 })).product,
  };
}

describe("QUYEN-CU 09/12 — nhan vien y nhu app cu 0749", () => {
  it("QC-9/N6: SALES getState — moi cost AN (von chi ADMIN), gia ban giu", async () => {
    const { pin, lk, pk } = await seedProducts();
    const sales = appRouter.createCaller(SALES_CTX);
    const st = await sales.tiemmay.getState();
    expect(st.products.find((p) => p.id === pin.id)?.cost).toBe(0);
    expect(st.products.find((p) => p.id === lk.id)?.cost).toBe(0);
    expect(st.products.find((p) => p.id === pk.id)?.cost).toBe(0);
    expect(st.products.find((p) => p.id === pk.id)?.price).toBe(550_000);
    // Phiếu có linh kiện: SALES không thấy cost từng món lẫn costTotal (N6).
    const created = await createRepairTicket({
      model: `${TAG} IP12`,
      customerName: TAG,
      parts: [{ name: "man hinh", cost: 700_000, sale: 1_700_000, productId: null }],
      laborFee: 0,
      price: 1_700_000,
    });
    try {
      const st2 = await sales.tiemmay.getState();
      const t = st2.tickets.find((x) => x.id === created.ticket.id)!;
      expect(t.parts[0].cost).toBe(0);
      expect(t.parts[0].sale).toBe(1_700_000);
      expect(t.costTotal).toBe(0);
    } finally {
      await deleteRepairTicket({ ticketId: created.ticket.id });
    }
  });

  it("QC-1/2: SALES tao + sua + doi trang thai phieu (ke ca tra may ghi no)", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    const created = await sales.tiemmay.createTicket({
      model: `${TAG} IP12`,
      customerName: TAG,
      parts: [{ name: "man hinh", cost: 700_000, sale: 1_700_000, productId: null }],
      laborFee: 0,
      price: 1_700_000,
    });
    const tid = created.ticket.id;
    // Phiếu trả về cho SALES: cost linh kiện bị lược (N6).
    expect(created.ticket.parts[0].cost).toBe(0);
    expect(created.ticket.costTotal).toBe(0);
    try {
      const updated = await sales.tiemmay.updateTicket({ ticketId: tid, note: `${TAG} sua` });
      expect(updated.ticket.note).toBe(`${TAG} sua`);
      const moved = await sales.tiemmay.updateTicketStatus({ ticketId: tid, status: "dang_kiem_tra" });
      expect(moved.ticket.status).toBe("dang_kiem_tra");
      // 22/12 vong 2: SALES tra may ghi no qua gio checkout; duong
      // updateTicketStatus sang da_tra bi chan tieng Viet.
      await expect(
        sales.tiemmay.updateTicketStatus({ ticketId: tid, status: "da_tra" }),
      ).rejects.toThrow("giỏ Bán nhanh");
      const returned = await sales.tiemmay.checkout({
        items: [{ ticketId: tid, qty: 1 }],
        method: "tien_mat",
        paidAmount: 0,
        dueDate: "2026-12-15",
      });
      const returnedTicket = returned.state.tickets.find((x) => x.id === tid)!;
      expect(returnedTicket.status).toBe("da_tra");
      expect(returnedTicket.paymentModel).toBe("debt");
    } finally {
      await deleteRepairTicket({ ticketId: tid });
    }
  });

  it("QC-3 (luat 30/12): SALES KHONG xoa phieu ke ca khong don; ADMIN xoa phieu chua tien; phieu da thu tien thi 409", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    const admin = appRouter.createCaller(ADMIN_CTX);
    // Phiếu không đơn: SALES bị FORBIDDEN (30/12), ADMIN xóa được.
    const free = await createRepairTicket({ model: `${TAG} IP13`, customerName: TAG, price: 500_000 });
    await expect(sales.tiemmay.deleteTicket({ ticketId: free.ticket.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const del = await admin.tiemmay.deleteTicket({ ticketId: free.ticket.id });
    expect(del.state.tickets.some((t) => t.id === free.ticket.id)).toBe(false);
    // Phiếu có đơn sống đã thu tiền: SALES bị chặn với lý do TIỀN (chặn
    // tiền chạy trước chặn "đơn thu tiền" cũ).
    const linked = await createRepairTicket({ model: `${TAG} IP14`, customerName: TAG, price: 500_000 });
    const tid = linked.ticket.id;
    const co = await admin.tiemmay.checkout({
      items: [{ ticketId: tid, qty: 1 }],
      customerName: TAG,
      method: "tien_mat",
      paidAmount: 500_000,
    });
    await expect(sales.tiemmay.deleteTicket({ ticketId: tid })).rejects.toMatchObject({ code: "FORBIDDEN" });
    // ADMIN cũng KHÔNG xóa được cụm đã có tiền nữa (luật mới 10/12 — đường
    // LK3 xóa cả cụm chỉ còn cho cụm chưa có tiền); phiếu + đơn còn nguyên.
    await expect(admin.tiemmay.deleteTicket({ ticketId: tid })).rejects.toThrow("giao dịch tiền");
    const st = await loadStoreState();
    expect(st.tickets.some((t) => t.id === tid)).toBe(true);
    expect(st.orders.some((o) => o.id === co.order.id)).toBe(true);
    await stripTestRecords({ ticketIds: [tid], orderIds: [co.order.id] });
  });

  it("QC-4 (luat 30/12): SALES KHONG xoa don ke ca chua thu; ADMIN xoa don chua tien; don DA thu tien thi 409", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    const admin = appRouter.createCaller(ADMIN_CTX);
    // Đơn chưa thu tiền: SALES xóa được như cũ (quyền xóa đơn giữ nguyên).
    // Đơn chưa thu phải là đơn máy: phụ kiện/dịch vụ không được bán nợ
    // (luật giảm giá giỏ hàng 11/12) nên checkout 0đ dịch vụ bị chặn.
    const unpaidPhone = await upsertProduct({ name: `${TAG}-MAY-UNPAID`, kind: "may_iphone", cost: 8_000_000, price: 10_000_000, qty: 1 });
    const unpaid = await admin.tiemmay.checkout({
      items: [{ productId: unpaidPhone.product.id, qty: 1 }],
      customerName: TAG,
      method: "tien_mat",
      paidAmount: 0,
    });
    const uid = unpaid.order.id;
    await expect(sales.tiemmay.deleteOrder({ orderId: uid })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const res = await admin.tiemmay.deleteOrder({ orderId: uid });
    expect(res.state.orders.some((o) => o.id === uid)).toBe(false);
    expect(res.state.cash.some((c) => c.orderId === uid)).toBe(false);
    // Đơn đã thu tiền: SALES bị chặn 409, đơn + dòng tiền còn nguyên.
    const paid = await admin.tiemmay.checkout({
      items: [{ name: `${TAG} dich vu`, price: 1000, qty: 1 }],
      customerName: TAG,
      method: "tien_mat",
      paidAmount: 1000,
    });
    const oid = paid.order.id;
    await expect(sales.tiemmay.deleteOrder({ orderId: oid })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admin.tiemmay.deleteOrder({ orderId: oid })).rejects.toThrow("giao dịch tiền");
    const st = await loadStoreState();
    expect(st.orders.some((o) => o.id === oid)).toBe(true);
    expect(st.cash.some((c) => c.orderId === oid)).toBe(true);
    await stripTestRecords({ orderIds: [oid], productIds: [unpaidPhone.product.id] });
  });

  it("QC-5: SALES chi sua duoc GIA BAN; tao moi mon bi chan", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    const { pk } = await seedProducts();
    const orig = (await loadStoreState()).products.find((p) => p.id === pk.id)!;
    const res = await sales.tiemmay.upsertProduct({
      id: pk.id,
      name: "TEN-DOI-TROM",
      kind: "phu_kien",
      sku: orig.sku,
      model: orig.model,
      brand: orig.brand,
      color: orig.color,
      imei: orig.imei,
      cost: 999_999,
      price: orig.price + 1000,
      qty: 999,
      note: orig.note,
    });
    expect(res.product.price).toBe(orig.price + 1000);
    const after = (await loadStoreState()).products.find((p) => p.id === pk.id)!;
    expect(after.price).toBe(orig.price + 1000);
    expect(after.cost).toBe(orig.cost); // không đổi cost
    expect(after.name).toBe(orig.name); // không đổi tên
    expect(after.qty).toBe(orig.qty); // không đổi tồn
    // Khôi phục giá gốc để test khác không lệch.
    await upsertProduct({ ...after, price: orig.price });
    // Tạo mới món → chặn.
    await expect(
      sales.tiemmay.upsertProduct({ name: `${TAG} MON-MOI`, kind: "phu_kien", cost: 1000, price: 2000, qty: 1 }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("QC-6 (luat 30/12): SALES KHONG ghi/xoa dong quy tay; ADMIN ghi + xoa; dong gan don/phieu thi chan", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    const admin = appRouter.createCaller(ADMIN_CTX);
    await expect(sales.tiemmay.addManualCash({
      kind: "thu", amount: 1000, method: "tien_mat", category: "other",
      note: `${TAG} thu tay SALES`, date: "2026-12-08",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const added = await admin.tiemmay.addManualCash({
      kind: "thu",
      amount: 1000,
      method: "tien_mat",
      category: "other",
      note: `${TAG} thu tay`,
      date: "2026-12-08",
    });
    const cashId = added.entry.id;
    await expect(sales.tiemmay.deleteManualCash({ cashId })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const gone = await admin.tiemmay.deleteManualCash({ cashId });
    expect(gone.cash.some((c) => c.id === cashId)).toBe(false);
    // Dòng gắn đơn (checkout đã thu) thì SALES không xóa tay được.
    const made = await admin.tiemmay.checkout({
      items: [{ name: `${TAG} dich vu 2`, price: 2000, qty: 1 }],
      customerName: TAG,
      method: "tien_mat",
      paidAmount: 2000,
    });
    const linkedCash = made.order.cashId!;
    await expect(sales.tiemmay.deleteManualCash({ cashId: linkedCash })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admin.tiemmay.deleteManualCash({ cashId: linkedCash })).rejects.toThrow("Không được xóa tay");
    // Don sach (luật mới 10/12: đơn đã thu tiền không xóa hẳn được).
    await stripTestRecords({ orderIds: [made.order.id] });
  });

  it("QC-7: SALES xuat duoc sao luu scope ban (luoc von); ADMIN scope kho du von", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    const admin = appRouter.createCaller(ADMIN_CTX);
    const { pin, pk } = await seedProducts();
    const sBak = await sales.tiemmay.exportBackup({});
    const sPayload = JSON.parse(sBak.content) as {
      scope: string;
      data: { products: Array<{ id: string; kind: string; cost: number }> };
    };
    expect(sPayload.scope).toBe("ban");
    expect(sPayload.data.products.find((p) => p.id === pin.id)?.cost).toBe(0);
    expect(sPayload.data.products.find((p) => p.id === pk.id)?.cost).toBe(0);
    const aBak = await admin.tiemmay.exportBackup({});
    const aPayload = JSON.parse(aBak.content) as {
      scope: string;
      data: { products: Array<{ id: string; kind: string; cost: number }> };
    };
    expect(aPayload.scope).toBe("kho");
    expect(aPayload.data.products.find((p) => p.id === pk.id)?.cost).toBe(245_000);
  });

  it("QC-8 (duong cam): SALES van bi chan huy/hoan/huy-phieu/khoi-phuc", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    await expect(sales.tiemmay.cancelOrder({ orderId: "khong-co" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      sales.tiemmay.refundOrder({ orderId: "khong-co", amount: 1000, method: "tien_mat" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      sales.tiemmay.cancelTicket({ ticketId: "khong-co", reason: TAG }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      sales.tiemmay.applyBackup({ rawText: "{}", mode: "merge_safe" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(sales.tiemmay.listSnapshots()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
