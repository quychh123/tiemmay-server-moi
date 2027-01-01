// CHECKER ĐỘC LẬP VÒNG 22 — probe ĐỐI KHÁNG MỚI ngoài builder 22 vòng
// + checker 21 vòng, nghiệp vụ thật: model kèm hãng chưa từng test
// (RedMagic 9 Pro/Phone 2a/Pixel 9 Pro/Reno 12/A35/14T Pro/Note 13
// Pro+/X6/Spark 20/Nova 12/Xperia 1 VI/Moto G84/Skyline/12R/Z9/Y28/
// X9b/S24 FE), tiền chữ trăm/triệu/rưỡi/lẻ biến thể + mơ hồ, Excel
// received thắng backorder/advance/đặt trước/đặt hàng + giá đầu vào-
// đầu ra/unit cost-retail + tiêu đề Tên hàng-Danh mục-Mã hàng/Product
// name-Category-Product code + placeholder chưa có giá/giá liên hệ/
// TBC/N/A + IMEI SIM chính-phụ/Primary-Secondary/Số IMEI chính-phụ
// trùng chéo + NCC Tổng đại lý/Nhà bán sỉ/Wholesaler/Dealer + ngày
// nhận/delivery + SL nghìn/đơn vị chữ, tiền tố về biến thể mới, NCC
// tổng đại lý/cung cấp, dịch vụ sao lưu/cài ứng dụng vốn 0/rác, 3
// đường, SALES, hủy. Mơ hồ thật chặn/liệt kê đạt; lặng sai SKU/SL/
// tiền/tồn, đỏ oan, tự sinh trùng = FAIL. Đồng nghĩa nhân tạo ngoài
// nghiệp vụ không đưa vào (ghi rõ: không bỏ qua ca nghiệp vụ thật).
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
  pin("predmagic9pro", "PIN-ZTEREDMAGIC9PRO", "RedMagic 9 Pro", 520000),
  pin("pphone2a", "PIN-NTPHONE2A", "Phone 2a", 300000),
  pin("ppixel9pro", "PIN-GGPIXEL9PRO", "Pixel 9 Pro", 580000),
  pin("preno12", "PIN-OPRENO12", "Reno 12", 310000),
  pin("pa35", "PIN-SSA35", "A35", 290000),
  pin("p14tpro", "PIN-XM14TPRO", "14T Pro", 340000),
  pin("pnote13prop", "PIN-XMNOTE13PROP", "Note 13 Pro+", 320000),
  pin("ppocox6", "PIN-XMX6", "X6", 270000),
  pin("pspark20", "PIN-TCSPARK20", "Spark 20", 170000),
  pin("pnova12", "PIN-HWNOVA12", "Nova 12", 300000),
  pin("pxperia1vi", "PIN-SONYXPERIA1VI", "Xperia 1 VI", 650000),
  pin("pmotog84", "PIN-MOMOTOG84", "Moto G84", 240000),
  pin("pskyline", "PIN-HMDSKYLINE", "Skyline", 260000),
  pin("p12r", "PIN-OP12R", "12R", 380000),
  pin("piqooz9", "PIN-VOZ9", "Z9", 250000),
  pin("py28", "PIN-VOY28", "Y28", 200000),
  pin("px9b", "PIN-HNX9B", "X9b", 280000),
  pin("ps24fe", "PIN-SSS24FE", "S24 FE", 420000),
  P({ id: "oppixel9pro", sku: "OP-GGPIXEL9PRO", name: "Pixel 9 Pro", kind: "phu_kien", cost: 40000, price: 100000, qty: 4 }),
  P({ id: "mhreno12", sku: "MH-OPRENO12", name: "Reno 12", kind: "linh_kien", cost: 900000, price: 1300000, qty: 1 }),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  P({ id: "cl11", sku: "CL-IP11", name: "Cường lực iPhone 11", kind: "cuong_luc", cost: 20000, price: 80000, qty: 20 }),
  P({ id: "dt13", sku: "DT-IP13-128X", name: "iPhone 13 128GB xanh", kind: "may_iphone", model: "iPhone 13", imei: "353456789012399", cost: 8000000, price: 9500000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v22: model kèm hãng chưa từng test khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin ZTE Nubia RedMagic 9 Pro, vốn 520k", "PIN-ZTEREDMAGIC9PRO"],
    ["Nhập kho 2 pin Nothing Phone 2a, vốn 300k", "PIN-NTPHONE2A"],
    ["Nhập kho 2 pin Google Pixel 9 Pro, vốn 580k", "PIN-GGPIXEL9PRO"],
    ["Nhập kho 2 pin Oppo Reno 12, vốn 310k", "PIN-OPRENO12"],
    ["Nhập kho 2 pin Samsung Galaxy A35, vốn 290k", "PIN-SSA35"],
    ["Nhập kho 2 pin Xiaomi 14T Pro, vốn 340k", "PIN-XM14TPRO"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 13 Pro+, vốn 320k", "PIN-XMNOTE13PROP"],
    ["Nhập kho 2 pin POCO X6, vốn 270k", "PIN-XMX6"],
    ["Nhập kho 2 pin Tecno Spark 20, vốn 170k", "PIN-TCSPARK20"],
    ["Nhập kho 2 pin Huawei Nova 12, vốn 300k", "PIN-HWNOVA12"],
    ["Nhập kho 2 pin Sony Xperia 1 VI, vốn 650k", "PIN-SONYXPERIA1VI"],
    ["Nhập kho 2 pin Motorola Moto G84, vốn 240k", "PIN-MOMOTOG84"],
    ["Nhập kho 2 pin HMD Skyline, vốn 260k", "PIN-HMDSKYLINE"],
    ["Nhập kho 2 pin OnePlus 12R, vốn 380k", "PIN-OP12R"],
    ["Nhập kho 2 pin iQOO Z9, vốn 250k", "PIN-VOZ9"],
    ["Nhập kho 2 pin Vivo Y28, vốn 200k", "PIN-VOY28"],
    ["Nhập kho 2 pin Honor X9b, vốn 280k", "PIN-HNX9B"],
    ["Nhập kho 2 pin Samsung Galaxy S24 FE, vốn 420k", "PIN-SSS24FE"],
    ["Nhập kho 5 ốp lưng Google Pixel 9 Pro, vốn 40k, bán 100k", "OP-GGPIXEL9PRO"],
    ["Nhập kho 2 màn hình Oppo Reno 12, vốn 900k, bán 1tr3", "MH-OPRENO12"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng/hậu tố thiếu không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Google Pixel 9, vốn 580k", "PIN-GGPIXEL9PRO"],
      ["Nhập kho 2 pin Oppo Reno 11, vốn 310k", "PIN-OPRENO12"],
      ["Nhập kho 2 pin Samsung Galaxy A25, vốn 290k", "PIN-SSA35"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 13 Pro, vốn 320k", "PIN-XMNOTE13PROP"],
      ["Nhập kho 2 pin Sony Xperia 1 V, vốn 650k", "PIN-SONYXPERIA1VI"],
      ["Nhập kho 2 pin Samsung Pixel 9 Pro, vốn 580k", "PIN-GGPIXEL9PRO"],
      ["Nhập kho 2 pin Google Reno 12, vốn 310k", "PIN-OPRENO12"],
      ["Nhập kho 2 pin Samsung Galaxy S24, vốn 420k", "PIN-SSS24FE"],
      ["Nhập kho 2 pin Honor X9a, vốn 280k", "PIN-HNX9B"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá model mới đúng SKU, SALES không lộ vốn + nhập chặn ADMIN", () => {
    expect(run("Giá pin Google Pixel 9 Pro bao nhiêu").answer).toContain("PIN-GGPIXEL9PRO");
    const salesAsk = run("Giá pin Oppo Reno 12 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-OPRENO12");
    expect(salesAsk.answer).not.toContain("310.000");
    const salesImport = run("Nhập kho 2 pin Google Pixel 9 Pro, vốn 580k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
});

describe("checker v22: tiền chữ trăm/triệu/rưỡi/lẻ biến thể mới", () => {
  it.each([
    ["Nhập kho 10 pin XS, vốn một trăm tám mươi nghìn, bán ba trăm năm mươi nghìn", "PIN-IPXS", 10, 180000, 350000],
    ["Nhập kho 2 màn hình Oppo Reno 12, giá gốc chín trăm nghìn, giá khách một triệu ba trăm nghìn", "MH-OPRENO12", 2, 900000, 1300000],
    ["Nhập kho 10 dây X89, vốn chín mươi nghìn, bán một trăm hai mươi nghìn", "PK-X89", 10, 90000, 120000],
    ["Nhập kho 2 pin XS, vốn một triệu rưỡi, bán hai triệu", "PIN-IPXS", 2, 1500000, 2000000],
    ["Nhập kho hai mươi pin XS, vốn một trăm năm mươi nghìn một viên, bán hai trăm nghìn", "PIN-IPXS", 20, 150000, 200000],
    ["Nhập kho 10 pin XS, đầu vào một trăm bảy mươi lăm nghìn, đầu ra ba trăm nghìn", "PIN-IPXS", 10, 175000, 300000],
  ])("%s -> đúng SKU/SL/vốn/giá", (cmd, sku, qty, cost, price) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
  });
  it("tiền chữ mơ hồ/nợ khách: chặn rõ, cấm lặng số tiền", () => {
    expect(run("Nhập kho 10 pin XS, vốn vài trăm nghìn, bán hai trăm nghìn").ok).toBe(false);
    expect(run("Nhập kho 10 pin XS, vốn một trăm nghìn, bán cho khách nợ hai trăm nghìn").ok).toBe(false);
  });
});

describe("checker v22: Excel received thắng đặt trước/đặt hàng biến thể mới", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["Received into stock", "Backorder qty"],
    ["Delivered qty", "Advance order qty"],
    ["Hàng về kho", "Hàng đặt trước"],
    ["SL vào kho", "SL đặt hàng"],
    ["Qty arrived", "Preorder quantity"],
    ["SL đã nhận", "SL đặt mua"],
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

describe("checker v22: Excel giá/tiêu đề/placeholder/IMEI/NCC/SL biến thể mới", () => {
  it.each([
    ["Giá đầu vào", "Giá đầu ra"],
    ["Unit cost", "Retail price"],
    ["Cost (VND)", "Price (VND)"],
  ])("cột giá %s/%s đọc đúng vốn/giá khách", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
  });
  it.each([
    ["Tên hàng", "Danh mục", "Mã hàng"],
    ["Product name", "Category", "Product code"],
  ])("tiêu đề %s/%s/%s nhận đúng hàng/nhóm/SKU", (nameCol, groupCol, skuCol) => {
    const pv = buildExcelPreview(
      [[nameCol, groupCol, skuCol, "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
    expect(pv.rows[0].status, `${nameCol}/${groupCol}/${skuCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.sku).toBe("PIN-IPXS");
  });
  it.each([
    "chưa có giá", "giá liên hệ", "TBC", "N/A", "-", "chờ cập nhật giá",
  ])("giá khách %s = thiếu giá vàng đúng câu spec, vẫn nhập", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("IMEI SIM chính/phụ + Primary/Secondary + Số IMEI chính/phụ: trùng chéo plan tối đa 1, một máy plan 1", () => {
    for (const [c1, c2] of [["IMEI SIM chính", "IMEI SIM phụ"], ["Primary IMEI", "Secondary IMEI"], ["Số IMEI chính", "Số IMEI phụ"]] as const) {
      const head = ["Hàng hóa", "Nhóm", "SKU", c1, c2, "SL nhập", "Giá gốc", "Giá khách"];
      const one = buildExcelPreview([head,
        ["iPhone 14", "Điện thoại", "DT-IP14-A", "353456789012388", "353456789012389", 1, 9000000, 10500000]], products);
      expect(one.rows[0].status, `${c1}/${c2} :: ${JSON.stringify(one.rows[0].issues)}`).toBe("valid");
      expect(planExcelImport(one, products, { updatePrice: true }).length).toBe(1);
      expect(JSON.stringify(one.mapping)).toContain(c1);
      expect(JSON.stringify(one.mapping)).toContain(c2);
      const cross = buildExcelPreview([head,
        ["iPhone 14", "Điện thoại", "DT-IP14-A", "353456789012388", "353456789012389", 1, 9000000, 10500000],
        ["iPhone 14", "Điện thoại", "DT-IP14-B", "353456789012389", "353456789012390", 1, 9000000, 10500000]], products);
      expect(planExcelImport(cross, products, { updatePrice: true }).length,
        `${c1}/${c2} cross :: ${JSON.stringify(cross.rows.map((r) => [r.status, r.issues]))}`).toBeLessThanOrEqual(1);
    }
  });
  it("tên lệch subset đỏ, tên đúng dính xanh; SL nghìn/đơn vị; NCC-ngày đối chiếu biến thể mới", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const [name, sku, cost] of [
      ["Pixel 9", "PIN-GGPIXEL9PRO", 580000],
      ["Reno 11", "PIN-OPRENO12", 310000],
      ["S24", "PIN-SSS24FE", 420000],
    ] as const) {
      const pv = buildExcelPreview([head, [name, "Pin", sku, 2, cost, 900000]], products);
      expect(pv.rows[0].status, `${name}/${sku} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
    }
    const okName = buildExcelPreview([head, ["Pixel9Pro", "Pin", "PIN-GGPIXEL9PRO", 2, 580000, 900000]], products);
    expect(okName.rows[0].status, JSON.stringify(okName.rows[0].issues)).toBe("valid");
    const pvQty = buildExcelPreview([head, ["Cường lực iPhone 11", "Cường lực", "CL-IP11", "1.250", 20000, 80000]], products);
    expect(pvQty.rows[0].status, JSON.stringify(pvQty.rows[0].issues)).toBe("valid");
    expect(pvQty.rows[0].importQty).toBe(1250);
    // SL kèm đơn vị chữ: hoặc đọc đúng 12 hoặc đỏ rõ — cấm lặng số khác
    const pvUnit = buildExcelPreview([head, ["Cường lực iPhone 11", "Cường lực", "CL-IP11", "12 cái", 20000, 80000]], products);
    expect(pvUnit.rows[0].status === "error" || pvUnit.rows[0].importQty === 12,
      `12 cái :: ${pvUnit.rows[0].status} qty=${pvUnit.rows[0].importQty}`).toBe(true);
    for (const [nccCol, dateCol] of [["Tổng đại lý", "Ngày nhận hàng"], ["Nhà bán sỉ", "Delivery date"], ["Wholesaler", "Ngày nhập kho"], ["Dealer", "Ngày mua"]] as const) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol, dateCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chưa có giá", "Tuấn Anh", "30/12/2026"]], products);
      expect(pv.rows[0].status, `${nccCol} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping), dateCol).toContain(dateCol);
    }
  });
});

describe("checker v22: tiền tố về biến thể mới + NCC họ mới", () => {
  it.each([
    "Tiệm vừa về thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Bên mình mới nhập về 10 dây X89, đầu vào 35k, bán ra 65k",
    "Kho đã về hàng rồi: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Mới cập bến thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng vừa nhập về kho: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Vừa về hàng rồi: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Cửa hàng mới về thêm 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/vốn/giá", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(35000);
    expect(r.draft?.preview?.price).toBe(65000);
  });
  it.each([
      ["Nhập kho 10 dây X89, hàng lấy từ tổng đại lý Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, do bên Tuấn Anh cung cấp, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, nguồn hàng Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
  ] as const)("NCC %s -> ghi nhận đúng tên, không tự thêm/lưu", (cmd, name) => {
      const r = run(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PK-X89");
      expect(r.answer + r.warnings.join(" ")).toContain(name);
      expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
  });
  it("không áp demo trái luật: vệ sinh/nhiều món/nợ NCC dạng mới chặn", () => {
    expect(run("Vệ sinh loa cho khách, giá 50k").draft?.sku ?? "").not.toBe("PK-X89");
    expect(run("Tiệm vừa về thêm 10 dây X89 đầu vào 35k bán ra 65k và 5 pin iPhone 11 vốn 180k bán 350k").ok).toBe(false);
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn nợ tiền hàng Tuấn Anh").ok).toBe(false);
  });
});

describe("checker v22: dịch vụ vốn 0 họ mới + thiếu giá khách/rác", () => {
  it.each([
    "Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ cài đặt ứng dụng, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ chuyển dữ liệu, giá khách 150k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
  });
  it("dịch vụ thiếu giá khách vàng vẫn nhập; vốn rác + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn xyz, giá khách 100k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k", false).ok).toBe(false);
  });
});

describe("checker v22: 3 đường cùng Pixel 9 Pro + hủy không đổi dataset", () => {
  it("câu lệnh/Excel/form cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Google Pixel 9 Pro, vốn 580k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.sku).toBe("PIN-GGPIXEL9PRO");
    expect(cmd.draft?.preview).toMatchObject({ currentQty: 0, importQty: 2, afterQty: 2, cost: 580000, checkStatus: "yellow" });
    expect(cmd.answer + cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Backorder qty", "Received into stock", "Giá gốc", "Giá khách", "Tổng đại lý"],
       ["Pixel 9 Pro", "Pin", "PIN-GGPIXEL9PRO", 5, 2, 580000, "chưa có giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0]).toMatchObject({ status: "valid", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping)).toContain("Tổng đại lý");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-GGPIXEL9PRO", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Pixel 9 Pro", kind: "pin", sku: "PIN-GGPIXEL9PRO", existingId: "ppixel9pro", importQty: 2, cost: 580000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-GGPIXEL9PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 580000, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
