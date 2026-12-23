import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { eq } from "drizzle-orm";
import { getDb } from "../server/db";
import { tmStoreState } from "../drizzle/schema";
import {
  addTicketPayment,
  cancelTicket,
  checkoutOrder,
  createRepairTicket,
  deleteRepairTicket,
  loadStoreState,
} from "../server/tiemmay-store";
import { buildJournalEntries } from "../shared/money-engine";

// Hồi quy nút "Xóa phiếu" / "Hủy phiếu" màn Sửa chữa (07/12, anh báo 23:59):
// bấm "Xóa phiếu" trên web demo KHÔNG PHẢN HỒI (không hiện dialog, phiếu còn
// nguyên); nút "Hủy phiếu" thì vẫn chạy như cũ (hủy mềm, giữ dữ liệu).
//
// Nguyên nhân đã chốt: nút Xóa dùng Alert.alert — nhưng react-native-web
// 0.21.4 cài trong cây này implement Alert.alert là hàm rỗng
// (`static alert() {}`) nên trên web không bao giờ hiện dialog, mutation
// deleteTicket không bao giờ được gọi. Sửa: nút Xóa mở ConfirmModal
// (Modal thật, đã dùng ở Đơn hàng/Sổ quỹ) rồi gọi deleteTicket.
//
// Test này gồm:
//   (1) khóa tĩnh: repairs.tsx không còn Alert.alert, phải có ConfirmModal
//       nối deleteTicket — FAIL trên code cũ, PASS trên code mới;
//   (2) Xóa (đường nút Xóa gọi): LUẬT MỚI 10/12 (kiem-truoc-dang-vc31-1012,
//       điểm 3) — phiếu đã thu tiền + có đơn thì deleteRepairTicket CHẶN 409
//       (giữ audit, dùng Hủy phiếu + Hoàn tiền); chỉ phiếu chưa có tiền mới
//       xóa hẳn được. Test cũ (LK3: xóa hẳn cả cụm đã thu tiền) đã bị luật
//       mới thay thế cho trường hợp có tiền — xem XHP-4b cho ca xóa được.
//   (3) Hủy (đường nút Hủy gọi): phiếu đã thu tiền, không đơn sống ->
//       cancelTicket hủy mềm: phiếu còn, status cancelled, tiền giữ lại.
// Mọi bản ghi test mang tiền tố TEST-XHP và được xóa hẳn cuối mỗi test.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const repairsSrc = readFileSync(join(root, "app/(tabs)/repairs.tsx"), "utf8");
const rnwAlertSrc = readFileSync(
  join(root, "node_modules/react-native-web/dist/exports/Alert/index.js"),
  "utf8",
);

describe("XHP khoa tinh: nut Xoa phieu khong dung Alert.alert (no-op tren web)", () => {
  it("XHP-0: react-native-web Alert.alert la ham rong — bang chung goc loi", () => {
    // Khóa lại bằng chứng gốc: nếu RNW sau này sửa Alert thì test này rớt
    // và cần xem lại (không tự tin rằng Alert đã chạy được trên web).
    expect(rnwAlertSrc).toContain("static alert() {}");
  });

  it("XHP-1: repairs.tsx khong con goi Alert.alert", () => {
    // Chỉ cấm lời gọi thật Alert.alert(...); comment giải thích nguyên nhân
    // được phép nhắc tên nó (không có dấu "(" theo sau).
    expect(repairsSrc).not.toMatch(/Alert\.alert\s*\(/);
    const rnImport = repairsSrc.match(/import \{[\s\S]*?\} from "react-native"/);
    expect(rnImport).not.toBeNull();
    expect(rnImport![0]).not.toContain("Alert");
  });

  it("XHP-2: nut Xoa phieu mo ConfirmModal va goi deleteTicket", () => {
    expect(repairsSrc).toContain("ConfirmModal");
    expect(repairsSrc).toContain("setDeleteTarget(t)");
    expect(repairsSrc).toContain("deleteTicket({ ticketId: deleteTarget.id })");
    expect(repairsSrc).toContain('"Xóa cả cụm"');
  });

  it("XHP-3: nhan + xac nhan Xoa phan biet ro voi Huy (xoa han vs huy mem)", () => {
    // Nút Xóa vẫn là "Xóa phiếu"; modal Xóa nói "xóa hẳn", modal Hủy nói "Hủy phiếu".
    expect(repairsSrc).toContain("Xóa phiếu");
    expect(repairsSrc).toContain("Xóa phiếu và dữ liệu tự sinh?");
    expect(repairsSrc).toContain("Xóa phiếu nhập sai?");
    expect(repairsSrc).toContain("Hủy phiếu ·");
    expect(repairsSrc).toContain("Xác nhận hủy phiếu");
  });
});

describe("XHP hanh vi: Xoa = xoa han, Huy = huy mem", () => {
  it("XHP-4: Xoa phieu da thu tien + co don -> CHAN 409, phieu + don + tien con nguyen (luat moi 10/12)", async () => {
    const t = await createRepairTicket({ model: "TEST-XHP-DEL", customerName: "TEST XHP", price: 1_700_000 });
    const tid = t.ticket.id;
    await addTicketPayment({ ticketId: tid, amount: 500_000, method: "tien_mat" });
    const co = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: tid, qty: 1 }],
      method: "tien_mat",
      paidAmount: 1_200_000,
    });
    const oid = co.order.id;

    const before = await loadStoreState();
    expect(before.tickets.some((x) => x.id === tid)).toBe(true);
    expect(before.orders.some((o) => o.id === oid)).toBe(true);
    expect(before.cash.filter((c) => c.ticketId === tid || c.orderId === oid).length).toBe(2);

    // Luật mới 10/12: đã có tiền thì không xóa hẳn — server chặn 409 kèm câu tiếng Việt.
    await expect(deleteRepairTicket({ ticketId: tid })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(deleteRepairTicket({ ticketId: tid })).rejects.toThrow("giao dịch tiền");

    const after = await loadStoreState();
    expect(after.tickets.some((x) => x.id === tid)).toBe(true);
    expect(after.orders.some((o) => o.id === oid)).toBe(true);
    expect(after.cash.filter((c) => c.ticketId === tid || c.orderId === oid).length).toBe(2);
    const journal = buildJournalEntries(after.orders, after.tickets, after.cash);
    expect(journal.some((e) => e.sourceId === tid || e.sourceId === oid)).toBe(true);
    // Dọn (mẫu phieu-chi-pin-linhkien-0812): phiếu đã có tiền không xóa hẳn
    // được nữa (luật mới) nên gỡ trực tiếp khỏi state clone — chỉ gỡ đúng
    // bản ghi test này, không đụng dữ liệu khác; không có DB (chạy lẻ không
    // clone) thì bỏ qua.
    const db = await getDb();
    if (db) {
      const cur = await loadStoreState();
      cur.tickets = cur.tickets.filter((x) => x.id !== tid);
      cur.orders = cur.orders.filter((o) => o.id !== oid);
      cur.cash = cur.cash.filter((c) => c.ticketId !== tid && c.orderId !== oid);
      await db.update(tmStoreState).set({ payloadJson: JSON.stringify(cur) }).where(eq(tmStoreState.storeKey, "tiemmay_default"));
      const cleaned = await loadStoreState();
      expect(cleaned.tickets.some((x) => x.id === tid)).toBe(false);
      expect(cleaned.orders.some((o) => o.id === oid)).toBe(false);
    }
  });

  it("XHP-4b: Xoa phieu CHUA co tien + co don thuan phieu chua thu -> xoa han ca cum", async () => {
    const t = await createRepairTicket({ model: "TEST-XHP-DEL0", customerName: "TEST XHP", price: 1_700_000 });
    const tid = t.ticket.id;
    const co = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: tid, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
    });
    const oid = co.order.id;

    const before = await loadStoreState();
    expect(before.tickets.some((x) => x.id === tid)).toBe(true);
    expect(before.orders.some((o) => o.id === oid)).toBe(true);
    expect(before.cash.filter((c) => c.ticketId === tid || c.orderId === oid).length).toBe(0);

    const del = await deleteRepairTicket({ ticketId: tid });
    expect(del.orderIds).toContain(oid);

    const after = await loadStoreState();
    expect(after.tickets.some((x) => x.id === tid)).toBe(false);
    expect(after.orders.some((o) => o.id === oid)).toBe(false);
    expect(after.cash.some((c) => c.ticketId === tid || c.orderId === oid)).toBe(false);
    const journal = buildJournalEntries(after.orders, after.tickets, after.cash);
    expect(journal.some((e) => e.sourceId === tid || e.sourceId === oid)).toBe(false);
  });

  it("XHP-5: Huy phieu da thu tien, khong don song -> cancelled, du lieu con nguyen", async () => {
    const t = await createRepairTicket({ model: "TEST-XHP-CAN", customerName: "TEST XHP", price: 300_000 });
    const tid = t.ticket.id;
    await addTicketPayment({ ticketId: tid, amount: 100_000, method: "tien_mat" });

    const cancelled = await cancelTicket({
      ticketId: tid,
      refundAmount: 100_000,
      method: "tien_mat",
      reason: "TEST huy phieu probe",
    });
    expect(cancelled.ticket.status).toBe("cancelled");
    expect(cancelled.ticket.totalCollected).toBe(100_000);
    expect(cancelled.ticket.totalRefunded).toBe(100_000);

    const after = await loadStoreState();
    const kept = after.tickets.find((x) => x.id === tid);
    expect(kept).toBeDefined();
    expect(kept?.status).toBe("cancelled");
    // Dòng thu gốc còn + đúng 1 dòng chi hoàn gắn phiếu (hủy mềm giữ dấu vết).
    expect(after.cash.some((c) => c.ticketId === tid && c.kind === "thu" && c.amount === 100_000)).toBe(true);
    expect(after.cash.filter((c) => c.ticketId === tid && c.kind === "chi").length).toBe(1);

    // Dọn: phiếu đã hủy thì deleteRepairTicket chặn (giữ audit) nên chỉ
    // assert trạng thái, không xóa hẳn trong test này.
  });
});
