// CHECKER ĐỘC LẬP VÒNG 25 — probe ĐỐI KHÁNG MỚI ngoài builder/checker
// 24 vòng: series/hãng mẹ-con khác vòng 24 (Axon/iQOO/Ace/ROG/CMF/
// Black Shark/Edge/G42/RedMagic/Pop) + lệch hãng/subset/superset +
// hỏi giá/bán/phiếu/form/Excel; tiền lô biến thể mới + đơn giá/ý thứ
// hai/SL thiếu-không chia hết/lệch tổng; dịch vụ vốn 0 tên chứa
// giá/khách/báo giá/tư vấn + residual thật; Excel vào-ra/actual-
// expected/đặt-nhận-giao/Wholesale-Retail/Partner-NCC/placeholder giá
// mới; NCC/tiền tố demo mới; SALES. Ngôn ngữ tiệm plausible; lặng sai
// SKU/SL/tiền/tồn, đỏ oan, tự sinh trùng = FAIL.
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
  pin("paxon", "PIN-ZTEAXON60ULTRA", "Axon 60 Ultra", 420000),
  pin("piqoo13", "PIN-VOIQOO13", "iQOO 13", 510000),
  pin("pace5", "PIN-OPACE5", "Ace 5", 390000),
  pin("prog9", "PIN-ASUSROG9", "ROG Phone 9", 620000),
  pin("pcmf", "PIN-NOTHINGCMF2PRO", "CMF Phone 2 Pro", 330000),
  pin("pbs6", "PIN-XMBLACKSHARK6", "Black Shark 6", 470000),
  pin("pedge60", "PIN-LENOVOEDGE60", "Edge 60", 310000),
  pin("pg42", "PIN-HMDG42", "G42", 180000),
  pin("prm10", "PIN-ZTEREDMAGIC10PRO", "RedMagic 10 Pro", 580000),
  pin("ppop9", "PIN-TCPOP9", "Pop 9", 140000),
  P({ id: "opaxon", sku: "OP-ZTEAXON60ULTRA", name: "Axon 60 Ultra", kind: "phu_kien", cost: 45000, price: 110000, qty: 3 }),
  P({ id: "mhpop9", sku: "MH-TCPOP9", name: "Pop 9", kind: "linh_kien", cost: 480000, price: 750000, qty: 1 }),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v25: series/hãng mẹ-con mới khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin ZTE Axon 60 Ultra, vốn 420k", "PIN-ZTEAXON60ULTRA"],
    ["Nhập kho 2 pin Axon 60 Ultra, vốn 420k", "PIN-ZTEAXON60ULTRA"],
    ["Nhập kho 2 pin Vivo iQOO 13, vốn 510k", "PIN-VOIQOO13"],
    ["Nhập kho 2 pin iQOO 13, vốn 510k", "PIN-VOIQOO13"],
    ["Nhập kho 2 pin OnePlus Ace 5, vốn 390k", "PIN-OPACE5"],
    ["Nhập kho 2 pin Oppo OnePlus Ace 5, vốn 390k", "PIN-OPACE5"],
    ["Nhập kho 2 pin Asus ROG Phone 9, vốn 620k", "PIN-ASUSROG9"],
    ["Nhập kho 2 pin ROG Phone 9, vốn 620k", "PIN-ASUSROG9"],
    ["Nhập kho 2 pin Nothing CMF Phone 2 Pro, vốn 330k", "PIN-NOTHINGCMF2PRO"],
    ["Nhập kho 2 pin CMF Phone 2 Pro, vốn 330k", "PIN-NOTHINGCMF2PRO"],
    ["Nhập kho 2 pin Xiaomi Black Shark 6, vốn 470k", "PIN-XMBLACKSHARK6"],
    ["Nhập kho 2 pin Black Shark 6, vốn 470k", "PIN-XMBLACKSHARK6"],
    ["Nhập kho 2 pin Motorola Edge 60, vốn 310k", "PIN-LENOVOEDGE60"],
    ["Nhập kho 2 pin Lenovo Motorola Edge 60, vốn 310k", "PIN-LENOVOEDGE60"],
    ["Nhập kho 2 pin Nokia G42, vốn 180k", "PIN-HMDG42"],
    ["Nhập kho 2 pin HMD Nokia G42, vốn 180k", "PIN-HMDG42"],
    ["Nhập kho 2 pin Nubia RedMagic 10 Pro, vốn 580k", "PIN-ZTEREDMAGIC10PRO"],
    ["Nhập kho 2 pin ZTE Nubia RedMagic 10 Pro, vốn 580k", "PIN-ZTEREDMAGIC10PRO"],
    ["Nhập kho 2 pin Tecno Pop 9, vốn 140k", "PIN-TCPOP9"],
    ["Nhập kho 5 ốp lưng ZTE Axon 60 Ultra, vốn 45k, bán 110k", "OP-ZTEAXON60ULTRA"],
    ["Nhập kho 2 màn hình Tecno Pop 9, vốn 480k, bán 750k", "MH-TCPOP9"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("lệch hãng/subset/superset không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Axon 60 Ultra, vốn 420k", "PIN-ZTEAXON60ULTRA"],
      ["Nhập kho 2 pin Oppo iQOO 13, vốn 510k", "PIN-VOIQOO13"],
      ["Nhập kho 2 pin Vivo Ace 5, vốn 390k", "PIN-OPACE5"],
      ["Nhập kho 2 pin Xiaomi ROG Phone 9, vốn 620k", "PIN-ASUSROG9"],
      ["Nhập kho 2 pin Samsung CMF Phone 2 Pro, vốn 330k", "PIN-NOTHINGCMF2PRO"],
      ["Nhập kho 2 pin Asus Black Shark 6, vốn 470k", "PIN-XMBLACKSHARK6"],
      ["Nhập kho 2 pin Samsung Edge 60, vốn 310k", "PIN-LENOVOEDGE60"],
      ["Nhập kho 2 pin Tecno G42, vốn 180k", "PIN-HMDG42"],
      ["Nhập kho 2 pin Xiaomi RedMagic 10 Pro, vốn 580k", "PIN-ZTEREDMAGIC10PRO"],
      ["Nhập kho 2 pin Infinix Pop 9, vốn 140k", "PIN-TCPOP9"],
      ["Nhập kho 2 pin ZTE Axon 60, vốn 420k", "PIN-ZTEAXON60ULTRA"],
      ["Nhập kho 2 pin OnePlus Ace, vốn 390k", "PIN-OPACE5"],
      ["Nhập kho 2 pin Asus ROG Phone, vốn 620k", "PIN-ASUSROG9"],
      ["Nhập kho 2 pin CMF Phone 2, vốn 330k", "PIN-NOTHINGCMF2PRO"],
      ["Nhập kho 2 pin Motorola Edge, vốn 310k", "PIN-LENOVOEDGE60"],
      ["Nhập kho 2 pin Nubia RedMagic 10, vốn 580k", "PIN-ZTEREDMAGIC10PRO"],
      ["Nhập kho 2 pin Tecno Pop, vốn 140k", "PIN-TCPOP9"],
      ["Nhập kho 2 pin Tecno Pop 9 Pro, vốn 140k", "PIN-TCPOP9"],
      ["Nhập kho 2 pin Nokia G42 Pro, vốn 180k", "PIN-HMDG42"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá/bán/phiếu đúng SKU; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá pin ZTE Axon 60 Ultra bao nhiêu").answer).toContain("PIN-ZTEAXON60ULTRA");
    expect(run("Bán 1 pin Tecno Pop 9").answer + run("Bán 1 pin Tecno Pop 9").warnings.join(" ")).toContain("PIN-TCPOP9");
    const ticket = run("Tạo phiếu thay pin Motorola Edge 60 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("PIN-LENOVOEDGE60");
    const salesAsk = run("Giá pin Nubia RedMagic 10 Pro bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-ZTEREDMAGIC10PRO");
    expect(salesAsk.answer).not.toContain("580.000");
    const salesImport = run("Nhập kho 2 pin Tecno Pop 9, vốn 140k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form/Excel subset Axon 60 + SKU Axon 60 Ultra đỏ, tên đủ xanh/vàng", () => {
    const formBad = validateImportRow({ name: "Axon 60", kind: "pin", sku: "PIN-ZTEAXON60ULTRA", existingId: "paxon", importQty: 2, cost: 420000, price: 700000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Axon 60", "Pin", "PIN-ZTEAXON60ULTRA", 2, 420000, 700000]], products);
    expect(pv.rows[0].status).toBe("error");
    const pvOk = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Axon 60 Ultra", "Pin", "PIN-ZTEAXON60ULTRA", 2, 420000]], products);
    expect(pvOk.rows[0].status, pvOk.rows[0].issues.join(";")).toBe("valid");
    expect(pvOk.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v25: tiền lô biến thể mới", () => {
  it.each([
    ["Nhập kho 20 pin XS, tiền lô 3 triệu, bán 300k", "PIN-IPXS", 20, 150000, 300000],
    ["Nhập kho 15 pin XS, cả lô vốn 2.250.000, bán 300k", "PIN-IPXS", 15, 150000, 300000],
    ["Nhập kho 18 pin XS, vốn cả lô hai triệu bảy, bán 300k", "PIN-IPXS", 18, 150000, 300000],
    ["Nhập kho 18 pin XS, tổng tiền mua 2tr7 cho cả lô, bán 300k", "PIN-IPXS", 18, 150000, 300000],
    ["Nhập kho 10 dây X89, tổng tiền nhập 350k cả lô, bán 65k", "PK-X89", 10, 35000, 65000],
    ["Nhập kho 12 pin XS, tổng vốn lô 1.800.000đ, giá khách 300k", "PIN-IPXS", 12, 150000, 300000],
    ["Nhập kho 18 pin XS, vốn 150k một viên, bán 300k", "PIN-IPXS", 18, 150000, 300000],
    ["Nhập kho 18 pin XS, đơn giá vốn 150k, bán 300k", "PIN-IPXS", 18, 150000, 300000],
  ])("%s -> đúng SKU/SL/vốn-món/giá, Bản nháp kho chưa tăng tồn", (cmd, sku, qty, cost, price) => {
    const before = JSON.stringify(products);
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
    expect(r.answer).toContain("Bản nháp kho");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("lệch tổng-vốn/món, SL thiếu, không chia hết, ý thứ hai đều chặn rõ", () => {
    for (const cmd of [
      "Nhập kho 18 pin XS, tổng vốn 2 triệu 7 cả lô, vốn 160k một viên, bán 300k",
      "Nhập kho pin XS, tổng vốn 2 triệu 7 cả lô, bán 300k",
      "Nhập kho 17 pin XS, tổng vốn 2 triệu 7 cả lô, bán 300k",
      "Nhập kho 18 pin XS, tổng vốn 2 triệu 7 cả lô, bán 300k rồi bán cho khách Lan",
      "Nhập kho 18 pin XS, tổng vốn 2 triệu 7 cả lô, bán 300k, thu nợ khách Lan 500k",
    ]) {
      const r = run(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    }
  });
});

describe("checker v25: dịch vụ vốn 0 tên chứa giá/khách + residual thật", () => {
  it.each([
    "Nhập kho 1 dịch vụ tư vấn giá sửa chữa, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ báo giá khách thay màn hình, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ kiểm tra giá khách trước sửa, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ thẩm định giá máy cũ, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ chăm sóc khách hàng, vốn 0, giá khách 80k",
    "Nhập kho 1 dịch vụ tư vấn khách chọn máy, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0 giá đúng", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
    expect(r.answer).not.toContain("Giỏ TT");
  });
  it("thiếu giá vàng đúng câu; residual/ý thứ hai thật + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ tư vấn giá sửa chữa, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ báo giá khách, vốn 0, giá khách 50k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ tư vấn giá sửa chữa, vốn 0, giá khách 50k, thu nợ khách Lan 200k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ tư vấn giá sửa chữa, vốn xyz, giá khách 50k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ tư vấn giá sửa chữa, vốn 0, giá khách 50k", false).ok).toBe(false);
  });
});

describe("checker v25: Excel cột vào-ra/actual-expected/đặt-nhận-giao/giá/NCC/placeholder", () => {
  it.each([
    ["Qty in", "Qty out"],
    ["Actual qty", "Expected qty"],
    ["SL thực nhận", "SL dự kiến"],
    ["Goods received qty", "Goods issued qty"],
  ])("cột %s=2 thắng %s=5 mọi thứ tự + cảnh báo/mapping, plan 2", (realCol, altCol) => {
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
  it("SL đặt=5/SL nhận=2/SL giao=4 -> nhận 2, không lặng bỏ cột", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL đặt", "SL nhận", "SL giao", "Giá gốc"],
       ["XS", "Pin", "PIN-IPXS", 5, 2, 4, 210000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
    expect(pv.rows[0].warnings.join(" ") + JSON.stringify(pv.mapping)).toMatch(/hai cột|SL đặt|SL giao/);
  });
  it.each([
    ["Wholesale unit price", "Retail unit price"],
    ["Giá mua sỉ", "Giá bán lẻ"],
    ["Cost per unit", "Price per unit"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Partner name", "Supplier partner", "Tên nhà phân phối", "Đại lý cung cấp"])(
    "cột NCC %s mapping đối chiếu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chưa chốt giá bán", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    });
  it.each(["giá đang chờ duyệt", "báo giá sau khi nhập", "price on request", "giá thỏa thuận", "chưa chốt giá bán", "đang chờ giá"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it("chặn duy nhất: thiếu tên/SKU/SL0-âm/thiếu giá gốc đỏ; rác giá đỏ", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const row of [
      ["", "Pin", "PIN-IPXS", 2, 210000, 450000],
      ["XS", "Pin", "", 2, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", 0, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", -2, 210000, 450000],
      ["Pin 16", "Pin", "PIN-IP16", 2, "", 450000],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "abc123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v25: NCC/tiền tố demo mới + 3 đường Pop 9", () => {
  it.each([
    "Hàng mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Bổ sung thêm vào kho 10 dây X89 cho tiệm, đầu vào 35k, bán ra 65k",
    "Nhập thêm cho tiệm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng do nhà phân phối chính hãng Tuấn Anh giao, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, mua ở đại lý ủy quyền Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X89", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X89"); }
  });
  it("nợ NCC mới chặn; 3 đường Pop 9 cùng SKU vàng, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn thiếu tiền nhà phân phối Tuấn Anh").ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Tecno Pop 9, vốn 140k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-TCPOP9", currentQty: 0, importQty: 2, afterQty: 2, cost: 140000, checkStatus: "yellow" });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Qty out", "Qty in", "Wholesale unit price", "Retail unit price", "Partner name"],
       ["Pop 9", "Pin", "PIN-TCPOP9", 5, 2, 140000, "price on request", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0]).toMatchObject({ status: "valid", importQty: 2, checkStatus: "yellow" });
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-TCPOP9", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Pop 9", kind: "pin", sku: "PIN-TCPOP9", existingId: "ppop9", importQty: 2, cost: 140000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-TCPOP9", currentQty: 0, importQty: 2, afterQty: 2, cost: 140000, checkStatus: "yellow" });
    expect(JSON.stringify(products)).toBe(before);
  });
});
