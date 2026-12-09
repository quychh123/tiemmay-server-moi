/**
 * sku-tu-dien-0912.test.ts — Mã SKU tự điền khi thêm món (09/12).
 * Port đúng hàm genBarcode() client app Windows cũ (win-web/index.html:1804):
 * EAN-13, 13 chữ số, bắt đầu bằng "2", số kiểm tra chuẩn, không trùng mã đã dùng.
 */
import { describe, expect, it } from "vitest";
import {
  ean13CheckDigit,
  generateAutoSku,
  isAutoFillSkuKind,
  isValidEan13,
} from "../shared/money-engine";

describe("ean13CheckDigit — vector tính tay từ công thức code cũ (sum += (i%2===0) ? d : d*3, check = (10 - sum%10) % 10)", () => {
  it("200000000000 → 8 (chỉ chữ số đầu 2, sum=2)", () => {
    expect(ean13CheckDigit("200000000000")).toBe(8);
  });
  it("212345678901 → 0 (chẵn 2+2+4+6+8+0=22, lẻ (1+3+5+7+9+1)*3=78, sum=100)", () => {
    expect(ean13CheckDigit("212345678901")).toBe(0);
  });
  it("200000000001 → 5 (chẵn 2, lẻ 1*3=3, sum=5)", () => {
    expect(ean13CheckDigit("200000000001")).toBe(5);
  });
});

describe("isValidEan13", () => {
  it("mã đúng số kiểm tra thì pass, sai 1 số thì fail", () => {
    expect(isValidEan13("2000000000008")).toBe(true);
    expect(isValidEan13("2123456789010")).toBe(true);
    expect(isValidEan13("2000000000015")).toBe(true);
    expect(isValidEan13("2000000000007")).toBe(false);
    expect(isValidEan13("2000000000016")).toBe(false);
  });
  it("không phải 13 chữ số thì fail", () => {
    expect(isValidEan13("123")).toBe(false);
    expect(isValidEan13("20000000000080")).toBe(false);
    expect(isValidEan13("20000000000A8")).toBe(false);
    expect(isValidEan13("")).toBe(false);
  });
});

describe("generateAutoSku — port genBarcode() cũ", () => {
  it("định dạng: đúng 13 chữ số, bắt đầu 2, isValidEan13 pass", () => {
    const code = generateAutoSku(new Set(), 1765270000000);
    expect(code).not.toBeNull();
    expect(code).toMatch(/^2\d{12}$/);
    expect(code!.length).toBe(13);
    expect(isValidEan13(code!)).toBe(true);
    // now cố định 1765270000000 → 7 số cuối "0000000" nên 7 số giữa là 0.
    expect(code!.slice(1, 8)).toBe("0000000");
  });

  it("không trùng: mã trả ra không nằm trong tập used cho trước", () => {
    const first = generateAutoSku(new Set());
    expect(first).not.toBeNull();
    const second = generateAutoSku(new Set([first!]));
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    expect(new Set([first!]).has(second!)).toBe(false);
    expect(isValidEan13(second!)).toBe(true);
  });

  it("không trùng: bỏ qua mã sinh lần đầu đã có trong used", () => {
    // Sinh 1 mã, nhét nó vào used rồi sinh lại với cùng now → phải ra mã khác.
    const now = 1765270000000;
    const seen = new Set<string>();
    for (let i = 0; i < 3; i++) {
      const code = generateAutoSku(seen, now);
      expect(code).not.toBeNull();
      expect(seen.has(code!)).toBe(false);
      seen.add(code!);
    }
    expect(seen.size).toBe(3);
  });

  it("hết lượt sinh → null (now cố định + used phủ hết 10000 mã có thể sinh)", () => {
    const now = 1765270000000;
    const base = String(now).slice(-7); // "0000000"
    const used = new Set<string>();
    for (let seq = 0; seq < 10000; seq++) {
      const d12 = "2" + base + String(seq).padStart(4, "0");
      used.add(d12 + String(ean13CheckDigit(d12)));
    }
    expect(used.size).toBe(10000);
    expect(generateAutoSku(used, now)).toBeNull();
  });
});

describe("isAutoFillSkuKind — tự điền TOÀN BỘ loại (15:32 09/12, anh chốt bỏ loại trừ)", () => {
  it("true cho phu_kien, pin, linh_kien", () => {
    expect(isAutoFillSkuKind("phu_kien")).toBe(true);
    expect(isAutoFillSkuKind("pin")).toBe(true);
    expect(isAutoFillSkuKind("linh_kien")).toBe(true);
  });
  it("true cho máy, SIM, dịch vụ, cường lực — không loại trừ loại nào", () => {
    expect(isAutoFillSkuKind("may_iphone")).toBe(true);
    expect(isAutoFillSkuKind("may_android")).toBe(true);
    expect(isAutoFillSkuKind("sim")).toBe(true);
    expect(isAutoFillSkuKind("dich_vu")).toBe(true);
    expect(isAutoFillSkuKind("cuong_luc")).toBe(true);
  });
});
