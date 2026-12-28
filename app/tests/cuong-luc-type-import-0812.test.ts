import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { adaptRawProduct, normalizeBackupToDataset } from "../shared/backup-codec";
import { cuongLucTypeLabel, normalizeCuongLucType } from "../shared/money-engine";
import {
  applyStoreBackup,
  deleteProduct,
  filterStateForRole,
  loadStoreState,
  restoreFromSnapshotId,
  upsertProduct,
} from "../server/tiemmay-store";

// Sửa V1 (08/12, CHK-V1-01): `type` cường lực phải đi qua ĐƯỜNG IMPORT
// (sao lưu -> adaptRawProduct -> applyStoreBackup -> getState -> thẻ hiển
// thị), không chỉ helper/label. Test đợt trước chỉ kiểm helper + code tĩnh
// nên lỗi lọt: adaptRawProduct không copy `type`, 25/25 cường lực sau
// import thật đều mất `type`.
// Test này phải FAIL trên code cũ (adaptRawProduct bỏ `type`, upsertProduct
// không nhận `type`) và PASS trên code mới. Chạy với DATABASE_URL trỏ DB
// test riêng (như các test V2/V3/V4); phần adaptRawProduct không cần DB.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// File sao lưu thật 07/12 (60 món / 19 đơn / 13 phiếu / 23 dòng tiền),
// 25 cường lực đều có `type` (thuong 10 / cnt 15).
const backupPath = join(root, "..", "..", "lam-1-den-6-0812", "sao-luu-moi-2026-12-07.json");

// 4 món tên "Loại thường" nhưng type=cnt — không có nhãn loại thì hiển thị
// y hệt món thường (lỗi thật checker chụp được).
const LOAI_THUONG_NHUNG_CNT = ["PK-LT-XR11", "PK-LT-XXS11P", "PK-LT-IP13", "PK-LT-XSM11PRM"];

describe("V1-fix adaptRawProduct giu type", () => {
  it("V1F-0: normalizeCuongLucType chi nhan thuong/cnt", () => {
    expect(normalizeCuongLucType("thuong")).toBe("thuong");
    expect(normalizeCuongLucType("CNT")).toBe("cnt");
    expect(normalizeCuongLucType("  cnt  ")).toBe("cnt");
    expect(normalizeCuongLucType("")).toBeUndefined();
    expect(normalizeCuongLucType(undefined)).toBeUndefined();
    expect(normalizeCuongLucType("la")).toBeUndefined();
  });

  it("V1F-1: adaptRawProduct copy type thuong/cnt, chuan hoa hoa/thuong", () => {
    const cnt = adaptRawProduct({ id: "p1", name: "King Kong", kind: "cuong_luc", type: "cnt" });
    expect(cnt).not.toBeNull();
    expect(cnt!.type).toBe("cnt");
    expect(cuongLucTypeLabel(cnt!.type)).toBe("Chống nhìn trộm");
    const thuong = adaptRawProduct({ id: "p2", name: "King Kong", kind: "cuong_luc", type: "THUONG" });
    expect(thuong!.type).toBe("thuong");
    expect(cuongLucTypeLabel(thuong!.type)).toBe("Thường");
  });

  it("V1F-2: mon khong co type / type la thi KHONG co key type (khong ep)", () => {
    const noType = adaptRawProduct({ id: "p3", name: "Day sac", kind: "phu_kien" });
    expect(noType).not.toBeNull();
    expect("type" in noType!).toBe(false);
    const weird = adaptRawProduct({ id: "p4", name: "King Kong", kind: "cuong_luc", type: "la" });
    expect("type" in weird!).toBe(false);
  });
});

describe("V1-fix upsertProduct nhan va luu type", () => {
  it("V1F-3: tao mon co type -> luu duoc; sua khong gui type -> giu nguyen; sua gui type moi -> doi; gui rong -> xoa", async () => {
    const created = await upsertProduct({
      name: "TEST-V1F-KK", kind: "cuong_luc", model: "iPhone 13", type: "cnt",
      cost: 5_800, price: 70_000, qty: 1,
    });
    expect(created.product.type).toBe("cnt");
    try {
      const kept = await upsertProduct({
        id: created.product.id, name: "TEST-V1F-KK", kind: "cuong_luc",
        cost: 5_800, price: 70_000, qty: 1,
      });
      expect(kept.product.type).toBe("cnt");
      const changed = await upsertProduct({
        id: created.product.id, name: "TEST-V1F-KK", kind: "cuong_luc", type: "thuong",
        cost: 5_800, price: 70_000, qty: 1,
      });
      expect(changed.product.type).toBe("thuong");
      const cleared = await upsertProduct({
        id: created.product.id, name: "TEST-V1F-KK", kind: "cuong_luc", type: "",
        cost: 5_800, price: 70_000, qty: 1,
      });
      expect("type" in cleared.product).toBe(false);
    } finally {
      await deleteProduct({ productId: created.product.id });
    }
  });
});

describe("V1-fix duong import that: sao luu 07/12 -> getState", () => {
  it("V1F-4: import replace sao luu that -> getState (ADMIN) thay type du 25/25 cuong luc", async () => {
    const payload = JSON.parse(readFileSync(backupPath, "utf8"));
    // Đối chứng adapter trước khi ghi DB: normalize phải giữ đủ type.
    const adapted = normalizeBackupToDataset(payload);
    const adaptedCl = adapted.products.filter((p) => p.kind === "cuong_luc");
    expect(adapted.products).toHaveLength(60);
    expect(adaptedCl).toHaveLength(25);
    expect(adaptedCl.filter((p) => p.type).length).toBe(25);

    const res = await applyStoreBackup({ payload, mode: "replace", forceReplace: true });
    try {
      expect(res.state.products).toHaveLength(60);

      // Đọc lại đúng đường getState của app (loadStoreState + filter ADMIN).
      const state = filterStateForRole(await loadStoreState(), "ADMIN");
      const cl = state.products.filter((p) => p.kind === "cuong_luc");
      expect(cl).toHaveLength(25);
      expect(cl.filter((p) => p.type).length).toBe(25);
      expect(cl.filter((p) => p.type === "thuong").length).toBe(10);
      expect(cl.filter((p) => p.type === "cnt").length).toBe(15);
      // Món không phải cường lực không tự sinh type.
      expect(state.products.filter((p) => p.kind !== "cuong_luc" && p.type).length).toBe(0);
      // 4 món tên "Loại thường" nhưng type=cnt phải phân biệt được với món thường.
      for (const sku of LOAI_THUONG_NHUNG_CNT) {
        const p = cl.find((x) => x.sku === sku);
        expect(p).toBeDefined();
        expect(p!.name).toBe("Loại thường");
        expect(p!.type).toBe("cnt");
        expect(cuongLucTypeLabel(p!.type)).toBe("Chống nhìn trộm");
      }
      // Mọi thẻ cường lực đều có nhãn loại để hiển thị.
      for (const p of cl) {
        expect(cuongLucTypeLabel(p.type).length).toBeGreaterThan(0);
      }
    } finally {
      // Hoàn tác về đúng state trước import để không làm bẩn DB chung
      // cho các file test khác (applyStoreBackup đã chụp snapshot trước
      // khi thay — dùng lại đúng cơ chế hoàn tác của app).
      await restoreFromSnapshotId(res.snapshotId);
    }
  });
});
