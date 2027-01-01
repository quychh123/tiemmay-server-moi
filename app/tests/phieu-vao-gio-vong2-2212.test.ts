// 22/12/2026 vong 2 — sua NO-GO checker dot phieu vao gio:
// 1) Phieu da co don song chua tra may: gio hien dung con no that, checkout
//    mac dinh thu dung phan con no MOT lan vao don cu (khong don moi, khong
//    thu trung phan da thu); da thu du thi 0d chi tra may/ket so.
// 2) Giam gia + thu mot phan: no phieu = no don = debtSummary, Da thu =
//    tien that, lai ty le dung (phieu / phieu+PK / dien thoai+phieu+PK).
// 3) Modal Khach tra truoc khong mac dinh phuong thuc.
// 4) Server chan duong tra may + thu tien ngoai gio (updateRepairTicketStatus
//    sang da_tra), giu trang thai xu ly thuong.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  addOrderPayment,
  checkoutOrder,
  createRepairTicket,
  loadStoreState,
  updateRepairTicketStatus,
  upsertProduct,
} from "../server/tiemmay-store";
import {
  buildJournalEntries,
  buildOrderDisplayPaymentStates,
  computeCashbookSummary,
  computeDashboardSummary,
  computeDebtSummary,
  summarizeTicketPayment,
  todayYmd,
} from "../shared/money-engine";
import { stripTestRecords } from "./strip-test-records";

const ROOT = join(__dirname, "..");
const REPAIRS = readFileSync(join(ROOT, "app/(tabs)/repairs.tsx"), "utf8");
const SALES = readFileSync(join(ROOT, "app/(tabs)/sales.tsx"), "utf8");
const STORE = readFileSync(join(ROOT, "server/tiemmay-store.ts"), "utf8");
const ORDERS = readFileSync(join(ROOT, "app/(tabs)/orders.tsx"), "utf8");
const CUSTOMERS = readFileSync(join(ROOT, "app/(tabs)/customers.tsx"), "utf8");
const CASHBOOK = readFileSync(join(ROOT, "app/(tabs)/cashbook.tsx"), "utf8");
// Vòng 51 động hóa fixture ngày: kỳ tháng hiện tại
// (checkout hôm nay), số kỳ vọng giữ nguyên.
const DEC = { year: Number(todayYmd().slice(0, 4)), month: Number(todayYmd().slice(5, 7)) };

async function mkTicket(name: string, sale = 600_000, cost = 200_000) {
  const { ticket } = await createRepairTicket({
    customerName: name,
    machines: [{ model: `May ${name}`, parts: [{ name: "LK", cost, sale, src: "ngoai" }], laborFee: 0, warrantyMonths: 3 }],
  });
  return ticket;
}

/** Phieu co don song no toan bo nhung chua tra may (du lieu cu/import). */
async function mkLiveDebtTicket(name: string) {
  const ticket = await mkTicket(name);
  const first = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0 });
  await updateRepairTicketStatus({ ticketId: ticket.id, status: "sua_xong" });
  return { ticket, liveOrder: first.order };
}

describe("Vong2-1: phieu da co don song chua tra may qua gio", () => {
  it("no toan bo 600k: checkout mac dinh thu 600k vao don cu, khong don moi", async () => {
    const { ticket, liveOrder } = await mkLiveDebtTicket("TEST-V2-LIVE-NO");
    try {
      const before = await loadStoreState();
      const ordersBefore = before.orders.length;
      // paidAmount = so gio hien mac dinh (con no that), khong phai 0.
      const res = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }],
        method: "chuyen_khoan",
        paidAmount: 600_000,
        idempotencyKey: `test-v2-live-${ticket.id}`,
      });
      const t = res.state.tickets.find((x) => x.id === ticket.id)!;
      expect(t.status).toBe("da_tra");
      expect(t.returnDate).toBe(todayYmd());
      expect(res.order.id).toBe(liveOrder.id);
      expect(res.state.orders.length).toBe(ordersBefore);
      const od = res.state.orders.find((o) => o.id === liveOrder.id)!;
      expect(od.status).toBe("paid");
      const thu = res.state.cash.filter((c) => c.orderId === liveOrder.id && c.kind === "thu");
      expect(thu).toHaveLength(1);
      expect(thu[0].amount).toBe(600_000);
      expect(thu[0].method).toBe("chuyen_khoan");
      const sum = summarizeTicketPayment(t, res.state.orders, res.state.cash);
      expect(sum.paidTotal).toBe(600_000);
      expect(sum.balanceDue).toBe(0);
      // Bam lai cung key: khong thu trung lan 2.
      const replay = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }],
        method: "chuyen_khoan",
        paidAmount: 600_000,
        idempotencyKey: `test-v2-live-${ticket.id}`,
      });
      expect(replay.order.id).toBe(liveOrder.id);
      expect(replay.state.cash.filter((c) => c.orderId === liveOrder.id && c.kind === "thu")).toHaveLength(1);
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id], orderIds: [liveOrder.id] });
    }
  });

  it("da thu mot phan 250k o don cu: gio chi thu con no 350k mot lan", async () => {
    const { ticket, liveOrder } = await mkLiveDebtTicket("TEST-V2-LIVE-PART");
    try {
      await addOrderPayment({ orderId: liveOrder.id, amount: 250_000, method: "tien_mat" });
      const mid = await loadStoreState();
      const tMid = mid.tickets.find((x) => x.id === ticket.id)!;
      expect(summarizeTicketPayment(tMid, mid.orders, mid.cash).balanceDue).toBe(350_000);
      const res = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 350_000,
      });
      const t = res.state.tickets.find((x) => x.id === ticket.id)!;
      expect(t.status).toBe("da_tra");
      expect(res.state.orders.find((o) => o.id === liveOrder.id)!.status).toBe("paid");
      const thu = res.state.cash.filter((c) => c.orderId === liveOrder.id && c.kind === "thu");
      expect(thu.map((c) => c.amount).sort((a, b) => a - b)).toEqual([250_000, 350_000]);
      expect(summarizeTicketPayment(t, res.state.orders, res.state.cash).paidTotal).toBe(600_000);
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id], orderIds: [liveOrder.id] });
    }
  });

  it("da thu du o don cu: gio 0d chi tra may/ket so, khong sinh tien", async () => {
    const { ticket, liveOrder } = await mkLiveDebtTicket("TEST-V2-LIVE-PAID");
    try {
      await addOrderPayment({ orderId: liveOrder.id, amount: 600_000, method: "tien_mat" });
      const cashBefore = (await loadStoreState()).cash.length;
      const res = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0 });
      const t = res.state.tickets.find((x) => x.id === ticket.id)!;
      expect(t.status).toBe("da_tra");
      expect(res.order.id).toBe(liveOrder.id);
      expect(res.state.cash.length).toBe(cashBefore);
      expect(summarizeTicketPayment(t, res.state.orders, res.state.cash).balanceDue).toBe(0);
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id], orderIds: [liveOrder.id] });
    }
  });

  it("con no nhung chua thu (tra mot phan 0d): tra may, no giu o don cu + hen ngay", async () => {
    const { ticket, liveOrder } = await mkLiveDebtTicket("TEST-V2-LIVE-DEBT0");
    try {
      const res = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 0,
        dueDate: "2027-03-01",
      });
      const t = res.state.tickets.find((x) => x.id === ticket.id)!;
      expect(t.status).toBe("da_tra");
      expect(t.paymentMethod).toBe("cong_no");
      const od = res.state.orders.find((o) => o.id === liveOrder.id)!;
      expect(od.status).toBe("partial");
      expect(od.dueDate).toBe("2027-03-01");
      expect(res.state.cash.filter((c) => c.orderId === liveOrder.id && c.kind === "thu")).toHaveLength(0);
      expect(summarizeTicketPayment(t, res.state.orders, res.state.cash).balanceDue).toBe(600_000);
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id], orderIds: [liveOrder.id] });
    }
  });

  it("hon hop don song + cap: thu du 750k tach dung don cu 600k + don moi 150k", async () => {
    const { ticket, liveOrder } = await mkLiveDebtTicket("TEST-V2-LIVE-MIX");
    const acc = await upsertProduct({ name: "TEST-V2-CAP-MIX", kind: "phu_kien", cost: 50_000, price: 150_000, qty: 5 });
    const orderIds = [liveOrder.id];
    try {
      const res = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }, { productId: acc.product.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 750_000,
      });
      orderIds.push(res.order.id);
      expect(res.order.id).not.toBe(liveOrder.id);
      expect(res.order.total).toBe(150_000);
      expect(res.order.status).toBe("paid");
      expect(res.state.orders.find((o) => o.id === liveOrder.id)!.status).toBe("paid");
      expect(res.state.cash.filter((c) => c.orderId === liveOrder.id && c.kind === "thu").map((c) => c.amount)).toEqual([600_000]);
      expect(res.state.cash.filter((c) => c.orderId === res.order.id && c.kind === "thu").map((c) => c.amount)).toEqual([150_000]);
      expect(res.state.tickets.find((x) => x.id === ticket.id)!.status).toBe("da_tra");
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id], orderIds, productIds: [acc.product.id] });
    }
  });

  it("hon hop don song + cap thu dung phan cap 150k: phieu tra may con no 600k o don cu", async () => {
    const { ticket, liveOrder } = await mkLiveDebtTicket("TEST-V2-LIVE-MIX2");
    const acc = await upsertProduct({ name: "TEST-V2-CAP-MIX2", kind: "phu_kien", cost: 50_000, price: 150_000, qty: 5 });
    const orderIds = [liveOrder.id];
    try {
      const res = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }, { productId: acc.product.id, qty: 1 }],
        method: "chuyen_khoan",
        paidAmount: 150_000,
        dueDate: "2027-03-15",
      });
      orderIds.push(res.order.id);
      const t = res.state.tickets.find((x) => x.id === ticket.id)!;
      expect(t.status).toBe("da_tra");
      // Phieu chua duoc thu dong nao: khong ghi phuong thuc gia chuyen_khoan.
      expect(t.paymentMethod).toBe("cong_no");
      expect(res.order.total).toBe(150_000);
      expect(res.order.status).toBe("paid");
      const od = res.state.orders.find((o) => o.id === liveOrder.id)!;
      expect(od.status).toBe("partial");
      expect(od.dueDate).toBe("2027-03-15");
      expect(summarizeTicketPayment(t, res.state.orders, res.state.cash).balanceDue).toBe(600_000);
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id], orderIds, productIds: [acc.product.id] });
    }
  });

  it("UI gio: dong phieu don song hien ro da co don + khong tao don moi", () => {
    expect(SALES).toContain("Đã có đơn");
    expect(SALES).toContain("không tạo đơn mới");
    expect(SALES).toContain("ticketLiveOrderRef");
  });
});

describe("Vong2-2: giam gia + thu mot phan khop lien man", () => {
  it("phieu 600k giam 100k thu 250k: no phieu 250k, Da thu 250k, khop don/debt/Dashboard/So quy/lai", async () => {
    const ticket = await mkTicket("TEST-V2-GIAM-PHIEU");
    const orderIds: string[] = [];
    try {
      const res = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }],
        method: "tien_mat",
        discountMode: "money",
        discountInput: 100_000,
        paidAmount: 250_000,
        dueDate: "2027-01-20",
      });
      orderIds.push(res.order.id);
      expect(res.order.total).toBe(500_000);
      const t = res.state.tickets.find((x) => x.id === ticket.id)!;
      const cashOd = res.state.cash.filter((c) => c.orderId === res.order.id);
      const sum = summarizeTicketPayment(t, [res.order], cashOd);
      expect(sum.totalDue).toBe(500_000);
      expect(sum.paidTotal).toBe(250_000);
      expect(sum.balanceDue).toBe(250_000);
      const disp = buildOrderDisplayPaymentStates([res.order], [t], cashOd).get(res.order.id)!;
      expect(disp.balanceDue).toBe(250_000);
      expect(disp.paidTotal).toBe(250_000);
      expect(computeDebtSummary([res.order], [t], cashOd).totalDebt).toBe(250_000);
      const journal = buildJournalEntries([res.order], [t], cashOd);
      expect(journal.reduce((s, e) => s + e.thu - e.chi, 0)).toBe(250_000);
      // Lai ty le: thu 250/500, von 200k -> lai lan thu 150k.
      expect(journal.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(150_000);
      const dash = computeDashboardSummary([], [res.order], [t], cashOd, DEC);
      expect(dash.debtTotal).toBe(250_000);
      expect(dash.cashCollectedNet).toBe(250_000);
      expect(dash.grossProfit).toBe(150_000);
      const cb = computeCashbookSummary([res.order], [t], cashOd, DEC, "collect");
      expect(cb.allTimeBalance).toBe(250_000);
      expect(cb.profitGross).toBe(150_000);
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id], orderIds });
    }
  });

  it("phieu 600k + cap 150k giam 75k thu 135k (du cap sau giam): phieu chua thu, no 540k", async () => {
    const ticket = await mkTicket("TEST-V2-GIAM-MIX");
    const acc = await upsertProduct({ name: "TEST-V2-CAP-GIAM", kind: "phu_kien", cost: 50_000, price: 150_000, qty: 5 });
    const orderIds: string[] = [];
    try {
      const res = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: ticket.id, qty: 1 }, { productId: acc.product.id, qty: 1 }],
        method: "chuyen_khoan",
        discountMode: "money",
        discountInput: 75_000,
        paidAmount: 135_000,
        dueDate: "2027-01-20",
      });
      orderIds.push(res.order.id);
      expect(res.order.total).toBe(675_000);
      const t = res.state.tickets.find((x) => x.id === ticket.id)!;
      expect(t.paymentMethod).toBe("cong_no");
      const cashOd = res.state.cash.filter((c) => c.orderId === res.order.id);
      const sum = summarizeTicketPayment(t, [res.order], cashOd);
      expect(sum.totalDue).toBe(540_000);
      expect(sum.paidTotal).toBe(0);
      expect(sum.balanceDue).toBe(540_000);
      expect(computeDebtSummary([res.order], [t], cashOd).totalDebt).toBe(540_000);
      const journal = buildJournalEntries([res.order], [t], cashOd);
      // Lai cap thu du sau giam: 135k - von 50k = 85k; phieu 0.
      expect(journal.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(85_000);
      // Thu them 270k: phieu da thu 270k, con no 270k khop don.
      const res2 = await addOrderPayment({ orderId: res.order.id, amount: 270_000, method: "tien_mat" });
      const t2 = res2.state.tickets.find((x) => x.id === ticket.id)!;
      const od2 = res2.state.orders.find((o) => o.id === res.order.id)!;
      const cash2 = res2.state.cash.filter((c) => c.orderId === res.order.id);
      const sum2 = summarizeTicketPayment(t2, [od2], cash2);
      expect(sum2.paidTotal).toBe(270_000);
      expect(sum2.balanceDue).toBe(270_000);
      expect(computeDebtSummary([od2], [t2], cash2).totalDebt).toBe(270_000);
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id], orderIds, productIds: [acc.product.id] });
    }
  });

  it("dien thoai 10tr + phieu 600k + cap 150k, giam 500k tren may, thu 5,2tr: phieu thu 300k no 300k", async () => {
    const ticket = await mkTicket("TEST-V2-GIAM-PHONE");
    const phone = await upsertProduct({ name: "TEST-V2-PHONE", kind: "may_iphone", cost: 9_000_000, price: 10_000_000, qty: 1, imei: "TESTV2PHONE1" });
    const acc = await upsertProduct({ name: "TEST-V2-CAP-PHONE", kind: "phu_kien", cost: 50_000, price: 150_000, qty: 5 });
    const orderIds: string[] = [];
    try {
      const res = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [
          { productId: phone.product.id, qty: 1 },
          { ticketId: ticket.id, qty: 1 },
          { productId: acc.product.id, qty: 1 },
        ],
        method: "tien_mat",
        discountMode: "money",
        discountInput: 500_000,
        paidAmount: 5_200_000,
        dueDate: "2027-02-01",
      });
      orderIds.push(res.order.id);
      expect(res.order.total).toBe(10_250_000);
      const t = res.state.tickets.find((x) => x.id === ticket.id)!;
      const cashOd = res.state.cash.filter((c) => c.orderId === res.order.id);
      const sum = summarizeTicketPayment(t, [res.order], cashOd);
      // Giam chi tren may: phieu khong bi giam; thu dap cap 150k truoc,
      // con 5.050k chia ty le may 9.500k / phieu 600k -> phieu 300k.
      expect(sum.totalDue).toBe(600_000);
      expect(sum.paidTotal).toBe(300_000);
      expect(sum.balanceDue).toBe(300_000);
      expect(computeDebtSummary([res.order], [t], cashOd).totalDebt).toBe(5_050_000);
      const journal = buildJournalEntries([res.order], [t], cashOd);
      // Lai: cap 100k + may 250k (thu 4.750/9.500, lai du 500k) + phieu
      // 200k (thu 300/600, lai du 400k) = 550k.
      expect(journal.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(550_000);
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id], orderIds, productIds: [phone.product.id, acc.product.id] });
    }
  });
});

describe("Vong2-3/4: phuong thuc tra truoc + chan duong server cu", () => {
  it("modal Khach tra truoc: khong mac dinh Tien mat, chua chon thi chan", () => {
    expect(REPAIRS).not.toContain('setPayMethod("tien_mat")');
    expect(REPAIRS).not.toContain('useState<PaymentMethod>("tien_mat")');
    expect(REPAIRS).toContain("Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi thu tiền.");
  });

  it("ho mac dinh phuong thuc: moi modal thu/hoan khong chon san Tien mat", () => {
    // V45 25/12: gio Ban nhanh sang san Tien mat (luat Manus/demo),
    // modal thu/hoan ngoai gio van khong chon san.
    for (const src of [REPAIRS, ORDERS, CUSTOMERS, CASHBOOK]) {
      expect(src).not.toContain('useState<PaymentMethod>("tien_mat")');
      expect(src).not.toMatch(/set[A-Za-z]*Method\("tien_mat"\)/);
    }
    expect(SALES).toContain('useState<PaymentMethod | null>("tien_mat")');
    // Tra hang khong con hardcode tien_mat khi hoan tien.
    expect(ORDERS).not.toContain('method: "tien_mat",');
    expect(ORDERS).toContain("Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi hoàn tiền.");
    expect(CUSTOMERS).toContain("Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi thu tiền.");
    expect(CASHBOOK).toContain("Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi thu tiền.");
  });

  it("updateRepairTicketStatus sang da_tra bi chan tieng Viet (ca cong_no/khong intent), trang thai thuong van duoc", async () => {
    const ticket = await mkTicket("TEST-V2-CHAN-CU");
    try {
      await expect(
        updateRepairTicketStatus({ ticketId: ticket.id, status: "da_tra", paymentIntent: "tien_mat", paidAmount: 600_000 }),
      ).rejects.toThrow("giỏ Bán nhanh");
      await expect(
        updateRepairTicketStatus({ ticketId: ticket.id, status: "da_tra", paymentIntent: "cong_no", dueDate: "2027-01-01" }),
      ).rejects.toThrow("giỏ Bán nhanh");
      await expect(updateRepairTicketStatus({ ticketId: ticket.id, status: "da_tra" })).rejects.toThrow("giỏ Bán nhanh");
      const mid = await loadStoreState();
      const t = mid.tickets.find((x) => x.id === ticket.id)!;
      expect(t.status).not.toBe("da_tra");
      expect(mid.cash.filter((c) => c.ticketId === ticket.id)).toHaveLength(0);
      expect(mid.orders.some((o) => o.linkedTicketId === ticket.id)).toBe(false);
      const ok = await updateRepairTicketStatus({ ticketId: ticket.id, status: "sua_xong" });
      expect(ok.ticket.status).toBe("sua_xong");
      // Khong con mac dinh tien_mat o duong tra may cu.
      expect(STORE).not.toContain('input.paymentIntent ?? "tien_mat"');
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id] });
    }
  });
});
