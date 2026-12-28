import { beforeEach, describe, expect, it, vi } from "vitest";
import * as fs from "node:fs";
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

// Probe gộp đợt 07/12 (chạy trên code server thật, store trong bộ nhớ —
// KHÔNG mock lỏng): (a) trả máy còn nợ -> tạo đơn; (b) trả trước đủ rồi
// trả máy -> dòng phiếu, không sinh đơn trùng; (c) xóa hẳn 1 phiếu ghi
// nhầm -> phiếu + sổ quỹ + đơn biến mất; (d) nợ toàn thời gian không đổi
// khi chuyển tháng; (e) OTA tự động. Mọi bản ghi test mang tiền tố
// TEST-PROBE và được dọn cuối mỗi test (luật mới 10/12: cụm đã có tiền
// không xóa hẳn được nữa — chặn 409 rồi gỡ trực tiếp bản ghi test).
const platformOS = vi.hoisted(() => ({ current: "android" }));
const buildVersion = vi.hoisted(() => ({ current: "14" }));
const authMocks = vi.hoisted(() => ({
  removeLocalSessionToken: vi.fn(async () => {}),
  clearLocalUserInfo: vi.fn(async () => {}),
  removeSessionToken: vi.fn(async () => {}),
  clearUserInfo: vi.fn(async () => {}),
}));
const updatesMocks = vi.hoisted(() => ({
  isEnabled: true,
  checkForUpdateAsync: vi.fn(async () => ({ isAvailable: false })),
  fetchUpdateAsync: vi.fn(async () => {}),
  reloadAsync: vi.fn(async () => {}),
}));

vi.mock("react-native", () => ({
  Platform: { get OS() { return platformOS.current; } },
}));
vi.mock("@/lib/_core/auth", () => authMocks);
vi.mock("expo-updates", () => updatesMocks);
// Chỉ để đối chứng cũ/mới: code cũ import 2 module này (luồng tải APK),
// code mới đã xóa hẳn. Mock sẵn để trên code cũ probe fail đúng chỗ
// "không có export performAutomaticUpdate" thay vì fail import native.
vi.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  createDownloadResumable: vi.fn(),
  getContentUriAsync: vi.fn(async () => "content://expo-files/TiemMay-cap-nhat.apk"),
  getInfoAsync: vi.fn(async () => ({ exists: true, uri: "file:///cache/TiemMay-cap-nhat.apk", size: 55204354 })),
}));
vi.mock("expo-intent-launcher", () => ({
  startActivityAsync: vi.fn(async () => ({ resultCode: 0 })),
}));
vi.mock("expo-application", () => ({
  get nativeBuildVersion() { return buildVersion.current; },
}));

import { APP_CODE_VERSION, performAutomaticUpdate } from "@/lib/app-updates";

function combinedOrderKeys(orders: readonly Order[], tickets: readonly RepairTicket[], cash: readonly CashEntry[]) {
  const rows = buildTicketOnlyOrderRows(orders, tickets, cash);
  return {
    orderIds: new Set(orders.map((o) => o.id)),
    ticketRowIds: new Set(rows.map((r) => r.ticketId)),
    ticketRows: rows,
  };
}

const MANIFEST_VC14 = {
  version: "2026.12.07.2157",
  display: "1.0.0 (VC14)",
  notes: "Bản VC14.",
  url: "https://expo.dev/artifacts/eas/ICxninknpAVopieag4VEFzqu-55aKK6sTmU80pkwkRw.apk",
  versionCode: 14,
  size: 55261030,
  sha256: "2bd8a5a722f9fb3f960168f506be72fb2c60db88a822ea3265dc4166f61c1af2",
};

beforeEach(() => {
  vi.clearAllMocks();
  platformOS.current = "android";
  buildVersion.current = "14";
  updatesMocks.isEnabled = true;
  updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: false });
});

describe("PROBE-A: tra may con no > 0 -> checkout tao don, hien trong Don hang", () => {
  it("phieu 1tr, tra truoc 400k, tra may thu them 200k -> don partial 400k no, khong dong phieu trung", async () => {
    const created = await createRepairTicket({ model: "TEST-PROBE-A", price: 1_000_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 400_000, method: "tien_mat" });
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 200_000,
      dueDate: "2026-12-20",
    });
    expect(checkout.order.status).toBe("partial");
    expect(checkout.order.linkedTicketId).toBe(created.ticket.id);
    const state = await loadStoreState();
    const combined = combinedOrderKeys(state.orders, state.tickets, state.cash);
    expect(combined.orderIds.has(checkout.order.id)).toBe(true);
    expect(combined.ticketRowIds.has(created.ticket.id)).toBe(false);
    const sum = summarizeTicketPayment(
      state.tickets.find((t) => t.id === created.ticket.id)!,
      state.orders,
      state.cash,
    );
    expect(sum.paidTotal).toBe(600_000);
    expect(sum.balanceDue).toBe(400_000);
    // Don sach (luật mới 10/12: cụm đã có tiền không xóa hẳn được).
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toThrow("giao dịch tiền");
    await stripTestRecords({ ticketIds: [created.ticket.id], orderIds: [checkout.order.id] });
  });
});

describe("PROBE-B: tra truoc du roi tra may -> dong phieu trong Don hang, khong sinh don trung", () => {
  it("phieu 600k tra truoc du, tra may -> khong don moi, dong phieu 'paid' 600k", async () => {
    const before = await loadStoreState();
    const orderCountBefore = before.orders.length;
    const created = await createRepairTicket({ model: "TEST-PROBE-B", price: 600_000 });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 600_000, method: "tien_mat" });
    const co = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: created.ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0 });
    await deleteOrder({ orderId: co.order.id });
    const state = await loadStoreState();
    const returned = { ticket: state.tickets.find((x) => x.id === created.ticket.id)! };
    expect(returned.ticket.status).toBe("da_tra");
    expect(returned.ticket.linkedOrderId ?? null).toBe(null);
    expect(state.orders.length).toBe(orderCountBefore);
    const combined = combinedOrderKeys(state.orders, state.tickets, state.cash);
    expect(combined.ticketRowIds.has(created.ticket.id)).toBe(true);
    const row = combined.ticketRows.find((r) => r.ticketId === created.ticket.id)!;
    expect(row.status).toBe("paid");
    expect(row.paidTotal).toBe(600_000);
    expect(row.balanceDue).toBe(0);
    // Don sach (luật mới 10/12: phiếu đã trả trước không xóa hẳn được).
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toThrow("giao dịch tiền");
    await stripTestRecords({ ticketIds: [created.ticket.id] });
  });
});

describe("PROBE-C: xoa han 1 phieu ghi nham -> phieu + so quy + don bien mat khong dau vet", () => {
  it("phieu 1,7tr (pin + man kho) + tra truoc 500k + don 1,2tr -> LUAT MOI 10/12: cum da co tien KHONG xoa han (409); cum chua co tien thi xoa han, kho hoan dung 1 lan", async () => {
    const pin = await upsertProduct({ name: "TEST-PROBE-C-PIN", kind: "pin", cost: 300_000, price: 500_000, qty: 2 });
    const part = await upsertProduct({ name: "TEST-PROBE-C-MAN", kind: "linh_kien", cost: 400_000, price: 700_000, qty: 2 });
    const created = await createRepairTicket({
      model: "TEST-PROBE-C",
      parts: [
        { name: "Pin", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" },
        { name: "Man", cost: 400_000, sale: 700_000, productId: part.product.id, src: "kho" },
      ],
      price: 1_700_000,
    });
    await addTicketPayment({ ticketId: created.ticket.id, amount: 500_000, method: "tien_mat" });
    const checkout = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 1_200_000,
    });
    // Cụm đã có tiền: xóa bị chặn 409, phiếu + đơn + tiền còn nguyên, kho không hoàn.
    await expect(deleteRepairTicket({ ticketId: created.ticket.id })).rejects.toThrow("giao dịch tiền");
    const blocked = await loadStoreState();
    expect(blocked.tickets.some((t) => t.id === created.ticket.id)).toBe(true);
    expect(blocked.orders.some((o) => o.id === checkout.order.id)).toBe(true);
    expect(blocked.cash.some((c) => c.ticketId === created.ticket.id)).toBe(true);
    expect(blocked.cash.some((c) => c.orderId === checkout.order.id)).toBe(true);
    expect(blocked.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    expect(blocked.products.find((p) => p.id === part.product.id)?.qty).toBe(1);
    // Cụm chưa có tiền: checkout 0đ trừ kho (1 → 0), xóa hẳn cả cụm, kho
    // hoàn đúng 1 lần (0 → 1), không dấu vết.
    const created2 = await createRepairTicket({
      model: "TEST-PROBE-C0",
      parts: [
        { name: "Pin", cost: 300_000, sale: 500_000, productId: pin.product.id, src: "kho" },
        { name: "Man", cost: 400_000, sale: 700_000, productId: part.product.id, src: "kho" },
      ],
      price: 1_700_000,
    });
    const checkout2 = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created2.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
    });
    const deleted = await deleteRepairTicket({ ticketId: created2.ticket.id });
    const after = deleted.state;
    expect(after.tickets.some((t) => t.id === created2.ticket.id)).toBe(false);
    expect(after.orders.some((o) => o.id === checkout2.order.id)).toBe(false);
    expect(after.cash.some((c) => c.ticketId === created2.ticket.id)).toBe(false);
    expect(after.cash.some((c) => c.orderId === checkout2.order.id)).toBe(false);
    expect(after.products.find((p) => p.id === pin.product.id)?.qty).toBe(1);
    expect(after.products.find((p) => p.id === part.product.id)?.qty).toBe(1);
    expect(deleted.cashIds.length).toBe(0);
    expect(deleted.orderIds).toEqual([checkout2.order.id]);
    await stripTestRecords({ ticketIds: [created.ticket.id], orderIds: [checkout.order.id] });
  });
});

describe("PROBE-D: no toan thoi gian khong doi khi chuyen thang", () => {
  it("phieu no 1,5tr (Ron): Dashboard T11 va T12 co debtTotal bang nhau, tang dung 1,5tr so voi truoc", async () => {
    const before = await loadStoreState();
    const debtBefore = computeDashboardSummary(before.products, before.orders, before.tickets, before.cash, {
      year: 2026,
      month: 11,
    }).debtTotal;
    const created = await createRepairTicket({ model: "TEST-PROBE-D", price: 1_500_000 });
    await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
      dueDate: "2026-12-15",
    });
    const state = await loadStoreState();
    const debtNov = computeDashboardSummary(state.products, state.orders, state.tickets, state.cash, {
      year: 2026,
      month: 11,
    }).debtTotal;
    const debtDec = computeDashboardSummary(state.products, state.orders, state.tickets, state.cash, {
      year: 2026,
      month: 12,
    }).debtTotal;
    expect(debtNov).toBe(debtDec);
    expect(debtNov - debtBefore).toBe(1_500_000);
    expect(debtDec - debtBefore).toBe(1_500_000);
    await deleteRepairTicket({ ticketId: created.ticket.id });
  });
});

describe("PROBE-E: OTA tu dong (performAutomaticUpdate)", () => {
  it("co OTA -> fetch + GIU phien + reload, KHONG goi manifest (sua 08/12: ve man PIN chi-nhap-PIN)", async () => {
    updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    const fetchSpy = vi.fn(async () => {
      throw new Error("manifest must not be called when OTA is available");
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    const phases: string[] = [];
    const r = await performAutomaticUpdate((p) => phases.push(p));
    expect(r).toEqual({ status: "updated" });
    expect(updatesMocks.fetchUpdateAsync).toHaveBeenCalledTimes(1);
    expect(authMocks.removeLocalSessionToken).not.toHaveBeenCalled();
    expect(updatesMocks.reloadAsync).toHaveBeenCalledTimes(1);
    expect(phases).toEqual(["checking", "downloading"]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it("khong OTA + manifest bang versionCode (VC14) -> up-to-date, khong fetch OTA, khong xoa phien", async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => MANIFEST_VC14,
    })) as unknown as typeof fetch;
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("up-to-date");
    if (r.status === "up-to-date") expect(r.installed.display).toBe(`1.0.0 (VC14) · BẢN ${APP_CODE_VERSION}`);
    expect(updatesMocks.fetchUpdateAsync).not.toHaveBeenCalled();
    expect(authMocks.removeLocalSessionToken).not.toHaveBeenCalled();
  });
});

describe("PROBE-CHK7 (13/12, N1): 1 phieu chi 1 don song", () => {
  it("don partial 400k roi checkout lai -> key khac 409, link giu don duy nhat; thu not o don link thi paid", async () => {
    // LUẬT MỚI 13/12 (N1): kịch bản "phiếu 2 đơn sống" cũ không còn tạo
    // được nữa — checkout lần 2 cho cùng phiếu bị chặn 409.
    const created = await createRepairTicket({ model: "TEST-PROBE-CHK7", price: 1_000_000 });
    const onlyOrder = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: created.ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 400_000,
      dueDate: "2026-12-20",
      idempotencyKey: "probe-chk7-key-1",
    });
    expect(onlyOrder.order.status).toBe("partial");
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId: created.ticket.id, qty: 1 }],
        method: "tien_mat",
        paidAmount: 600_000,
        idempotencyKey: "probe-chk7-key-2",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    const mid = await loadStoreState();
    expect(mid.orders.filter((o) => o.linkedTicketId === created.ticket.id)).toHaveLength(1);
    expect(mid.tickets.find((t) => t.id === created.ticket.id)?.linkedOrderId).toBe(onlyOrder.order.id);
    const paid = await addOrderPayment({ orderId: onlyOrder.order.id, amount: 600_000, method: "tien_mat" });
    expect(paid.state.orders.find((o) => o.id === onlyOrder.order.id)?.status).toBe("paid");
    await stripTestRecords({ ticketIds: [created.ticket.id], orderIds: [onlyOrder.order.id] });
  });
});

describe("PROBE-DATA-CU: doi chieu file sao luu 17:14 (ban SAO, khong sua file goc)", () => {
  it("60 mon / 19 don / 13 phieu / 23 dong tien; tong don 5.740.000d; thu 12.950.000d; 6 dong phieu hien du, UNCOVERED = 0", () => {
    const raw = JSON.parse(
      fs.readFileSync("/home/hatch/workspace/build/gop-full-0712/sao-luu-copy-0712.json", "utf8"),
    ) as {
      data: { products: unknown[]; orders: Order[]; tickets: RepairTicket[]; cash: CashEntry[] };
    };
    const { products, orders, tickets, cash } = raw.data;
    expect(products.length).toBe(60);
    expect(orders.length).toBe(19);
    expect(tickets.length).toBe(13);
    expect(cash.length).toBe(23);
    expect(orders.reduce((s, o) => s + o.total, 0)).toBe(5_740_000);
    expect(cash.filter((c) => c.kind === "thu").reduce((s, c) => s + c.amount, 0)).toBe(12_950_000);
    // Staging sau 17:14 ghi lai 2 dong Nhung (1.500.000 + 200.000) -> thu 14.650.000.
    expect(12_950_000 + 1_500_000 + 200_000).toBe(14_650_000);
    const rows = buildTicketOnlyOrderRows(orders, tickets, cash);
    expect(rows.length).toBe(6);
    // UNCOVERED: phieu da tra, co gia > 0, khong don song, nhung khong co dong phieu.
    const liveOrderIds = new Set(orders.filter((o) => o.status !== "cancelled" && o.status !== "refunded").map((o) => o.id));
    const rowIds = new Set(rows.map((r) => r.ticketId));
    const hasLiveOrder = (t: RepairTicket) =>
      (typeof t.linkedOrderId === "string" && liveOrderIds.has(t.linkedOrderId)) ||
      (typeof t.payOrderId === "string" && liveOrderIds.has(t.payOrderId));
    const uncovered = tickets.filter(
      (t) => t.status === "da_tra" && t.price > 0 && !hasLiveOrder(t) && !rowIds.has(t.id),
    );
    expect(uncovered).toEqual([]);
  });
});
