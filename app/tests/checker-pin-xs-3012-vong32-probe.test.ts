// CHECKER ĐỘC LẬP VÒNG 32 — probe ĐỐI KHÁNG MỚI ngoài builder/checker
// 31 vòng: series/mẹ-con plausible (Samsung A56/Oppo Reno 14/Vivo
// V60/Redmi Note 15/POCO X8/Honor 400/Infinix Note 50/Tecno
// Spark 40, màn/ốp/cường lực nhóm khác) + subset/lệch hãng +
// hỏi/bán/phiếu/SALES; tiền lô/đơn giá nhãn tiệm thật kề họ vòng
// 32 (giá bán lẻ cho khách mỗi viên/đơn giá bán lẻ cho khách lẻ/
// giá tới tay khách lẻ/vốn cho mỗi viên/tổng tiền vốn chuyến này);
// dịch vụ vốn 0 tên mới; Excel giá mỗi viên/NCC vendor-company/
// placeholder chờ nhà bán-bên cung cấp chưa báo giá/vào-ra/
// actual-expected/đặt-nhận-giao dạng mới; tiền tố/NCC bên nhập
// khẩu/nhà bán sỉ. Không đồng nghĩa nhân tạo; lặng sai SKU/SL/
// tiền/tồn, đỏ oan, tự sinh trùng = FAIL.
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
  pin("pa56", "PIN-SSA56", "A56", 360000, 640000, 1),
  pin("preno14", "PIN-OPRENO14", "Reno 14", 340000, 0, 0),
  pin("pv60", "PIN-VVV60", "V60", 320000, 580000, 2),
  pin("pnote15", "PIN-XMNOTE15", "Note 15", 280000, 510000, 3),
  pin("px8", "PIN-XMX8", "X8", 300000, 0, 0),
  pin("ph400", "PIN-HN400", "400", 290000, 530000, 1),
  pin("pnote50", "PIN-IFNOTE50", "Note 50", 260000, 480000, 2),
  pin("pspark40", "PIN-TCSPARK40", "Spark 40", 240000, 0, 0),
  P({ id: "mhreno14", sku: "MH-OPRENO14", name: "Reno 14", kind: "linh_kien", cost: 1150000, price: 1690000, qty: 1 }),
  P({ id: "opv60", sku: "OP-VVV60", name: "V60", kind: "phu_kien", cost: 35000, price: 90000, qty: 6 }),
  P({ id: "cla56", sku: "CL-SSA56", name: "A56", kind: "cuong_luc", cost: 20000, price: 80000, qty: 9 }),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v32: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A56, vốn 360k", "PIN-SSA56"],
    ["Nhập kho 2 pin Oppo Reno 14, vốn 340k", "PIN-OPRENO14"],
    ["Nhập kho 2 pin Vivo V60, vốn 320k", "PIN-VVV60"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 15, vốn 280k", "PIN-XMNOTE15"],
    ["Nhập kho 2 pin Redmi Note 15, vốn 280k", "PIN-XMNOTE15"],
    ["Nhập kho 2 pin Xiaomi POCO X8, vốn 300k", "PIN-XMX8"],
    ["Nhập kho 2 pin Honor 400, vốn 290k", "PIN-HN400"],
    ["Nhập kho 2 pin Infinix Note 50, vốn 260k", "PIN-IFNOTE50"],
    ["Nhập kho 2 pin Tecno Spark 40, vốn 240k", "PIN-TCSPARK40"],
    ["Nhập kho 2 màn hình Oppo Reno 14, vốn 1,15 triệu, bán 1,69 triệu", "MH-OPRENO14"],
    ["Nhập kho 5 ốp lưng Vivo V60, vốn 35k, bán 90k", "OP-VVV60"],
    ["Nhập kho 10 cường lực Samsung A56, vốn 20k, bán 80k", "CL-SSA56"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A5, vốn 360k", "PIN-SSA56"],
      ["Nhập kho 2 pin Oppo Reno 1, vốn 340k", "PIN-OPRENO14"],
      ["Nhập kho 2 pin Vivo V6, vốn 320k", "PIN-VVV60"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 1, vốn 280k", "PIN-XMNOTE15"],
      ["Nhập kho 2 pin Honor 40, vốn 290k", "PIN-HN400"],
      ["Nhập kho 2 pin Infinix Note 5, vốn 260k", "PIN-IFNOTE50"],
      ["Nhập kho 2 pin Oppo V60, vốn 320k", "PIN-VVV60"],
      ["Nhập kho 2 màn hình Oppo Reno 1, vốn 1,15 triệu, bán 1,69 triệu", "MH-OPRENO14"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno 1 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Infinix Note 5 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo Reno 14 bao nhiêu").answer).toContain("MH-OPRENO14");
    expect(run("Bán 1 ốp lưng Vivo V60").answer).toContain("OP-VVV60");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 14 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO14");
    const salesAsk = run("Giá pin Samsung Galaxy A56 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA56");
    expect(salesAsk.answer).not.toContain("360.000");
    const salesImport = run("Nhập kho 2 pin Oppo Reno 14, vốn 340k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset Reno 1 + SKU Reno 14 đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Reno 1", kind: "pin", sku: "PIN-OPRENO14", existingId: "preno14", importQty: 2, cost: 340000, price: 620000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo Reno 14", "Pin", "PIN-OPRENO14", 2, 340000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v32: tiền lô/đơn giá nhãn tiệm thật", () => {
  it.each([
    ["Nhập kho 12 pin XS, giá bán lẻ cho khách mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, đơn giá bán lẻ cho khách lẻ 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá cho khách lẻ từng viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, vốn cho mỗi viên 150k, giá cho khách lẻ 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá vốn cho mỗi viên 150k, đơn giá cho khách lẻ 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, tổng tiền vốn chuyến này 1,8 triệu, giá cho khách lẻ mỗi viên 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, tiền vốn cả chuyến hàng 1,8 triệu, bán 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 10 dây X89, giá nhập cho mỗi sợi 35k, giá cho khách lẻ mỗi sợi 65k", 10, 35000, 65000, "PK-X89"],
    ["Nhập kho 10 dây X89, vốn mỗi sợi 35k, giá bán lẻ cho khách mỗi sợi 65k", 10, 35000, 65000, "PK-X89"],
    ["Nhập kho 12 pin XS, giá tới tay khách lẻ 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, đơn giá lẻ cho khách mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá lẻ cho khách lẻ mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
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
      "Nhập kho pin XS, tổng tiền vốn chuyến này 300k, giá cho khách lẻ 450k",
      "Nhập kho 7 pin XS, tiền vốn cả chuyến hàng 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn chuyến này 1,8 triệu, vốn cho mỗi viên 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá cho khách lẻ abc",
      "Nhập kho 12 pin XS, vốn cho mỗi viên 150k, giá cho khách lẻ 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, cmd).toBe(false);
    expect(run("Nhập kho 12 pin XS, giá cho khách lẻ mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });
});

describe("checker v32: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ vệ sinh cổng sạc, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ sao lưu ảnh, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ gỡ mật khẩu màn hình, vốn 0, giá khách 150k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
  });
  it("thiếu giá vàng đúng câu; ý thứ hai + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ vệ sinh cổng sạc, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ vệ sinh cổng sạc, vốn 0, giá khách 50k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ vệ sinh cổng sạc, vốn 0, giá khách 50k", false).ok).toBe(false);
  });
});

describe("checker v32: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Giá nhập mỗi viên", "Giá bán lẻ mỗi viên"],
    ["Cost per piece", "Retail price each"],
    ["Purchase price each", "Selling price each"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Vendor company", "Supplier firm", "Import company", "Nhà bán sỉ", "Bên nhập khẩu"])(
    "cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ nhà bán báo giá", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    });
  it.each(["chờ nhà bán báo giá", "đợi nhà cung cấp báo giá", "bên cung cấp chưa báo giá", "nhà phân phối chưa báo giá", "đang chờ nhà bán báo giá", "bên nhập khẩu chưa báo giá", "nhà bán sỉ chưa có giá"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["SL nhập thực tế", "SL xuất dự kiến"],
    ["Số lượng nhập kho thực tế", "Số lượng xuất kho dự kiến"],
    ["Hàng nhập kho", "Hàng xuất kho"],
    ["Actual received qty", "Expected qty"],
    ["Received quantity", "Expected quantity"],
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
      ["SL đã đặt", "SL đã nhận", "SL đã giao"],
      ["Số lượng đặt hàng", "Số lượng nhận hàng", "Số lượng giao hàng"],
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
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ nhà bán báo giá 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v32: tiền tố/NCC demo mới + 3 đường Reno 14", () => {
  it.each([
    "Hàng chuyến này về rồi, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô này hàng mới cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Chuyến này hàng về rồi, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của bên nhập khẩu Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy từ nhà bán sỉ Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng do bên cung cấp Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Hàng đợt này về rồi, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đợt này hàng về rồi, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
  });
  it("nợ NCC bên nhập khẩu chặn; SALES tiền tố chặn; 3 đường Reno 14 cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn thiếu tiền bên nhập khẩu Tuấn Anh").ok).toBe(false);
    expect(run("Hàng chuyến này về rồi, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 14, vốn 340k, giá cho khách lẻ mỗi viên 620k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO14", currentQty: 0, importQty: 2, afterQty: 2, cost: 340000, price: 620000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập thực tế", "SL xuất dự kiến", "Giá nhập mỗi viên", "Giá bán lẻ mỗi viên", "Vendor company"],
       ["Oppo Reno 14", "Pin", "PIN-OPRENO14", 2, 5, 340000, "chờ nhà bán báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO14", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo Reno 14", kind: "pin", sku: "PIN-OPRENO14", existingId: "preno14", importQty: 2, cost: 340000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO14", currentQty: 0, importQty: 2, afterQty: 2, cost: 340000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
