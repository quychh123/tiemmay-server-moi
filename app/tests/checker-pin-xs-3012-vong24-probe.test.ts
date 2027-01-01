// CHECKER ĐỘC LẬP VÒNG 24 — probe ĐỐI KHÁNG MỚI ngoài builder 24 vòng
// + checker 23 vòng, nghiệp vụ thật: model/hãng chưa từng test (Nubia
// Flip 2/Meizu Lucky 08/TCL 60 SE/Galaxy F16/Galaxy C55/Lenovo Legion
// Y700/Xiaomi Civi 5 Pro/HTC Desire 22 Pro/Infinix Smart 10 Plus/Tecno
// Phantom V Fold/OnePlus Open/Ulefone Armor 26 Ultra/Blackview BV9300/
// Oukitel WP36/Razer Phone 2/Galaxy XCover7/Nubia Focus 2/Alcatel 1S),
// SL chữ + tiền lô + câu demo ngẫu nhiên đảo thứ tự, NCC kho sỉ/đầu mối/
// nhà nhập khẩu/đối tác phân phối/chợ sỉ, Excel Wholesale-Retail/Giá
// sỉ-lẻ/Purchase-Selling price + Received-Shipped qty/SL đã nhận-đã gửi/
// Import-Export quantity + Partner/Tên-Mã đối tác/Tổng kho/Kênh phân
// phối/Nhà nhập khẩu/Đầu mối + placeholder chờ báo giá/đang cập nhật
// giá/giá sẽ báo sau/TBA/TBD/chưa niêm yết + SKU thường/khoảng trắng +
// giá gốc placeholder đỏ, dịch vụ mở khóa/chuyển dữ liệu/định giá/vệ
// sinh/báo giá vốn 0/rác, 3 đường, SALES, hủy. Mơ hồ thật chặn/liệt kê
// đạt; lặng sai SKU/SL/tiền/tồn, đỏ oan, tự sinh trùng = FAIL. Đồng
// nghĩa nhân tạo ngoài nghiệp vụ không đưa vào (ghi rõ: không bỏ qua ca
// nghiệp vụ thật nào trong probe).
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
  pin("pflip2", "PIN-ZTEFLIP2", "Flip 2", 380000),
  pin("plucky08", "PIN-MZLUCKY08", "Lucky 08", 260000),
  pin("p60se", "PIN-TCL60SE", "60 SE", 170000),
  pin("pf16", "PIN-SSF16", "F16", 190000),
  pin("pc55", "PIN-SSC55", "C55", 230000),
  pin("plegion", "PIN-LENOVOLEGIONY700", "Legion Y700", 520000),
  pin("pcivi5pro", "PIN-XMCIVI5PRO", "Civi 5 Pro", 410000),
  pin("pdesire22pro", "PIN-HTCDESIRE22PRO", "Desire 22 Pro", 210000),
  pin("psmart10plus", "PIN-IFSMART10PLUS", "Smart 10 Plus", 150000),
  pin("pphantom", "PIN-TCPHANTOMVFOLD", "Phantom V Fold", 690000),
  pin("popen", "PIN-OPOPEN", "Open", 760000),
  pin("parmor26", "PIN-ULEFONEARMOR26ULTRA", "Armor 26 Ultra", 340000),
  pin("pbv9300", "PIN-BLACKVIEWBV9300", "BV9300", 300000),
  pin("pwp36", "PIN-OUKITELWP36", "WP36", 240000),
  pin("pphone2", "PIN-RAZERPHONE2", "Phone 2", 390000),
  pin("pxcover7", "PIN-SSXCOVER7", "XCover7", 280000),
  pin("pfocus2", "PIN-ZTEFOCUS2", "Focus 2", 200000),
  pin("p1s", "PIN-ALCATEL1S", "1S", 120000),
  P({ id: "opflip2", sku: "OP-ZTEFLIP2", name: "Flip 2", kind: "phu_kien", cost: 40000, price: 100000, qty: 4 }),
  P({ id: "mhf16", sku: "MH-SSF16", name: "F16", kind: "linh_kien", cost: 650000, price: 920000, qty: 1 }),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  P({ id: "cl11", sku: "CL-IP11", name: "Cường lực iPhone 11", kind: "cuong_luc", cost: 20000, price: 80000, qty: 20 }),
  P({ id: "dt14", sku: "DT-IP14-128", name: "iPhone 14 128GB", kind: "may_iphone", model: "iPhone 14", imei: "353456789012388", cost: 9000000, price: 10500000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v24: model/hãng chưa từng test khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Nubia Flip 2, vốn 380k", "PIN-ZTEFLIP2"],
    ["Nhập kho 2 pin ZTE Nubia Flip 2, vốn 380k", "PIN-ZTEFLIP2"],
    ["Nhập kho 2 pin Meizu Lucky 08, vốn 260k", "PIN-MZLUCKY08"],
    ["Nhập kho 2 pin TCL 60 SE, vốn 170k", "PIN-TCL60SE"],
    ["Nhập kho 2 pin Samsung Galaxy F16, vốn 190k", "PIN-SSF16"],
    ["Nhập kho 2 pin Samsung Galaxy C55, vốn 230k", "PIN-SSC55"],
    ["Nhập kho 2 pin Lenovo Legion Y700, vốn 520k", "PIN-LENOVOLEGIONY700"],
    ["Nhập kho 2 pin Xiaomi Civi 5 Pro, vốn 410k", "PIN-XMCIVI5PRO"],
    ["Nhập kho 2 pin HTC Desire 22 Pro, vốn 210k", "PIN-HTCDESIRE22PRO"],
    ["Nhập kho 2 pin Infinix Smart 10 Plus, vốn 150k", "PIN-IFSMART10PLUS"],
    ["Nhập kho 2 pin Tecno Phantom V Fold, vốn 690k", "PIN-TCPHANTOMVFOLD"],
    ["Nhập kho 2 pin OnePlus Open, vốn 760k", "PIN-OPOPEN"],
    ["Nhập kho 2 pin Ulefone Armor 26 Ultra, vốn 340k", "PIN-ULEFONEARMOR26ULTRA"],
    ["Nhập kho 2 pin Blackview BV9300, vốn 300k", "PIN-BLACKVIEWBV9300"],
    ["Nhập kho 2 pin Oukitel WP36, vốn 240k", "PIN-OUKITELWP36"],
    ["Nhập kho 2 pin Razer Phone 2, vốn 390k", "PIN-RAZERPHONE2"],
    ["Nhập kho 2 pin Samsung Galaxy XCover7, vốn 280k", "PIN-SSXCOVER7"],
    ["Nhập kho 2 pin Nubia Focus 2, vốn 200k", "PIN-ZTEFOCUS2"],
    ["Nhập kho 2 pin Alcatel 1S, vốn 120k", "PIN-ALCATEL1S"],
    ["Nhập kho 5 ốp lưng Nubia Flip 2, vốn 40k, bán 100k", "OP-ZTEFLIP2"],
    ["Nhập kho 2 màn hình Samsung Galaxy F16, vốn 650k, bán 920k", "MH-SSF16"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("lệch hãng/subset không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Flip 2, vốn 380k", "PIN-ZTEFLIP2"],
      ["Nhập kho 2 pin Meizu 60 SE, vốn 170k", "PIN-TCL60SE"],
      ["Nhập kho 2 pin TCL Lucky 08, vốn 260k", "PIN-MZLUCKY08"],
      ["Nhập kho 2 pin Xiaomi F16, vốn 190k", "PIN-SSF16"],
      ["Nhập kho 2 pin Honor Civi 5 Pro, vốn 410k", "PIN-XMCIVI5PRO"],
      ["Nhập kho 2 pin LG Desire 22 Pro, vốn 210k", "PIN-HTCDESIRE22PRO"],
      ["Nhập kho 2 pin Tecno Smart 10 Plus, vốn 150k", "PIN-IFSMART10PLUS"],
      ["Nhập kho 2 pin Infinix Phantom V Fold, vốn 690k", "PIN-TCPHANTOMVFOLD"],
      ["Nhập kho 2 pin Oppo Open, vốn 760k", "PIN-OPOPEN"],
      ["Nhập kho 2 pin Nubia Flip, vốn 380k", "PIN-ZTEFLIP2"],
      ["Nhập kho 2 pin TCL 60, vốn 170k", "PIN-TCL60SE"],
      ["Nhập kho 2 pin Xiaomi Civi 5, vốn 410k", "PIN-XMCIVI5PRO"],
      ["Nhập kho 2 pin Infinix Smart 10, vốn 150k", "PIN-IFSMART10PLUS"],
      ["Nhập kho 2 pin Ulefone Armor 26, vốn 340k", "PIN-ULEFONEARMOR26ULTRA"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá model mới đúng SKU, SALES không lộ vốn + nhập chặn ADMIN", () => {
    expect(run("Giá pin Nubia Flip 2 bao nhiêu").answer).toContain("PIN-ZTEFLIP2");
    const salesAsk = run("Giá pin OnePlus Open bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-OPOPEN");
    expect(salesAsk.answer).not.toContain("760.000");
    const salesImport = run("Nhập kho 2 pin Nubia Flip 2, vốn 380k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
});

describe("checker v24: SL chữ + tiền lô + demo ngẫu nhiên", () => {
  it.each([
    ["Nhập kho mười sáu pin XS, vốn một trăm bảy mươi nghìn mỗi viên, bán ba trăm mười nghìn", "PIN-IPXS", 16, 170000, 310000],
    ["Nhập kho hai mươi lăm pin XS, vốn một trăm sáu mươi nghìn từng viên, bán ba trăm nghìn", "PIN-IPXS", 25, 160000, 300000],
    ["Nhập kho 18 pin XS, tổng vốn 2 triệu 7 cả lô, bán 300k", "PIN-IPXS", 18, 150000, 300000],
    ["bán ra 65k, đầu vào 35k, bổ sung kho 12 dây X89 cho shop", "PK-X89", 12, 35000, 65000],
    ["12 sợi dây X89 về kho rồi, giá vào 35k, giá ra 65k", "PK-X89", 12, 35000, 65000],
    ["shop mình vừa lấy thêm 8 dây X89, mỗi sợi 35k, để giá bán 65k", "PK-X89", 8, 35000, 65000],
    ["Nhập kho 6 pin XS, vốn 185.000đ một viên, bán 330.000đ", "PIN-IPXS", 6, 185000, 330000],
  ])("%s -> đúng SKU/SL/vốn/giá", (cmd, sku, qty, cost, price) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
  });
  it("một tá dây (12) hoặc chặn hỏi rõ — cấm lặng SL khác", () => {
    const r = run("Nhập kho một tá dây X89, đầu vào 35k, bán ra 65k");
    expect(!r.ok || (r.draft?.qty ?? r.draft?.preview?.importQty) === 12,
      `${r.answer} qty=${r.draft?.qty}`).toBe(true);
    if (r.ok) expect(r.draft?.sku).toBe("PK-X89");
  });
});

describe("checker v24: NCC khung nghiệp vụ mới", () => {
  it.each([
    "Nhập kho 10 dây X89, hàng lấy ở kho sỉ Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, nhập từ đầu mối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, mua qua nhà nhập khẩu Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng do đối tác phân phối Tuấn Anh giao, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy bên chợ sỉ Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("NCC %s -> ghi nhận đúng tên, chưa lưu, đúng SKU/SL/tiền", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
    expect(r.answer + r.warnings.join(" ")).toContain("Tuấn Anh");
  });
  it("nợ NCC khung mới vẫn chặn, không nhập lặng", () => {
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn thiếu tiền kho sỉ Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, chưa trả đầu mối Tuấn Anh").ok).toBe(false);
  });
});

describe("checker v24: Excel cột giá/SL/NCC/placeholder biến thể mới", () => {
  it.each([
    ["Wholesale price", "Retail price"],
    ["Giá sỉ", "Giá lẻ"],
    ["Purchase price", "Selling price"],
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
    ["Received qty", "Shipped qty"],
    ["SL đã nhận", "SL đã gửi"],
    ["Import quantity", "Export quantity"],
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
  it.each(["Partner", "Tên đối tác", "Mã đối tác", "Tổng kho", "Kênh phân phối", "Nhà nhập khẩu", "Đầu mối"])(
    "cột NCC %s mapping đối chiếu, thiếu giá khách vàng vẫn nhập", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chưa có giá", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    });
  it.each(["chờ báo giá", "đang cập nhật giá", "giá sẽ báo sau", "price TBA", "TBD", "chưa niêm yết"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, vẫn nhập", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it("SKU thường/khoảng trắng khớp mã cũ; giá gốc placeholder + SL 0/âm đỏ; tên/nhóm lệch đỏ", () => {
    for (const skuCell of ["pin-ipxs", " PIN-IPXS "]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", skuCell, 2, 210000, 450000]], products);
      expect(pv.rows[0].status, `${skuCell} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.sku).toBe("PIN-IPXS");
    }
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const row of [
      ["XS", "Pin", "PIN-MOI24", 2, "sắp có giá", 450000],
      ["XS", "Pin", "PIN-IPXS", 0, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", -2, 210000, 450000],
      ["Flip", "Pin", "PIN-ZTEFLIP2", 2, 380000, 700000],
      ["F16", "Pin", "PIN-SSC55", 2, 190000, 400000],
      ["Flip 2", "Ốp lưng", "PIN-ZTEFLIP2", 2, 380000, 700000],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v24: dịch vụ vốn 0 họ mới + thiếu giá khách/rác", () => {
  it.each([
    "Nhập kho 1 dịch vụ mở khóa màn hình, vốn 0, giá khách 150k",
    "Nhập kho 1 dịch vụ chuyển dữ liệu sang máy mới, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ định giá máy cũ, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ vệ sinh máy, giá khách 80k",
    "Nhập kho 1 dịch vụ báo giá sửa chữa, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
  });
  it("dịch vụ thiếu giá khách vàng vẫn nhập; vốn rác + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ mở khóa màn hình, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ mở khóa màn hình, vốn xyz, giá khách 150k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ mở khóa màn hình, vốn 0, giá khách 150k", false).ok).toBe(false);
  });
});

describe("checker v24: 3 đường cùng Flip 2 + hủy không đổi dataset", () => {
  it("câu lệnh/Excel/form cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Nubia Flip 2, vốn 380k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.sku).toBe("PIN-ZTEFLIP2");
    expect(cmd.draft?.preview).toMatchObject({ currentQty: 0, importQty: 2, afterQty: 2, cost: 380000, checkStatus: "yellow" });
    expect(cmd.answer + cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Shipped qty", "Received qty", "Wholesale price", "Retail price", "Partner"],
       ["Flip 2", "Pin", "PIN-ZTEFLIP2", 5, 2, 380000, "chờ báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0]).toMatchObject({ status: "valid", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping)).toContain("Partner");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-ZTEFLIP2", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Flip 2", kind: "pin", sku: "PIN-ZTEFLIP2", existingId: "pflip2", importQty: 2, cost: 380000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-ZTEFLIP2", currentQty: 0, importQty: 2, afterQty: 2, cost: 380000, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
