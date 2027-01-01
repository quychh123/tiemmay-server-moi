// CHECKER ĐỘC LẬP VÒNG 31 — probe ĐỐI KHÁNG MỚI ngoài builder/checker
// 30 vòng: series/mẹ-con plausible (Samsung A36/Oppo A5x/Vivo Y29/
// Redmi 15C/POCO M7/Honor X8c/Infinix Hot 60i/Tecno Camon 40,
// màn/ốp/cường lực nhóm khác) + subset/lệch hãng + hỏi/bán/phiếu/
// SALES; tiền lô/đơn giá nhãn tiệm thật kề họ vòng 31 (lô hàng này/
// chuyến hàng này/bán lẻ từng sợi/giá cho khách lẻ mỗi viên/bán cho
// khách + tiền là nhãn giá, khách tên riêng không tiền vẫn chặn);
// dịch vụ vốn 0 tên mới; Excel giá mỗi viên/NCC importer-company/
// placeholder đợi bên bán-bên bán chưa báo giá/vào-ra/thực nhận-dự
// kiến giao/đặt-nhận-giao dạng mới; tiền tố chuyến/lô hàng này +
// NCC nhà nhập khẩu/bên phân phối. Không đồng nghĩa nhân tạo; lặng
// sai SKU/SL/tiền/tồn, đỏ oan, tự sinh trùng = FAIL.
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
  pin("pa36", "PIN-SSA36", "A36", 330000, 590000, 1),
  pin("pa5x", "PIN-OPA5X", "A5x", 270000, 0, 0),
  pin("py29", "PIN-VVY29", "Y29", 250000, 470000, 2),
  pin("p15c", "PIN-XM15C", "15C", 190000, 370000, 3),
  pin("pm7", "PIN-XMM7", "M7", 210000, 0, 0),
  pin("px8c", "PIN-HNX8C", "X8c", 280000, 510000, 1),
  pin("phot60i", "PIN-IFHOT60I", "Hot 60i", 200000, 390000, 2),
  pin("pcamon40", "PIN-TCCAMON40", "Camon 40", 300000, 0, 0),
  P({ id: "mha5x", sku: "MH-OPA5X", name: "A5x", kind: "linh_kien", cost: 920000, price: 1390000, qty: 1 }),
  P({ id: "opy29", sku: "OP-VVY29", name: "Y29", kind: "phu_kien", cost: 30000, price: 80000, qty: 6 }),
  P({ id: "cla36", sku: "CL-SSA36", name: "A36", kind: "cuong_luc", cost: 18000, price: 70000, qty: 9 }),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v31: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A36, vốn 330k", "PIN-SSA36"],
    ["Nhập kho 2 pin Oppo A5x, vốn 270k", "PIN-OPA5X"],
    ["Nhập kho 2 pin Vivo Y29, vốn 250k", "PIN-VVY29"],
    ["Nhập kho 2 pin Xiaomi Redmi 15C, vốn 190k", "PIN-XM15C"],
    ["Nhập kho 2 pin Redmi 15C, vốn 190k", "PIN-XM15C"],
    ["Nhập kho 2 pin Xiaomi POCO M7, vốn 210k", "PIN-XMM7"],
    ["Nhập kho 2 pin Honor X8c, vốn 280k", "PIN-HNX8C"],
    ["Nhập kho 2 pin Infinix Hot 60i, vốn 200k", "PIN-IFHOT60I"],
    ["Nhập kho 2 pin Tecno Camon 40, vốn 300k", "PIN-TCCAMON40"],
    ["Nhập kho 2 màn hình Oppo A5x, vốn 920k, bán 1,39 triệu", "MH-OPA5X"],
    ["Nhập kho 5 ốp lưng Vivo Y29, vốn 30k, bán 80k", "OP-VVY29"],
    ["Nhập kho 10 cường lực Samsung A36, vốn 18k, bán 70k", "CL-SSA36"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A3, vốn 330k", "PIN-SSA36"],
      ["Nhập kho 2 pin Oppo A5, vốn 270k", "PIN-OPA5X"],
      ["Nhập kho 2 pin Vivo Y2, vốn 250k", "PIN-VVY29"],
      ["Nhập kho 2 pin Xiaomi Redmi 15, vốn 190k", "PIN-XM15C"],
      ["Nhập kho 2 pin Honor X8, vốn 280k", "PIN-HNX8C"],
      ["Nhập kho 2 pin Infinix Hot 60, vốn 200k", "PIN-IFHOT60I"],
      ["Nhập kho 2 pin Oppo Y29, vốn 250k", "PIN-VVY29"],
      ["Nhập kho 2 màn hình Oppo A5, vốn 920k, bán 1,39 triệu", "MH-OPA5X"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo A5 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Infinix Hot 60 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo A5x bao nhiêu").answer).toContain("MH-OPA5X");
    expect(run("Bán 1 ốp lưng Vivo Y29").answer).toContain("OP-VVY29");
    const ticket = run("Tạo phiếu thay màn hình Oppo A5x cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPA5X");
    const salesAsk = run("Giá pin Samsung Galaxy A36 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA36");
    expect(salesAsk.answer).not.toContain("330.000");
    const salesImport = run("Nhập kho 2 pin Oppo A5x, vốn 270k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset A5 + SKU A5x đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "A5", kind: "pin", sku: "PIN-OPA5X", existingId: "pa5x", importQty: 2, cost: 270000, price: 510000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo A5x", "Pin", "PIN-OPA5X", 2, 270000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v31: tiền lô/đơn giá nhãn tiệm thật", () => {
  it.each([
    ["Nhập kho 12 pin XS, tiền lô hàng này 1,8 triệu, bán 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, vốn chuyến hàng này 1,8 triệu, bán 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, tổng vốn đợt hàng này 1,8 triệu, bán 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, bán cho khách 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá cho khách lẻ mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, bán lẻ cho khách 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, vốn từng viên 150k, bán lẻ từng viên 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 10 dây X89, đầu vào từng sợi 35k, bán lẻ từng sợi 65k", 10, 35000, 65000, "PK-X89"],
    ["Nhập kho 10 dây X89, giá vốn từng sợi 35k, giá bán lẻ từng sợi 65k", 10, 35000, 65000, "PK-X89"],
    ["Nhập kho 12 pin XS, giá cho khách mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá cho khách lẻ 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, đơn giá cho khách lẻ 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, tiền hàng chuyến này 1,8 triệu, bán 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, vốn lô hàng này 1,8 triệu, bán 300k", 12, 150000, 300000, "PIN-IPXS"],
  ])("%s -> đúng SKU/SL/vốn-món/giá, Bản nháp kho chưa tăng tồn", (cmd, qty, cost, price, sku) => {
    const before = JSON.stringify(products);
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SL thiếu/không chia hết/lệch/ý hai thật/SALES chặn rõ", () => {
    for (const cmd of [
      "Nhập kho pin XS, tiền lô hàng này 300k, bán 450k",
      "Nhập kho 7 pin XS, vốn chuyến hàng này 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tiền lô hàng này 1,8 triệu, vốn từng viên 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn 150k, bán cho khách Lan",
      "Nhập kho 12 pin XS, vốn từng viên 150k, bán 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, cmd).toBe(false);
    expect(run("Nhập kho 12 pin XS, tiền lô hàng này 1,8 triệu, bán 300k", false).ok).toBe(false);
  });
});

describe("checker v31: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ cài đặt phần mềm, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ chuyển dữ liệu máy, vốn 0, giá khách 150k",
    "Nhập kho 1 dịch vụ khôi phục mật khẩu, vốn 0, giá khách 80k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
  });
  it("thiếu giá vàng đúng câu; ý thứ hai + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ cài đặt phần mềm, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ cài đặt phần mềm, vốn 0, giá khách 100k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ cài đặt phần mềm, vốn 0, giá khách 100k", false).ok).toBe(false);
  });
});

describe("checker v31: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Giá mua mỗi viên", "Giá bán mỗi viên"],
    ["Unit import price", "Unit retail price"],
    ["Import price per piece", "Retail price per piece"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Importer company", "Importing company", "Wholesaler name", "Distributor company", "Nhà nhập khẩu"])(
    "cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "đợi bên bán báo giá", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    });
  it.each(["đợi bên bán báo giá", "đang chờ bên bán báo giá", "bên bán chưa báo giá", "người bán chưa báo giá", "chưa được báo giá", "đang đợi bên bán báo giá", "bên bán chưa có giá"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["SL thực nhận", "SL dự kiến giao"],
    ["Số lượng đã nhận", "Số lượng sẽ giao"],
    ["Hàng vào kho", "Hàng ra kho"],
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
  it("đặt/nhận/giao -> nhận 2, không lặng bỏ cột", () => {
    for (const head of [
      ["SL đặt hàng", "SL nhận kho", "SL giao khách"],
      ["Số lượng đặt", "Số lượng nhận kho", "Số lượng giao khách"],
    ]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", ...head, "Giá gốc"],
         ["XS", "Pin", "PIN-IPXS", 5, 2, 4, 210000]], products);
      expect(pv.rows[0].status, `${head.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, head.join("/")).toBe(2);
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
      expect(pv.rows[0].warnings.join(" ") + JSON.stringify(pv.mapping)).toMatch(/hai cột|đặt|giao/i);
    }
  });
  it("chặn duy nhất + rác placeholder kèm số đỏ, plan rỗng", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const row of [
      ["", "Pin", "PIN-IPXS", 2, 210000, 450000],
      ["XS", "Pin", "", 2, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", 0, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", -2, 210000, 450000],
      ["Pin 16", "Pin", "PIN-IP16", 2, "", 450000],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "đợi bên bán báo giá 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v31: tiền tố/NCC demo mới + 3 đường A5x", () => {
  it.each([
    "Chuyến hàng này mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô hàng này mới về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đợt này hàng mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của nhà nhập khẩu Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy từ bên phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng do nhà bán sỉ Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Hàng lô này mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Chuyến này hàng mới về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
  });
  it("nợ NCC nhà nhập khẩu chặn; SALES tiền tố chặn; 3 đường A5x cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn thiếu tiền nhà nhập khẩu Tuấn Anh").ok).toBe(false);
    expect(run("Chuyến hàng này mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo A5x, vốn 270k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPA5X", currentQty: 0, importQty: 2, afterQty: 2, cost: 270000 });
    expect(cmd.answer + cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL thực nhận", "SL dự kiến giao", "Giá mua mỗi viên", "Giá bán mỗi viên", "Importer company"],
       ["Oppo A5x", "Pin", "PIN-OPA5X", 2, 5, 270000, "đợi bên bán báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPA5X", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo A5x", kind: "pin", sku: "PIN-OPA5X", existingId: "pa5x", importQty: 2, cost: 270000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPA5X", currentQty: 0, importQty: 2, afterQty: 2, cost: 270000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
