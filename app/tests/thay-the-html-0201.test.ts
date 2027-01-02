// Thay thế toàn bộ parser Robot bằng HTML ROOTFIX-OUTSIDE
// (lệnh anh 02/01/2027): probe FAIL code cũ / PASS code mới +
// ma trận mọi model/món/hãng × câu lệnh/Excel/form Kho.
// Code cũ (lưu ở build/robot-chon-file-excel-0101/thay-the-html/
// ban-cu): pin Vtech XS bị chặn hỏi chọn/món mới, SKU PIN-XS sinh
// SKU trùng, cột Excel Đầu vào/Bán ra tự nhận diện lặng.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  appendRobotMemoryEntry, buildRobotMemoryEntry, detectModel,
  parseRobotCommand, resolveRobotTicketTemplatePart, type RobotContext,
} from "../features/ai-bot/robot-intent";
import { buildExcelPreview, parseCsvGrid, parseExcelGrid, planExcelImport, buildTemplateXlsx } from "../features/ai-bot/excel-import";
import { validateImportRow } from "../lib/import-validator";
import type { Product, StoreDataset } from "../shared/money-engine";

const product = (over: Partial<Product>): Product => ({
  id: "p_x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "",
  color: "", imei: "", cost: 100000, price: 200000, qty: 5,
  status: "trong_kho", rev: 1, createdAt: 1, ...over,
});
const IPHONE_MODELS = ["XS", "XS Max", "XR", "11", "11 Pro", "11 Pro Max", "12", "12 Pro", "12 Pro Max",
  "13", "13 Pro", "13 Pro Max", "14", "14 Pro", "14 Pro Max", "15", "15 Pro", "15 Pro Max",
  "16", "16 Pro", "16 Pro Max", "17", "17 Pro", "17 Pro Max"];
const ANDROID_MODELS: Array<[string, string]> = [
  ["Samsung Galaxy S21 FE", "samsung s21 fe"], ["Samsung Galaxy S23 Ultra", "samsung s23 ultra"],
  ["Samsung Galaxy A54", "samsung a54"], ["Vivo X43", "vivo x43"], ["Oppo Find X7", "oppo find x7"],
  ["Xiaomi 13", "xiaomi 13"], ["Redmi Note 13 Pro", "redmi note 13 pro"],
  ["Realme 11 Pro", "realme 11 pro"], ["Huawei Mate 50 Pro", "huawei mate 50 pro"],
  ["Google Pixel 8 Pro", "google pixel 8 pro"],
];
const pinProducts = IPHONE_MODELS.map((m, i) => product({
  id: `p_pin_${i}`, sku: `PIN-IP${m.replace(/\s+/g, "").toUpperCase()}`,
  name: `Pin iPhone ${m}`, kind: "pin", model: `iPhone ${m}`,
  cost: 200000 + i * 10000, price: 450000 + i * 10000, qty: 4,
}));
const dataset: StoreDataset = {
  rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" },
  products: [
    ...pinProducts,
    product({ id: "p_cap", sku: "CAP-01", name: "Dây sạc Type-C", kind: "phu_kien", cost: 60000, price: 150000, qty: 10 }),
    product({ id: "p_bo", sku: "SAC-01", name: "Bộ sạc nhanh 20W", kind: "phu_kien", cost: 120000, price: 250000, qty: 6 }),
    product({ id: "p_tai", sku: "TAI-01", name: "Tai nghe Bluetooth", kind: "phu_kien", cost: 150000, price: 320000, qty: 3 }),
    product({ id: "p_op", sku: "OP-01", name: "Ốp lưng MagSafe", kind: "phu_kien", cost: 50000, price: 120000, qty: 8 }),
    product({ id: "p_cl", sku: "CL-01", name: "Cường lực", kind: "cuong_luc", cost: 40000, price: 90000, qty: 0 }),
    product({ id: "p_sim", sku: "SIM-01", name: "SIM 4G", kind: "sim", cost: 30000, price: 80000, qty: 0 }),
    product({ id: "p_dv", sku: "DV-01", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 0 }),
    product({ id: "p_phone", sku: "DT-IP13", name: "iPhone 13 128GB", kind: "may_iphone", model: "iPhone 13", imei: "353456789012399", cost: 9000000, price: 11500000, qty: 1 }),
    product({ id: "p_man13", sku: "MAN-IP13", name: "Màn hình iPhone 13", kind: "linh_kien", model: "iPhone 13", cost: 1200000, price: 2200000, qty: 2 }),
  ],
  orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
};
const admin: RobotContext = { dataset, isAdmin: true, period: { year: 2027, month: 1 } };
const sales: RobotContext = { dataset, isAdmin: false, period: { year: 2027, month: 1 } };
const parse = (cmd: string, ctx: RobotContext = admin) => parseRobotCommand(cmd, ctx);

describe("THAY THẾ HTML — probe FAIL cũ / PASS mới", () => {
  it("pin thương hiệu mọi model iPhone: khớp SKU đã có, không sinh trùng, cảnh báo không lặp", () => {
    for (const [i, m] of IPHONE_MODELS.entries()) {
      for (const brand of ["Vtech", "Pisen", "Zin"]) {
        const r = parse(`Nhập kho 2 pin ${brand} iPhone ${m} vốn 210k`);
        expect(r.intent, `${brand} ${m}`).toBe("import");
        expect(r.ok, `${brand} ${m}: ${r.answer}`).toBe(true);
        if (r.draft?.type !== "import") throw new Error("không phải nháp nhập kho");
        expect(r.draft.sku).toBe(pinProducts[i].sku);
        expect(r.draft.existingProductId).toBe(pinProducts[i].id);
        expect(r.draft.preview.currentQty).toBe(4);
        expect(r.draft.preview.afterQty).toBe(6);
        expect(r.draft.preview.price).toBe(pinProducts[i].price);
        expect(new Set(r.warnings).size).toBe(r.warnings.length);
        expect(r.answer).toContain("Bản nháp kho");
        expect(r.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
      }
    }
  });

  it("SKU ghi khác PIN-XS vẫn vào SKU thật PIN-IPXS, không tạo trùng", () => {
    const r = parse("Nhập kho 2 pin iPhone XS, SKU PIN-XS, giá gốc 210000");
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe("PIN-IPXS");
    expect(r.warnings.join(" ")).toContain("không tạo SKU trùng");
  });

  it("thiếu Giá khách món mới: vàng vẫn nhập; thiếu Giá gốc: đỏ", () => {
    const yellow = parse("Nhập kho 2 pin iPhone 18 Pro Max vốn 400k");
    if (yellow.draft?.type !== "import") throw new Error(yellow.answer);
    expect(yellow.draft.preview.checkStatus).toBe("yellow");
    expect(yellow.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const red = parse("Nhập kho 2 pin iPhone 18 Pro Max giá khách 900k");
    if (red.draft?.type !== "import") throw new Error(red.answer);
    expect(red.draft.preview.checkStatus).toBe("red");
    expect(red.ok).toBe(false);
  });

  it("cụm chủ thể + nhãn giá lạ: unknown hỏi ánh xạ, không tạo nháp", () => {
    const r = parse("Nhập kho 10 dây X100, lấy từ chợ ven rạch Tuấn Anh, đầu vào 42k, bán ra 82k");
    expect(r.ok).toBe(false);
    expect(r.draft).toBeNull();
    expect(r.answer).toMatch(/ánh xạ|ghi rõ/);
  });

  it("phiếu linh kiện ngoài kho mọi hãng/model: Ngoài kho chờ mua, giá tay, tổng dự kiến", () => {
    for (const [model, cmdModel] of ANDROID_MODELS) {
      const r = parse(`tạo phiếu máy ${cmdModel} thay màn hình gốc 250k khách 550k`);
      if (r.draft?.type !== "ticket") throw new Error(`${model}: ${r.answer}`);
      expect(r.draft.ticket.model, model).toBe(model);
      expect(r.draft.ticket.parts[0].where).toBe("ngoài kho");
      expect(r.draft.ticket.parts[0].status).toContain("Ngoài kho · Chờ mua linh kiện");
      expect(r.draft.ticket.parts[0].cost).toBe(250000);
      expect(r.draft.ticket.parts[0].sale).toBe(550000);
      expect(r.draft.total).toBe(550000);
      expect(r.answer).toContain("tổng dự kiến");
    }
    const s21 = parse("Tạo phiếu cho anh Hùng, SĐT 0984847573, IMEI 948483838448584, Samsung s21 fe, thay màn hình gốc 860k khách 1600k");
    if (s21.draft?.type !== "ticket") throw new Error(s21.answer);
    expect(s21.draft.total).toBe(1600000);
    expect(s21.draft.ticket.parts[0].qty).toBe(1);
  });

  it("phiếu pin trong kho mọi model: giá khách từ kho; màn hình trong kho khớp SKU", () => {
    for (const [i, m] of IPHONE_MODELS.entries()) {
      const r = parse(`tạo phiếu iPhone ${m} thay pin`);
      if (r.draft?.type !== "ticket") throw new Error(`${m}: ${r.answer}`);
      expect(r.draft.ticket.parts[0].where, m).toBe("trong kho");
      expect(r.draft.ticket.parts[0].sku).toBe(pinProducts[i].sku);
      expect(r.draft.ticket.parts[0].sale).toBe(pinProducts[i].price);
    }
    const man = parse("tạo phiếu iPhone 13 thay màn hình khách 2000k");
    if (man.draft?.type !== "ticket") throw new Error(man.answer);
    expect(man.draft.ticket.parts[0].sku).toBe("MAN-IP13");
  });

  it("bán nhanh phụ kiện/cường lực/SIM/dịch vụ thu đủ, không nợ; bán máy nợ cần tên/SĐT", () => {
    const r = parse("Bán 2 dây sạc và 1 cường lực và 1 sim");
    if (r.draft?.type !== "sale-accessory") throw new Error(r.answer);
    expect(r.draft.total).toBe(2 * 150000 + 90000 + 80000);
    expect(r.answer).toContain("thu đủ 100%");
    const phone = parse("Bán iPhone 13 giá 11tr5 khách trả trước 5tr");
    if (phone.draft?.type !== "sale-phone") throw new Error(phone.answer);
    expect(phone.draft.debt).toBe(6500000);
    expect(phone.warnings.join(" ")).toContain("Ghi nợ bắt buộc tên hoặc SĐT");
  });

  it("SALES: không nhập kho, không thấy giá gốc ở hỏi giá/phiếu", () => {
    expect(parse("Nhập kho 2 pin iPhone XS vốn 210k", sales).draft).toBeNull();
    const q = parse("Hỏi giá pin iPhone XS", sales);
    expect(q.answer).not.toContain("giá gốc");
    const t = parse("tạo phiếu iPhone XS thay pin", sales);
    if (t.draft?.type !== "ticket") throw new Error(t.answer);
    expect(t.draft.ticket.parts[0].cost).toBeNull();
    expect(t.answer).not.toContain("giá gốc");
  });

  it("Excel: dòng tiêu đề trên header thật bị bỏ qua, preview 9 cột, plan cộng tồn", () => {
    const grid = [
      ["BÁO CÁO NHẬP KHO THÁNG 1"], ["Cửa hàng Tiệm Máy"],
      ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["Pin iPhone XS", "Pin", "PIN-IPXS", 2, 210000, ""],
      ["Dây sạc Type-C", "Phụ kiện", "CAP-01", 5, 60000, 150000],
    ];
    const pv = buildExcelPreview(grid, dataset.products);
    expect(pv.headerLine).toBe(3);
    expect(pv.skippedTitleLines).toHaveLength(2);
    expect(pv.mappingCore.blocking).toBe(false);
    expect(pv.rows[0].currentQty).toBe(4);
    expect(pv.rows[0].afterQty).toBe(6);
    expect(pv.rows[0].checkStatus).toBe("yellow");
    const plan = planExcelImport(pv, dataset.products, { updatePrice: false });
    expect(plan).toHaveLength(2);
    expect(plan[0].qty).toBe(6);
    expect(plan[0].price).toBe(450000);
  });

  it("Excel cột lạ Đầu vào/Bán ra: unknown chặn plan, ánh xạ thủ công mới đúng giá không đảo", () => {
    const grid = [
      ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Đầu vào", "Bán ra"],
      ["Dây X100", "Phụ kiện", "CAP-X100", 10, 42000, 82000],
    ];
    const pv = buildExcelPreview(grid, dataset.products);
    expect(pv.mappingCore.state).toBe("unknown");
    expect(pv.mappingCore.blocking).toBe(true);
    expect(planExcelImport(pv, dataset.products, { updatePrice: false })).toEqual([]);
    const mapped = buildExcelPreview(grid, dataset.products, { 4: "cost", 5: "price" });
    expect(mapped.mappingCore.blocking).toBe(false);
    expect(mapped.rows[0].cost).toBe(42000);
    expect(mapped.rows[0].price).toBe(82000);
    expect(planExcelImport(mapped, dataset.products, { updatePrice: false })).toHaveLength(1);
  });

  it("Excel mọi model pin + CSV có tiêu đề + xlsx mẫu đọc được", async () => {
    const grid: unknown[][] = [["Tiêu đề file"], ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"]];
    for (const p of pinProducts) grid.push([p.name, "Pin", p.sku, 1, p.cost, p.price]);
    const pv = buildExcelPreview(grid as never, dataset.products);
    expect(pv.rows).toHaveLength(IPHONE_MODELS.length);
    expect(pv.rows.every((r) => r.status === "valid" && r.afterQty === 5)).toBe(true);
    const csv = parseCsvGrid("Báo cáo nhập kho\nHàng hóa,Nhóm,SKU,SL nhập,Giá gốc,Giá khách\nPin iPhone XS,Pin,PIN-IPXS,2,210000,450000");
    expect(buildExcelPreview(csv, dataset.products).headerLine).toBe(2);
    const xlsxGrid = await parseExcelGrid("mau.xlsx", buildTemplateXlsx());
    expect(xlsxGrid.length).toBeGreaterThan(1);
  });

  it("form Kho validator chung: vàng thiếu giá khách, đỏ SL 0/thiếu gốc, xanh đủ", () => {
    const base = { name: "Pin iPhone XS", kind: "pin" as const, sku: "PIN-IPXS", importQty: 2, cost: 200000, price: 450000 };
    expect(validateImportRow(base, dataset.products).checkStatus).toBe("green");
    expect(validateImportRow({ ...base, sku: "PIN-MOI", price: null }, dataset.products).checkStatus).toBe("yellow");
    expect(validateImportRow({ ...base, importQty: 0 }, dataset.products).checkStatus).toBe("red");
    expect(validateImportRow({ ...base, sku: "PIN-MOI", cost: null }, dataset.products).checkStatus).toBe("red");
  });

  it("bộ nhớ không cap 12, không lưu SĐT/IMEI/passcode/tiền", () => {
    let list: ReturnType<typeof appendRobotMemoryEntry> = [];
    for (let i = 0; i < 30; i++) {
      list = appendRobotMemoryEntry(list, buildRobotMemoryEntry(
        parse("tạo phiếu anh Hùng SĐT 0984847573 IMEI 948483838448584 passcode 1234 iPhone XS thay pin khách 450k"),
        "raw", i, dataset));
    }
    expect(list).toHaveLength(30);
    expect(JSON.stringify(list)).not.toContain("0984847573");
    expect(JSON.stringify(list)).not.toContain("948483838448584");
    expect(JSON.stringify(list)).not.toContain("1234");
  });

  it("detectModel + resolve mẫu phiếu + không nhãn demo trái luật trong parser", () => {
    expect(detectModel("Vivo X43")).toBe("Vivo X43");
    expect(detectModel("ip13prm")).toBe("iPhone 13 Pro Max");
    expect(detectModel("A1920")).toBe("iPhone XS");
    const resolved = resolveRobotTicketTemplatePart(dataset, { device: "iPhone XS", name: "pin", request: "thay pin", source: "", sku: "" });
    expect(resolved?.product.sku).toBe("PIN-IPXS");
    const src = readFileSync(join(__dirname, "..", "features/ai-bot/robot-intent.ts"), "utf8");
    expect(src).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    expect(src.split("\n").length).toBeLessThan(2000);
  });
});

describe("THAY THẾ HTML — tiền bán máy/thu-chi theo luật live", () => {
  it("trả đủ paid=total nợ 0; trả trước nợ cần tên/SĐT; nhập hàng chi là quỹ", () => {
    const full = parse("bán điện thoại iPhone 13 trả đủ");
    if (full.draft?.type !== "sale-phone") throw new Error(full.answer);
    expect(full.ok).toBe(true);
    expect(full.draft.debt).toBe(0);
    expect(full.draft.paid).toBe(full.draft.total);
    const partial = parse("bán điện thoại iPhone 13 trả trước 5tr");
    expect(partial.ok).toBe(false);
    expect(partial.warnings.join(" ")).toContain("bắt buộc tên hoặc SĐT");
    const cash = parse("nhập hàng chi 5tr tiền mặt");
    expect(cash.intent).toBe("cash-draft");
    if (cash.draft?.type !== "cash") throw new Error(cash.answer);
    expect(cash.draft.category).toBe("inventory_purchase");
    expect(parse("thu nợ anh Hùng 200k").intent).toBe("guide");
    expect(parse("câu vô nghĩa xyz").draft).toBeNull();
  });
});
