// Hồi quy vòng sửa 2 NO-GO THAY THẾ HTML (02/01/2027): họ 1 thương
// hiệu có SKU riêng ngoài danh sách cứng (đối chiếu catalog thật),
// họ 2 loại cụ thể không gộp generic, họ 3 SL mơ hồ trước/sau tên
// món nhất quán Excel/form, họ 4 Excel/form tên lệch SKU đỏ.
// Implementation HTML duy nhất, không parser cũ/whitelist brand.
import { describe, expect, it } from "vitest";
import {
  parseRobotCommand, resolveRobotTicketTemplatePart, type RobotContext,
} from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { ambiguousQuantityPhrase, validateImportRow } from "../lib/import-validator";
import type { Product, StoreDataset } from "../shared/money-engine";

const product = (o: Partial<Product>): Product => ({
  id: "x", sku: "X", name: "M", kind: "linh_kien", model: "iPhone 12", brand: "",
  color: "", imei: "", cost: 100000, price: 200000, qty: 2, status: "trong_kho",
  rev: 1, createdAt: 1, ...o,
});
const dsOf = (products: Product[]): StoreDataset => ({
  rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" },
  products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
});
const ctxOf = (products: Product[], isAdmin = true): RobotContext =>
  ({ dataset: dsOf(products), isAdmin, period: { year: 2027, month: 1 } });

const stock: Product[] = [
  product({ id: "pin-xs", sku: "PIN-IPXS", name: "Pin iPhone XS", kind: "pin", model: "iPhone XS", cost: 200000, price: 400000 }),
  product({ id: "pin-deji", sku: "PIN-IPXS-DEJI", name: "Pin Deji iPhone XS", kind: "pin", model: "iPhone XS", brand: "Deji", cost: 180000, price: 350000, qty: 5 }),
  product({ id: "pin-pisen", sku: "PIN-IPXS-PISEN", name: "Pin Pisen iPhone XS", kind: "pin", model: "iPhone XS", brand: "Pisen", cost: 230000, price: 450000, qty: 3 }),
  product({ id: "man12", sku: "MH-IP12", name: "Màn hình iPhone 12", cost: 900000, price: 1500000 }),
  product({ id: "man12gx", sku: "MH-IP12-GX", name: "Màn hình GX iPhone 12", brand: "GX", cost: 700000, price: 1200000, qty: 4 }),
  product({ id: "cam-sau", sku: "CAMSAU-IP12", name: "Camera sau iPhone 12" }),
  product({ id: "cam-truoc", sku: "CAMTRUOC-IP12", name: "Camera trước iPhone 12", cost: 150000, price: 300000 }),
  product({ id: "ic-nguon", sku: "ICNGUON-A55", name: "IC nguồn Samsung Galaxy A55", model: "Samsung Galaxy A55" }),
  product({ id: "cap", sku: "CAP-01", name: "Dây sạc Type-C", kind: "phu_kien", model: "", cost: 60000, price: 150000, qty: 10 }),
];
const admin = ctxOf(stock);
const part = (cmd: string, ctx = admin) => {
  const r = parseRobotCommand(cmd, ctx);
  if (r.draft?.type !== "ticket") throw new Error(cmd + " => " + r.answer);
  return r.draft.ticket.parts[0];
};
const imp = (cmd: string, ctx = admin) => {
  const r = parseRobotCommand(cmd, ctx);
  if (r.draft?.type !== "import") throw new Error(cmd + " => " + r.answer);
  return r.draft;
};

describe("họ 1 — thương hiệu đối chiếu catalog thật, không whitelist", () => {
  it("phiếu/nhập/mẫu phiếu Deji + GX khớp SKU hãng; trần/Vtech giữ trần; SALES đúng SKU không lộ giá gốc", () => {
    expect(part("tạo phiếu iPhone XS thay pin Deji").sku).toBe("PIN-IPXS-DEJI");
    expect(part("tạo phiếu iPhone XS thay pin Deji").sale).toBe(350000);
    expect(imp("Nhập kho 2 pin Deji iPhone XS vốn 175k").sku).toBe("PIN-IPXS-DEJI");
    expect(part("tạo phiếu iPhone 12 thay màn hình GX").sku).toBe("MH-IP12-GX");
    expect(imp("Nhập kho 2 màn hình GX iPhone 12 vốn 690k").sku).toBe("MH-IP12-GX");
    expect(part("tạo phiếu iPhone XS thay pin").sku).toBe("PIN-IPXS");
    expect(part("tạo phiếu iPhone XS thay pin Vtech").sku).toBe("PIN-IPXS");
    expect(imp("Nhập kho 2 pin Vtech iPhone XS vốn 210k").sku).toBe("PIN-IPXS");
    const tpl = resolveRobotTicketTemplatePart(dsOf(stock),
      { device: "iPhone XS", name: "Pin Deji", request: "thay pin Deji" });
    expect(tpl?.product.sku).toBe("PIN-IPXS-DEJI");
    const sales = parseRobotCommand("tạo phiếu iPhone XS thay pin Deji", ctxOf(stock, false));
    expect(JSON.stringify(sales)).toContain("PIN-IPXS-DEJI");
    expect(JSON.stringify(sales)).not.toContain("180000");
  });

  it("brand catalog bất kỳ × model: SKU hãng thắng trần cả phiếu + nhập", () => {
    for (const [brand, model] of [["DLC", "iPhone 12"], ["Baseus", "Samsung Galaxy A55"], ["Zalqora", "Vivo X43"]] as const) {
      const products = [
        product({ id: "bare", sku: "PIN-BARE", name: `Pin ${model}`, kind: "pin", model, price: 400000 }),
        product({ id: "br", sku: `PIN-${brand.toUpperCase()}`, name: `Pin ${brand} ${model}`, kind: "pin", model, brand, price: 350000 }),
      ];
      const ctx = ctxOf(products);
      expect(part(`tạo phiếu ${model} thay pin ${brand}`, ctx).sku, brand).toBe(`PIN-${brand.toUpperCase()}`);
      expect(imp(`Nhập kho 2 pin ${brand} ${model} vốn 175k`, ctx).sku, brand).toBe(`PIN-${brand.toUpperCase()}`);
    }
  });

  it("nhập mã explicit lệch hãng có SKU riêng → đỏ, không cộng tồn trần", () => {
    const r = parseRobotCommand("Nhập kho 2 pin Deji iPhone XS mã PIN-IPXS vốn 175k", admin);
    expect(r.ok).toBe(false);
    expect(r.answer).toContain("PIN-IPXS-DEJI");
  });
});

describe("họ 2 — loại cụ thể thắng generic, vắng mặt giữ đúng tên", () => {
  const TYPES = [
    "ic wifi", "ic âm thanh", "ic sạc", "ic cảm ứng", "kính camera sau",
    "cụm camera sau", "camera tele", "camera góc rộng", "ống kính camera",
    "loa thoại", "loa chuông", "cụm loa", "anten wifi", "dây anten",
    "cảm biến ánh sáng", "cảm biến tiệm cận", "đèn pin", "board sạc",
    "khung máy", "viền máy", "cáp nguồn", "ic sóng", "camera chính",
    "cảm biến gia tốc",
  ];
  it("phiếu vắng mặt mọi loại cụ thể × model: Ngoài kho đúng tên + giá tay", () => {
    for (const model of ["Samsung A55", "iPhone 12", "Vivo X43"]) {
      for (const t of TYPES) {
        const p = part(`tạo phiếu ${model} thay ${t} gốc 100k khách 250k`, ctxOf([]));
        expect(p.status, `${t} ${model}`).toContain("Ngoài kho · Chờ mua linh kiện");
        expect(p.name.toLowerCase(), `${t} ${model}`).toContain(t);
        expect(p.sale, `${t} ${model}`).toBe(250000);
      }
    }
  });

  it("kho có generic thì loại cụ thể không lặng khớp SKU generic; nhập vắng đúng tên/nhóm", () => {
    expect(part("tạo phiếu iPhone 12 thay kính camera sau gốc 50k khách 150k").sku).not.toBe("CAMSAU-IP12");
    expect(part("tạo phiếu Samsung A55 thay ic wifi gốc 100k khách 250k").sku).not.toBe("ICNGUON-A55");
    for (const t of TYPES) {
      const d = imp(`Nhập kho 2 ${t} Samsung A55 vốn 90k`, ctxOf([]));
      expect(d.kind, t).toBe("linh_kien");
      expect(d.name.toLowerCase(), t).toContain(t);
    }
    // board sạc/khung máy không model vẫn linh kiện, không điện thoại thiếu IMEI
    for (const t of ["board sạc", "khung máy", "đèn pin", "ic wifi"]) {
      const d = imp(`Nhập kho 2 ${t} vốn 90k`, ctxOf([]));
      expect(d.kind, t).toBe("linh_kien");
      expect(d.name.toLowerCase(), t).toContain(t);
    }
  });
});

describe("họ 3 — SL mơ hồ chặn trước/sau tên món, nhất quán Excel/form", () => {
  const BEFORE = [
    "tầm 2", "chừng 2", "cỡ 2", "gần 2", "hơn 2", "trên 2", "dưới 2",
    "ít nhất 2", "tối đa 2", "2 hoặc 3", "2 hay 3", "2/3", "2+3",
    "vài chục", "mấy chục", "tầm hai", "2 tá", "2 chục", "1 lố",
    "nửa tá", "hai ba", "khoảng 2", "vài", "2-3", "~2", "ba", "hai tá",
  ];
  const AFTER = ["ba cái", "hai tá", "tầm 2 cái", "2 hoặc 3 cái", "2 tá", "hơn 2 cái", "hai ba cái", "nửa tá"];
  it("nhập/phiếu/bán mọi dạng đều chặn hỏi rõ, draft null", () => {
    for (const f of BEFORE) {
      for (const cmd of [`Nhập kho ${f} pin iPhone XS vốn 210k`,
        `tạo phiếu iPhone XS thay ${f} pin`, `bán ${f} dây sạc`]) {
        const r = parseRobotCommand(cmd, admin);
        expect(r.ok, cmd + " => " + r.answer).toBe(false);
        expect(r.draft, cmd).toBeNull();
      }
    }
    for (const f of AFTER) {
      for (const cmd of [`Nhập kho pin iPhone XS ${f} vốn 210k`,
        `tạo phiếu iPhone XS thay pin ${f}`, `bán dây sạc ${f}`]) {
        const r = parseRobotCommand(cmd, admin);
        expect(r.ok, cmd + " => " + r.answer).toBe(false);
        expect(r.draft, cmd).toBeNull();
      }
    }
  });

  it("Excel ô SL mơ hồ mọi dạng đỏ; SL nguyên/model/giá/ngày hẹn không chặn oan", () => {
    const hdr = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const q of [...BEFORE, ...AFTER]) {
      const pv = buildExcelPreview(
        [hdr, ["Pin iPhone XS", "Pin", "PIN-IPXS", q, 200000, 400000]] as never, stock);
      expect(pv.rows[0].checkStatus, `Excel ${q}`).toBe("red");
      expect(planExcelImport(pv, stock, { updatePrice: true }), `Excel ${q}`).toEqual([]);
    }
    expect(imp("Nhập kho 2 pin iPhone XS vốn 210k").qty).toBe(2);
    expect(part("tạo phiếu iPhone XS thay 2 pin").qty).toBe(2);
    expect(ambiguousQuantityPhrase("Nhập kho 2 pin iPhone 13 Pro Max vốn 210k")).toBeNull();
    expect(ambiguousQuantityPhrase("Nhập thêm vào kho 5 dây sạc Type-C, vốn 35k một dây, giá bán 89k")).toBeNull();
    expect(ambiguousQuantityPhrase("tạo phiếu iPhone XS thay pin hẹn trả 2/3")).toBeNull();
    expect(ambiguousQuantityPhrase("tạo phiếu iPhone XS pin trên 85% thay pin")).toBeNull();
    expect(ambiguousQuantityPhrase("bán dây sạc giá tầm 150k")).toBeNull();
    expect(ambiguousQuantityPhrase("tạo phiếu iPhone 12 thay camera sau")).toBeNull();
  });
});

describe("họ 4 — Excel/form tên lệch loại/thương hiệu so với SKU đỏ chặn plan", () => {
  const hdr = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
  it("Deji/camera trước/ic wifi/GX lệch SKU đỏ; đúng tên xanh/vàng; Vtech chưa SKU riêng vàng", () => {
    for (const row of [
      ["Pin Deji iPhone XS", "Pin", "PIN-IPXS", 2, 175000, 350000],
      ["Camera trước iPhone 12", "Linh kiện", "CAMSAU-IP12", 2, 150000, 300000],
      ["IC wifi Samsung Galaxy A55", "Linh kiện", "ICNGUON-A55", 2, 90000, 200000],
      ["Màn hình GX iPhone 12", "Linh kiện", "MH-IP12", 2, 690000, 1200000],
      ["Pin Pisen iPhone XS", "Pin", "PIN-IPXS-DEJI", 2, 230000, 450000],
    ]) {
      const pv = buildExcelPreview([hdr, row] as never, stock);
      expect(pv.rows[0].checkStatus, row.join("|")).toBe("red");
      expect(pv.rows[0].errors.join(" "), row.join("|")).toContain("không khớp tên SKU");
      expect(planExcelImport(pv, stock, { updatePrice: true }), row.join("|")).toEqual([]);
    }
    const okRow = buildExcelPreview(
      [hdr, ["Pin Deji iPhone XS", "Pin", "PIN-IPXS-DEJI", 2, 180000, 350000]] as never, stock);
    expect(okRow.rows[0].checkStatus).toBe("green");
    const yellow = buildExcelPreview(
      [hdr, ["Pin iPhone XS", "Pin", "PIN-IPXS", 2, 200000, ""]] as never, stock);
    expect(yellow.rows[0].checkStatus).toBe("yellow"); // thiếu Giá khách vàng vẫn nhập
    const vtech = buildExcelPreview(
      [hdr, ["Pin Vtech iPhone XS", "Pin", "PIN-IPXS", 2, 210000, 400000]] as never, stock);
    expect(vtech.rows[0].checkStatus).toBe("yellow"); // chưa SKU riêng: cảnh báo, không đỏ
    expect(validateImportRow(
      { name: "Pin Deji iPhone XS", kind: "pin", sku: "PIN-IPXS", importQty: 2, cost: 175000, price: 350000 },
      stock).checkStatus).toBe("red");
    expect(validateImportRow(
      { name: "Camera trước iPhone 12", kind: "linh_kien", sku: "CAMSAU-IP12", importQty: 2, cost: 150000, price: 300000 },
      stock).checkStatus).toBe("red");
  });
});

describe("đối kháng thêm cùng họ", () => {
  it("brand chỉ ở SKU / ghi sau model vẫn khớp SKU hãng", () => {
    const products = [
      product({ id: "bare", sku: "PIN-IPXS", name: "Pin iPhone XS", kind: "pin", model: "iPhone XS", price: 400000 }),
      product({ id: "deji", sku: "PIN-IPXS-DEJI", name: "Pin iPhone XS", kind: "pin", model: "iPhone XS", price: 350000 }),
    ];
    const ctx = ctxOf(products);
    expect(part("tạo phiếu iPhone XS thay pin Deji", ctx).sku).toBe("PIN-IPXS-DEJI");
    expect(part("tạo phiếu thay pin iPhone XS Deji", ctx).sku).toBe("PIN-IPXS-DEJI");
    expect(imp("Nhập kho 2 pin iPhone XS Deji vốn 175k", ctx).sku).toBe("PIN-IPXS-DEJI");
  });

  it("SL nguyên sau tên món phiếu đúng qty, không lặng 1", () => {
    expect(part("tạo phiếu iPhone XS thay pin 2 cái").qty).toBe(2);
    expect(part("tạo phiếu iPhone XS thay pin x2").qty).toBe(2);
    expect(part("tạo phiếu iPhone 12 thay camera sau 2 cái").qty).toBe(2);
  });
});
