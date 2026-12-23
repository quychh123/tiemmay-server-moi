import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { QueryClient } from "@tanstack/react-query";
import { createTRPCQueryUtils } from "@trpc/react-query";
import {
  addOrderPayment,
  checkoutOrder,
  deleteManualCashEntry,
  createRepairTicket,
  loadStoreState,
  returnOrderItems,
  updateRepairTicket,
  updateRepairTicketStatus,
  upsertProduct,
} from "../server/tiemmay-store";
import { stripTestRecords } from "./strip-test-records";

// Rà unslop ADMIN+SALES 18/12 trên baseline 1915 — regression FAIL cũ/PASS mới.
describe("ra unslop admin sales 1812", () => {
  it("BH phieu tinh tu ngay tra may, checkout thu no sau khong keo dai BH", async () => {
    const created = await createRepairTicket({
      model: "TEST-UNslop-BH",
      customerName: "Khach BH",
      price: 1_000_000,
      warrantyMonths: 1,
      date: "2026-11-01",
    });
    // Tra may ghi no qua gio checkout (22/12 vong 2): BH tinh tu ngay tra.
    const { addMonthsYmd, todayYmd } = await import("../shared/money-engine");
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
    });
    const returnedTicket = checkout.state.tickets.find((t) => t.id === created.ticket.id)!;
    expect(returnedTicket.returnDate).toBe(todayYmd());
    expect(returnedTicket.warrantyUntil).toBe(addMonthsYmd(todayYmd(), 1));
    // Khach quay lai thu no o Don hang: BH khong keo dai theo ngay thu.
    const paid = await addOrderPayment({
      orderId: checkout.order.id,
      amount: 1_000_000,
      method: "tien_mat",
      date: "2027-01-18",
    });
    const ticket = paid.state.tickets.find((t) => t.id === created.ticket.id)!;
    expect(ticket.returnDate).toBe(todayYmd());
    expect(ticket.warrantyUntil).toBe(addMonthsYmd(todayYmd(), 1));
    await stripTestRecords({ ticketIds: [created.ticket.id], orderIds: [checkout.order.id] });
  });

  it("SALES sua phieu cu part ngoai khong id khong xoa von that", async () => {
    // Phiếu dữ liệu cũ: part ngoài kho không có id (backup cũ), vốn 400k.
    const created = await createRepairTicket({
      model: "TEST-UNslop-VON",
      customerName: "Khach Von",
      parts: [{ name: "Man hinh ngoai", cost: 400_000, sale: 700_000, productId: null, src: "ngoai" }],
      laborFee: 0,
    });
    // Giả lập dữ liệu cũ mất id part.
    const state = await loadStoreState();
    const raw = state.tickets.find((t) => t.id === created.ticket.id)!;
    raw.parts = raw.parts.map((p) => ({ ...p, id: undefined }));
    raw.machines = undefined;
    // SALES nhận cost=0 (lọc vốn), sửa tên khách + giữ nguyên part (không id, cost 0).
    const updated = await updateRepairTicket({
      ticketId: created.ticket.id,
      customerName: "Khach Von 2",
      parts: [{ name: "Man hinh ngoai", cost: 0, sale: 700_000, productId: null, src: "ngoai" }],
      actorRole: "SALES",
    });
    expect(updated.ticket.parts[0].cost).toBe(400_000);
    expect(updated.ticket.costTotal).toBe(400_000);
    await stripTestRecords({ ticketIds: [created.ticket.id] });
  });

  it("tra hang retry cung idempotencyKey khong nhan doi kho + gia tri tra", async () => {
    const prod = await upsertProduct({ name: "TEST-UNslop-TRA", kind: "phu_kien", cost: 50_000, price: 100_000, qty: 5 });
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 2 }],
      method: "tien_mat",
      paidAmount: 200_000,
    });
    const first = await returnOrderItems({
      orderId: checkout.order.id,
      returnedAmount: 100_000,
      refundAmount: 100_000,
      items: [{ productId: prod.product.id, qty: 1 }],
      idempotencyKey: "unslop-tra-1",
    });
    expect(first.order.returnedItemAmount).toBe(100_000);
    const qtyAfterFirst = first.state.products.find((p) => p.id === prod.product.id)!.qty;
    // Retry cùng key (mất mạng bấm lại) — phải trả nguyên trạng.
    const retry = await returnOrderItems({
      orderId: checkout.order.id,
      returnedAmount: 100_000,
      refundAmount: 100_000,
      items: [{ productId: prod.product.id, qty: 1 }],
      idempotencyKey: "unslop-tra-1",
    });
    expect(retry.order.returnedItemAmount).toBe(100_000);
    expect(retry.state.products.find((p) => p.id === prod.product.id)!.qty).toBe(qtyAfterFirst);
    expect(retry.order.returnedItems).toEqual([{ productId: prod.product.id, qty: 1 }]);
    await stripTestRecords({ orderIds: [checkout.order.id], productIds: [prod.product.id] });
  });

  it("tra hang retry hoan 0d cung key khong nhan doi", async () => {
    const prod = await upsertProduct({ name: "TEST-UNslop-TRA0", kind: "phu_kien", cost: 50_000, price: 100_000, qty: 5 });
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 2 }],
      method: "tien_mat",
      paidAmount: 200_000,
    });
    await returnOrderItems({
      orderId: checkout.order.id, returnedAmount: 100_000, refundAmount: 0,
      items: [{ productId: prod.product.id, qty: 1 }], idempotencyKey: "unslop-tra-0",
    });
    const retry = await returnOrderItems({
      orderId: checkout.order.id, returnedAmount: 100_000, refundAmount: 0,
      items: [{ productId: prod.product.id, qty: 1 }], idempotencyKey: "unslop-tra-0",
    });
    expect(retry.order.returnedItemAmount).toBe(100_000);
    expect(retry.state.products.find((p) => p.id === prod.product.id)!.qty).toBe(4);
    await stripTestRecords({ orderIds: [checkout.order.id], productIds: [prod.product.id] });
  });

  it("checkout cung 1 phieu 2 dong bi chan, khong tinh tien 2 lan", async () => {
    const created = await createRepairTicket({
      model: "TEST-UNslop-TRUNG",
      customerName: "Khach Trung",
      price: 500_000,
    });
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [
          { ticketId: created.ticket.id, qty: 1 },
          { ticketId: created.ticket.id, qty: 1 },
        ],
        method: "tien_mat",
        paidAmount: 1_000_000,
      }),
    ).rejects.toThrow(/trùng|hai lần|một lần/i);
    const state = await loadStoreState();
    expect(state.orders.some((o) => o.linkedTicketId === created.ticket.id)).toBe(false);
    await stripTestRecords({ ticketIds: [created.ticket.id] });
  });

  it("tra hang 2 dong cung mon vuot so mua bi chan", async () => {
    const prod = await upsertProduct({ name: "TEST-UNslop-TRA2", kind: "phu_kien", cost: 50_000, price: 100_000, qty: 5 });
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 100_000,
    });
    await expect(
      returnOrderItems({
        orderId: checkout.order.id,
        returnedAmount: 100_000,
        refundAmount: 0,
        items: [
          { productId: prod.product.id, qty: 1 },
          { productId: prod.product.id, qty: 1 },
        ],
      }),
    ).rejects.toThrow(/vượt/);
    const state = await loadStoreState();
    expect(state.products.find((p) => p.id === prod.product.id)!.qty).toBe(4);
    await stripTestRecords({ orderIds: [checkout.order.id], productIds: [prod.product.id] });
  });
});

describe("ra unslop ho loi phu", () => {
  it("khong xoa tay dong quy mang idemKey event du thieu orderId", async () => {
    const state = await loadStoreState();
    state.cash.push({
      id: "cash_unslop_event", kind: "thu", amount: 123_000, method: "tien_mat",
      note: "Thu don (du lieu cu)", date: "2026-12-01", idemKey: "pe:pe_unslop",
      createdAt: Date.now(),
    });
    await expect(deleteManualCashEntry("cash_unslop_event")).rejects.toThrow(/gắn với đơn hàng hoặc phiếu/);
    await stripTestRecords({ cashIds: ["cash_unslop_event"] });
  });

  it("doi tai khoan xoa cache dataset truoc khi mo khoa", () => {
    const gate = readFileSync(join(process.cwd(), "components/internal-auth-gate.tsx"), "utf8");
    const provider = readFileSync(join(process.cwd(), "lib/store-provider.tsx"), "utf8");
    expect(provider).toContain("clearState");
    // submitPin + submitLogin đều xóa cache dataset của tài khoản trước.
    expect(gate.match(/clearState\(\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });
});

// Checker NO-GO 18/12 vòng 2: 3 lỗi chặn còn lại.
describe("ra unslop checker nogo vong 2", () => {
  async function ticketPartCuKhongId(tag: string) {
    const created = await createRepairTicket({
      model: `TEST-UNslop-${tag}`,
      customerName: `Khach ${tag}`,
      parts: [{ name: "Man hinh ngoai", cost: 400_000, sale: 700_000, productId: null, src: "ngoai" }],
      laborFee: 0,
    });
    const state = await loadStoreState();
    const raw = state.tickets.find((t) => t.id === created.ticket.id)!;
    raw.parts = raw.parts.map((p) => ({ ...p, id: undefined }));
    raw.machines = undefined;
    return created.ticket.id;
  }

  it("SALES doi gia khach part cu khong id khong xoa von", async () => {
    const ticketId = await ticketPartCuKhongId("VONGIA");
    const updated = await updateRepairTicket({
      ticketId,
      parts: [{ name: "Man hinh ngoai", cost: 0, sale: 750_000, productId: null, src: "ngoai" }],
      actorRole: "SALES",
    });
    expect(updated.ticket.parts[0].sale).toBe(750_000);
    expect(updated.ticket.parts[0].cost).toBe(400_000);
    expect(updated.ticket.costTotal).toBe(400_000);
    await stripTestRecords({ ticketIds: [ticketId] });
  });

  it("SALES doi ten part cu khong id khong xoa von", async () => {
    const ticketId = await ticketPartCuKhongId("VONTEN");
    const updated = await updateRepairTicket({
      ticketId,
      parts: [{ name: "Man hinh OLED ngoai", cost: 0, sale: 700_000, productId: null, src: "ngoai" }],
      actorRole: "SALES",
    });
    expect(updated.ticket.parts[0].name).toBe("Man hinh OLED ngoai");
    expect(updated.ticket.parts[0].cost).toBe(400_000);
    expect(updated.ticket.costTotal).toBe(400_000);
    await stripTestRecords({ ticketIds: [ticketId] });
  });

  it("SALES doi ca ten lan gia part cu khong id khong xoa von", async () => {
    const ticketId = await ticketPartCuKhongId("VONCA2");
    const updated = await updateRepairTicket({
      ticketId,
      parts: [{ name: "Man hinh OLED ngoai", cost: 0, sale: 750_000, productId: null, src: "ngoai" }],
      actorRole: "SALES",
    });
    expect(updated.ticket.parts[0].cost).toBe(400_000);
    expect(updated.ticket.costTotal).toBe(400_000);
    await stripTestRecords({ ticketIds: [ticketId] });
  });

  it("SALES them part moi khong cuop von part cu, part moi von 0", async () => {
    const ticketId = await ticketPartCuKhongId("VONMOI");
    const updated = await updateRepairTicket({
      ticketId,
      parts: [
        { name: "Man hinh ngoai", cost: 0, sale: 700_000, productId: null, src: "ngoai" },
        { name: "Cap ngoai moi", cost: 0, sale: 100_000, productId: null, src: "ngoai" },
      ],
      actorRole: "SALES",
    });
    expect(updated.ticket.parts.map((p) => p.cost)).toEqual([400_000, 0]);
    expect(updated.ticket.costTotal).toBe(400_000);
    await stripTestRecords({ ticketIds: [ticketId] });
  });

  it("tra hang A(0d) -> B(0d) -> retry A khong nhan doi", async () => {
    const prod = await upsertProduct({ name: "TEST-UNslop-TRAAB", kind: "phu_kien", cost: 50_000, price: 100_000, qty: 5 });
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 3 }],
      method: "tien_mat",
      paidAmount: 300_000,
    });
    const tra = (key: string) =>
      returnOrderItems({
        orderId: checkout.order.id, returnedAmount: 100_000, refundAmount: 0,
        items: [{ productId: prod.product.id, qty: 1 }], idempotencyKey: key,
      });
    await tra("unslop-tra-A");
    await tra("unslop-tra-B");
    const retryA = await tra("unslop-tra-A");
    expect(retryA.order.returnedItemAmount).toBe(200_000);
    expect(retryA.order.returnedItems).toEqual([{ productId: prod.product.id, qty: 2 }]);
    expect(retryA.state.products.find((p) => p.id === prod.product.id)!.qty).toBe(4);
    await stripTestRecords({ orderIds: [checkout.order.id], productIds: [prod.product.id] });
  });

  it("clearState xoa that gia tri cache getState (dataset ADMIN khong o lai)", async () => {
    // Chạy đúng method clearState ghi trong store-provider lên tRPC utils +
    // QueryClient THẬT của repo, assert GIÁ TRỊ cache sau khi xóa.
    // setData(undefined, undefined) là no-op (dataset ADMIN còn nguyên) —
    // test này FAIL với code đó, PASS khi reset/remove thật.
    const provider = readFileSync(join(process.cwd(), "lib/store-provider.tsx"), "utf8");
    const body = provider.match(/const clearState = useCallback\(\(\) => \{([\s\S]*?)\}, \[/)?.[1] ?? "";
    const call = body.match(/utils\.tiemmay\.getState\.(\w+)\(([^)]*)\)/);
    expect(call, `clearState body: ${body}`).not.toBeNull();
    const [, method, args] = call!;

    const queryClient = new QueryClient();
    const utils = createTRPCQueryUtils({
      queryClient,
      client: {} as never,
    }) as unknown as {
      tiemmay: { getState: Record<string, (...a: unknown[]) => unknown> };
    };
    const adminDataset = { tickets: [{ id: "t1", costTotal: 400_000, parts: [{ cost: 400_000 }] }] };
    utils.tiemmay.getState.setData(undefined, adminDataset);
    expect(utils.tiemmay.getState.getData(undefined)).toEqual(adminDataset);

    const argv = args.trim() === "" ? [] : args.split(",").map((a) => (a.trim() === "undefined" ? undefined : a.trim()));
    await utils.tiemmay.getState[method](...argv);

    expect(utils.tiemmay.getState.getData(undefined)).toBeUndefined();
    expect(queryClient.getQueryData([["tiemmay", "getState"], { type: "query" }])).toBeUndefined();
  });
});
