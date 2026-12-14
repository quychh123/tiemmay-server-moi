import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { cuongLucTypeLabel } from "../shared/money-engine";

// Việc 1 (08/12): cường lực hiện model (+ loại thường/chống nhìn trộm).
// Dữ liệu thật (sao lưu 07/12): 25 cường lực đều có model + type
// (thuong/cnt); 1 cặp trùng thật King Kong / 12 pro max / thuong
// (PK-KK-IP12PM tồn 1, PK-KK-IP12PM-3 tồn 0) — KHÔNG xóa/gộp, chỉ hiện
// đủ model/loại/SKU để phân biệt. Probe FAIL trên code cũ (thẻ không
// hiện model), PASS trên code mới.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const salesSrc = readFileSync(join(root, "app/(tabs)/sales.tsx"), "utf8");
const invSrc = readFileSync(join(root, "app/(tabs)/inventory.tsx"), "utf8");

describe("V1 nhan loai cuong luc", () => {
  it("V1-0: thuong -> Thường, cnt -> Chống nhìn trộm, lạ/trống -> rỗng", () => {
    expect(cuongLucTypeLabel("thuong")).toBe("Thường");
    expect(cuongLucTypeLabel("cnt")).toBe("Chống nhìn trộm");
    expect(cuongLucTypeLabel("CNT")).toBe("Chống nhìn trộm");
    expect(cuongLucTypeLabel("")).toBe("");
    expect(cuongLucTypeLabel(undefined)).toBe("");
    expect(cuongLucTypeLabel("la")).toBe("");
  });
});

describe("V1 khoa tinh: the mon hien model", () => {
  it("V1-1: Ban nhanh — the cuong luc hien model + loai (chi khi co gia tri)", () => {
    expect(salesSrc).toContain("p.model");
    // Dòng mô tả cường lực: Cường lực · {model} · {loại}
    expect(salesSrc).toMatch(/p\.kind === "cuong_luc"[\s\S]{0,400}cuongLucTypeLabel/);
  });

  it("V1-2: Kho — the mon hien model khi co gia tri", () => {
    expect(invSrc).toMatch(/\{p\.model \? ` · \$\{p\.model\}` : ""\}/);
  });

  it("V1-3: ten mon van 1 dong (khong vo layout khi model dai)", () => {
    expect(salesSrc).toMatch(/numberOfLines=\{1\}[\s\S]{0,80}\{p\.name\}/);
  });
});
