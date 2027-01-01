// CHECKER ĐỘC LẬP VÒNG 28 — probe ĐỐI KHÁNG MỚI ngoài builder/checker
// 27 vòng: series/mẹ-con plausible (Samsung A56/Oppo Reno13 F/Vivo
// Y39/Redmi Note 14 Pro+/POCO X7 Pro, màn/ốp/cường lực nhóm khác)
// + subset/lệch hãng + hỏi/bán/phiếu/SALES; tiền lô/đơn giá nhãn
// tiệm thật kề họ vòng 28; dịch vụ vốn 0 tên mới; Excel giá sỉ/lẻ
// + NCC phân phối/firm/corporation + placeholder chờ duyệt/báo giá
// + vào-ra/actual-expected/đặt-nhận-giao dạng mới; tiền tố lô/hàng
// về kho + NCC nhà/đơn vị phân phối. Không đồng nghĩa nhân tạo;
// lặng sai SKU/SL/tiền/tồn, đỏ oan, tự sinh trùng = FAIL.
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
  pin("pa56", "PIN-SSA56", "A56", 320000, 600000, 1),
  pin("preno13f", "PIN-OPRENO13F", "Reno13 F", 300000, 0, 0),
  pin("py39", "PIN-VVY39", "Y39", 240000, 480000, 2),
  pin("pnote14pp", "PIN-XMNOTE14PROPLUS", "Note 14 Pro+", 390000, 720000, 1),
  pin("px7pro", "PIN-XMX7PRO", "X7 Pro", 410000, 0, 0),
  P({ id: "mhreno13f", sku: "MH-OPRENO13F", name: "Reno13 F", kind: "linh_kien", cost: 1100000, price: 1600000, qty: 1 }),
  P({ id: "opy39", sku: "OP-VVY39", name: "Y39", kind: "phu_kien", cost: 30000, price: 80000, qty: 6 }),
  P({ id: "cla56", sku: "CL-SSA56", name: "A56", kind: "cuong_luc", cost: 18000, price: 70000, qty: 9 }),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v28: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A56, vốn 320k", "PIN-SSA56"],
    ["Nhập kho 2 pin Oppo Reno13 F, vốn 300k", "PIN-OPRENO13F"],
    ["Nhập kho 2 pin Vivo Y39, vốn 240k", "PIN-VVY39"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 14 Pro+, vốn 390k", "PIN-XMNOTE14PROPLUS"],
    ["Nhập kho 2 pin Redmi Note 14 Pro+, vốn 390k", "PIN-XMNOTE14PROPLUS"],
    ["Nhập kho 2 pin Xiaomi POCO X7 Pro, vốn 410k", "PIN-XMX7PRO"],
    ["Nhập kho 2 màn hình Oppo Reno13 F, vốn 1,1 triệu, bán 1,6 triệu", "MH-OPRENO13F"],
    ["Nhập kho 5 ốp lưng Vivo Y39, vốn 30k, bán 80k", "OP-VVY39"],
    ["Nhập kho 10 cường lực Samsung A56, vốn 18k, bán 70k", "CL-SSA56"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A5, vốn 320k", "PIN-SSA56"],
      ["Nhập kho 2 pin Oppo Reno13, vốn 300k", "PIN-OPRENO13F"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 14 Pro, vốn 390k", "PIN-XMNOTE14PROPLUS"],
      ["Nhập kho 2 pin Xiaomi POCO X7, vốn 410k", "PIN-XMX7PRO"],
      ["Nhập kho 2 pin Samsung Y39, vốn 240k", "PIN-VVY39"],
      ["Nhập kho 2 màn hình Oppo Reno13, vốn 1,1 triệu, bán 1,6 triệu", "MH-OPRENO13F"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno13 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Xiaomi POCO X7 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo Reno13 F bao nhiêu").answer).toContain("MH-OPRENO13F");
    expect(run("Bán 1 ốp lưng Vivo Y39").answer).toContain("OP-VVY39");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno13 F cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO13F");
    const salesAsk = run("Giá pin Samsung Galaxy A56 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA56");
    expect(salesAsk.answer).not.toContain("320.000");
    const salesImport = run("Nhập kho 2 pin Oppo Reno13 F, vốn 300k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset Reno13 + SKU Reno13 F đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Reno13", kind: "pin", sku: "PIN-OPRENO13F", existingId: "preno13f", importQty: 2, cost: 300000, price: 550000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo Reno13 F", "Pin", "PIN-OPRENO13F", 2, 300000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v28: tiền lô/đơn giá nhãn tiệm thật", () => {
  it.each([
    ["Nhập kho 12 pin XS, tổng tiền hàng cả lô 1.800.000đ, bán 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, thành tiền nhập kho cả lô 1,8 triệu, bán 300k", 12, 150000, 300000],
    ["Nhập kho 10 pin XS, tiền hàng lô 1,5 triệu, bán 300k", 10, 150000, 300000],
    ["Nhập kho 12 pin XS, giá nhập một viên 150k, giá bán cho khách một viên 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, vốn cho một viên 150k, bán 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, đơn giá cho khách 300k, vốn 150k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, giá khách lẻ một cái 300k, vốn 150k", 12, 150000, 300000],
  ])("%s -> đúng SKU/SL/vốn-món/giá, Bản nháp kho chưa tăng tồn", (cmd, qty, cost, price) => {
    const before = JSON.stringify(products);
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PIN-IPXS");
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SL thiếu/không chia hết/lệch/ý thứ hai/SALES chặn rõ", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền hàng cả lô 300k, bán 450k",
      "Nhập kho 7 pin XS, tiền hàng lô 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền hàng cả lô 1.800.000đ, giá nhập một viên 160k, bán 300k",
      "Nhập kho 12 pin XS, giá nhập một viên 150k, bán 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, cmd).toBe(false);
    expect(run("Nhập kho 12 pin XS, giá nhập một viên 150k, bán 300k", false).ok).toBe(false);
  });
});

describe("checker v28: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ dán lại keo màn hình, vốn 0, giá khách 120k",
    "Nhập kho 1 dịch vụ vệ sinh loa trong, vốn 0, giá khách 80k",
    "Nhập kho 1 dịch vụ kiểm tra Face ID, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
  });
  it("thiếu giá vàng đúng câu; ý thứ hai + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ vệ sinh loa trong, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ vệ sinh loa trong, vốn 0, giá khách 80k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ vệ sinh loa trong, vốn 0, giá khách 80k", false).ok).toBe(false);
  });
});

describe("checker v28: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Wholesale price", "Retail price"],
    ["Giá nhập sỉ", "Giá bán lẻ"],
    ["Unit purchase price", "Unit selling price"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Supplier firm", "Vendor corporation", "Đơn vị phân phối", "Nhà phân phối"])(
    "cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "giá sắp duyệt", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    });
  it.each(["giá chờ duyệt", "đang chờ phê duyệt", "sắp báo giá", "chưa chốt giá bán", "giá đang cập nhật"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["Số lượng nhập vào", "Số lượng xuất ra"],
    ["Received qty", "Shipped qty"],
    ["Actual received", "Expected received"],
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
  it("đặt mua=5/đã nhận=2/đã giao=4 -> nhận 2, không lặng bỏ cột", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL đặt mua", "SL đã nhận", "SL đã giao", "Giá gốc"],
       ["XS", "Pin", "PIN-IPXS", 5, 2, 4, 210000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
    expect(pv.rows[0].warnings.join(" ") + JSON.stringify(pv.mapping)).toMatch(/hai cột|đặt mua|đã giao/);
  });
  it("chặn duy nhất + rác placeholder kèm số đỏ, plan rỗng", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const row of [
      ["", "Pin", "PIN-IPXS", 2, 210000, 450000],
      ["XS", "Pin", "", 2, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", 0, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", -2, 210000, 450000],
      ["Pin 16", "Pin", "PIN-IP16", 2, "", 450000],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "giá chờ duyệt 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v28: tiền tố/NCC demo mới + 3 đường Reno13 F", () => {
  it.each([
    "Hàng vừa cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô hàng vừa về, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đợt hàng mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy từ nhà phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của đơn vị phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
  });
  it("nợ NCC phân phối chặn; SALES tiền tố chặn; 3 đường Reno13 F cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn thiếu tiền nhà phân phối Tuấn Anh").ok).toBe(false);
    expect(run("Lô hàng vừa về, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno13 F, vốn 300k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO13F", currentQty: 0, importQty: 2, afterQty: 2, cost: 300000 });
    expect(cmd.answer + cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Shipped qty", "Received qty", "Wholesale price", "Retail price", "Nhà phân phối"],
       ["Oppo Reno13 F", "Pin", "PIN-OPRENO13F", 5, 2, 300000, "giá chờ duyệt", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO13F", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo Reno13 F", kind: "pin", sku: "PIN-OPRENO13F", existingId: "preno13f", importQty: 2, cost: 300000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO13F", currentQty: 0, importQty: 2, afterQty: 2, cost: 300000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
