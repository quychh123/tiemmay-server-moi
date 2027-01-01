// CHECKER ĐỘC LẬP VÒNG 23 — probe ĐỐI KHÁNG MỚI ngoài builder 23 vòng
// + checker 22 vòng, nghiệp vụ thật: model/hãng chưa từng test (Nubia
// Z70 Ultra/iQOO Z10 Turbo/Vivo Y400/Honor X70/OnePlus 13s/ZTE Blade
// V70/Nubia Neo 3/Galaxy S25 Edge/Vivo X Fold5/Oppo K13/Realme Narzo
// 80/Tecno Spark Go/HMD Fusion/Nokia XR21/LG Velvet/HTC U24 Pro/Meizu
// 21 Note/TCL 60 XE/Fairphone 6), SL chữ + tiền chữ đơn giá biến thể,
// câu demo lộn xộn đảo thứ tự, NCC tổng kho/kênh phân phối/xưởng/nhà
// bán sỉ giao, Excel Buy/Sell price + Giá mua vào/bán ra + Nhập vào
// kho/Xuất khỏi kho + SL thực nhập/xuất + Qty on hand/SL khả dụng +
// Distributor/Agency/Vendor + Barcode + placeholder sắp có giá/giá dự
// kiến/call me, dịch vụ cài ROM/chuyển danh bạ/khôi phục cài đặt/cập
// nhật iOS/đồng bộ danh bạ vốn 0/rác, 3 đường, SALES, hủy. Mơ hồ thật
// chặn/liệt kê đạt; lặng sai SKU/SL/tiền/tồn, đỏ oan, tự sinh trùng =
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
  pin("pz70ultra", "PIN-ZTEZ70ULTRA", "Z70 Ultra", 610000),
  pin("pz10turbo", "PIN-VOZ10TURBO", "Z10 Turbo", 330000),
  pin("py400", "PIN-VOY400", "Y400", 210000),
  pin("px70", "PIN-HNX70", "X70", 360000),
  pin("p13s", "PIN-OP13S", "13s", 470000),
  pin("pbladev70", "PIN-ZTEBLADEV70", "Blade V70", 190000),
  pin("pneo3", "PIN-ZTENEO3", "Neo 3", 240000),
  pin("ps25edge", "PIN-SSS25EDGE", "S25 Edge", 590000),
  pin("pxfold5", "PIN-VOXFOLD5", "X Fold5", 880000),
  pin("pk13", "PIN-OPK13", "K13", 230000),
  pin("pnarzo80", "PIN-REALMENARZO80", "Narzo 80", 260000),
  pin("psparkgo", "PIN-TCSPARKGO", "Spark Go", 140000),
  pin("pfusion", "PIN-HMDFUSION", "Fusion", 220000),
  pin("pxr21", "PIN-NKXR21", "XR21", 280000),
  pin("pvelvet", "PIN-LGVELVET", "Velvet", 250000),
  pin("pu24pro", "PIN-HTCU24PRO", "U24 Pro", 340000),
  pin("p21note", "PIN-MZ21NOTE", "21 Note", 320000),
  pin("p60xe", "PIN-TCL60XE", "60 XE", 180000),
  pin("pfairphone6", "PIN-FPFAIRPHONE6", "Fairphone 6", 420000),
  P({ id: "opz70ultra", sku: "OP-ZTEZ70ULTRA", name: "Z70 Ultra", kind: "phu_kien", cost: 45000, price: 110000, qty: 4 }),
  P({ id: "mhy400", sku: "MH-VOY400", name: "Y400", kind: "linh_kien", cost: 700000, price: 980000, qty: 1 }),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  P({ id: "cl11", sku: "CL-IP11", name: "Cường lực iPhone 11", kind: "cuong_luc", cost: 20000, price: 80000, qty: 20 }),
  P({ id: "dt14", sku: "DT-IP14-128", name: "iPhone 14 128GB", kind: "may_iphone", model: "iPhone 14", imei: "353456789012388", cost: 9000000, price: 10500000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v23: model/hãng chưa từng test khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Nubia Z70 Ultra, vốn 610k", "PIN-ZTEZ70ULTRA"],
    ["Nhập kho 2 pin ZTE Nubia Z70 Ultra, vốn 610k", "PIN-ZTEZ70ULTRA"],
    ["Nhập kho 2 pin iQOO Z10 Turbo, vốn 330k", "PIN-VOZ10TURBO"],
    ["Nhập kho 2 pin Vivo Y400, vốn 210k", "PIN-VOY400"],
    ["Nhập kho 2 pin Honor X70, vốn 360k", "PIN-HNX70"],
    ["Nhập kho 2 pin OnePlus 13s, vốn 470k", "PIN-OP13S"],
    ["Nhập kho 2 pin ZTE Blade V70, vốn 190k", "PIN-ZTEBLADEV70"],
    ["Nhập kho 2 pin Nubia Neo 3, vốn 240k", "PIN-ZTENEO3"],
    ["Nhập kho 2 pin Samsung Galaxy S25 Edge, vốn 590k", "PIN-SSS25EDGE"],
    ["Nhập kho 2 pin Vivo X Fold5, vốn 880k", "PIN-VOXFOLD5"],
    ["Nhập kho 2 pin Oppo K13, vốn 230k", "PIN-OPK13"],
    ["Nhập kho 2 pin Realme Narzo 80, vốn 260k", "PIN-REALMENARZO80"],
    ["Nhập kho 2 pin Tecno Spark Go, vốn 140k", "PIN-TCSPARKGO"],
    ["Nhập kho 2 pin HMD Fusion, vốn 220k", "PIN-HMDFUSION"],
    ["Nhập kho 2 pin Nokia XR21, vốn 280k", "PIN-NKXR21"],
    ["Nhập kho 2 pin HMD Nokia XR21, vốn 280k", "PIN-NKXR21"],
    ["Nhập kho 2 pin LG Velvet, vốn 250k", "PIN-LGVELVET"],
    ["Nhập kho 2 pin HTC U24 Pro, vốn 340k", "PIN-HTCU24PRO"],
    ["Nhập kho 2 pin Meizu 21 Note, vốn 320k", "PIN-MZ21NOTE"],
    ["Nhập kho 2 pin TCL 60 XE, vốn 180k", "PIN-TCL60XE"],
    ["Nhập kho 2 pin Fairphone 6, vốn 420k", "PIN-FPFAIRPHONE6"],
    ["Nhập kho 5 ốp lưng Nubia Z70 Ultra, vốn 45k, bán 110k", "OP-ZTEZ70ULTRA"],
    ["Nhập kho 2 màn hình Vivo Y400, vốn 700k, bán 980k", "MH-VOY400"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("lệch hãng/subset không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Oppo 13s, vốn 470k", "PIN-OP13S"],
      ["Nhập kho 2 pin Samsung Z70 Ultra, vốn 610k", "PIN-ZTEZ70ULTRA"],
      ["Nhập kho 2 pin Realme Z10 Turbo, vốn 330k", "PIN-VOZ10TURBO"],
      ["Nhập kho 2 pin Vivo X70, vốn 360k", "PIN-HNX70"],
      ["Nhập kho 2 pin Xiaomi Narzo 80, vốn 260k", "PIN-REALMENARZO80"],
      ["Nhập kho 2 pin LG U24 Pro, vốn 340k", "PIN-HTCU24PRO"],
      ["Nhập kho 2 pin HTC Velvet, vốn 250k", "PIN-LGVELVET"],
      ["Nhập kho 2 pin Meizu 60 XE, vốn 180k", "PIN-TCL60XE"],
      ["Nhập kho 2 pin Nubia Z70, vốn 610k", "PIN-ZTEZ70ULTRA"],
      ["Nhập kho 2 pin Samsung Galaxy S25, vốn 590k", "PIN-SSS25EDGE"],
      ["Nhập kho 2 pin OnePlus 13, vốn 470k", "PIN-OP13S"],
      ["Nhập kho 2 pin Vivo X Fold, vốn 880k", "PIN-VOXFOLD5"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá model mới đúng SKU, SALES không lộ vốn + nhập chặn ADMIN", () => {
    expect(run("Giá pin Nubia Z70 Ultra bao nhiêu").answer).toContain("PIN-ZTEZ70ULTRA");
    const salesAsk = run("Giá pin OnePlus 13s bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-OP13S");
    expect(salesAsk.answer).not.toContain("470.000");
    const salesImport = run("Nhập kho 2 pin Nubia Z70 Ultra, vốn 610k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
});

describe("checker v23: SL chữ + tiền chữ đơn giá + demo lộn xộn", () => {
  it.each([
    ["Nhập kho mười lăm pin XS, vốn một trăm tám mươi nghìn mỗi viên, bán ba trăm nghìn", "PIN-IPXS", 15, 180000, 300000],
    ["Nhập kho ba mươi pin XS, vốn hai trăm nghìn từng viên, bán ba trăm năm mươi nghìn", "PIN-IPXS", 30, 200000, 350000],
    ["Nhập kho mười ba pin XS, vốn hai trăm mười nghìn một viên, bán ba trăm sáu mươi nghìn", "PIN-IPXS", 13, 210000, 360000],
    ["Nhập kho bốn mươi pin XS, vốn một trăm năm mươi nghìn một viên, bán hai trăm tám mươi nghìn", "PIN-IPXS", 40, 150000, 280000],
    ["Nhập kho 25 pin XS, vốn một trăm sáu mươi nghìn một viên, bán hai trăm chín mươi nghìn", "PIN-IPXS", 25, 160000, 290000],
    ["Nhập kho mười pin XS, mỗi viên vốn một trăm chín mươi nghìn, bán ba trăm hai mươi nghìn", "PIN-IPXS", 10, 190000, 320000],
    ["65k bán ra, 35k đầu vào, lấy thêm 10 dây X89 cho tiệm", "PK-X89", 10, 35000, 65000],
    ["Dây X89 lấy thêm 10 sợi, đầu vào 35k, bán ra 65k", "PK-X89", 10, 35000, 65000],
  ])("%s -> đúng SKU/SL/vốn/giá", (cmd, sku, qty, cost, price) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
  });
  it("hai mốt viên (21) hoặc chặn hỏi rõ — cấm lặng SL khác", () => {
    const r = run("Nhập kho hai mốt viên pin XS, vốn 150k, bán 280k");
    expect(!r.ok || (r.draft?.qty ?? r.draft?.preview?.importQty) === 21,
      `${r.answer} qty=${r.draft?.qty}`).toBe(true);
    if (r.ok) expect(r.draft?.sku).toBe("PIN-IPXS");
  });
});

describe("checker v23: NCC khung nghiệp vụ mới", () => {
  it.each([
    ["Nhập kho 10 dây X89, hàng lấy từ tổng kho Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
    ["Nhập kho 10 dây X89, nhập qua kênh phân phối Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
    ["Nhập kho 10 dây X89, mua của xưởng Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
    ["Nhập kho 10 dây X89, do nhà bán sỉ Tuấn Anh giao, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
    ["Nhập kho 10 dây X89, nguồn cung cấp Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
    ["Nhập kho 10 dây X89, hàng nhập từ nhà phân phối Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
  ] as const)("NCC %s -> ghi nhận đúng tên, chưa lưu, đúng SKU/SL/tiền", (cmd, name) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
    expect(r.answer + r.warnings.join(" ")).toContain(name);
    expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
  });
  it("nợ NCC khung mới vẫn chặn, không nhập lặng", () => {
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn nợ tổng kho Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, chưa trả tiền xưởng Tuấn Anh").ok).toBe(false);
  });
});

describe("checker v23: Excel cột giá/SL/NCC/placeholder biến thể mới", () => {
  it.each([
    ["Buy price", "Sell price"],
    ["Giá mua vào", "Giá bán ra"],
    ["Input cost", "Output cost"],
  ])("cột giá %s/%s đọc đúng vốn/giá khách, không đảo/bỏ lặng", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each([
    ["Nhập vào kho", "Xuất khỏi kho"],
    ["SL thực nhập", "SL thực xuất"],
  ])("cột %s=2 thắng %s=5 mọi thứ tự + cảnh báo/mapping, plan 2", (realCol, altCol) => {
    for (const cols of [[altCol, realCol], [realCol, altCol]]) {
      const row = cols[0] === altCol ? [5, 2] : [2, 5];
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"],
         ["XS", "Pin", "PIN-IPXS", ...row, 210000]], products);
      expect(pv.rows[0].status, `${cols.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
      expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
    }
  });
  it.each(["Qty on hand", "SL khả dụng", "On hand qty"])(
    "cột tồn %s=99 + SL nhập=2: importQty 2, không lặng cộng 99", (stockCol) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", stockCol, "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, 450000]], products);
      expect(pv.rows[0].status, `${stockCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, stockCol).toBe(2);
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.qty).toBe(2);
      expect(JSON.stringify(pv.mapping), stockCol).toContain(stockCol);
    });
  it.each(["Distributor", "Agency", "Vendor", "Tên nhà cung cấp", "Đối tác"])(
    "cột NCC %s mapping đối chiếu, thiếu giá khách vàng vẫn nhập", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chưa có giá", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    });
  it.each(["sắp có giá", "giá dự kiến", "call me", "chưa có giá bán"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, vẫn nhập", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it("tên/nhóm lệch model mới đỏ; Barcode không cướp SKU/SL/giá", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const [name, group, sku, cost] of [
      ["Z70", "Pin", "PIN-ZTEZ70ULTRA", 610000],
      ["13", "Pin", "PIN-OP13S", 470000],
      ["Y400", "Pin", "PIN-HNX70", 360000],
      ["Z70 Ultra", "Ốp lưng", "PIN-ZTEZ70ULTRA", 610000],
    ] as const) {
      const pv = buildExcelPreview([head, [name, group, sku, 2, cost, 900000]], products);
      expect(pv.rows[0].status, `${name}/${group}/${sku} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Barcode", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", "8936001234567", 2, 210000, 450000]], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0].issues)).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 210000, price: 450000 });
  });
});

describe("checker v23: dịch vụ vốn 0 họ mới + thiếu giá khách/rác", () => {
  it.each([
    "Nhập kho 1 dịch vụ cài ROM, vốn 0, giá khách 200k",
    "Nhập kho 1 dịch vụ chuyển danh bạ, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ khôi phục cài đặt gốc, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ cập nhật iOS, giá khách 80k",
    "Nhập kho 1 dịch vụ đồng bộ danh bạ, vốn 0, giá khách 60k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
  });
  it("dịch vụ thiếu giá khách vàng vẫn nhập; vốn rác + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ cài ROM, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ cài ROM, vốn xyz, giá khách 200k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ cài ROM, vốn 0, giá khách 200k", false).ok).toBe(false);
  });
});

describe("checker v23: 3 đường cùng Z70 Ultra + hủy không đổi dataset", () => {
  it("câu lệnh/Excel/form cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Nubia Z70 Ultra, vốn 610k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.sku).toBe("PIN-ZTEZ70ULTRA");
    expect(cmd.draft?.preview).toMatchObject({ currentQty: 0, importQty: 2, afterQty: 2, cost: 610000, checkStatus: "yellow" });
    expect(cmd.answer + cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Xuất khỏi kho", "Nhập vào kho", "Buy price", "Sell price", "Distributor"],
       ["Z70 Ultra", "Pin", "PIN-ZTEZ70ULTRA", 5, 2, 610000, "chưa có giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0]).toMatchObject({ status: "valid", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping)).toContain("Distributor");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-ZTEZ70ULTRA", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Z70 Ultra", kind: "pin", sku: "PIN-ZTEZ70ULTRA", existingId: "pz70ultra", importQty: 2, cost: 610000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-ZTEZ70ULTRA", currentQty: 0, importQty: 2, afterQty: 2, cost: 610000, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
