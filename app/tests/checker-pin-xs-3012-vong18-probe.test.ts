// CHECKER ĐỘC LẬP VÒNG 18 — probe ĐỐI KHÁNG MỚI ngoài builder 18 vòng
// + checker 17 vòng, nghiệp vụ thật: model Infinix Hot 60/Note 50,
// Realme Note 70/C75, iQOO Neo 10R, CMF Phone 1, Nothing Phone 3a,
// Tecno Spark 40, Vivo Y29, Samsung A17, Honor X7d, Redmi 15,
// POCO C85, Moto G86 Power, Oppo A5 Pro; SL hộp số chữ/mỗi hộp/mã
// món; Excel actual/expected received-về-nhập kho + placeholder
// inbox/nhắn/ib shop + IMEI cột riêng/trùng/rác; tiền tố giùm/dùm/
// cửa hàng/shop/tiệm + NCC nguồn; dịch vụ cổng/chân/mic/camera vốn
// 0/rác; 3 đường, SALES, hủy. Mơ hồ thật chặn/liệt kê đạt; lặng sai
// SKU/SL/tiền/tồn, đỏ oan, tự sinh trùng = FAIL. Đồng nghĩa nhân
// tạo ngoài nghiệp vụ không đưa vào (ghi rõ, không bỏ ca thật nào).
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
  pin("phot60", "PIN-IFHOT60", "Hot 60", 150000),
  pin("pnote50", "PIN-IFNOTE50", "Note 50", 190000),
  pin("pnote70", "PIN-RMNOTE70", "Note 70", 180000),
  pin("pc75", "PIN-RMC75", "C75", 160000),
  pin("pneo10r", "PIN-IQNEO10R", "Neo 10R", 300000),
  pin("pcmf1", "PIN-CMFPHONE1", "Phone 1", 240000),
  pin("pnothing3a", "PIN-NOTHINGPHONE3A", "Phone 3a", 270000),
  pin("pspark40", "PIN-TCSPARK40", "Spark 40", 140000),
  pin("py29", "PIN-VOY29", "Y29", 170000),
  pin("pa17", "PIN-SSA17", "A17", 210000),
  pin("px7d", "PIN-HNX7D", "X7d", 200000),
  pin("predmi15", "PIN-XMREDMI15", "Redmi 15", 190000),
  pin("pc85", "PIN-XMPOCOC85", "POCO C85", 155000),
  pin("pg86p", "PIN-MOG86POWER", "Moto G86 Power", 250000),
  pin("pa5pro", "PIN-OPA5PRO", "A5 Pro", 230000),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  P({ id: "sach65", sku: "PK-H65", name: "Hộp sạc H65", kind: "phu_kien", cost: 55000, price: 110000, qty: 5 }),
  P({ id: "cl11", sku: "CL-IP11", name: "Cường lực iPhone 11", kind: "cuong_luc", cost: 20000, price: 80000, qty: 20 }),
  P({ id: "dt13", sku: "DT-IP13-128X", name: "iPhone 13 128GB xanh", kind: "may_iphone", model: "iPhone 13", imei: "353456789012399", cost: 8000000, price: 9500000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v18: hãng/model mới kèm hãng khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Infinix Hot 60, vốn 150k", "PIN-IFHOT60"],
    ["Nhập kho 2 pin Infinix Note 50, vốn 190k", "PIN-IFNOTE50"],
    ["Nhập kho 2 pin Realme Note 70, vốn 180k", "PIN-RMNOTE70"],
    ["Nhập kho 2 pin Realme C75, vốn 160k", "PIN-RMC75"],
    ["Nhập kho 2 pin iQOO Neo 10R, vốn 300k", "PIN-IQNEO10R"],
    ["Nhập kho 2 pin CMF Phone 1, vốn 240k", "PIN-CMFPHONE1"],
    ["Nhập kho 2 pin Nothing Phone 3a, vốn 270k", "PIN-NOTHINGPHONE3A"],
    ["Nhập kho 2 pin Tecno Spark 40, vốn 140k", "PIN-TCSPARK40"],
    ["Nhập kho 2 pin Vivo Y29, vốn 170k", "PIN-VOY29"],
    ["Nhập kho 2 pin Samsung Galaxy A17, vốn 210k", "PIN-SSA17"],
    ["Nhập kho 2 pin Honor X7d, vốn 200k", "PIN-HNX7D"],
    ["Nhập kho 2 pin Xiaomi Redmi 15, vốn 190k", "PIN-XMREDMI15"],
    ["Nhập kho 2 pin POCO C85, vốn 155k", "PIN-XMPOCOC85"],
    ["Nhập kho 2 pin Motorola Moto G86 Power, vốn 250k", "PIN-MOG86POWER"],
    ["Nhập kho 2 pin Oppo A5 Pro, vốn 230k", "PIN-OPA5PRO"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng/số model không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Infinix Hot 60i, vốn 150k", "PIN-IFHOT60"],
      ["Nhập kho 2 pin Realme Note 60, vốn 180k", "PIN-RMNOTE70"],
      ["Nhập kho 2 pin iQOO Neo 10, vốn 300k", "PIN-IQNEO10R"],
      ["Nhập kho 2 pin CMF Phone 2, vốn 240k", "PIN-CMFPHONE1"],
      ["Nhập kho 2 pin Nothing Phone 3, vốn 270k", "PIN-NOTHINGPHONE3A"],
      ["Nhập kho 2 pin Samsung Galaxy A16, vốn 210k", "PIN-SSA17"],
      ["Nhập kho 2 pin Motorola Moto G86, vốn 250k", "PIN-MOG86POWER"],
      ["Nhập kho 2 pin Oppo A5, vốn 230k", "PIN-OPA5PRO"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá model mới đúng SKU, SALES không lộ vốn + nhập chặn", () => {
    const ask = run("Giá pin Infinix Hot 60 bao nhiêu");
    expect(ask.answer).toContain("PIN-IFHOT60");
    const salesAsk = run("Giá pin Realme Note 70 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-RMNOTE70");
    expect(salesAsk.answer).not.toContain("180.000");
    const salesImport = run("Nhập kho 2 pin Infinix Hot 60, vốn 150k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
    expect(salesImport.answer).not.toContain("150.000");
  });
});

describe("checker v18: SL hộp/mã món số chữ mỗi hộp", () => {
  it.each([
    ["Nhập kho năm hộp sạc H65 mỗi hộp 55k bán 110k", "PK-H65", 5, 55000, 110000],
    ["Thêm kho sáu hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 6, 20000, 80000],
    ["Nhập kho hộp sạc H65 x3, vốn 55k, bán 110k", "PK-H65", 3, 55000, 110000],
    ["Nhập kho 4 hộp sạc H65, mỗi hộp 55k, giá bán 110k", "PK-H65", 4, 55000, 110000],
    ["Lấy thêm cho mình mười hai hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 12, 20000, 80000],
  ])("%s -> đúng SKU/SL/vốn/giá", (cmd, sku, qty, cost, price) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
  });
});

describe("checker v18: Excel actual/expected họ mới", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["Actual received", "Expected received"],
    ["Received actual", "Received expected"],
    ["Hàng đã nhận", "Hàng sắp nhận"],
    ["Số lượng đã về kho", "Số lượng sắp về kho"],
    ["Thực nhập kho", "Dự kiến nhập kho"],
    ["Đã nhập kho", "Sắp nhập kho"],
    ["Qty actual inbound", "Qty expected inbound"],
    ["Inbound qty actual", "Inbound qty expected"],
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
  it("chỉ cột rời/departure chặn; chỉ expected received nhập kế hoạch", () => {
    for (const col of ["Actual outbound", "Hàng đã rời kho", "Expected outbound"]) {
      expect(() => buildExcelPreview([H([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], products), col)
        .toThrow(/thiếu cột|Chưa nhập gì/);
    }
    const pv = buildExcelPreview([H(["Expected received"]), ["XS", "Pin", "PIN-IPXS", 4, 210000]], products);
    expect(pv.rows[0].importQty).toBe(4);
  });
});

describe("checker v18: Excel placeholder/IMEI/nhóm-SKU biến thể", () => {
  it.each([
    "inbox shop nha", "nhắn em nhé", "ib shop ạ", "liên hệ shop nhé",
    "hỏi giá shop nhé", "DM shop nhé", "nhắn shop nha", "inbox em ạ",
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
       ["11", "Pin", "PIN-IP11", 2, 220000, "inbox shop nha"]], products);
    expect(planExcelImport(pvOld, products, { updatePrice: true })[0]?.price).toBe(450000);
    for (const bad of ["inbox shop 123", "nhắn shop abc", "ib shop 450k5"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], products);
      expect(pv.rows[0].status, `BAD=${bad}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toEqual([]);
    }
    const pvCost = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin mới XYZ", "Pin", "PIN-XYZ-MOI", 2, "inbox shop nhé", 450000]], products);
    expect(pvCost.rows[0].status).toBe("error");
  });
  it("IMEI cột riêng rác 14/16 số/chữ đỏ, hợp lệ mới valid, trùng 2 dòng không plan 2 máy", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "IMEI", "SL nhập", "Giá gốc", "Giá khách"];
    for (const badImei of ["35345678901239", "3534567890123999", "35345678901239A"]) {
      const pv = buildExcelPreview([head, ["iPhone 14", "Điện thoại", "DT-IP14-MOI", badImei, 1, 9000000, 10500000]], products);
      expect(pv.rows[0].status, badImei).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toEqual([]);
    }
    const ok = buildExcelPreview([head, ["iPhone 14", "Điện thoại", "DT-IP14-MOI", "353456789012388", 1, 9000000, 10500000]], products);
    expect(ok.rows[0].status, ok.rows[0].issues.join(";")).toBe("valid");
    const dup = buildExcelPreview([head,
      ["iPhone 14", "Điện thoại", "DT-IP14-MOI", "353456789012388", 1, 9000000, 10500000],
      ["iPhone 14", "Điện thoại", "DT-IP14-MOI2", "3534 5678 9012 388", 1, 9000000, 10500000]], products);
    const plan = planExcelImport(dup, products, { updatePrice: true });
    expect(plan.length, JSON.stringify(dup.rows.map((r) => [r.status, r.issues]))).toBeLessThanOrEqual(1);
  });
  it("validator form: IMEI rác đỏ, dịch vụ vốn 0 xanh/vàng, thiếu giá khách vàng đúng câu", () => {
    const bad = validateImportRow({ name: "iPhone 14", kind: "may_iphone", sku: "DT-IP14-MOI", imei: "12345", importQty: 1, cost: 9000000, price: 10500000 } as any, products);
    expect(bad.checkStatus).toBe("red");
    const svc = validateImportRow({ name: "Vệ sinh cổng sạc", kind: "dich_vu", sku: "DV-VSCS", importQty: 1, cost: 0, price: 100000 } as any, products);
    expect(svc.checkStatus).not.toBe("red");
    const miss = validateImportRow({ name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "pxs", importQty: 2, cost: 210000, price: null } as any, products);
    expect(miss.checkStatus).toBe("yellow");
    expect(miss.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v18: câu demo tiền tố/NCC họ mới", () => {
  it.each([
    "Lấy giùm em 10 sợi dây X89 nhé, đầu vào 35k, bán ra 65k",
    "Nhập dùm mình 10 dây X89, đầu vào 35k, bán ra 65k",
    "Cửa hàng mới lấy 10 dây X89, đầu vào 35k, bán ra 65k",
    "Shop vừa nhập 10 dây X89, đầu vào 35k, bán ra 65k",
    "Tiệm mới nhập 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lấy giúp mình 10 sợi dây X89 nhé, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/vốn/giá", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(35000);
    expect(r.draft?.preview?.price).toBe(65000);
  });
  it("NCC nguồn mọi dạng chỉ ghi nhận đúng tên, không tự thêm/lưu", () => {
    for (const cmd of [
      "Nhập kho 10 dây X89, nguồn từ NCC A, đầu vào 35k, bán ra 65k",
      "Nhập kho 10 dây X89, hàng nguồn của NCC A, đầu vào 35k, bán ra 65k",
      "Nhập kho 10 dây X89, lấy từ nguồn NCC A, đầu vào 35k, bán ra 65k",
      "Nhập kho 10 dây X89, bên nguồn hàng NCC A, đầu vào 35k, bán ra 65k",
    ]) {
      const r = run(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PK-X89");
      expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(10);
      expect(r.answer + r.warnings.join(" ")).toContain("NCC A");
      expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
    }
  });
  it("không áp demo trái luật: nhiều món/xuất kho/nợ NCC chặn, hai tiền trần không đảo lặng", () => {
    expect(run("Lấy giùm mình 10 dây X89 đầu vào 35k bán ra 65k và 5 pin iPhone 11 vốn 180k bán 350k").ok).toBe(false);
    expect(run("Xuất kho 10 dây X89, đầu vào 35k, bán ra 65k").draft?.sku ?? "").not.toBe("PK-X89");
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, nợ nhà cung cấp NCC A").ok).toBe(false);
    const bare = run("Lấy giùm mình 10 dây X89 35k 65k");
    if (bare.ok) {
      expect(bare.draft?.preview?.cost ?? bare.draft?.cost).toBe(35000);
      expect(bare.draft?.preview?.price).toBe(65000);
    }
  });
});

describe("checker v18: dịch vụ vốn 0 họ mới + rác/âm", () => {
  it.each([
    "Nhập kho 1 dịch vụ thay cổng sạc, vốn 0, giá khách 150k",
    "Nhập kho 1 dịch vụ vệ sinh chân sạc, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ thay mic, vốn 0, giá khách 120k",
    "Nhập kho 1 dịch vụ vệ sinh camera, vốn 0, giá khách 80k",
    "Nhập kho 1 dịch vụ sửa cổng sạc, giá khách 150k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
  });
  it("dịch vụ vốn rác/âm + món hữu hình thiếu vốn chặn; SALES dịch vụ chặn", () => {
    expect(run("Nhập kho 1 dịch vụ vệ sinh cổng sạc, vốn abc, giá khách 100k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ vệ sinh cổng sạc, vốn -50k, giá khách 100k").ok).toBe(false);
    expect(run("Nhập kho 2 pin iPhone XS, giá khách 450k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ vệ sinh cổng sạc, vốn 0, giá khách 100k", false).ok).toBe(false);
  });
});

describe("checker v18: 3 đường cùng Note 70 + hủy không đổi dataset", () => {
  it("câu lệnh/Excel Actual received/form cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Realme Note 70, vốn 180k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.sku).toBe("PIN-RMNOTE70");
    expect(cmd.draft?.preview).toMatchObject({ currentQty: 0, importQty: 2, afterQty: 2, cost: 180000, checkStatus: "yellow" });
    expect(cmd.answer + cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Expected received", "Actual received", "Giá gốc", "Giá khách"],
       ["Note 70", "Pin", "PIN-RMNOTE70", 5, 2, 180000, "inbox shop nha"]], products);
    expect(pv.rows[0]).toMatchObject({ status: "valid", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-RMNOTE70", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Note 70", kind: "pin", sku: "PIN-RMNOTE70", existingId: "pnote70", importQty: 2, cost: 180000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-RMNOTE70", currentQty: 0, importQty: 2, afterQty: 2, cost: 180000, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
