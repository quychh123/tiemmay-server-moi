// 22/12/2026 — Tra may phieu dua vao GIO Ban nhanh, thanh toan tai gio
// bang checkout san co duy nhat (anh gui anh modal Tra may rieng).
// + Lenh 16:54 cung dot: bo mac dinh model may o phieu tiep nhan.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  addTicketPayment,
  checkoutOrder,
  createRepairTicket,
  loadStoreState,
  updateRepairTicketStatus,
  upsertProduct,
} from "../server/tiemmay-store";
import { buildJournalEntries, computeDebtSummary, summarizeTicketPayment, todayYmd } from "../shared/money-engine";
import { stripTestRecords } from "./strip-test-records";

const ROOT = join(__dirname, "..");
const REPAIRS = readFileSync(join(ROOT, "app/(tabs)/repairs.tsx"), "utf8");
const SALES = readFileSync(join(ROOT, "app/(tabs)/sales.tsx"), "utf8");
const FORM_NATIVE = readFileSync(join(ROOT, "components/repairs-form-native.tsx"), "utf8");
const FORM_WEB = readFileSync(join(ROOT, "components/repairs-form-web.tsx"), "utf8");

describe("UI: tra may vao gio, xoa modal thanh toan rieng", () => {
  it("repairs: khong con modal Tra may rieng (Ghi cong no / So tien khach tra luc nhan may)", () => {
    expect(REPAIRS).not.toContain("Modal Trả máy");
    expect(REPAIRS).not.toContain("Ghi công nợ");
    expect(REPAIRS).not.toContain("Số tiền khách trả lúc nhận máy");
    expect(REPAIRS).not.toContain("returnTarget");
  });

  it("repairs: nut Tra may & ket so dua phieu sang Ban nhanh (returnTicketId)", () => {
    expect(REPAIRS).toContain("Trả máy & kết sổ");
    expect(REPAIRS).toContain("returnTicketId");
    expect(REPAIRS).toContain("/(tabs)/sales");
  });

  it("sales: gio co dong phieu (ticketId), checkout gui ticketId, no chi phieu/may", () => {
    expect(SALES).toContain("ticketId");
    expect(SALES).toContain("PHIẾU SỬA");
    expect(SALES).toContain("ticketSubtotal");
  });

  it("sales: phuong thuc thanh toan khong mac dinh (phai chon Tien mat/Chuyen khoan)", () => {
    expect(SALES).not.toContain('useState<PaymentMethod>("tien_mat")');
    expect(SALES).toContain("Hãy chọn Tiền mặt hoặc Chuyển khoản");
  });
});

describe("UI: bo mac dinh model may (lenh 16:54)", () => {
  it("phieu moi + them may: model trong, khong iPhone 13 Pro Max mac dinh", () => {
    expect(REPAIRS).not.toContain('model: index === 0 ? "iPhone 13 Pro Max" : ""');
    expect(REPAIRS).toContain('model: ""');
  });

  it("placeholder Doi may = Nhap ten/ma may ca Android + Windows, khong mau iPhone", () => {
    expect(FORM_NATIVE).toContain('placeholder="Nhập tên/mã máy"');
    expect(FORM_WEB).toContain('placeholder="Nhập tên/mã máy"');
    expect(FORM_NATIVE).not.toContain('placeholder="iPhone 11 Pro Max"');
  });
});

describe("Server checkout phieu qua gio", () => {
  it("phieu 0d: qua gio ket so, da_tra + BH tu ngay tra, khong sinh tien/no", async () => {
    const { ticket } = await createRepairTicket({
      customerName: "TEST-GIO-0D",
      machines: [{ model: "May 0d", parts: [], laborFee: 0, warrantyTest7: true }],
    });
    try {
      const cashBefore = (await loadStoreState()).cash.length;
      const res = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 0,
        idempotencyKey: `test-gio-0d-${ticket.id}`,
      });
      const t = res.state.tickets.find((x) => x.id === ticket.id)!;
      expect(t.status).toBe("da_tra");
      expect(t.returnDate).toBe(todayYmd());
      expect(t.warrantyUntil).toBeTruthy();
      expect(res.order.total).toBe(0);
      expect(res.order.status).toBe("paid");
      expect(res.order.paymentEvents ?? []).toHaveLength(0);
      expect(res.state.cash.length).toBe(cashBefore);
      expect(summarizeTicketPayment(t, res.state.orders, res.state.cash).balanceDue).toBe(0);
      // Bam lai cung key: tra don cu, khong nhan doi
      const replay = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 0,
        idempotencyKey: `test-gio-0d-${ticket.id}`,
      });
      expect(replay.order.id).toBe(res.order.id);
      await stripTestRecords({ ticketIds: [ticket.id], orderIds: [res.order.id] });
    } catch (e) {
      await stripTestRecords({ ticketIds: [ticket.id] });
      throw e;
    }
  });

  it("phieu tra truoc du: gio chi thu phan con lai 0, khong thu trung", async () => {
    const { ticket } = await createRepairTicket({
      customerName: "TEST-GIO-TRATRUOC",
      machines: [{ model: "May tra truoc", parts: [{ name: "LK ngoai", cost: 200_000, sale: 600_000, src: "ngoai" }], laborFee: 0 }],
    });
    try {
      await addTicketPayment({ ticketId: ticket.id, amount: 600_000, method: "chuyen_khoan" });
      const cashBefore = (await loadStoreState()).cash.filter((c) => c.kind === "thu").length;
      const res = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 0,
      });
      const t = res.state.tickets.find((x) => x.id === ticket.id)!;
      expect(t.status).toBe("da_tra");
      expect(res.order.total).toBe(0);
      expect(res.state.cash.filter((c) => c.kind === "thu").length).toBe(cashBefore);
      const sum = summarizeTicketPayment(t, res.state.orders, res.state.cash);
      expect(sum.paidTotal).toBe(600_000);
      expect(sum.balanceDue).toBe(0);
      await stripTestRecords({ ticketIds: [ticket.id], orderIds: [res.order.id] });
    } catch (e) {
      await stripTestRecords({ ticketIds: [ticket.id] });
      throw e;
    }
  });

  it("phieu da co don song chua tra may: checkout chi danh dau tra, khong don/tien trung phieu", async () => {
    const pin = await upsertProduct({ name: "TEST-GIO-PIN-LIVE", kind: "pin", cost: 300_000, price: 500_000, qty: 3 });
    const { ticket } = await createRepairTicket({
      customerName: "TEST-GIO-LIVE",
      machines: [{
        model: "May live",
        parts: [{ name: "Pin", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" }],
        laborFee: 100_000,
        warrantyMonths: 3,
      }],
    });
    const orderIds: string[] = [];
    try {
      // Don song ghi no toan bo (da_tra), roi quay trang thai chua tra (chua thu dong nao)
      const first = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0 });
      orderIds.push(first.order.id);
      await updateRepairTicketStatus({ ticketId: ticket.id, status: "sua_xong" });
      const mid = await loadStoreState();
      expect(mid.products.find((p) => p.id === pin.product.id)?.qty).toBe(3); // hoan kho khi quay trang thai
      const ordersBefore = mid.orders.length;
      const cashBefore = mid.cash.length;
      const res = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0 });
      const t = res.state.tickets.find((x) => x.id === ticket.id)!;
      expect(t.status).toBe("da_tra");
      expect(t.returnDate).toBe(todayYmd());
      expect(res.order.id).toBe(first.order.id); // tra don song cu, khong don moi
      expect(res.state.orders.length).toBe(ordersBefore);
      expect(res.state.cash.length).toBe(cashBefore);
      expect(res.state.products.find((p) => p.id === pin.product.id)?.qty).toBe(2); // tru kho dung 1 lan
      expect(summarizeTicketPayment(t, res.state.orders, res.state.cash).balanceDue).toBe(600_000);
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id], orderIds, productIds: [pin.product.id] });
    }
  });

  it("gio hon hop phieu + phu kien: phu kien thu du 100%, chi phieu duoc no", async () => {
    const acc = await upsertProduct({ name: "TEST-GIO-CAP", kind: "phu_kien", cost: 50_000, price: 150_000, qty: 5 });
    const { ticket } = await createRepairTicket({
      customerName: "TEST-GIO-HONHOP",
      machines: [{ model: "May hon hop", parts: [{ name: "LK", cost: 200_000, sale: 600_000, src: "ngoai" }], laborFee: 0 }],
    });
    const orderIds: string[] = [];
    try {
      // Thu 100k < phu kien 150k -> chan
      await expect(checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }, { productId: acc.product.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 100_000,
      })).rejects.toThrow("Phụ kiện/dịch vụ phải thanh toán đủ");
      const still = (await loadStoreState()).tickets.find((x) => x.id === ticket.id)!;
      expect(still.status).not.toBe("da_tra");
      // Thu dung phan phu kien, phieu no toan bo + hen ngay
      const res = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }, { productId: acc.product.id, qty: 1 }],
        method: "chuyen_khoan",
        paidAmount: 150_000,
        dueDate: "2027-01-15",
      });
      orderIds.push(res.order.id);
      expect(res.order.total).toBe(750_000);
      expect(res.order.status).toBe("partial");
      expect(res.order.dueDate).toBe("2027-01-15");
      const t = res.state.tickets.find((x) => x.id === ticket.id)!;
      expect(t.status).toBe("da_tra");
      expect(summarizeTicketPayment(t, res.state.orders, res.state.cash).balanceDue).toBe(600_000);
      // So lien man: no phieu = no don = tong no (Khach/Viec can lam/Dashboard
      // cung doc computeDebtSummary); lai lan thu = lai phu kien thu du 100k,
      // phieu chua thu dong nao lai 0.
      const cashOd = res.state.cash.filter((c) => c.orderId === res.order.id);
      const debt = computeDebtSummary([res.order], [t], cashOd);
      expect(debt.totalDebt).toBe(600_000);
      const journal = buildJournalEntries([res.order], [t], cashOd);
      const thuRows = journal.filter((e) => e.kind === "thu");
      expect(thuRows.reduce((sum, e) => sum + e.thu, 0)).toBe(150_000);
      expect(thuRows.reduce((sum, e) => sum + (e.profit ?? 0), 0)).toBe(100_000);
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id], orderIds, productIds: [acc.product.id] });
    }
  });

  it("phieu nhieu may: tong dung, BH tung may tu ngay tra", async () => {
    const { ticket } = await createRepairTicket({
      customerName: "TEST-GIO-NHIEUMAY",
      machines: [
        { model: "May A", parts: [{ name: "LK A", cost: 100_000, sale: 300_000, src: "ngoai" }], laborFee: 50_000, warrantyMonths: 6 },
        { model: "May B", parts: [], laborFee: 200_000, warrantyTest7: true },
      ],
    });
    try {
      expect(ticket.price).toBe(550_000);
      const res = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 550_000 });
      const t = res.state.tickets.find((x) => x.id === ticket.id)!;
      expect(t.status).toBe("da_tra");
      expect(t.machines).toHaveLength(2);
      expect(t.machines![0].warrantyUntil).toBeTruthy();
      expect(t.machines![1].warrantyUntil).toBeTruthy();
      expect(t.machines![0].warrantyUntil).not.toBe(t.machines![1].warrantyUntil);
      await stripTestRecords({ ticketIds: [ticket.id], orderIds: [res.order.id] });
    } catch (e) {
      await stripTestRecords({ ticketIds: [ticket.id] });
      throw e;
    }
  });

  it("phieu da tra + thu du qua gio: checkout lai bi chan, khong nhan doi tien", async () => {
    const { ticket } = await createRepairTicket({
      customerName: "TEST-GIO-DAXONG",
      machines: [{ model: "May xong", parts: [], laborFee: 400_000 }],
    });
    const orderIds: string[] = [];
    try {
      const res = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 400_000 });
      orderIds.push(res.order.id);
      const cashBefore = (await loadStoreState()).cash.length;
      await expect(checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 0,
        idempotencyKey: `test-gio-khac-${ticket.id}`,
      })).rejects.toThrow();
      expect((await loadStoreState()).cash.length).toBe(cashBefore);
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id], orderIds });
    }
  });
});
