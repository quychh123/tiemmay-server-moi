// CHECKER ĐỘC LẬP VÒNG 20 — probe ĐỐI KHÁNG MỚI ngoài builder 20 vòng
// + checker 19 vòng, nghiệp vụ thật: model/series hãng chưa từng test
// (A36/Z Fold7/15 Ultra/Turbo 4/Reno14/GT7/Nord 5/Razr/Aquos/Aris/
// Skyline/RedMagic...), SL số chữ bốn mươi..một trăm + tá/chục,
// tiền tố shop/tiệm/cập bến/về kho, NCC đại lý/xưởng/đặt bên/tên
// Minh Khang + nợ NCC dạng mới, Excel cột received/ordered-delivered/
// về-đi kho + giá Purchase/Retail/niêm yết/đề xuất + tiêu đề Tên sản
// phẩm/Danh mục/Mã hàng + placeholder cập nhật giá/TBD/zalo + IMEI 2
// trùng + tên-nhóm lệch model mới, dịch vụ sao lưu/đo pin/dán PPF
// vốn 0/thiếu giá khách/rác, 3 đường, SALES, hủy. Mơ hồ thật chặn/
// liệt kê đạt; lặng sai SKU/SL/tiền/tồn, đỏ oan, tự sinh trùng =
// FAIL. Đồng nghĩa nhân tạo ngoài nghiệp vụ không đưa vào (ghi rõ:
// không bỏ qua ca nghiệp vụ thật nào trong probe).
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
  pin("p11", "PIN-IP11", "11", 220000, 450000, 2),
  pin("pa36", "PIN-SSA36", "A36", 240000),
  pin("pzfold7", "PIN-SSZFOLD7", "Z Fold7", 620000),
  pin("ps25ultra", "PIN-SSS25ULTRA", "S25 Ultra", 580000),
  pin("p15ultra", "PIN-XM15ULTRA", "15 Ultra", 560000),
  pin("pturbo4", "PIN-XMTURBO4", "Turbo 4", 300000),
  pin("px7pro", "PIN-XMX7PRO", "X7 Pro", 330000),
  pin("preno14", "PIN-OPRENO14", "Reno14", 310000),
  pin("pfindx8ultra", "PIN-OPFINDX8ULTRA", "Find X8 Ultra", 590000),
  pin("pa5pro", "PIN-OPA5PRO", "A5 Pro", 210000),
  pin("pv50", "PIN-VOV50", "V50", 320000),
  pin("pneo10pro", "PIN-IQNEO10PRO", "Neo10 Pro", 340000),
  pin("pgt7", "PIN-RMGT7", "GT7", 360000),
  pin("p14proplus", "PIN-RM14PROPLUS", "14 Pro+", 350000),
  pin("p400pro", "PIN-HN400PRO", "400 Pro", 370000),
  pin("pmagicv5", "PIN-HNMAGICV5", "Magic V5", 640000),
  pin("ppura80ultra", "PIN-HWPURA80ULTRA", "Pura 80 Ultra", 610000),
  pin("pnova14", "PIN-HWNOVA14", "Nova 14", 280000),
  pin("prazr60", "PIN-MORAZR60", "Razr 60", 480000),
  pin("pedge60fusion", "PIN-MOEDGE60FUSION", "Edge 60 Fusion", 350000),
  pin("pspark40", "PIN-TCSPARK40", "Spark 40", 190000),
  pin("ppova7", "PIN-TCPOVA7", "Pova 7", 220000),
  pin("phot60pro", "PIN-IFHOT60PRO", "Hot 60 Pro", 230000),
  pin("pnote50pro", "PIN-IFNOTE50PRO", "Note 50 Pro", 270000),
  pin("pnord5", "PIN-OPNORD5", "Nord 5", 380000),
  pin("prog9", "PIN-ASUSROGPHONE9", "ROG Phone 9", 520000),
  pin("pzen12ultra", "PIN-ASUSZENFONE12ULTRA", "Zenfone 12 Ultra", 540000),
  pin("pxperia10vii", "PIN-SONYXPERIA10VII", "Xperia 10 VII", 420000),
  pin("paquosr9", "PIN-SHARPAQUOSR9", "Aquos R9", 400000),
  pin("ppixel10proxl", "PIN-PIXEL10PROXL", "10 Pro XL", 570000),
  pin("pphone3a", "PIN-NOTHINGPHONE3A", "Phone 3a", 290000),
  pin("pbladea76", "PIN-ZTEBLADEA76", "Blade A76", 180000),
  pin("paris", "PIN-VSMARTARIS", "Aris", 200000),
  pin("pjoy4", "PIN-VSMARTJOY4", "Joy4", 170000),
  pin("pa90", "PIN-ITELA90", "A90", 160000),
  pin("predmagic10pro", "PIN-REDMAGIC10PRO", "10 Pro", 550000),
  pin("pskyline", "PIN-HMDSKYLINE", "Skyline", 260000),
  pin("pg42", "PIN-NKG42", "G42", 190000),
  pin("pnote22", "PIN-MEIZUNOTE22", "Note 22", 250000),
  P({ id: "mha36", sku: "MH-SSA36", name: "A36", kind: "linh_kien", cost: 900000, price: 1400000, qty: 1 }),
  P({ id: "opreno14", sku: "OP-OPRENO14", name: "Reno14", kind: "phu_kien", cost: 40000, price: 90000, qty: 5 }),
  P({ id: "clpixel", sku: "CL-PIXEL10PROXL", name: "10 Pro XL", kind: "cuong_luc", cost: 30000, price: 100000, qty: 9 }),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  P({ id: "sach65", sku: "PK-H65", name: "Hộp sạc H65", kind: "phu_kien", cost: 55000, price: 110000, qty: 5 }),
  P({ id: "cl11", sku: "CL-IP11", name: "Cường lực iPhone 11", kind: "cuong_luc", cost: 20000, price: 80000, qty: 20 }),
  P({ id: "dt13", sku: "DT-IP13-128X", name: "iPhone 13 128GB xanh", kind: "may_iphone", model: "iPhone 13", imei: "353456789012399", cost: 8000000, price: 9500000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v20: hãng/model/series mới kèm hãng khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A36, vốn 240k", "PIN-SSA36"],
    ["Nhập kho 2 pin Samsung Galaxy Z Fold7, vốn 620k", "PIN-SSZFOLD7"],
    ["Nhập kho 2 pin Samsung S25 Ultra, vốn 580k", "PIN-SSS25ULTRA"],
    ["Nhập kho 2 pin Xiaomi 15 Ultra, vốn 560k", "PIN-XM15ULTRA"],
    ["Nhập kho 2 pin Redmi Turbo 4, vốn 300k", "PIN-XMTURBO4"],
    ["Nhập kho 2 pin POCO X7 Pro, vốn 330k", "PIN-XMX7PRO"],
    ["Nhập kho 2 pin Oppo Reno14, vốn 310k", "PIN-OPRENO14"],
    ["Nhập kho 2 pin Oppo Find X8 Ultra, vốn 590k", "PIN-OPFINDX8ULTRA"],
    ["Nhập kho 2 pin Oppo A5 Pro, vốn 210k", "PIN-OPA5PRO"],
    ["Nhập kho 2 pin Vivo V50, vốn 320k", "PIN-VOV50"],
    ["Nhập kho 2 pin iQOO Neo10 Pro, vốn 340k", "PIN-IQNEO10PRO"],
    ["Nhập kho 2 pin Realme GT7, vốn 360k", "PIN-RMGT7"],
    ["Nhập kho 2 pin Realme 14 Pro+, vốn 350k", "PIN-RM14PROPLUS"],
    ["Nhập kho 2 pin Honor 400 Pro, vốn 370k", "PIN-HN400PRO"],
    ["Nhập kho 2 pin Honor Magic V5, vốn 640k", "PIN-HNMAGICV5"],
    ["Nhập kho 2 pin Huawei Pura 80 Ultra, vốn 610k", "PIN-HWPURA80ULTRA"],
    ["Nhập kho 2 pin Huawei Nova 14, vốn 280k", "PIN-HWNOVA14"],
    ["Nhập kho 2 pin Motorola Razr 60, vốn 480k", "PIN-MORAZR60"],
    ["Nhập kho 2 pin Motorola Edge 60 Fusion, vốn 350k", "PIN-MOEDGE60FUSION"],
    ["Nhập kho 2 pin Tecno Spark 40, vốn 190k", "PIN-TCSPARK40"],
    ["Nhập kho 2 pin Tecno Pova 7, vốn 220k", "PIN-TCPOVA7"],
    ["Nhập kho 2 pin Infinix Hot 60 Pro, vốn 230k", "PIN-IFHOT60PRO"],
    ["Nhập kho 2 pin Infinix Note 50 Pro, vốn 270k", "PIN-IFNOTE50PRO"],
    ["Nhập kho 2 pin OnePlus Nord 5, vốn 380k", "PIN-OPNORD5"],
    ["Nhập kho 2 pin Asus ROG Phone 9, vốn 520k", "PIN-ASUSROGPHONE9"],
    ["Nhập kho 2 pin Asus Zenfone 12 Ultra, vốn 540k", "PIN-ASUSZENFONE12ULTRA"],
    ["Nhập kho 2 pin Sony Xperia 10 VII, vốn 420k", "PIN-SONYXPERIA10VII"],
    ["Nhập kho 2 pin Sharp Aquos R9, vốn 400k", "PIN-SHARPAQUOSR9"],
    ["Nhập kho 2 pin Google Pixel 10 Pro XL, vốn 570k", "PIN-PIXEL10PROXL"],
    ["Nhập kho 2 pin Nothing Phone 3a, vốn 290k", "PIN-NOTHINGPHONE3A"],
    ["Nhập kho 2 pin ZTE Blade A76, vốn 180k", "PIN-ZTEBLADEA76"],
    ["Nhập kho 2 pin Vsmart Aris, vốn 200k", "PIN-VSMARTARIS"],
    ["Nhập kho 2 pin Vsmart Joy4, vốn 170k", "PIN-VSMARTJOY4"],
    ["Nhập kho 2 pin Itel A90, vốn 160k", "PIN-ITELA90"],
    ["Nhập kho 2 pin RedMagic 10 Pro, vốn 550k", "PIN-REDMAGIC10PRO"],
    ["Nhập kho 2 pin HMD Skyline, vốn 260k", "PIN-HMDSKYLINE"],
    ["Nhập kho 2 pin Nokia G42, vốn 190k", "PIN-NKG42"],
    ["Nhập kho 2 pin Meizu Note 22, vốn 250k", "PIN-MEIZUNOTE22"],
    ["Nhập kho 2 màn hình Samsung A36, vốn 900k, bán 1tr4", "MH-SSA36"],
    ["Nhập kho 5 ốp lưng Oppo Reno14, vốn 40k, bán 90k", "OP-OPRENO14"],
    ["Nhập kho 9 cường lực Google Pixel 10 Pro XL, vốn 30k, bán 100k", "CL-PIXEL10PROXL"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch model/hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A35, vốn 240k", "PIN-SSA36"],
      ["Nhập kho 2 pin Samsung Galaxy Z Flip7, vốn 620k", "PIN-SSZFOLD7"],
      ["Nhập kho 2 pin Xiaomi 15, vốn 560k", "PIN-XM15ULTRA"],
      ["Nhập kho 2 pin Oppo Reno13, vốn 310k", "PIN-OPRENO14"],
      ["Nhập kho 2 pin Realme GT7 Pro, vốn 360k", "PIN-RMGT7"],
      ["Nhập kho 2 pin OnePlus Nord 4, vốn 380k", "PIN-OPNORD5"],
      ["Nhập kho 2 pin Sony Xperia 1 VII, vốn 420k", "PIN-SONYXPERIA10VII"],
      ["Nhập kho 2 pin Oppo Nord 5, vốn 380k", "PIN-OPNORD5"],
      ["Nhập kho 2 pin Samsung Turbo 4, vốn 300k", "PIN-XMTURBO4"],
      ["Nhập kho 2 pin Motorola Edge 60, vốn 350k", "PIN-MOEDGE60FUSION"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá model mới đúng SKU, SALES không lộ vốn + nhập chặn", () => {
    const ask = run("Giá pin Samsung Galaxy A36 bao nhiêu");
    expect(ask.answer).toContain("PIN-SSA36");
    const salesAsk = run("Giá pin Oppo Reno14 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-OPRENO14");
    expect(salesAsk.answer).not.toContain("310.000");
    const salesImport = run("Nhập kho 2 pin Samsung Galaxy A36, vốn 240k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
    expect(salesImport.answer).not.toContain("240.000");
  });
});

describe("checker v20: SL số chữ bốn mươi..một trăm + tá/chục", () => {
  it.each([
    ["Nhập kho bốn mươi hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 40, 20000, 80000],
    ["Nhập kho năm mươi lăm sợi dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 55, 35000, 65000],
    ["Nhập kho sáu mươi viên pin XS, vốn 200k, bán 450k", "PIN-IPXS", 60, 200000, 450000],
    ["Nhập kho bảy mươi hai hộp sạc H65 mỗi hộp 55k bán 110k", "PK-H65", 72, 55000, 110000],
    ["Nhập kho tám mươi sợi dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 80, 35000, 65000],
    ["Nhập kho chín mươi hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 90, 20000, 80000],
    ["Nhập kho một trăm hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 100, 20000, 80000],
    ["Nhập kho dây X89, SL: bốn mươi, đầu vào 35k, bán ra 65k", "PK-X89", 40, 35000, 65000],
    ["Nhập kho pin XS, số lượng năm mươi lăm, vốn 200k, bán 450k", "PIN-IPXS", 55, 200000, 450000],
    ["Nhập kho pin XS, số lượng nhập bốn mươi viên, vốn 200k, bán 450k", "PIN-IPXS", 40, 200000, 450000],
  ])("%s -> đúng SKU/SL/vốn/giá", (cmd, sku, qty, cost, price) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
  });
  it("tá/chục: đúng qty hoặc chặn hỏi rõ, cấm qty 1 lặng/tự sinh", () => {
    for (const [cmd, qty] of [
      ["Nhập kho một tá cường lực iPhone 11 mỗi hộp 20k bán 80k", 12],
      ["Nhập kho hai chục hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", 20],
    ] as const) {
      const r = run(cmd);
      if (r.ok) {
        expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("CL-IP11");
        expect(r.draft?.qty ?? r.draft?.preview?.importQty, `${cmd} :: ${r.answer}`).toBe(qty);
      }
    }
  });
});

describe("checker v20: Excel cột received/ordered + về/đi kho họ mới", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["Qty received", "Qty ordered"],
    ["Delivered qty", "Ordered qty"],
    ["Số lượng nhận hàng", "Số lượng đặt hàng"],
    ["SL về kho", "SL đi kho"],
    ["Nhập thực tế", "Nhập dự kiến"],
    ["Hàng nhận về", "Hàng đặt mua"],
  ])("cột %s=2 thắng %s=5 mọi thứ tự + cảnh báo/mapping, plan 2", (realCol, altCol) => {
    for (const cols of [[altCol, realCol], [realCol, altCol]]) {
      const row = cols[0] === altCol ? [5, 2] : [2, 5];
      const pv = buildExcelPreview([H(cols), ["XS", "Pin", "PIN-IPXS", ...row, 210000]], products);
      expect(pv.rows[0].status, `${cols.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
      expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
      expect(pv.mapping).toContainEqual({ field: "SL đối chiếu (không dùng)", header: altCol });
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
    }
  });
});

describe("checker v20: Excel cột giá/tiêu đề/placeholder/IMEI2 biến thể", () => {
  it.each([
    ["Purchase price", "Retail price"],
    ["Buying price", "Selling price"],
    ["Giá mua vào", "Giá niêm yết"],
    ["Giá nhập kho", "Giá đề xuất bán"],
  ])("cột giá %s/%s đọc đúng vốn/giá khách, plan đúng tiền", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
  });
  it.each([
    ["Tên sản phẩm", "Danh mục", "Mã hàng"],
    ["Product name", "Category", "Item code"],
    ["Tên hàng", "Loại hàng", "Mã kho"],
  ])("tiêu đề %s/%s/%s nhận đúng hàng/nhóm/SKU", (nameCol, groupCol, skuCol) => {
    const pv = buildExcelPreview(
      [[nameCol, groupCol, skuCol, "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
    expect(pv.rows[0].status, `${nameCol}/${groupCol}/${skuCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.sku).toBe("PIN-IPXS");
  });
  it.each([
    "chưa cập nhật giá", "giá đang cập nhật", "để giá sau", "hỏi giá qua zalo",
    "inbox shop nhé", "TBD", "price pending", "chưa xác định giá",
    "liên hệ trực tiếp để biết giá", "giá tốt nhất liên hệ shop",
  ])("giá khách %s = thiếu giá vàng đúng câu spec, vẫn nhập", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("placeholder SKU cũ giữ giá cũ; rác kèm số/chữ lạ đỏ; giá gốc placeholder đỏ", () => {
    const pvOld = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["11", "Pin", "PIN-IP11", 2, 220000, "chưa cập nhật giá"]], products);
    expect(planExcelImport(pvOld, products, { updatePrice: true })[0]?.price).toBe(450000);
    for (const bad of ["TBD 123", "chưa cập nhật giá abc", "inbox shop 450k5"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], products);
      expect(pv.rows[0].status, `BAD=${bad}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toEqual([]);
    }
    const pvCost = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin mới XYZ", "Pin", "PIN-XYZ-MOI", 2, "chưa cập nhật giá", 450000]], products);
    expect(pvCost.rows[0].status).toBe("error");
  });
  it("IMEI 2: một máy hai IMEI plan 1; trùng IMEI 2 hai dòng plan tối đa 1", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "IMEI 1", "IMEI 2", "SL nhập", "Giá gốc", "Giá khách"];
    const one = buildExcelPreview([head,
      ["iPhone 14", "Điện thoại", "DT-IP14-A", "353456789012388", "353456789012389", 1, 9000000, 10500000]], products);
    expect(one.rows[0].status, JSON.stringify(one.rows[0].issues)).toBe("valid");
    expect(planExcelImport(one, products, { updatePrice: true }).length).toBe(1);
    const dup2 = buildExcelPreview([head,
      ["iPhone 14", "Điện thoại", "DT-IP14-A", "353456789012388", "353456789012389", 1, 9000000, 10500000],
      ["iPhone 14", "Điện thoại", "DT-IP14-B", "353456789012390", "3534 5678 9012 389", 1, 9000000, 10500000]], products);
    expect(planExcelImport(dup2, products, { updatePrice: true }).length,
      JSON.stringify(dup2.rows.map((r) => [r.status, r.issues]))).toBeLessThanOrEqual(1);
  });
  it("tên/nhóm lệch SKU model mới đỏ; SL nghìn/dạng hộp đọc đúng; NCC-ngày đối chiếu", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    const nameBad = buildExcelPreview([head, ["A35", "Pin", "PIN-SSA36", 2, 240000, 480000]], products);
    expect(nameBad.rows[0].status, JSON.stringify(nameBad.rows[0].issues)).toBe("error");
    const groupBad = buildExcelPreview([head, ["A36", "Ốp lưng", "PIN-SSA36", 2, 240000, 480000]], products);
    expect(groupBad.rows[0].status, JSON.stringify(groupBad.rows[0].issues)).toBe("error");
    const big = buildExcelPreview([head, ["Cường lực iPhone 11", "Cường lực", "CL-IP11", "1.000", 20000, 80000]], products);
    expect(big.rows[0].status, JSON.stringify(big.rows[0].issues)).toBe("valid");
    expect(big.rows[0].importQty).toBe(1000);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Nhà phân phối", "Ngày về hàng"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "chưa cập nhật giá", "Minh Khang", "30/12/2026"]], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0].issues)).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping)).toContain("Nhà phân phối");
  });
});

describe("checker v20: câu demo tiền tố shop/tiệm/cập bến + NCC họ mới", () => {
  it.each([
    "Shop vừa nhập về 10 dây X89, đầu vào 35k, bán ra 65k",
    "Tiệm mới lấy về 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng vừa cập bến: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng đã về kho: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Vừa về thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập thêm cho shop 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lấy thêm cho tiệm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Cho shop nhập 10 dây X89, đầu vào 35k, bán ra 65k",
    "Em vừa lấy về 10 dây X89, đầu vào 35k, bán ra 65k",
    "Anh mới lấy về 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/vốn/giá", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(35000);
    expect(r.draft?.preview?.price).toBe(65000);
  });
  it.each([
      ["Nhập kho 10 dây X89, lấy ở đại lý Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, mua ở xưởng Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, hàng từ đại lý Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, do đại lý Tuấn Anh giao, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, đặt bên Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, hàng đặt của Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Tuấn Anh giao hàng: nhập kho 10 dây X89, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, bên Tuấn Anh gửi hàng, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, NCC Minh Khang, đầu vào 35k, bán ra 65k", "Minh Khang"],
      ["Nhập kho 10 dây X89, mua từ Minh Khang Mobile, đầu vào 35k, bán ra 65k", "Minh Khang Mobile"],
  ] as const)("NCC %s -> ghi nhận đúng tên, không tự thêm/lưu", (cmd, name) => {
      const r = run(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PK-X89");
      expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(10);
      expect(r.answer + r.warnings.join(" ")).toContain(name);
      expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
  });
  it("không áp demo trái luật: nhiều món/xuất kho/nợ NCC dạng mới chặn", () => {
    expect(run("Shop vừa nhập về 10 dây X89 đầu vào 35k bán ra 65k và 5 pin iPhone 11 vốn 180k bán 350k").ok).toBe(false);
    expect(run("Xuất kho 10 dây X89, đầu vào 35k, bán ra 65k").draft?.sku ?? "").not.toBe("PK-X89");
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, chưa thanh toán cho Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn nợ Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, trả sau cho bên Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, ghi nợ Tuấn Anh").ok).toBe(false);
  });
});

describe("checker v20: dịch vụ vốn 0 họ mới + thiếu giá khách/rác/âm", () => {
  it.each([
    "Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ đo pin, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ cài ứng dụng, vốn 0, giá khách 80k",
    "Nhập kho 1 dịch vụ dán PPF, vốn 0, giá khách 150k",
    "Nhập kho 1 dịch vụ kiểm tra pin, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
  });
  it("dịch vụ thiếu giá khách vàng vẫn nhập; vốn rác/âm + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ đo pin, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ đo pin, vốn abc, giá khách 50k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ đo pin, vốn -50k, giá khách 50k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ đo pin, vốn 0, giá khách 50k", false).ok).toBe(false);
  });
});

describe("checker v20: 3 đường cùng A36 + hủy không đổi dataset", () => {
  it("câu lệnh/Excel received-ordered/form cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Samsung Galaxy A36, vốn 240k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.sku).toBe("PIN-SSA36");
    expect(cmd.draft?.preview).toMatchObject({ currentQty: 0, importQty: 2, afterQty: 2, cost: 240000, checkStatus: "yellow" });
    expect(cmd.answer + cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Qty ordered", "Qty received", "Giá gốc", "Giá khách"],
       ["A36", "Pin", "PIN-SSA36", 5, 2, 240000, "chưa cập nhật giá"]], products);
    expect(pv.rows[0]).toMatchObject({ status: "valid", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-SSA36", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "A36", kind: "pin", sku: "PIN-SSA36", existingId: "pa36", importQty: 2, cost: 240000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-SSA36", currentQty: 0, importQty: 2, afterQty: 2, cost: 240000, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
