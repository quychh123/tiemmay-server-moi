// Vòng 59 — sửa gốc 2 họ checker 58 NO-GO (probe 6 FAIL/60 PASS):
// (1) cột SL ghép chủ thể/địa danh/tên riêng/chữ lạ/xuất không
// recognized theo tiền tố — unknown hỏi ánh xạ thủ công, SL xuất
// trần/kho chỉ đối chiếu không làm SL nhập, nhập+xuất mâu thuẫn
// unknown; SL cấu trúc trường thuần (thực nhận/giao/đặt/đề xuất/
// xuất giao) giữ recognized luật cũ.
// (2) catalog trùng SKU/IMEI không duy nhất: validator chung đỏ
// chặn mọi đường câu lệnh/Excel/form, plan rỗng, không cộng món
// đầu/bỏ món hai.
import { describe, expect, it } from "vitest";
import { parseRobotCommand, type RobotContext } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport, type ExcelGrid } from "../features/ai-bot/excel-import";
import { classifyHeader } from "../lib/robot-inventory-mapping-core";
import { validateImportRow } from "../lib/import-validator";
import type { Product, StoreDataset } from "../shared/money-engine";

const product = (over: Partial<Product>): Product => ({
  id: "p_x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 5, status: "trong_kho", rev: 1, createdAt: 1,
  ...over,
});
const products = [
  product({ id: "x100", sku: "PK-X100", name: "Dây X100", cost: 42000, price: 82000, qty: 3 }),
  product({ id: "xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 450000, qty: 4 }),
];
const BASE = ["Hàng hóa", "SKU", "Số lượng", "Giá gốc", "Giá khách"];
const BASE_ROW: (string | number)[] = ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000];
const grid = (headers: string[], ...rows: (string | number)[][]): ExcelGrid => [headers, ...rows];

describe("vòng59 họ1: SL ghép chữ lạ/chủ thể/xuất unknown hỏi ánh xạ", () => {
  it.each([
    "SL chợ ZQX", "Số lượng bãi ZQX", "Qty warehouse ZQX", "SL Tuấn Anh", "SL xuất ZQX",
    "SL chợ", "SL bãi", "SL kho", "SL market", "SL warehouse", "SL store", "SL trạm",
    "SL khách", "SL NCC", "SL nhà cung cấp", "Qty warehouse", "Qty market received",
    "SL nhập chợ", "SL nhập Tuấn Anh", "SL nhập warehouse", "Số lượng nhận kho Tuấn Anh",
    "SL thực nhận ZQX", "SL giao chợ", "Qty received warehouse", "SL xuất chợ",
    "SL nhập xuất", "SL xuất nhập", "SL nhập xuất kho", "SL xuất về kho", "Nhập xuất",
    "SL vào ra", "SL ra vào", "Qty in out", "Qty received dispatched",
    "SL giá", "SL đơn giá", "SL ngày giao", "SL tiền hàng",
  ])("cột SL lạ %j unknown + blocking + plan []", (h) => {
    expect(classifyHeader(h).state).toBe("unknown");
    const prev = buildExcelPreview(grid([...BASE, h], [...BASE_ROW, 7]), products);
    expect(prev.mappingCore.state).toBe("unknown");
    expect(prev.mappingCore.blocking).toBe(true);
    expect(prev.mappingCore.questions.map((q) => q.question).join(" "))
      .toMatch(/ánh xạ thủ công|trường nào|bỏ qua/);
    expect(planExcelImport(prev, products, { updatePrice: false })).toEqual([]);
  });

  it("manual cột SL lạ: qty khi thiếu SL mới plan; qtyAlt/ignore đối chiếu plan theo SL chuẩn", () => {
    const noQty = grid(["Hàng hóa", "SKU", "SL chợ ZQX", "Giá gốc", "Giá khách"],
      ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000]);
    expect(buildExcelPreview(noQty, products).mappingCore.blocking).toBe(true);
    const asQty = buildExcelPreview(noQty, products, { 2: "qty" });
    expect(asQty.mappingCore.blocking).toBe(false);
    expect(asQty.rows[0].importQty).toBe(2);
    expect(planExcelImport(asQty, products, { updatePrice: false })).toHaveLength(1);
    for (const manual of ["qtyAlt", "ignore"] as const) {
      const prev = buildExcelPreview(grid([...BASE, "SL xuất ZQX"], [...BASE_ROW, 9]),
        products, { 5: manual });
      expect(prev.mappingCore.blocking).toBe(false);
      expect(prev.rows[0].importQty).toBe(2);
      expect(planExcelImport(prev, products, { updatePrice: false })[0]?.qty).toBe(6); // tồn sau nhập 4+2
    }
  });

  it.each(["SL xuất", "SL xuất kho", "SL xuất ra", "SL xuất bán", "SL thực xuất", "SL xuất dự kiến"])(
    "cột xuất %s chỉ đối chiếu qtyAlt, không làm SL nhập", (h) => {
      const c = classifyHeader(h);
      expect(c.state).toBe("recognized");
      expect(c.field).toBe("qtyAlt");
      const prev = buildExcelPreview(grid([...BASE, h], [...BASE_ROW, 9]), products);
      expect(prev.mappingCore.blocking).toBe(false);
      expect(prev.rows[0].importQty).toBe(2);
      expect(prev.mapping).toContainEqual({ field: "SL đối chiếu (không dùng)", header: h });
      expect(planExcelImport(prev, products, { updatePrice: false })[0]?.qty).toBe(6); // tồn sau nhập 4+2
    });

  it("chỉ cột SL xuất thay SL nhập: thiếu cột SL nhập, chặn chưa nhập gì", () => {
    expect(() => buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "SL xuất", "Giá gốc", "Giá khách"],
      ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000]), products))
      .toThrow(/thiếu cột|Chưa nhập gì/);
  });

  it.each([
    ["SL thực nhận", "qty"], ["SL giao hàng", "qty"], ["SL đặt hàng", "qty"],
    ["SL đề xuất", "qty"], ["SL xuất giao", "qty"], ["SL đã xuất kho giao", "qty"],
    ["SL nhập kho", "qty"], ["Số lượng nhận hàng", "qty"], ["Qty received", "qty"],
    ["Warehouse in", "qty"], ["Warehouse out", "qtyAlt"], ["Hàng về", "qty"],
    ["SL trả nhà cung cấp", "qtyAlt"], ["SL giao khách", "qtyAlt"],
    ["SL báo giá", "qty"], ["SL theo hóa đơn", "qty"], ["SL kiểm đếm", "qty"],
    ["SL chênh lệch", "qtyAlt"], ["Goods dispatched", "qtyAlt"], ["Rời khỏi kho", "qtyAlt"],
    ["Đi khỏi kho", "qtyAlt"], ["Về tới kho", "qty"], ["Hàng thực đến", "qty"],
    ["Pre-order qty", "qty"], ["Received into stock", "qty"], ["Selling units", "qty"],
    ["SL dự nhập", "qty"], ["Xuất đi", "qtyAlt"], ["Goods delivered qty", "qty"],
  ])("SL cấu trúc thuần %s giữ recognized %s luật cũ", (h, field) => {
    const c = classifyHeader(h);
    expect(c.state).toBe("recognized");
    expect(c.field).toBe(field);
  });

  it("SL xuất giao thắng SL đặt; SL đề xuất thua SL giao (luật cũ giữ)", () => {
    const giao = buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "SL đặt hàng", "SL xuất giao", "Giá gốc", "Giá khách"],
      ["Pin iPhone XS", "PIN-IPXS", 5, 2, 210000, 450000]), products);
    expect(giao.rows[0].importQty).toBe(2);
    const deXuat = buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "SL đề xuất", "SL giao hàng", "Giá gốc", "Giá khách"],
      ["Pin iPhone XS", "PIN-IPXS", 5, 2, 210000, 450000]), products);
    expect(deXuat.rows[0].importQty).toBe(2);
  });
});

describe("vòng59 họ2: catalog trùng SKU/IMEI không duy nhất chặn mọi đường", () => {
  const dupCatalog = [
    product({ id: "a", sku: "PK-DUP", name: "Dây Dup", cost: 10000, price: 20000, qty: 1 }),
    product({ id: "b", sku: "PK-DUP", name: "Dây Khác", cost: 11000, price: 21000, qty: 9 }),
  ];
  const dupDataset: StoreDataset = {
    rev: 1, storeId: "clone", storeName: "Clone",
    bank: { bin: "", account: "", name: "" },
    products: dupCatalog, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const admin: RobotContext = { dataset: dupDataset, isAdmin: true, period: { year: 2027, month: 1 } };
  const sales: RobotContext = { dataset: dupDataset, isAdmin: false, period: { year: 2027, month: 1 } };

  it("validator/form: trùng SKU đỏ không duy nhất kể cả existingId món đầu", () => {
    for (const input of [
      { name: "Dây Dup", sku: "PK-DUP", kind: "phu_kien" as const, importQty: 2, cost: 10000, price: 20000 },
      { name: "Dây Dup", sku: "PK-DUP", kind: "phu_kien" as const, existingId: "a", importQty: 2, cost: 10000, price: 20000 },
      { name: "Dây Dup", sku: "PK DUP", kind: "phu_kien" as const, importQty: 2, cost: 10000, price: 20000 },
      { name: "Dây Dup", sku: "", kind: "phu_kien" as const, existingId: "a", importQty: 2, cost: 10000, price: 20000 },
    ]) {
      const v = validateImportRow(input, dupCatalog);
      expect(v.checkStatus).toBe("red");
      expect(v.errors.join(" ")).toMatch(/không duy nhất/);
    }
  });

  it("Excel trùng SKU catalog: dòng đỏ, plan rỗng, không cộng món đầu", () => {
    const prev = buildExcelPreview(grid(BASE, ["Dây Dup", "PK-DUP", 2, 10000, 20000]), dupCatalog);
    expect(prev.rows[0].checkStatus).toBe("red");
    expect(prev.rows[0].errors.join(" ")).toMatch(/không duy nhất/);
    expect(planExcelImport(prev, dupCatalog, { updatePrice: false })).toEqual([]);
    expect(dupCatalog.map((p) => p.qty)).toEqual([1, 9]);
  });

  it("SKU khớp SKU món này + IMEI món khác: đỏ không duy nhất", () => {
    const cross = [
      product({ id: "a", sku: "353456789012345", name: "Máy A", kind: "may_iphone", qty: 1 }),
      product({ id: "b", sku: "DT-B", name: "Máy B", kind: "may_iphone", imei: "353456789012345", qty: 1 }),
    ];
    const v = validateImportRow(
      { name: "Máy A", sku: "353456789012345", kind: "may_iphone", importQty: 1, cost: 8000000, price: 9500000 },
      cross);
    expect(v.checkStatus).toBe("red");
    expect(v.errors.join(" ")).toMatch(/không duy nhất/);
  });

  it("câu lệnh mã trùng SKU: chặn hỏi rõ, không ok, SALES không lộ vốn", () => {
    const r = parseRobotCommand("Nhập kho 2 dây Dup mã PK-DUP, vốn 10k", admin);
    expect(r.ok).toBe(false);
    expect(`${r.answer} ${r.warnings.join(" ")}`).toMatch(/không duy nhất|ứng viên/);
    const s = parseRobotCommand("Nhập kho 2 dây Dup mã PK-DUP, vốn 10k", sales);
    expect(s.ok).toBe(false);
    expect(s.draft).toBeNull();
    expect(s.answer).not.toContain("10.000");
  });

  it("SKU duy nhất vẫn xanh/vàng như cũ, thiếu Giá khách vàng đúng câu", () => {
    const v = validateImportRow(
      { name: "Pin iPhone XS", sku: "PIN-IPXS", kind: "pin", importQty: 2, cost: 210000, price: null },
      products);
    expect(v.checkStatus).toBe("yellow");
    expect(v.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(v.price).toBe(450000);
  });
});

describe("vòng59 phương án A: cột giá có mặt unknown/ambiguous đỏ chặn, thiếu cột thật lấy giá cũ", () => {
  const XS_ROW: (string | number)[] = ["Pin iPhone XS", "PIN-IPXS", 2];
  it("file thật sự thiếu cột Giá gốc + SKU đã có -> lấy giá hiện tại, valid, plan (luật cũ giữ)", () => {
    const prev = buildExcelPreview(
      grid(["Hàng hóa", "SKU", "Số lượng", "Giá khách"], [...XS_ROW, 450000]), products);
    expect(prev.mappingCore.blocking).toBe(false);
    expect(prev.rows[0].status).toBe("valid");
    expect(prev.rows[0].cost).toBe(200000);
    expect(prev.rows[0].costFromExisting).toBe(true);
    expect(prev.rows[0].info.join(" ")).toContain("file thiếu giá gốc — đã lấy giá gốc hiện tại");
    expect(planExcelImport(prev, products, { updatePrice: false })[0])
      .toMatchObject({ qty: 6, cost: 200000, price: 450000 });
  });

  it("file thật sự thiếu cột Giá khách + SKU đã có -> vàng giữ giá cũ, valid, plan", () => {
    const prev = buildExcelPreview(
      grid(["Hàng hóa", "SKU", "Số lượng", "Giá gốc"], [...XS_ROW, 210000]), products);
    expect(prev.rows[0].status).toBe("valid");
    expect(prev.rows[0].price).toBe(450000);
    expect(prev.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(prev, products, { updatePrice: false })).toHaveLength(1);
  });

  it.each([
    "Giá bãi điều vận", "Giá chợ ven rạch", "Dispatch terminal price",
    "Riverbank market price", "Giá Tuấn Anh", "Cost ZQX", "Tiền bãi ZQX",
  ])("cột giá gốc lạ %j có mặt unknown -> dòng đỏ, cost null, không info lấy giá cũ, plan []", (h) => {
    const prev = buildExcelPreview(
      grid(["Hàng hóa", "SKU", "Số lượng", h, "Giá khách"], [...XS_ROW, 210000, 450000]), products);
    expect(prev.mappingCore.blocking).toBe(true);
    expect(prev.rows[0].status).toBe("error");
    expect(prev.rows[0].checkStatus).toBe("red");
    expect(prev.rows[0].cost).toBeNull();
    expect(prev.rows[0].costFromExisting).toBe(false);
    expect(prev.rows[0].errors.join(" ")).toContain("cột giá chưa nhận diện — anh ánh xạ thủ công");
    expect(prev.rows[0].info.join(" ")).not.toContain("file thiếu giá gốc");
    expect(planExcelImport(prev, products, { updatePrice: true })).toEqual([]);
  });

  it("cột Giá mơ hồ (ambiguous) -> dòng đỏ không lấy giá cũ; manual cost mới plan đúng", () => {
    const g = grid(["Hàng hóa", "SKU", "Số lượng", "Giá", "Giá khách"],
      [...XS_ROW, 210000, 450000]);
    const prev = buildExcelPreview(g, products);
    expect(prev.mappingCore.state).toBe("ambiguous");
    expect(prev.rows[0].status).toBe("error");
    expect(prev.rows[0].cost).toBeNull();
    expect(prev.rows[0].info.join(" ")).not.toContain("file thiếu giá gốc");
    expect(planExcelImport(prev, products, { updatePrice: true })).toEqual([]);
    const after = buildExcelPreview(g, products, { 3: "cost" });
    expect(after.rows[0].status).toBe("valid");
    expect(planExcelImport(after, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 6, cost: 210000, price: 450000 });
  });

  it("chỉ cột giá khách lạ unknown (Giá gốc rõ) -> vàng thiếu giá khách + blocking hỏi ánh xạ, plan []", () => {
    const prev = buildExcelPreview(
      grid(["Hàng hóa", "SKU", "Số lượng", "Giá gốc", "Giá chợ ven rạch"],
        [...XS_ROW, 210000, 450000]), products);
    expect(prev.mappingCore.blocking).toBe(true);
    expect(prev.rows[0].status).toBe("valid");
    expect(prev.rows[0].checkStatus).toBe("yellow");
    expect(prev.rows[0].price).toBe(450000);
    expect(prev.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(prev, products, { updatePrice: true })).toEqual([]);
  });

  it("hai cột Giá gốc trùng trường -> dòng đỏ không lấy giá cũ, plan []", () => {
    const prev = buildExcelPreview(
      grid(["Hàng hóa", "SKU", "Số lượng", "Giá gốc", "Giá đầu vào", "Giá khách"],
        [...XS_ROW, 210000, 205000, 450000]), products);
    expect(prev.mappingCore.blocking).toBe(true);
    expect(prev.rows[0].status).toBe("error");
    expect(prev.rows[0].cost).toBeNull();
    expect(prev.rows[0].info.join(" ")).not.toContain("file thiếu giá gốc");
    expect(planExcelImport(prev, products, { updatePrice: true })).toEqual([]);
  });

  it("đủ Giá gốc/Giá khách recognized + cột giá lạ thừa -> blocking hỏi ánh xạ, dòng valid giá rõ, plan []", () => {
    const prev = buildExcelPreview(grid([...BASE, "Giá chợ ZQX"], [...BASE_ROW, 999000]), products);
    expect(prev.mappingCore.blocking).toBe(true);
    expect(prev.rows[0].status).toBe("valid");
    expect(prev.rows[0].cost).toBe(210000);
    expect(prev.rows[0].price).toBe(450000);
    expect(planExcelImport(prev, products, { updatePrice: true })).toEqual([]);
    const ignored = buildExcelPreview(grid([...BASE, "Giá chợ ZQX"], [...BASE_ROW, 999000]),
      products, { 5: "ignore" });
    expect(planExcelImport(ignored, products, { updatePrice: true })[0])
      .toMatchObject({ cost: 210000, price: 450000 });
  });

  it("manual ignore cột giá gốc lạ -> anh chọn bỏ qua, lấy giá hiện tại valid plan", () => {
    const g = grid(["Hàng hóa", "SKU", "Số lượng", "Giá bãi điều vận", "Giá khách"],
      [...XS_ROW, 210000, 450000]);
    const prev = buildExcelPreview(g, products, { 3: "ignore" });
    expect(prev.mappingCore.blocking).toBe(false);
    expect(prev.rows[0].status).toBe("valid");
    expect(prev.rows[0].cost).toBe(200000);
    expect(planExcelImport(prev, products, { updatePrice: false })).toHaveLength(1);
  });

  it("cột lạ không dấu hiệu giá + thiếu cột Giá gốc thật -> lấy giá cũ, blocking hỏi ánh xạ cột lạ", () => {
    const prev = buildExcelPreview(
      grid(["Hàng hóa", "SKU", "Số lượng", "Chợ ven rạch", "Giá khách"],
        [...XS_ROW, "Tuấn Anh", 450000]), products);
    expect(prev.mappingCore.blocking).toBe(true);
    expect(prev.rows[0].status).toBe("valid");
    expect(prev.rows[0].cost).toBe(200000);
    expect(prev.rows[0].info.join(" ")).toContain("file thiếu giá gốc — đã lấy giá gốc hiện tại");
    expect(planExcelImport(prev, products, { updatePrice: false })).toEqual([]);
  });
});
