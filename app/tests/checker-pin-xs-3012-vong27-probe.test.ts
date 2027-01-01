// CHECKER ĐỘC LẬP VÒNG 27 — probe ĐỐI KHÁNG MỚI ngoài builder/checker
// 26 vòng: mẹ-con/series nhóm khác (màn/ốp/cường lực/linh kiện) +
// model series mới (CMF Phone 2 Pro/Pixel 9a/POCO F7) + subset/
// lệch hãng + hỏi/bán/phiếu/SALES; tiền lô/đơn giá nhãn kề mới +
// phẩy nghìn/thập phân; dịch vụ vốn 0 tên mới; Excel giá trade/
// client/dealer cost/end user + cột mơ hồ hai hint + NCC cung ứng
// chủ thể mới + placeholder duyệt giá mới + vào-ra/actual-expected/
// đặt-nhận-giao dạng mới; tiền tố cập bến/chuyến này + NCC nguồn/
// đối tác cung ứng. Ngôn ngữ tiệm plausible; lặng sai SKU/SL/tiền/
// tồn, đỏ oan, tự sinh trùng = FAIL.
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
  pin("pnord4", "PIN-OPNORD4", "Nord 4", 410000, 720000, 1),
  pin("pxr21", "PIN-HMDXR21", "XR21", 270000, 0, 1),
  pin("pcmf2pro", "PIN-NOTHINGCMF2PRO", "CMF Phone 2 Pro", 380000, 650000, 1),
  pin("ppixel9a", "PIN-GOOGLEPIXEL9A", "9a", 460000, 0, 0),
  pin("ppocof7", "PIN-XMPOCOF7", "F7", 420000, 700000, 2),
  P({ id: "mhnord4", sku: "MH-OPNORD4", name: "Nord 4", kind: "linh_kien", cost: 900000, price: 1300000, qty: 1 }),
  P({ id: "opxr21", sku: "OP-HMDXR21", name: "XR21", kind: "phu_kien", cost: 35000, price: 90000, qty: 5 }),
  P({ id: "clx9b", sku: "CL-HNX9B", name: "X9b", kind: "cuong_luc", cost: 20000, price: 80000, qty: 9 }),
  P({ id: "loac65", sku: "LOA-RMC65", name: "C65", kind: "linh_kien", cost: 90000, price: 180000, qty: 3 }),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v27: mẹ-con/series nhóm khác + model mới khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 màn hình Oppo OnePlus Nord 4, vốn 900k, bán 1,3 triệu", "MH-OPNORD4"],
    ["Nhập kho 5 ốp lưng HMD Nokia XR21, vốn 35k, bán 90k", "OP-HMDXR21"],
    ["Nhập kho 10 cường lực Huawei Honor X9b, vốn 20k, bán 80k", "CL-HNX9B"],
    ["Nhập kho 2 loa Oppo Realme C65, vốn 90k, bán 180k", "LOA-RMC65"],
    ["Nhập kho 2 pin Nothing CMF Phone 2 Pro, vốn 380k", "PIN-NOTHINGCMF2PRO"],
    ["Nhập kho 2 pin CMF Phone 2 Pro, vốn 380k", "PIN-NOTHINGCMF2PRO"],
    ["Nhập kho 2 pin Google Pixel 9a, vốn 460k", "PIN-GOOGLEPIXEL9A"],
    ["Nhập kho 2 pin Pixel 9a, vốn 460k", "PIN-GOOGLEPIXEL9A"],
    ["Nhập kho 2 pin Xiaomi POCO F7, vốn 420k", "PIN-XMPOCOF7"],
    ["Nhập kho 2 pin POCO F7, vốn 420k", "PIN-XMPOCOF7"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Nothing CMF Phone 2, vốn 380k", "PIN-NOTHINGCMF2PRO"],
      ["Nhập kho 2 pin CMF Phone, vốn 380k", "PIN-NOTHINGCMF2PRO"],
      ["Nhập kho 2 pin Google Pixel 9, vốn 460k", "PIN-GOOGLEPIXEL9A"],
      ["Nhập kho 2 pin Xiaomi POCO F, vốn 420k", "PIN-XMPOCOF7"],
      ["Nhập kho 2 màn hình Oppo Nord 4, vốn 900k, bán 1,3 triệu", "MH-OPNORD4"],
      ["Nhập kho 5 ốp lưng Nokia XR, vốn 35k, bán 90k", "OP-HMDXR21"],
      ["Nhập kho 2 pin Samsung Pixel 9a, vốn 460k", "PIN-GOOGLEPIXEL9A"],
      ["Nhập kho 2 pin Oppo POCO F7, vốn 420k", "PIN-XMPOCOF7"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Google Pixel 9 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin CMF Phone 2 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu mẹ-con nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo OnePlus Nord 4 bao nhiêu").answer).toContain("MH-OPNORD4");
    expect(run("Bán 1 ốp lưng HMD Nokia XR21").answer).toContain("OP-HMDXR21");
    const ticket = run("Tạo phiếu thay màn hình Oppo OnePlus Nord 4 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPNORD4");
    const salesAsk = run("Giá pin Xiaomi POCO F7 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-XMPOCOF7");
    expect(salesAsk.answer).not.toContain("420.000");
    const salesImport = run("Nhập kho 2 pin Pixel 9a, vốn 460k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form/Excel subset Pixel 9 + SKU 9a đỏ, tên đủ mẹ-con vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Pixel 9", kind: "pin", sku: "PIN-GOOGLEPIXEL9A", existingId: "ppixel9a", importQty: 2, cost: 460000, price: 800000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Google Pixel 9a", "Pin", "PIN-GOOGLEPIXEL9A", 2, 460000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v27: tiền lô/đơn giá nhãn kề mới", () => {
  it.each([
    ["Nhập kho 12 pin XS, tổng tiền mua lô 1.800.000đ, bán 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, thành tiền lô 1,800,000, bán 300k", 12, 150000, 300000],
    ["Nhập kho 10 pin XS, tiền nhập cả lô 1,5 triệu, bán 300k", 10, 150000, 300000],
    ["Nhập kho 12 pin XS, giá mua một viên 150k, giá bán một viên 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, vốn một cái 150k, bán 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, đơn giá nhập kho 150k, đơn giá bán ra 300k", 12, 150000, 300000],
    ["Nhập kho 12 pin XS, giá vốn đơn vị 150.000 vnđ, giá khách đơn vị 300.000 vnđ", 12, 150000, 300000],
  ])("%s -> đúng SKU/SL/vốn-món/giá, Bản nháp kho chưa tăng tồn", (cmd, qty, cost, price) => {
    const before = JSON.stringify(products);
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PIN-IPXS");
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SL thiếu/không chia hết/lệch tổng-đơn giá/ý thứ hai chặn rõ", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền mua lô 300k, bán 450k",
      "Nhập kho 7 pin XS, thành tiền lô 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền mua lô 1.800.000đ, giá mua một viên 160k, bán 300k",
      "Nhập kho 12 pin XS, giá mua một viên 150k, bán 300k rồi thu nợ khách Lan 500k",
    ]) {
      const r = run(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    }
  });
});

describe("checker v27: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ chuyển dữ liệu sang máy mới, vốn 0, giá khách 150k",
    "Nhập kho 1 dịch vụ kiểm tra pin và báo tình trạng, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
  });
  it("thiếu giá vàng đúng câu; ý thứ hai + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k", false).ok).toBe(false);
  });
});

describe("checker v27: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Trade price", "Client price"],
    ["Dealer cost", "End user price"],
    ["Distributor price", "Customer retail price"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it("cột giá hai hint ngược mơ hồ không dùng lặng, giữ giá cũ + mapping rõ", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Dealer customer price"],
       ["Nord 4", "Pin", "PIN-OPNORD4", 2, 410000, 999000]], products, { 5: "ignore" } as any);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(JSON.stringify(pv.mapping)).toContain("Dealer customer price");
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/mơ hồ|không dùng|đối chiếu/);
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(720000);
  });
  it.each(["Bên cung ứng", "Công ty cung ứng", "Nhà cung ứng", "Supplier company"])(
    "cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "đang đợi duyệt giá", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    });
  it.each(["giá sắp duyệt", "pending approval", "price pending approval", "chờ phê duyệt giá bán", "đang chờ duyệt giá bán"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["Goods received", "Goods dispatched"],
    ["SL thực nhận", "SL thực xuất"],
    ["Actual received qty", "Expected received qty"],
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
  it("đặt hàng=5/nhận hàng=2/giao hàng=4 -> nhận 2, không lặng bỏ cột", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Số lượng đặt hàng", "Số lượng nhận hàng", "Số lượng giao hàng", "Giá gốc"],
       ["XS", "Pin", "PIN-IPXS", 5, 2, 4, 210000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
    expect(pv.rows[0].warnings.join(" ") + JSON.stringify(pv.mapping)).toMatch(/hai cột|đặt hàng|giao hàng/);
  });
  it("chặn duy nhất + rác placeholder kèm số đỏ, plan rỗng", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const row of [
      ["", "Pin", "PIN-IPXS", 2, 210000, 450000],
      ["XS", "Pin", "", 2, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", 0, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", -2, 210000, 450000],
      ["Pin 16", "Pin", "PIN-IP16", 2, "", 450000],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "pending approval 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v27: tiền tố/NCC demo mới + 3 đường Pixel 9a", () => {
  it.each([
    "Hàng mới cập bến, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Bổ sung kho chuyến này 10 dây X89 cho tiệm, đầu vào 35k, bán ra 65k",
    "Lô mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng từ nguồn cung ứng Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của đối tác cung ứng Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
  });
  it("nợ NCC cung ứng chặn; 3 đường Pixel 9a cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn thiếu tiền nguồn cung ứng Tuấn Anh").ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Google Pixel 9a, vốn 460k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-GOOGLEPIXEL9A", currentQty: 0, importQty: 2, afterQty: 2, cost: 460000 });
    expect(cmd.answer + cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Goods dispatched", "Goods received", "Trade price", "Client price", "Bên cung ứng"],
       ["Google Pixel 9a", "Pin", "PIN-GOOGLEPIXEL9A", 5, 2, 460000, "pending approval", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-GOOGLEPIXEL9A", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Google Pixel 9a", kind: "pin", sku: "PIN-GOOGLEPIXEL9A", existingId: "ppixel9a", importQty: 2, cost: 460000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-GOOGLEPIXEL9A", currentQty: 0, importQty: 2, afterQty: 2, cost: 460000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});
