/**
 * stk-vietqr-1412.test.ts — đường sửa STK + chặn QR số mẫu (14/12).
 *
 * Bối cảnh: STK thật mất khi chuyển máy chủ 07/12 (sao lưu không mang
 * bank, app không có đường sửa) nên QR tạo từ STK mẫu seed. Đợt này:
 * ADMIN sửa dataset.bank ở màn Tài khoản, bank seed/chưa cấu hình thì
 * không hiện VietQR/Chép STK, sao lưu mới mang bank thật, khôi phục từ
 * backup cũ không đè bank hiện tại.
 *
 * Đối chứng âm: trên code cũ test này FAIL (không có updateStoreBank /
 * isConfiguredStoreBank, buildVietQrImageUrl vẫn tạo QR từ seed).
 * Số tài khoản trong test là số bịa cho test, không phải số thật.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appRouter } from "../server/routers";
import {
  applyStoreBackup,
  exportStoreBackupPayload,
  loadStoreState,
  updateStoreBank,
} from "../server/tiemmay-store";
import {
  createHqBackupPayload,
  normalizeBackupToDataset,
} from "../shared/backup-codec";
import {
  buildVietQrImageUrl,
  isConfiguredStoreBank,
  SEED_STORE_BANK,
  type StoreBankInfo,
} from "../shared/money-engine";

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

const TEST_BANK: StoreBankInfo = { bin: "970436", account: "1234567890", name: "CHU TK TEST" };

let originalBank: StoreBankInfo;
beforeEach(async () => {
  originalBank = { ...(await loadStoreState()).bank };
});
afterEach(async () => {
  // Trả bank về trạng thái trước test (memory mode: sửa trực tiếp object).
  (await loadStoreState()).bank = { ...originalBank };
});

describe("STK 14/12 — nhận diện seed + chặn QR số mẫu", () => {
  it("seed/chưa cấu hình = chưa cài; bank thật = đã cài", () => {
    expect(isConfiguredStoreBank(SEED_STORE_BANK)).toBe(false);
    expect(isConfiguredStoreBank(undefined)).toBe(false);
    expect(isConfiguredStoreBank({ bin: "", account: "", name: "" })).toBe(false);
    expect(isConfiguredStoreBank({ bin: "970436", account: "123", name: "A" })).toBe(false);
    expect(isConfiguredStoreBank(TEST_BANK)).toBe(true);
  });

  it("buildVietQrImageUrl: seed → null, bank thật → URL chứa đúng STK", () => {
    expect(buildVietQrImageUrl(SEED_STORE_BANK, 100_000, "DH1")).toBeNull();
    const url = buildVietQrImageUrl(TEST_BANK, 100_000, "DH1");
    expect(url).toContain(`970436-${TEST_BANK.account}-compact2.png`);
    expect(url).toContain("amount=100000");
  });

  it("UI khóa guard: modal ẩn Chép STK + dòng nhắc khi chưa cài, Bán nhanh ẩn nút với SALES", () => {
    const modal = readFileSync(path.join(__dirname, "../components/vietqr-modal.tsx"), "utf8");
    expect(modal).toContain("isConfiguredStoreBank(bank)");
    expect(modal).toContain("Chưa cài STK — vào Tài khoản để nhập");
    expect(modal).toContain("{bankConfigured ? (");
    const sales = readFileSync(path.join(__dirname, "../app/(tabs)/sales.tsx"), "utf8");
    expect(sales).toContain("isConfiguredStoreBank(dataset?.bank) || isAdmin");
    const accounts = readFileSync(path.join(__dirname, "../app/(tabs)/accounts.tsx"), "utf8");
    expect(accounts).toContain("STK nhận chuyển khoản (VietQR)");
    expect(accounts).toContain("maskAccount(bank.account)");
    expect(accounts).toContain("trpc.tiemmay.updateBank.useMutation()");
  });
});

describe("STK 14/12 — procedure sửa bank", () => {
  it("SALES gọi updateBank bị chặn FORBIDDEN", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    await expect(sales.tiemmay.updateBank(TEST_BANK)).rejects.toThrow(/ADMIN/);
  });

  it("ADMIN sửa được, dataset.bank đổi theo", async () => {
    const admin = appRouter.createCaller(ADMIN_CTX);
    const res = await admin.tiemmay.updateBank(TEST_BANK);
    expect(res.bank).toEqual(TEST_BANK);
    expect((await loadStoreState()).bank).toEqual(TEST_BANK);
  });

  it("validate lỗi tiếng Việt: BIN, STK chữ, tên trống, STK mẫu", async () => {
    await expect(updateStoreBank({ bin: "123", account: "1234567890", name: "A" })).rejects.toThrow(
      "Mã ngân hàng (BIN) phải gồm đúng 6 chữ số.",
    );
    await expect(updateStoreBank({ bin: "970436", account: "12AB567890", name: "A" })).rejects.toThrow(
      "Số tài khoản chỉ gồm chữ số, dài từ 6 đến 20 số.",
    );
    await expect(updateStoreBank({ bin: "970436", account: "1234567890", name: "  " })).rejects.toThrow(
      "Tên chủ tài khoản không được để trống.",
    );
    await expect(updateStoreBank({ ...SEED_STORE_BANK })).rejects.toThrow(/STK mẫu/);
  });
});

describe("STK 14/12 — sao lưu/khôi phục không mất bank", () => {
  it("backup kho mang bank thật; scope ban + bank seed không mang", async () => {
    await updateStoreBank(TEST_BANK);
    const kho = await exportStoreBackupPayload("ADMIN");
    expect(kho.data.bank).toEqual(TEST_BANK);
    const ban = await exportStoreBackupPayload("SALES");
    expect(ban.data.bank).toBeUndefined();

    (await loadStoreState()).bank = { ...SEED_STORE_BANK };
    const seedBackup = await exportStoreBackupPayload("ADMIN");
    expect(seedBackup.data.bank).toBeUndefined();
  });

  it("khôi phục backup cũ không có bank (merge_safe) giữ bank hiện tại", async () => {
    await updateStoreBank(TEST_BANK);
    const oldPayload = createHqBackupPayload({
      rev: 1,
      storeId: "tiemmay",
      storeName: "T",
      bank: { ...SEED_STORE_BANK },
      products: [],
      orders: [],
      tickets: [],
      cash: [],
      tomb: {},
    });
    expect(oldPayload.data.bank).toBeUndefined();
    const res = await applyStoreBackup({ payload: oldPayload, mode: "merge_safe" });
    expect(res.state.bank).toEqual(TEST_BANK);
  });

  it("đang seed + backup có bank thật (merge_safe) nhận bank từ file", async () => {
    (await loadStoreState()).bank = { ...SEED_STORE_BANK };
    const payload = createHqBackupPayload({
      rev: 1,
      storeId: "tiemmay",
      storeName: "T",
      bank: { ...TEST_BANK },
      products: [],
      orders: [],
      tickets: [],
      cash: [],
      tomb: {},
    });
    expect(normalizeBackupToDataset(payload).bankFromBackup).toEqual(TEST_BANK);
    const res = await applyStoreBackup({ payload, mode: "merge_safe" });
    expect(res.state.bank).toEqual(TEST_BANK);
  });

  it("backup chứa bank mẫu bị coi như không có bank", () => {
    const payload = createHqBackupPayload({
      rev: 1,
      storeId: "tiemmay",
      storeName: "T",
      bank: { ...TEST_BANK },
      products: [],
      orders: [],
      tickets: [],
      cash: [],
      tomb: {},
    });
    payload.data.bank = { ...SEED_STORE_BANK };
    expect(normalizeBackupToDataset(payload).bankFromBackup).toBeNull();
  });
});
