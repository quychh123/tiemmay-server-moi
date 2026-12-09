/**
 * sku-tu-dien-0912.test.ts — Mã SKU tự điền khi thêm món (09/12, VIẾT LẠI đợt sku-dinh-dang-0912).
 *
 * Lỗi đợt 1446/1742: ô SKU tự điền mã 13 số (đường sinh MÃ VẠCH EAN-13 lấy nhầm
 * bỏ vào ô SKU). Đã XÓA hẳn đường 13 số (generateAutoSku / ean13CheckDigit /
 * isValidEan13 / isAutoFillSkuKind) — không còn test nào cho chúng nữa.
 *
 * Luật mới: ô SKU tự điền mã NGẮN có cấu trúc bằng `generateShortSku` đã có sẵn
 * (server `tiemmay-store.ts:2490` dùng cùng hàm làm fallback khi lưu — 1 luật
 * = 1 implementation); trùng thì `generateUniqueShortSku` thêm hậu tố -2/-3…
 */
import { describe, expect, it } from "vitest";
import { generateShortSku, generateUniqueShortSku } from "../shared/money-engine";

describe("generateShortSku — mã ngắn có cấu trúc (dùng lại hàm sẵn có)", () => {
  it("phụ kiện 'Dây Du 35' → PK-DAYDU35 (dạng PK-…, như mã cũ PK-DU35 cùng họ)", () => {
    expect(generateShortSku({ kind: "phu_kien", name: "Dây Du 35" })).toBe("PK-DAYDU35");
  });
  it("iPhone, model 'iPhone 13' → M-IP13", () => {
    expect(generateShortSku({ kind: "may_iphone", name: "iPhone 13", model: "iPhone 13" })).toBe("M-IP13");
  });
  it("iPhone không có model thì lấy từ tên → M-IP13", () => {
    expect(generateShortSku({ kind: "may_iphone", name: "iPhone 13" })).toBe("M-IP13");
  });
  it("Android 'Samsung A04' → M-SAMSUNGA04", () => {
    expect(generateShortSku({ kind: "may_android", name: "Samsung A04" })).toBe("M-SAMSUNGA04");
  });
  it("pin 'iPhone 7 Plus' → PIN-IP7PLUS (khớp đúng mã cũ trong task)", () => {
    expect(generateShortSku({ kind: "pin", name: "iPhone 7 Plus" })).toBe("PIN-IP7PLUS");
  });
  it("linh kiện 'Màn hình iPhone 13' → LK-MANHINHIPH", () => {
    expect(generateShortSku({ kind: "linh_kien", name: "Màn hình iPhone 13" })).toBe("LK-MANHINHIPH");
  });
  it("SIM / dịch vụ cũng ra dạng PK-… (không loại trừ loại nào)", () => {
    expect(generateShortSku({ kind: "sim", name: "SIM Viettel" })).toBe("PK-SIMVIETTEL");
    expect(generateShortSku({ kind: "dich_vu", name: "Dán cường lực" })).toBe("PK-DANCUONGLU");
  });
  it("tên trống → PK-ITEM (hành vi sẵn có của hàm, khóa lại — form để trống thay vì điền rác)", () => {
    expect(generateShortSku({ kind: "phu_kien", name: "" })).toBe("PK-ITEM");
  });
  it("không bao giờ ra mã 13 chữ số", () => {
    const codes = [
      generateShortSku({ kind: "phu_kien", name: "Dây Du 35" }),
      generateShortSku({ kind: "may_iphone", name: "iPhone 13", model: "iPhone 13" }),
      generateShortSku({ kind: "pin", name: "iPhone 7 Plus" }),
    ];
    for (const c of codes) expect(c).not.toMatch(/^\d{13}$/);
  });
});

describe("generateUniqueShortSku — chống trùng bằng hậu tố -2/-3…", () => {
  it("không trùng → đúng mã gốc", () => {
    expect(generateUniqueShortSku({ kind: "phu_kien", name: "Dây Du 35" }, new Set())).toBe("PK-DAYDU35");
  });
  it("trùng mã gốc → -2", () => {
    expect(generateUniqueShortSku({ kind: "phu_kien", name: "Dây Du 35" }, new Set(["PK-DAYDU35"]))).toBe(
      "PK-DAYDU35-2",
    );
  });
  it("trùng cả -2 → -3 (như dữ liệu thật PK-KK-IP12PM / -2 / -3)", () => {
    expect(
      generateUniqueShortSku({ kind: "phu_kien", name: "Dây Du 35" }, new Set(["PK-DAYDU35", "PK-DAYDU35-2"])),
    ).toBe("PK-DAYDU35-3");
  });
  it("chỉ xét đúng mã sinh ra — mã khác loại không ảnh hưởng", () => {
    expect(
      generateUniqueShortSku({ kind: "may_iphone", name: "iPhone 13", model: "iPhone 13" }, new Set(["PK-DAYDU35"])),
    ).toBe("M-IP13");
  });
  it("không bao giờ ra mã 13 chữ số, kể cả khi có hậu tố", () => {
    const c = generateUniqueShortSku({ kind: "phu_kien", name: "Dây Du 35" }, new Set(["PK-DAYDU35"]));
    expect(c).not.toMatch(/^\d{13}$/);
    expect(c).toMatch(/^PK-[A-Z0-9]+-2$/);
  });
});
