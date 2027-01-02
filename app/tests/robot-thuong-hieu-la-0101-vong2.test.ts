// Hồi quy checker NO-GO vòng 2 (01/01/2027): thương hiệu lạ ngoài
// whitelist 7 thương hiệu quen (BrandLaXYZ/Baseus/Anker/Vtehc gõ
// sai) chen giữa loại linh kiện + model mà catalog có ứng viên
// cùng loại+model thì hỏi chọn ứng viên/món mới — nhập kho không
// lặng sinh SKU, phiếu không lặng khớp trong kho bỏ qua thương
// hiệu. Luật theo cấu trúc câu, áp mọi loại linh kiện/hãng/model;
// món mang đúng thương hiệu thì khớp món đó; không ứng viên thì
// món mới/ngoài kho như cũ. Linh kiện ghép cảm biến vân tay siêu
// âm là một dòng.
import { describe, expect, it } from "vitest";
import { parseRobotCommand, resolveRobotTicketTemplatePart, type RobotContext } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { validateImportRow } from "../lib/import-validator";
import type { Product, StoreDataset } from "../shared/money-engine";

const product = (over: Partial<Product>): Product => ({
  id: "p_x", sku: "SKU-X", name: "Món", kind: "linh_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1,
  ...over,
});
const mkDataset = (products: Product[]): StoreDataset => ({
  rev: 1, storeId: "clone", storeName: "Clone",
  bank: { bin: "", account: "", name: "" },
  products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
});
const parseWith = (products: Product[], cmd: string, isAdmin = true) =>
  parseRobotCommand(cmd, { dataset: mkDataset(products), isAdmin, period: { year: 2027, month: 1 } } as RobotContext) as any;

// Mọi loại linh kiện × model xoay vòng iPhone/Samsung/Vivo: ứng
// viên trần cùng loại+model trong kho, câu ghi thương hiệu lạ.
const TYPES: Array<[string, string, Product["kind"]]> = [
  ["pin", "iPhone XS", "pin"], ["màn hình", "iPhone 12", "linh_kien"],
  ["camera sau", "iPhone 12", "linh_kien"], ["camera trước", "Samsung A54", "linh_kien"],
  ["chân sạc", "iPhone 12", "linh_kien"], ["loa trong", "iPhone 11", "linh_kien"],
  ["loa ngoài", "Vivo X100", "linh_kien"], ["mic", "iPhone 14", "linh_kien"],
  ["kính lưng", "iPhone 13", "linh_kien"], ["vỏ máy", "Samsung A54", "linh_kien"],
  ["ron", "iPhone 12", "linh_kien"], ["rung", "iPhone 12", "linh_kien"],
  ["khay sim", "Vivo X100", "linh_kien"], ["cảm biến", "Xiaomi 13", "linh_kien"],
  ["vân tay", "Samsung A54", "linh_kien"], ["nút nguồn", "Vivo X100", "linh_kien"],
  ["face id", "iPhone 12", "linh_kien"], ["keo dán", "iPhone 13", "linh_kien"],
  ["khung viền", "iPhone 12", "linh_kien"], ["wifi", "iPhone 12", "linh_kien"],
  ["main", "iPhone 12", "linh_kien"], ["cảm biến vân tay", "Vivo X100", "linh_kien"],
];
const BRANDS_LA = ["BrandLaXYZ", "Baseus", "Anker", "Vtehc", "ThuongHieuMoi2027"];

describe("thương hiệu lạ × mọi loại linh kiện: nhập kho hỏi ứng viên, phiếu chưa chọn nguồn", () => {
  it.each(TYPES)("nhập kho %s thương hiệu lạ %s: không lặng SKU tự sinh", (type, model, kind) => {
    const sku = `LK-${type}-${model}`.replace(/[^A-Za-z0-9]+/g, "-").toUpperCase();
    const cand = product({
      id: sku, sku, kind,
      name: type === "pin" ? "XS" : `${type} ${model}`,
      model: type === "pin" ? "" : model,
    });
    for (const brand of BRANDS_LA) {
      const r = parseWith([cand], `nhập kho ${type} ${brand} ${model} gốc 215000`);
      expect(r.draft, `${type} ${brand} ${model} :: ${r.answer}`).toBeNull();
      expect(r.answer, `${type} ${brand} ${model}`).toContain(sku);
      expect(r.answer).toMatch(/món mới/);
    }
  });

  it.each(TYPES)("phiếu thay %s thương hiệu lạ %s: không lặng khớp trong kho", (type, model, kind) => {
    const sku = `LK-${type}-${model}`.replace(/[^A-Za-z0-9]+/g, "-").toUpperCase();
    const cand = product({
      id: sku, sku, kind,
      name: type === "pin" ? "XS" : `${type} ${model}`,
      model: type === "pin" ? "" : model,
    });
    for (const brand of BRANDS_LA) {
      const r = parseWith([cand],
        `tạo phiếu thay ${type} ${brand} ${model} cho anh Hùng gốc 215000 khách 450000`);
      const part = r.draft?.ticket?.parts?.[0];
      expect(part?.where, `${type} ${brand} ${model} :: ${r.answer}`).toBe("chờ khớp mã kho");
      expect(r.warnings.join(" "), `${type} ${brand} ${model}`).toContain(sku);
      const dup = r.warnings.filter((w: string, i: number) => r.warnings.indexOf(w) !== i);
      expect(dup).toEqual([]);
    }
  });
});

describe("món mang đúng thương hiệu / không ứng viên / xác nhận rõ", () => {
  const pinXs = product({ id: "pin-xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 400000, qty: 2 });
  const pinBaseus = product({
    id: "pin-baseus-xs", sku: "PIN-IPXS-BASEUS", name: "Pin Baseus XS", kind: "pin",
    brand: "Baseus", cost: 230000, price: 460000, qty: 4,
  });

  it("kho có đúng món thương hiệu lạ: nhập kho + phiếu khớp SKU đó", () => {
    const imp = parseWith([pinXs, pinBaseus], "nhập kho pin Baseus XS gốc 215000");
    expect(imp.draft?.sku, imp.answer).toBe("PIN-IPXS-BASEUS");
    const tkt = parseWith([pinXs, pinBaseus],
      "tạo phiếu thay pin Baseus iPhone XS cho anh Hùng gốc 215000 khách 450000");
    const part = tkt.draft?.ticket?.parts?.[0];
    expect(part?.where, tkt.answer).toBe("trong kho");
    expect(part?.sku).toBe("PIN-IPXS-BASEUS");
  });

  it("không ứng viên: thương hiệu mới vẫn nhập/nháp được, cảnh báo một lần, thiếu Giá khách vàng", () => {
    const imp = parseWith([pinXs], "nhập kho pin BrandLaXYZ iPhone 17 Pro Max gốc 420000");
    expect(imp.ok, imp.answer).toBe(true);
    expect(imp.draft?.qty).toBe(1);
    const dup = imp.warnings.filter((w: string, i: number) => imp.warnings.indexOf(w) !== i);
    expect(dup).toEqual([]);
    expect([...new Set<string>(imp.warnings)].filter((w) => w.includes("Thiếu giá khách"))).toHaveLength(1);
    const tkt = parseWith([pinXs],
      "tạo phiếu thay pin BrandLaXYZ iPhone 17 Pro Max cho anh Hùng gốc 420000 khách 850000");
    expect(tkt.draft?.ticket?.parts?.[0]?.where, tkt.answer).toBe("ngoài kho");
  });

  it("xác nhận rõ món mới / ngoài kho: không hỏi lại", () => {
    const imp = parseWith([pinXs], "nhập kho pin BrandLaXYZ XS món mới gốc 215000");
    expect(imp.ok, imp.answer).toBe(true);
    expect(imp.draft?.sku ?? "").toBe("");
    const impSku = parseWith([pinXs], "nhập kho pin BrandLaXYZ XS mã PIN-IPXS gốc 215000");
    expect(impSku.draft?.sku, impSku.answer).toBe("PIN-IPXS");
    const tkt = parseWith([pinXs],
      "tạo phiếu thay pin BrandLaXYZ iPhone XS ngoài kho cho anh Hùng gốc 215000 khách 450000");
    expect(tkt.draft?.ticket?.parts?.[0]?.where, tkt.answer).toBe("ngoài kho");
  });

  it("mẫu phiếu/tab Phiếu: tên ghi thương hiệu lạ không tự khớp món trần", () => {
    const ds = mkDataset([pinXs]);
    expect(resolveRobotTicketTemplatePart(ds,
      { device: "iPhone XS", name: "Pin BrandLaXYZ iPhone XS" })).toBeNull();
    const tpl = [
      "THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: iPhone XS", "",
      "Linh kiện 1", "Tên linh kiện: Pin BrandLaXYZ iPhone XS", "Yêu cầu thay: Thay pin",
      "Nguồn:", "Mã kho:", "Giá gốc: 215000", "Giá khách: 450000",
    ].join("\n");
    const r = parseWith([pinXs], tpl);
    expect(r.draft?.ticket?.parts?.[0]?.where, r.answer).toBe("chờ khớp mã kho");
    expect(r.warnings.join(" ")).toContain("PIN-IPXS");
  });

  it("Excel + form Kho cùng luật: token lạ + ứng viên chưa ghi SKU thì đỏ hỏi ứng viên, ghi SKU mới mới nhập", () => {
    const mh12 = product({ id: "mh-12", sku: "MH-IP12", name: "Màn 12", cost: 900000, price: 1500000, qty: 2 });
    const grid = [
      ["Hàng hóa", "Nhóm", "IMEI/SKU", "SL nhập", "Giá gốc"],
      ["Pin BrandLaXYZ XS", "Pin", "", 1, 215000],
      ["Màn hình Baseus iPhone 12", "Linh kiện", "", 1, 800000],
      ["Pin BrandLaXYZ XS", "Pin", "PIN-IPXS-BRANDLA", 1, 215000],
    ];
    const prev: any = buildExcelPreview(grid as any, [pinXs, mh12]);
    expect(prev.rows[0].checkStatus).toBe("red");
    expect(prev.rows[0].errors.join(" ")).toContain("PIN-IPXS");
    expect(prev.rows[1].checkStatus).toBe("red");
    expect(prev.rows[1].errors.join(" ")).toContain("MH-IP12");
    expect(prev.rows[2].checkStatus).not.toBe("red");
    expect(planExcelImport(prev, [pinXs, mh12], { updatePrice: false })).toHaveLength(1);
    const form = validateImportRow(
      { name: "Pin Anker XS", kind: "pin", sku: "", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true },
      [pinXs]);
    expect(form.checkStatus).toBe("red");
    expect(form.errors.join(" ")).toContain("PIN-IPXS");
    const formNew = validateImportRow(
      { name: "Pin Anker iPhone 17 Pro Max", kind: "pin", sku: "", importQty: 1, cost: 420000, price: null, skuAutoGenerate: true },
      [pinXs]);
    expect(formNew.checkStatus).not.toBe("red");
  });

  it("cảm biến vân tay siêu âm: một dòng cả vắng mặt lẫn trong kho", () => {
    const absent = parseWith([], "tạo phiếu thay cảm biến vân tay siêu âm Vivo X100 cho anh Hùng gốc 200000 khách 450000");
    expect(absent.draft?.ticket?.parts, absent.answer).toHaveLength(1);
    expect(absent.draft.ticket.parts[0].where).toBe("ngoài kho");
    const cand = product({
      id: "cbvt-x100", sku: "CBVT-VIVOX100", name: "Cảm biến vân tay siêu âm Vivo X100",
      model: "Vivo X100", cost: 180000, price: 450000, qty: 2,
    });
    const inStock = parseWith([cand], "tạo phiếu thay cảm biến vân tay siêu âm Vivo X100 cho anh Hùng gốc 200000 khách 450000");
    expect(inStock.draft?.ticket?.parts, inStock.answer).toHaveLength(1);
    expect(inStock.draft.ticket.parts[0].where).toBe("trong kho");
    expect(inStock.draft.ticket.parts[0].sku).toBe("CBVT-VIVOX100");
  });
});
