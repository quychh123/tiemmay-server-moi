import { describe, expect, it } from "vitest";
import {
  addOrderPayment,
  addTicketPayment,
  checkoutOrder,
  createRepairTicket,
  deleteOrder,
  deleteRepairTicket,
  loadStoreState,
  updateRepairTicketStatus,
} from "../server/tiemmay-store";
import { appRouter } from "../server/routers";
import { stripTestRecords } from "./strip-test-records";
import {
  buildJournalEntries,
  buildTicketOnlyOrderRows,
  computeCashbookSummary,
  computeDashboardSummary,
  computeDebtSummary,
  groupCustomers,
  summarizeTicketPayment,
  todayYmd,
  type StoreDataset,
} from "../shared/money-engine";

// Probe thu nợ 3 màn + tổng app (08/12, anh chủ chốt): 1 lần thu nợ phải
// tự động vào Sổ quỹ + Đơn hàng + Phiếu + Dashboard + công nợ khách.
// Chạy trên store trong bộ nhớ (cùng code server thật) + router tRPC thật
// (createCaller với ctx SALES/ADMIN giả — chỉ kiểm cổng quyền, không DB).
// Mọi bản ghi test mang tiền tố TEST-3MAN và được xóa hẳn cuối mỗi test.
//
// PHẢI FAIL trên code cũ:
//  - TN-1: router SALES gọi addTicketPayment trên phiếu da_tra mồ côi bị
//    FORBIDDEN (internalAdminProcedure) — code mới mở cho SALES.
//  - TN-2: SALES nhận trả trước phiếu chưa trả máy phải bị chặn — code cũ
//    không có tham số actorRole nên cho qua (store cho phép mọi role).
// TN-3/TN-4 là hồi quy đường đúng + đường lỗi (pass cả cũ lẫn mới).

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

// Vòng 51 động hóa fixture ngày: kỳ toàn năm hiện tại
// (thu nợ hôm nay), số kỳ vọng giữ nguyên.
const PERIOD_ALL = { year: Number(todayYmd().slice(0, 4)), month: "all" as const };

interface CrossScreen {
  ticketSum: ReturnType<typeof summarizeTicketPayment>;
  ticketRow: ReturnType<typeof buildTicketOnlyOrderRows>[number] | undefined;
  journalThuForTicket: number;
  journalThuForOrder: number;
  dashboardRevenue: number;
  dashboardDebt: number;
  cashbookThu: number;
  cashbookDebt: number;
  customerDebt: number;
  customerPaid: number;
}

function crossScreen(state: StoreDataset, ticketId: string, phone: string, orderId?: string): CrossScreen {
  const ticket = state.tickets.find((t) => t.id === ticketId)!;
  expect(ticket).toBeDefined();
  const ticketSum = summarizeTicketPayment(ticket, state.orders, state.cash);
  const ticketRow = buildTicketOnlyOrderRows(state.orders, state.tickets, state.cash).find(
    (r) => r.ticketId === ticketId,
  );
  const journal = buildJournalEntries(state.orders, state.tickets, state.cash);
  const journalThuForTicket = journal
    .filter((e) => e.sourceId === ticketId && e.kind === "thu")
    .reduce((s, e) => s + e.thu, 0);
  const journalThuForOrder = orderId
    ? journal.filter((e) => e.sourceId === orderId && e.kind === "thu").reduce((s, e) => s + e.thu, 0)
    : 0;
  const dash = computeDashboardSummary(state.products, state.orders, state.tickets, state.cash, PERIOD_ALL);
  const cb = computeCashbookSummary(state.orders, state.tickets, state.cash, PERIOD_ALL, "collect");
  const group = groupCustomers(state.orders, state.tickets, state.cash).find((g) => g.phone === phone);
  return {
    ticketSum,
    ticketRow,
    journalThuForTicket,
    journalThuForOrder,
    dashboardRevenue: dash.revenue,
    dashboardDebt: dash.debtTotal,
    cashbookThu: cb.thu,
    cashbookDebt: cb.debtTotal,
    customerDebt: group?.debt ?? 0,
    customerPaid: group?.totalPaid ?? 0,
  };
}

describe("TN thu no 3 man + tong app (08/12)", () => {
  it("TN-1: SALES thu no phieu CU mo coi (dang Ron/Nhung): 1 phan roi thu not, toan app khop", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    const created = await createRepairTicket({
      model: "TEST-3MAN-RON-IP",
      customerName: "TEST-3MAN-RON",
      customerPhone: "0900000001",
      price: 1_500_000,
    });
    const tid = created.ticket.id;
    // Fixture phieu cu mo coi (22/12 vong 2: duong tra may cu da chan):
    // checkout ghi no qua gio roi xoa don chua tien -> da tra, khong don.
    const co = await checkoutOrder({
      items: [{ ticketId: tid, qty: 1 }],
      customerName: "TEST-3MAN-RON",
      customerPhone: "0900000001",
      method: "tien_mat",
      paidAmount: 0,
      dueDate: "2026-12-15",
    });
    await deleteOrder({ orderId: co.order.id });
    // Phiếu cũ mồ côi: đã trả máy, không đơn sống, còn nợ đủ 1.500.000đ.
    let before = crossScreen(await loadStoreState(), tid, "0900000001");
    expect(before.ticketSum.balanceDue).toBe(1_500_000);
    expect(before.ticketRow?.status).toBe("partial");
    expect(before.ticketRow?.balanceDue).toBe(1_500_000);
    expect(before.customerDebt).toBe(1_500_000);

    // SALES thu 1 phần 500.000đ qua router thật (code cũ: FORBIDDEN).
    const res1 = await sales.tiemmay.addTicketPayment({ ticketId: tid, amount: 500_000, method: "tien_mat" });
    expect(res1.ticket.id).toBe(tid);
    const after1 = crossScreen(res1.state, tid, "0900000001");
    // (a) Sổ quỹ: đúng 1 dòng thu gắn phiếu, đúng số, đúng ngày thu thật.
    const rows1 = res1.state.cash.filter((c) => c.ticketId === tid && c.kind === "thu");
    expect(rows1.length).toBe(1);
    expect(rows1[0].amount).toBe(500_000);
    expect(rows1[0].ticketPaymentId).toBeTruthy();
    expect(rows1[0].date).toBe(todayYmd());
    // (b) Phiếu: còn nợ 1.000.000đ, chưa đã-thanh-toán.
    expect(after1.ticketSum.paidTotal).toBe(500_000);
    expect(after1.ticketSum.balanceDue).toBe(1_000_000);
    expect(after1.ticketSum.paymentStatus).toBe("partial");
    // (c) Đơn hàng: dòng phiếu partial, đã thu 500k, còn nợ 1.000.000đ.
    expect(after1.ticketRow?.status).toBe("partial");
    expect(after1.ticketRow?.paidTotal).toBe(500_000);
    expect(after1.ticketRow?.balanceDue).toBe(1_000_000);
    // (d) Tổng app: Dashboard/Sổ quỹ/công nợ đều đổi đúng 500k, không trùng.
    expect(after1.journalThuForTicket).toBe(500_000);
    expect(after1.dashboardRevenue - before.dashboardRevenue).toBe(500_000);
    expect(after1.cashbookThu - before.cashbookThu).toBe(500_000);
    expect(before.dashboardDebt - after1.dashboardDebt).toBe(500_000);
    expect(before.cashbookDebt - after1.cashbookDebt).toBe(500_000);
    expect(after1.customerPaid - before.customerPaid).toBe(500_000);
    expect(before.customerDebt - after1.customerDebt).toBe(500_000);

    // SALES thu nốt 1.000.000đ → phiếu đã thanh toán, nợ 0 toàn app.
    const res2 = await sales.tiemmay.addTicketPayment({ ticketId: tid, amount: 1_000_000, method: "chuyen_khoan" });
    const after2 = crossScreen(res2.state, tid, "0900000001");
    expect(res2.state.cash.filter((c) => c.ticketId === tid && c.kind === "thu").length).toBe(2);
    expect(after2.ticketSum.paidTotal).toBe(1_500_000);
    expect(after2.ticketSum.balanceDue).toBe(0);
    expect(after2.ticketSum.paymentStatus).toBe("paid");
    expect(res2.state.tickets.find((t) => t.id === tid)?.paidAt).toBeTruthy();
    expect(after2.ticketRow?.status).toBe("paid");
    expect(after2.ticketRow?.paidTotal).toBe(1_500_000);
    expect(after2.ticketRow?.balanceDue).toBe(0);
    expect(after2.journalThuForTicket).toBe(1_500_000);
    expect(after2.dashboardRevenue - before.dashboardRevenue).toBe(1_500_000);
    expect(after2.cashbookThu - before.cashbookThu).toBe(1_500_000);
    expect(before.dashboardDebt - after2.dashboardDebt).toBe(1_500_000);
    expect(after2.customerDebt).toBe(0);
    expect(after2.customerPaid - before.customerPaid).toBe(1_500_000);
    // Thu thêm khi đã đủ → chặn (dư nợ 0).
    await expect(
      sales.tiemmay.addTicketPayment({ ticketId: tid, amount: 1, method: "tien_mat" }),
    ).rejects.toThrow("vượt quá");

    // Dọn sạch (luật mới 10/12: phiếu đã thu tiền không xóa hẳn được —
    // chặn 409 rồi gỡ trực tiếp; đối chiếu journal trực tiếp, không qua
    // crossScreen).
    await expect(deleteRepairTicket({ ticketId: tid })).rejects.toThrow("giao dịch tiền");
    const deleted = await stripTestRecords({ ticketIds: [tid] });
    expect(deleted.tickets.some((t) => t.id === tid)).toBe(false);
    expect(deleted.cash.some((c) => c.ticketId === tid)).toBe(false);
    const journalAfterDel = buildJournalEntries(deleted.orders, deleted.tickets, deleted.cash);
    expect(journalAfterDel.some((e) => e.sourceId === tid)).toBe(false);
  });

  it("TN-2: SALES KHONG duoc nhan tra truoc phieu chua tra may; ADMIN thi duoc", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    const admin = appRouter.createCaller(ADMIN_CTX);
    const created = await createRepairTicket({
      model: "TEST-3MAN-PRE",
      customerName: "TEST-3MAN-PRE",
      customerPhone: "0900000002",
      price: 800_000,
    });
    const tid = created.ticket.id;
    // SALES trả trước → code cũ chặn ở cổng ADMIN ("ADMIN role required");
    // code mới cho qua cổng nhưng chặn ở luật: chỉ thu nợ phiếu đã trả máy.
    await expect(
      sales.tiemmay.addTicketPayment({ ticketId: tid, amount: 300_000, method: "tien_mat" }),
    ).rejects.toThrow("trả trước");
    // Không ghi dòng tiền nào.
    let state = await loadStoreState();
    expect(state.cash.some((c) => c.ticketId === tid)).toBe(false);
    // ADMIN trả trước vẫn được (hành vi cũ giữ nguyên).
    const res = await admin.tiemmay.addTicketPayment({ ticketId: tid, amount: 300_000, method: "tien_mat" });
    expect(res.state.cash.filter((c) => c.ticketId === tid && c.kind === "thu").length).toBe(1);
    // Dọn sạch (luật mới 10/12: phiếu đã trả trước không xóa hẳn được).
    await expect(deleteRepairTicket({ ticketId: tid })).rejects.toThrow("giao dịch tiền");
    const deleted = await stripTestRecords({ ticketIds: [tid] });
    expect(deleted.cash.some((c) => c.ticketId === tid)).toBe(false);
    void state;
  });

  it("TN-3: phieu/don MOI co don song: SALES thu no qua don, khong dem trung", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    const created = await createRepairTicket({
      model: "TEST-3MAN-MOI-IP",
      customerName: "TEST-3MAN-MOI",
      customerPhone: "0900000003",
      price: 1_000_000,
    });
    const tid = created.ticket.id;
    await addTicketPayment({ ticketId: tid, amount: 400_000, method: "tien_mat" });
    const checkout = await checkoutOrder({
      items: [{ ticketId: tid, qty: 1 }],
      customerName: "TEST-3MAN-MOI",
      customerPhone: "0900000003",
      method: "tien_mat",
      paidAmount: 200_000,
      dueDate: "2026-12-20",
    });
    const oid = checkout.order.id;
    expect(checkout.order.status).toBe("partial");
    const before = crossScreen(await loadStoreState(), tid, "0900000003", oid);
    expect(before.ticketSum.paidTotal).toBe(600_000);
    expect(before.ticketSum.balanceDue).toBe(400_000);
    expect(before.ticketRow).toBeUndefined(); // đã có đơn sống đại diện

    // SALES thu thẳng vào phiếu khi đã có đơn partial → chặn (đường đúng là đơn).
    await expect(
      sales.tiemmay.addTicketPayment({ ticketId: tid, amount: 400_000, method: "tien_mat" }),
    ).rejects.toThrow("Đơn hàng");
    // SALES thu nốt qua đơn (đường này đã mở từ trước).
    const res = await sales.tiemmay.addOrderPayment({ orderId: oid, amount: 400_000, method: "tien_mat" });
    expect(res.order.status).toBe("paid");
    const after = crossScreen(res.state, tid, "0900000003", oid);
    expect(after.ticketSum.paidTotal).toBe(1_000_000);
    expect(after.ticketSum.balanceDue).toBe(0);
    expect(after.ticketSum.paymentStatus).toBe("paid");
    expect(after.ticketRow).toBeUndefined(); // vẫn chỉ 1 dòng đơn thật, không dòng phiếu trùng
    // Không đếm trùng: tổng thu journal (phiếu trả trước 400k + đơn 200k + 400k) = đúng 1.000.000đ.
    expect(after.journalThuForTicket).toBe(400_000);
    expect(after.journalThuForOrder).toBe(600_000);
    expect(after.journalThuForTicket + after.journalThuForOrder).toBe(1_000_000);
    expect(after.dashboardRevenue - before.dashboardRevenue).toBe(400_000);
    expect(after.cashbookThu - before.cashbookThu).toBe(400_000);
    expect(before.dashboardDebt - after.dashboardDebt).toBe(400_000);
    expect(after.customerDebt).toBe(0);
    expect(after.customerPaid - before.customerPaid).toBe(400_000);

    // Dọn sạch cả cụm (luật mới 10/12: cụm đã có tiền không xóa hẳn được).
    await expect(deleteRepairTicket({ ticketId: tid })).rejects.toThrow("giao dịch tiền");
    const deleted = await stripTestRecords({ ticketIds: [tid], orderIds: [oid] });
    expect(deleted.tickets.some((t) => t.id === tid)).toBe(false);
    expect(deleted.orders.some((o) => o.id === oid)).toBe(false);
    expect(deleted.cash.some((c) => c.ticketId === tid || c.orderId === oid)).toBe(false);
  });

  it("TN-4: duong loi — thu qua no / thu 0d deu bi chan, khong ghi dong tien", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    const created = await createRepairTicket({
      model: "TEST-3MAN-ERR",
      customerName: "TEST-3MAN-ERR",
      customerPhone: "0900000004",
      price: 500_000,
    });
    const tid = created.ticket.id;
    const co = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: tid, qty: 1 }], method: "tien_mat", paidAmount: 0 });
    await deleteOrder({ orderId: co.order.id });
    // Thu quá số nợ 500k.
    await expect(
      sales.tiemmay.addTicketPayment({ ticketId: tid, amount: 600_000, method: "tien_mat" }),
    ).rejects.toThrow("vượt quá");
    // Thu 0đ (zod positive chặn ở router).
    await expect(
      sales.tiemmay.addTicketPayment({ ticketId: tid, amount: 0, method: "tien_mat" }),
    ).rejects.toThrow();
    const state = await loadStoreState();
    expect(state.cash.some((c) => c.ticketId === tid)).toBe(false);
    expect(summarizeTicketPayment(state.tickets.find((t) => t.id === tid)!, state.orders, state.cash).balanceDue).toBe(
      500_000,
    );
    // Dọn sạch.
    const deleted = await deleteRepairTicket({ ticketId: tid });
    expect(deleted.state.tickets.some((t) => t.id === tid)).toBe(false);
    expect(deleted.state.cash.some((c) => c.ticketId === tid)).toBe(false);
  });
});
