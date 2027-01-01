// CHECKER ĐỘC LẬP VÒNG 26 — probe ĐỐI KHÁNG MỚI ngoài builder/checker
// 25 vòng: hãng mẹ-con/series model lạ (Nord 4/X9b/C65/XR21/C32/
// GT Neo 6/iQOO Neo 10/ROG Phone 8/Black Shark 5 Pro) + lệch hãng
// mẹ một mình/subset/superset + hỏi giá/bán/phiếu/form/Excel; tiền
// lô/đơn giá nhãn mới + chặn thiếu/không chia hết/lệch/ý hai; dịch
// vụ vốn 0 tên giá/khách mới; Excel cột giá/NCC/placeholder/vào-ra/
// actual-expected/đặt-nhận-giao mới; NCC/tiền tố demo mới; SALES.
// Ngôn ngữ tiệm plausible; lặng sai SKU/SL/tiền/tồn, đỏ oan, tự
// sinh trùng = FAIL.
import { describe, expect, it } from "vitest";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { expectSupplierCol, expectPricePair, expectSubjectCmd } from "./probe-v58-helpers";
import { validateImportRow } from "../lib/import-validator";
import type { Product, StoreDataset } from "../shared/money-engine";

const P = (o: Partial<Product>): Product => ({
  id: "x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 2, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const pin = (id: string, sku: string, name: string, cost = 150000, price = 0, qty = 0) =>
  P({ id, sku, name, kind: "pin", cost, price, qty });
const products: Product[] = [
  pin("pxs", "PIN-IPXS", "XS", 200000),
  pin("pnord4", "PIN-OPNORD4", "Nord 4", 410000, 720000, 1),
  pin("px9b", "PIN-HNX9B", "X9b", 360000, 640000, 2),
  pin("pc65", "PIN-RMC65", "C65", 190000, 0, 0),
  pin("pxr21", "PIN-HMDXR21", "XR21", 270000, 0, 1),
  pin("pc32", "PIN-HMDC32", "C32", 150000, 0, 0),
  pin("pgtneo6", "PIN-RMGTNEO6", "GT Neo 6", 430000, 0, 0),
  pin("piqooneo10", "PIN-VOIQOONEO10", "iQOO Neo 10", 520000, 0, 0),
  pin("prog8", "PIN-ASUSROG8", "ROG Phone 8", 600000, 950000, 1),
  pin("pbs5pro", "PIN-XMBLACKSHARK5PRO", "Black Shark 5 Pro", 450000, 0, 0),
  P({ id: "opnord4", sku: "OP-OPNORD4", name: "Nord 4", kind: "phu_kien", cost: 40000, price: 100000, qty: 4 }),
  P({ id: "mhxr21", sku: "MH-HMDXR21", name: "XR21", kind: "linh_kien", cost: 520000, price: 820000, qty: 1 }),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v26: hãng mẹ-con/series model lạ khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin OnePlus Nord 4, vốn 410k", "PIN-OPNORD4"],
    ["Nhập kho 2 pin Oppo OnePlus Nord 4, vốn 410k", "PIN-OPNORD4"],
    ["Nhập kho 2 pin Honor X9b, vốn 360k", "PIN-HNX9B"],
    ["Nhập kho 2 pin Huawei Honor X9b, vốn 360k", "PIN-HNX9B"],
    ["Nhập kho 2 pin Realme C65, vốn 190k", "PIN-RMC65"],
    ["Nhập kho 2 pin Oppo Realme C65, vốn 190k", "PIN-RMC65"],
    ["Nhập kho 2 pin Nokia XR21, vốn 270k", "PIN-HMDXR21"],
    ["Nhập kho 2 pin HMD Nokia XR21, vốn 270k", "PIN-HMDXR21"],
    ["Nhập kho 2 pin Nokia C32, vốn 150k", "PIN-HMDC32"],
    ["Nhập kho 2 pin HMD Nokia C32, vốn 150k", "PIN-HMDC32"],
    ["Nhập kho 2 pin Realme GT Neo 6, vốn 430k", "PIN-RMGTNEO6"],
    ["Nhập kho 2 pin Oppo Realme GT Neo 6, vốn 430k", "PIN-RMGTNEO6"],
    ["Nhập kho 2 pin Vivo iQOO Neo 10, vốn 520k", "PIN-VOIQOONEO10"],
    ["Nhập kho 2 pin iQOO Neo 10, vốn 520k", "PIN-VOIQOONEO10"],
    ["Nhập kho 2 pin Asus ROG Phone 8, vốn 600k", "PIN-ASUSROG8"],
    ["Nhập kho 2 pin Xiaomi Black Shark 5 Pro, vốn 450k", "PIN-XMBLACKSHARK5PRO"],
    ["Nhập kho 5 ốp lưng Oppo OnePlus Nord 4, vốn 40k, bán 100k", "OP-OPNORD4"],
    ["Nhập kho 2 màn hình HMD Nokia XR21, vốn 520k, bán 820k", "MH-HMDXR21"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("lệch hãng mẹ một mình/subset/superset không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Oppo Nord 4, vốn 410k", "PIN-OPNORD4"],
      ["Nhập kho 2 pin Huawei X9b, vốn 360k", "PIN-HNX9B"],
      ["Nhập kho 2 pin Oppo C65, vốn 190k", "PIN-RMC65"],
      ["Nhập kho 2 pin Tecno XR21, vốn 270k", "PIN-HMDXR21"],
      ["Nhập kho 2 pin Samsung C32, vốn 150k", "PIN-HMDC32"],
      ["Nhập kho 2 pin OnePlus Nord, vốn 410k", "PIN-OPNORD4"],
      ["Nhập kho 2 pin Honor X9, vốn 360k", "PIN-HNX9B"],
      ["Nhập kho 2 pin Realme GT Neo, vốn 430k", "PIN-RMGTNEO6"],
      ["Nhập kho 2 pin Realme GT, vốn 430k", "PIN-RMGTNEO6"],
      ["Nhập kho 2 pin Vivo iQOO Neo, vốn 520k", "PIN-VOIQOONEO10"],
      ["Nhập kho 2 pin Asus ROG Phone, vốn 600k", "PIN-ASUSROG8"],
      ["Nhập kho 2 pin Xiaomi Black Shark 5, vốn 450k", "PIN-XMBLACKSHARK5PRO"],
      ["Nhập kho 2 pin Nokia XR21 Pro, vốn 270k", "PIN-HMDXR21"],
      ["Nhập kho 2 pin OnePlus Nord 4 Pro, vốn 410k", "PIN-OPNORD4"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    // hỏi giá subset không trả giá một SKU lặng
    expect(run("Giá pin Asus ROG Phone bao nhiêu").ok).toBe(false);
    expect(run("Giá pin OnePlus Nord bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu đúng SKU; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá pin Oppo OnePlus Nord 4 bao nhiêu").answer).toContain("PIN-OPNORD4");
    expect(run("Giá pin HMD Nokia XR21 bao nhiêu").answer).toContain("PIN-HMDXR21");
    expect(run("Bán 1 ốp lưng OnePlus Nord 4").answer).toContain("OP-OPNORD4");
    const ticket = run("Tạo phiếu thay pin Nokia XR21 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("PIN-HMDXR21");
    const salesAsk = run("Giá pin OnePlus Nord 4 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-OPNORD4");
    expect(salesAsk.answer).not.toContain("410.000");
    const salesImport = run("Nhập kho 2 pin Nokia C32, vốn 150k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form/Excel subset Nord + SKU Nord 4 đỏ, tên đủ mẹ-con vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Nord", kind: "pin", sku: "PIN-OPNORD4", existingId: "pnord4", importQty: 2, cost: 410000, price: 720000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["ROG Phone", "Pin", "PIN-ASUSROG8", 2, 600000, 950000]], products);
    expect(pv.rows[0].status).toBe("error");
    const pvOk = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo OnePlus Nord 4", "Pin", "PIN-OPNORD4", 2, 410000]], products);
    expect(pvOk.rows[0].status, pvOk.rows[0].issues.join(";")).toBe("valid");
    const pvOk2 = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["HMD Nokia XR21", "Pin", "PIN-HMDXR21", 2, 270000]], products);
    expect(pvOk2.rows[0].status, pvOk2.rows[0].issues.join(";")).toBe("valid");
    expect(pvOk2.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v26: tiền lô/đơn giá nhãn mới", () => {
  it.each([
    ["Nhập kho 12 pin XS, giá lô 1.800.000đ, bán 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, tiền vốn lô 1.800.000 vnđ, bán 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, tổng giá nhập lô 1,8 triệu, bán 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, vốn lô 1.800.000 đồng, bán 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, đơn giá mua vào 150k, bán 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, giá nhập đơn vị 150.000đ, đơn giá khách hàng 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, đơn giá vốn 150k, giá bán đơn vị 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, tổng vốn lô 1.800.000đ cả một lô, bán 300k", 12, 150000, 300000],
  ])("%s -> đúng SKU/SL/vốn-món/giá, Bản nháp kho chưa tăng tồn", (cmd, qty, cost, price) => {
    const before = JSON.stringify(products);
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PIN-IPXS");
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
    expect(r.answer).toContain("Bản nháp kho");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SL thiếu/không chia hết/lệch tổng-đơn giá/ý thứ hai chặn rõ", () => {
    for (const cmd of [
      "Nhập kho pin XS, giá lô 300k, bán 450k",
      "Nhập kho 7 pin XS, giá lô 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, giá lô 1.800.000đ, đơn giá mua vào 160k, bán 300k",
      "Nhập kho 12 pin XS, đơn giá mua vào 150k, bán 300k rồi bán cho khách Lan",
      "Nhập kho 12 pin XS, giá lô 1.800.000đ, bán 300k, thu nợ khách Lan 500k",
      "Nhập kho 12 pin XS, đơn giá mua vào abc, bán 300k",
    ]) {
      const r = run(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    }
  });
});

describe("checker v26: dịch vụ vốn 0 tên giá/khách mới + residual thật", () => {
  it.each([
    "Nhập kho 1 dịch vụ báo giá thay pin cho khách, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ tư vấn giá khách thay màn, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ định giá máy khách bán lại, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ báo giá khách sửa chữa tại tiệm, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0 giá đúng", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
    expect(r.answer).not.toContain("Giỏ TT");
  });
  it("thiếu giá vàng đúng câu; residual/ý thứ hai thật + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ định giá máy khách bán lại, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ báo giá thay pin cho khách, vốn 0, giá khách 50k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ định giá máy khách bán lại, vốn xyz, giá khách 100k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ định giá máy khách bán lại, vốn 0, giá khách 100k", false).ok).toBe(false);
  });
});

describe("checker v26: Excel cột giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Stock in", "Stock out"],
    ["Nhập vào kho", "Xuất khỏi kho"],
    ["Received qty", "Expected qty"],
    ["SL đã nhận hàng", "SL dự kiến nhận"],
  ])("cột %s=2 thắng %s=5 mọi thứ tự, plan 2", (realCol, altCol) => {
    for (const cols of [[altCol, realCol], [realCol, altCol]]) {
      const row = cols[0] === altCol ? [5, 2] : [2, 5];
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"],
         ["XS", "Pin", "PIN-IPXS", ...row, 210000]], products);
      expect(pv.rows[0].status, `${cols.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
    }
  });
  it("SL đặt mua=5/SL đã nhận=2/SL đã giao=4 -> nhận 2, không lặng bỏ cột", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL đặt mua", "SL đã nhận", "SL đã giao", "Giá gốc"],
       ["XS", "Pin", "PIN-IPXS", 5, 2, 4, 210000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
    expect(pv.rows[0].warnings.join(" ") + JSON.stringify(pv.mapping)).toMatch(/hai cột|SL đặt|SL đã giao/);
  });
  it.each([
    ["Purchase unit price", "Selling unit price"],
    ["Giá nhập sỉ", "Giá bán cho khách"],
    ["Dealer price", "Customer price"],
    ["Supplier cost", "Retail price"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Đối tác cung ứng", "Bên cung cấp", "Đơn vị cung ứng", "Distributor name"])(
    "cột NCC %s mapping đối chiếu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "giá chờ phê duyệt", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    });
  it.each(["giá chờ phê duyệt", "đang đợi duyệt giá", "awaiting approval", "chưa duyệt giá bán", "giá đang chờ xác nhận"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it("chặn duy nhất: thiếu tên/SKU/SL0-âm/thiếu giá gốc đỏ; rác giá đỏ", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const row of [
      ["", "Pin", "PIN-IPXS", 2, 210000, 450000],
      ["XS", "Pin", "", 2, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", 0, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", -2, 210000, 450000],
      ["Pin 16", "Pin", "PIN-IP16", 2, "", 450000],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ duyệt abc123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v26: NCC/tiền tố demo mới + 3 đường Nord 4", () => {
  it.each([
    "Lô hàng mới cập kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Bổ sung kho đợt này 10 dây X89 cho tiệm, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng từ đơn vị cung ứng Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy ở bên cung cấp Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
  });
  it("nợ NCC mới chặn; 3 đường Nord 4 cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn thiếu tiền đơn vị cung ứng Tuấn Anh").ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo OnePlus Nord 4, vốn 410k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPNORD4", currentQty: 1, importQty: 2, afterQty: 3, cost: 410000, price: 720000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Stock out", "Stock in", "Purchase unit price", "Selling unit price", "Đối tác cung ứng"],
       ["Oppo OnePlus Nord 4", "Pin", "PIN-OPNORD4", 5, 2, 410000, "giá chờ phê duyệt", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPNORD4", qty: 3, price: 720000 }); // qty plan = tồn sau nhập 1+2
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo OnePlus Nord 4", kind: "pin", sku: "PIN-OPNORD4", existingId: "pnord4", importQty: 2, cost: 410000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPNORD4", currentQty: 1, importQty: 2, afterQty: 3, cost: 410000 });
    expect(JSON.stringify(products)).toBe(before);
  });
});
