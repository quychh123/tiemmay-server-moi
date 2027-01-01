// update-refund-date-1012.test.ts — mutation ADMIN sửa ngày hoàn (VC32, 10/12/2026).
// Spec 8 yêu cầu của anh (15:02 10/12): chỉ ADMIN, kiểm id + rev, snapshot
// trước/sau, chỉ sửa 2 trường ngày (refundDate + cash.date dòng chi hoàn),
// không xóa event/dòng tiền, rebuild journal + đủ 5 kiểm, audit đủ 6 trường,
// test trước/sau sửa ngày + sổ quỹ không lệch.
//
// Kịch bản tái hiện đúng ca DHMX thật bằng luồng app thật (không bịa state):
// bán 01/12 thu đủ 100k → hủy → hoàn đủ với refundDate ghi SAI 01/12 (ngày bán)
// trong khi refundedAt = hôm nay (ngày hoàn thật). Mutation sửa 01/12 → ngày
// hoàn thật (= ymdVN(refundedAt)). Đối chứng âm: trên code chưa có mutation
// thì `updateOrderRefundDate` không tồn tại (import lỗi) — test này chỉ PASS
// khi mutation đã implement đúng spec.
import { describe, expect, it } from "vitest";
import { appRouter } from "../server/routers";
import {
  addManualCashEntry,
  cancelOrder,
  checkoutOrder,
  listPreRestoreSnapshots,
  loadStoreState,
  refundOrder,
  updateOrderRefundDate,
  upsertProduct,
} from "../server/tiemmay-store";
import {
  buildJournalEntries,
  computeCashbookSummary,
  computeOrderPaymentState,
  summarizeOrderPayment,
  todayYmd,
  ymdVN,
} from "../shared/money-engine";
import { stripTestRecords } from "./strip-test-records";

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

const TAG = "TEST-REFDATE-1012";
let n = 0;
const reqId = (p: string) => `${p}-${Date.now()}-${++n}`;

// Vòng 51 động hóa fixture ngày: ngày sai cùng tháng/năm với
// hôm nay (Sài Gòn), khác ngày thật — ngày 1 thì ghi sai ngày 2,
// còn lại ghi sai ngày 1. Sổ quỹ tháng/toàn năm không lệch như cũ.
const TODAY51 = todayYmd();
const WRONG51 = `${TODAY51.slice(0, 8)}${TODAY51.slice(8) === "01" ? "02" : "01"}`;
const Y51 = Number(TODAY51.slice(0, 4)), M51 = Number(TODAY51.slice(5, 7));
const OTHER51 = `${TODAY51.slice(0, 8)}${TODAY51.slice(8) === "15" ? "16" : "15"}`;

/** Đơn hoàn đủ với refundDate SAI (WRONG51); refundedAt = hôm nay (ngày hoàn thật). */
async function seedWrongDateOrder() {
  const prod = await upsertProduct({ name: `${TAG}-PK`, kind: "phu_kien", cost: 30_000, price: 100_000, qty: 5 });
  const co = await checkoutOrder({
      customerName: "Khách mẫu",
    items: [{ productId: prod.product.id, qty: 1 }],
    method: "tien_mat",
    paidAmount: 100_000,
    date: WRONG51,
  });
  const orderId = co.order.id;
  await cancelOrder({ orderId, reason: "Hủy theo yêu cầu" });
  const rf = await refundOrder({
    orderId,
    amount: 100_000,
    method: "tien_mat",
    date: WRONG51,
    reason: `Hoàn đơn ${co.order.ref}`,
  });
  const order = rf.order;
  expect(order.status).toBe("refunded");
  expect(order.refundDate).toBe(WRONG51);
  expect(order.refundAmount).toBe(100_000);
  const cashRow = (await loadStoreState()).cash.find((c) => c.id === order.refundCashId);
  expect(cashRow).toBeDefined();
  expect(cashRow!.kind).toBe("chi");
  expect(cashRow!.date).toBe(WRONG51);
  const trueDate = ymdVN(order.refundedAt)!;
  expect(trueDate).not.toBe(WRONG51);
  return { orderId, cashRowId: cashRow!.id, trueDate, productId: prod.product.id };
}

describe("update-refund-date-1012: mutation ADMIN sửa ngày hoàn", () => {
  it("sửa ngày sai → ngày hoàn thật: cả 2 trường ngày đổi, số tiền/trạng thái/event không đổi, sổ quỹ không lệch", async () => {
    const { orderId, cashRowId, trueDate, productId } = await seedWrongDateOrder();
    try {
      const before = await loadStoreState();
      const orderBefore = before.orders.find((o) => o.id === orderId)!;
      const journalBefore = buildJournalEntries(before.orders, before.tickets, before.cash);
      const thuBefore = journalBefore.reduce((s, e) => s + e.thu, 0);
      const chiBefore = journalBefore.reduce((s, e) => s + e.chi, 0);
      const cbDecBefore = computeCashbookSummary(before.orders, before.tickets, before.cash, { year: Y51, month: M51 });
      const cbAllBefore = computeCashbookSummary(before.orders, before.tickets, before.cash, { year: Y51, month: "all" });
      const summaryBefore = summarizeOrderPayment(orderBefore, before.cash);

      const res = await updateOrderRefundDate({
        orderId,
        cashRowId,
        newRefundDate: trueDate,
        expectedRev: orderBefore.rev,
        reason: "Sửa ngày hoàn sai → ngày hoàn thật (theo refundedAt)",
        requestId: reqId("fix"),
        actorId: "91",
      });

      // 1) Đúng 2 trường ngày đổi.
      expect(res.order.refundDate).toBe(trueDate);
      const rowAfter = res.state.cash.find((c) => c.id === cashRowId)!;
      expect(rowAfter.date).toBe(trueDate);
      // 2) Trường cấm không đổi: originDate, amount, status, refundAmount,
      // refundCashId, refundedAt, totalCollected (paidTotal hiển thị).
      expect(res.order.date).toBe(WRONG51);
      expect(res.order.total).toBe(100_000);
      expect(res.order.status).toBe("refunded");
      expect(res.order.refundAmount).toBe(100_000);
      expect(res.order.refundCashId).toBe(cashRowId);
      expect(res.order.refundedAt).toBe(orderBefore.refundedAt);
      expect(res.order.rev).toBe(orderBefore.rev + 1);
      expect(summarizeOrderPayment(res.order, res.state.cash).paidTotal).toBe(summaryBefore.paidTotal);
      // 3) Không xóa event/dòng tiền.
      expect(res.order.paymentEvents?.length).toBe(orderBefore.paymentEvents?.length);
      expect(res.order.refundEvents?.length).toBe(orderBefore.refundEvents?.length);
      expect(res.order.refundEvents?.[0]?.refundId).toBe(orderBefore.refundEvents?.[0]?.refundId);
      expect(res.state.cash.length).toBe(before.cash.length);
      // 4) Đủ 5 kiểm yêu cầu 5 (trả về trong checks).
      expect(res.checks.totalThuBefore).toBe(res.checks.totalThuAfter);
      expect(res.checks.totalChiBefore).toBe(res.checks.totalChiAfter);
      expect(res.checks.balanceBefore).toBe(res.checks.balanceAfter);
      expect(res.checks.refundChiBefore).toBe(100_000);
      expect(res.checks.refundChiAfter).toBe(100_000);
      expect(res.checks.orderStatus).toBe("refunded");
      expect(res.checks.realizedRevenue).toBe(0);
      expect(res.checks.netCashHeld).toBe(0);
      // 5) Sổ quỹ tính lại bằng code thật: tổng thu/chi/cuối kỳ Thg 12 + Toàn năm không đổi.
      const journalAfter = buildJournalEntries(res.state.orders, res.state.tickets, res.state.cash);
      expect(journalAfter.reduce((s, e) => s + e.thu, 0)).toBe(thuBefore);
      expect(journalAfter.reduce((s, e) => s + e.chi, 0)).toBe(chiBefore);
      const cbDecAfter = computeCashbookSummary(res.state.orders, res.state.tickets, res.state.cash, { year: Y51, month: M51 });
      const cbAllAfter = computeCashbookSummary(res.state.orders, res.state.tickets, res.state.cash, { year: Y51, month: "all" });
      expect(cbDecAfter.thu).toBe(cbDecBefore.thu);
      expect(cbDecAfter.chiCash).toBe(cbDecBefore.chiCash);
      expect(cbDecAfter.endBalance).toBe(cbDecBefore.endBalance);
      expect(cbDecAfter.profitNet).toBe(cbDecBefore.profitNet);
      expect(cbAllAfter.thu).toBe(cbAllBefore.thu);
      expect(cbAllAfter.chiCash).toBe(cbAllBefore.chiCash);
      expect(cbAllAfter.allTimeBalance).toBe(cbAllBefore.allTimeBalance);
      // Đơn hoàn đủ: doanh thu/lãi thực hiện vẫn = 0.
      expect(computeOrderPaymentState(res.order, res.state.cash).realizedRevenue).toBe(0);
      // 6) Audit đủ 6 trường, lưu trong tomb (đọc lại từ state đã lưu).
      const audit = res.audit;
      expect(audit.oldRefundDate).toBe(WRONG51);
      expect(audit.oldCashDate).toBe(WRONG51);
      expect(audit.newRefundDate).toBe(trueDate);
      expect(typeof audit.reason).toBe("string");
      expect(audit.reason.length).toBeGreaterThan(0);
      expect(audit.actorId).toBe("91");
      expect(typeof audit.requestId).toBe("string");
      expect(audit.requestId.length).toBeGreaterThan(0);
      expect(typeof audit.correctedAt).toBe("number");
      expect(audit.storeRevAfter).toBe(audit.storeRevBefore + 1);
      expect(audit.snapshotBeforeId).toBeTruthy();
      expect(audit.snapshotAfterId).toBeTruthy();
      expect(audit.snapshotBeforeId).not.toBe(audit.snapshotAfterId);
      const reloaded = await loadStoreState();
      const storedAudit = JSON.parse(String(reloaded.tomb?.[`audit_refund_date:${orderId}:${audit.requestId}`] ?? "null"));
      expect(storedAudit?.oldRefundDate).toBe(WRONG51);
      expect(storedAudit?.newRefundDate).toBe(trueDate);
      expect(storedAudit?.actorId).toBe("91");
      // Snapshot trước/sau đều liệt kê được.
      const snaps = await listPreRestoreSnapshots();
      expect(snaps.some((s) => s.id === audit.snapshotBeforeId)).toBe(true);
      expect(snaps.some((s) => s.id === audit.snapshotAfterId)).toBe(true);
    } finally {
      await stripTestRecords({ orderIds: [orderId], productIds: [productId] });
    }
  });

  it("đi qua router ADMIN: đổi ngày + state trả về đầy đủ; SALES gọi bị 403 FORBIDDEN", async () => {
    const { orderId, cashRowId, trueDate, productId } = await seedWrongDateOrder();
    try {
      const sales = appRouter.createCaller(SALES_CTX);
      await expect(
        sales.tiemmay.updateOrderRefundDate({
          orderId,
          cashRowId,
          newRefundDate: trueDate,
          reason: "sales thử sửa",
          requestId: reqId("sales"),
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      // SALES bị chặn ở cổng quyền → ngày chưa đổi.
      expect((await loadStoreState()).orders.find((o) => o.id === orderId)?.refundDate).toBe(WRONG51);

      const admin = appRouter.createCaller(ADMIN_CTX);
      const before = (await loadStoreState()).orders.find((o) => o.id === orderId)!;
      const res = await admin.tiemmay.updateOrderRefundDate({
        orderId,
        cashRowId,
        newRefundDate: trueDate,
        expectedRev: before.rev,
        reason: "Sửa ngày hoàn qua router ADMIN",
        requestId: reqId("router-admin"),
      });
      expect(res.order.refundDate).toBe(trueDate);
      expect(res.order.status).toBe("refunded");
      expect(res.audit.actorId).toBe("91");
      // ADMIN thấy đủ vốn (không bị lược như SALES).
      expect(res.order.costBasisTotal).toBeGreaterThan(0);
    } finally {
      await stripTestRecords({ orderIds: [orderId], productIds: [productId] });
    }
  });

  it("rev sai thì từ chối 409 và không đổi gì", async () => {
    const { orderId, cashRowId, trueDate, productId } = await seedWrongDateOrder();
    try {
      const before = (await loadStoreState()).orders.find((o) => o.id === orderId)!;
      await expect(
        updateOrderRefundDate({
          orderId,
          cashRowId,
          newRefundDate: trueDate,
          expectedRev: before.rev + 99,
          reason: "rev sai",
          requestId: reqId("rev"),
          actorId: "91",
        }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      const after = (await loadStoreState()).orders.find((o) => o.id === orderId)!;
      expect(after.refundDate).toBe(WRONG51);
      expect(after.rev).toBe(before.rev);
    } finally {
      await stripTestRecords({ orderIds: [orderId], productIds: [productId] });
    }
  });

  it("chỉ dòng chi hoàn mới sửa được: dòng thu và dòng chi tay đều bị từ chối", async () => {
    const { orderId, cashRowId, trueDate, productId } = await seedWrongDateOrder();
    try {
      const st = await loadStoreState();
      const thuRow = st.cash.find((c) => c.orderId === orderId && c.kind === "thu")!;
      expect(thuRow).toBeDefined();
      await expect(
        updateOrderRefundDate({
          orderId,
          cashRowId: thuRow.id,
          newRefundDate: trueDate,
          reason: "thử sửa dòng thu",
          requestId: reqId("thu"),
          actorId: "91",
        }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      const manual = await addManualCashEntry({
        kind: "chi",
        amount: 50_000,
        method: "tien_mat",
        category: "other",
        note: `${TAG} chi tay`,
      });
      const manualRow = manual.entry;
      await expect(
        updateOrderRefundDate({
          orderId,
          cashRowId: manualRow.id,
          newRefundDate: trueDate,
          reason: "thử sửa dòng chi tay",
          requestId: reqId("manual"),
          actorId: "91",
        }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      // Dòng chi hoàn thật vẫn chưa đổi sau 2 lần từ chối.
      expect((await loadStoreState()).cash.find((c) => c.id === cashRowId)?.date).toBe(WRONG51);
      // Dọn dòng chi tay (không gắn đơn/phiếu nên xóa tay được).
      const { deleteManualCashEntry } = await import("../server/tiemmay-store");
      await deleteManualCashEntry(manualRow.id);
    } finally {
      await stripTestRecords({ orderIds: [orderId], productIds: [productId] });
    }
  });

  it("ngày mới không khớp ngày hoàn thật (refundedAt) thì từ chối; requestId dùng lại thì 409", async () => {
    const { orderId, cashRowId, trueDate, productId } = await seedWrongDateOrder();
    try {
      // Ngày khác ngày hoàn thật → từ chối (tránh sửa sai thành sai khác).
      await expect(
        updateOrderRefundDate({
          orderId,
          cashRowId,
          newRefundDate: OTHER51,
          reason: "ngày sai khác",
          requestId: reqId("wrong-date"),
          actorId: "91",
        }),
      ).rejects.toThrow("khớp ngày hoàn thật");
      // Sửa đúng 1 lần với requestId cố định, gọi lại cùng requestId → 409.
      const rid = reqId("once");
      const before = (await loadStoreState()).orders.find((o) => o.id === orderId)!;
      const ok = await updateOrderRefundDate({
        orderId,
        cashRowId,
        newRefundDate: trueDate,
        expectedRev: before.rev,
        reason: "sửa đúng lần 1",
        requestId: rid,
        actorId: "91",
      });
      expect(ok.order.refundDate).toBe(trueDate);
      await expect(
        updateOrderRefundDate({
          orderId,
          cashRowId,
          newRefundDate: trueDate,
          reason: "gọi lại cùng requestId",
          requestId: rid,
          actorId: "91",
        }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    } finally {
      await stripTestRecords({ orderIds: [orderId], productIds: [productId] });
    }
  });

  it("đơn chưa hoàn tiền thì từ chối (không dùng mutation này để ghi hoàn)", async () => {
    const prod = await upsertProduct({ name: `${TAG}-PK2`, kind: "phu_kien", cost: 30_000, price: 100_000, qty: 5 });
    const co = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 100_000,
      date: WRONG51,
    });
    try {
      const st = await loadStoreState();
      const thuRow = st.cash.find((c) => c.orderId === co.order.id && c.kind === "thu")!;
      await expect(
        updateOrderRefundDate({
          orderId: co.order.id,
          cashRowId: thuRow.id,
          newRefundDate: WRONG51,
          reason: "đơn chưa hoàn",
          requestId: reqId("not-refunded"),
          actorId: "91",
        }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    } finally {
      await stripTestRecords({ orderIds: [co.order.id], productIds: [prod.product.id] });
    }
  });
});
