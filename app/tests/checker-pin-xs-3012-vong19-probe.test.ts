// CHECKER ĐỘC LẬP VÒNG 19 — probe ĐỐI KHÁNG MỚI ngoài builder 19 vòng
// + checker 18 vòng, nghiệp vụ thật: model 2025/2026 chưa từng test,
// SL số chữ ghép hai mươi mốt/ba mươi hai/một trăm + hộp/sợi/viên,
// tiền tố hộ/nhờ/lấy giúp shop, NCC bên/do/nhà cung cấp + tên riêng,
// Excel cột thực tế/kế hoạch nhập + placeholder ib giá/liên hệ biết
// giá/chưa báo giá + IMEI trùng kho cũ/SKU-là-IMEI/3 dòng + tên-nhóm
// lệch SKU + giá/SL dạng Excel thật, dịch vụ dán/cài/chuyển dữ liệu
// vốn 0/rác, 3 đường, SALES, hủy. Mơ hồ thật chặn/liệt kê đạt; lặng
// sai SKU/SL/tiền/tồn, đỏ oan, tự sinh trùng = FAIL. Đồng nghĩa nhân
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
  pin("p17prm", "PIN-IP17PRM", "17 Pro Max", 520000),
  pin("pxm17prm", "PIN-XM17PRM", "Xiaomi 17 Pro Max", 480000),
  pin("prmn15pro", "PIN-XMREDMINOTE15PRO", "Redmi Note 15 Pro", 320000),
  pin("ppocof8pro", "PIN-XMPOCOF8PRO", "POCO F8 Pro", 390000),
  pin("pvivox300pro", "PIN-VOX300PRO", "X300 Pro", 460000),
  pin("pfindx9pro", "PIN-OPFINDX9PRO", "Find X9 Pro", 470000),
  pin("pgt8pro", "PIN-RMGT8PRO", "GT 8 Pro", 440000),
  pin("poneplus15", "PIN-OPONEPLUS15", "OnePlus 15", 450000),
  pin("piqoo15", "PIN-IQ15", "iQOO 15", 430000),
  pin("pnothing3", "PIN-NOTHINGPHONE3", "Phone 3", 410000),
  pin("pcamon40pro", "PIN-TCCAMON40PRO", "Camon 40 Pro", 260000),
  pin("pgt30pro", "PIN-IFGT30PRO", "GT 30 Pro", 300000),
  pin("pedge60pro", "PIN-MOEDGE60PRO", "Edge 60 Pro", 340000),
  pin("pxperia1vii", "PIN-SONYXPERIA1VII", "Xperia 1 VII", 500000),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  P({ id: "sach65", sku: "PK-H65", name: "Hộp sạc H65", kind: "phu_kien", cost: 55000, price: 110000, qty: 5 }),
  P({ id: "cl11", sku: "CL-IP11", name: "Cường lực iPhone 11", kind: "cuong_luc", cost: 20000, price: 80000, qty: 20 }),
  P({ id: "dt13", sku: "DT-IP13-128X", name: "iPhone 13 128GB xanh", kind: "may_iphone", model: "iPhone 13", imei: "353456789012399", cost: 8000000, price: 9500000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v19: hãng/model mới kèm hãng khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin iPhone 17 Pro Max, vốn 520k", "PIN-IP17PRM"],
    ["Nhập kho 2 pin Xiaomi 17 Pro Max, vốn 480k", "PIN-XM17PRM"],
    ["Nhập kho 2 pin Redmi Note 15 Pro, vốn 320k", "PIN-XMREDMINOTE15PRO"],
    ["Nhập kho 2 pin POCO F8 Pro, vốn 390k", "PIN-XMPOCOF8PRO"],
    ["Nhập kho 2 pin Vivo X300 Pro, vốn 460k", "PIN-VOX300PRO"],
    ["Nhập kho 2 pin Oppo Find X9 Pro, vốn 470k", "PIN-OPFINDX9PRO"],
    ["Nhập kho 2 pin Realme GT 8 Pro, vốn 440k", "PIN-RMGT8PRO"],
    ["Nhập kho 2 pin OnePlus 15, vốn 450k", "PIN-OPONEPLUS15"],
    ["Nhập kho 2 pin iQOO 15, vốn 430k", "PIN-IQ15"],
    ["Nhập kho 2 pin Nothing Phone 3, vốn 410k", "PIN-NOTHINGPHONE3"],
    ["Nhập kho 2 pin Tecno Camon 40 Pro, vốn 260k", "PIN-TCCAMON40PRO"],
    ["Nhập kho 2 pin Infinix GT 30 Pro, vốn 300k", "PIN-IFGT30PRO"],
    ["Nhập kho 2 pin Motorola Edge 60 Pro, vốn 340k", "PIN-MOEDGE60PRO"],
    ["Nhập kho 2 pin Sony Xperia 1 VII, vốn 500k", "PIN-SONYXPERIA1VII"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch số model không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin iPhone 17 Pro, vốn 520k", "PIN-IP17PRM"],
      ["Nhập kho 2 pin Redmi Note 15, vốn 320k", "PIN-XMREDMINOTE15PRO"],
      ["Nhập kho 2 pin Vivo X300, vốn 460k", "PIN-VOX300PRO"],
      ["Nhập kho 2 pin Oppo Find X9, vốn 470k", "PIN-OPFINDX9PRO"],
      ["Nhập kho 2 pin Realme GT 8, vốn 440k", "PIN-RMGT8PRO"],
      ["Nhập kho 2 pin OnePlus 13, vốn 450k", "PIN-OPONEPLUS15"],
      ["Nhập kho 2 pin Tecno Camon 40, vốn 260k", "PIN-TCCAMON40PRO"],
      ["Nhập kho 2 pin Motorola Edge 60, vốn 340k", "PIN-MOEDGE60PRO"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá model mới đúng SKU, SALES không lộ vốn + nhập chặn", () => {
    const ask = run("Giá pin Vivo X300 Pro bao nhiêu");
    expect(ask.answer).toContain("PIN-VOX300PRO");
    const salesAsk = run("Giá pin Redmi Note 15 Pro bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-XMREDMINOTE15PRO");
    expect(salesAsk.answer).not.toContain("320.000");
    const salesImport = run("Nhập kho 2 pin Vivo X300 Pro, vốn 460k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
    expect(salesImport.answer).not.toContain("460.000");
  });
});

describe("checker v19: SL số chữ ghép họ mới + hộp/sợi/viên/nhãn", () => {
  it.each([
    ["Nhập kho hai mươi mốt hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 21, 20000, 80000],
    ["Nhập kho ba mươi hai hộp sạc H65 mỗi hộp 55k bán 110k", "PK-H65", 32, 55000, 110000],
    ["Nhập kho mười một hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 11, 20000, 80000],
    ["Nhập kho hai mươi hộp sạc H65 mỗi hộp 55k bán 110k", "PK-H65", 20, 55000, 110000],
    ["Nhập kho mười chín viên pin XS, vốn 200k, bán 450k", "PIN-IPXS", 19, 200000, 450000],
    ["Nhập kho mười hai sợi dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 12, 35000, 65000],
    ["Nhập kho hai mươi lăm sợi dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 25, 35000, 65000],
    ["Nhập kho dây X89, SL: mười hai, đầu vào 35k, bán ra 65k", "PK-X89", 12, 35000, 65000],
    ["Nhập kho pin XS, số lượng hai mươi mốt, vốn 200k, bán 450k", "PIN-IPXS", 21, 200000, 450000],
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

describe("checker v19: Excel cột thực tế/kế hoạch họ mới", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["SL thực tế nhập", "SL dự kiến nhập"],
    ["Số lượng nhập thực tế", "Số lượng nhập kế hoạch"],
    ["Actual import qty", "Expected import qty"],
    ["Qty received actual", "Qty received expected"],
    ["Hàng thực nhận", "Hàng dự kiến nhận"],
    ["Thực tế về kho", "Dự kiến về kho"],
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

describe("checker v19: Excel placeholder/IMEI/tên-nhóm-giá biến thể", () => {
  it.each([
    "ib giá nhé", "giá ib nhé", "nhắn tin hỏi giá", "liên hệ để biết giá",
    "giá liên hệ shop", "hỏi shop báo giá", "chưa có giá bán", "chưa báo giá khách",
    "giá sẽ báo sau", "báo giá sau nhé",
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
       ["11", "Pin", "PIN-IP11", 2, 220000, "ib giá nhé"]], products);
    expect(planExcelImport(pvOld, products, { updatePrice: true })[0]?.price).toBe(450000);
    for (const bad of ["ib giá 123", "liên hệ giá abc", "báo giá sau 450k5"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], products);
      expect(pv.rows[0].status, `BAD=${bad}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toEqual([]);
    }
    const pvCost = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin mới XYZ", "Pin", "PIN-XYZ-MOI", 2, "ib giá nhé", 450000]], products);
    expect(pvCost.rows[0].status).toBe("error");
  });
  it("IMEI trùng kho cũ / SKU-là-IMEI trùng cột IMEI / 3 dòng trùng: đỏ dòng trùng, plan tối đa 1", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "IMEI", "SL nhập", "Giá gốc", "Giá khách"];
    // trùng IMEI máy đã có trong kho (dt13)
    const old = buildExcelPreview([head, ["iPhone 13", "Điện thoại", "DT-IP13-MOI", "3534 5678 9012 399", 1, 8000000, 9500000]], products);
    expect(old.rows[0].status, JSON.stringify(old.rows[0].issues)).toBe("error");
    expect(planExcelImport(old, products, { updatePrice: true })).toEqual([]);
    // SKU là IMEI 15 số trùng cột IMEI dòng khác
    const cross = buildExcelPreview([head,
      ["iPhone 14", "Điện thoại", "353456789012388", "", 1, 9000000, 10500000],
      ["iPhone 14", "Điện thoại", "DT-IP14-MOI2", "3534-5678-9012-388", 1, 9000000, 10500000]], products);
    expect(planExcelImport(cross, products, { updatePrice: true }).length,
      JSON.stringify(cross.rows.map((r) => [r.status, r.issues]))).toBeLessThanOrEqual(1);
    // 3 dòng cùng IMEI khác định dạng
    const triple = buildExcelPreview([head,
      ["iPhone 14", "Điện thoại", "DT-IP14-A", "353456789012388", 1, 9000000, 10500000],
      ["iPhone 14", "Điện thoại", "DT-IP14-B", "3534.5678.9012.388", 1, 9000000, 10500000],
      ["iPhone 14", "Điện thoại", "DT-IP14-C", "3534 5678 9012 388", 1, 9000000, 10500000]], products);
    expect(planExcelImport(triple, products, { updatePrice: true }).length,
      JSON.stringify(triple.rows.map((r) => [r.status, r.issues]))).toBeLessThanOrEqual(1);
    // 2 IMEI khác nhau vẫn plan đủ 2
    const two = buildExcelPreview([head,
      ["iPhone 14", "Điện thoại", "DT-IP14-A", "353456789012388", 1, 9000000, 10500000],
      ["iPhone 14", "Điện thoại", "DT-IP14-B", "353456789012389", 1, 9000000, 10500000]], products);
    expect(planExcelImport(two, products, { updatePrice: true }).length).toBe(2);
  });
  it("tên/nhóm lệch SKU thật đỏ; giá âm/SL thập phân đỏ; giá dạng Excel thật đọc đúng", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    const nameBad = buildExcelPreview([head, ["11", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
    expect(nameBad.rows[0].status, JSON.stringify(nameBad.rows[0].issues)).toBe("error");
    const groupBad = buildExcelPreview([head, ["XS", "Phụ kiện", "PIN-IPXS", 2, 210000, 450000]], products);
    expect(groupBad.rows[0].status, JSON.stringify(groupBad.rows[0].issues)).toBe("error");
    const negPrice = buildExcelPreview([head, ["XS", "Pin", "PIN-IPXS", 2, 210000, -450000]], products);
    expect(negPrice.rows[0].status).toBe("error");
    const fracQty = buildExcelPreview([head, ["XS", "Pin", "PIN-IPXS", 2.5, 210000, 450000]], products);
    expect(fracQty.rows[0].status).toBe("error");
    const fmt = buildExcelPreview([head, ["XS", "Pin", "PIN-IPXS", "2", "210.000đ", "450.000"]], products);
    expect(fmt.rows[0].status, JSON.stringify(fmt.rows[0].issues)).toBe("valid");
    expect(planExcelImport(fmt, products, { updatePrice: true })[0]).toMatchObject({ qty: 2, cost: 210000, price: 450000 });
  });
  it("validator form: IMEI trùng kho cũ đỏ, dịch vụ vốn 0 không đỏ, thiếu giá khách vàng đúng câu", () => {
    const dup = validateImportRow({ name: "iPhone 13", kind: "may_iphone", sku: "DT-IP13-MOI", imei: "353456789012399", importQty: 1, cost: 8000000, price: 9500000 } as any, products);
    expect(dup.checkStatus).toBe("red");
    const svc = validateImportRow({ name: "Dán cường lực", kind: "dich_vu", sku: "DV-DCL", importQty: 1, cost: 0, price: 50000 } as any, products);
    expect(svc.checkStatus).not.toBe("red");
    const miss = validateImportRow({ name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "pxs", importQty: 2, cost: 210000, price: null } as any, products);
    expect(miss.checkStatus).toBe("yellow");
    expect(miss.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v19: câu demo tiền tố hộ/nhờ + NCC họ mới", () => {
  it.each([
    "Lấy hộ tôi 10 sợi dây X89 nhé, đầu vào 35k, bán ra 65k",
    "Nhập giúp anh 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lấy dùm chị 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập hộ em 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lấy giúp shop 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng mới về: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Bên mình vừa về 10 dây X89, đầu vào 35k, bán ra 65k",
    "Bổ sung thêm 10 dây X89 vào kho, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/vốn/giá", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(35000);
    expect(r.draft?.preview?.price).toBe(65000);
  });
  it.each([
      ["Nhập kho 10 dây X89, hàng của bên Tuấn Anh giao, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, do bên Tuấn Anh cung cấp, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, nhà cung cấp Tuấn Anh giao hàng, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, lấy hàng bên Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, mua từ Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, nguồn hàng: Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
      ["Nhập kho 10 dây X89, từ nhà cung cấp Tuấn Anh, đầu vào 35k, bán ra 65k", "Tuấn Anh"],
  ] as const)("NCC %s -> ghi nhận đúng tên, không tự thêm/lưu", (cmd, name) => {
      const r = run(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PK-X89");
      expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(10);
      expect(r.answer + r.warnings.join(" ")).toContain(name);
      expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
  });
  it("không áp demo trái luật: nhiều món/xuất kho/nợ NCC chặn, hai tiền trần không đảo lặng", () => {
    expect(run("Lấy hộ tôi 10 dây X89 đầu vào 35k bán ra 65k và 5 pin iPhone 11 vốn 180k bán 350k").ok).toBe(false);
    expect(run("Xuất kho 10 dây X89, đầu vào 35k, bán ra 65k").draft?.sku ?? "").not.toBe("PK-X89");
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, nợ bên Tuấn Anh").ok).toBe(false);
    const bare = run("Lấy hộ tôi 10 dây X89 35k 65k");
    if (bare.ok) {
      expect(bare.draft?.preview?.cost ?? bare.draft?.cost).toBe(35000);
      expect(bare.draft?.preview?.price).toBe(65000);
    }
  });
});

describe("checker v19: dịch vụ vốn 0 họ mới + rác/âm", () => {
  it.each([
    "Nhập kho 1 dịch vụ dán cường lực, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ cài đặt phần mềm, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ chuyển dữ liệu, vốn 0, giá khách 150k",
    "Nhập kho 1 dịch vụ vệ sinh loa, vốn 0, giá khách 80k",
    "Nhập kho 1 dịch vụ kiểm tra máy, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
  });
  it("dịch vụ vốn rác/âm + món hữu hình thiếu vốn chặn; SALES dịch vụ chặn", () => {
    expect(run("Nhập kho 1 dịch vụ dán cường lực, vốn abc, giá khách 50k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ dán cường lực, vốn -50k, giá khách 50k").ok).toBe(false);
    expect(run("Nhập kho 2 pin iPhone XS, giá khách 450k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ dán cường lực, vốn 0, giá khách 50k", false).ok).toBe(false);
  });
});

describe("checker v19: 3 đường cùng X300 Pro + hủy không đổi dataset", () => {
  it("câu lệnh/Excel thực tế-nhập/form cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Vivo X300 Pro, vốn 460k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.sku).toBe("PIN-VOX300PRO");
    expect(cmd.draft?.preview).toMatchObject({ currentQty: 0, importQty: 2, afterQty: 2, cost: 460000, checkStatus: "yellow" });
    expect(cmd.answer + cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL dự kiến nhập", "SL thực tế nhập", "Giá gốc", "Giá khách"],
       ["X300 Pro", "Pin", "PIN-VOX300PRO", 5, 2, 460000, "ib giá nhé"]], products);
    expect(pv.rows[0]).toMatchObject({ status: "valid", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-VOX300PRO", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "X300 Pro", kind: "pin", sku: "PIN-VOX300PRO", existingId: "pvivox300pro", importQty: 2, cost: 460000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-VOX300PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 460000, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
