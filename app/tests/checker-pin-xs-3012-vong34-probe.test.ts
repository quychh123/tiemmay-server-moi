// CHECKER ĐỘC LẬP VÒNG 34 — probe ĐỐI KHÁNG MỚI ngoài builder/checker
// 33 vòng: series/mẹ-con plausible kề (Samsung A58/Oppo Reno 16/
// Vivo V71/Redmi Note 17/POCO X10/Honor 600/Infinix Note 70/Tecno
// Spark 60, màn/ốp/cường lực nhóm khác) + subset/lệch hãng +
// hỏi/bán/phiếu/SALES; tiền lô/đơn giá nhãn tiệm thật kề họ vòng
// 34 (giá sau cùng/cố định/bán chốt/niêm yết bán lẻ/khách lẻ
// thanh toán/người dùng cuối trả/đến người mua cuối); dịch vụ
// vốn 0 tên mới; Excel giá từng viên/NCC trade-vendor-distributor-
// import-dealer-partner/placeholder chờ doanh nghiệp-đơn vị-tổ
// chức phân phối-nhập khẩu/vào-ra thực nhận-dự kiến/đặt-nhận-giao
// dạng mới; tiền tố chuyến/lô/đợt hàng mới-vừa về-cập kho + NCC
// doanh nghiệp phân phối/đơn vị nhập khẩu. Không đồng nghĩa nhân
// tạo; lặng sai SKU/SL/tiền/tồn, đỏ oan, tự sinh trùng = FAIL.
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
  pin("pa58", "PIN-SSA58", "A58", 380000, 670000, 1),
  pin("preno16", "PIN-OPRENO16", "Reno 16", 360000, 0, 0),
  pin("pv71", "PIN-VVV71", "V71", 340000, 600000, 2),
  pin("pnote17", "PIN-XMNOTE17", "Note 17", 300000, 540000, 3),
  pin("px10", "PIN-XMX10", "X10", 320000, 0, 0),
  pin("ph600", "PIN-HN600", "600", 310000, 560000, 1),
  pin("pnote70", "PIN-IFNOTE70", "Note 70", 280000, 500000, 2),
  pin("pspark60", "PIN-TCSPARK60", "Spark 60", 260000, 0, 0),
  P({ id: "mhreno16", sku: "MH-OPRENO16", name: "Reno 16", kind: "linh_kien", cost: 1220000, price: 1780000, qty: 1 }),
  P({ id: "opv71", sku: "OP-VVV71", name: "V71", kind: "phu_kien", cost: 35000, price: 90000, qty: 6 }),
  P({ id: "cla58", sku: "CL-SSA58", name: "A58", kind: "cuong_luc", cost: 20000, price: 80000, qty: 9 }),
  P({ id: "dayx90", sku: "PK-X90", name: "Dây X90", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v34: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A58, vốn 380k", "PIN-SSA58"],
    ["Nhập kho 2 pin Oppo Reno 16, vốn 360k", "PIN-OPRENO16"],
    ["Nhập kho 2 pin Vivo V71, vốn 340k", "PIN-VVV71"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 17, vốn 300k", "PIN-XMNOTE17"],
    ["Nhập kho 2 pin Redmi Note 17, vốn 300k", "PIN-XMNOTE17"],
    ["Nhập kho 2 pin Xiaomi POCO X10, vốn 320k", "PIN-XMX10"],
    ["Nhập kho 2 pin Honor 600, vốn 310k", "PIN-HN600"],
    ["Nhập kho 2 pin Infinix Note 70, vốn 280k", "PIN-IFNOTE70"],
    ["Nhập kho 2 pin Tecno Spark 60, vốn 260k", "PIN-TCSPARK60"],
    ["Nhập kho 2 màn hình Oppo Reno 16, vốn 1,22 triệu, bán 1,78 triệu", "MH-OPRENO16"],
    ["Nhập kho 5 ốp lưng Vivo V71, vốn 35k, bán 90k", "OP-VVV71"],
    ["Nhập kho 10 cường lực Samsung A58, vốn 20k, bán 80k", "CL-SSA58"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A5, vốn 380k", "PIN-SSA58"],
      ["Nhập kho 2 pin Oppo Reno 1, vốn 360k", "PIN-OPRENO16"],
      ["Nhập kho 2 pin Vivo V7, vốn 340k", "PIN-VVV71"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 1, vốn 300k", "PIN-XMNOTE17"],
      ["Nhập kho 2 pin Honor 60, vốn 310k", "PIN-HN600"],
      ["Nhập kho 2 pin Infinix Note 7, vốn 280k", "PIN-IFNOTE70"],
      ["Nhập kho 2 pin Oppo V71, vốn 340k", "PIN-VVV71"],
      ["Nhập kho 2 màn hình Oppo Reno 1, vốn 1,22 triệu, bán 1,78 triệu", "MH-OPRENO16"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno 1 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Infinix Note 7 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo Reno 16 bao nhiêu").answer).toContain("MH-OPRENO16");
    expect(run("Bán 1 ốp lưng Vivo V71").answer).toContain("OP-VVV71");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 16 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO16");
    const salesAsk = run("Giá pin Samsung Galaxy A58 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA58");
    expect(salesAsk.answer).not.toContain("380.000");
    const salesImport = run("Nhập kho 2 pin Oppo Reno 16, vốn 360k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset Reno 1 + SKU Reno 16 đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Reno 1", kind: "pin", sku: "PIN-OPRENO16", existingId: "preno16", importQty: 2, cost: 360000, price: 650000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo Reno 16", "Pin", "PIN-OPRENO16", 2, 360000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v34: tiền lô/đơn giá nhãn tiệm thật", () => {
  it.each([
    ["Nhập kho 12 pin XS, giá sau cùng cho khách lẻ mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá cố định cho khách lẻ mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá bán chốt cho khách lẻ mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá niêm yết bán lẻ mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, khách lẻ thanh toán mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, người dùng cuối trả mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá đến người mua cuối mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá cuối cho người mua mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, tiền người mua lẻ trả mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá sau cùng cho khách lẻ mỗi viên 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 10 dây X90, vốn từng sợi 35k, giá sau cùng cho khách lẻ từng sợi 65k", 10, 35000, 65000, "PK-X90"],
    ["Nhập kho 12 pin XS, vốn từng viên 150k, đơn giá niêm yết cho khách lẻ từng viên 300k", 12, 150000, 300000, "PIN-IPXS"],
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
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá sau cùng cho khách lẻ 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá sau cùng cho khách lẻ abc",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá sau cùng cho khách lẻ 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, cmd).toBe(false);
    expect(run("Nhập kho 12 pin XS, giá sau cùng cho khách lẻ mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });
});

describe("checker v34: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ vệ sinh cổng sạc, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ kiểm tra loa trong, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k",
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

describe("checker v34: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Giá mua từng viên", "Giá bán từng viên"],
    ["Purchase each", "Selling each"],
    ["Cost per piece", "Retail per piece"],
    ["Giá nhập từng viên", "Giá lẻ từng viên"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Trade vendor", "Trade distributor", "Import dealer", "Import partner", "Trading partner", "Trade firm", "Trading dealer", "Import wholesaler"])(
    "cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ nhà bán báo giá", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    });
  it.each(["chờ doanh nghiệp phân phối báo giá", "đơn vị nhập khẩu chưa báo giá", "tổ chức phân phối đang báo giá", "bên nhập khẩu sắp báo giá", "công ty cung ứng chờ báo giá", "doanh nghiệp nhập khẩu chưa báo giá"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["SL thực nhận", "SL dự kiến nhận"],
    ["Actual received qty", "Expected qty"],
    ["Hàng thực nhận", "Hàng dự kiến"],
    ["Qty received actual", "Qty expected"],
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
  it("đặt hàng/nhận hàng/giao hàng -> nhận 2, không lặng bỏ cột", () => {
    for (const head of [
      ["SL đặt hàng", "SL nhận hàng", "SL giao hàng"],
      ["Số lượng đặt mua", "Số lượng nhận kho", "Số lượng giao đi"],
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
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ doanh nghiệp phân phối báo giá 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v34: tiền tố/NCC demo mới + 3 đường Reno 16", () => {
  it.each([
    "Chuyến này hàng mới về kho, nhập thêm 10 dây X90, đầu vào 35k, bán ra 65k",
    "Lô hàng này vừa cập kho, nhập thêm 10 dây X90, đầu vào 35k, bán ra 65k",
    "Đợt này hàng vừa về kho, nhập thêm 10 dây X90, đầu vào 35k, bán ra 65k",
    "Hàng chuyến này mới về kho, nhập thêm 10 dây X90, đầu vào 35k, bán ra 65k",
    "Lô này hàng mới về kho, nhập thêm 10 dây X90, đầu vào 35k, bán ra 65k",
    "Đợt hàng này vừa về kho, nhập thêm 10 dây X90, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X90, hàng của doanh nghiệp phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X90, lấy từ đơn vị nhập khẩu Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X90, hàng do doanh nghiệp nhập khẩu Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X90", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X90"); }
  });
  it("nợ NCC doanh nghiệp phân phối chặn; SALES tiền tố chặn; 3 đường Reno 16 cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X90 đầu vào 35k bán ra 65k, còn thiếu tiền doanh nghiệp phân phối Tuấn Anh").ok).toBe(false);
    expect(run("Chuyến này hàng mới về kho, nhập thêm 10 dây X90, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 16, vốn 360k, giá sau cùng cho khách lẻ mỗi viên 650k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO16", currentQty: 0, importQty: 2, afterQty: 2, cost: 360000, price: 650000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL thực nhận", "SL dự kiến nhận", "Giá mua từng viên", "Giá bán từng viên", "Trade vendor"],
       ["Oppo Reno 16", "Pin", "PIN-OPRENO16", 2, 5, 360000, "chờ doanh nghiệp phân phối báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO16", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo Reno 16", kind: "pin", sku: "PIN-OPRENO16", existingId: "preno16", importQty: 2, cost: 360000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO16", currentQty: 0, importQty: 2, afterQty: 2, cost: 360000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
