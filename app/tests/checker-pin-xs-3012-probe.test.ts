// CHECKER ĐỘC LẬP 30/12 tối — probe ĐỐI KHÁNG MỚI ngoài danh sách
// builder (model pin lạ SE/7 Plus/12 mini, viết tắt ip/12mini, trùng
// danh từ XS 3 nhóm, món tên lạ, Excel trùng IMEI/tên trống/nhóm
// lệch/dịch vụ vốn 0, 3 đường cùng dữ liệu, SALES). Kỳ vọng theo
// spec anh chốt nguyên văn; FAIL = mục NO-GO trong báo cáo checker.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { expectSupplierCol, expectPricePair, expectSubjectCmd } from "./probe-v58-helpers";
import { validateImportRow } from "../lib/import-validator";
import type { Product, StoreDataset } from "../shared/money-engine";

const P = (o: Partial<Product>): Product => ({
  id: "x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 2, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const products: Product[] = [
  P({ id: "p7p", sku: "PIN-IP7PLUS", name: "7 plus", kind: "pin", cost: 120000, price: 0, qty: 0 }),
  P({ id: "p8", sku: "PIN-IP8", name: "8", kind: "pin", cost: 130000, price: 300000, qty: 1 }),
  P({ id: "pse", sku: "PIN-IPSE", name: "SE", kind: "pin", cost: 140000, price: 0, qty: 0 }),
  P({ id: "p12m", sku: "PIN-IP12MINI", name: "12 mini", kind: "pin", cost: 230000, price: 0, qty: 0 }),
  P({ id: "pxs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
  P({ id: "pxsm", sku: "PIN-IPXSM", name: "XSM", kind: "pin", cost: 220000, price: 0, qty: 0 }),
  P({ id: "p11prm", sku: "PIN-IP11PRM", name: "11 prm", kind: "pin", cost: 285000, price: 0, qty: 0 }),
  P({ id: "p14prm", sku: "PIN-IP14PRM", name: "14 prm", kind: "pin", cost: 380000, price: 760000, qty: 2 }),
  P({ id: "opxs", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 25000, price: 79000, qty: 5 }),
  P({ id: "clxs", sku: "CL-IPXS", name: "XS", kind: "cuong_luc", cost: 30000, price: 99000, qty: 5 }),
  P({ id: "mhxs", sku: "MH-IPXS", name: "XS", kind: "linh_kien", cost: 800000, price: 1400000, qty: 1 }),
  P({ id: "op14", sku: "OP-IP14PM", name: "14 prm", kind: "phu_kien", cost: 30000, price: 99000, qty: 5 }),
  P({ id: "cl14", sku: "CL-IP14PM", name: "14 prm", kind: "cuong_luc", cost: 40000, price: 120000, qty: 5 }),
  P({ id: "dem", sku: "PK-DEM-X9", name: "Đệm cao su X9", cost: 15000, price: 45000, qty: 9 }),
  P({ id: "keo", sku: "LK-KEO-B7000", name: "Keo dán màn B7000", kind: "linh_kien", cost: 35000, price: 80000, qty: 4 }),
  P({ id: "oc", sku: "LK-OC-12MM", name: "Ốc vít 1.2mm", kind: "linh_kien", cost: 5000, price: 20000, qty: 50 }),
  P({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
  P({ id: "phone", sku: "DT-IP15-128", name: "iPhone 15 128GB", kind: "may_iphone", model: "iPhone 15", imei: "350000000000001", cost: 15000000, price: 18000000, qty: 1 }),
  P({ id: "sold", sku: "DT-IP14-128", name: "iPhone 14 128GB", kind: "may_iphone", model: "iPhone 14", imei: "350000000000002", cost: 11000000, price: 14000000, qty: 0, status: "da_ban" }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) => parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const skuOf = (cmd: string) => run(cmd).draft?.sku;

describe("checker: model pin lạ + viết tắt (toàn họ, không 1 model)", () => {
  it.each([
    ["Nhập kho 2 pin iPhone 7 Plus, vốn 120k", "PIN-IP7PLUS"],
    ["Nhập kho 2 pin 7+, vốn 120k", "PIN-IP7PLUS"],
    ["Nhập kho 2 pin ip7plus, vốn 120k", "PIN-IP7PLUS"],
    ["Nhập kho 2 pin iPhone 8, vốn 130k", "PIN-IP8"],
    ["Nhập kho 2 pin iPhone SE, vốn 140k", "PIN-IPSE"],
    ["Nhập kho 2 pin iPhone 12 mini, vốn 230k", "PIN-IP12MINI"],
    ["Nhập kho 2 pin 12mini, vốn 230k", "PIN-IP12MINI"],
    ["Nhập kho 2 pin ip xs, vốn 210k", "PIN-IPXS"],
    ["Nhập kho 2 pin xs max, vốn 220k", "PIN-IPXSM"],
    ["Nhập kho 2 pin 11prm, vốn 285k", "PIN-IP11PRM"],
  ])("%s -> %s", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, JSON.stringify(r.warnings)).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("model chưa có (16 Pro Max) không lấy pin gần, nháp mới rõ ràng", () => {
    const r = run("Nhập kho 2 pin iPhone 16 Pro Max, vốn 500k");
    expect(r.draft?.existingProductId ?? null).toBeNull();
    expect(["", undefined]).toContain(r.draft?.sku ?? "");
  });
});

describe("checker: trùng danh từ/tên ngắn nhiều nhóm + món tên lạ", () => {
  it.each([
    ["Nhập kho 5 ốp lưng iPhone XS, vốn 25k", "OP-IPXS"],
    ["Nhập kho 5 cường lực iPhone XS, vốn 30k", "CL-IPXS"],
    ["Nhập kho 1 màn hình iPhone XS, vốn 800k", "MH-IPXS"],
    ["Nhập kho 10 đệm cao su X9, vốn 15k", "PK-DEM-X9"],
    ["Nhập kho 3 keo dán màn B7000, vốn 35k", "LK-KEO-B7000"],
    ["Nhập kho 20 ốc vít 1.2mm, vốn 5k", "LK-OC-12MM"],
  ])("%s -> %s", (cmd, sku) => expect(skuOf(cmd)).toBe(sku));
  it("tên trần 14 prm trùng pin/ốp/cường lực: liệt kê, không tự chọn", () => {
    const r = run("Nhập kho 2 14 prm, vốn 380k");
    expect(r.ok).toBe(false);
    expect(r.draft ?? null).toBeNull();
    expect(r.answer).toContain("PIN-IP14PRM");
    expect(r.answer).toContain("OP-IP14PM");
    expect(r.answer).toContain("CL-IP14PM");
  });
  it("SALES nhập bị chặn, hỏi giá XS không lộ vốn 200k", () => {
    expect(run("Nhập kho 2 pin XS, vốn 210k", false).ok).toBe(false);
    const q = run("Giá pin iPhone XS bao nhiêu", false);
    expect(q.answer).toContain("PIN-IPXS");
    expect(q.answer).not.toContain("200.000");
  });
  it("hủy/không xác nhận: parse không đổi dataset", () => {
    const before = JSON.stringify(ds);
    run("Nhập kho 2 pin XS, vốn 210k");
    buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 2, 210000]], products);
    expect(JSON.stringify(ds)).toBe(before);
  });
});

describe("checker: Excel biến thể cột/giá/trùng/lệch", () => {
  it("cột Mã vạch/SL nhập kho/Giá nhập vào/Giá khách hàng (VNĐ), giá 210.000đ/450k", () => {
    const pv = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "Mã vạch", "SL nhập kho", "Giá nhập vào", "Giá khách hàng (VNĐ)"],
      ["XS", "Pin", "PIN-IPXS", 2, "210.000đ", "450k"],
    ], products);
    expect(pv.rows[0]).toMatchObject({ status: "valid", cost: 210000, price: 450000, afterQty: 2 });
  });
  it("trùng SKU pin cùng giá gộp cộng SL; lệch giá khách dòng sau đỏ", () => {
    const same = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"],
      ["XS", "Pin", "PIN-IPXS", 2, 210000], ["XS", "Pin", "PIN-IPXS", 3, 210000]], products);
    expect(same.rows).toHaveLength(1);
    expect(same.rows[0]).toMatchObject({ status: "valid", importQty: 5, afterQty: 5 });
    const diff = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000], ["XS", "Pin", "PIN-IPXS", 3, 210000, 460000]], products);
    expect(diff.rows[1].status).toBe("error");
  });
  it("trùng IMEI điện thoại 2 dòng qty1: đỏ, không gộp thành máy qty2", () => {
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"],
      ["iPhone 16 128GB", "Điện thoại", "350000000000099", 1, 16000000, 19000000],
      ["iPhone 16 128GB", "Điện thoại", "350000000000099", 1, 16000000, 19000000]], products);
    expect(pv.summary.errorRows).toBeGreaterThan(0);
    expect(planExcelImport(pv, products, { updatePrice: false }).some((p) => p.qty > 1)).toBe(false);
  });
  it.each([
    ["thiếu Hàng hóa (SKU đã có vẫn chặn theo spec)", [["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"], ["", "Pin", "PIN-IPXS", 2, 210000]]],
    ["thiếu SKU", [["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"], ["XS", "Pin", "", 2, 210000]]],
    ["SL chữ", [["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", "hai", 210000]]],
    ["SL lẻ", [["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 1.5, 210000]]],
    ["giá khách âm", [["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 2, 210000, -1]]],
    ["nhóm chưa rõ mã mới", [["Hàng hóa", "SKU", "Tồn", "Giá gốc"], ["Món lạ Zzz", "ZZ-1", 2, 50000]]],
    ["SKU máy đã bán", [["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"], ["iPhone 14 128GB", "Điện thoại", "DT-IP14-128", 1, 11000000]]],
    ["trùng IMEI còn tồn", [["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"], ["iPhone 15 128GB", "Điện thoại", "350000000000001", 1, 15000000]]],
    ["điện thoại qty2", [["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"], ["iPhone 16 128GB", "Điện thoại", "350000000000099", 2, 16000000]]],
    ["nhóm Pin lệch SKU ốp", [["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"], ["XS", "Pin", "OP-IPXS", 2, 25000]]],
  ])("đỏ: %s", (_label, grid) => {
    const pv = buildExcelPreview(grid as any, products);
    expect(pv.rows[0].status).toBe("error");
    expect(pv.rows[0].checkStatus).toBe("red");
  });
});

describe("checker: dịch vụ giá gốc 0 + 3 đường cùng dữ liệu + UI đỏ oan", () => {
  it("form Kho tạo dịch vụ mới vốn 0 (vệ sinh loa) không bị chặn oan", () => {
    const v = validateImportRow({ name: "Vệ sinh loa", kind: "dich_vu", sku: "DV-VSL", importQty: 1, cost: null, price: 80000, skuAutoGenerate: true }, products);
    expect(v.checkStatus).not.toBe("red");
  });
  it("form Kho nhập thêm dịch vụ đã có vốn 0 không bị chặn oan", () => {
    const v = validateImportRow({ name: "Vệ sinh máy", kind: "dich_vu", sku: "DV-VS", existingId: "vs", importQty: 1, cost: null, price: 100000 }, products);
    expect(v.checkStatus).not.toBe("red");
  });
  it("Excel dịch vụ đã có vốn 0 ghi rõ 0 không đỏ oan", () => {
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"], ["Vệ sinh máy", "Dịch vụ", "DV-VS", 1, 0]], products);
    expect(pv.rows[0].status).toBe("valid");
  });
  it("3 đường XS vốn 210k cùng SKU/tồn/giá/trạng thái vàng", () => {
    const cmd = run("Nhập kho 2 pin XS, vốn 210k").draft.preview;
    const xl = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 2, 210000]], products).rows[0];
    const form = validateImportRow({ name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "pxs", importQty: 2, cost: 210000, price: null }, products);
    for (const r of [cmd, xl, form]) {
      expect(r).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, cost: 210000, checkStatus: "yellow" });
    }
    expect(cmd.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(xl.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
  it("xác nhận Excel chỉ plan cộng tồn, không trường tiền/quỹ/đơn/nợ", () => {
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 2, 210000]], products);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ id: "pxs", sku: "PIN-IPXS", qty: 2 });
    expect(Object.keys(plan[0]).some((k) => /cash|order|debt|payment/i.test(k))).toBe(false);
  });
  it("UI Excel không truyền issues thông tin thành errors đỏ cho dòng valid/vàng", () => {
    const src = readFileSync(new URL("../components/robot-excel-import.tsx", import.meta.url), "utf8");
    expect(src).not.toContain("errors: r.issues");
  });
});
