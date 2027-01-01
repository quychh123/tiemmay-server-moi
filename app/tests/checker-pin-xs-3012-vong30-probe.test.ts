// CHECKER ĐỘC LẬP VÒNG 30 — probe ĐỐI KHÁNG MỚI ngoài builder/checker
// 29 vòng: series/mẹ-con plausible (Samsung A26/Oppo A6 Pro/Vivo
// Y39/Redmi 14C/POCO C75/Honor X7c/Infinix Smart 10 Plus/Tecno
// Spark 30C, màn/ốp/cường lực nhóm khác) + subset/lệch hãng +
// hỏi/bán/phiếu/SALES; tiền lô/đơn giá nhãn tiệm thật kề họ vòng
// 30; dịch vụ vốn 0 tên mới; Excel giá mỗi cái/NCC phân phối/
// placeholder đợi báo giá/vào-ra/thực-dự kiến/đặt-nhận-giao dạng
// mới; tiền tố đợt hàng/chuyến này + NCC do/từ phân phối-bán sỉ.
// Không đồng nghĩa nhân tạo; lặng sai SKU/SL/tiền/tồn, đỏ oan,
// tự sinh trùng = FAIL.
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
  pin("pa26", "PIN-SSA26", "A26", 310000, 560000, 1),
  pin("pa6pro", "PIN-OPA6PRO", "A6 Pro", 290000, 0, 0),
  pin("py39", "PIN-VVY39", "Y39", 240000, 450000, 2),
  pin("p14c", "PIN-XM14C", "14C", 180000, 350000, 3),
  pin("pc75", "PIN-XMC75", "C75", 200000, 0, 0),
  pin("px7c", "PIN-HNX7C", "X7c", 260000, 480000, 1),
  pin("psmart10plus", "PIN-IFSMART10PLUS", "Smart 10 Plus", 210000, 400000, 2),
  pin("pspark30c", "PIN-TCSPARK30C", "Spark 30C", 220000, 0, 0),
  P({ id: "mha6pro", sku: "MH-OPA6PRO", name: "A6 Pro", kind: "linh_kien", cost: 980000, price: 1450000, qty: 1 }),
  P({ id: "opy39", sku: "OP-VVY39", name: "Y39", kind: "phu_kien", cost: 30000, price: 80000, qty: 6 }),
  P({ id: "cla26", sku: "CL-SSA26", name: "A26", kind: "cuong_luc", cost: 18000, price: 70000, qty: 9 }),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v30: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A26, vốn 310k", "PIN-SSA26"],
    ["Nhập kho 2 pin Oppo A6 Pro, vốn 290k", "PIN-OPA6PRO"],
    ["Nhập kho 2 pin Vivo Y39, vốn 240k", "PIN-VVY39"],
    ["Nhập kho 2 pin Xiaomi Redmi 14C, vốn 180k", "PIN-XM14C"],
    ["Nhập kho 2 pin Redmi 14C, vốn 180k", "PIN-XM14C"],
    ["Nhập kho 2 pin Xiaomi POCO C75, vốn 200k", "PIN-XMC75"],
    ["Nhập kho 2 pin Honor X7c, vốn 260k", "PIN-HNX7C"],
    ["Nhập kho 2 pin Infinix Smart 10 Plus, vốn 210k", "PIN-IFSMART10PLUS"],
    ["Nhập kho 2 pin Tecno Spark 30C, vốn 220k", "PIN-TCSPARK30C"],
    ["Nhập kho 2 màn hình Oppo A6 Pro, vốn 980k, bán 1,45 triệu", "MH-OPA6PRO"],
    ["Nhập kho 5 ốp lưng Vivo Y39, vốn 30k, bán 80k", "OP-VVY39"],
    ["Nhập kho 10 cường lực Samsung A26, vốn 18k, bán 70k", "CL-SSA26"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A2, vốn 310k", "PIN-SSA26"],
      ["Nhập kho 2 pin Oppo A6, vốn 290k", "PIN-OPA6PRO"],
      ["Nhập kho 2 pin Vivo Y3, vốn 240k", "PIN-VVY39"],
      ["Nhập kho 2 pin Xiaomi Redmi 14, vốn 180k", "PIN-XM14C"],
      ["Nhập kho 2 pin Honor X7, vốn 260k", "PIN-HNX7C"],
      ["Nhập kho 2 pin Infinix Smart 10, vốn 210k", "PIN-IFSMART10PLUS"],
      ["Nhập kho 2 pin Oppo Y39, vốn 240k", "PIN-VVY39"],
      ["Nhập kho 2 màn hình Oppo A6, vốn 980k, bán 1,45 triệu", "MH-OPA6PRO"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo A6 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Infinix Smart 10 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo A6 Pro bao nhiêu").answer).toContain("MH-OPA6PRO");
    expect(run("Bán 1 ốp lưng Vivo Y39").answer).toContain("OP-VVY39");
    const ticket = run("Tạo phiếu thay màn hình Oppo A6 Pro cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPA6PRO");
    const salesAsk = run("Giá pin Samsung Galaxy A26 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA26");
    expect(salesAsk.answer).not.toContain("310.000");
    const salesImport = run("Nhập kho 2 pin Oppo A6 Pro, vốn 290k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset A6 + SKU A6 Pro đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "A6", kind: "pin", sku: "PIN-OPA6PRO", existingId: "pa6pro", importQty: 2, cost: 290000, price: 530000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo A6 Pro", "Pin", "PIN-OPA6PRO", 2, 290000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v30: tiền lô/đơn giá nhãn tiệm thật", () => {
  it.each([
    ["Nhập kho 12 pin XS, tổng tiền lô này 1,8 triệu, bán 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, tiền nhập cả chuyến hàng 1,8 triệu, bán 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, thành tiền lô hàng 1,8 triệu, bán 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, vốn cả chuyến nhập 1,8 triệu, bán 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá nhập cả đợt này 1,8 triệu, bán 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, bán cho khách lẻ 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá lẻ bán cho khách 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, vốn cho từng viên 150k, bán 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá khách cho mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 10 dây X89, đầu vào cho mỗi sợi 35k, bán ra cho khách lẻ 65k", 10, 35000, 65000, "PK-X89"],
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
  it("SL thiếu/không chia hết/lệch/ý thứ hai/SALES chặn rõ", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền lô này 300k, bán 450k",
      "Nhập kho 7 pin XS, tiền nhập cả chuyến hàng 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền lô này 1,8 triệu, vốn cho từng viên 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn cho từng viên 150k, bán 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, cmd).toBe(false);
    expect(run("Nhập kho 12 pin XS, tổng tiền lô này 1,8 triệu, bán 300k", false).ok).toBe(false);
  });
});

describe("checker v30: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ vệ sinh chân sạc, vốn 0, giá khách 80k",
    "Nhập kho 1 dịch vụ kiểm tra máy toàn diện, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
  });
  it("thiếu giá vàng đúng câu; ý thứ hai + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k", false).ok).toBe(false);
  });
});

describe("checker v30: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Giá nhập mỗi cái", "Giá bán mỗi cái"],
    ["Purchase price each", "Selling price each"],
    ["Giá vốn mỗi cái", "Giá khách mỗi cái"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Importer name", "Bên phân phối", "Đơn vị phân phối", "Bên cung cấp"])(
    "cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "đang đợi báo giá", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    });
  it.each(["đang đợi báo giá", "chờ bên bán báo giá", "đợi xin giá", "chưa xin được giá", "đang chờ giá"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["SL nhập vào", "SL xuất ra"],
    ["Số lượng thực nhập", "Số lượng dự kiến nhập"],
    ["Qty in stock received", "Qty out"],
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
      ["SL đặt", "SL nhận hàng", "SL giao hàng"],
      ["Số lượng đặt mua", "Số lượng nhận", "Số lượng giao"],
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
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "đang đợi báo giá 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v30: tiền tố/NCC demo mới + 3 đường A6 Pro", () => {
  it.each([
    "Đợt hàng này mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng chuyến này mới về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng do nhà phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng từ bên bán sỉ Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy của đơn vị nhập khẩu Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng do bên cung cấp Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
  });
  it("nợ NCC phân phối chặn; SALES tiền tố chặn; 3 đường A6 Pro cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn thiếu tiền nhà phân phối Tuấn Anh").ok).toBe(false);
    expect(run("Đợt hàng này mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo A6 Pro, vốn 290k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPA6PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 290000 });
    expect(cmd.answer + cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL xuất ra", "SL nhập vào", "Giá nhập mỗi cái", "Giá bán mỗi cái", "Bên phân phối"],
       ["Oppo A6 Pro", "Pin", "PIN-OPA6PRO", 5, 2, 290000, "đang đợi báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPA6PRO", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo A6 Pro", kind: "pin", sku: "PIN-OPA6PRO", existingId: "pa6pro", importQty: 2, cost: 290000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPA6PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 290000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
