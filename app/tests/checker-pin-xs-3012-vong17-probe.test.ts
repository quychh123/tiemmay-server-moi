// CHECKER ĐỘC LẬP VÒNG 17 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 17 vòng + checker 16 vòng, nghiệp vụ thật: model
// Vivo Y19s/X100 Pro, Infinix Smart 9, Tecno Pova 7, Honor X9c,
// Samsung M55, Oppo A60, Realme Note 60, Moto G75, HMD Pulse,
// Asus Zenfone 12 Ultra, iQOO Neo 10, CMF Phone 2 Pro, OnePlus
// Ace 5, Huawei Mate 60, POCO M7 Pro, Sony Xperia 5 V chưa từng
// test; SL mã món C120/H65/X77 + số chữ + xN sau mã món; Excel
// cột actual/expected inbound-received-thực nhận-thực nhập +
// placeholder đang cập nhật giá/pm for price/nhắn shop/giá theo
// ngày + nhóm/SKU/IMEI/SL/giá biến thể; câu demo tiền tố giùm/
// shop/tiệm/vừa lấy + NCC bên/giao/cung cấp + đơn vị bộ/chiếc;
// dịch vụ mới vốn 0/rác/âm; 3 đường, SALES, hủy/xác nhận.
// Kỳ vọng spec: món đã có khớp SKU thật không tự sinh trùng; lặng
// sai SKU/SL/tiền/tồn, đỏ oan = FAIL; mơ hồ thật đúng hoặc chặn
// hỏi rõ/liệt kê ứng viên đều đạt. Đồng nghĩa nhân tạo ngoài
// nghiệp vụ không đưa vào probe (ghi rõ: không bỏ qua ca nghiệp
// vụ thật nào trong probe).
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
  pin("py19s", "PIN-VOY19S", "Y19s", 180000),
  pin("px100pro", "PIN-VOX100PRO", "X100 Pro", 520000),
  pin("psmart9", "PIN-IFSMART9", "Smart 9", 130000),
  pin("ppova7", "PIN-TCPOVA7", "Pova 7", 190000),
  pin("px9c", "PIN-HNX9C", "X9c", 310000),
  pin("pm55", "PIN-SSM55", "M55", 330000),
  pin("pa60", "PIN-OPA60", "A60", 200000),
  pin("pnote60", "PIN-RMNOTE60", "Note 60", 170000),
  pin("pg75", "PIN-MOG75", "Moto G75", 240000),
  pin("ppulse", "PIN-HMDPULSE", "Pulse", 160000),
  pin("pzen12u", "PIN-ASZENFONE12ULTRA", "Zenfone 12 Ultra", 480000),
  pin("pneo10", "PIN-IQNEO10", "Neo 10", 360000),
  pin("pcmfp2p", "PIN-CMFPHONE2PRO", "Phone 2 Pro", 280000),
  pin("pace5", "PIN-ONEPLUSACE5", "Ace 5", 390000),
  pin("pmate60", "PIN-HWMATE60", "Mate 60", 440000),
  pin("pm7pro", "PIN-XMPOCOM7PRO", "POCO M7 Pro", 260000),
  pin("pxperia5v", "PIN-SONYXPERIA5V", "Xperia 5 V", 410000),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  P({ id: "capc120", sku: "PK-C120", name: "Cáp C120", kind: "phu_kien", cost: 45000, price: 90000, qty: 5 }),
  P({ id: "sach65", sku: "PK-H65", name: "Hộp sạc H65", kind: "phu_kien", cost: 55000, price: 110000, qty: 5 }),
  P({ id: "cl11", sku: "CL-IP11", name: "Cường lực iPhone 11", kind: "cuong_luc", cost: 20000, price: 80000, qty: 20 }),
  P({ id: "op13pmden", sku: "OP-IP13PM-DEN", name: "Ốp lưng iPhone 13 Pro Max màu đen", kind: "phu_kien", cost: 30000, price: 70000, qty: 4 }),
  P({ id: "op13pmxanh", sku: "OP-IP13PM-XANH", name: "Ốp lưng iPhone 13 Pro Max màu xanh", kind: "phu_kien", cost: 30000, price: 70000, qty: 4 }),
  P({ id: "dt13", sku: "DT-IP13-128X", name: "iPhone 13 128GB xanh", kind: "may_iphone", model: "iPhone 13", imei: "353456789012399", cost: 8000000, price: 9500000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v17: hãng/model mới kèm hãng khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Vivo Y19s, vốn 180k", "PIN-VOY19S"],
    ["Nhập kho 2 pin Vivo X100 Pro, vốn 520k", "PIN-VOX100PRO"],
    ["Nhập kho 2 pin Infinix Smart 9, vốn 130k", "PIN-IFSMART9"],
    ["Nhập kho 2 pin Tecno Pova 7, vốn 190k", "PIN-TCPOVA7"],
    ["Nhập kho 2 pin Honor X9c, vốn 310k", "PIN-HNX9C"],
    ["Nhập kho 2 pin Samsung Galaxy M55, vốn 330k", "PIN-SSM55"],
    ["Nhập kho 2 pin Oppo A60, vốn 200k", "PIN-OPA60"],
    ["Nhập kho 2 pin Realme Note 60, vốn 170k", "PIN-RMNOTE60"],
    ["Nhập kho 2 pin Motorola Moto G75, vốn 240k", "PIN-MOG75"],
    ["Nhập kho 2 pin HMD Pulse, vốn 160k", "PIN-HMDPULSE"],
    ["Nhập kho 2 pin Asus Zenfone 12 Ultra, vốn 480k", "PIN-ASZENFONE12ULTRA"],
    ["Nhập kho 2 pin iQOO Neo 10, vốn 360k", "PIN-IQNEO10"],
    ["Nhập kho 2 pin CMF Phone 2 Pro, vốn 280k", "PIN-CMFPHONE2PRO"],
    ["Nhập kho 2 pin OnePlus Ace 5, vốn 390k", "PIN-ONEPLUSACE5"],
    ["Nhập kho 2 pin Huawei Mate 60, vốn 440k", "PIN-HWMATE60"],
    ["Nhập kho 2 pin POCO M7 Pro, vốn 260k", "PIN-XMPOCOM7PRO"],
    ["Nhập kho 2 pin Sony Xperia 5 V, vốn 410k", "PIN-SONYXPERIA5V"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng model mới không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Vivo Y19, vốn 180k", "PIN-VOY19S"],
      ["Nhập kho 2 pin Vivo X100, vốn 520k", "PIN-VOX100PRO"],
      ["Nhập kho 2 pin Oppo Smart 9, vốn 130k", "PIN-IFSMART9"],
      ["Nhập kho 2 pin Samsung Galaxy M54, vốn 330k", "PIN-SSM55"],
      ["Nhập kho 2 pin Xiaomi Note 60, vốn 170k", "PIN-RMNOTE60"],
      ["Nhập kho 2 pin Asus Zenfone 12, vốn 480k", "PIN-ASZENFONE12ULTRA"],
      ["Nhập kho 2 pin iQOO Neo 9, vốn 360k", "PIN-IQNEO10"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
});

describe("checker v17: SL mã món + số chữ + xN sau mã", () => {
  it.each([
    ["Nhập hàng 6 cáp C120 mỗi sợi 45k bán 90k", "PK-C120", 6, 45000, 90000],
    ["Thêm kho 7 hộp sạc H65 55k/hộp, bán ra 110k", "PK-H65", 7, 55000, 110000],
    ["Lấy thêm cho em năm sợi dây X89 mỗi sợi 35k bán 65k", "PK-X89", 5, 35000, 65000],
    ["Nhập kho ba hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 3, 20000, 80000],
    ["Nhập kho dây X89 x3, vốn 35k, bán 65k", "PK-X89", 3, 35000, 65000],
    ["Mình mới lấy 9 sợi dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 9, 35000, 65000],
    ["Nhập hàng 4 ốp lưng iPhone 13 Pro Max màu xanh mỗi chiếc 30k bán 70k", "OP-IP13PM-XANH", 4, 30000, 70000],
  ])("%s -> đúng SKU/SL/vốn/giá, số trong mã không thành SL", (cmd, sku, qty, cost, price) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId, `${cmd} :: ${r.answer}`).toBeTruthy();
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
  });
  it("mã món chưa catalog X77 giữ token phân biệt, nháp mới qty đúng không khớp X89", () => {
    const r = run("Nhập hàng 3 dây X77 mỗi sợi 30k bán 60k");
    expect(r.ok, `${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.existingProductId ?? null).toBeNull();
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(3);
    expect(r.answer).toContain("Bản nháp kho");
  });
});

describe("checker v17: Excel actual/expected họ mới", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["Actual inbound", "Expected inbound"],
    ["Inbound actual", "Inbound expected"],
    ["Actual received qty", "Expected received qty"],
    ["Thực nhận", "Dự kiến nhận"],
    ["Hàng thực đến", "Hàng dự kiến đến"],
    ["Số lượng thực nhập", "Số lượng dự kiến nhập"],
    ["Delivered actual", "Delivery planned"],
    ["Đã giao tới kho", "Sắp giao tới kho"],
  ])("cột %s=2 thắng %s=5 mọi thứ tự, cảnh báo hai cột, plan cộng 2", (realCol, altCol) => {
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
  it("chỉ cột rời/departure mọi modifier chặn; chỉ expected nhập kế hoạch", () => {
    for (const col of ["Actual departure", "Thực tế rời kho", "Expected departure"]) {
      expect(() => buildExcelPreview([H([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], products), col)
        .toThrow(/thiếu cột|Chưa nhập gì/);
    }
    const pv = buildExcelPreview([H(["Expected inbound"]), ["XS", "Pin", "PIN-IPXS", 4, 210000]], products);
    expect(pv.rows[0].importQty).toBe(4);
  });
});

describe("checker v17: Excel placeholder/nhóm/SKU-IMEI/SL-giá biến thể", () => {
  it.each([
    "đang cập nhật giá", "pm for price", "nhắn shop báo giá",
    "giá theo ngày", "hỏi shop để biết giá", "inbox shop nhé",
    "liên hệ shop để biết giá", "chưa có giá bán",
  ])("giá khách ghi %s = thiếu giá: vàng đúng câu spec, vẫn nhập", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ placeholder giữ giá cũ; rác kèm số vẫn đỏ; giá gốc placeholder mã mới đỏ", () => {
    const pvOld = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["11", "Pin", "PIN-IP11", 2, 220000, "đang cập nhật giá"]], products);
    expect(planExcelImport(pvOld, products, { updatePrice: true })[0]?.price).toBe(450000);
    for (const bad of ["pm 450k5", "đang cập nhật giá 123", "giá theo ngày abc"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], products);
      expect(pv.rows[0].status, `BAD=${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true }), `BAD=${bad}`).toEqual([]);
    }
    const pvCost = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin mới XYZ", "Pin", "PIN-XYZ-MOI", 2, "đang cập nhật giá", 450000]], products);
    expect(pvCost.rows[0].status).toBe("error");
  });
  it("nhóm tự nhiên + SKU thường/khoảng trắng + SL/giá chuỗi biến thể", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin điện thoại", " pin-ipxs ", " 2 ", "210.000đ", "450k"],
       ["Dây X89", "Phụ kiện sạc", "PK-X89", "3,0", "35.000", "65.000"],
       ["Vệ sinh cổng sạc", "Dịch vụ sửa chữa", "DV-VS-CONG-SAC", 1, 0, "100k"]], products);
    expect(pv.rows.map((r) => r.status), pv.rows.map((r) => r.issues.join(";")).join(" | ")).toEqual(["valid", "valid", "valid"]);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-IPXS", importQty: 2, cost: 210000, price: 450000 });
    expect(pv.rows[1]).toMatchObject({ sku: "PK-X89", importQty: 3, cost: 35000, price: 65000 });
    expect(pv.rows[2]).toMatchObject({ importQty: 1, cost: 0, price: 100000 });
  });
  it("IMEI máy trùng catalog không cộng lặng máy khác; IMEI rác đỏ; thiếu SKU/tên/SL0 đỏ", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "IMEI", "SL nhập", "Giá gốc", "Giá khách"],
       ["iPhone 13 128GB xanh", "Điện thoại", "DT-IP13-128X", "353456789012399", 1, 8100000, 9600000],
       ["iPhone 14", "Điện thoại", "DT-IP14-MOI", "12345", 1, 9000000, 10500000],
       ["", "Pin", "PIN-IPXS", "", 2, 210000, 450000],
       ["XS", "Pin", "", "", 2, 210000, 450000],
       ["XS", "Pin", "PIN-IPXS", "", 0, 210000, 450000]], products);
    // dòng IMEI trùng: hoặc valid đúng SKU đó (cộng tồn máy đã có là
    // quyết định preview hiện rõ) hoặc đỏ — cấm lặng sang SKU khác
    expect(["valid", "error"]).toContain(pv.rows[0].status);
    if (pv.rows[0].status === "valid") expect(pv.rows[0].sku).toBe("DT-IP13-128X");
    expect(pv.rows.slice(1).map((r) => r.status)).toEqual(["error", "error", "error", "error"]);
  });
});

describe("checker v17: câu demo tiền tố/NCC/đơn vị họ mới", () => {
  it.each([
    ["Lấy thêm giùm mình 10 sợi dây X89 nhé, đầu vào 35k, bán ra 65k", "PK-X89", 10, 35000, 65000],
    ["Shop mới nhập 10 dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 10, 35000, 65000],
    ["Tiệm vừa lấy 10 dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 10, 35000, 65000],
    ["Vừa lấy 10 dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 10, 35000, 65000],
    ["Em vừa lấy thêm 10 sợi dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 10, 35000, 65000],
    ["Lấy cho anh 10 sợi dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 10, 35000, 65000],
    ["Nhập giùm em 10 dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 10, 35000, 65000],
    ["Mới lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 10, 35000, 65000],
  ])("%s -> đúng SKU/SL/vốn/giá", (cmd, sku, qty, cost, price) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
  });
  it("NCC bên/giao/cung cấp/nguồn hàng chỉ ghi nhận đúng tên, không tự thêm", () => {
    for (const cmd of [
      "Lấy thêm cho tôi 10 sợi dây X89, bên NCC A giao, đầu vào 35k, bán ra 65k",
      "Lấy thêm cho tôi 10 sợi dây X89, do NCC A cung cấp, đầu vào 35k, bán ra 65k",
      "Lấy thêm cho tôi 10 sợi dây X89, nguồn hàng NCC A, đầu vào 35k, bán ra 65k",
      "Lấy thêm cho tôi 10 sợi dây X89, hàng của NCC A, đầu vào 35k, bán ra 65k",
    ]) {
      const r = run(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PK-X89");
      expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(10);
      expect(r.answer + r.warnings.join(" ")).toContain("NCC A");
      expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
    }
  });
  it("không áp demo trái luật: nhiều món/hai tiền trần/xuất kho/nợ NCC không lặng sai", () => {
    const multi = run("Lấy thêm cho mình 10 dây X89 đầu vào 35k bán ra 65k và 5 pin iPhone 11 vốn 180k bán 350k");
    expect(multi.ok, multi.answer).toBe(false);
    const bare = run("Lấy thêm cho mình 10 dây X89 35k 65k");
    if (bare.ok) {
      expect(bare.draft?.preview?.cost ?? bare.draft?.cost).toBe(35000);
      expect(bare.draft?.preview?.price).toBe(65000);
    }
    const out = run("Xuất kho 2 dây X89 cho khách");
    expect(out.draft?.type === "import" && out.ok, out.answer).toBe(false);
    const debt = run("Lấy thêm cho mình 10 dây X89, đầu vào 35k, bán ra 65k, bên NCC A giao, còn nợ nhà cung cấp");
    expect(debt.ok === false || /nợ|chưa trả/i.test(debt.answer + debt.warnings.join(" ")), debt.answer).toBe(true);
    if (debt.ok) expect(JSON.stringify(debt.draft)).not.toMatch(/debt|order|cash/i);
  });
});

describe("checker v17: dịch vụ mới + 3 đường + SALES + hủy/xác nhận", () => {
  it.each([
    "Nhập kho 1 dịch vụ thay keo tản nhiệt, vốn 0, giá khách 200k",
    "Nhập kho 1 dịch vụ vệ sinh cổng sạc, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ kiểm tra sức khỏe pin, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ dán skin lưng, vốn 0, giá khách 150k",
  ])("%s -> Bản nháp kho dịch vụ, không cướp SKU", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(["PIN-IPXS", "PK-X89"]).not.toContain(r.draft?.sku);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
  });
  it("dịch vụ vốn rác/âm + món hữu hình thiếu vốn chặn rõ, không nháp lặng", () => {
    for (const cmd of [
      "Nhập kho 1 dịch vụ thay keo tản nhiệt, vốn abc, giá khách 200k",
      "Nhập kho 1 dịch vụ thay keo tản nhiệt, vốn -50k, giá khách 200k",
      "Nhập kho 2 pin Vivo Y19s, giá khách 350k",
    ]) {
      const r = run(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    }
  });
  it("3 đường cùng Y19s vốn 180k: cùng SKU tồn 0->2 vàng đúng câu spec; hủy không đổi dataset; SALES chặn", () => {
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Vivo Y19s, vốn 180k");
    expect(cmd.ok, `${cmd.answer} :: ${cmd.warnings.join(";")}`).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-VOY19S", currentQty: 0, importQty: 2, afterQty: 2, cost: 180000, checkStatus: "yellow" });
    expect(cmd.answer + cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Actual inbound", "Expected inbound", "Giá gốc", "Giá khách"],
      ["Y19s", "Pin", "PIN-VOY19S", 2, 5, 180000, "đang cập nhật giá"]], products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ sku: "PIN-VOY19S", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Y19s", kind: "pin", sku: "PIN-VOY19S", existingId: "py19s", importQty: 2, cost: 180000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-VOY19S", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(JSON.stringify(products)).toBe(before);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]?.qty).toBe(2);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    const sales = run("Lấy thêm giùm mình 10 sợi dây X89 nhé, đầu vào 35k, bán ra 65k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer).not.toContain("35.000");
    const salesPrice = run("Giá pin Vivo Y19s bao nhiêu", false);
    expect(salesPrice.answer).not.toContain("180.000");
  });
});
