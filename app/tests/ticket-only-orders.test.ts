import { describe, expect, it } from "vitest";
import {
  buildTicketOnlyOrderRows,
  type CashEntry,
  type Order,
  type RepairTicket,
} from "../shared/money-engine";

function ticket(over: Partial<RepairTicket> & { id: string }): RepairTicket {
  return {
    date: "2026-12-07",
    createdAt: Date.parse("2026-12-07T10:00:00+07:00"),
    status: "da_tra",
    model: "iPhone 12",
    imei: "",
    color: "",
    customerName: "Khach test",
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
    price: 1_700_000,
    warrantyMonths: 0,
    warrantyTest7: false,
    warrantyUntil: null,
    returnDate: "2026-12-07",
    paidAt: "2026-12-07",
    dueDate: null,
    method: "tien_mat",
    paymentModel: null,
    linkedOrderId: null,
    payOrderId: null,
    cashId: null,
    rev: 1,
    ...over,
  };
}

function cashRow(over: Partial<CashEntry> & { id: string }): CashEntry {
  return {
    kind: "thu",
    amount: 0,
    method: "tien_mat",
    note: "",
    date: "2026-12-07",
    createdAt: Date.now(),
    ...over,
  };
}

function order(over: Partial<Order> & { id: string }): Order {
  return {
    ref: "DH-TEST",
    date: "2026-12-07",
    createdAt: Date.now(),
    customerName: "Khach test",
    customerPhone: "",
    items: [],
    total: 0,
    method: "tien_mat",
    note: "",
    warrantyMonths: 0,
    touchWarranty: false,
    cashId: null,
    linkedTicketId: null,
    status: "paid",
    rev: 1,
    ...over,
  };
}

describe("buildTicketOnlyOrderRows — don tu phieu hien trong Don hang", () => {
  it("phieu Nhung: da tra, thu du 1.700.000 qua 2 dong thu gan phieu, khong don -> 1 dong paid", () => {
    const t = ticket({ id: "tk_544952db60c3", customerName: "Be nhung", price: 1_700_000 });
    const cash = [
      cashRow({ id: "cash1", amount: 1_500_000, ticketId: t.id, ticketPaymentId: "tp1" }),
      cashRow({ id: "cash2", amount: 200_000, ticketId: t.id, ticketPaymentId: "tp2" }),
    ];
    const rows = buildTicketOnlyOrderRows([], [t], cash);
    expect(rows).toHaveLength(1);
    expect(rows[0].ticketId).toBe(t.id);
    expect(rows[0].status).toBe("paid");
    expect(rows[0].total).toBe(1_700_000);
    expect(rows[0].paidTotal).toBe(1_700_000);
    expect(rows[0].balanceDue).toBe(0);
    expect(rows[0].refundAmount).toBe(0);
  });

  it("phieu Ron: da tra theo cong no, chua thu dong nao -> 1 dong partial, con no du", () => {
    const t = ticket({
      id: "tk_ron",
      customerName: "Ron",
      price: 1_500_000,
      paymentModel: "debt",
      paidAt: null,
    });
    const rows = buildTicketOnlyOrderRows([], [t], []);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("partial");
    expect(rows[0].paidTotal).toBe(0);
    expect(rows[0].balanceDue).toBe(1_500_000);
  });

  it("phieu tra du bang tra truoc roi moi tra may (T4): khong don song -> 1 dong paid", () => {
    const t = ticket({ id: "tkt_t4", price: 600_000, customerName: "TEST T4" });
    const cash = [cashRow({ id: "cash1", amount: 600_000, ticketId: t.id, ticketPaymentId: "tp1" })];
    const rows = buildTicketOnlyOrderRows([], [t], cash);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("paid");
    expect(rows[0].paidTotal).toBe(600_000);
  });

  it("phieu da co don song (N5b checkout) -> khong nhan doi dong", () => {
    const t = ticket({ id: "tkt_t1", price: 1_000_000, linkedOrderId: "ord1" });
    const o = order({
      id: "ord1",
      ref: "DH0122",
      total: 1_000_000,
      status: "paid",
      linkedTicketId: t.id,
      items: [{ productId: null, ticketId: t.id, sku: "SC-T1", name: "Sua chua: iPhone 12", kind: "dich_vu", price: 1_000_000, cost: 0, qty: 1, imei: "", color: "" }],
      cashId: "cash1",
    });
    const cash = [cashRow({ id: "cash1", amount: 1_000_000, orderId: o.id })];
    expect(buildTicketOnlyOrderRows([o], [t], cash)).toHaveLength(0);
  });

  it("phieu 0d da tra -> khong hien (khong co tien de hien)", () => {
    const t = ticket({ id: "tkt_zero", price: 0, paidAt: "2026-12-07" });
    expect(buildTicketOnlyOrderRows([], [t], [])).toHaveLength(0);
  });

  it("phieu chua tra ma khach tra truoc -> khong hien (don sinh luc tra may)", () => {
    const t = ticket({ id: "tkt_pre", status: "sua_xong", paidAt: null });
    const cash = [cashRow({ id: "cash1", amount: 500_000, ticketId: t.id, ticketPaymentId: "tp1" })];
    expect(buildTicketOnlyOrderRows([], [t], cash)).toHaveLength(0);
  });

  it("phieu da huy co hoan tien -> dong refunded, giu so hoan", () => {
    const t = ticket({
      id: "tkt_cancel",
      status: "cancelled",
      price: 800_000,
      refundAmount: 800_000,
      cancelledAt: Date.now(),
      cancelReason: "Nhap sai",
    });
    const cash = [
      cashRow({ id: "cash1", amount: 800_000, ticketId: t.id, ticketPaymentId: "tp1" }),
      cashRow({ id: "cash2", kind: "chi", amount: 800_000, ticketId: t.id }),
    ];
    const rows = buildTicketOnlyOrderRows([], [t], cash);
    expect(rows).toHaveLength(1);
    // V1 (đợt doi-chieu 09/12): phiếu hủy thu đủ + hoàn đủ → display "paid"
    // + tag "refunded" (như đơn DHMX), KHÔNG còn badge "Đã hoàn đủ" nữa.
    // Số tiền giữ nguyên: refundAmount + paidTotal không đổi.
    expect(rows[0].status).toBe("paid");
    expect(rows[0].storedStatus).toBe("refunded");
    expect(rows[0].lifecycleTag).toBe("refunded");
    expect(rows[0].refundAmount).toBe(800_000);
    expect(rows[0].paidTotal).toBe(800_000);
  });

  it("phieu da huy khong hoan (giua tien) -> dong cancelled", () => {
    const t = ticket({
      id: "tkt_cancel2",
      status: "cancelled",
      price: 800_000,
      refundAmount: 0,
      cancelledAt: Date.now(),
      cancelReason: "Nhap sai",
    });
    const cash = [cashRow({ id: "cash1", amount: 800_000, ticketId: t.id, ticketPaymentId: "tp1" })];
    const rows = buildTicketOnlyOrderRows([], [t], cash);
    expect(rows).toHaveLength(1);
    // V1 (đợt doi-chieu 09/12): phiếu hủy thu đủ chưa hoàn → display "paid"
    // + tag "cancelled" (như đơn hủy thu đủ), KHÔNG còn badge "Đã hủy" nữa.
    expect(rows[0].status).toBe("paid");
    expect(rows[0].storedStatus).toBe("cancelled");
    expect(rows[0].lifecycleTag).toBe("cancelled");
  });

  it("don lien ket da huy/hoan thi nha link: phieu lai hien dong rieng", () => {
    const t = ticket({ id: "tkt_void", price: 800_000, linkedOrderId: "ord9" });
    const o = order({
      id: "ord9",
      ref: "DH0009",
      total: 800_000,
      status: "cancelled",
      statusBeforeCancel: "paid",
      linkedTicketId: t.id,
      items: [{ productId: null, ticketId: t.id, sku: "SC-V", name: "Sua chua: iPhone 12", kind: "dich_vu", price: 800_000, cost: 0, qty: 1, imei: "", color: "" }],
    });
    const cash = [cashRow({ id: "cash1", amount: 800_000, ticketId: t.id, ticketPaymentId: "tp1" })];
    const rows = buildTicketOnlyOrderRows([o], [t], cash);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("paid");
  });
});
