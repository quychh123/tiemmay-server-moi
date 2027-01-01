// CHECKER ĐỘC LẬP VÒNG 35 — probe ĐỐI KHÁNG MỚI ngoài builder
// Series/mẹ-con plausible kề (A57/Reno 17/V72/Note 18/X11/Honor 700/
// Note 71/Spark 61 + màn/ốp/cường lực) + subset/lệch hãng + hỏi/bán/
// phiếu/SALES; nhãn giá kề họ vòng 35 (bán cuối cùng/chốt cuối/niêm
// yết cho khách lẻ/khách lẻ trả tiền/người mua cuối thanh toán/tới
// người mua cuối/cố định bán lẻ); dịch vụ vốn 0; Excel Cost-Retail
// each/Supplier-Customer each/Purchase-Selling per pc, NCC trade-
// supplier/import-company/vendor-company, placeholder nhà phân phối
// chính thức/đại lý/nhà nhập khẩu/hãng, vào-ra nhận thực tế-dự kiến,
// đặt-nhận-giao; tiền tố cập bến/về tiệm + NCC nhà phân phối chính
// thức/đại lý phân phối/nhà nhập khẩu. Không đồng nghĩa nhân tạo.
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
  pin("pa57", "PIN-SSA57", "A57", 390000, 680000, 1),
  pin("preno17", "PIN-OPRENO17", "Reno 17", 370000, 0, 0),
  pin("pv72", "PIN-VVV72", "V72", 350000, 610000, 2),
  pin("pnote18", "PIN-XMNOTE18", "Note 18", 310000, 550000, 3),
  pin("px11", "PIN-XMX11", "X11", 330000, 0, 0),
  pin("ph700", "PIN-HN700", "700", 320000, 570000, 1),
  pin("pnote71", "PIN-IFNOTE71", "Note 71", 290000, 510000, 2),
  pin("pspark61", "PIN-TCSPARK61", "Spark 61", 270000, 0, 0),
  P({ id: "mhreno17", sku: "MH-OPRENO17", name: "Reno 17", kind: "linh_kien", cost: 1250000, price: 1820000, qty: 1 }),
  P({ id: "opv72", sku: "OP-VVV72", name: "V72", kind: "phu_kien", cost: 35000, price: 90000, qty: 6 }),
  P({ id: "cla57", sku: "CL-SSA57", name: "A57", kind: "cuong_luc", cost: 20000, price: 80000, qty: 9 }),
  P({ id: "dayx91", sku: "PK-X91", name: "Dây X91", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v35: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A57, vốn 390k", "PIN-SSA57"],
    ["Nhập kho 2 pin Oppo Reno 17, vốn 370k", "PIN-OPRENO17"],
    ["Nhập kho 2 pin Vivo V72, vốn 350k", "PIN-VVV72"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 18, vốn 310k", "PIN-XMNOTE18"],
    ["Nhập kho 2 pin Redmi Note 18, vốn 310k", "PIN-XMNOTE18"],
    ["Nhập kho 2 pin Xiaomi POCO X11, vốn 330k", "PIN-XMX11"],
    ["Nhập kho 2 pin Honor 700, vốn 320k", "PIN-HN700"],
    ["Nhập kho 2 pin Infinix Note 71, vốn 290k", "PIN-IFNOTE71"],
    ["Nhập kho 2 pin Tecno Spark 61, vốn 270k", "PIN-TCSPARK61"],
    ["Nhập kho 2 màn hình Oppo Reno 17, vốn 1,25 triệu, bán 1,82 triệu", "MH-OPRENO17"],
    ["Nhập kho 5 ốp lưng Vivo V72, vốn 35k, bán 90k", "OP-VVV72"],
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
      ["Nhập kho 2 pin Samsung Galaxy A5, vốn 390k", "PIN-SSA57"],
      ["Nhập kho 2 pin Oppo Reno 1, vốn 370k", "PIN-OPRENO17"],
      ["Nhập kho 2 pin Vivo V7, vốn 350k", "PIN-VVV72"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 1, vốn 310k", "PIN-XMNOTE18"],
      ["Nhập kho 2 pin Honor 70, vốn 320k", "PIN-HN700"],
      ["Nhập kho 2 pin Infinix Note 7, vốn 290k", "PIN-IFNOTE71"],
      ["Nhập kho 2 pin Tecno Spark 6, vốn 270k", "PIN-TCSPARK61"],
      ["Nhập kho 2 pin Oppo V72, vốn 350k", "PIN-VVV72"],
      ["Nhập kho 2 màn hình Oppo Reno 1, vốn 1,25 triệu, bán 1,82 triệu", "MH-OPRENO17"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno 1 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Tecno Spark 6 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo Reno 17 bao nhiêu").answer).toContain("MH-OPRENO17");
    expect(run("Bán 1 ốp lưng Vivo V72").answer).toContain("OP-VVV72");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 17 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO17");
    const salesAsk = run("Giá pin Samsung Galaxy A57 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA57");
    expect(salesAsk.answer).not.toContain("390.000");
    const salesImport = run("Nhập kho 2 pin Oppo Reno 17, vốn 370k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset Reno 1 + SKU Reno 17 đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Reno 1", kind: "pin", sku: "PIN-OPRENO17", existingId: "preno17", importQty: 2, cost: 370000, price: 660000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo Reno 17", "Pin", "PIN-OPRENO17", 2, 370000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v35: nhãn giá kề họ vòng 35", () => {
  it.each([
    "Nhập kho 12 pin XS, giá bán cuối cùng cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá chốt cuối cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, khách lẻ trả tiền mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, người mua cuối thanh toán mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá tới người mua cuối mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cố định bán lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán cố định mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, khách mua lẻ thanh toán mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cuối cùng cho người mua mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá bán cuối cùng cho khách lẻ mỗi viên 300k",
    "Nhập kho 10 dây X91, vốn từng sợi 35k, giá bán cuối cùng cho khách lẻ từng sợi 65k",
  ])("%s -> đúng SKU/SL/vốn-món/giá", (cmd) => {
    const before = JSON.stringify(products);
    const r = run(cmd);
    const isDay = cmd.includes("dây");
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(isDay ? "PK-X91" : "PIN-IPXS");
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(isDay ? 10 : 12);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(isDay ? 35000 : 150000);
    expect(r.draft?.preview?.price).toBe(isDay ? 65000 : 300000);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SL thiếu/không chia hết/lệch/ý hai thật/SALES chặn rõ", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá bán cuối cùng cho khách lẻ 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá bán cuối cùng cho khách lẻ abc",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá bán cuối cùng cho khách lẻ 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, cmd).toBe(false);
    expect(run("Nhập kho 12 pin XS, giá bán cuối cùng cho khách lẻ mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });
});

describe("checker v35: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ kiểm tra pin, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ sao lưu ảnh, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ vệ sinh loa ngoài, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
  });
  it("thiếu giá vàng đúng câu; ý thứ hai + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ kiểm tra pin, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ kiểm tra pin, vốn 0, giá khách 50k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ kiểm tra pin, vốn 0, giá khách 50k", false).ok).toBe(false);
  });
});

describe("checker v35: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Cost each", "Retail each"],
    ["Supplier each", "Customer each"],
    ["Purchase per pc", "Selling per pc"],
    ["Buying each", "Selling each"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Trade supplier", "Import company", "Vendor company", "Supplier company", "Trading firm", "Import firm"])(
    "cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ nhà bán báo giá", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    });
  it.each(["chờ nhà phân phối chính thức báo giá", "đại lý phân phối chưa báo giá", "nhà nhập khẩu đang báo giá", "bên phân phối sắp báo giá", "hãng chưa báo giá", "nhà cung cấp chờ báo giá"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["SL nhận thực tế", "SL dự kiến"],
    ["Hàng nhận thực", "Hàng dự kiến nhận"],
    ["Received actual qty", "Expected received qty"],
    ["Qty actually received", "Qty expected"],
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
  it("đặt mua/nhận về/giao đi -> nhận 2, không lặng bỏ cột", () => {
    for (const head of [
      ["SL đặt mua", "SL nhận về", "SL giao đi"],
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
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ nhà phân phối chính thức báo giá 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v35: tiền tố/NCC mới + 3 đường Reno 17", () => {
  it.each([
    "Chuyến hàng này mới cập bến, nhập thêm 10 dây X91, đầu vào 35k, bán ra 65k",
    "Lô này vừa về tiệm, nhập thêm 10 dây X91, đầu vào 35k, bán ra 65k",
    "Đợt hàng mới cập bến, nhập thêm 10 dây X91, đầu vào 35k, bán ra 65k",
    "Hàng mới cập bến kho, nhập thêm 10 dây X91, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X91, hàng của nhà phân phối chính thức Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X91, lấy từ đại lý phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X91, hàng do nhà nhập khẩu Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X91", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X91"); }
  });
  it("nợ NCC nhà phân phối chính thức chặn; SALES tiền tố chặn; 3 đường Reno 17 cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X91 đầu vào 35k bán ra 65k, còn thiếu tiền nhà phân phối chính thức Tuấn Anh").ok).toBe(false);
    expect(run("Chuyến hàng này mới cập bến, nhập thêm 10 dây X91, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 17, vốn 370k, giá bán cuối cùng cho khách lẻ mỗi viên 660k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO17", currentQty: 0, importQty: 2, afterQty: 2, cost: 370000, price: 660000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhận thực tế", "SL dự kiến", "Cost each", "Retail each", "Trade supplier"],
       ["Oppo Reno 17", "Pin", "PIN-OPRENO17", 2, 5, 370000, "chờ nhà phân phối chính thức báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO17", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo Reno 17", kind: "pin", sku: "PIN-OPRENO17", existingId: "preno17", importQty: 2, cost: 370000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO17", currentQty: 0, importQty: 2, afterQty: 2, cost: 370000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
