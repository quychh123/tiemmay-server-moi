// Thanh toán phiếu tiếp nhận — 10 ca bắt buộc theo spec anh gửi 13/12
// (PROMPT_MUSE_AI___THANH_TO_N_PHI_U_TI_P_NH_N_S_A_CH_2_8zud.md).
// Dữ liệu GIẢ (model TEST-TTP-*), dọn bằng stripTestRecords cuối mỗi ca.
// Các ca chạy trên hàm store trực tiếp (đường server); đường provider/modal
// (key sinh lúc mở modal, 1 key cho 2 nhánh checkout/updateTicketStatus)
// kiểm bằng probe Chrome trên dist mới (xem BAO-CAO-BUILDER).
import { describe, expect, it } from "vitest";
import {
  addOrderPayment,
  addTicketPayment,
  checkoutOrder,
  createRepairTicket,
  loadStoreState,
  updateRepairTicketStatus,
  upsertProduct,
  __setSaveStoreStateTestHook,
} from "../server/tiemmay-store";
import {
  buildJournalEntries,
  paymentEventSource,
  splitTicketPaidBefore,
  summarizeTicketPayment,
  ticketMachines,
  ticketMachineTotals,
} from "../shared/money-engine";
import { stripTestRecords } from "./strip-test-records";

async function mkTicket(model: string, price: number, extra: Record<string, unknown> = {}) {
  const created = await createRepairTicket({ model, price, ...extra });
  return created.ticket;
}

function cashThuForTicket(state: Awaited<ReturnType<typeof loadStoreState>>, ticketId: string) {
  return state.cash.filter((c) => c.ticketId === ticketId && c.kind === "thu");
}

describe("thanh-toan-phieu-1312 — 10 ca spec", () => {
  it("Ca 1 — cong_no 0đ: trả máy không sinh dòng thu, không sinh event; đơn nợ tạo đúng", async () => {
    const t = await mkTicket("TEST-TTP-01", 4_500_000);
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: t.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
      dueDate: "2026-12-20",
      idempotencyKey: "ttp-01-key",
    });
    const res = { ...checkout, ticket: checkout.state.tickets.find((x) => x.id === t.id)! };
    expect(res.ticket.status).toBe("da_tra");
    // Key lần trả máy được ghi (phủ cả cong_no 0đ không sinh event).
    expect(res.ticket.returnIdemKey).toBe("ttp-01-key");
    expect(typeof res.ticket.returnIdemAt).toBe("number");
    const state = res.state;
    expect(cashThuForTicket(state, t.id)).toHaveLength(0);
    expect(res.ticket.paymentEvents ?? []).toHaveLength(0);
    // Ghi nợ: paymentModel debt + giữ ngày hẹn, còn nợ đủ 4,5M.
    expect(res.ticket.paymentModel).toBe("debt");
    expect(res.ticket.dueDate).toBe("2026-12-20");
    expect(summarizeTicketPayment(res.ticket, state.orders, state.cash).balanceDue).toBe(4_500_000);
    // Don no tao dung o checkout gio: partial 4,5M, hen 2026-12-20.
    expect(res.order.status).toBe("partial");
    expect(res.order.total).toBe(4_500_000);
    expect(res.order.dueDate).toBe("2026-12-20");
    expect(state.orders.some((o) => o.linkedTicketId === t.id)).toBe(true);
    await stripTestRecords({ ticketIds: [t.id], orderIds: [res.order.id] });
  });

  it("Ca 2 — thu đủ tiền mặt lúc trả máy (đường checkout): 1 dòng thu + 1 event đủ 8 trường, nguồn repair_ticket", async () => {
    const t = await mkTicket("TEST-TTP-02", 4_500_000);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: t.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 4_500_000,
      idempotencyKey: "ttp-02-key",
      operator: "hq6393",
    });
    expect(res.order.status).toBe("paid");
    expect(res.order.linkedTicketId).toBe(t.id);
    expect(res.order.checkoutIdemKey).toBe("ttp-02-key");
    const state = res.state;
    const ticket = state.tickets.find((x) => x.id === t.id)!;
    expect(ticket.status).toBe("da_tra");
    // Checkout cũng là 1 lần trả máy: key ghi lên phiếu để retry cùng key
    // qua updateTicketStatus nhận ra (phủ cả checkout 0đ không sinh event).
    expect(ticket.returnIdemKey).toBe("ttp-02-key");
    expect(typeof ticket.returnIdemAt).toBe("number");
    // Đúng 1 dòng thu gắn đơn, đúng 1 event trên đơn.
    const rows = state.cash.filter((c) => c.orderId === res.order.id && c.kind === "thu");
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(4_500_000);
    expect(res.order.paymentEvents).toHaveLength(1);
    const ev = res.order.paymentEvents![0];
    // 8 trường: paymentId, sourceType, ticketId, amount, paymentMethod,
    // timestamp, operator, idemKey.
    expect(ev.paymentId).toBe(rows[0].orderPaymentId);
    expect(ev.sourceType).toBe("repair_ticket");
    expect(ev.ticketId).toBe(t.id);
    expect(ev.amount).toBe(4_500_000);
    expect(ev.paymentMethod).toBe("tien_mat");
    expect(ev.operator).toBe("hq6393");
    expect(ev.idemKey).toBe("ttp-02-key");
    expect(ev.timestamp).toBeGreaterThan(0);
    expect(rows[0].idemKey).toBe(`pe:${ev.paymentId}`);
    // Tiền: đã thu đủ, không lệch.
    expect(summarizeTicketPayment(ticket, state.orders, state.cash).balanceDue).toBe(0);
    // Journal không đếm trùng: tổng thu từ phiếu/đơn = 4,5M đúng 1 lần.
    const entries = buildJournalEntries(state.orders, state.tickets, state.cash);
    const ticketEntries = entries.filter((e) => e.sourceId === t.id || e.sourceId === res.order.id);
    expect(ticketEntries.reduce((s, e) => s + e.thu, 0)).toBe(4_500_000);
    await stripTestRecords({ ticketIds: [t.id], orderIds: [res.order.id] });
  });

  it("Ca 3 — thu đủ chuyển khoản lúc trả máy: event + dòng thu đúng phương thức", async () => {
    const t = await mkTicket("TEST-TTP-03", 4_500_000);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: t.id, qty: 1 }],
      method: "chuyen_khoan",
      paidAmount: 4_500_000,
      idempotencyKey: "ttp-03-key",
      operator: "hq6393",
    });
    expect(res.order.status).toBe("paid");
    const state = res.state;
    const rows = state.cash.filter((c) => c.orderId === res.order.id && c.kind === "thu");
    expect(rows).toHaveLength(1);
    expect(rows[0].method).toBe("chuyen_khoan");
    const ev = res.order.paymentEvents![0];
    expect(ev.paymentMethod).toBe("chuyen_khoan");
    expect(ev.sourceType).toBe("repair_ticket");
    expect(ev.ticketId).toBe(t.id);
    expect(ev.operator).toBe("hq6393");
    const ticket = state.tickets.find((x) => x.id === t.id)!;
    expect(summarizeTicketPayment(ticket, state.orders, state.cash).balanceDue).toBe(0);
    await stripTestRecords({ ticketIds: [t.id], orderIds: [res.order.id] });
  });

  it("Ca 4 — trả trước 2M + 1,5M lúc trả máy: đã thu 3,5M, còn nợ 1M, sổ quỹ chỉ +1,5M", async () => {
    const t = await mkTicket("TEST-TTP-04", 4_500_000);
    await addTicketPayment({ ticketId: t.id, amount: 2_000_000, method: "tien_mat", idempotencyKey: "ttp-04-pre" });
    const before = await loadStoreState();
    expect(cashThuForTicket(before, t.id)).toHaveLength(1);
    expect(cashThuForTicket(before, t.id)[0].amount).toBe(2_000_000);
    // Trả trước là event nguồn repair_ticket trên phiếu.
    const preTicket = before.tickets.find((x) => x.id === t.id)!;
    expect(preTicket.paymentEvents).toHaveLength(1);
    expect(preTicket.paymentEvents![0].sourceType).toBe("repair_ticket");
    // Tách tiền trước lần trả máy: toàn bộ 2M là trả trước.
    expect(splitTicketPaidBefore(preTicket, before.orders, before.cash)).toEqual({ prepay: 2_000_000, priorAfterReturn: 0 });
    // Tra may thu them 1,5M qua gio checkout.
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: t.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 1_500_000,
      dueDate: "2026-12-20",
      idempotencyKey: "ttp-04-ret",
    });
    const state = res.state;
    const ticket = state.tickets.find((x) => x.id === t.id)!;
    expect(ticket.status).toBe("da_tra");
    const sum = summarizeTicketPayment(ticket, state.orders, state.cash);
    expect(sum.paidTotal).toBe(3_500_000);
    expect(sum.balanceDue).toBe(1_000_000);
    // So quy: tra truoc 2M gan phieu + 1,5M gan don checkout = 3,5M.
    const rows = cashThuForTicket(state, t.id);
    expect(rows).toHaveLength(1);
    const orderRows = state.cash.filter((c) => c.orderId === res.order.id && c.kind === "thu");
    expect(orderRows).toHaveLength(1);
    expect(rows[0].amount + orderRows[0].amount).toBe(3_500_000);
    expect(ticket.paymentEvents).toHaveLength(1);
    expect(res.order.paymentEvents).toHaveLength(1);
    await stripTestRecords({ ticketIds: [t.id], orderIds: [res.order.id] });
  });

  it("Ca 5 — thu nốt 1M ở Đơn hàng: đơn paid, phiếu hết nợ, tổng thu 4,5M", async () => {
    const t = await mkTicket("TEST-TTP-05", 4_500_000);
    const first = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: t.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 3_500_000,
      dueDate: "2026-12-20",
      idempotencyKey: "ttp-05-key",
    });
    expect(first.order.status).toBe("partial");
    // Thu nốt ở Đơn hàng (đường thu đúng khi phiếu đã có đơn partial).
    const paid = await addOrderPayment({ orderId: first.order.id, amount: 1_000_000, method: "tien_mat" });
    expect(paid.state.orders.find((o) => o.id === first.order.id)?.status).toBe("paid");
    const state = paid.state;
    const ticket = state.tickets.find((x) => x.id === t.id)!;
    const sum = summarizeTicketPayment(ticket, state.orders, state.cash);
    expect(sum.paidTotal).toBe(4_500_000);
    expect(sum.balanceDue).toBe(0);
    expect(state.cash.filter((c) => c.orderId === first.order.id && c.kind === "thu")).toHaveLength(2);
    await stripTestRecords({ ticketIds: [t.id], orderIds: [first.order.id] });
  });

  it("Ca 6 — bấm 2 lần (idempotent): checkout cùng key 1 đơn, key khác 409, thu phiếu cùng key 1 dòng, trả máy cùng key không nhân đôi", async () => {
    // (a) checkout cùng key → trả lại đơn cũ, không tạo đơn mới.
    const tA = await mkTicket("TEST-TTP-06A", 900_000);
    const first = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: tA.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 300_000,
      dueDate: "2026-12-20",
      idempotencyKey: "ttp-06a-key",
    });
    const replay = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: tA.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 300_000,
      idempotencyKey: "ttp-06a-key",
    });
    expect(replay.order.id).toBe(first.order.id);
    const midA = await loadStoreState();
    expect(midA.orders.filter((o) => o.linkedTicketId === tA.id)).toHaveLength(1);
    // (b) key khác → 409, vẫn chỉ 1 đơn, tiền không đổi.
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: tA.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 600_000,
        idempotencyKey: "ttp-06a-key-2",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    const midA2 = await loadStoreState();
    expect(midA2.orders.filter((o) => o.linkedTicketId === tA.id)).toHaveLength(1);
    expect(midA2.cash.filter((c) => c.orderId === first.order.id && c.kind === "thu")).toHaveLength(1);
    await stripTestRecords({ ticketIds: [tA.id], orderIds: [first.order.id] });

    // (c) addTicketPayment cùng key → 1 dòng thu, 1 event (kể cả retry thu đủ).
    const tC = await mkTicket("TEST-TTP-06C", 1_000_000);
    await addTicketPayment({ ticketId: tC.id, amount: 500_000, method: "tien_mat", idempotencyKey: "ttp-06c-key" });
    await addTicketPayment({ ticketId: tC.id, amount: 500_000, method: "tien_mat", idempotencyKey: "ttp-06c-key" });
    const midC = await loadStoreState();
    expect(cashThuForTicket(midC, tC.id)).toHaveLength(1);
    expect(midC.tickets.find((x) => x.id === tC.id)?.paymentEvents).toHaveLength(1);
    // Retry thu ĐỦ lần đầu: dư nợ đã = 500k, retry 500k cùng key không bị
    // chặn oan (dedup kiểm trước chặn thu vượt).
    await addTicketPayment({ ticketId: tC.id, amount: 500_000, method: "tien_mat", idempotencyKey: "ttp-06c-key-2" });
    const midC2 = await loadStoreState();
    expect(cashThuForTicket(midC2, tC.id)).toHaveLength(2);
    await addTicketPayment({ ticketId: tC.id, amount: 500_000, method: "tien_mat", idempotencyKey: "ttp-06c-key-2" });
    const midC3 = await loadStoreState();
    expect(cashThuForTicket(midC3, tC.id)).toHaveLength(2);
    expect(midC3.tickets.find((x) => x.id === tC.id)?.paymentEvents).toHaveLength(2);
    await stripTestRecords({ ticketIds: [tC.id] });

    // (d) checkout tra may cung key -> khong event/dong thu/kho moi.
    const pin = await upsertProduct({ name: "TEST-TTP-06D-PIN", kind: "pin", cost: 300_000, price: 500_000, qty: 2 });
    const tD = await mkTicket("TEST-TTP-06D", 1_000_000, {
      parts: [{ name: "Pin", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" }],
    });
    const ret1 = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: tD.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 1_000_000,
      idempotencyKey: "ttp-06d-key",
    });
    expect(ret1.state.tickets.find((x) => x.id === tD.id)?.status).toBe("da_tra");
    expect(ret1.order.paymentEvents).toHaveLength(1);
    expect(ret1.state.cash.filter((c) => c.orderId === ret1.order.id && c.kind === "thu")).toHaveLength(1);
    expect(ret1.state.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    const ret2 = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: tD.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 1_000_000,
      idempotencyKey: "ttp-06d-key",
    });
    expect(ret2.order.id).toBe(ret1.order.id);
    expect(ret2.order.paymentEvents).toHaveLength(1);
    expect(ret2.state.cash.filter((c) => c.orderId === ret1.order.id && c.kind === "thu")).toHaveLength(1);
    expect(ret2.state.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    expect(ret2.state.tickets.find((x) => x.id === tD.id)?.status).toBe("da_tra");
    await stripTestRecords({ ticketIds: [tD.id], orderIds: [ret1.order.id], productIds: [pin.product.id] });
  });

  it("Ca 7 — phiếu 2 máy: tổng từng máy đúng, trả máy trừ kho đúng từng máy 1 lần", async () => {
    const pin = await upsertProduct({ name: "TEST-TTP-07-PIN", kind: "pin", cost: 300_000, price: 500_000, qty: 3 });
    const screen = await upsertProduct({ name: "TEST-TTP-07-SCREEN", kind: "linh_kien", cost: 400_000, price: 700_000, qty: 3 });
    const created = await createRepairTicket({
      model: "TEST-TTP-07",
      customerName: "Khách TEST 07",
      customerPhone: "0900000007",
      machines: [
        {
          model: "iPhone 13",
          parts: [{ name: "Pin", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" }],
          laborFee: 200_000,
        },
        {
          model: "iPhone 12",
          parts: [{ name: "Màn", cost: 400_000, sale: 700_000, productId: screen.product.id, src: "kho" }],
          laborFee: 100_000,
        },
      ],
    });
    const t = created.ticket;
    // Tổng từng máy: máy 1 = 500k + 200k, máy 2 = 700k + 100k.
    const machines = ticketMachines(t);
    expect(machines).toHaveLength(2);
    expect(ticketMachineTotals(machines[0]).total).toBe(700_000);
    expect(ticketMachineTotals(machines[1]).total).toBe(800_000);
    expect(summarizeTicketPayment(t, created.state.orders, created.state.cash).totalDue).toBe(1_500_000);
    // Trả máy thu đủ qua checkout: mỗi kho trừ đúng 1.
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: t.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 1_500_000,
      idempotencyKey: "ttp-07-key",
    });
    expect(res.state.products.find((p) => p.id === pin.product.id)?.qty).toBe(2);
    expect(res.state.products.find((p) => p.id === screen.product.id)?.qty).toBe(2);
    const ticket = res.state.tickets.find((x) => x.id === t.id)!;
    expect(ticket.status).toBe("da_tra");
    expect(summarizeTicketPayment(ticket, res.state.orders, res.state.cash).balanceDue).toBe(0);
    await stripTestRecords({
      ticketIds: [t.id],
      orderIds: [res.order.id],
      productIds: [pin.product.id, screen.product.id],
    });
  });

  it("Ca 8 — lỗi giữa chừng (DB ghi lỗi): không nửa vời, retry cùng key thành công không nhân đôi", async () => {
    // (a) checkout lỗi giữa chừng → chưa có đơn, chưa có dòng thu.
    const tA = await mkTicket("TEST-TTP-08A", 1_000_000);
    __setSaveStoreStateTestHook(async () => {
      throw new Error("simulated DB write failure");
    });
    try {
      await expect(
        checkoutOrder({
      customerName: "Khách mẫu",
          items: [{ ticketId: tA.id, qty: 1 }],
          method: "tien_mat",
          paidAmount: 1_000_000,
          idempotencyKey: "ttp-08a-key",
        }),
      ).rejects.toThrow("simulated DB write failure");
    } finally {
      __setSaveStoreStateTestHook(null);
    }
    const afterFailA = await loadStoreState();
    expect(afterFailA.orders.some((o) => o.linkedTicketId === tA.id)).toBe(false);
    expect(afterFailA.tickets.find((x) => x.id === tA.id)?.status).not.toBe("da_tra");
    expect(cashThuForTicket(afterFailA, tA.id)).toHaveLength(0);
    // Retry cùng key → thành công, đúng 1 đơn.
    const retryA = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: tA.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 1_000_000,
      idempotencyKey: "ttp-08a-key",
    });
    expect(retryA.order.linkedTicketId).toBe(tA.id);
    const afterRetryA = await loadStoreState();
    expect(afterRetryA.orders.filter((o) => o.linkedTicketId === tA.id)).toHaveLength(1);
    await stripTestRecords({ ticketIds: [tA.id], orderIds: [retryA.order.id] });

    // (b) trả máy lỗi giữa chừng → phiếu chưa trả, chưa có tiền/kho.
    const pin = await upsertProduct({ name: "TEST-TTP-08B-PIN", kind: "pin", cost: 300_000, price: 500_000, qty: 2 });
    const tB = await mkTicket("TEST-TTP-08B", 1_000_000, {
      parts: [{ name: "Pin", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" }],
    });
    __setSaveStoreStateTestHook(async () => {
      throw new Error("simulated DB write failure");
    });
    try {
      await expect(
        checkoutOrder({
      customerName: "Khách mẫu",
          items: [{ ticketId: tB.id, qty: 1 }],
          method: "tien_mat",
          paidAmount: 1_000_000,
          idempotencyKey: "ttp-08b-key",
        }),
      ).rejects.toThrow("simulated DB write failure");
    } finally {
      __setSaveStoreStateTestHook(null);
    }
    const afterFailB = await loadStoreState();
    expect(afterFailB.tickets.find((x) => x.id === tB.id)?.status).not.toBe("da_tra");
    expect(cashThuForTicket(afterFailB, tB.id)).toHaveLength(0);
    expect(afterFailB.products.find((p) => p.id === pin.product.id)?.qty).toBe(2);
    const retryB = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: tB.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 1_000_000,
      idempotencyKey: "ttp-08b-key",
    });
    expect(retryB.state.tickets.find((x) => x.id === tB.id)?.status).toBe("da_tra");
    expect(retryB.order.paymentEvents).toHaveLength(1);
    expect(retryB.state.cash.filter((c) => c.orderId === retryB.order.id && c.kind === "thu")).toHaveLength(1);
    expect(retryB.state.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    await stripTestRecords({ ticketIds: [tB.id], orderIds: [retryB.order.id], productIds: [pin.product.id] });

    // (c) thu phiếu lỗi giữa chừng → chưa có dòng thu; retry cùng key 1 dòng.
    const tC = await mkTicket("TEST-TTP-08C", 1_000_000);
    __setSaveStoreStateTestHook(async () => {
      throw new Error("simulated DB write failure");
    });
    try {
      await expect(
        addTicketPayment({ ticketId: tC.id, amount: 400_000, method: "tien_mat", idempotencyKey: "ttp-08c-key" }),
      ).rejects.toThrow("simulated DB write failure");
    } finally {
      __setSaveStoreStateTestHook(null);
    }
    const afterFailC = await loadStoreState();
    expect(cashThuForTicket(afterFailC, tC.id)).toHaveLength(0);
    await addTicketPayment({ ticketId: tC.id, amount: 400_000, method: "tien_mat", idempotencyKey: "ttp-08c-key" });
    const afterRetryC = await loadStoreState();
    expect(cashThuForTicket(afterRetryC, tC.id)).toHaveLength(1);
    expect(afterRetryC.cash.filter((c) => c.ticketId === tC.id && c.kind === "thu")[0].amount).toBe(400_000);
    await stripTestRecords({ ticketIds: [tC.id] });
  });

  it("Ca 9 — phụ kiện/dịch vụ không được nợ: thu thiếu bị server chặn (cả đường API trực tiếp)", async () => {
    const acc = await upsertProduct({ name: "TEST-TTP-09-ACC", kind: "phu_kien", cost: 80_000, price: 180_000, qty: 5 });
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ productId: acc.product.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 100_000,
      }),
    ).rejects.toThrow("Phụ kiện/dịch vụ phải thanh toán đủ");
    const svc = await upsertProduct({ name: "TEST-TTP-09-SVC", kind: "dich_vu", cost: 0, price: 200_000, qty: 0 });
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ productId: svc.product.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 100_000,
      }),
    ).rejects.toThrow("Phụ kiện/dịch vụ phải thanh toán đủ");
    // Đối chứng: trả đủ thì được.
    const ok = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: acc.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 180_000,
    });
    expect(ok.order.status).toBe("paid");
    expect(ok.state.products.find((p) => p.id === acc.product.id)?.qty).toBe(4);
    await stripTestRecords({ orderIds: [ok.order.id], productIds: [acc.product.id, svc.product.id] });
  });

  it("Ca 10 — phiếu đã trả máy bấm lại: không thu trùng, không trừ kho; thu tiếp chỉ qua addTicketPayment/addOrderPayment", async () => {
    const pin = await upsertProduct({ name: "TEST-TTP-10-PIN", kind: "pin", cost: 300_000, price: 500_000, qty: 2 });
    const t = await mkTicket("TEST-TTP-10", 1_000_000, {
      parts: [{ name: "Pin", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" }],
    });
    // Trả máy ghi nợ (đường checkout 0đ như provider làm cho cong_no):
    // kho trừ 1 lần, không dòng thu, đơn nợ partial tạo.
    const ret = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: t.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
      idempotencyKey: "ttp-10-key",
    });
    const retTicket = ret.state.tickets.find((x) => x.id === t.id)!;
    expect(retTicket.status).toBe("da_tra");
    expect(cashThuForTicket(ret.state, t.id)).toHaveLength(0);
    expect(ret.state.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    const debtOrder = ret.order;
    expect(debtOrder.status).toBe("partial");
    // Bấm trả máy LẠI (key khác lẫn key cũ): không dòng thu, không trừ kho thêm.
    const again1 = await updateRepairTicketStatus({
      ticketId: t.id,
      status: "da_tra",
      paymentIntent: "tien_mat",
      paidAmount: 500_000,
      idempotencyKey: "ttp-10-key-again",
    });
    expect(again1.ticket.status).toBe("da_tra");
    expect(cashThuForTicket(again1.state, t.id)).toHaveLength(0);
    expect(again1.state.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    const again2 = await updateRepairTicketStatus({
      ticketId: t.id,
      status: "da_tra",
      paymentIntent: "tien_mat",
      paidAmount: 500_000,
      idempotencyKey: "ttp-10-key",
    });
    expect(cashThuForTicket(again2.state, t.id)).toHaveLength(0);
    expect(again2.state.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    // Thu tiếp phải qua đơn link (đơn partial): addTicketPayment bị chặn.
    await expect(
      addTicketPayment({ ticketId: t.id, amount: 500_000, method: "tien_mat" }),
    ).rejects.toThrow("Đơn hàng");
    // Thu nốt ở Đơn hàng: đơn paid, phiếu hết nợ.
    const paid = await addOrderPayment({ orderId: debtOrder.id, amount: 1_000_000, method: "tien_mat" });
    expect(paid.state.orders.find((o) => o.id === debtOrder.id)?.status).toBe("paid");
    const ticket = paid.state.tickets.find((x) => x.id === t.id)!;
    expect(summarizeTicketPayment(ticket, paid.state.orders, paid.state.cash).balanceDue).toBe(0);
    // Kho vẫn chỉ trừ 1 lần suốt quá trình.
    expect(paid.state.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    await stripTestRecords({ ticketIds: [t.id], orderIds: [debtOrder.id], productIds: [pin.product.id] });
  });

  it("phụ — chặn thu vượt + thu âm rõ ràng (V4): server lỗi câu tiếng Việt, không kẹp lặng", async () => {
    const t = await mkTicket("TEST-TTP-V4", 1_000_000);
    // checkout: thu vượt tổng.
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: t.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 1_500_000,
      }),
    ).rejects.toThrow("không hợp lệ");
    // checkout: thu âm.
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: t.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: -100_000,
      }),
    ).rejects.toThrow("không hợp lệ");
    // Tra may qua gio: thu vuot so con thieu (con 600k, thu 700k) bi chan.
    await addTicketPayment({ ticketId: t.id, amount: 400_000, method: "tien_mat" });
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: t.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 700_000,
      }),
    ).rejects.toThrow("không hợp lệ");
    // Không có dòng thu thừa nào được ghi.
    const state = await loadStoreState();
    expect(cashThuForTicket(state, t.id)).toHaveLength(1);
    expect(state.tickets.find((x) => x.id === t.id)?.status).not.toBe("da_tra");
    await stripTestRecords({ ticketIds: [t.id] });
  });

  it("phụ — nguồn event suy đúng cho event cũ (paymentEventSource) + nhãn sổ quỹ", async () => {
    // Event mới ghi tường minh nguồn; event cũ (không sourceType) suy theo ticketId.
    expect(paymentEventSource({ sourceType: "repair_ticket", ticketId: "t1" })).toBe("repair_ticket");
    expect(paymentEventSource({ sourceType: "cart" })).toBe("cart");
    expect(paymentEventSource({ ticketId: "t1" })).toBe("repair_ticket");
    expect(paymentEventSource({})).toBe("cart");
    // Sổ quỹ: dòng thu phiếu có sourceType ticket → nhãn "Phiếu sửa chữa"
    // (kiểm ở tầng journal: entry nguồn ticket).
    const t = await mkTicket("TEST-TTP-V6", 1_000_000);
    await addTicketPayment({ ticketId: t.id, amount: 400_000, method: "tien_mat", idempotencyKey: "ttp-v6-key" });
    const state = await loadStoreState();
    const entries = buildJournalEntries(state.orders, state.tickets, state.cash);
    const ticketEntry = entries.find((e) => e.sourceId === t.id);
    expect(ticketEntry?.sourceType).toBe("ticket");
    expect(ticketEntry?.thu).toBe(400_000);
    await stripTestRecords({ ticketIds: [t.id] });
  });
});
