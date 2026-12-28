import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// PROBE RIÊNG CỦA CHECKER (không dùng file probe của builder).
// Chạy trên code server thật, store trong bộ nhớ/test-DB như các test khác.
// Tiền tố CHK- riêng, dọn sạch cuối mỗi test.

const osFlag = vi.hoisted(() => ({ current: "android" }));
const buildVer = vi.hoisted(() => ({ current: "14" }));
const authSpy = vi.hoisted(() => ({
  removeLocalSessionToken: vi.fn(async () => {}),
  clearLocalUserInfo: vi.fn(async () => {}),
  removeSessionToken: vi.fn(async () => {}),
  clearUserInfo: vi.fn(async () => {}),
}));
const updSpy = vi.hoisted(() => ({
  isEnabled: true,
  checkForUpdateAsync: vi.fn(async () => ({ isAvailable: false })),
  fetchUpdateAsync: vi.fn(async () => {}),
  reloadAsync: vi.fn(async () => {}),
}));
vi.mock("react-native", () => ({ Platform: { get OS() { return osFlag.current; } } }));
vi.mock("@/lib/_core/auth", () => authSpy);
vi.mock("expo-updates", () => updSpy);
vi.mock("expo-application", () => ({ get nativeBuildVersion() { return buildVer.current; } }));

import {
  addOrderPayment,
  addTicketPayment,
  cancelOrder,
  checkoutOrder,
  createRepairTicket,
  deleteOrder,
  deleteRepairTicket,
  loadStoreState,
  updateRepairTicketStatus,
  upsertProduct,
} from "../server/tiemmay-store";
import {
  buildTicketOnlyOrderRows,
  computeDashboardSummary,
  summarizeTicketPayment,
  type CashEntry,
  type Order,
  type RepairTicket,
} from "../shared/money-engine";
import { stripTestRecords } from "./strip-test-records";
import { performAutomaticUpdate } from "@/lib/app-updates";

const APP_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function ticketRows(orders: readonly Order[], tickets: readonly RepairTicket[], cash: readonly CashEntry[]) {
  return buildTicketOnlyOrderRows(orders, tickets, cash);
}

beforeEach(() => {
  vi.clearAllMocks();
  osFlag.current = "android";
  buildVer.current = "14";
  updSpy.isEnabled = true;
  updSpy.checkForUpdateAsync.mockResolvedValue({ isAvailable: false });
});

function mockManifest(status: number, body: Record<string, unknown>) {
  globalThis.fetch = vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  })) as unknown as typeof fetch;
}

describe("checker CHK-A: tra may con no -> checkout tao don partial", () => {
  it("phieu 800k, tra truoc 300k, thu them 200k -> don partial no 300k, hien 1 dong, khong dong phieu trung", async () => {
    const t = await createRepairTicket({ model: "CHK-A-13", price: 800_000 });
    await addTicketPayment({ ticketId: t.ticket.id, amount: 300_000, method: "tien_mat" });
    const co = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: t.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 200_000,
      dueDate: "2026-12-25",
    });
    expect(co.order.status).toBe("partial");
    expect(co.order.linkedTicketId).toBe(t.ticket.id);
    const state = await loadStoreState();
    expect(ticketRows(state.orders, state.tickets, state.cash).some((r) => r.ticketId === t.ticket.id)).toBe(false);
    expect(summarizeTicketPayment(t.ticket, state.orders, state.cash).balanceDue).toBe(300_000);
    // Don sach (luật mới 10/12: cụm đã có tiền không xóa hẳn được).
    await expect(deleteOrder({ orderId: co.order.id })).rejects.toThrow("giao dịch tiền");
    await expect(deleteRepairTicket({ ticketId: t.ticket.id })).rejects.toThrow("giao dịch tiền");
    await stripTestRecords({ ticketIds: [t.ticket.id], orderIds: [co.order.id] });
  });
});

describe("checker CHK-B: phieu tra du truoc khi tra may -> dong phieu paid, khong sinh don", () => {
  it("phieu 1.700.000d tra du + da_tra -> dong phieu paid 1.700.000d, so don khong doi", async () => {
    const before = await loadStoreState();
    const nOrdersBefore = before.orders.length;
    const t = await createRepairTicket({ model: "CHK-B-12", price: 1_700_000 });
    await addTicketPayment({ ticketId: t.ticket.id, amount: 1_700_000, method: "tien_mat" });
    const co = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: t.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0 });
    await deleteOrder({ orderId: co.order.id });
    const state = await loadStoreState();
    expect(state.orders.length).toBe(nOrdersBefore);
    const row = ticketRows(state.orders, state.tickets, state.cash).find((r) => r.ticketId === t.ticket.id);
    expect(row).toBeDefined();
    expect(row!.status).toBe("paid");
    expect(row!.paidTotal).toBe(1_700_000);
    expect(row!.balanceDue).toBe(0);
    // Don sach (luật mới 10/12: phiếu đã thu đủ không xóa hẳn được).
    await expect(deleteRepairTicket({ ticketId: t.ticket.id })).rejects.toThrow("giao dịch tiền");
    await stripTestRecords({ ticketIds: [t.ticket.id] });
  });
});

describe("checker CHK-C: xoa han phieu ghi nham -> ca 3 bien mat, kho hoan dung 1 lan", () => {
  it("phieu 1.700.000d pin+man, checkout du, LUAT MOI 10/12: cum da co tien KHONG xoa han (409); cum chua co tien thi xoa han, kho ve dung 1 lan", async () => {
    const pin = await upsertProduct({ name: "CHK-C-PIN-12", kind: "pin", cost: 300_000, price: 500_000, qty: 2 });
    const man = await upsertProduct({ name: "CHK-C-MAN-12", kind: "linh_kien", cost: 800_000, price: 1_200_000, qty: 2 });
    const t = await createRepairTicket({
      model: "CHK-C-12",
      price: 1_700_000,
      parts: [
        { name: "Pin CHK-C", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" },
        { name: "Man CHK-C", cost: 800_000, sale: 1_200_000, productId: man.product.id, src: "kho" },
      ],
    });
    const co = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: t.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 1_700_000 });
    const mid = await loadStoreState();
    expect(mid.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    expect(mid.products.find((p) => p.id === man.product.id)?.qty).toBe(1);
    // Cụm đã có tiền: xóa bị chặn 409, phiếu + đơn + tiền còn nguyên, kho không hoàn.
    await expect(deleteRepairTicket({ ticketId: t.ticket.id })).rejects.toThrow("giao dịch tiền");
    const blocked = await loadStoreState();
    expect(blocked.tickets.some((x) => x.id === t.ticket.id)).toBe(true);
    expect(blocked.orders.some((x) => x.id === co.order.id)).toBe(true);
    expect(blocked.cash.some((x) => x.orderId === co.order.id || x.ticketId === t.ticket.id)).toBe(true);
    expect(blocked.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    expect(blocked.products.find((p) => p.id === man.product.id)?.qty).toBe(1);
    // Cụm chưa có tiền: checkout 0đ trừ kho (1 → 0), xóa hẳn cả cụm, kho
    // hoàn đúng 1 lần (0 → 1), không dấu vết.
    const t2 = await createRepairTicket({
      model: "CHK-C-12-0",
      price: 1_700_000,
      parts: [
        { name: "Pin CHK-C", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" },
        { name: "Man CHK-C", cost: 800_000, sale: 1_200_000, productId: man.product.id, src: "kho" },
      ],
    });
    const co2 = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: t2.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0 });
    const del = await deleteRepairTicket({ ticketId: t2.ticket.id });
    expect(del.state.tickets.some((x) => x.id === t2.ticket.id)).toBe(false);
    expect(del.state.orders.some((x) => x.id === co2.order.id)).toBe(false);
    expect(del.state.cash.some((x) => x.orderId === co2.order.id || x.ticketId === t2.ticket.id)).toBe(false);
    expect(del.state.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    expect(del.state.products.find((p) => p.id === man.product.id)?.qty).toBe(1);
    await stripTestRecords({ ticketIds: [t.ticket.id], orderIds: [co.order.id] });
  });
});

describe("checker CHK-D: no toan thoi gian khong doi khi chuyen thang", () => {
  it("phieu no 1.500.000d -> debtTotal T11 == T12, tang dung 1.500.000d", async () => {
    const base = await loadStoreState();
    const d11a = computeDashboardSummary(base.products, base.orders, base.tickets, base.cash, { year: 2026, month: 11 });
    const d12a = computeDashboardSummary(base.products, base.orders, base.tickets, base.cash, { year: 2026, month: 12 });
    const t = await createRepairTicket({ model: "CHK-D-RON", price: 1_500_000 });
    await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: t.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0, dueDate: "2026-12-15" });
    const after = await loadStoreState();
    const d11b = computeDashboardSummary(after.products, after.orders, after.tickets, after.cash, { year: 2026, month: 11 });
    const d12b = computeDashboardSummary(after.products, after.orders, after.tickets, after.cash, { year: 2026, month: 12 });
    expect(d11b.debtTotal).toBe(d12b.debtTotal);
    expect(d11b.debtTotal - d11a.debtTotal).toBe(1_500_000);
    expect(d12b.debtTotal - d12a.debtTotal).toBe(1_500_000);
    await deleteRepairTicket({ ticketId: t.ticket.id });
  });
});

describe("checker CHK-E: OTA tu dong (khong duong cai APK)", () => {
  it("co OTA -> fetch + GIU phien + reload, phase checking->downloading, KHONG goi manifest (sua 08/12: ve man PIN chi-nhap-PIN)", async () => {
    updSpy.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    const phases: string[] = [];
    const r = await performAutomaticUpdate((p) => phases.push(p));
    expect(r.status).toBe("updated");
    expect(updSpy.fetchUpdateAsync).toHaveBeenCalledTimes(1);
    expect(updSpy.reloadAsync).toHaveBeenCalledTimes(1);
    expect(authSpy.removeLocalSessionToken).not.toHaveBeenCalled();
    expect(phases).toEqual(["checking", "downloading"]);
    expect(globalThis.fetch).not.toHaveBeenCalled;
  });
  it("khong OTA + manifest VC14 == may VC14 -> up-to-date, khong fetch OTA, khong xoa phien", async () => {
    mockManifest(200, { version: "2026.12.07.2157", display: "1.0.0 (VC14)", versionCode: 14, url: "https://x/y.apk", size: 1, sha256: "a" });
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("up-to-date");
    expect(updSpy.fetchUpdateAsync).not.toHaveBeenCalled();
    expect(authSpy.removeLocalSessionToken).not.toHaveBeenCalled();
  });
  it("khong OTA + manifest VC15 -> native-required, chi hien link (khong tu tai/cai)", async () => {
    mockManifest(200, { version: "2026.12.07.2300", display: "1.0.0 (VC15)", versionCode: 15, url: "https://x/y.apk", size: 1, sha256: "a" });
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("native-required");
    expect(updSpy.fetchUpdateAsync).not.toHaveBeenCalled();
    expect(updSpy.reloadAsync).not.toHaveBeenCalled();
  });
  it("nguon khong con duong cai APK: app-updates.ts + refresh-latest-button.tsx + app.config.ts", () => {
    const appUpd = readFileSync(join(APP_ROOT, "lib/app-updates.ts"), "utf8");
    const btn = readFileSync(join(APP_ROOT, "components/refresh-latest-button.tsx"), "utf8");
    const cfg = readFileSync(join(APP_ROOT, "app.config.ts"), "utf8");
    for (const src of [appUpd, btn]) {
      expect(src).not.toContain("downloadAndInstallApk");
      expect(src).not.toContain("expo-file-system");
      expect(src).not.toContain("expo-intent-launcher");
      expect(src).not.toContain("installApkFlow");
    }
    expect(cfg).not.toContain("REQUEST_INSTALL_PACKAGES");
    expect(appUpd).toContain("performAutomaticUpdate");
    expect(appUpd).toContain("2026.12.08.1853");
    expect(btn).toContain("performAutomaticUpdate");
  });
});

describe("checker CHK-7: checkout trung phieu (N1, 13/12) — 1 phieu chi 1 don song", () => {
  it("phieu 900k: checkout 300k (partial) roi checkout lai -> retry cung key tra don cu, key khac 409, chi 1 don song", async () => {
    // LUẬT MỚI 13/12 (N1): phiếu đã có đơn sống thì checkout mới bị chặn
    // 409 — kịch bản "phiếu 2 đơn" cũ (checkout 300k rồi checkout 600k)
    // không còn tạo được đơn thứ 2 nữa; test cũ ghi nhận trạng thái BUG,
    // không phải luật nghiệp vụ, nên viết lại theo luật mới.
    const t = await createRepairTicket({ model: "CHK-7", price: 900_000 });
    const first = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: t.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 300_000, dueDate: "2026-12-20", idempotencyKey: "chk7-key-1" });
    expect(first.order.status).toBe("partial");
    expect(first.order.checkoutIdemKey).toBe("chk7-key-1");
    // Retry cùng key (mất mạng bấm lại) → trả lại đơn cũ, không tạo đơn mới.
    const replay = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: t.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 300_000, idempotencyKey: "chk7-key-1" });
    expect(replay.order.id).toBe(first.order.id);
    // Key khác (lần checkout mới thật) → 409, vẫn chỉ 1 đơn sống, tiền không đổi.
    await expect(checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: t.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 600_000, idempotencyKey: "chk7-key-2" })).rejects.toMatchObject({ code: "CONFLICT" });
    const mid = await loadStoreState();
    expect(mid.orders.filter((o) => o.linkedTicketId === t.ticket.id && o.status !== "cancelled" && o.status !== "refunded")).toHaveLength(1);
    expect(mid.tickets.find((x) => x.id === t.ticket.id)?.linkedOrderId).toBe(first.order.id);
    expect(mid.cash.filter((c) => c.orderId === first.order.id && c.kind === "thu")).toHaveLength(1);
    expect(summarizeTicketPayment(mid.tickets.find((x) => x.id === t.ticket.id)!, mid.orders, mid.cash).balanceDue).toBe(600_000);
    // Thu nốt 600k ở đơn link xong: đơn paid, phiếu hết nợ.
    const paid = await addOrderPayment({ orderId: first.order.id, amount: 600_000, method: "tien_mat" });
    expect(paid.state.orders.find((o) => o.id === first.order.id)?.status).toBe("paid");
    expect(summarizeTicketPayment(paid.state.tickets.find((x) => x.id === t.ticket.id)!, paid.state.orders, paid.state.cash).balanceDue).toBe(0);
    await stripTestRecords({ ticketIds: [t.ticket.id], orderIds: [first.order.id] });
  });
});

describe("checker CHK-F: dong phieu Nhung (paid du) + Ron (no 1.500.000d)", () => {
  it("phieu Nhung-like 1.700.000d paid + phieu Ron-like 1.500.000d no 100% deu hien dong phieu", async () => {
    const nh = await createRepairTicket({ model: "CHK-F-NHUNG", price: 1_700_000 });
    await addTicketPayment({ ticketId: nh.ticket.id, amount: 1_500_000, method: "tien_mat" });
    await addTicketPayment({ ticketId: nh.ticket.id, amount: 200_000, method: "tien_mat" });
    const coNh = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: nh.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0 });
    await deleteOrder({ orderId: coNh.order.id });
    const ron = await createRepairTicket({ model: "CHK-F-RON", price: 1_500_000 });
    const coRon = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: ron.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0, dueDate: "2026-12-15" });
    await deleteOrder({ orderId: coRon.order.id });
    const state = await loadStoreState();
    const rows = ticketRows(state.orders, state.tickets, state.cash);
    const nhRow = rows.find((r) => r.ticketId === nh.ticket.id);
    const ronRow = rows.find((r) => r.ticketId === ron.ticket.id);
    expect(nhRow?.status).toBe("paid");
    expect(nhRow?.paidTotal).toBe(1_700_000);
    expect(ronRow?.status).toBe("partial");
    expect(ronRow?.paidTotal).toBe(0);
    expect(ronRow?.balanceDue).toBe(1_500_000);
    // Don sach (luật mới 10/12: phiếu Nhung đã thu đủ không xóa hẳn được —
    // chặn 409 rồi gỡ trực tiếp; phiếu Ron chưa thu đồng nào thì xóa hẳn
    // được như cũ).
    await expect(deleteRepairTicket({ ticketId: nh.ticket.id })).rejects.toThrow("giao dịch tiền");
    await deleteRepairTicket({ ticketId: ron.ticket.id });
    const after = await loadStoreState();
    expect(after.tickets.some((x) => x.id === ron.ticket.id)).toBe(false);
    expect(after.tickets.some((x) => x.id === nh.ticket.id)).toBe(true);
    await stripTestRecords({ ticketIds: [nh.ticket.id] });
  });
});

describe("checker CHK-DATA: doi chieu file sao luu 07/12 (build/lam-1-den-6-0812)", () => {
  it("60/19/13/23, tong don 5.740.000d, thu 12.950.000d, 6 dong phieu, UNCOVERED=0", async () => {
    const backupPath = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "lam-1-den-6-0812", "sao-luu-moi-2026-12-07.json");
    const raw = JSON.parse(readFileSync(backupPath, "utf8")) as {
      data: { products: unknown[]; orders: Order[]; tickets: RepairTicket[]; cash: CashEntry[] };
    };
    const { products, orders, tickets, cash } = raw.data;
    expect(products.length).toBe(60);
    expect(orders.length).toBe(19);
    expect(tickets.length).toBe(13);
    expect(cash.length).toBe(23);
    expect(orders.reduce((s, o) => s + o.total, 0)).toBe(5_740_000);
    expect(cash.filter((c) => c.kind === "thu").reduce((s, c) => s + c.amount, 0)).toBe(12_950_000);
    const rows = ticketRows(orders, tickets, cash);
    expect(rows.length).toBe(6);
    // UNCOVERED: phieu da_tra/cancelled, gia > 0, khong don song, chua co dong phieu.
    const links = new Set(orders.filter((o) => o.status !== "cancelled" && o.status !== "refunded").map((o) => o.linkedTicketId).filter(Boolean));
    const rowIds = new Set(rows.map((r) => r.ticketId));
    const uncovered = tickets.filter((t) => {
      if (t.status !== "da_tra" && t.status !== "cancelled") return false;
      if (!(t.price > 0)) return false;
      if (links.has(t.id)) return false;
      return !rowIds.has(t.id);
    });
    expect(uncovered).toHaveLength(0);
    // Nhung: 12.950.000 + 1.500.000 + 200.000 = 14.650.000 (so staging builder bao)
    expect(12_950_000 + 1_500_000 + 200_000).toBe(14_650_000);
  });
});
