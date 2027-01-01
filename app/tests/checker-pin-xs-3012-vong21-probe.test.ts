// CHECKER ĐỘC LẬP VÒNG 21 — probe ĐỐI KHÁNG MỚI ngoài builder 21 vòng
// + checker 20 vòng, nghiệp vụ thật: series dính số/hậu tố/lệch hãng
// model chưa từng test (Smart9/Camon40/Mate70/FindX8/Nord CE4/GT6/
// ROG Phone8/Civi4/Edge Stylus/Y19s/M55/Redmi14C/M6 Pro/Xperia5V),
// SL trăm lẻ/linh/hai-ba trăm/nhãn/tiền trăm nghìn, tiền tố cập bến/
// về kho/về thêm biến thể, NCC đại lý/xưởng/phân phối/tên riêng +
// nợ dạng mới, Excel cột yêu cầu/mua/kế hoạch vs thực nhận + giá
// vốn/bán lẻ/cost-sale/đơn giá + tiêu đề Mặt hàng/Phân loại/Mã SKU +
// placeholder awaiting/call-for-price/chờ báo giá + IMEI chính-phụ/
// ngoặc/chéo/trùng kho + SL nghìn/lẻ/âm, dịch vụ vệ sinh/chạy phần
// mềm vốn 0/thiếu giá/rác, 3 đường, SALES, hủy. Mơ hồ thật chặn/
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
  pin("psmart9", "PIN-IFSMART9", "Smart9", 180000),
  pin("pcamon40", "PIN-TCCAMON40", "Camon40", 260000),
  pin("pmate70", "PIN-HWMATE70", "Mate70", 620000),
  pin("pfindx8", "PIN-OPFINDX8", "FindX8", 540000),
  pin("pnordce4", "PIN-OPNORDCE4", "Nord CE4", 340000),
  pin("pgt6", "PIN-RMGT6", "GT6", 330000),
  pin("prog8", "PIN-ASUSROGPHONE8", "ROG Phone8", 500000),
  pin("pcivi4", "PIN-XMCIVI4", "Civi 4", 320000),
  pin("pedgestylus", "PIN-MOEDGE50STYLUS", "Edge 50 Stylus", 360000),
  pin("py19s", "PIN-VOY19S", "Y19s", 190000),
  pin("pm55", "PIN-SSM55", "M55", 300000),
  pin("predmi14c", "PIN-XMREDMI14C", "Redmi 14C", 210000),
  pin("pm6pro", "PIN-XMM6PRO", "M6 Pro", 280000),
  pin("pxperia5v", "PIN-SONYXPERIA5V", "Xperia 5 V", 460000),
  pin("ppulsepro", "PIN-HMDPULSEPRO", "Pulse Pro", 200000),
  pin("ps25ultra", "PIN-ITELS25ULTRA", "S25 Ultra", 240000),
  P({ id: "opsmart9", sku: "OP-IFSMART9", name: "Smart 9", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
  P({ id: "mhcamon40", sku: "MH-TCCAMON40", name: "Camon 40", kind: "linh_kien", cost: 800000, price: 1200000, qty: 1 }),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  P({ id: "sach65", sku: "PK-H65", name: "Hộp sạc H65", kind: "phu_kien", cost: 55000, price: 110000, qty: 5 }),
  P({ id: "cl11", sku: "CL-IP11", name: "Cường lực iPhone 11", kind: "cuong_luc", cost: 20000, price: 80000, qty: 20 }),
  P({ id: "dt13", sku: "DT-IP13-128X", name: "iPhone 13 128GB xanh", kind: "may_iphone", model: "iPhone 13", imei: "353456789012399", cost: 8000000, price: 9500000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v21: series dính số/hậu tố model mới kèm hãng khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Infinix Smart 9, vốn 180k", "PIN-IFSMART9"],
    ["Nhập kho 2 pin Infinix Smart9, vốn 180k", "PIN-IFSMART9"],
    ["Nhập kho 2 pin Tecno Camon 40, vốn 260k", "PIN-TCCAMON40"],
    ["Nhập kho 2 pin Huawei Mate 70, vốn 620k", "PIN-HWMATE70"],
    ["Nhập kho 2 pin Oppo Find X8, vốn 540k", "PIN-OPFINDX8"],
    ["Nhập kho 2 pin OnePlus Nord CE 4, vốn 340k", "PIN-OPNORDCE4"],
    ["Nhập kho 2 pin Realme GT 6, vốn 330k", "PIN-RMGT6"],
    ["Nhập kho 2 pin Realme GT6, vốn 330k", "PIN-RMGT6"],
    ["Nhập kho 2 pin Asus ROG Phone 8, vốn 500k", "PIN-ASUSROGPHONE8"],
    ["Nhập kho 2 pin Xiaomi Civi 4, vốn 320k", "PIN-XMCIVI4"],
    ["Nhập kho 2 pin Motorola Edge 50 Stylus, vốn 360k", "PIN-MOEDGE50STYLUS"],
    ["Nhập kho 2 pin Vivo Y19s, vốn 190k", "PIN-VOY19S"],
    ["Nhập kho 2 pin Samsung Galaxy M55, vốn 300k", "PIN-SSM55"],
    ["Nhập kho 2 pin Xiaomi Redmi 14C, vốn 210k", "PIN-XMREDMI14C"],
    ["Nhập kho 2 pin Redmi 14C, vốn 210k", "PIN-XMREDMI14C"],
    ["Nhập kho 2 pin POCO M6 Pro, vốn 280k", "PIN-XMM6PRO"],
    ["Nhập kho 2 pin Sony Xperia 5 V, vốn 460k", "PIN-SONYXPERIA5V"],
    ["Nhập kho 2 pin HMD Pulse Pro, vốn 200k", "PIN-HMDPULSEPRO"],
    ["Nhập kho 2 pin Itel S25 Ultra, vốn 240k", "PIN-ITELS25ULTRA"],
    ["Nhập kho 5 ốp lưng Infinix Smart 9, vốn 30k, bán 80k", "OP-IFSMART9"],
    ["Nhập kho 2 màn hình Tecno Camon 40, vốn 800k, bán 1tr2", "MH-TCCAMON40"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng/hậu tố thừa không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Motorola Edge 50, vốn 360k", "PIN-MOEDGE50STYLUS"],
      ["Nhập kho 2 pin Xiaomi Civi 4 Pro, vốn 320k", "PIN-XMCIVI4"],
      ["Nhập kho 2 pin Oppo Nord CE 4, vốn 340k", "PIN-OPNORDCE4"],
      ["Nhập kho 2 pin Oppo Mate 70, vốn 620k", "PIN-HWMATE70"],
      ["Nhập kho 2 pin Huawei Find X8, vốn 540k", "PIN-OPFINDX8"],
      ["Nhập kho 2 pin Infinix Smart 8, vốn 180k", "PIN-IFSMART9"],
      ["Nhập kho 2 pin Tecno Camon 30, vốn 260k", "PIN-TCCAMON40"],
      ["Nhập kho 2 pin Samsung Galaxy M35, vốn 300k", "PIN-SSM55"],
      ["Nhập kho 2 pin Sony Xperia 5 IV, vốn 460k", "PIN-SONYXPERIA5V"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá model mới đúng SKU, SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá pin Infinix Smart 9 bao nhiêu").answer).toContain("PIN-IFSMART9");
    const salesAsk = run("Giá pin OnePlus Nord CE 4 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-OPNORDCE4");
    expect(salesAsk.answer).not.toContain("340.000");
    const salesImport = run("Nhập kho 2 pin Infinix Smart 9, vốn 180k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
});

describe("checker v21: SL trăm lẻ/linh/hai-ba trăm + tiền trăm nghìn", () => {
  it.each([
    ["Nhập kho một trăm lẻ năm hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 105, 20000, 80000],
    ["Nhập kho một trăm linh năm sợi dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 105, 35000, 65000],
    ["Nhập kho một trăm hai mươi hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 120, 20000, 80000],
    ["Nhập kho hai trăm sợi dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 200, 35000, 65000],
    ["Nhập kho hai trăm năm mươi hộp sạc H65 mỗi hộp 55k bán 110k", "PK-H65", 250, 55000, 110000],
    ["Nhập kho ba trăm hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 300, 20000, 80000],
    ["Nhập kho dây X89, SL: hai trăm, đầu vào 35k, bán ra 65k", "PK-X89", 200, 35000, 65000],
    ["Nhập kho pin XS, số lượng một trăm hai mươi lăm, vốn 200k, bán 450k", "PIN-IPXS", 125, 200000, 450000],
    ["Nhập kho 10 pin XS, vốn một trăm năm mươi nghìn, bán hai trăm nghìn", "PIN-IPXS", 10, 150000, 200000],
  ])("%s -> đúng SKU/SL/vốn/giá", (cmd, sku, qty, cost, price) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
  });
  it("khoảng SL/tiền trăm nghìn mơ hồ: chặn rõ, cấm qty lặng sai", () => {
    const range = run("Nhập kho một trăm đến hai trăm hộp cường lực iPhone 11 mỗi hộp 20k bán 80k");
    expect(range.ok, range.answer).toBe(false);
  });
});

describe("checker v21: Excel cột thực nhận thắng yêu cầu/mua/kế hoạch", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["SL thực nhận", "SL yêu cầu"],
    ["Received quantity", "Purchase quantity"],
    ["Thực nhập", "Kế hoạch nhập"],
    ["Hàng nhận", "Hàng mua"],
    ["Số lượng nhận", "Số lượng mua"],
    ["Qty in stock received", "Pre-order qty"],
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

describe("checker v21: Excel giá/tiêu đề/placeholder/IMEI/SL biến thể", () => {
  it.each([
    ["Giá vốn", "Giá bán lẻ"],
    ["Cost price", "Sale price"],
    ["Đơn giá nhập", "Đơn giá bán"],
    ["Giá nhập", "Giá bán"],
  ])("cột giá %s/%s đọc đúng vốn/giá khách", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
  });
  it.each([
    ["Mặt hàng", "Phân loại", "Mã SKU"],
    ["Item", "Group", "SKU code"],
    ["Tên mặt hàng", "Loại", "Mã sản phẩm"],
  ])("tiêu đề %s/%s/%s nhận đúng hàng/nhóm/SKU", (nameCol, groupCol, skuCol) => {
    const pv = buildExcelPreview(
      [[nameCol, groupCol, skuCol, "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
    expect(pv.rows[0].status, `${nameCol}/${groupCol}/${skuCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.sku).toBe("PIN-IPXS");
  });
  it.each([
    "awaiting price", "call for price", "price on request", "chờ báo giá",
    "báo giá sau nhé", "giá inbox nhé", "pricing to be confirmed",
    "liên hệ shop để biết giá",
  ])("giá khách %s = thiếu giá vàng đúng câu spec, vẫn nhập", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("IMEI chính/phụ + ngoặc: trùng chéo/trùng kho/IMEI1=IMEI2 plan tối đa 1, một máy plan 1", () => {
    for (const [c1, c2] of [["IMEI chính", "IMEI phụ"], ["IMEI (1)", "IMEI (2)"], ["IMEI1", "IMEI2"]] as const) {
      const head = ["Hàng hóa", "Nhóm", "SKU", c1, c2, "SL nhập", "Giá gốc", "Giá khách"];
      const one = buildExcelPreview([head,
        ["iPhone 14", "Điện thoại", "DT-IP14-A", "353456789012388", "353456789012389", 1, 9000000, 10500000]], products);
      expect(one.rows[0].status, `${c1}/${c2} :: ${JSON.stringify(one.rows[0].issues)}`).toBe("valid");
      expect(planExcelImport(one, products, { updatePrice: true }).length).toBe(1);
      const cross = buildExcelPreview([head,
        ["iPhone 14", "Điện thoại", "DT-IP14-A", "353456789012388", "353456789012389", 1, 9000000, 10500000],
        ["iPhone 14", "Điện thoại", "DT-IP14-B", "353456789012389", "353456789012390", 1, 9000000, 10500000]], products);
      expect(planExcelImport(cross, products, { updatePrice: true }).length,
        `${c1}/${c2} cross :: ${JSON.stringify(cross.rows.map((r) => [r.status, r.issues]))}`).toBeLessThanOrEqual(1);
    }
    const head = ["Hàng hóa", "Nhóm", "SKU", "IMEI 1", "IMEI 2", "SL nhập", "Giá gốc", "Giá khách"];
    const sameRow = buildExcelPreview([head,
      ["iPhone 14", "Điện thoại", "DT-IP14-A", "353456789012388", "353456789012388", 1, 9000000, 10500000]], products);
    expect(sameRow.rows[0].status, JSON.stringify(sameRow.rows[0].issues)).toBe("error");
    const dupOld = buildExcelPreview([head,
      ["iPhone 13", "Điện thoại", "DT-IP13-B", "353456789012391", "353456789012399", 1, 8000000, 9500000]], products);
    expect(dupOld.rows[0].status, JSON.stringify(dupOld.rows[0].issues)).toBe("error");
    expect(planExcelImport(dupOld, products, { updatePrice: true })).toEqual([]);
  });
  it("tên lệch hãng/subset đỏ, tên đúng series dính xanh; SL nghìn/lẻ/âm; NCC-ngày đối chiếu", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const [name, sku, cost] of [
      ["Oppo Nord CE 4", "PIN-OPNORDCE4", 340000],
      ["Edge 50", "PIN-MOEDGE50STYLUS", 360000],
      ["Smart 8", "PIN-IFSMART9", 180000],
    ] as const) {
      const pv = buildExcelPreview([head, [name, "Pin", sku, 2, cost, 600000]], products);
      expect(pv.rows[0].status, `${name}/${sku} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
    }
    const okName = buildExcelPreview([head, ["Smart 9", "Pin", "PIN-IFSMART9", 2, 180000, 350000]], products);
    expect(okName.rows[0].status, JSON.stringify(okName.rows[0].issues)).toBe("valid");
    for (const [cell, qty] of [["2.500", 2500], ["10,000", 10000], ["2,0", 2], ["03", 3]] as const) {
      const pv = buildExcelPreview([head, ["Cường lực iPhone 11", "Cường lực", "CL-IP11", cell, 20000, 80000]], products);
      expect(pv.rows[0].status, `SL=${cell} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("valid");
      expect(pv.rows[0].importQty, `SL=${cell}`).toBe(qty);
    }
    for (const cell of ["0.5", "-3", "0"]) {
      const pv = buildExcelPreview([head, ["Cường lực iPhone 11", "Cường lực", "CL-IP11", cell, 20000, 80000]], products);
      expect(pv.rows[0].status, `SL=${cell}`).toBe("error");
    }
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Đại lý", "Ngày giao hàng"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "awaiting price", "Tuấn Anh", "30/12/2026"]], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0].issues)).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping)).toContain("Đại lý");
  });
});

describe("checker v21: tiền tố cập bến/về thêm + NCC họ mới", () => {
  it.each([
    "Hàng mới cập bến: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng vừa về kho: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Mới về thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đã về thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng cập bến rồi: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Kho vừa về thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng về rồi: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Shop mới về hàng: 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/vốn/giá", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(35000);
    expect(r.draft?.preview?.price).toBe(65000);
  });
  it.each([
      ["Nhập kho 10 dây X89, hàng của đại lý Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, từ xưởng Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, hàng do nhà phân phối Tuấn Anh giao, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Tuấn Anh giao hàng, nhập kho 10 dây X89, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Đại lý Tuấn Anh giao: nhập kho 10 dây X89, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, từ bên Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
  ] as const)("NCC %s -> ghi nhận đúng tên, không tự thêm/lưu", (cmd, name) => {
      const r = run(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PK-X89");
      expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(10);
      expect(r.answer + r.warnings.join(" ")).toContain(name);
      expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
  });
  it("không áp demo trái luật: vệ sinh/nhiều món/nợ NCC dạng mới chặn", () => {
    expect(run("Vệ sinh máy cho khách, giá 50k").draft?.sku ?? "").not.toBe("PK-X89");
    expect(run("Hàng vừa cập bến: 10 dây X89 đầu vào 35k bán ra 65k và 5 pin iPhone 11 vốn 180k bán 350k").ok).toBe(false);
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, chưa trả tiền đại lý Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn thiếu Tuấn Anh").ok).toBe(false);
  });
});

describe("checker v21: dịch vụ vốn 0 họ mới + thiếu giá khách/rác", () => {
  it.each([
    "Nhập kho 1 dịch vụ vệ sinh loa, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ chạy phần mềm, vốn 0, giá khách 150k",
    "Nhập kho 1 dịch vụ vệ sinh máy, giá khách 80k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
  });
  it("dịch vụ thiếu giá khách vàng vẫn nhập; vốn rác + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ vệ sinh loa, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ vệ sinh loa, vốn abc, giá khách 50k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ vệ sinh loa, vốn 0, giá khách 50k", false).ok).toBe(false);
  });
});

describe("checker v21: 3 đường cùng Nord CE4/Smart9 + hủy không đổi dataset", () => {
  it("câu lệnh/Excel/form cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin OnePlus Nord CE 4, vốn 340k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.sku).toBe("PIN-OPNORDCE4");
    expect(cmd.draft?.preview).toMatchObject({ currentQty: 0, importQty: 2, afterQty: 2, cost: 340000, checkStatus: "yellow" });
    expect(cmd.answer + cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL yêu cầu", "SL thực nhận", "Giá gốc", "Giá khách"],
       ["Nord CE4", "Pin", "PIN-OPNORDCE4", 5, 2, 340000, "awaiting price"]], products);
    expect(pv.rows[0]).toMatchObject({ status: "valid", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPNORDCE4", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Nord CE4", kind: "pin", sku: "PIN-OPNORDCE4", existingId: "pnordce4", importQty: 2, cost: 340000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPNORDCE4", currentQty: 0, importQty: 2, afterQty: 2, cost: 340000, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
