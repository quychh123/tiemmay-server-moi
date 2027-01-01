import { describe, expect, it } from "vitest";
import { appRouter } from "../server/routers";
import {
  checkoutOrder,
  exportStoreBackupPayload,
  filterPreviewForRole,
  loadStoreState,
  previewStoreBackup,
  upsertProduct,
} from "../server/tiemmay-store";
import { stripTestRecords } from "./strip-test-records";
import type { BackupReconciliationPreview } from "../shared/backup-codec";

// Lọc previewBackup cho SALES (09/12, đợt preview-sales-0812 — V-1 đợt
// quyền-cũ 013163d5): SALES xem trước được như luật cũ
// (server.js:3603 /api/restore/preview chỉ auth, trả số đếm), nhưng preview
// mới trả thêm số tài chính nên phải lọc lời/vốn/tồn qua
// filterPreviewForRole (cùng mẫu filterStateForRole).
// PHẢI FAIL trên code cũ (main 013163d5): previewBackup là
// internalAdminProcedure nên SALES bị FORBIDDEN.
// applyBackup GIỮ ADMIN-only (không đụng đợt này).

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

const ZEROED_KEYS = ["grossProfit", "netProfit", "vonBan", "stockValue"] as const;

function walkNumbers(v: unknown, out: Array<{ key: string; value: number }> = []) {
  if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (typeof x === "number") out.push({ key: k, value: x });
      else walkNumbers(x, out);
    }
  }
  return out;
}

function fakePreview(): BackupReconciliationPreview {
  return {
    exportedAt: "2026-12-08T00:00:00.000Z",
    storeId: "tiemmay",
    scope: "kho",
    diffs: {
      products: { label: "Sản phẩm", currentCount: 1, incomingCount: 2, toAddCount: 1, existingSameCount: 1, existingDifferentCount: 0 },
      orders: { label: "Đơn hàng", currentCount: 1, incomingCount: 1, toAddCount: 0, existingSameCount: 1, existingDifferentCount: 0 },
      tickets: { label: "Phiếu sửa chữa", currentCount: 0, incomingCount: 0, toAddCount: 0, existingSameCount: 0, existingDifferentCount: 0 },
      cash: { label: "Dòng sổ quỹ", currentCount: 1, incomingCount: 1, toAddCount: 0, existingSameCount: 1, existingDifferentCount: 0 },
      botDrafts: { label: "Nháp giỏ Bot", currentCount: 0, incomingCount: 0, toAddCount: 0, existingSameCount: 0, existingDifferentCount: 0 },
      botTicketDrafts: { label: "Nháp phiếu Bot", currentCount: 0, incomingCount: 0, toAddCount: 0, existingSameCount: 0, existingDifferentCount: 0 },
    },
    replaceGuardTriggered: false,
    incomingFinancials: {
      year: 2026,
      revenue: 1_050_000,
      grossProfit: 123_456,
      netProfit: 111_111,
      thu: 1_050_000,
      chiCash: 50_000,
      vonBan: 234_567,
      allTimeBalance: 1_000_000,
      debtTotal: 200_000,
      stockValue: 345_678,
      reconciled: true,
      refundedOrderCount: 0,
      partialOrderCount: 1,
    },
    mergedFinancials: {
      year: 2026,
      revenue: 1_050_000,
      grossProfit: 123_456,
      netProfit: 111_111,
      allTimeBalance: 1_000_000,
      debtTotal: 200_000,
      stockValue: 345_678,
      reconciled: true,
    },
  };
}

describe("PREVIEW-SALES 09/12 — previewBackup mo cho SALES, loc loi/von/ton", () => {
  it("PV-1: filterPreviewForRole — SALES an 0 loi/von/ton, giu so dem + tien thu; ADMIN nguyen ven", () => {
    const p = fakePreview();
    const sales = filterPreviewForRole(p, "SALES");
    // Số lời/vốn/tồn = 0 ở cả 2 khối tài chính.
    expect(sales.incomingFinancials.grossProfit).toBe(0);
    expect(sales.incomingFinancials.netProfit).toBe(0);
    expect(sales.incomingFinancials.vonBan).toBe(0);
    expect(sales.incomingFinancials.stockValue).toBe(0);
    expect(sales.mergedFinancials.grossProfit).toBe(0);
    expect(sales.mergedFinancials.netProfit).toBe(0);
    expect(sales.mergedFinancials.stockValue).toBe(0);
    // Số đếm + tiền thu giữ nguyên.
    expect(sales.diffs.products.incomingCount).toBe(2);
    expect(sales.diffs.orders.incomingCount).toBe(1);
    expect(sales.incomingFinancials.revenue).toBe(1_050_000);
    expect(sales.incomingFinancials.thu).toBe(1_050_000);
    expect(sales.incomingFinancials.chiCash).toBe(50_000);
    expect(sales.incomingFinancials.allTimeBalance).toBe(1_000_000);
    expect(sales.incomingFinancials.debtTotal).toBe(200_000);
    expect(sales.mergedFinancials.revenue).toBe(1_050_000);
    // Quét toàn bộ response: không còn số lời/vốn/tồn nào khác 0.
    for (const { key, value } of walkNumbers(sales)) {
      if ((ZEROED_KEYS as readonly string[]).includes(key)) expect(value).toBe(0);
    }
    // ADMIN trả đúng object gốc, không lọc.
    expect(filterPreviewForRole(p, "ADMIN")).toBe(p);
    // Role lạ/không có cũng lọc như SALES (fail-closed).
    expect(filterPreviewForRole(p, undefined).incomingFinancials.vonBan).toBe(0);
  });

  it("PV-2: SALES goi previewBackup qua router — PASS, response loc sach von/loi; ADMIN thay du", async () => {
    // File sao lưu scope kho (đủ vốn) do ADMIN xuất — SALES xem trước file
    // này cũng không được thấy vốn, vì lọc tính trên số đã tính xong.
    // Vòng 51 động hóa fixture ngày: tạo đơn thu đủ HÔM NAY để
    // vonBan năm hiện tại > 0 (seed gốc tháng 12/2026 qua năm
    // không còn vốn năm nay), số lọc SALES giữ nguyên luật.
    const prod51 = await upsertProduct({
      name: `TEST-PV51-${Date.now()}`, kind: "phu_kien", cost: 300_000, price: 500_000, qty: 5,
    });
    const co51 = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod51.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 500_000,
    });
    try {
    const state = await loadStoreState();
    const payload = await exportStoreBackupPayload("ADMIN");
    expect(state.products.length).toBeGreaterThan(0);
    const rawText = JSON.stringify(payload);

    const sales = appRouter.createCaller(SALES_CTX);
    const admin = appRouter.createCaller(ADMIN_CTX);
    const salesPreview = await sales.tiemmay.previewBackup({ rawText });
    const adminPreview = await admin.tiemmay.previewBackup({ rawText });
    const unfiltered = await previewStoreBackup(payload);

    // ADMIN thấy đúng số chưa lọc.
    expect(adminPreview).toEqual(unfiltered);
    // Có vốn thật để lọc (seed có món tồn giá vốn + đơn có costBasisTotal).
    expect(adminPreview.incomingFinancials.stockValue).toBeGreaterThan(0);
    expect(adminPreview.incomingFinancials.vonBan).toBeGreaterThan(0);
    // SALES: chỉ 7 số lời/vốn/tồn về 0, còn lại khớp ADMIN.
    expect(salesPreview).toEqual({
      ...adminPreview,
      incomingFinancials: {
        ...adminPreview.incomingFinancials,
        grossProfit: 0,
        netProfit: 0,
        vonBan: 0,
        stockValue: 0,
      },
      mergedFinancials: {
        ...adminPreview.mergedFinancials,
        grossProfit: 0,
        netProfit: 0,
        stockValue: 0,
      },
    });
    // SALES vẫn xem trước được số món/đơn/phiếu/tiền thu.
    expect(salesPreview.diffs.products.incomingCount).toBe(adminPreview.diffs.products.incomingCount);
    expect(salesPreview.diffs.orders.incomingCount).toBe(adminPreview.diffs.orders.incomingCount);
    expect(salesPreview.diffs.tickets.incomingCount).toBe(adminPreview.diffs.tickets.incomingCount);
    expect(salesPreview.diffs.cash.incomingCount).toBe(adminPreview.diffs.cash.incomingCount);
    expect(salesPreview.incomingFinancials.revenue).toBe(adminPreview.incomingFinancials.revenue);
    expect(salesPreview.incomingFinancials.thu).toBe(adminPreview.incomingFinancials.thu);
    expect(salesPreview.incomingFinancials.debtTotal).toBe(adminPreview.incomingFinancials.debtTotal);
    for (const { key, value } of walkNumbers(salesPreview)) {
      if ((ZEROED_KEYS as readonly string[]).includes(key)) expect(value).toBe(0);
    }
    } finally {
      await stripTestRecords({ orderIds: [co51.order.id], productIds: [prod51.product.id] });
    }
  });

  it("PV-3: duong loi — file sai bi tu choi; applyBackup van ADMIN-only (ca mode sai)", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    const admin = appRouter.createCaller(ADMIN_CTX);
    // File rác: không giải mã được (không phải JSON/.hqbak hợp lệ).
    await expect(sales.tiemmay.previewBackup({ rawText: "khong-phai-file-sao-luu" })).rejects.toThrow();
    await expect(admin.tiemmay.previewBackup({ rawText: "khong-phai-file-sao-luu" })).rejects.toThrow();
    // Input quá ngắn: zod chặn trước khi giải mã.
    await expect(sales.tiemmay.previewBackup({ rawText: "x" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    // applyBackup vẫn ADMIN-only: SALES bị FORBIDDEN kể cả mode hợp lệ lẫn mode sai.
    const payload = await exportStoreBackupPayload("ADMIN");
    const rawText = JSON.stringify(payload);
    await expect(
      sales.tiemmay.applyBackup({ rawText, mode: "merge_safe" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      sales.tiemmay.applyBackup({ rawText, mode: "sai_mode" as never }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    // ADMIN với mode sai: zod chặn (BAD_REQUEST), không chạy khôi phục.
    await expect(
      admin.tiemmay.applyBackup({ rawText, mode: "sai_mode" as never }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
