// CHECKER ĐỘC LẬP VÒNG 33 — probe ĐỐI KHÁNG MỚI ngoài builder/checker
// 32 vòng: series/mẹ-con plausible kề (Samsung A57/Oppo Reno 15/
// Vivo V70/Redmi Note 16/POCO X9/Honor 500/Infinix Note 60/Tecno
// Spark 50, màn/ốp/cường lực nhóm khác) + subset/lệch hãng +
// hỏi/bán/phiếu/SALES; tiền lô/đơn giá nhãn tiệm thật kề họ vòng
// 33 (giá đến tay người dùng cuối/giá bán tới tay khách lẻ/giá
// cuối-chốt-niêm yết cho khách lẻ/khách lẻ trả mỗi viên); dịch vụ
// vốn 0 tên mới; Excel giá mỗi viên/NCC importer-firm-trading-
// company/placeholder chờ công ty nhập khẩu-nhà nhập khẩu chưa
// báo giá/vào-ra/quantity-received/đặt mua-nhận về-giao khách dạng
// mới; tiền tố lô hàng/chuyến hàng/đợt hàng mới cập kho + NCC công
// ty nhập khẩu/phân phối. Không đồng nghĩa nhân tạo; lặng sai
// SKU/SL/tiền/tồn, đỏ oan, tự sinh trùng = FAIL.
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
  pin("pa57", "PIN-SSA57", "A57", 370000, 650000, 1),
  pin("preno15", "PIN-OPRENO15", "Reno 15", 350000, 0, 0),
  pin("pv70", "PIN-VVV70", "V70", 330000, 590000, 2),
  pin("pnote16", "PIN-XMNOTE16", "Note 16", 290000, 520000, 3),
  pin("px9", "PIN-XMX9", "X9", 310000, 0, 0),
  pin("ph500", "PIN-HN500", "500", 300000, 540000, 1),
  pin("pnote60", "PIN-IFNOTE60", "Note 60", 270000, 490000, 2),
  pin("pspark50", "PIN-TCSPARK50", "Spark 50", 250000, 0, 0),
  P({ id: "mhreno15", sku: "MH-OPRENO15", name: "Reno 15", kind: "linh_kien", cost: 1180000, price: 1720000, qty: 1 }),
  P({ id: "opv70", sku: "OP-VVV70", name: "V70", kind: "phu_kien", cost: 35000, price: 90000, qty: 6 }),
  P({ id: "cla57", sku: "CL-SSA57", name: "A57", kind: "cuong_luc", cost: 20000, price: 80000, qty: 9 }),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v33: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A57, vốn 370k", "PIN-SSA57"],
    ["Nhập kho 2 pin Oppo Reno 15, vốn 350k", "PIN-OPRENO15"],
    ["Nhập kho 2 pin Vivo V70, vốn 330k", "PIN-VVV70"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 16, vốn 290k", "PIN-XMNOTE16"],
    ["Nhập kho 2 pin Redmi Note 16, vốn 290k", "PIN-XMNOTE16"],
    ["Nhập kho 2 pin Xiaomi POCO X9, vốn 310k", "PIN-XMX9"],
    ["Nhập kho 2 pin Honor 500, vốn 300k", "PIN-HN500"],
    ["Nhập kho 2 pin Infinix Note 60, vốn 270k", "PIN-IFNOTE60"],
    ["Nhập kho 2 pin Tecno Spark 50, vốn 250k", "PIN-TCSPARK50"],
    ["Nhập kho 2 màn hình Oppo Reno 15, vốn 1,18 triệu, bán 1,72 triệu", "MH-OPRENO15"],
    ["Nhập kho 5 ốp lưng Vivo V70, vốn 35k, bán 90k", "OP-VVV70"],
    ["Nhập kho 10 cường lực Samsung A57, vốn 20k, bán 80k", "CL-SSA57"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A5, vốn 370k", "PIN-SSA57"],
      ["Nhập kho 2 pin Oppo Reno 1, vốn 350k", "PIN-OPRENO15"],
      ["Nhập kho 2 pin Vivo V7, vốn 330k", "PIN-VVV70"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 1, vốn 290k", "PIN-XMNOTE16"],
      ["Nhập kho 2 pin Honor 50, vốn 300k", "PIN-HN500"],
      ["Nhập kho 2 pin Infinix Note 6, vốn 270k", "PIN-IFNOTE60"],
      ["Nhập kho 2 pin Oppo V70, vốn 330k", "PIN-VVV70"],
      ["Nhập kho 2 màn hình Oppo Reno 1, vốn 1,18 triệu, bán 1,72 triệu", "MH-OPRENO15"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno 1 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Infinix Note 6 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo Reno 15 bao nhiêu").answer).toContain("MH-OPRENO15");
    expect(run("Bán 1 ốp lưng Vivo V70").answer).toContain("OP-VVV70");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 15 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO15");
    const salesAsk = run("Giá pin Samsung Galaxy A57 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA57");
    expect(salesAsk.answer).not.toContain("370.000");
    const salesImport = run("Nhập kho 2 pin Oppo Reno 15, vốn 350k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset Reno 1 + SKU Reno 15 đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Reno 1", kind: "pin", sku: "PIN-OPRENO15", existingId: "preno15", importQty: 2, cost: 350000, price: 630000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo Reno 15", "Pin", "PIN-OPRENO15", 2, 350000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v33: tiền lô/đơn giá nhãn tiệm thật", () => {
  it.each([
    ["Nhập kho 12 pin XS, giá đến tay người dùng cuối mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá bán tới tay khách lẻ mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá cuối cho khách lẻ mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá chốt cho khách lẻ 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, khách lẻ trả mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, tiền khách lẻ phải trả mỗi viên 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá niêm yết khách lẻ 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, đơn giá tới tay người mua lẻ 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, giá tới tay khách mua lẻ 300k, vốn 150k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá tới tay khách lẻ mỗi viên 300k", 12, 150000, 300000, "PIN-IPXS"],
    ["Nhập kho 10 dây X89, vốn từng sợi 35k, giá tới tay khách lẻ từng sợi 65k", 10, 35000, 65000, "PK-X89"],
    ["Nhập kho 12 pin XS, vốn từng viên 150k, giá cuối cùng cho khách lẻ từng viên 300k", 12, 150000, 300000, "PIN-IPXS"],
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
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá cuối cho khách lẻ 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá cuối cho khách lẻ abc",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá cuối cho khách lẻ 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, cmd).toBe(false);
    expect(run("Nhập kho 12 pin XS, giá cuối cho khách lẻ mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });
});

describe("checker v33: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ chuyển dữ liệu, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ cài đặt ứng dụng, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ kiểm tra pin, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
  });
  it("thiếu giá vàng đúng câu; ý thứ hai + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ chuyển dữ liệu, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ chuyển dữ liệu, vốn 0, giá khách 100k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ chuyển dữ liệu, vốn 0, giá khách 100k", false).ok).toBe(false);
  });
});

describe("checker v33: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Giá mua mỗi viên", "Giá bán mỗi viên"],
    ["Unit cost each", "Unit retail each"],
    ["Cost each", "Retail each"],
    ["Giá vốn mỗi viên", "Giá lẻ mỗi viên"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Importer firm", "Importing firm", "Supplier company", "Vendor firm", "Wholesaler company", "Distributor company", "Trading company", "Import vendor", "Import supplier"])(
    "cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ nhà bán báo giá", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    });
  it.each(["chờ công ty nhập khẩu báo giá", "nhà nhập khẩu chưa báo giá", "công ty phân phối chưa báo giá", "đang xin giá nhà phân phối", "đợi báo giá từ nhà phân phối", "chờ bên bán sỉ báo giá"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["SL nhận kho thực tế", "SL xuất dự kiến"],
    ["Quantity received", "Quantity expected"],
    ["Qty received", "Qty ordered"],
    ["Hàng nhận thực tế", "Hàng đặt mua"],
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
  it("đặt mua/nhận về/giao khách -> nhận 2, không lặng bỏ cột", () => {
    for (const head of [
      ["SL đặt mua", "SL nhận về", "SL giao khách"],
      ["Số lượng đặt", "Số lượng nhận", "Số lượng giao"],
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
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ công ty nhập khẩu báo giá 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v33: tiền tố/NCC demo mới + 3 đường Reno 15", () => {
  it.each([
    "Lô hàng này mới cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô này mới cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Chuyến hàng này mới cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đợt hàng này mới cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô này hàng vừa cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng lô này mới cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của công ty nhập khẩu Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy từ công ty phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng do nhà nhập khẩu Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
  });
  it("nợ NCC công ty nhập khẩu chặn; SALES tiền tố chặn; 3 đường Reno 15 cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn thiếu tiền công ty nhập khẩu Tuấn Anh").ok).toBe(false);
    expect(run("Lô hàng này mới cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 15, vốn 350k, giá cuối cho khách lẻ mỗi viên 630k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO15", currentQty: 0, importQty: 2, afterQty: 2, cost: 350000, price: 630000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhận kho thực tế", "SL xuất dự kiến", "Giá mua mỗi viên", "Giá bán mỗi viên", "Importer firm"],
       ["Oppo Reno 15", "Pin", "PIN-OPRENO15", 2, 5, 350000, "chờ công ty nhập khẩu báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO15", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo Reno 15", kind: "pin", sku: "PIN-OPRENO15", existingId: "preno15", importQty: 2, cost: 350000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO15", currentQty: 0, importQty: 2, afterQty: 2, cost: 350000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
