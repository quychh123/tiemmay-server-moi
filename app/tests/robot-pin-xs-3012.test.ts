// Robot pin tên ngắn + Excel chưa giá bán 30/12 tối — ca mẫu anh
// báo sau BẢN 1107: "Nháp nhập pin pin iPhone XS (chưa có SKU, Kho
// tự sinh khi lưu) ×2, giá vốn/món 210.000đ" + video Excel 10 dòng
// pin đỏ giá khách. Kho thật đặt tên pin NGẮN chỉ model ("8 plus",
// "XS", "XSM", "11 prm"), kind pin, ô model trống, tồn 0, giá bán
// chưa đặt (0). Token "pin/iPhone" trong câu lệnh không có trong
// tên kho nên khớp trượt toàn họ; Excel SKU đã có mà kho chưa giá
// bán thì không lấy được giá hiện tại nên đỏ lỗi.
// Ma trận TOÀN HỌ (anh nhắc: không kiểm 1 model): catalog clone 45
// món = 21 model pin tên ngắn + 24 món còn lại mọi nhóm, × biến thể
// tên (có/không iPhone, XS/XSM, Pro Max/prm, Plus, Zin/clone/bóc
// máy, trùng danh từ "pin pin", không dấu/viết tắt) × nhập kho/
// hỏi giá/bán/phiếu. FAIL trên cây 1107, PASS trên cây đã sửa.
import { describe, expect, it } from "vitest";
import { parseRobotCommand, resolveRobotTicketTemplatePart, type RobotContext } from "../features/ai-bot/robot-intent";
import {
  buildExcelPreview, editExcelGridCell, planExcelImport, type ExcelGrid,
} from "../features/ai-bot/excel-import";
import { todayYmd, type Product, type StoreDataset } from "../shared/money-engine";
import { validateImportRow, IMPORT_DRAFT_LABEL } from "../lib/import-validator";
import { appendImportHistoryEntry } from "../lib/import-history";
import { sortLinhKienInPlace, linhKienModelRank, linhKienGroupRank } from "../lib/linh-kien-sort";
import { readFileSync } from "node:fs";

const product = (over: Partial<Product>): Product => ({
  id: "p_x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 5, status: "trong_kho", rev: 1, createdAt: 1,
  ...over,
});
const fmt = (n: number) => n.toLocaleString("vi-VN");
// Vòng 58 mapping core: cột lạ/mơ hồ phải hỏi ánh xạ thủ công,
// plan rỗng trước khi anh chọn; chọn xong mới plan, không đảo giá.
const manualIdx = (grid: ExcelGrid, header: string, field: string) =>
  ({ [grid[0].indexOf(header)]: field } as any);
const expectSupplierCol = (grid: ExcelGrid, products: Product[], header: string) => {
  const pv = buildExcelPreview(grid, products);
  if (!pv.mappingCore.blocking) return pv;
  expect(pv.mappingCore.questions.map((q) => q.header), header).toContain(header);
  expect(planExcelImport(pv, products, { updatePrice: false }), header).toEqual([]);
  return buildExcelPreview(grid, products, manualIdx(grid, header, "supplier"));
};
const expectPricePair = (grid: ExcelGrid, products: Product[], costHeader: string, priceHeader: string) => {
  const pv = buildExcelPreview(grid, products);
  if (!pv.mappingCore.blocking) return pv;
  expect(planExcelImport(pv, products, { updatePrice: true })).toEqual([]);
  return buildExcelPreview(grid, products,
    { [grid[0].indexOf(costHeader)]: "cost", [grid[0].indexOf(priceHeader)]: "price" } as any);
};
const expectSubjectCmd = (r: any, cmd: string, sku: string, qty: number) => {
  if (r.ok) {
    expect(r.draft?.sku, cmd).toBe(sku);
    expect(r.draft?.qty ?? r.draft?.preview?.importQty, cmd).toBe(qty);
    expect(r.answer, cmd).toContain("Tuấn Anh");
    expect(r.answer, cmd).toMatch(/chưa lưu/);
  } else {
    expect(r.draft, cmd).toBeNull();
    expect(r.answer + r.warnings.join(" "), cmd).toMatch(/ánh xạ thủ công/);
  }
};
const expectAskThenManual = (grid: ExcelGrid, products: Product[], header: string, field: string) => {
  const pv = buildExcelPreview(grid, products);
  expect(pv.mappingCore.blocking, header).toBe(true);
  expect(pv.mappingCore.questions.map((q) => q.header), header).toContain(header);
  expect(planExcelImport(pv, products, { updatePrice: false }), header).toEqual([]);
  const manual = buildExcelPreview(grid, products, manualIdx(grid, header, field));
  expect(manual.mappingCore.blocking, `${header} manual ${field}`).toBe(false);
  return manual;
};

// [tên ngắn kho thật, SKU, model đầy đủ, vốn kho, giá bán kho, tồn]
const PINS: Array<[string, string, string, number, number, number]> = [
  ["8 plus", "PIN-IP8PLUS", "8 Plus", 155000, 0, 0],
  ["X", "PIN-IPX", "X", 180000, 350000, 2],
  ["XS", "PIN-IPXS", "XS", 200000, 0, 0],
  ["XSM", "PIN-IPXSM", "XS Max", 220000, 0, 0],
  ["XR", "PIN-IPXR", "XR", 190000, 380000, 2],
  ["11", "PIN-IP11", "11", 220000, 450000, 2],
  ["11 pro", "PIN-IP11PRO", "11 Pro", 260000, 520000, 2],
  ["11 prm", "PIN-IP11PRM", "11 Pro Max", 285000, 0, 0],
  ["12", "PIN-IP12", "12", 240000, 480000, 2],
  ["12 pro", "PIN-IP12PRO", "12 Pro", 280000, 560000, 2],
  ["12 prm", "PIN-IP12PRM", "12 Pro Max", 310000, 620000, 2],
  ["13", "PIN-IP13", "13", 260000, 520000, 2],
  ["13 pro", "PIN-IP13PRO", "13 Pro", 300000, 600000, 2],
  ["13 prm", "PIN-IP13PRM", "13 Pro Max", 325000, 650000, 3],
  ["14", "PIN-IP14", "14", 290000, 580000, 2],
  ["14 plus", "PIN-IP14PLUS", "14 Plus", 320000, 640000, 2],
  ["14 pro", "PIN-IP14PRO", "14 Pro", 350000, 700000, 2],
  ["14 prm", "PIN-IP14PRM", "14 Pro Max", 380000, 760000, 2],
  ["15", "PIN-IP15", "15", 330000, 660000, 2],
  ["15 pro", "PIN-IP15PRO", "15 Pro", 380000, 760000, 2],
  ["15 prm", "PIN-IP15PRM", "15 Pro Max", 420000, 840000, 2],
];

// 24 món còn lại mọi nhóm: tên ngắn/full, kind lệch, giá/tồn thật clone.
const OTHERS: Product[] = [
  product({ id: "mh12", sku: "MH-IP12", name: "Màn 12", kind: "linh_kien", cost: 900000, price: 1500000, qty: 2 }),
  product({ id: "mh13pm", sku: "MH-IP13PM-ZIN", name: "Màn hình iPhone 13 Pro Max Zin bóc máy", kind: "linh_kien", model: "iPhone 13 Pro Max", cost: 3200000, price: 4500000, qty: 1 }),
  product({ id: "loa11", sku: "LOA-IP11", name: "Loa trong 11", kind: "linh_kien", cost: 120000, price: 300000, qty: 2 }),
  product({ id: "cam12", sku: "CAM-IP12", name: "Camera sau iPhone 12 Zin", kind: "linh_kien", cost: 700000, price: 1200000, qty: 1 }),
  product({ id: "rung12", sku: "RUNG-IP12", name: "Rung 12", kind: "linh_kien", cost: 80000, price: 200000, qty: 3 }),
  product({ id: "face12", sku: "FACE-IP12", name: "Face ID 12", kind: "phu_kien", cost: 500000, price: 900000, qty: 1 }),
  product({ id: "cs12", sku: "CS-IP12", name: "Chân sạc 12", kind: "linh_kien", cost: 90000, price: 250000, qty: 2 }),
  product({ id: "cl13pm", sku: "CL-IP13PM", name: "13 prm", kind: "cuong_luc", cost: 40000, price: 120000, qty: 9 }),
  product({ id: "cl12", sku: "CL-IP12", name: "Cường lực iPhone 12 chống nhìn trộm", kind: "phu_kien", cost: 40000, price: 120000, qty: 9 }),
  product({ id: "op13pm", sku: "OP-IP13PM", name: "13 prm", kind: "phu_kien", cost: 30000, price: 99000, qty: 8 }),
  product({ id: "op12", sku: "OP-IP12", name: "Ốp lưng iPhone 12", kind: "phu_kien", cost: 30000, price: 99000, qty: 8 }),
  product({ id: "simvt", sku: "SIM-VT", name: "Viettel", kind: "sim", cost: 30000, price: 80000, qty: 20 }),
  product({ id: "simmb", sku: "SIM-MB", name: "SIM Mobifone", kind: "phu_kien", cost: 30000, price: 80000, qty: 20 }),
  product({ id: "captc", sku: "CAP-TC", name: "Type-C", kind: "phu_kien", cost: 45000, price: 119000, qty: 6 }),
  product({ id: "capln", sku: "CAP-LN", name: "Cáp sạc Lightning loại tốt", kind: "linh_kien", cost: 50000, price: 129000, qty: 6 }),
  product({ id: "cu20", sku: "CU-20W", name: "20W", kind: "phu_kien", cost: 90000, price: 199000, qty: 7 }),
  product({ id: "tnbt", sku: "TN-BT", name: "Tai nghe Bluetooth", kind: "phu_kien", cost: 150000, price: 350000, qty: 4 }),
  product({ id: "sdp", sku: "SDP-10000", name: "10000mAh", kind: "phu_kien", cost: 180000, price: 399000, qty: 5 }),
  product({ id: "ppf", sku: "PPF-13PM", name: "Dán PPF iPhone 13 Pro Max", kind: "phu_kien", cost: 30000, price: 150000, qty: 5 }),
  product({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
  product({ id: "epk", sku: "DV-EPK", name: "Ép kính", kind: "dich_vu", cost: 200000, price: 500000, qty: 1 }),
  product({ id: "dt14p", sku: "DT-IP14P-128", name: "iPhone 14 Pro 128GB", kind: "may_iphone", model: "iPhone 14 Pro", imei: "353456789012388", cost: 13000000, price: 16500000, qty: 1 }),
  product({ id: "samsung", sku: "DT-SSA54", name: "Samsung Galaxy A54 128GB", kind: "may_android", model: "Samsung Galaxy A54", imei: "860000000000123", cost: 6000000, price: 7500000, qty: 1 }),
  product({ id: "loa_bt", sku: "LOA-BT", name: "Loa Bluetooth", kind: "phu_kien", cost: 250000, price: 490000, qty: 3 }),
];

const pinProducts = PINS.map(([name, sku, , cost, price, qty]) =>
  product({ id: sku, sku, name, kind: "pin", cost, price, qty }));
const products = [...pinProducts, ...OTHERS];
const dataset: StoreDataset = {
  rev: 1, storeId: "clone", storeName: "Clone",
  bank: { bin: "", account: "", name: "" },
  products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
};
const period = { year: 2026, month: 12 };
const admin: RobotContext = { dataset, isAdmin: true, period };
const sales: RobotContext = { dataset, isAdmin: false, period };
const parse = (cmd: string, ctx: RobotContext = admin) => parseRobotCommand(cmd, ctx);

describe("Catalog clone 45 món — phủ toàn bộ", () => {
  it("đúng 45 món: 21 model pin tên ngắn + 24 món còn lại", () => {
    expect(products).toHaveLength(45);
    expect(pinProducts).toHaveLength(21);
    expect(OTHERS).toHaveLength(24);
  });
});

describe("Pin tên ngắn — nhập kho mọi model × biến thể tên", () => {
  for (const [short, sku, model, cost, price] of PINS) {
    const von = Math.round(cost / 1000);
    const variants = [
      `Nhập kho 2 pin iPhone ${model}, vốn ${von}k`,
      `Nhập kho 2 pin ${short}, vốn ${von}k`,
      `nhap kho 2 pin iphone ${model.toLowerCase()} von ${von}k`,
      `Nhập kho 2 viên pin pin ${short}, vốn ${von}k`,
      `Nhập kho pin ${short} x2 vốn ${von}k`,
      // Tên ngắn trần trùng 3 nhóm (13 prm = pin/ốp/cường lực) là
      // mơ hồ thật: liệt kê chọn ở test riêng, không tự chọn.
      ...(sku === "PIN-IP13PRM" ? [] : [`Nhập kho 2 ${short}, vốn ${von}k`]),
    ];
    it.each(variants)(`${sku} khớp SKU đã có, không tự sinh: %s`, (cmd) => {
      const before = JSON.stringify(dataset);
      const r = parse(cmd);
      expect(r.intent, cmd).toBe("import");
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      if (r.draft?.type !== "import") throw new Error("không phải nháp nhập: " + r.answer);
      expect(r.draft.sku).toBe(sku);
      expect(r.draft.existingProductId).toBe(sku);
      expect(r.draft.qty).toBe(2);
      expect(r.draft.cost).toBe(cost);
      expect(r.warnings.join(" ")).not.toMatch(/Chưa có mã SKU|bổ sung giá bán trước khi lưu/);
      if (price > 0) {
        expect(r.answer).toContain(fmt(price));
      } else {
        // Chưa giá bán: cảnh báo nhẹ, không "giá bán 0đ", không chặn.
        expect(r.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
        expect(r.answer).not.toContain("giá bán 0đ");
        expect(r.answer).toContain("giá khách chưa có");
      }
      expect(JSON.stringify(dataset)).toBe(before);
    });
  }

  it("tên ngắn trần trùng nhóm (13 prm pin/ốp/cường lực): liệt kê 3 ứng viên, không tự chọn", () => {
    const r = parse("Nhập kho 2 13 prm, vốn 325k");
    expect(r.ok).toBe(false);
    expect(r.draft).toBeNull();
    for (const sku of ["PIN-IP13PRM", "OP-IP13PM", "CL-IP13PM"]) expect(r.answer).toContain(sku);
  });

  it("ca mẫu anh báo nguyên văn số: pin iPhone XS ×2 vốn 210k khớp PIN-IPXS", () => {
    const r = parse("Nhập kho 2 pin iPhone XS, vốn 210k");
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft).toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 210000, existingProductId: "PIN-IPXS" });
    expect(r.answer).toContain("tổng tiền nhập 420.000đ");
    expect(r.answer).not.toMatch(/chưa có SKU, Kho tự sinh/);
  });

  it("XS không lấy XSM/X, XSM không lấy XS, 13 không lấy 13 Pro/Pro Max", () => {
    for (const [cmd, sku] of [
      ["Nhập kho 1 pin iPhone XS, vốn 200k", "PIN-IPXS"],
      ["Nhập kho 1 pin iPhone XS Max, vốn 220k", "PIN-IPXSM"],
      ["Nhập kho 1 pin XSM, vốn 220k", "PIN-IPXSM"],
      ["Nhập kho 1 pin iPhone X, vốn 180k", "PIN-IPX"],
      ["Nhập kho 1 pin iPhone 13, vốn 260k", "PIN-IP13"],
      ["Nhập kho 1 pin iPhone 13 Pro, vốn 300k", "PIN-IP13PRO"],
      ["Nhập kho 1 pin 13 prm, vốn 325k", "PIN-IP13PRM"],
      ["Nhập kho 1 pin ip13prm, vốn 325k", "PIN-IP13PRM"],
      ["Nhập kho 1 pin iPhone 14 Plus, vốn 320k", "PIN-IP14PLUS"],
    ] as const) {
      const r = parse(cmd);
      if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`);
      expect(r.draft.sku, cmd).toBe(sku);
    }
  });

  it("Zin/clone/bóc máy: món có biến thể khớp đúng, không có biến thể thì không khớp oan món trần", () => {
    const withVariants: Product[] = [
      product({ id: "a", sku: "PIN-IP13P-CLONE", name: "Pin iPhone 13 Pro clone", kind: "pin", cost: 200000, price: 450000, qty: 2 }),
      product({ id: "b", sku: "PIN-IP13P-TOT", name: "Pin iPhone 13 Pro loại tốt", kind: "linh_kien", cost: 300000, price: 600000, qty: 2 }),
      product({ id: "c", sku: "PIN-IP12-ZIN", name: "12 zin", kind: "pin", cost: 280000, price: 560000, qty: 2 }),
    ];
    const ctx: RobotContext = { dataset: { ...dataset, products: withVariants }, isAdmin: true, period };
    const clone = parse("Nhập kho 2 pin iPhone 13 Pro clone, vốn 200k", ctx);
    if (clone.draft?.type !== "import") throw new Error(clone.answer);
    expect(clone.draft.sku).toBe("PIN-IP13P-CLONE");
    const zin = parse("Nhập kho 2 pin iPhone 12 Zin bóc máy, vốn 280k", ctx);
    if (zin.draft?.type !== "import") throw new Error(zin.answer + zin.warnings.join(";"));
    expect(zin.draft.sku).toBe("PIN-IP12-ZIN");
    // Không ghi biến thể mà có 2 ứng viên: liệt kê chọn, không tự chọn.
    const amb = parse("Nhập kho 2 pin iPhone 13 Pro, vốn 250k", ctx);
    expect(amb.ok).toBe(false);
    expect(amb.answer).toContain("PIN-IP13P-CLONE");
    expect(amb.answer).toContain("PIN-IP13P-TOT");
  });

  it("món chưa có thật (pin 16 Pro Max): báo chưa khớp, không lấy pin 15 thay", () => {
    const r = parse("Nhập kho 2 pin iPhone 16 Pro Max, vốn 450k");
    if (r.draft?.type !== "import") throw new Error(r.answer + r.warnings.join(";"));
    expect(r.draft.existingProductId).toBeNull();
    expect(r.draft.sku).toBe("");
    expect(r.warnings.join(" ")).toMatch(/Chưa có mã SKU/);
  });

  it("SALES nhập pin bị chặn, không lộ vốn", () => {
    const r = parse("Nhập kho 2 pin iPhone XS, vốn 210k", sales);
    expect(r.ok).toBe(false);
    expect(r.draft).toBeNull();
    expect(r.warnings.join(" ")).toMatch(/chỉ ADMIN/);
  });
});

describe("Pin tên ngắn — hỏi giá / bán / phiếu mọi model", () => {
  for (const [short, sku, model, cost, price, qty] of PINS) {
    it(`${sku}: hỏi giá đúng SKU, SALES không lộ giá gốc`, () => {
      const r = parse(`Giá pin iPhone ${model} bao nhiêu?`);
      expect(r.ok, r.answer + r.warnings.join(";")).toBe(true);
      expect(r.answer).toContain(sku);
      if (price > 0) expect(r.answer).toContain(fmt(price));
      else expect(r.answer).toMatch(/chưa có giá bán/);
      const s = parse(`Giá pin ${short} bao nhiêu?`, sales);
      expect(s.answer).toContain(sku);
      expect(s.answer).not.toContain(fmt(cost));
      expect(s.answer).not.toMatch(/giá gốc/);
    });

    it(`${sku}: bán pin chặn gắn phiếu kèm SKU, không vào giỏ`, () => {
      const r = parse(`Bán 1 pin iPhone ${model}`);
      expect(r.ok).toBe(false);
      expect(r.warnings.join(" ") + r.answer).toContain(sku);
      expect(r.warnings.join(" ") + r.answer).toMatch(/phiếu/);
      expect(r.draft?.type === "sale-accessory" && r.draft.items.length > 0).toBe(false);
    });

    it(`${sku}: phiếu thay pin khớp SKU/tồn/giá đúng trạng thái`, () => {
      const r = parse(`Tạo phiếu thay pin iPhone ${model} cho khách Lan, SĐT 0901234567`);
      if (r.draft?.type !== "ticket") throw new Error(r.answer + r.warnings.join(";"));
      const part = r.draft.ticket.parts[0];
      expect(part, JSON.stringify(r.draft.ticket.parts)).toBeTruthy();
      if (qty > 0 && price > 0) {
        expect(part.sku).toBe(sku);
        expect(part.productId).toBe(sku);
        expect(part.where).toBe("trong kho");
        expect(part.sale).toBe(price);
        expect(part.cost).toBe(cost);
        expect(part.stock).toBe(qty);
      } else {
        // Hết tồn/chưa giá: báo đúng SKU + Hết hàng, không gắn kho lặng.
        expect(r.warnings.join(" ")).toContain(sku);
        expect(r.warnings.join(" ")).toMatch(/Hết hàng/);
        expect(part.productId).toBeNull();
        expect(part.stock).toBe(0);
      }
    });
  }

  it("tab Phiếu tự nhận diện: pin XS tên ngắn hết tồn trả PIN-IPXS + Hết hàng", () => {
    const res = resolveRobotTicketTemplatePart(dataset, {
      device: "iPhone XS", name: "Pin iPhone XS", request: "Thay pin", source: "trong kho", sku: "",
    });
    expect(res?.product.sku).toBe("PIN-IPXS");
    expect(res?.inStock).toBe(false);
    expect(res?.statusText).toMatch(/Hết hàng/);
  });
});

describe("Mọi món catalog còn lại — nhập kho tên thật + biến thể thường", () => {
  // [câu nhập, SKU, vốn]
  const IMPORTS: Array<[string, string, number]> = [
    ["Nhập kho 2 màn hình iPhone 12, vốn 900k", "MH-IP12", 900000],
    ["Nhập kho 1 màn hình iPhone 13 Pro Max Zin bóc máy, vốn 3tr2", "MH-IP13PM-ZIN", 3200000],
    ["Nhập kho 2 loa trong iPhone 11, vốn 120k", "LOA-IP11", 120000],
    ["Nhập kho 1 camera sau iPhone 12, vốn 700k", "CAM-IP12", 700000],
    ["Nhập kho 3 rung iPhone 12, vốn 80k", "RUNG-IP12", 80000],
    ["Nhập kho 1 Face ID iPhone 12, vốn 500k", "FACE-IP12", 500000],
    ["Nhập kho 2 chân sạc iPhone 12, vốn 90k", "CS-IP12", 90000],
    ["Nhập kho 10 cường lực iPhone 13 Pro Max, vốn 40k", "CL-IP13PM", 40000],
    ["Nhập kho 10 cường lực 13 prm, vốn 40k", "CL-IP13PM", 40000],
    ["Nhập kho 10 cường lực iPhone 12, vốn 40k", "CL-IP12", 40000],
    ["Nhập kho 8 ốp lưng iPhone 13 Pro Max, vốn 30k", "OP-IP13PM", 30000],
    ["Nhập kho 8 ốp 13 prm, vốn 30k", "OP-IP13PM", 30000],
    ["Nhập kho 8 ốp lưng iPhone 12, vốn 30k", "OP-IP12", 30000],
    ["Nhập kho 20 SIM Viettel, vốn 30k", "SIM-VT", 30000],
    ["Nhập kho 20 SIM Mobifone, vốn 30k", "SIM-MB", 30000],
    ["Nhập kho 5 cáp sạc Type-C, vốn 45k", "CAP-TC", 45000],
    ["Nhập kho 5 dây sạc Type-C, vốn 45k", "CAP-TC", 45000],
    ["Nhập kho 5 cáp sạc Lightning, vốn 50k", "CAP-LN", 50000],
    ["Nhập kho 5 củ sạc nhanh 20W, vốn 90k", "CU-20W", 90000],
    ["Nhập kho 4 tai nghe Bluetooth, vốn 150k", "TN-BT", 150000],
    ["Nhập kho 5 sạc dự phòng 10000mAh, vốn 180k", "SDP-10000", 180000],
    ["Nhập kho 5 dán PPF iPhone 13 Pro Max, vốn 30k", "PPF-13PM", 30000],
    ["Nhập kho 3 loa Bluetooth, vốn 250k", "LOA-BT", 250000],
  ];
  it.each(IMPORTS)("nhập khớp SKU đã có: %s", (cmd, sku, cost) => {
    const r = parse(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error("không phải nháp nhập: " + r.answer);
    expect(r.draft.sku, cmd).toBe(sku);
    expect(r.draft.existingProductId).toBeTruthy();
    expect(r.draft.cost).toBe(cost);
    expect(r.warnings.join(" ")).not.toMatch(/Chưa có mã SKU/);
  });

  it("hỏi giá mọi món còn lại đúng SKU (trừ máy hỏi theo model)", () => {
    for (const p of OTHERS) {
      const cmd = p.imei ? `Giá ${p.name} bao nhiêu?` : `Giá ${p.name} bao nhiêu?`;
      const r = parse(cmd);
      expect(r.answer + r.warnings.join(" "), `${cmd} -> ${p.sku}`).toContain(p.sku);
    }
  });

  it("bán phụ kiện tên ngắn vào giỏ đúng SKU; linh kiện chặn gắn phiếu", () => {
    for (const [cmd, sku] of [
      ["Bán 1 cường lực iPhone 13 Pro Max", "CL-IP13PM"],
      ["Bán 1 ốp lưng iPhone 13 Pro Max", "OP-IP13PM"],
      ["Bán 1 SIM Viettel", "SIM-VT"],
      ["Bán 1 cáp sạc Type-C", "CAP-TC"],
      ["Bán 1 củ sạc 20W", "CU-20W"],
      ["Bán 1 sạc dự phòng 10000mAh", "SDP-10000"],
    ] as const) {
      const r = parse(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(JSON.stringify(r.draft), cmd).toContain(sku);
    }
    for (const [cmd, sku] of [
      ["Bán 1 màn hình iPhone 12", "MH-IP12"],
      ["Bán 1 rung iPhone 12", "RUNG-IP12"],
      ["Bán 1 loa trong iPhone 11", "LOA-IP11"],
    ] as const) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" ") + r.answer, cmd).toContain(sku);
      expect(r.warnings.join(" ") + r.answer, cmd).toMatch(/phiếu/);
    }
  });

  it("phiếu linh kiện/dịch vụ tên ngắn khớp SKU + giá", () => {
    const r1 = parse("Tạo phiếu thay màn hình iPhone 12 cho khách Lan, SĐT 0901234567");
    if (r1.draft?.type !== "ticket") throw new Error(r1.answer);
    expect(r1.draft.ticket.parts[0]).toMatchObject({ sku: "MH-IP12", sale: 1500000 });
    const r2 = parse("Tạo phiếu ép kính iPhone 12 cho khách Lan, SĐT 0901234567");
    if (r2.draft?.type !== "ticket") throw new Error(r2.answer + r2.warnings.join(";"));
    expect(JSON.stringify(r2.draft.ticket.parts)).toContain("DV-EPK");
  });
});

describe("Excel — SKU đã có chưa giá bán không đỏ (video 10 dòng pin)", () => {
  const pinRows10: ExcelGrid = [
    ["Hàng hóa", "Nhóm", "IMEI / SKU", "Tồn", "Giá gốc"],
    ["8 plus", "Pin", "PIN-IP8PLUS", 2, 155000],
    ["XSM", "Pin", "PIN-IPXSM", 3, 220000],
    ["11 prm", "Pin", "PIN-IP11PRM", 1, 285000],
    ["XS", "Pin", "PIN-IPXS", 2, 210000],
    ["11", "Pin", "PIN-IP11", 2, 220000],
    ["12", "Pin", "PIN-IP12", 2, 240000],
    ["12 prm", "Pin", "PIN-IP12PRM", 2, 310000],
    ["13", "Pin", "PIN-IP13", 2, 260000],
    ["13 prm", "Pin", "PIN-IP13PRM", 2, 325000],
    ["14 prm", "Pin", "PIN-IP14PRM", 2, 380000],
  ];

  it("file không cột Giá khách, kho chưa giá bán: 10/10 hợp lệ, 0 lỗi, cảnh báo nhẹ từng dòng chưa giá", () => {
    const prev = buildExcelPreview(pinRows10, products);
    expect(prev.summary).toMatchObject({
      totalRows: 10, validRows: 10, warningRows: 10, errorRows: 0, // vòng58: thiếu Giá khách vàng cả khi SKU cũ giữ giá
      existingSkus: 10, newSkus: 0, totalQty: 20,
    });
    expect(prev.summary.totalCost).toBe(
      2 * 155000 + 3 * 220000 + 285000 + 2 * 210000 + 2 * 220000 + 2 * 240000
      + 2 * 310000 + 2 * 260000 + 2 * 325000 + 2 * 380000,
    );
    for (const row of prev.rows) {
      expect(row.status).toBe("valid");
      expect(row.issues.join(" ")).not.toMatch(/giá khách thiếu/);
    }
    const noPrice = prev.rows.filter((r) => ["PIN-IP8PLUS", "PIN-IPXSM", "PIN-IP11PRM", "PIN-IPXS"].includes(r.sku));
    for (const row of noPrice) {
      expect(row.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    }
    const hasPrice = prev.rows.find((r) => r.sku === "PIN-IP13PRM")!;
    expect(hasPrice.price).toBe(650000);
    expect(hasPrice.priceFromExisting).toBe(true);
    // Plan chỉ cộng tồn, giữ giá bán hiện có (0 với pin chưa giá), không bịa giá.
    const plan = planExcelImport(prev, products, { updatePrice: false });
    expect(plan).toHaveLength(10);
    expect(plan.find((p) => p.sku === "PIN-IPXS")).toMatchObject({ qty: 2, price: 0, cost: 200000 });
    expect(plan.find((p) => p.sku === "PIN-IP13PRM")).toMatchObject({ qty: 5, price: 650000, cost: 325000 });
  });

  it("sửa giá khách pin chưa giá ngay preview: plan dùng giá đã sửa", () => {
    const prev = buildExcelPreview(pinRows10, products);
    const xs = prev.rows.find((r) => r.sku === "PIN-IPXS")!;
    const edited = editExcelGridCell(pinRows10, prev, xs.line, "price", "400000");
    const after = buildExcelPreview(edited, products);
    expect(after.summary).toMatchObject({ validRows: 10, errorRows: 0 });
    const plan = planExcelImport(after, products, { updatePrice: false, editedLines: [xs.line] });
    expect(plan.find((p) => p.sku === "PIN-IPXS")).toMatchObject({ price: 400000 });
    expect(pinRows10[4]).toHaveLength(5); // grid gốc nguyên vẹn
  });

  it("ma trận cột giá: Giá bán/Đơn giá/trống/0 × SKU đã có có/chưa giá + mã mới", () => {
    for (const header of ["Giá khách", "Giá bán", "Giá bán lẻ (VNĐ)"]) { // Đơn giá trần ambiguous vòng58, ca riêng dưới
      const grid: ExcelGrid = [
        ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", header],
        ["XS", "Pin", "PIN-IPXS", 2, 210000, ""],
        ["13 prm", "Pin", "PIN-IP13PRM", 2, 325000, 0],
        ["Pin 16", "Pin", "PIN-IP16", 2, 400000, ""],
        ["Pin 16 Pro", "Pin", "PIN-IP16PRO", 2, 450000, 900000],
      ];
      const prev = buildExcelPreview(grid, products);
      expect(prev.rows[0].status, header).toBe("valid"); // đã có, chưa giá kho
      expect(prev.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(prev.rows[1]).toMatchObject({ status: "valid", price: 650000 }); // đã có, lấy giá kho
      // Spec anh chốt: mã MỚI thiếu giá khách cũng nhập được, để trống giá.
      expect(prev.rows[2].status, header).toBe("valid");
      expect(prev.rows[2].warnings).toEqual(["Thiếu giá khách — vẫn có thể nhập kho"]);
      expect(prev.rows[3]).toMatchObject({ status: "valid", price: 900000 });
      expect(prev.summary).toMatchObject({ validRows: 4, warningRows: 3, errorRows: 0 }); // vòng58 vàng cả SKU cũ giữ giá
      const plan = planExcelImport(prev, products, { updatePrice: false });
      expect(plan.find((p) => p.sku === "PIN-IP16")).toMatchObject({ qty: 2, price: 0, cost: 400000 });
      expect(plan.find((p) => p.sku === "PIN-IPXS")).toMatchObject({ price: 0 }); // giữ giá cũ (chưa đặt)
    }
  });

  it("mọi nhóm hàng Excel: phụ kiện/cường lực/SIM/dịch vụ/linh kiện/máy + trùng/lỗi thật", () => {
    const grid: ExcelGrid = [
      ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"],
      ["13 prm", "Cường lực", "CL-IP13PM", 10, 40000],
      ["Viettel", "SIM", "SIM-VT", 20, 30000],
      ["Type-C", "Phụ kiện", "CAP-TC", 5, 45000],
      ["Màn 12", "Linh kiện", "MH-IP12", 2, 900000],
      ["Ốp mới", "Phụ kiện", "OP-NEW", 5, 30000],
      ["XS", "Pin", "PIN-IPXS", 2, 210000],
      ["XS", "Pin", "PIN-IPXS", 3, 210000],
      ["Hỏng giá", "Phụ kiện", "OP-BAD", 5, -1000],
      ["Tồn 0", "Phụ kiện", "OP-ZERO", 0, 30000],
    ];
    const prev = buildExcelPreview(grid, products);
    const bySku = (sku: string) => prev.rows.filter((r) => r.sku === sku);
    expect(bySku("CL-IP13PM")[0].status).toBe("valid");
    expect(bySku("SIM-VT")[0].status).toBe("valid");
    expect(bySku("CAP-TC")[0].status).toBe("valid");
    expect(bySku("MH-IP12")[0].status).toBe("valid");
    expect(bySku("OP-NEW")[0].status).toBe("valid"); // mã mới chưa giá khách vẫn nhập được
    expect(bySku("OP-NEW")[0].warnings).toEqual(["Thiếu giá khách — vẫn có thể nhập kho"]);
    expect(bySku("PIN-IPXS")).toHaveLength(1); // trùng SKU gộp
    expect(bySku("PIN-IPXS")[0]).toMatchObject({ status: "valid", importQty: 5, afterQty: 5 });
    expect(bySku("OP-BAD")[0].status).toBe("error"); // giá gốc âm = lỗi thật
    expect(bySku("OP-ZERO")[0].status).toBe("error"); // SL 0 = đỏ theo spec
    expect(bySku("OP-ZERO")[0].checkStatus).toBe("red");
    expect(prev.summary.errorRows).toBe(2); // OP-BAD giá âm + OP-ZERO SL 0
    expect(prev.summary.warningRows).toBe(6); // vòng58: mọi dòng valid thiếu Giá khách đều vàng
  });

  it("chặn DUY NHẤT 5 ca spec: thiếu Hàng hóa/SKU, SL 0/âm, thiếu Giá gốc; ngoài ra không chặn vì giá khách", () => {
    const grid: ExcelGrid = [
      ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"],
      ["", "Pin", "PIN-A", 2, 100000, 200000],
      ["Pin B", "Pin", "", 2, 100000, 200000],
      ["Pin C", "Pin", "PIN-C", 0, 100000, 200000],
      ["Pin D", "Pin", "PIN-D", -1, 100000, 200000],
      ["Pin E", "Pin", "PIN-E", 2, "", 200000],
      ["Pin F", "Pin", "PIN-F", 2, 100000, ""],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, 0],
    ];
    const prev = buildExcelPreview(grid, products);
    expect(prev.rows.map((r) => r.status)).toEqual(
      ["error", "error", "error", "error", "error", "valid", "valid"]);
    expect(prev.rows[5].warnings).toEqual(["Thiếu giá khách — vẫn có thể nhập kho"]);
    expect(prev.rows[6].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const unknownCols = buildExcelPreview([["a", "b"], ["1", "2"]], products);
    expect(unknownCols.mappingCore.blocking).toBe(true); // vòng58 hỏi ánh xạ, không bỏ lặng
    expect(unknownCols.mappingCore.questions).toHaveLength(2);
    expect(planExcelImport(unknownCols, products, { updatePrice: false })).toEqual([]);
  });

  it("trùng SKU lệch giá vẫn lỗi thật; giá khách âm lỗi thật", () => {
    const grid: ExcelGrid = [
      ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, 400000],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000],
      ["13", "Pin", "PIN-IP13", 1, 260000, -5],
    ];
    const prev = buildExcelPreview(grid, products);
    expect(prev.rows[1].status).toBe("error");
    expect(prev.rows[2].status).toBe("error");
  });
});

describe("Spec bổ sung — một validator chung 3 đường, Bản nháp kho 9 cột", () => {
  it("câu lệnh 13 Pro Max: nháp kho SKU thật catalog, chưa tăng tồn, không Giỏ thanh toán", () => {
    const r = parse("Nhập thêm 2 viên pin iPhone 13 Pro Max, vốn 325k");
    if (r.draft?.type !== "import") throw new Error(r.answer + r.warnings.join(";"));
    expect(r.draft.sku).toBe("PIN-IP13PRM");
    expect(r.draft.preview).toMatchObject({
      name: "13 prm", sku: "PIN-IP13PRM", currentQty: 3, importQty: 2,
      afterQty: 5, cost: 325000, price: 650000, checkStatus: "yellow", // vòng58 thiếu Giá khách vàng giữ giá cũ
    });
    expect(r.answer).toContain(IMPORT_DRAFT_LABEL);
    expect(r.answer).toContain("chưa tăng tồn");
    expect(r.answer).not.toMatch(/Tổng giỏ nhập kho|Giỏ TT/);
    expect(r.draft.type).toBe("import"); // không phải sale-accessory/giỏ bán
  });

  it("3 đường cùng dữ liệu cho cùng kết quả validator (câu lệnh/Excel/form Kho)", () => {
    const cmd = parse("Nhập kho 2 pin iPhone XS, vốn 210k");
    if (cmd.draft?.type !== "import") throw new Error(cmd.answer);
    const excel = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 2, 210000]],
      products,
    ).rows[0];
    const form = validateImportRow({
      name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "PIN-IPXS",
      importQty: 2, cost: 210000, price: null,
    }, products);
    for (const row of [cmd.draft.preview, excel, form]) {
      expect(row).toMatchObject({
        sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2,
        cost: 210000, checkStatus: "yellow",
      });
      expect(row.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      // Giá vốn 210k khác giá đang lưu 200k: cảnh báo kiểm tra cả 3 đường.
      expect(row.warnings.join(" ")).toMatch(/khác giá gốc đang lưu/);
    }
  });

  it("xanh/vàng/đỏ đúng spec trên validator chung", () => {
    const green = validateImportRow(
      { name: "13 prm", kind: "pin", sku: "PIN-IP13PRM", importQty: 2, cost: 325000, price: 650000 }, products);
    expect(green.checkStatus).toBe("green");
    const yellow = validateImportRow(
      { name: "Pin 16", kind: "pin", sku: "PIN-IP16", importQty: 2, cost: 400000, price: null }, products);
    expect(yellow.checkStatus).toBe("yellow");
    for (const bad of [
      { name: "", kind: "pin" as const, sku: "PIN-X", importQty: 2, cost: 100000, price: 200000 },
      { name: "Pin X", kind: "pin" as const, sku: "", importQty: 2, cost: 100000, price: 200000 },
      { name: "Pin X", kind: "pin" as const, sku: "PIN-X", importQty: 0, cost: 100000, price: 200000 },
      { name: "Pin X", kind: "pin" as const, sku: "PIN-X", importQty: -1, cost: 100000, price: 200000 },
      { name: "Pin X", kind: "pin" as const, sku: "PIN-X", importQty: 2, cost: null, price: 200000 },
    ]) {
      expect(validateImportRow(bad, products).checkStatus).toBe("red");
    }
  });

  it("không còn Giỏ TT/Tổng giỏ nhập kho cho luồng nhập; 3 đường cùng import validator", () => {
    const files = [
      "components/robot-internal.tsx", "components/robot-excel-import.tsx",
      "app/(tabs)/inventory.tsx", "features/ai-bot/robot-intent.ts",
      "features/ai-bot/excel-import.ts",
    ];
    for (const f of files) {
      const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
      expect(src, f).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    }
    for (const f of ["features/ai-bot/robot-intent.ts", "features/ai-bot/excel-import.ts", "app/(tabs)/inventory.tsx"]) {
      const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
      expect(src, f).toContain("lib/import-validator");
      expect(src, f).toContain("validateImportRow");
    }
    const inv = readFileSync(new URL("../app/(tabs)/inventory.tsx", import.meta.url), "utf8");
    expect(inv).toContain("Xác nhận nhập kho");
    expect(inv).toContain("IMPORT_DRAFT_LABEL");
    const table = readFileSync(new URL("../components/import-preview-table.tsx", import.meta.url), "utf8");
    for (const col of ["Hàng hóa", "Nhóm", "SKU", "Tồn hiện tại", "Số lượng nhập", "Tồn sau nhập", "Giá gốc", "Giá khách", "Trạng thái kiểm tra"]) {
      expect(table).toContain(col);
    }
  });

  it("lịch sử nhập kho chỉ append sau xác nhận (helper thuần)", () => {
    const list = appendImportHistoryEntry([], {
      at: 1, source: "excel", sku: "PIN-IPXS", name: "XS", qty: 2, cost: 210000, price: 0,
    });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ source: "excel", sku: "PIN-IPXS", qty: 2 });
  });
});

// ── Vòng 2 (checker NO-GO §4): họ model/viết tắt ngoài ma trận
// vòng 1 + validator/Excel/UI đỏ oan. Catalog mở rộng SE các đời,
// mini, 6s/7/7 Plus; SE≠XS, 12 mini≠12, đời SE rõ không lấy SE trần.
describe("Vòng 2 §4.1 — SE/mini/ip/prm/plus/xsm toàn họ viết tắt", () => {
  const ext: Product[] = [
    product({ id: "se", sku: "PIN-IPSE", name: "SE", kind: "pin", cost: 140000, price: 0, qty: 0 }),
    product({ id: "se22", sku: "PIN-IPSE2022", name: "SE 2022", kind: "pin", cost: 160000, price: 320000, qty: 1 }),
    product({ id: "p12m", sku: "PIN-IP12MINI", name: "12 mini", kind: "pin", cost: 230000, price: 0, qty: 0 }),
    product({ id: "p13m", sku: "PIN-IP13MINI", name: "13 mini", kind: "pin", cost: 250000, price: 500000, qty: 2 }),
    product({ id: "p6s", sku: "PIN-IP6S", name: "6s", kind: "pin", cost: 90000, price: 200000, qty: 2 }),
    product({ id: "p7", sku: "PIN-IP7", name: "7", kind: "pin", cost: 110000, price: 240000, qty: 2 }),
    product({ id: "p7p", sku: "PIN-IP7PLUS", name: "7 plus", kind: "pin", cost: 120000, price: 0, qty: 0 }),
    product({ id: "opxs", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 25000, price: 79000, qty: 5 }),
    ...products,
  ];
  const extDs: StoreDataset = { ...dataset, products: ext };
  const run = (cmd: string, isAdmin = true) =>
    parseRobotCommand(cmd, { dataset: extDs, isAdmin, period });

  it.each([
    ["Nhập kho 2 pin iPhone SE, vốn 140k", "PIN-IPSE"],
    ["Nhập kho 2 pin SE, vốn 140k", "PIN-IPSE"],
    ["Nhập kho 2 pin ip se, vốn 140k", "PIN-IPSE"],
    ["Nhập kho 2 pin ipse, vốn 140k", "PIN-IPSE"],
    ["Nhập kho 2 pin iPhone SE 2022, vốn 160k", "PIN-IPSE2022"],
    ["Nhập kho 2 pin SE 2022, vốn 160k", "PIN-IPSE2022"],
    ["Nhập kho 2 pin 12mini, vốn 230k", "PIN-IP12MINI"],
    ["Nhập kho 2 pin ip12mini, vốn 230k", "PIN-IP12MINI"],
    ["Nhập kho 2 pin ip 12 mini, vốn 230k", "PIN-IP12MINI"],
    ["Nhập kho 2 pin iPhone 13 mini, vốn 250k", "PIN-IP13MINI"],
    ["Nhập kho 2 pin ip xs, vốn 210k", "PIN-IPXS"],
    ["Nhập kho 2 pin ipxs, vốn 210k", "PIN-IPXS"],
    ["Nhập kho 2 pin xsmax, vốn 220k", "PIN-IPXSM"],
    ["Nhập kho 2 pin xsm, vốn 220k", "PIN-IPXSM"],
    ["Nhập kho 2 pin 11prm, vốn 285k", "PIN-IP11PRM"],
    ["Nhập kho 2 pin ip 11 prm, vốn 285k", "PIN-IP11PRM"],
    ["Nhập kho 2 pin 8plus, vốn 155k", "PIN-IP8PLUS"],
    ["Nhập kho 2 pin 7+, vốn 120k", "PIN-IP7PLUS"],
    ["Nhập kho 2 pin iPhone 6s, vốn 90k", "PIN-IP6S"],
    ["Nhập kho 2 pin 6s, vốn 90k", "PIN-IP6S"],
    ["Nhập kho 2 pin iPhone 7, vốn 110k", "PIN-IP7"],
  ])("%s -> %s (không tự sinh, không residual chặn)", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe(sku);
    expect(r.draft.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });

  it("không khớp oan model gần: SE≠XS, 12 mini≠12, 7≠7 Plus", () => {
    for (const [cmd, sku] of [
      ["Nhập kho 2 pin iPhone XS, vốn 210k", "PIN-IPXS"],
      ["Nhập kho 2 pin iPhone 12, vốn 240k", "PIN-IP12"],
      ["Nhập kho 2 pin iPhone 7 Plus, vốn 120k", "PIN-IP7PLUS"],
    ] as const) {
      const r = run(cmd);
      if (r.draft?.type !== "import") throw new Error(r.answer);
      expect(r.draft.sku).toBe(sku);
    }
  });

  it("hỏi giá/bán/phiếu pin SE đúng SKU; SALES không lộ vốn", () => {
    const q = run("Giá pin iPhone SE bao nhiêu");
    expect(q.answer).toContain("PIN-IPSE");
    const qs = run("Giá pin iPhone SE bao nhiêu", false);
    expect(qs.answer).toContain("PIN-IPSE");
    expect(qs.answer).not.toContain("140.000");
    const sell = run("Bán 1 pin iPhone SE");
    expect(sell.answer + sell.warnings.join(" ")).toContain("PIN-IPSE");
  });
});

describe("Vòng 2 §4.2–4.4 — Excel/validator: IMEI trùng, tên trống, lệch nhóm, dịch vụ vốn 0", () => {
  it("Excel 2 dòng trùng IMEI qty1+1 đỏ, plan không máy qty2", () => {
    const pv = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"],
      ["iPhone 16 128GB", "Điện thoại", "350000000000099", 1, 16000000, 19000000],
      ["iPhone 16 128GB", "Điện thoại", "350000000000099", 1, 16000000, 19000000],
    ], products);
    expect(pv.rows[1]).toMatchObject({ status: "error", checkStatus: "red" });
    expect(pv.rows[1].errors.join(" ")).toMatch(/trùng.*mỗi IMEI chỉ 1 máy/);
    expect(planExcelImport(pv, products, { updatePrice: false }).every((x) => x.qty <= 1)).toBe(true);
  });

  it("Excel tên trống + SKU đã có vẫn đỏ thiếu Hàng hóa", () => {
    const pv = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"],
      ["", "Pin", "PIN-IPXS", 2, 210000],
    ], products);
    expect(pv.rows[0]).toMatchObject({ status: "error", checkStatus: "red", name: "XS" });
    expect(pv.rows[0].errors.join(" ")).toContain("thiếu Hàng hóa");
    expect(planExcelImport(pv, products, { updatePrice: false })).toHaveLength(0);
  });

  it("Excel nhóm Pin + SKU ốp lệch nhóm đỏ, preview hiện nhóm thật Phụ kiện", () => {
    const ext = [product({ id: "opxs", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 25000, price: 79000, qty: 5 }), ...products];
    const pv = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"],
      ["XS", "Pin", "OP-IPXS", 2, 25000],
    ], ext);
    expect(pv.rows[0]).toMatchObject({ status: "error", checkStatus: "red", group: "Phụ kiện", groupMismatch: true });
    expect(pv.rows[0].errors.join(" ")).toMatch(/lệch nhóm thật/);
    expect(planExcelImport(pv, ext, { updatePrice: false })).toHaveLength(0);
    // Nhóm đúng thì xanh/vàng bình thường, nhóm hiện đúng thật.
    const ok = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"],
      ["XS", "Phụ kiện", "OP-IPXS", 2, 25000],
    ], ext);
    expect(ok.rows[0]).toMatchObject({ status: "valid", group: "Phụ kiện" });
  });

  it("dịch vụ giá gốc 0 hợp lệ 3 đường; hàng hóa thường thiếu/0 giá gốc vẫn đỏ; vốn âm đỏ mọi nhóm", () => {
    // Form tạo mới + nhập thêm (validator chung, cost trống/0 rõ).
    expect(validateImportRow(
      { name: "Vệ sinh loa", kind: "dich_vu", sku: "DV-VSL", importQty: 1, cost: null, price: 80000, skuAutoGenerate: true },
      products).checkStatus).not.toBe("red");
    expect(validateImportRow(
      { name: "Vệ sinh loa", kind: "dich_vu", sku: "DV-VSL", importQty: 1, cost: 0, price: 80000 },
      products)).toMatchObject({ cost: 0, checkStatus: "green" });
    expect(validateImportRow(
      { name: "Vệ sinh máy", kind: "dich_vu", sku: "DV-VS", existingId: "vs", importQty: 1, cost: 0, price: 100000 },
      products).checkStatus).not.toBe("red");
    // Excel ghi rõ 0 và Excel trống giá gốc dịch vụ đều valid.
    for (const costCell of [0, ""] as const) {
      const pv = buildExcelPreview([
        ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc"],
        ["Vệ sinh máy", "Dịch vụ", "DV-VS", 1, costCell],
      ], products);
      expect(pv.rows[0].status).toBe("valid");
      expect(pv.rows[0].cost).toBe(0);
    }
    // Câu lệnh dịch vụ vào Bản nháp kho, vốn 0, không chữ cũ.
    const cmd = parse("Nhập kho vệ sinh máy, giá khách 100k");
    expect(cmd.ok, cmd.answer + cmd.warnings.join(";")).toBe(true);
    if (cmd.draft?.type !== "import") throw new Error(cmd.answer);
    expect(cmd.draft).toMatchObject({ kind: "dich_vu", sku: "DV-VS", cost: 0 });
    expect(cmd.answer).toContain(IMPORT_DRAFT_LABEL);
    expect(cmd.answer + cmd.warnings.join(" ")).not.toContain("giỏ nhập kho hữu hình");
    const cmdNew = parse("Nhập kho vệ sinh loa, giá khách 80k");
    expect(cmdNew.ok, cmdNew.answer + cmdNew.warnings.join(";")).toBe(true);
    if (cmdNew.draft?.type !== "import") throw new Error(cmdNew.answer);
    expect(cmdNew.draft).toMatchObject({ kind: "dich_vu", cost: 0 });
    // Hàng hóa thường: trống/0 giá gốc đỏ; dịch vụ vốn âm đỏ.
    for (const cost of [null, 0]) {
      // Mã mới hàng hóa thường thiếu/trống/0 giá gốc đỏ (SKU đã có
      // thiếu giá gốc thì lấy giá hiện tại, không đỏ).
      expect(validateImportRow(
        { name: "Pin 16", kind: "pin", sku: "PIN-IP16", importQty: 2, cost, price: 450000 },
        products).checkStatus).toBe("red");
    }
    expect(validateImportRow(
      { name: "Vệ sinh máy", kind: "dich_vu", sku: "DV-VS", importQty: 1, cost: -1, price: 100000 },
      products).checkStatus).toBe("red");
  });

  it("Excel tách errors/warnings/info: dòng vàng/xanh không lỗi đỏ, thông tin ở info", () => {
    const pv = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, ""],
      ["13 prm", "Pin", "PIN-IP13PRM", 2, 325000, 650000],
      ["XS", "Pin", "PIN-IPXS", 0, 210000, ""],
    ], products);
    const [yellow, green, red] = pv.rows;
    expect(yellow.checkStatus).toBe("yellow");
    expect(yellow.errors).toEqual([]);
    expect(yellow.info.join(" ")).toContain("SKU đã có trong kho");
    expect(green.checkStatus).toBe("green");
    expect(green.errors).toEqual([]);
    expect(red.checkStatus).toBe("red");
    expect(red.errors.length).toBeGreaterThan(0);
    const src = readFileSync(new URL("../components/robot-excel-import.tsx", import.meta.url), "utf8");
    expect(src).not.toContain("errors: r.issues");
    expect(src).toContain("errors: r.errors");
    expect(src).toContain("info: r.info");
  });
});

describe("Vòng 2 §4.6 — giá file khác giá cũ: cảnh báo rõ + kết quả xác nhận 3 đường", () => {
  // XS kho: vốn 200k, giá khách chưa có (0). File/câu lệnh/form ghi
  // vốn 210k + giá khách 450k.
  const grid: ExcelGrid = [
    ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"],
    ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000],
  ];
  it("Excel preview hiện giá file + cảnh báo GIỮ giá đang lưu; plan mặc định giữ, Cập nhật giá/sửa tay áp giá file", () => {
    const pv = buildExcelPreview(grid, products);
    const row = pv.rows[0];
    expect(row).toMatchObject({ status: "valid", cost: 210000, price: 450000, costDiff: true, priceDiff: true });
    const warn = row.warnings.join(" ");
    expect(warn).toMatch(/Giá gốc trong file 210\.000đ khác giá gốc đang lưu 200\.000đ — xác nhận sẽ GIỮ giá gốc đang lưu/);
    expect(warn).toMatch(/Giá khách trong file 450\.000đ khác giá khách đang lưu 0đ — xác nhận sẽ GIỮ giá khách đang lưu/);
    expect(warn).toContain("Cập nhật giá");
    // Xác nhận mặc định: cộng tồn, giữ giá cũ 200k/0.
    expect(planExcelImport(pv, products, { updatePrice: false })[0])
      .toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 200000, price: 0 });
    // Bật Cập nhật giá: áp giá file 210k/450k.
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 210000, price: 450000 });
    // Sửa tay trong preview: áp giá đã sửa cho đúng dòng.
    const edited = buildExcelPreview(editExcelGridCell(grid, pv, 2, "price", "460000"), products);
    expect(planExcelImport(edited, products, { updatePrice: false, editedLines: [2] })[0])
      .toMatchObject({ cost: 210000, price: 460000 });
  });

  it("câu lệnh + form cùng dữ liệu: cảnh báo ÁP giá mới khi xác nhận, nháp mang đúng giá mới", () => {
    const cmd = parse("Nhập kho 2 pin iPhone XS, vốn 210k, giá khách 450k");
    expect(cmd.ok, cmd.answer + cmd.warnings.join(";")).toBe(true);
    if (cmd.draft?.type !== "import") throw new Error(cmd.answer);
    expect(cmd.draft).toMatchObject({ sku: "PIN-IPXS", cost: 210000, price: 450000 });
    expect(cmd.draft.preview.warnings.join(" ")).toMatch(/xác nhận nhập kho sẽ áp giá gốc mới/);
    expect(cmd.draft.preview.warnings.join(" ")).toMatch(/xác nhận nhập kho sẽ áp giá khách mới/);
    const form = validateImportRow({
      name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "PIN-IPXS",
      importQty: 2, cost: 210000, price: 450000,
    }, products);
    expect(form).toMatchObject({ cost: 210000, price: 450000, costDiff: true, priceDiff: true });
    expect(form.warnings.join(" ")).toMatch(/sẽ áp giá gốc mới/);
    expect(form.warnings.join(" ")).toMatch(/sẽ áp giá khách mới/);
  });
});

describe("Vòng 3 — checker vòng 2 NO-GO: sửa gốc 7 họ", () => {
  // Catalog riêng họ model đời/viết tắt: SE mọi đời + 6/6s/Plus.
  const v3Products: Product[] = [
    product({ id: "p6", sku: "PIN-IP6", name: "6", kind: "pin", cost: 90000, price: 0, qty: 0 }),
    product({ id: "p6s", sku: "PIN-IP6S", name: "6s", kind: "pin", cost: 100000, price: 0, qty: 0 }),
    product({ id: "p6p", sku: "PIN-IP6PLUS", name: "6 plus", kind: "pin", cost: 105000, price: 0, qty: 0 }),
    product({ id: "p6sp", sku: "PIN-IP6SPLUS", name: "6s plus", kind: "pin", cost: 110000, price: 0, qty: 0 }),
    product({ id: "p7p", sku: "PIN-IP7PLUS", name: "7 plus", kind: "pin", cost: 120000, price: 0, qty: 0 }),
    product({ id: "p8p", sku: "PIN-IP8PLUS", name: "8 plus", kind: "pin", cost: 155000, price: 0, qty: 0 }),
    product({ id: "pxs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "pxsm", sku: "PIN-IPXSM", name: "XSM", kind: "pin", cost: 220000, price: 0, qty: 0 }),
    product({ id: "pse", sku: "PIN-IPSE", name: "SE", kind: "pin", cost: 140000, price: 0, qty: 0 }),
    product({ id: "pse20", sku: "PIN-IPSE2020", name: "SE 2020", kind: "pin", cost: 150000, price: 0, qty: 0 }),
    product({ id: "pse22", sku: "PIN-IPSE2022", name: "SE 2022", kind: "pin", cost: 160000, price: 320000, qty: 1 }),
    product({ id: "p13prm", sku: "PIN-IP13PRM", name: "13 prm", kind: "pin", cost: 325000, price: 650000, qty: 3 }),
    product({ id: "opxs", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 25000, price: 79000, qty: 5 }),
    product({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
    product({ id: "opf7", sku: "OP-FABLEX7", name: "Ốp Fable X7", kind: "phu_kien", cost: 30000, price: 89000, qty: 4 }),
  ];
  const v3Dataset: StoreDataset = { ...dataset, products: v3Products };
  const parseV3 = (cmd: string, isAdmin = true) =>
    parseRobotCommand(cmd, { dataset: v3Dataset, isAdmin, period });
  const H = ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"];

  it.each([
    ["Nhập kho 2 pin SE2, vốn 150k", "PIN-IPSE2020"],
    ["Nhập kho 2 pin SE3, vốn 160k", "PIN-IPSE2022"],
    ["Nhập kho 2 pin ipse2, vốn 150k", "PIN-IPSE2020"],
    ["Nhập kho 2 pin ipse3, vốn 160k", "PIN-IPSE2022"],
    ["Nhập kho 2 pin iPhone SE 2, vốn 150k", "PIN-IPSE2020"],
    ["Nhập kho 2 pin xs m, vốn 220k", "PIN-IPXSM"],
    ["Nhập kho 2 pin x s max, vốn 220k", "PIN-IPXSM"],
    ["Nhập kho 2 pin 6s+, vốn 110k", "PIN-IP6SPLUS"],
    ["Nhập kho 2 pin ip6s+, vốn 110k", "PIN-IP6SPLUS"],
    ["Nhập kho 2 pin iphone6splus, vốn 110k", "PIN-IP6SPLUS"],
    ["Nhập kho 2 pin 6+, vốn 105k", "PIN-IP6PLUS"],
    ["Nhập kho 2 pin ip8+, vốn 155k", "PIN-IP8PLUS"],
    ["Nhập kho 2 pin ip 8 plus, vốn 155k", "PIN-IP8PLUS"],
    ["Nhập kho 2 pin 6s, vốn 100k", "PIN-IP6S"],
  ])("model/viết tắt khớp đúng đời, không tự sinh trùng: %s -> %s", (cmd, sku) => {
    const r = parseV3(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe(sku);
    expect(r.draft.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });

  it("SE2 không lấy SE 2022 khi kho chỉ có đời 2022; SALES hỏi giá SE3 không lộ vốn", () => {
    const only22: StoreDataset = {
      ...dataset,
      products: v3Products.filter((p) => p.sku !== "PIN-IPSE2020" && p.sku !== "PIN-IPSE"),
    };
    const r = parseRobotCommand("Nhập kho 2 pin SE2, vốn 150k", { dataset: only22, isAdmin: true, period });
    if (r.draft?.type === "import") {
      expect(r.draft.sku).not.toBe("PIN-IPSE2022");
      expect(r.draft.existingProductId).toBeFalsy();
    }
    const q = parseV3("Giá pin SE3 bao nhiêu", false);
    expect(q.answer).toContain("PIN-IPSE2022");
    expect(q.answer).not.toContain("160.000");
  });

  it.each([
    ["Nhập kho pin XS x2, vốn 210k", 2],
    ["Nhập kho pin XS x 3, vốn 210k", 3],
    ["Nhập kho pin XS 2x, vốn 210k", 2],
    ["Nhập kho pin XS Max x2, vốn 230k", 2],
    ["Nhập kho pin XS, SL: 4, vốn 210k", 4],
    ["Nhập kho pin XS, số lượng 5, vốn 210k", 5],
  ])("SL mọi vị trí dấu phẩy đúng số, không lặng sai: %s", (cmd, qty) => {
    const r = parseV3(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.qty).toBe(qty);
  });

  it("xN token model lạ không thành SL: ốp Fable X7 qty 1", () => {
    const r = parseV3("Nhập kho ốp Fable X7, vốn 30k");
    expect(r.ok, r.answer).toBe(true);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe("OP-FABLEX7");
    expect(r.draft.qty).toBe(1);
  });

  it("dịch vụ câu lệnh: vốn 0 ghi rõ + dịch vụ mới vào Bản nháp kho đúng nhóm", () => {
    const existing = parseV3("Nhập kho 1 vệ sinh máy, vốn 0, giá khách 100k");
    expect(existing.ok, existing.answer).toBe(true);
    if (existing.draft?.type !== "import") throw new Error(existing.answer);
    expect(existing.draft).toMatchObject({ sku: "DV-VS", kind: "dich_vu", cost: 0 });
    for (const cmd of [
      "Nhập kho dịch vụ vệ sinh loa, giá khách 80k",
      "Nhập kho dịch vụ bảo trì máy, giá khách 150k",
      "Nhập kho vệ sinh loa, vốn 0, giá khách 80k",
    ]) {
      const r = parseV3(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      if (r.draft?.type !== "import") throw new Error(r.answer);
      expect(r.draft.kind).toBe("dich_vu");
      expect(r.draft.cost).toBe(0);
      expect(r.draft.preview.kind).toBe("dich_vu");
    }
    // Excel/form dịch vụ vốn 0/trống hợp lệ, âm đỏ.
    expect(buildExcelPreview([H, ["Vệ sinh loa", "Dịch vụ vệ sinh", "DV-VSL", 1, 0, 80000]], v3Products).rows[0].status).toBe("valid");
    expect(validateImportRow({ name: "Bảo trì máy", kind: "dich_vu", sku: "DV-BT", importQty: 1, cost: null, price: 150000 }, v3Products).checkStatus).not.toBe("red");
    expect(buildExcelPreview([H, ["Vệ sinh máy", "Dịch vụ", "DV-VS", 1, -10000, 100000]], v3Products).rows[0].status).toBe("error");
  });

  it.each([
    ["Ốp lưng", "PIN-IPXS"], ["Máy", "PIN-IPXS"], ["Điện thoại", "PIN-IPXS"],
    ["Màn hình", "PIN-IPXS"], ["Cáp sạc", "PIN-IPXS"], ["Nhóm lạ XYZ", "PIN-IPXS"],
    ["Pin iPhone", "OP-IPXS"],
  ])("Excel nhóm lệch/không nhận diện + SKU đã có: đỏ, không cộng tồn lặng (%s + %s)", (group, sku) => {
    const pv = buildExcelPreview([H, ["XS", group, sku, 2, 210000, ""]], v3Products);
    expect(pv.rows[0].status).toBe("error");
    expect(pv.rows[0].group).not.toBe(group); // preview hiện nhóm thật
    expect(planExcelImport(pv, v3Products, { updatePrice: false })).toHaveLength(0);
  });

  it.each([
    ["Pin 16", "Pin iPhone", "PIN-IP16", 2, 400000, ""],
    ["XS", "Ốp lưng", "OP-IPXS", 2, 25000, 79000],
    ["iPhone 16 128GB", "Máy", "350000000000001", 1, 16000000, 19000000],
    ["Màn 12", "Màn hình", "MH-IP12X", 1, 900000, 1500000],
    ["Cáp Type-C", "Cáp sạc", "CAP-TCX", 5, 45000, 119000],
  ])("Excel nhóm dạng tự nhiên hợp lệ không đỏ oan: %s / %s", (name, group, sku, qty, cost, price) => {
    const pv = buildExcelPreview([H, [name, group, sku, qty, cost, price]], v3Products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("valid");
  });

  it("giá ghi rác đỏ cả gốc/khách, trống thật vàng; SL rác đỏ, SL '2 cái' đọc đúng", () => {
    for (const row of [
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "abc"],
      ["XS", "Pin", "PIN-IPXS", 2, "abc", ""],
      ["XS", "Pin", "PIN-IPXS", 2, "210k5", ""],
      ["XS", "Pin", "PIN-IPXS", "abc", 210000, ""],
    ]) {
      const pv = buildExcelPreview([H, row], v3Products);
      expect(pv.rows[0].status, JSON.stringify(row)).toBe("error");
      expect(pv.rows[0].errors.join(" ")).toMatch(/không đọc được/);
      expect(planExcelImport(pv, v3Products, { updatePrice: false })).toHaveLength(0);
    }
    // Trống thật ("", "-", "chưa có") giá khách: vàng đúng câu spec, nhập được.
    for (const blank of ["", "-", "chưa có"]) {
      const pv = buildExcelPreview([H, ["XS", "Pin", "PIN-IPXS", 2, 210000, blank]], v3Products);
      expect(pv.rows[0].status).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    }
    const qtyUnit = buildExcelPreview([H, ["XS", "Pin", "PIN-IPXS", "2 cái", 210000, ""]], v3Products);
    expect(qtyUnit.rows[0]).toMatchObject({ status: "valid", importQty: 2 });
  });

  it("tên lệch SKU đỏ; tên đầy đủ hợp lệ không đỏ oan", () => {
    const bad = buildExcelPreview([H, ["13 prm", "Pin", "PIN-IPXS", 2, 210000, ""]], v3Products);
    expect(bad.rows[0].status).toBe("error");
    expect(bad.rows[0].errors.join(" ")).toMatch(/lệch tên thật/);
    expect(planExcelImport(bad, v3Products, { updatePrice: false })).toHaveLength(0);
    const badSe = buildExcelPreview([H, ["SE2", "Pin", "PIN-IPSE2022", 2, 150000, ""]], v3Products);
    expect(badSe.rows[0].status).toBe("error");
    for (const name of ["XS", "Pin iPhone XS", "Pin XS", "iPhone XS"]) {
      const pv = buildExcelPreview([H, [name, "Pin", "PIN-IPXS", 2, 210000, ""]], v3Products);
      expect(pv.rows[0].status, name).toBe("valid");
    }
    const seOk = buildExcelPreview([H, ["Pin SE3", "Pin iPhone", "PIN-IPSE2022", 2, 160000, 320000]], v3Products);
    expect(seOk.rows[0].status).toBe("valid");
  });

  it("trùng IMEI mọi định dạng ngăn cách: đỏ dòng trùng, plan 1 máy IMEI chuẩn", () => {
    for (const imei2 of ["350000000000099", "3500-0000-0000-099", "3500.0000.0000.099"]) {
      const pv = buildExcelPreview([H,
        ["iPhone 16 128GB", "Điện thoại", "3500 0000 0000 099", 1, 16000000, 19000000],
        ["iPhone 16 128GB", "Điện thoại", imei2, 1, 16000000, 19000000],
      ], v3Products);
      expect(pv.summary.errorRows).toBe(1);
      const plan = planExcelImport(pv, v3Products, { updatePrice: false });
      expect(plan).toHaveLength(1);
      expect(plan[0]).toMatchObject({ sku: "350000000000099", imei: "350000000000099", qty: 1 });
    }
    // SKU ghi khoảng trắng/chữ thường khớp SKU thật, preview mã chuẩn.
    const pv = buildExcelPreview([H, ["XS", "Pin", "pin ipxs", 2, 210000, ""]], v3Products);
    expect(pv.rows[0]).toMatchObject({ status: "valid", sku: "PIN-IPXS", existingId: "pxs" });
  });
});

describe("Vòng 4 — checker vòng 3 NO-GO: hãng khác/SL chữ/thường/SL âm/subset", () => {
  const v4 = (o: Partial<Product>) => product(o);
  const v4Products: Product[] = [
    v4({ id: "pxs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    v4({ id: "pxsm", sku: "PIN-IPXSM", name: "XSM", kind: "pin", cost: 220000, price: 0, qty: 0 }),
    v4({ id: "p11", sku: "PIN-IP11", name: "11", kind: "pin", cost: 240000, price: 0, qty: 0 }),
    v4({ id: "p11p", sku: "PIN-IP11PRO", name: "11 pro", kind: "pin", cost: 270000, price: 0, qty: 0 }),
    v4({ id: "p11prm", sku: "PIN-IP11PRM", name: "11 prm", kind: "pin", cost: 285000, price: 0, qty: 0 }),
    v4({ id: "p12", sku: "PIN-IP12", name: "12", kind: "pin", cost: 280000, price: 0, qty: 0 }),
    v4({ id: "p12p", sku: "PIN-IP12PRO", name: "12 pro", kind: "pin", cost: 300000, price: 0, qty: 0 }),
    v4({ id: "p13", sku: "PIN-IP13", name: "13", kind: "pin", cost: 320000, price: 600000, qty: 2 }),
    v4({ id: "pse22", sku: "PIN-IPSE2022", name: "SE 2022", kind: "pin", cost: 160000, price: 0, qty: 0 }),
    v4({ id: "op11", sku: "OP-IP11", name: "11", kind: "phu_kien", cost: 20000, price: 60000, qty: 5 }),
    // Hãng ngoài iPhone, tên ngắn chỉ model, brand/model trống.
    v4({ id: "pa04", sku: "PIN-SSA04", name: "A04", kind: "pin", cost: 170000, price: 330000, qty: 1 }),
    v4({ id: "mha04", sku: "MH-SSA04", name: "A04", kind: "linh_kien", cost: 500000, price: 900000, qty: 1 }),
    v4({ id: "opa04", sku: "OP-SSA04", name: "A04", kind: "phu_kien", cost: 20000, price: 60000, qty: 5 }),
    v4({ id: "cla04", sku: "CL-SSA04", name: "A04", kind: "cuong_luc", cost: 15000, price: 50000, qty: 9 }),
    v4({ id: "pa16", sku: "PIN-OPA16", name: "A16", kind: "pin", cost: 160000, price: 0, qty: 0 }),
    v4({ id: "pn13", sku: "PIN-XMNOTE13", name: "Note 13", kind: "pin", cost: 210000, price: 0, qty: 0 }),
    v4({ id: "pc55", sku: "PIN-REALMEC55", name: "C55", kind: "pin", cost: 180000, price: 0, qty: 0 }),
    v4({ id: "py36", sku: "PIN-VVY36", name: "Y36", kind: "pin", cost: 175000, price: 0, qty: 0 }),
    v4({ id: "phx8", sku: "PIN-HNX8", name: "X8", kind: "pin", cost: 165000, price: 0, qty: 0 }),
    v4({ id: "pg21", sku: "PIN-NKG21", name: "G21", kind: "pin", cost: 140000, price: 0, qty: 0 }),
    v4({ id: "psp20", sku: "PIN-TCSPARK20", name: "Spark 20", kind: "pin", cost: 155000, price: 0, qty: 0 }),
    v4({ id: "phot40", sku: "PIN-INFINIXHOT40", name: "Hot 40", kind: "pin", cost: 150000, price: 0, qty: 0 }),
    v4({ id: "pnova11", sku: "PIN-HWNOVA11", name: "Nova 11", kind: "pin", cost: 230000, price: 0, qty: 0 }),
    v4({ id: "pnord3", sku: "PIN-ONEPLUSNORD3", name: "Nord 3", kind: "pin", cost: 260000, price: 0, qty: 0 }),
    v4({ id: "ppix8", sku: "PIN-PIXEL8", name: "8", kind: "pin", cost: 340000, price: 0, qty: 0 }),
    v4({ id: "cap", sku: "CAP-TC", name: "Type-C", kind: "phu_kien", cost: 35000, price: 89000, qty: 10 }),
  ];
  const v4Ds: StoreDataset = { ...dataset, products: v4Products };
  const v4Admin: RobotContext = { dataset: v4Ds, isAdmin: true, period };
  const v4Sales: RobotContext = { dataset: v4Ds, isAdmin: false, period };
  const run4 = (cmd: string, ctx: RobotContext = v4Admin) => parseRobotCommand(cmd, ctx) as any;
  const H4 = ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"];

  it.each([
    ["Nhập kho 2 pin Samsung A04, vốn 170k", "PIN-SSA04"],
    ["Nhập kho 2 pin Samsung Galaxy A04, vốn 170k", "PIN-SSA04"],
    ["Nhập kho 2 pin Galaxy A04, vốn 170k", "PIN-SSA04"],
    ["Nhập kho 2 pin Oppo A16, vốn 160k", "PIN-OPA16"],
    ["Nhập kho 2 pin Xiaomi Note 13, vốn 210k", "PIN-XMNOTE13"],
    ["Nhập kho 2 pin Redmi Note 13, vốn 210k", "PIN-XMNOTE13"],
    ["Nhập kho 2 pin Realme C55, vốn 180k", "PIN-REALMEC55"],
    ["Nhập kho 2 pin Vivo Y36, vốn 175k", "PIN-VVY36"],
    ["Nhập kho 2 pin Honor X8, vốn 165k", "PIN-HNX8"],
    ["Nhập kho 2 pin Nokia G21, vốn 140k", "PIN-NKG21"],
    ["Nhập kho 2 pin Tecno Spark 20, vốn 155k", "PIN-TCSPARK20"],
    ["Nhập kho 2 pin Infinix Hot 40, vốn 150k", "PIN-INFINIXHOT40"],
    ["Nhập kho 2 pin Huawei Nova 11, vốn 230k", "PIN-HWNOVA11"],
    ["Nhập kho 2 pin OnePlus Nord 3, vốn 260k", "PIN-ONEPLUSNORD3"],
    ["Nhập kho 2 pin Google Pixel 8, vốn 340k", "PIN-PIXEL8"],
    ["Nhập kho 1 màn hình Samsung A04, vốn 500k", "MH-SSA04"],
    ["Nhập kho 5 ốp lưng Samsung A04, vốn 20k", "OP-SSA04"],
    ["Nhập kho 5 cường lực Samsung A04, vốn 15k", "CL-SSA04"],
  ])("hãng khác tên ngắn khớp SKU thật, không tự sinh: %s -> %s", (cmd, sku) => {
    const before = JSON.stringify(v4Ds);
    const r = run4(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
    expect(JSON.stringify(v4Ds)).toBe(before);
  });

  it("hỏi giá/bán/phiếu hãng khác đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    expect(run4("Giá pin Samsung A04 bao nhiêu").answer).toContain("PIN-SSA04");
    expect(run4("Giá pin Xiaomi Note 13 bao nhiêu").answer).toContain("PIN-XMNOTE13");
    const sellPin = run4("Bán 1 pin Samsung A04");
    expect(sellPin.ok).toBe(false);
    expect(sellPin.warnings.join(" ")).toContain("PIN-SSA04");
    const sellCase = run4("Bán 2 ốp lưng Samsung A04");
    expect(sellCase.ok, sellCase.answer).toBe(true);
    expect(sellCase.answer).toContain("OP-SSA04");
    const ticket = run4("Tạo phiếu thay pin Samsung A04 cho khách Lan, SĐT 0901234567");
    expect(ticket.ok, ticket.answer).toBe(true);
    expect(ticket.draft?.ticket?.parts?.[0]).toMatchObject({ sku: "PIN-SSA04", productId: "pa04" });
    const ticketMh = run4("Tạo phiếu thay màn hình Samsung A04 cho khách Lan, SĐT 0901234567");
    expect(ticketMh.draft?.ticket?.parts?.[0]).toMatchObject({ sku: "MH-SSA04", productId: "mha04" });
    const s = run4("Giá pin Samsung A04 bao nhiêu", v4Sales);
    expect(s.answer).toContain("PIN-SSA04");
    expect(s.answer).not.toContain("170.000");
    expect(run4("Nhập kho 2 pin Samsung A04, vốn 170k", v4Sales).ok).toBe(false);
    const tpl = resolveRobotTicketTemplatePart(v4Ds, { device: "Samsung A04", name: "pin" });
    expect(tpl?.product.sku).toBe("PIN-SSA04");
  });

  it.each([
    "Nhập kho 2 pin Oppo A04, vốn 170k",
    "Nhập kho 2 pin Samsung A05, vốn 170k",
    "Nhập kho 2 pin Samsung A16, vốn 160k",
    "Nhập kho 2 pin Xiaomi A04, vốn 170k",
  ])("lệch hãng/model gần không khớp oan SKU đã có: %s", (cmd) => {
    const r = run4(cmd);
    expect(r.draft?.existingProductId ?? null).toBeNull();
    expect(["PIN-SSA04", "PIN-OPA16"]).not.toContain(r.draft?.sku);
  });

  it.each([
    ["Nhập kho hai viên pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho một viên pin XS, vốn 210k", "PIN-IPXS", 1],
    ["Nhập kho ba viên pin XS, vốn 210k", "PIN-IPXS", 3],
    ["Nhập kho mười hai viên pin XS, vốn 210k", "PIN-IPXS", 12],
    ["Nhập kho pin XS hai viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, SL: hai viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho ba cái ốp lưng Samsung A04, vốn 20k", "OP-SSA04", 3],
    ["Nhập kho hai chiếc màn hình Samsung A04, vốn 500k", "MH-SSA04", 2],
    ["Nhập kho pin XS, SL: x2, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, SL: ×2, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, số lượng: x3, vốn 210k", "PIN-IPXS", 3],
    ["Nhập kho pin XS ×2, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho ×2 pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho 2× pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho mười cáp Type-C, vốn 35k", "CAP-TC", 10],
  ])("SL chữ/nhãn/× mọi vị trí đúng qty + SKU: %s", (cmd, sku, qty) => {
    const r = run4(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.qty).toBe(qty);
    expect(r.warnings.join(" ")).not.toContain("Chưa ghi số lượng");
  });

  it.each([
    ["Nhập kho 2 pin 11 thường, vốn 240k", "PIN-IP11"],
    ["Nhập kho 2 pin 12 thường, vốn 280k", "PIN-IP12"],
    ["Nhập kho 2 pin 13 thường, vốn 320k", "PIN-IP13"],
    ["Nhập kho 2 pin iPhone 11 thường, vốn 240k", "PIN-IP11"],
    ["Nhập kho 2 pin Samsung A04 thường, vốn 170k", "PIN-SSA04"],
    ["Nhập kho 5 ốp lưng 11 thường, vốn 20k", "OP-IP11"],
  ])("model thường = bản base đúng SKU: %s -> %s", (cmd, sku) => {
    const r = run4(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });

  it("thường không nuốt Pro/Max/Plus; hỏi giá/bán bản base đúng SKU", () => {
    expect(run4("Nhập kho 2 pin 11 thường pro, vốn 270k").ok).toBe(false);
    expect(run4("Giá pin 11 thường bao nhiêu").answer).toContain("PIN-IP11");
    expect(run4("Giá pin 11 thường bao nhiêu").answer).not.toContain("PIN-IP11PRO");
    const sell = run4("Bán 1 pin 11 thường");
    expect(sell.ok).toBe(false);
    expect(sell.warnings.join(" ")).toContain("PIN-IP11");
    const ambiguous = run4("Nhập kho 2 pin thường, vốn 240k");
    expect(ambiguous.draft?.existingProductId ?? null).toBeNull();
  });

  it.each([-2, "-2", "−2", "–2", "- 2", "(2)", "2-", "x-2", "-2 cái"])(
    "Excel SL âm mọi dạng đỏ, plan rỗng: %s", (qty) => {
      const pv = buildExcelPreview([H4, ["XS", "Pin", "PIN-IPXS", qty, 210000, ""]], v4Products);
      expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("error");
      expect(pv.rows[0].checkStatus).toBe("red");
      expect(planExcelImport(pv, v4Products, { updatePrice: false })).toHaveLength(0);
    });

  it.each([["+2", 2], ["×2", 2], ["x2", 2], ["2 viên", 2], ["02", 2]])(
    "Excel SL dương dạng lạ đọc đúng: %s", (qty, want) => {
      const pv = buildExcelPreview([H4, ["XS", "Pin", "PIN-IPXS", qty, 210000, ""]], v4Products);
      expect(pv.rows[0]).toMatchObject({ status: "valid", importQty: want });
    });

  it.each([
    ["XS Max", "PIN-IPXS"], ["Pin iPhone XS Max", "PIN-IPXS"],
    ["XS", "PIN-IPXSM"], ["11", "PIN-IP11PRM"], ["11 Pro", "PIN-IP11"],
    ["11 Pro Max", "PIN-IP11PRO"], ["12 Pro", "PIN-IP12"], ["12", "PIN-IP12PRO"],
    ["Oppo A04", "PIN-SSA04"], ["Samsung A16", "PIN-OPA16"],
    ["SE 2022", "PIN-IP11"],
  ])("tên lệch subset/superset/hãng đỏ, không cộng tồn lặng: %s + %s", (name, sku) => {
    const pv = buildExcelPreview([H4, [name, "Pin", sku, 2, 210000, ""]], v4Products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("error");
    expect(planExcelImport(pv, v4Products, { updatePrice: false })).toHaveLength(0);
  });

  it.each([
    ["XS", "PIN-IPXS"], ["Pin iPhone XS", "PIN-IPXS"], ["Pin XS", "PIN-IPXS"],
    ["11 thường", "PIN-IP11"], ["Pin iPhone 11 thường", "PIN-IP11"],
    ["A04", "PIN-SSA04"], ["Samsung A04", "PIN-SSA04"],
    ["Pin Samsung Galaxy A04", "PIN-SSA04"], ["Galaxy A04", "PIN-SSA04"],
    ["SE", "PIN-IPSE2022"],
  ])("tên đúng đầy đủ/thiếu danh từ/họ ngắn hợp lệ không đỏ oan: %s + %s", (name, sku) => {
    const pv = buildExcelPreview([H4, [name, "Pin", sku, 2, 210000, ""]], v4Products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("valid");
    expect(planExcelImport(pv, v4Products, { updatePrice: false })[0]?.sku).toBe(sku);
  });

  it("SE họ ngắn: kho có SE trần riêng thì SE + SKU SE 2022 đỏ; không có thì hợp lệ", () => {
    const withSe = [...v4Products, v4({ id: "pse", sku: "PIN-IPSE", name: "SE", kind: "pin", cost: 140000, price: 0, qty: 0 })];
    const bad = buildExcelPreview([H4, ["SE", "Pin", "PIN-IPSE2022", 2, 160000, ""]], withSe);
    expect(bad.rows[0].status).toBe("error");
    const ok = buildExcelPreview([H4, ["SE", "Pin", "PIN-IPSE2022", 2, 160000, ""]], v4Products);
    expect(ok.rows[0].status).toBe("valid");
    const badYear = buildExcelPreview([H4, ["SE 2022", "Pin", "PIN-IPSE", 2, 140000, ""]], withSe);
    expect(badYear.rows[0].status).toBe("error");
  });

  it("3 đường Samsung A04 vốn 170k cùng SKU/tồn 1->3, không Giỏ TT", () => {
    const cmd = run4("Nhập kho 2 pin Samsung A04, vốn 170k");
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-SSA04", currentQty: 1, importQty: 2, afterQty: 3, cost: 170000 });
    expect(cmd.answer).toContain("Bản nháp kho");
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    const pv = buildExcelPreview([H4, ["A04", "Pin", "PIN-SSA04", 2, 170000, 330000]], v4Products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-SSA04", currentQty: 1, afterQty: 3, status: "valid" });
    const form = validateImportRow(
      { name: "A04", kind: "pin", sku: "PIN-SSA04", existingId: "pa04", importQty: 2, cost: 170000, price: 330000 },
      v4Products);
    expect(form).toMatchObject({ sku: "PIN-SSA04", afterQty: 3, checkStatus: "green" });
  });
});

describe("Vòng 5 — checker vòng 4 NO-GO: dòng con Redmi/POCO/Mi + ZTE/SL nhãn-đơn vị/Excel Tồn+SL nhập", () => {
  const v5 = (o: Partial<Product>) => product(o);
  const v5Products: Product[] = [
    v5({ id: "pxs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    v5({ id: "pn13", sku: "PIN-XMNOTE13", name: "Note 13", kind: "pin", cost: 210000, price: 0, qty: 0 }),
    v5({ id: "pn13p", sku: "PIN-XMNOTE13PRO", name: "Note 13 Pro", kind: "pin", cost: 240000, price: 0, qty: 0 }),
    v5({ id: "p13c", sku: "PIN-XM13C", name: "13C", kind: "pin", cost: 180000, price: 360000, qty: 2 }),
    v5({ id: "px6", sku: "PIN-XMX6", name: "X6", kind: "pin", cost: 220000, price: 0, qty: 1 }),
    v5({ id: "pzte", sku: "PIN-ZTEA75", name: "A75", kind: "pin", cost: 150000, price: 0, qty: 0 }),
    v5({ id: "plg", sku: "PIN-LGK42", name: "K42", kind: "pin", cost: 130000, price: 0, qty: 0 }),
    v5({ id: "phtc", sku: "PIN-HTCU23", name: "U23", kind: "pin", cost: 190000, price: 0, qty: 0 }),
    v5({ id: "mhn13p", sku: "MH-XMNOTE13PRO", name: "Note 13 Pro", kind: "linh_kien", cost: 1100000, price: 1800000, qty: 1 }),
    v5({ id: "op13c", sku: "OP-XM13C", name: "13C", kind: "phu_kien", cost: 20000, price: 60000, qty: 5 }),
    v5({ id: "clx6", sku: "CL-XMX6", name: "X6", kind: "cuong_luc", cost: 15000, price: 50000, qty: 9 }),
    v5({ id: "cap", sku: "CAP-TC", name: "Type-C", kind: "phu_kien", cost: 35000, price: 89000, qty: 10 }),
    v5({ id: "cu5v", sku: "CU-5V2A", name: "5V 2A", kind: "phu_kien", cost: 40000, price: 90000, qty: 4 }),
  ];
  const v5Ds: StoreDataset = { ...dataset, products: v5Products };
  const run5 = (cmd: string, isAdmin = true) =>
    parseRobotCommand(cmd, { dataset: v5Ds, isAdmin, period }) as any;

  it.each([
    ["Nhập kho 2 pin Xiaomi Redmi Note 13 Pro, vốn 240k", "PIN-XMNOTE13PRO"],
    ["Nhập kho 2 pin Redmi Note 13 Pro, vốn 240k", "PIN-XMNOTE13PRO"],
    ["Nhập kho 2 pin Xiaomi Note 13 Pro, vốn 240k", "PIN-XMNOTE13PRO"],
    ["Nhập kho 2 pin Mi Note 13 Pro, vốn 240k", "PIN-XMNOTE13PRO"],
    ["Nhập kho 2 pin POCO Note 13 Pro, vốn 240k", "PIN-XMNOTE13PRO"],
    ["Nhập kho 2 pin Redmi 13C, vốn 180k", "PIN-XM13C"],
    ["Nhập kho 2 pin Mi 13C, vốn 180k", "PIN-XM13C"],
    ["Nhập kho 2 pin Xiaomi 13C, vốn 180k", "PIN-XM13C"],
    ["Nhập kho 2 pin POCO 13C, vốn 180k", "PIN-XM13C"],
    ["Nhập kho 2 pin POCO X6, vốn 220k", "PIN-XMX6"],
    ["Nhập kho 2 pin Redmi X6, vốn 220k", "PIN-XMX6"],
    ["Nhập kho 2 pin Xiaomi X6, vốn 220k", "PIN-XMX6"],
    ["Nhập kho 2 pin ZTE A75, vốn 150k", "PIN-ZTEA75"],
    ["Nhập kho 2 pin LG K42, vốn 130k", "PIN-LGK42"],
    ["Nhập kho 2 pin HTC U23, vốn 190k", "PIN-HTCU23"],
    ["Nhập kho 1 màn hình Redmi Note 13 Pro, vốn 1100k", "MH-XMNOTE13PRO"],
    ["Nhập kho 5 ốp lưng Redmi 13C, vốn 20k", "OP-XM13C"],
    ["Nhập kho 5 ốp lưng Mi 13C, vốn 20k", "OP-XM13C"],
    ["Nhập kho 5 cường lực POCO X6, vốn 15k", "CL-XMX6"],
  ])("dòng con/hãng SKU đầy đủ khớp SKU thật mọi nhóm, không tự sinh: %s -> %s", (cmd, sku) => {
    const before = JSON.stringify(v5Ds);
    const r = run5(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
    expect(JSON.stringify(v5Ds)).toBe(before);
  });

  it("hỏi giá/bán/phiếu/tab Phiếu dòng con + ZTE đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    for (const [cmd, sku] of [
      ["Giá pin Redmi 13C bao nhiêu", "PIN-XM13C"],
      ["Giá pin Mi 13C bao nhiêu", "PIN-XM13C"],
      ["Giá pin POCO X6 bao nhiêu", "PIN-XMX6"],
      ["Giá pin ZTE A75 bao nhiêu", "PIN-ZTEA75"],
      ["Giá pin Redmi Note 13 Pro bao nhiêu", "PIN-XMNOTE13PRO"],
    ] as const) expect(run5(cmd).answer, cmd).toContain(sku);
    const sell = run5("Bán 1 pin Redmi 13C");
    expect(sell.warnings.join(" ")).toContain("PIN-XM13C");
    const sellCase = run5("Bán 2 ốp lưng Mi 13C");
    expect(sellCase.ok, sellCase.answer).toBe(true);
    expect(sellCase.answer).toContain("OP-XM13C");
    const ticket = run5("Tạo phiếu thay pin Redmi 13C cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" ")).toContain("PIN-XM13C");
    const ticketZte = run5("Tạo phiếu thay pin ZTE A75 cho khách Lan, SĐT 0901234567");
    expect(ticketZte.answer + ticketZte.warnings.join(" ")).toContain("PIN-ZTEA75");
    const tpl = resolveRobotTicketTemplatePart(v5Ds, { device: "Redmi 13C", name: "pin" });
    expect(tpl?.product.sku).toBe("PIN-XM13C");
    const tplPoco = resolveRobotTicketTemplatePart(v5Ds, { device: "POCO X6", name: "pin" });
    expect(tplPoco?.product.sku).toBe("PIN-XMX6");
    const s = run5("Giá pin Redmi 13C bao nhiêu", false);
    expect(s.answer).toContain("PIN-XM13C");
    expect(s.answer).not.toContain("180.000");
    expect(run5("Nhập kho 2 pin Redmi 13C, vốn 180k", false).ok).toBe(false);
  });

  it.each([
    "Nhập kho 2 pin Oppo 13C, vốn 180k",
    "Nhập kho 2 pin Samsung X6, vốn 220k",
    "Nhập kho 2 pin Redmi 13, vốn 180k",
    "Nhập kho 2 pin POCO X7, vốn 220k",
    "Nhập kho 2 pin ZTE A76, vốn 150k",
    "Nhập kho 2 pin Xiaomi Note 13 Pro Max, vốn 240k",
  ])("lệch hãng/model gần không khớp oan, không tự sinh vào SKU đã có: %s", (cmd) => {
    const r = run5(cmd);
    expect(r.draft?.existingProductId ?? null, `${cmd} :: ${r.answer}`).toBeNull();
  });

  it.each([
    ["Nhập kho pin XS, SL 2 viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, SL: 2 viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, số lượng 2 viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, số lượng: hai viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, SL hai viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, SL x2 viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, SL: x2 cái, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS x2 viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS x2 cái, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho x2 viên pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho 2v pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS 2v, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, 2v, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, SL 2v, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho 2viên pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS 2viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin Redmi 13C, SL 3 viên, vốn 180k", "PIN-XM13C", 3],
    ["Nhập kho pin POCO X6 x2 viên, vốn 220k", "PIN-XMX6", 2],
    ["Nhập kho 3v pin ZTE A75, vốn 150k", "PIN-ZTEA75", 3],
    ["Nhập kho 5 cường lực POCO X6, SL 5 tấm, vốn 15k", "CL-XMX6", 5],
  ])("SL nhãn/xN+đơn vị/số dính đơn vị qty đúng, tên không dính viên, không tự sinh: %s", (cmd, sku, qty) => {
    const r = run5(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.draft?.qty).toBe(qty);
    expect(r.draft?.name).not.toMatch(/viên|vien/i);
  });

  it("điện áp 5V không thành SL; model X6/13C không thành SL", () => {
    const r = run5("Nhập kho 2 củ sạc 5V 2A, vốn 40k");
    expect(r.ok, r.answer).toBe(true);
    expect(r.draft?.sku).toBe("CU-5V2A");
    expect(r.draft?.qty).toBe(2);
    const poco = run5("Nhập kho pin POCO X6, vốn 220k");
    expect(poco.draft?.sku).toBe("PIN-XMX6");
    expect(poco.draft?.qty).toBe(1);
  });

  it.each([
    [["Hàng hóa", "Nhóm", "SKU", "Tồn hiện tại", "SL nhập", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
    [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Tồn hiện tại", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 2, 99, 210000, ""]],
    [["Hàng hóa", "Nhóm", "SKU", "Tồn kho", "Số lượng nhập kho", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
    [["Hàng hóa", "Nhóm", "SKU", "Tồn", "SL nhập kho", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
    [["Hàng hóa", "Nhóm", "SKU", "Tồn đầu kỳ", "Số lượng nhập thêm", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
    [["Hàng hóa", "Nhóm", "SKU", "SL tồn", "SL nhập thêm", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
    [["Hàng hóa", "Nhóm", "SKU", "Tồn hiện tại", "Số lượng", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
    [["Hàng hóa", "Nhóm", "SKU", "Tồn hiện tại", "SL", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
  ] as any[])("Excel cả Tồn + SL nhập mọi thứ tự/biến thể: importQty = SL nhập, tồn chỉ đối chiếu: %j", (hdr, row) => {
    const pv = buildExcelPreview([hdr, row], v5Products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(pv.rows[0].afterQty).toBe(2);
    expect(planExcelImport(pv, v5Products, { updatePrice: false })[0]?.qty).toBe(2);
    expect(pv.mapping.map((m) => m.field)).toContain("SL nhập");
  });

  it("Excel Tồn sau nhập ambiguous hỏi chọn stock, manual xong plan SL nhập (vòng58)", () => {
    const grid: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "Tồn sau nhập", "SL nhập", "Tồn hiện tại", "Giá gốc", "Giá khách"],
      ["XS", "Pin", "PIN-IPXS", 101, 2, 99, 210000, ""]];
    const manual = expectAskThenManual(grid, v5Products, "Tồn sau nhập", "ignore");
    expect(manual.rows[0].importQty).toBe(2);
    expect(planExcelImport(manual, v5Products, { updatePrice: false })[0]?.qty).toBe(2);
  });

  it("Excel chỉ cột Tồn giữ luật cũ; thiếu giá khách vẫn vàng nhập được khi có cả Tồn+SL nhập", () => {
    // Vòng58: Tồn hiện tại là stock đối chiếu, không tự làm SL nhập.
    expect(() => buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Tồn hiện tại", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 2, 210000, ""]],
      v5Products)).toThrow(/thiếu cột/);
    const both = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Tồn hiện tại", "SL nhập", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000]],
      v5Products);
    expect(both.rows[0].status).toBe("valid");
    expect(both.rows[0].checkStatus).toBe("yellow");
    expect(both.rows[0].warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(both.rows[0].info.join(" ")).toContain("chỉ đối chiếu");
    expect(planExcelImport(both, v5Products, { updatePrice: false })[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, price: 0 });
  });

  it("3 đường Redmi 13C cùng SKU/tồn 2->4 giữ giá khách, không Giỏ TT", () => {
    const cmd = run5("Nhập kho 2 pin Redmi 13C, vốn 180k");
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-XM13C", currentQty: 2, importQty: 2, afterQty: 4, cost: 180000, price: 360000 });
    expect(cmd.answer).toContain("Bản nháp kho");
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Tồn hiện tại", "SL nhập", "Giá gốc", "Giá khách"],
       ["Redmi 13C", "Pin", "PIN-XM13C", 99, 2, 180000, ""]], v5Products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-XM13C", currentQty: 2, importQty: 2, afterQty: 4, status: "valid" });
    const form = validateImportRow(
      { name: "Redmi 13C", kind: "pin", sku: "PIN-XM13C", existingId: "p13c", importQty: 2, cost: 180000, price: null },
      v5Products);
    expect(form).toMatchObject({ sku: "PIN-XM13C", afterQty: 4, price: 360000, checkStatus: "yellow" }); // vòng58 thiếu Giá khách vàng, giữ giá cũ
  });
});

describe("Vòng 6 — model chữ/hậu tố +/dòng con tự đứng, SL nhãn nhập/dash/pcs, Excel nhóm/SL 2.0 (checker vòng 5)", () => {
  const v6Products: Product[] = [
    product({ id: "pxs6", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "pair6", sku: "PIN-IPAIR", name: "Air", kind: "pin", cost: 500000, price: 0, qty: 0 }),
    product({ id: "opair6", sku: "OP-IPAIR", name: "Air", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
    product({ id: "mhair6", sku: "MH-IPAIR", name: "Air", kind: "linh_kien", cost: 1500000, price: 2200000, qty: 1 }),
    product({ id: "clair6", sku: "CL-IPAIR", name: "Air", kind: "cuong_luc", cost: 15000, price: 50000, qty: 9 }),
    product({ id: "p17air6", sku: "PIN-IP17AIR", name: "17 Air", kind: "pin", cost: 480000, price: 0, qty: 0 }),
    product({ id: "prm6", sku: "PIN-REALME12PROPLUS", name: "12 Pro+", kind: "pin", cost: 270000, price: 0, qty: 0 }),
    product({ id: "ppix6", sku: "PIN-PIXEL9PRO", name: "9 Pro", kind: "pin", cost: 430000, price: 0, qty: 0 }),
    product({ id: "ppixfold6", sku: "PIN-PIXELFOLD", name: "Fold", kind: "pin", cost: 600000, price: 0, qty: 0 }),
    product({ id: "pm6pro6", sku: "PIN-XMM6PRO", name: "M6 Pro", kind: "pin", cost: 230000, price: 0, qty: 0 }),
    product({ id: "mhm6pro6", sku: "MH-XMM6PRO", name: "M6 Pro", kind: "linh_kien", cost: 900000, price: 1400000, qty: 1 }),
    product({ id: "pmix6", sku: "PIN-XMMIXFLIP", name: "Mix Flip", kind: "pin", cost: 520000, price: 0, qty: 0 }),
    product({ id: "p11lite6", sku: "PIN-XM11LITE", name: "11 Lite", kind: "pin", cost: 210000, price: 0, qty: 0 }),
    product({ id: "ps23fe6", sku: "PIN-SSS23FE", name: "S23 FE", kind: "pin", cost: 300000, price: 0, qty: 0 }),
    product({ id: "cap6", sku: "CAP-TC", name: "Type-C", kind: "phu_kien", cost: 35000, price: 89000, qty: 10 }),
    product({ id: "vs6", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
  ];
  const v6Ds: StoreDataset = { ...dataset, products: v6Products };
  const run6 = (cmd: string, isAdmin = true) =>
    parseRobotCommand(cmd, { dataset: v6Ds, isAdmin, period: { year: 2026, month: 12 } }) as any;

  it.each([
    ["Nhập kho 2 pin iPhone Air, vốn 500k", "PIN-IPAIR"],
    ["Nhập kho 2 pin ip air, vốn 500k", "PIN-IPAIR"],
    ["Nhập kho 5 ốp lưng iPhone Air, vốn 30k", "OP-IPAIR"],
    ["Nhập kho 1 màn hình iPhone Air, vốn 1500k", "MH-IPAIR"],
    ["Nhập kho 10 cường lực iPhone Air, vốn 15k", "CL-IPAIR"],
    ["Nhập kho 2 pin iPhone 17 Air, vốn 480k", "PIN-IP17AIR"],
    ["Nhập kho 2 pin 17 Air, vốn 480k", "PIN-IP17AIR"],
    ["Nhập kho 2 pin Realme 12 Pro+, vốn 270k", "PIN-REALME12PROPLUS"],
    ["Nhập kho 2 pin Realme 12 Pro Plus, vốn 270k", "PIN-REALME12PROPLUS"],
    ["Nhập kho 2 pin Pixel 9 Pro, vốn 430k", "PIN-PIXEL9PRO"],
    ["Nhập kho 2 pin Google Pixel 9 Pro, vốn 430k", "PIN-PIXEL9PRO"],
    ["Nhập kho 2 pin Pixel Fold, vốn 600k", "PIN-PIXELFOLD"],
    ["Nhập kho 2 pin Xiaomi Mix Flip, vốn 520k", "PIN-XMMIXFLIP"],
    ["Nhập kho 2 pin Mix Flip, vốn 520k", "PIN-XMMIXFLIP"],
    ["Nhập kho 2 pin POCO M6 Pro, vốn 230k", "PIN-XMM6PRO"],
    ["Nhập kho 2 pin Mi 11 Lite, vốn 210k", "PIN-XM11LITE"],
    ["Nhập kho 2 pin Samsung S23 FE, vốn 300k", "PIN-SSS23FE"],
  ])("model chữ/+/dòng con tự đứng khớp SKU thật, không tự sinh: %s", (cmd, sku) => {
    const r = run6(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });

  it.each([
    "Nhập kho 2 pin POCO M6, vốn 230k",
    "Nhập kho 2 pin Pixel 9, vốn 430k",
    "Nhập kho 2 pin Realme 12 Pro, vốn 270k",
    "Nhập kho 2 pin Realme 12, vốn 270k",
    "Nhập kho 2 pin iPhone 17, vốn 480k",
    "Nhập kho 2 pin Mi 11, vốn 210k",
    "Nhập kho 2 pin Samsung S23, vốn 300k",
    "Nhập kho 2 pin Oppo 9 Pro, vốn 430k",
  ])("thiếu hậu tố/lệch hãng: không lặng vào bản cao hơn: %s", (cmd) => {
    const r = run6(cmd);
    expect(r.draft?.existingProductId ?? null, `${cmd} :: ${r.answer}`).toBeNull();
  });

  it("hỏi giá/bán/phiếu/tab Phiếu Air + Pixel + Pro+ đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    expect(run6("Giá pin iPhone Air bao nhiêu").answer).toContain("PIN-IPAIR");
    expect(run6("Giá pin Pixel 9 Pro bao nhiêu").answer).toContain("PIN-PIXEL9PRO");
    expect(run6("Giá pin Realme 12 Pro+ bao nhiêu").answer).toContain("PIN-REALME12PROPLUS");
    expect(run6("Bán 1 pin Pixel 9 Pro").warnings.join(" ")).toContain("PIN-PIXEL9PRO");
    const sellCase = run6("Bán 2 ốp lưng iPhone Air");
    expect(sellCase.ok, sellCase.answer).toBe(true);
    expect(sellCase.answer).toContain("OP-IPAIR");
    const ticket = run6("Tạo phiếu thay pin iPhone Air cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" ")).toContain("PIN-IPAIR");
    expect(resolveRobotTicketTemplatePart(v6Ds, { device: "Pixel 9 Pro", name: "pin" })?.product.sku)
      .toBe("PIN-PIXEL9PRO");
    expect(resolveRobotTicketTemplatePart(v6Ds, { device: "iPhone Air", name: "pin" })?.product.sku)
      .toBe("PIN-IPAIR");
    const s = run6("Giá pin iPhone Air bao nhiêu", false);
    expect(s.answer).toContain("PIN-IPAIR");
    expect(s.answer).not.toContain("500.000");
    expect(run6("Nhập kho 2 pin iPhone Air, vốn 500k", false).ok).toBe(false);
  });

  it.each([
    ["Nhập kho pin XS, số lượng nhập 2, vốn 210k", 2],
    ["Nhập kho pin XS, số lượng nhập kho 2, vốn 210k", 2],
    ["Nhập kho pin XS, SL nhập 2, vốn 210k", 2],
    ["Nhập kho pin XS, SL nhập kho: 2 viên, vốn 210k", 2],
    ["Nhập kho pin XS, số lượng mua vào hai, vốn 210k", 2],
    ["Nhập kho pin XS - 2 viên, vốn 210k", 2],
    ["Nhập kho pin XS – 2 cái, vốn 210k", 2],
    ["Nhập kho pin XS — SL 2, vốn 210k", 2],
    ["Nhập kho pin XS - x2, vốn 210k", 2],
    ["Nhập kho 2 viên - pin XS, vốn 210k", 2],
    ["Nhập kho 2pcs pin XS, vốn 210k", 2],
    ["Nhập kho 2 pcs pin XS, vốn 210k", 2],
    ["Nhập kho pin XS 2pcs, vốn 210k", 2],
    ["Nhập kho pin XS, 2 pcs, vốn 210k", 2],
    ["Nhập kho pin XS, SL 2 pcs, vốn 210k", 2],
    ["Nhập kho pin XS x2 pcs, vốn 210k", 2],
    ["Nhập kho hai pcs pin XS, vốn 210k", 2],
    ["Nhập kho một cặp pin XS, vốn 210k", 2],
    ["Nhập kho pin XS một cặp, vốn 210k", 2],
    ["Nhập kho pin XS, SL một cặp, vốn 210k", 2],
  ])("SL nhãn nhập/dash/pcs/cặp qty đúng + SKU thật: %s", (cmd, qty) => {
    const r = run6(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.draft?.qty).toBe(qty);
  });

  const H6 = ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"];
  it.each([
    ["Linh kiện sửa chữa", ["M6 Pro", "Linh kiện sửa chữa", "MH-XMM6PRO", 1, 900000, 1400000], "MH-XMM6PRO"],
    ["Linh kiện điện thoại", ["M6 Pro", "Linh kiện điện thoại", "MH-XMM6PRO", 1, 900000, 1400000], "MH-XMM6PRO"],
    ["Màn hình sửa chữa", ["M6 Pro", "Màn hình sửa chữa", "MH-XMM6PRO", 1, 900000, 1400000], "MH-XMM6PRO"],
    ["Phụ kiện điện thoại", ["Air", "Phụ kiện điện thoại", "OP-IPAIR", 5, 30000, 80000], "OP-IPAIR"],
    ["Phụ kiện sửa chữa", ["Air", "Phụ kiện sửa chữa", "OP-IPAIR", 5, 30000, 80000], "OP-IPAIR"],
    ["Pin điện thoại", ["Air", "Pin điện thoại", "PIN-IPAIR", 2, 500000, ""], "PIN-IPAIR"],
    ["Pin sửa chữa", ["Air", "Pin sửa chữa", "PIN-IPAIR", 2, 500000, ""], "PIN-IPAIR"],
    ["Dịch vụ sửa chữa", ["Vệ sinh loa", "Dịch vụ sửa chữa", "DV-VSL", 1, 0, 80000], "DV-VSL"],
    ["Cường lực điện thoại", ["Air", "Cường lực điện thoại", "CL-IPAIR", 10, 15000, 50000], "CL-IPAIR"],
    ["Sạc dự phòng", ["10000mAh", "Sạc dự phòng", "SDP-10000", 2, 180000, ""], "SDP-10000"],
  ])("Excel nhóm tự nhiên toàn họ hợp lệ: %s", (_l, row, sku) => {
    const pv = buildExcelPreview([H6, row], v6Products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("valid");
    expect(planExcelImport(pv, v6Products, { updatePrice: false })[0]?.sku).toBe(sku);
  });

  it.each([
    ["nhóm Ốp lưng lệch SKU pin Air", ["Air", "Ốp lưng", "PIN-IPAIR", 2, 500000, ""]],
    ["nhóm Điện thoại lệch SKU pin Air", ["Air", "Điện thoại", "PIN-IPAIR", 2, 500000, ""]],
    ["nhóm Dịch vụ sửa chữa lệch SKU màn", ["M6 Pro", "Dịch vụ sửa chữa", "MH-XMM6PRO", 1, 900000, 1400000]],
    ["tên M6 lệch SKU M6 Pro", ["M6", "Pin", "PIN-XMM6PRO", 2, 230000, ""]],
    ["tên 12 Pro lệch SKU 12 Pro+", ["12 Pro", "Pin", "PIN-REALME12PROPLUS", 2, 270000, ""]],
    ["tên Pixel 9 lệch SKU 9 Pro", ["Pixel 9", "Pin", "PIN-PIXEL9PRO", 2, 430000, ""]],
    ["SL lẻ 2.5", ["XS", "Pin", "PIN-IPXS", "2.5", 210000, ""]],
    ["SL lẻ 2,5", ["XS", "Pin", "PIN-IPXS", "2,5", 210000, ""]],
  ])("Excel lệch nhóm/tên/SL lẻ vẫn đỏ, plan rỗng: %s", (_l, row) => {
    const pv = buildExcelPreview([H6, row], v6Products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("error");
    expect(planExcelImport(pv, v6Products, { updatePrice: false })).toHaveLength(0);
  });

  it.each([
    ["2.0", 2], ["2,0", 2], ["2.00", 2], ["+2.0", 2], ["2.0 cái", 2],
    ["2,0 viên", 2], ["2pcs", 2], ["2 pcs", 2], ["x2pcs", 2], [2.0, 2],
  ])("Excel SL nguyên dạng %s đọc đúng %i, thiếu giá khách vàng nhập được", (qtyCell, qty) => {
    const pv = buildExcelPreview([H6, ["XS", "Pin", "PIN-IPXS", qtyCell, 210000, ""]], v6Products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("valid");
    expect(pv.rows[0].importQty).toBe(qty);
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, v6Products, { updatePrice: false })[0]).toMatchObject({ sku: "PIN-IPXS", qty, price: 0 });
  });

  it("3 đường iPhone Air cùng SKU/tồn 0->2 vàng thiếu giá khách; hủy không đổi dataset", () => {
    const before = JSON.stringify(v6Ds);
    const cmd = run6("Nhập kho 2 pin iPhone Air, vốn 500k");
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-IPAIR", currentQty: 0, importQty: 2, afterQty: 2, cost: 500000, checkStatus: "yellow" });
    expect(cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(cmd.answer).toContain("Bản nháp kho");
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    const pv = buildExcelPreview([H6, ["Air", "Pin điện thoại", "PIN-IPAIR", "2.0", 500000, ""]], v6Products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-IPAIR", currentQty: 0, importQty: 2, afterQty: 2, status: "valid", checkStatus: "yellow" });
    const form = validateImportRow(
      { name: "Air", kind: "pin", sku: "PIN-IPAIR", existingId: "pair6", importQty: 2, cost: 500000, price: null },
      v6Products);
    expect(form).toMatchObject({ sku: "PIN-IPAIR", afterQty: 2, checkStatus: "yellow" });
    expect(JSON.stringify(v6Ds)).toBe(before);
    const plan = planExcelImport(pv, v6Products, { updatePrice: false });
    expect(Object.keys(plan[0]).sort()).toEqual(["cost", "id", "kind", "name", "price", "qty", "sku"]);
  });
});

describe("Vòng 7 — gạch + SL chữ, ngoặc xN/SL, Excel cột SL đặt/mua/nhập (checker vòng 6)", () => {
  const v7Products: Product[] = [
    product({ id: "pxs7", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "px67", sku: "PIN-XMX6", name: "X6", kind: "pin", cost: 220000, price: 0, qty: 1 }),
    product({ id: "cap7", sku: "CAP-TC", name: "Type-C", kind: "phu_kien", cost: 35000, price: 89000, qty: 10 }),
    product({ id: "op127", sku: "OP-IP12", name: "Ốp lưng iPhone 12", kind: "phu_kien", cost: 30000, price: 99000, qty: 8 }),
    product({ id: "vs7", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
  ];
  const v7Ds: StoreDataset = { ...dataset, products: v7Products };
  const run7 = (cmd: string, isAdmin = true) =>
    parseRobotCommand(cmd, { dataset: v7Ds, isAdmin, period: { year: 2026, month: 12 } }) as any;

  it.each([
    ["Nhập kho pin XS – hai viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS — hai viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS - hai viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS – ba cái, vốn 210k", "PIN-IPXS", 3],
    ["Nhập kho pin XS — 2 viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho hai viên – pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho hai viên — pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho 2 viên - pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho – hai pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS – hai, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS — 2, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS – SL hai viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS — số lượng hai, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS–hai viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS—2 viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS-2 viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS–x2, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS -hai viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho cáp Type-C – hai sợi, vốn 35k", "CAP-TC", 2],
    ["Nhập kho hai sợi — cáp Type-C, vốn 35k", "CAP-TC", 2],
  ])("gạch mọi dạng + SL chữ/số mọi vị trí qty đúng + SKU thật: %s", (cmd, sku, qty) => {
    const r = run7(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.draft?.qty).toBe(qty);
    expect(r.answer).not.toContain("tự sinh");
  });

  it.each([
    ["Nhập kho pin XS (x2), vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS [x2], vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS {x2}, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS <x2>, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS (SL 2), vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS [SL: 2 viên], vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS {số lượng nhập hai}, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS <qty 2 pcs>, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS (hai viên), vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS [2 viên], vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS (2), vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS [hai], vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS (một cặp), vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS (x2 viên), vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS (2x), vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho (x2) pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho [hai viên] pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS (x2, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS x2), vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho cáp Type-C (x3), vốn 35k", "CAP-TC", 3],
  ])("xN/SL trong ngoặc mọi dạng gắn SKU thật + qty đúng: %s", (cmd, sku, qty) => {
    const r = run7(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.draft?.qty).toBe(qty);
    expect(r.answer).not.toContain("tự sinh");
  });

  it("ngoặc model sau hãng giữ model; SL âm/khoảng vẫn chặn; bán/hỏi/SALES đúng SKU", () => {
    const poco = run7("Nhập kho 2 pin POCO (X6), vốn 220k");
    expect(poco.draft?.sku, poco.answer).toBe("PIN-XMX6");
    expect(poco.draft?.qty).toBe(2);
    for (const cmd of [
      "Nhập kho pin XS (x-2), vốn 210k",
      "Nhập kho pin XS (-2), vốn 210k",
      "Nhập kho pin XS -2 viên, vốn 210k",
      "Nhập kho 2-3 viên pin XS, vốn 210k",
    ]) {
      const r = run7(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
      expect(r.draft?.existingProductId ?? null).toBeNull();
    }
    const sellPin = run7("Bán pin POCO X6 (x2)");
    expect(sellPin.ok).toBe(false);
    expect(sellPin.answer + sellPin.warnings.join(" ")).toContain("PIN-XMX6");
    const sell = run7("Bán ốp lưng iPhone 12 (x2) trả đủ");
    expect(sell.ok, sell.answer).toBe(true);
    expect(sell.answer).toContain("OP-IP12");
    const sellDash = run7("Bán ốp lưng iPhone 12 – hai cái trả đủ");
    expect(sellDash.ok, sellDash.answer).toBe(true);
    expect(sellDash.answer).toContain("OP-IP12");
    const s = run7("Giá pin XS bao nhiêu", false);
    expect(s.answer).toContain("PIN-IPXS");
    expect(s.answer).not.toContain("200.000");
    expect(run7("Nhập kho pin XS (x2), vốn 210k", false).ok).toBe(false);
  });

  const qtyColCases: Array<[string, string]> = [
    ["SL đặt hàng", "Tồn hiện tại"],
    ["Số lượng đặt hàng", "Tồn kho"], ["SL đặt", "Tồn"],
    ["Số lượng đặt", "SL tồn kho"], ["Đặt hàng SL", "Tồn đầu kỳ"],
    ["SL mua hàng", "Tồn hiện tại"], ["Số lượng mua vào", "Tồn"],
    ["SL mua vào kho", "Hiện có"], ["SL nhập vào kho", "Tồn kho"],
    ["Số lượng vào kho", "Tồn hiện tại"], ["SL vào kho", "Tồn"],
    ["SL về kho", "Tồn kho"], ["SL hàng về", "Tồn"],
    ["SL nhận hàng", "Tồn hiện tại"], ["SL cần nhập", "Tồn"],
    ["Số lượng cần mua", "Tồn kho"], ["SL yêu cầu nhập", "Tồn"],
    ["SL kế hoạch nhập", "Tồn hiện tại"], ["SL dự kiến nhập", "Tồn"],
    ["SL theo đơn hàng", "Tồn kho"], ["Order qty", "Tồn hiện tại"],
    ["Qty ordered", "Tồn"], ["Purchase quantity", "Tồn kho"],
    ["Import quantity", "Tồn hiện tại"], ["SL đặt hàng (pcs)", "Tồn"],
    ["sl dat hang", "ton hien tai"], ["SL ĐẶT HÀNG", "TỒN HIỆN TẠI"],
  ];
  it.each(qtyColCases)("Excel cột %s ưu tiên hơn cột %s: importQty 2, tồn 99 chỉ đối chiếu", (qtyHdr, stockHdr) => {
    const pv = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", qtyHdr, stockHdr, "Giá gốc", "Giá khách"],
      ["XS", "Pin", "PIN-IPXS", 2, 99, 210000, ""],
    ], v7Products);
    expect(pv.rows[0].status, `${qtyHdr}/${stockHdr} :: ${JSON.stringify(pv.rows[0])}`).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.rows[0].info.join(" ")).toContain("chỉ đối chiếu");
    expect(planExcelImport(pv, v7Products, { updatePrice: false })[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, price: 0 });
  });

  it("Excel chỉ SL đặt hàng / chỉ Tồn / giá đặt hàng + đơn vị tính không cướp SL", () => {
    const onlyOrder = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "SL đặt hàng", "Giá gốc", "Giá khách"],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, ""],
    ], v7Products);
    expect(onlyOrder.rows[0].importQty).toBe(2);
    const reversed = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Tồn hiện tại", "SL đặt hàng", "Giá gốc", "Giá khách"],
      ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""],
    ], v7Products);
    expect(reversed.rows[0].importQty).toBe(2);
    expect(planExcelImport(reversed, v7Products, { updatePrice: false })[0]?.qty).toBe(2);
    expect(() => buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Tồn hiện tại", "Giá gốc", "Giá khách"],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, ""],
    ], v7Products)).toThrow(/thiếu cột/); // vòng58 stock không tự làm SL nhập
    const priceCol = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Đơn giá đặt hàng", "SL đặt hàng", "Tồn hiện tại", "Đơn vị tính", "Giá khách"],
      ["XS", "Pin", "PIN-IPXS", 210000, 2, 99, "viên", ""],
    ], v7Products);
    expect(priceCol.rows[0].status, JSON.stringify(priceCol.rows[0])).toBe("valid");
    expect(priceCol.rows[0].importQty).toBe(2);
    // Đơn giá đặt hàng là giá gốc file 210k (không phải giá khách);
    // khác giá đang lưu 200k thì cảnh báo GIỮ giá cũ rõ (vòng 2 §4.6).
    expect(priceCol.rows[0].cost).toBe(210000);
    expect(priceCol.rows[0].warnings.join(" ")).toContain("210.000");
    expect(priceCol.rows[0].warnings.join(" ")).toContain("GIỮ giá gốc đang lưu");
    expect(planExcelImport(priceCol, v7Products, { updatePrice: false })[0]?.qty).toBe(2);
  });

  it("3 đường XS (x2)/gạch/Excel SL đặt hàng cùng SKU tồn 0->2 vàng; hủy không đổi dataset", () => {
    const before = JSON.stringify(v7Ds);
    for (const cmd of ["Nhập kho pin XS (x2), vốn 210k", "Nhập kho pin XS – hai viên, vốn 210k"]) {
      const r = run7(cmd);
      expect(r.draft?.preview, cmd).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, cost: 210000, checkStatus: "yellow" });
      expect(r.answer).toContain("Bản nháp kho");
      expect(r.answer).toContain("không đưa vào Giỏ thanh toán");
      expect(r.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    }
    const pv = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "SL đặt hàng", "Tồn hiện tại", "Giá gốc", "Giá khách"],
      ["XS", "Pin", "PIN-IPXS", 2, 99, 210000, ""],
    ], v7Products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, status: "valid", checkStatus: "yellow" });
    const form = validateImportRow(
      { name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "pxs7", importQty: 2, cost: 210000, price: null },
      v7Products);
    expect(form).toMatchObject({ sku: "PIN-IPXS", afterQty: 2, checkStatus: "yellow" });
    expect(JSON.stringify(v7Ds)).toBe(before);
    const plan = planExcelImport(pv, v7Products, { updatePrice: false });
    expect(Object.keys(plan[0]).sort()).toEqual(["cost", "id", "kind", "name", "price", "qty", "sku"]);
  });
});

describe("VÒNG 8 — hai chấm SL / hai cột SL / nhóm chứa danh từ / dịch vụ thay-sửa", () => {
  const v8Products = [
    product({ id: "pxs8", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "opxs8", sku: "OP-IPXS", name: "Ốp lưng XS", kind: "phu_kien", cost: 30000, price: 99000, qty: 5 }),
    product({ id: "clxs8", sku: "CL-IPXS", name: "XS", kind: "cuong_luc", cost: 40000, price: 120000, qty: 9 }),
    product({ id: "simvt8", sku: "SIM-VT", name: "Viettel", kind: "sim", cost: 30000, price: 80000, qty: 20 }),
    product({ id: "mhxs8", sku: "MH-IPXS", name: "Màn XS", kind: "linh_kien", cost: 900000, price: 1500000, qty: 1 }),
    product({ id: "vs8", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
  ];
  const v8Ds: StoreDataset = { ...dataset, products: v8Products };
  const run8 = (cmd: string, isAdmin = true) =>
    parseRobotCommand(cmd, { dataset: v8Ds, isAdmin, period });
  const H8 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

  it.each([
    ["Nhập kho pin XS: hai viên, vốn 210k", 2],
    ["Nhập kho pin XS: 2 viên, vốn 210k", 2],
    ["Nhập kho pin XS:hai viên, vốn 210k", 2],
    ["Nhập kho pin XS : ba cái, vốn 210k", 3],
    ["Nhập kho pin XS: x2, vốn 210k", 2],
    ["Nhập kho pin XS: SL hai, vốn 210k", 2],
    ["Nhập kho pin XS: hai, vốn 210k", 2],
    ["Nhập kho pin XS: 2, vốn 210k", 2],
    ["Nhập kho: hai viên pin XS, vốn 210k", 2],
    ["Nhập kho: 2 pin XS, vốn 210k", 2],
    ["Nhập kho hai viên: pin XS, vốn 210k", 2],
    ["Nhập kho 2 viên: pin XS, vốn 210k", 2],
    ["Nhập kho pin XS: một cặp, vốn 210k", 2],
    ["nhap kho pin xs: hai vien, von 210k", 2],
    ["Nhập kho ốp lưng XS: hai cái, vốn 40k", 2],
  ])("hai chấm ngăn SL đúng qty+SKU, cấm qty 1 lặng: %s", (cmd, qty) => {
    const r = run8(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft?.sku).toBe(cmd.includes("ốp") ? "OP-IPXS" : "PIN-IPXS");
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.draft?.qty).toBe(qty);
    expect(r.answer).toContain(`tổng tiền nhập ${fmt(qty * (cmd.includes("ốp") ? 40000 : 210000))}đ`);
  });

  it("hai chấm nhãn SL/vốn giữ nguyên, không thành SL sai", () => {
    for (const cmd of [
      "Nhập kho pin XS, SL: 2 viên, vốn: 210k",
      "Nhập kho pin XS, số lượng: hai, vốn: 210k",
    ]) {
      const r = run8(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
      if (r.draft?.type !== "import") throw new Error(r.answer);
      expect(r.draft?.qty).toBe(2);
      expect(r.draft?.sku).toBe("PIN-IPXS");
    }
    expect(run8("Nhập kho pin XS: hai viên, vốn 210k", false).ok).toBe(false);
  });

  it.each([
    [["SL đặt hàng", "SL nhập kho"], [5, 2]],
    [["SL nhập kho", "SL đặt hàng"], [2, 5]],
    [["SL mua", "SL nhận hàng"], [5, 2]],
    [["SL kế hoạch", "SL hàng về"], [5, 2]],
    [["SL yêu cầu", "SL vào kho"], [5, 2]],
    [["Số lượng đặt mua", "Số lượng nhập kho"], [5, 2]],
    [["SL", "SL nhập kho"], [5, 2]],
    [["SL nhập kho", "SL nhận hàng"], [2, 3]],
  ] as Array<[string[], number[]]>)("hai cột SL lệch: nhập thật thắng + cảnh báo vàng + mapping rõ (%s)", (cols, vals) => {
    const hdr = ["Hàng hóa", "Nhóm", "SKU", cols[0], cols[1], "Giá gốc", "Giá khách"];
    const pv = buildExcelPreview([hdr, ["XS", "Pin", "PIN-IPXS", vals[0], vals[1], 210000, ""]], v8Products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(planExcelImport(pv, v8Products, { updatePrice: false })[0]?.qty).toBe(2);
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    expect(pv.rows[0].warnings.join(" ")).toContain("số lượng nhập lấy cột");
    expect(pv.mapping).toContainEqual({ field: "SL nhập", header: cols[vals.indexOf(2)] });
    expect(pv.mapping).toContainEqual({ field: "SL đối chiếu (không dùng)", header: cols[1 - vals.indexOf(2)] });
  });

  it("hai cột SL khớp số: valid, đối chiếu info, plan đúng; đặt+Tồn giữ vòng 7", () => {
    const pv = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "SL đặt hàng", "SL nhập kho", "Tồn hiện tại", "Giá gốc", "Giá khách"],
      ["XS", "Pin", "PIN-IPXS", 2, 2, 99, 210000, 450000],
    ], v8Products);
    expect(pv.rows[0].status).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(pv.rows[0].info.join(" ")).toContain("chỉ đối chiếu");
    expect(planExcelImport(pv, v8Products, { updatePrice: false })[0]?.qty).toBe(2);
  });

  it.each([
    ["XS", "Linh kiện pin", "PIN-IPXS"],
    ["XS", "Phụ kiện pin", "PIN-IPXS"],
    ["XS", "Linh kiện", "PIN-IPXS"],
    ["XS", "Linh kiện sửa chữa", "PIN-IPXS"],
    ["XS", "Linh kiện cường lực", "CL-IPXS"],
    ["XS", "Phụ kiện cường lực", "CL-IPXS"],
    ["XS", "Phụ kiện", "CL-IPXS"],
    ["Viettel", "Phụ kiện SIM", "SIM-VT"],
    ["Viettel", "Phụ kiện", "SIM-VT"],
    ["XS", "Linh kiện màn hình", "MH-IPXS"],
  ])("nhóm chứa danh từ đúng món/vỏ chung: valid không đỏ oan (%s)", (name, group, sku) => {
    const pv = buildExcelPreview([H8, [name, group, sku, 2, 210000, ""]], v8Products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("valid");
    expect(planExcelImport(pv, v8Products, { updatePrice: false })[0]?.sku).toBe(sku);
  });

  it.each([
    ["XS", "Ốp lưng", "PIN-IPXS"],
    ["XS", "Màn hình", "PIN-IPXS"],
    ["XS", "Phụ kiện", "PIN-IPXS"],
    ["XS", "Linh kiện", "OP-IPXS"],
    ["XS", "Điện thoại", "PIN-IPXS"],
    ["XS", "Dịch vụ", "MH-IPXS"],
  ])("lệch nhóm thật vẫn đỏ plan rỗng (%s)", (name, group, sku) => {
    const pv = buildExcelPreview([H8, [name, group, sku, 2, 210000, ""]], v8Products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("error");
    expect(planExcelImport(pv, v8Products, { updatePrice: false })).toHaveLength(0);
  });

  it.each([
    "Nhập kho 1 dịch vụ thay lưng, vốn 0, giá khách 250k",
    "Nhập kho 1 dịch vụ thay lưng máy, vốn 0, giá khách 250k",
    "Nhập kho dịch vụ sửa main, vốn 0, giá khách 500k",
    "Nhập kho dịch vụ thay pin, giá khách 450k",
    "Nhập kho dịch vụ sửa loa, vốn 0, giá khách 300k",
    "Nhập kho dịch vụ thay chân sạc, vốn 0, giá khách 350k",
    "nhap kho 1 dich vu thay lung, von 0, gia khach 250k",
  ])("dịch vụ thay/sửa mới vốn 0/trống câu lệnh vào Bản nháp kho đúng nhóm: %s", (cmd) => {
    const before = JSON.stringify(v8Ds);
    const r = run8(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft?.kind).toBe("dich_vu");
    expect(r.draft?.cost).toBe(0);
    expect(r.draft?.preview.kind).toBe("dich_vu");
    expect(r.draft?.preview.checkStatus).not.toBe("red");
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    expect(JSON.stringify(v8Ds)).toBe(before);
  });

  it("dịch vụ thay lưng 3 đường cùng xanh/vàng; âm/rác đỏ; SALES chặn; thay ngoài slot dịch vụ vẫn phiếu", () => {
    const pv = buildExcelPreview([H8, ["Thay lưng máy", "Dịch vụ", "DV-TL", 1, 0, 250000]], v8Products);
    expect(pv.rows[0].status).toBe("valid");
    expect(validateImportRow({ name: "Thay lưng máy", kind: "dich_vu", sku: "DV-TL", importQty: 1, cost: 0, price: 250000 }, v8Products).checkStatus).toBe("green");
    expect(validateImportRow({ name: "Thay lưng máy", kind: "dich_vu", sku: "DV-TL", importQty: 1, cost: -5, price: 250000 }, v8Products).checkStatus).toBe("red");
    expect(run8("Nhập kho 1 dịch vụ thay lưng, vốn 0, giá khách 250k", false).ok).toBe(false);
    const ticket = run8("Thay lưng máy cho khách, giá 250k");
    expect(ticket.draft?.type).not.toBe("import");
  });
});

describe("VÒNG 9 — dấu phân đoạn copy/dán quanh SL / Excel cột giao-nhận thật", () => {
  const v9Products = [
    product({ id: "pxs9", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "opxs9", sku: "OP-IPXS", name: "Ốp lưng XS", kind: "phu_kien", cost: 30000, price: 99000, qty: 5 }),
    product({ id: "poco9", sku: "PIN-XMX6", name: "X6", kind: "pin", cost: 220000, price: 0, qty: 1 }),
    product({ id: "p6sp9", sku: "PIN-IP6SPLUS", name: "6s Plus", kind: "pin", cost: 110000, price: 0, qty: 0 }),
    product({ id: "pr12p9", sku: "PIN-REALME12PROPLUS", name: "12 Pro+", kind: "pin", cost: 270000, price: 0, qty: 0 }),
  ];
  const v9Ds: StoreDataset = { ...dataset, products: v9Products };
  const run9 = (cmd: string, isAdmin = true) =>
    parseRobotCommand(cmd, { dataset: v9Ds, isAdmin, period });
  const expectXs2 = (cmd: string) => {
    const r = run9(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    expect(r.draft.sku, cmd).toBe("PIN-IPXS");
    expect(r.draft.existingProductId, cmd).toBeTruthy();
    expect(r.draft.qty, cmd).toBe(2);
    expect(r.answer, cmd).toContain("tổng tiền nhập 420.000đ");
    expect(r.answer, cmd).not.toContain("tự sinh");
    expect(r.answer, cmd).toContain("Bản nháp kho");
    expect(r.answer, cmd).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
  };

  it.each([
    "|", "•", "·", "/", "\\", "→", "»", "*", "+", "=", "_", "~", "^", "#", "@", "&",
    ".", "!", "?", "…", "▪", "●", "■", "◆", "►", "✓", "★", "⁃", "‣", "¦", "‖",
    "⁄", "∕", "╱", "⧵", "ﹳ", "～", "＊", "＋", "＝", "｜", ",", ";", ":", "-", "–", "—",
  ])("dấu phân đoạn %s quanh cụm SL mọi vị trí: qty đúng, cấm qty 1/tự sinh lặng", (sep) => {
    expectXs2(`Nhập kho pin XS ${sep} hai viên, vốn 210k`);
    expectXs2(`Nhập kho pin XS ${sep} 2 viên, vốn 210k`);
    expectXs2(`Nhập kho hai viên ${sep} pin XS, vốn 210k`);
    expectXs2(`Nhập kho pin XS ${sep} hai, vốn 210k`);
    expectXs2(`Nhập kho pin XS ${sep} x2, vốn 210k`);
    expectXs2(`Nhập kho pin XS ${sep} SL hai, vốn 210k`);
    expectXs2(`Nhập kho ${sep} hai viên pin XS, vốn 210k`);
    expectXs2(`Nhập kho pin XS ${sep} hai viên ${sep} vốn 210k`);
    expectXs2(`Nhập kho pin XS ${sep} một cặp, vốn 210k`);
    expectXs2(`Nhập kho pin XS ${sep} 2pcs, vốn 210k`);
  });

  it.each([
    "Nhập kho pin XS|hai viên, vốn 210k",
    "Nhập kho pin XS•hai viên, vốn 210k",
    "Nhập kho pin XS·hai viên, vốn 210k",
    "Nhập kho pin XS/hai viên, vốn 210k",
    "Nhập kho pin XS\\hai viên, vốn 210k",
    "Nhập kho pin XS*hại viên, vốn 210k".replace("hại", "hai"),
    "Nhập kho pin XS （hai viên）, vốn 210k",
    "Nhập kho pin XS ［x2］, vốn 210k",
    "Nhập kho pin XS 【SL 2】, vốn 210k",
    "Nhập kho pin XS 《hai viên》, vốn 210k",
    "Nhập kho pin XS “hai viên”, vốn 210k",
    "Nhập kho pin XS 'hai viên', vốn 210k",
    "Nhập kho pin XS «hai viên», vốn 210k",
    "Nhập kho pin XS\nhai viên\nvốn 210k",
    "Nhập kho pin XS\thai viên\tvốn 210k",
    "Nhập kho pin XS | SL: 2 | vốn: 210k",
    "Nhập kho SL 2 | pin XS | vốn 210k",
    "Nhập kho pin XS | hai viên | 210k",
    "Nhập kho hai viên | pin XS | 210k",
    "Nhập kho pin XS | vốn 210k | hai viên",
    "Nhập kho pin • XS • hai viên, vốn 210k",
    "nhap kho pin xs | hai vien | von 210k",
  ])("dính dấu/ngoặc fullwidth/nháy/xuống dòng/segment tiền: %s", (cmd) => expectXs2(cmd));

  it("model segment + bán/hỏi/SALES cùng dấu phân đoạn", () => {
    const poco = run9("Nhập kho pin POCO | X6 | hai viên, vốn 220k");
    expect(poco.ok, poco.answer).toBe(true);
    if (poco.draft?.type !== "import") throw new Error(poco.answer);
    expect(poco.draft.sku).toBe("PIN-XMX6");
    expect(poco.draft.qty).toBe(2);
    const sale = run9("Bán ốp lưng XS | hai cái trả đủ");
    expect(sale.ok, sale.answer).toBe(true);
    expect(sale.answer).toContain("× 2");
    expect(sale.answer).toContain("198.000đ");
    expect(run9("Nhập kho pin XS | hai viên, vốn 210k", false).ok).toBe(false);
    const ask = run9("Giá pin XS | bao nhiêu", false);
    expect(ask.answer).toContain("PIN-IPXS");
    expect(ask.answer).not.toContain("200.000");
  });

  it("mơ hồ thật vẫn chặn, không lặng sai SL/tiền/model", () => {
    for (const cmd of [
      "Nhập kho pin XS -2 viên, vốn 210k",
      "Nhập kho pin XS, SL -2 viên, vốn 210k",
      "Nhập kho 1 dịch vụ thay lưng, vốn -50k, giá khách 250k",
      "Nhập kho pin XS #2, vốn 210k",
      "Nhập kho pin XS @2, vốn 210k",
      "Nhập kho pin 12 / pin XS, vốn 210k",
    ]) {
      const r = run9(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
      expect((r.draft as any)?.existingProductId ?? null).toBeNull();
    }
    const plus = run9("Nhập kho 2 pin ip6s+, vốn 110k");
    expect(plus.ok, plus.answer).toBe(true);
    if (plus.draft?.type !== "import") throw new Error(plus.answer);
    expect(plus.draft.sku).toBe("PIN-IP6SPLUS");
    const proPlus = run9("Nhập kho pin Realme 12 Pro+ | hai viên, vốn 270k");
    expect(proPlus.ok, proPlus.answer).toBe(true);
    if (proPlus.draft?.type !== "import") throw new Error(proPlus.answer);
    expect(proPlus.draft.sku).toBe("PIN-REALME12PROPLUS");
    expect(proPlus.draft.qty).toBe(2);
    const decimal = run9("Nhập kho pin XS | hai viên, vốn 210.500đ");
    expect(decimal.ok, decimal.answer).toBe(true);
    if (decimal.draft?.type !== "import") throw new Error(decimal.answer);
    expect(decimal.draft.qty).toBe(2);
    expect(decimal.draft.cost).toBe(210500);
  });

  const H9 = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc", "Giá khách"];
  const expectExcel2 = (cols: string[], vals: Array<string | number>, realCol: string) => {
    const pv = buildExcelPreview([H9(cols), ["XS", "Pin", "PIN-IPXS", ...vals, 210000, ""]], v9Products);
    expect(pv.rows[0].status, `${cols.join("/")} :: ${JSON.stringify(pv.rows[0])}`).toBe("valid");
    expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
    expect(pv.rows[0].checkStatus, cols.join("/")).toBe("yellow");
    expect(pv.rows[0].warnings.join(" "), cols.join("/")).toContain("hai cột số lượng lệch nhau");
    expect(pv.rows[0].warnings.join(" "), cols.join("/")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping, cols.join("/")).toContainEqual({ field: "SL nhập", header: realCol });
    expect(planExcelImport(pv, v9Products, { updatePrice: false })[0]?.qty).toBe(2);
    return pv;
  };

  it.each([
    "SL giao hàng", "SL hàng giao", "SL thực giao", "SL đã giao", "SL giao",
    "Số lượng giao hàng", "SL giao thực tế", "SL thực tế giao", "SL giao nhận",
    "SL nhận giao", "SL bàn giao", "SL đã bàn giao", "SL xuất giao", "SL giao đến",
    "SL hàng đã giao", "SL giao đủ", "SL đủ giao", "Delivered qty", "Qty delivered",
    "Delivery qty", "SL shipped", "SL đã xuất kho giao", "SL chuyển đến",
    "SL hàng đến", "SL đã đến", "SL về tay", "SL nhận thực tế", "SL kiểm nhận",
    "SL đã kiểm", "SL kiểm hàng", "SL nghiệm thu", "SL đã nghiệm thu",
    "SL xác nhận nhận", "SL chốt nhận", "SL vào sổ", "SL ghi nhận", "SL nhận đủ",
    "SL đủ hàng", "SL hàng đủ", "SL có hàng", "SL hàng có", "SL sẵn hàng",
    "SL lấy hàng", "SL đã lấy", "SL cấp hàng", "SL phát hàng", "SL trả hàng về",
    "SL hoàn về", "SL hàng tới", "SL lấy về", "SL giao tận tay", "SL kiểm đếm",
  ])("Excel cột giao/nhận thật %s=2 thắng SL đặt hàng=5 + cảnh báo + mapping", (col) => {
    expectExcel2(["SL đặt hàng", col], [5, 2], col);
    expectExcel2([col, "SL đặt hàng"], [2, 5], col);
  });

  it.each([
    "SL đặt hàng", "SL đặt mua", "SL mua hàng", "SL mua", "SL kế hoạch",
    "SL dự kiến", "SL cần nhập", "SL yêu cầu", "SL đề nghị", "SL theo đơn",
    "SL trên đơn", "SL đơn hàng", "SL đặt", "SL mua vào", "SL đặt trước",
    "SL dự trù", "SL dự phòng", "SL chuẩn bị", "SL đăng ký", "SL báo hàng",
    "SL gọi hàng", "SL order", "Order qty", "Qty ordered", "Purchase qty",
    "SL PO", "SL theo PO", "SL hợp đồng", "SL thỏa thuận", "SL cam kết",
    "SL hứa giao", "SL hẹn giao", "SL hẹn nhận", "SL chờ giao", "SL sắp giao",
    "SL sẽ giao", "SL dự giao", "SL giao dự kiến", "SL kế hoạch giao",
    "SL đặt giao", "SL yêu cầu giao", "SL cần giao", "SL đề nghị giao",
    "SL mua giao", "SL nhu cầu", "SL dự định", "SL đề xuất", "SL phê duyệt",
  ])("Excel cột đặt/kế hoạch %s=5 thua SL giao hàng=2 + cảnh báo", (col) => {
    expectExcel2([col, "SL giao hàng"], [5, 2], "SL giao hàng");
  });

  it("Excel thực/đã thắng giao-nhập thường; chứng từ giữa; thiếu/xuất chỉ đối chiếu", () => {
    expectExcel2(["SL giao hàng", "SL thực giao"], [5, 2], "SL thực giao");
    expectExcel2(["SL thực giao", "SL giao hàng"], [2, 5], "SL thực giao");
    expectExcel2(["SL nhập kho", "SL đã nhận"], [5, 2], "SL đã nhận");
    expectExcel2(["SL nhận hàng", "SL kiểm nhận"], [5, 2], "SL kiểm nhận");
    expectExcel2(["SL đặt hàng", "SL phiếu giao"], [5, 2], "SL phiếu giao");
    expectExcel2(["SL đặt hàng", "SL theo hóa đơn"], [5, 2], "SL theo hóa đơn");
    expectExcel2(["SL giao hàng", "SL hóa đơn"], [2, 5], "SL giao hàng");
    expectExcel2(["SL giao khách", "SL giao hàng"], [5, 2], "SL giao hàng");
    expectExcel2(["SL xuất kho", "SL nhập kho"], [5, 2], "SL nhập kho");
    const shortage = expectExcel2(["SL đặt hàng", "SL giao hàng", "SL còn thiếu"], [5, 2, 3], "SL giao hàng");
    expect(shortage.mapping).toContainEqual({ field: "SL đối chiếu (không dùng)", header: "SL còn thiếu" });
    expect(() => buildExcelPreview([H9(["SL còn thiếu"]), ["XS", "Pin", "PIN-IPXS", 3, 210000, ""]], v9Products)).toThrow(/thiếu cột/);
    expect(() => buildExcelPreview([H9(["SL giao khách"]), ["XS", "Pin", "PIN-IPXS", 3, 210000, ""]], v9Products)).toThrow(/thiếu cột/);
  });

  it("Excel giao trống/0 không lặng lấy đặt; giao thắng tồn/SL chung; cột ngày-phí-giá giao không cướp SL", () => {
    const blank = buildExcelPreview([H9(["SL đặt hàng", "SL giao hàng"]), ["XS", "Pin", "PIN-IPXS", 5, "", 210000, ""]], v9Products);
    expect(blank.rows[0].status === "valid" && blank.rows[0].importQty === 5 && blank.rows[0].warnings.length === 0).toBe(false);
    const zero = buildExcelPreview([H9(["SL đặt hàng", "SL giao hàng"]), ["XS", "Pin", "PIN-IPXS", 5, 0, 210000, ""]], v9Products);
    expect(zero.rows[0].status).toBe("error");
    expect(planExcelImport(zero, v9Products, { updatePrice: false })).toEqual([]);
    const stock = buildExcelPreview([H9(["Tồn hiện tại", "SL giao hàng"]), ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]], v9Products);
    expect(stock.rows[0].importQty).toBe(2);
    expect(stock.rows[0].info.join(" ")).toContain("chỉ đối chiếu");
    expectExcel2(["SL", "SL giao hàng"], [5, 2], "SL giao hàng");
    expectExcel2(["SL đặt hàng", "Giao hàng"], [5, 2], "Giao hàng");
    const metaGrid: ExcelGrid = [
      ["Hàng hóa", "Nhóm", "SKU", "SL đặt hàng", "Ngày giao hàng", "Phí giao hàng", "Đơn giá giao hàng", "Giá khách"],
      ["XS", "Pin", "PIN-IPXS", 2, "30/12/2026", 30000, 210000, ""],
    ];
    // Vòng58: Phí/Đơn giá giao hàng unknown hỏi ánh xạ, manual cost+ignore.
    const metaAsk = buildExcelPreview(metaGrid, v9Products);
    expect(metaAsk.mappingCore.blocking).toBe(true);
    expect(planExcelImport(metaAsk, v9Products, { updatePrice: false })).toEqual([]);
    const meta = buildExcelPreview(metaGrid, v9Products, { 5: "ignore", 6: "cost" } as any);
    expect(meta.rows[0].importQty).toBe(2);
    expect(meta.rows[0].cost).toBe(210000);
    expect(meta.mapping).toContainEqual({ field: "Giá gốc", header: "Đơn giá giao hàng" });
  });

  it("3 đường cùng XS: câu lệnh dấu | / Excel giao hàng / form cùng SKU tồn 0->2 vàng", () => {
    const before = JSON.stringify(v9Ds);
    const cmd = run9("Nhập kho pin XS | hai viên, vốn 210k");
    if (cmd.draft?.type !== "import") throw new Error(cmd.answer);
    expect(cmd.draft.preview).toMatchObject({
      sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, cost: 210000, checkStatus: "yellow",
    });
    const pv = buildExcelPreview([H9(["SL đặt hàng", "SL giao hàng"]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000, ""]], v9Products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    const form = validateImportRow(
      { name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "pxs9", importQty: 2, cost: 210000, price: null },
      v9Products);
    expect(form).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v9Ds)).toBe(before);
    const plan = planExcelImport(pv, v9Products, { updatePrice: false });
    expect(Object.keys(plan[0]).sort()).toEqual(["cost", "id", "kind", "name", "price", "qty", "sku"]);
  });
});

describe("VÒNG 10 — mũi tên ghép/SL không/đếm thật/SL báo giá/cột trả-hỏng/giá N/A", () => {
  const v10Products = [
    product({ id: "pxs10", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "p13prm10", sku: "PIN-IP13PRM", name: "13 prm", kind: "pin", cost: 325000, price: 650000, qty: 3 }),
    product({ id: "opxs10", sku: "OP-IPXS", name: "Ốp lưng XS", kind: "phu_kien", cost: 30000, price: 99000, qty: 5 }),
  ];
  const v10Ds: StoreDataset = { ...dataset, products: v10Products };
  const run10 = (cmd: string, isAdmin = true) =>
    parseRobotCommand(cmd, { dataset: v10Ds, isAdmin, period });
  const expectXs2v10 = (cmd: string) => {
    const r = run10(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    expect(r.draft.sku, cmd).toBe("PIN-IPXS");
    expect(r.draft.existingProductId, cmd).toBeTruthy();
    expect(r.draft.qty, cmd).toBe(2);
    expect(r.answer, cmd).toContain("tổng tiền nhập 420.000đ");
    expect(r.answer, cmd).not.toContain("tự sinh");
    expect(r.answer, cmd).toContain("Bản nháp kho");
    expect(r.answer, cmd).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
  };

  it.each(["=>", "==>", "->", "-->", ">>", "<<", ">=", "<=", "===", "⟹", "➔", "=>=", "<=>"])(
    "mũi tên/ký hiệu ghép %s quanh cụm SL mọi vị trí: qty đúng, cấm qty 1 lặng", (sep) => {
      expectXs2v10(`Nhập kho pin XS ${sep} hai viên, vốn 210k`);
      expectXs2v10(`Nhập kho pin XS ${sep} 2 viên, vốn 210k`);
      expectXs2v10(`Nhập kho hai viên ${sep} pin XS, vốn 210k`);
      expectXs2v10(`Nhập kho pin XS ${sep} SL hai, vốn 210k`);
      expectXs2v10(`Nhập kho ${sep} hai viên pin XS, vốn 210k`);
      expectXs2v10(`Nhập kho pin XS ${sep} hai viên ${sep} vốn 210k`);
    });

  it.each([
    "Nhập kho pin XS=>hai viên, vốn 210k",
    "Nhập kho pin XS==>hai viên, vốn 210k",
    "Nhập kho pin XS->hai viên, vốn 210k",
    "Nhập kho pin XS>>hai viên, vốn 210k",
    "Nhập kho hai viên=>pin XS, vốn 210k",
    "nhap kho pin xs => hai vien, von 210k",
  ])("mũi tên dính/không dấu: %s", (cmd) => expectXs2v10(cmd));

  it("mũi tên bán/hỏi/SALES cùng lớp phân đoạn", () => {
    const sale = run10("Bán ốp lưng XS => hai cái trả đủ");
    expect(sale.ok, sale.answer).toBe(true);
    expect(sale.answer).toContain("× 2");
    expect(sale.answer).toContain("198.000đ");
    expect(run10("Nhập kho pin XS => hai viên, vốn 210k", false).ok).toBe(false);
    const ask = run10("Giá pin XS => bao nhiêu", false);
    expect(ask.answer).toContain("PIN-IPXS");
    expect(ask.answer).not.toContain("200.000");
  });

  it.each([
    "Nhập kho pin XS | không viên, vốn 210k",
    "Nhập kho pin XS, không viên, vốn 210k",
    "Nhập kho không viên pin XS, vốn 210k",
    "Nhập kho pin XS, SL: không, vốn 210k",
    "Nhập kho pin XS, số lượng không, vốn 210k",
    "Nhập kho pin XS, SL ko, vốn 210k",
    "Nhập kho pin XS => không viên, vốn 210k",
    "Nhập kho không cái pin XS, vốn 210k",
    "Nhập kho pin XS, không cặp, vốn 210k",
    "Nhập kho không một viên pin XS, vốn 210k",
    "Nhập kho pin XS, không viên nào, vốn 210k",
    "nhap kho khong vien pin xs, von 210k",
    "Nhập kho pin XS, 0 viên, vốn 210k",
    "Nhập kho 0 pin XS, vốn 210k",
  ])("SL 0 chữ/số %s chặn rõ, không qty 1/tự sinh lặng", (cmd) => {
    const r = run10(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    // Nháp mang SKU thật để đối chiếu nhưng preview đỏ SL 0,
    // không xác nhận nhập được, không tự sinh trùng.
    if (r.draft?.type === "import") {
      expect(r.draft.sku, cmd).toBe("PIN-IPXS");
      expect(r.draft.preview?.checkStatus, cmd).toBe("red");
    }
    expect(r.answer).not.toContain("tự sinh khi lưu");
  });

  const H10 = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc", "Giá khách"];
  const expectExcel10 = (cols: string[], vals: Array<string | number>, realCol: string) => {
    const pv = buildExcelPreview([H10(cols), ["XS", "Pin", "PIN-IPXS", ...vals, 210000, ""]], v10Products);
    expect(pv.rows[0].status, `${cols.join("/")} :: ${JSON.stringify(pv.rows[0])}`).toBe("valid");
    expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
    expect(pv.rows[0].warnings.join(" "), cols.join("/")).toContain("hai cột số lượng lệch nhau");
    expect(pv.mapping, cols.join("/")).toContainEqual({ field: "SL nhập", header: realCol });
    expect(planExcelImport(pv, v10Products, { updatePrice: false })[0]?.qty).toBe(2);
    return pv;
  };

  it.each([
    "SL đếm được", "SL thực đếm", "SL đếm thực tế", "SL kiểm đếm", "SL kiểm kê",
    "SL kết quả đếm", "Số lượng đếm", "SL đã đếm", "SL đếm đủ", "SL đếm hàng",
  ])("Excel cột đếm thật %s=2 thắng chờ giao=5 mọi thứ tự + cảnh báo", (col) => {
    expectExcel10(["SL chờ giao", col], [5, 2], col);
    expectExcel10([col, "SL chờ giao"], [2, 5], col);
  });

  it.each([
    "SL chờ giao", "SL sắp giao", "SL hẹn giao", "SL dự giao", "SL sẽ giao",
    "SL chờ nhận", "SL sắp nhận", "SL báo giá", "SL đặt hàng",
  ])("Excel cột giao kế hoạch %s=5 thua đếm được=2 mọi thứ tự", (col) => {
    expectExcel10([col, "SL đếm được"], [5, 2], "SL đếm được");
    expectExcel10(["SL đếm được", col], [2, 5], "SL đếm được");
  });

  it("Excel đếm thật thắng cả giao thường; SL 0 chữ trong Excel/form đỏ", () => {
    expectExcel10(["SL giao hàng", "SL thực đếm"], [5, 2], "SL thực đếm");
    for (const qty of ["không", "không viên", 0, "0"]) {
      const pv = buildExcelPreview([H10(["SL nhập"]), ["XS", "Pin", "PIN-IPXS", qty, 210000, ""]], v10Products);
      expect(pv.rows[0].status, String(qty)).toBe("error");
      expect(planExcelImport(pv, v10Products, { updatePrice: false })).toEqual([]);
    }
    const form = validateImportRow(
      { name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "pxs10", importQty: 0, cost: 210000, price: null },
      v10Products);
    expect(form.checkStatus).toBe("red");
  });

  it.each(["SL báo giá", "Số lượng báo giá", "SL giá báo", "SL đơn giá", "Báo giá SL"])(
    "Excel cột %s là số lượng, không ánh xạ giá khách/gốc", (col) => {
      const pv = buildExcelPreview([H10([col, "SL giao hàng"]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000, ""]], v10Products);
      expect(pv.rows[0].importQty, col).toBe(2);
      const field = pv.mapping.find((m) => m.header === col)?.field;
      expect(field, `${col} :: ${JSON.stringify(pv.mapping)}`).not.toBe("Giá khách");
      expect(field, col).not.toBe("Giá gốc");
      expect(planExcelImport(pv, v10Products, { updatePrice: true })[0]?.price, col).not.toBe(5);
    });

  it("Excel chỉ SL báo giá là SL kế hoạch như SL đặt, thiếu giá khách vàng", () => {
    const pv = buildExcelPreview([H10(["SL báo giá"]), ["XS", "Pin", "PIN-IPXS", 5, 210000, ""]], v10Products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("valid");
    expect(pv.rows[0].importQty).toBe(5);
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, v10Products, { updatePrice: true })[0]?.price).toBe(0);
  });

  it.each([
    "SL trả nhà cung cấp", "SL trả NCC", "SL hỏng", "SL trả hàng", "SL hoàn hàng",
    "SL hoàn trả", "SL xuất kho", "SL thiếu hàng", "SL thiếu", "SL chênh lệch",
    "SL giao khách", "SL hàng hỏng", "SL trả lại", "Số lượng hỏng", "SL xuất bán",
  ])("Excel chỉ cột %s: thiếu cột SL nhập, chặn chưa nhập gì", (col) => {
    expect(() => buildExcelPreview([H10([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000, ""]], v10Products), col)
      .toThrow(/thiếu cột|Chưa nhập gì/);
  });

  it.each(["SL trả nhà cung cấp", "SL hỏng", "SL hoàn hàng", "SL thiếu hàng"])(
    "Excel giao thật thắng cột đối chiếu %s + cảnh báo hai cột", (col) => {
      expectExcel10([col, "SL giao hàng"], [5, 2], "SL giao hàng");
      expectExcel10(["SL giao hàng", col], [2, 5], "SL giao hàng");
    });

  it.each(["SL trả hàng về", "SL hoàn về"])(
    "Excel hàng trả về tiệm %s là nhập lại thật thắng đặt", (col) => {
      expectExcel10(["SL đặt hàng", col], [5, 2], col);
    });

  it.each([
    "N/A", "n/a", "NA", "không có", "chưa cập nhật", "chưa có", "-", "—",
    "chưa rõ", "không rõ", "chưa đặt giá", "để trống", "TBD", "...", "chưa xác định",
  ])("Excel giá khách %s vàng đúng câu spec vẫn nhập, giữ trống không bịa giá", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], v10Products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].checkStatus, missing).toBe("yellow");
    expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, v10Products, { updatePrice: true })[0]).toMatchObject({ qty: 2, price: 0 });
  });

  it("Excel giá khách N/A mã mới vàng nhập; SKU có giá cũ giữ giá; giá gốc N/A/giá rác đỏ", () => {
    const fresh = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["16", "Pin", "PIN-IP16", 2, 300000, "N/A"]], v10Products);
    expect(fresh.rows[0].status, JSON.stringify(fresh.rows[0])).toBe("valid");
    expect(fresh.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(fresh, v10Products, { updatePrice: true })[0]).toMatchObject({ sku: "PIN-IP16", qty: 2, price: 0 });
    const keep = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["13 prm", "Pin", "PIN-IP13PRM", 2, 325000, "chưa cập nhật"]], v10Products);
    expect(keep.rows[0].status, JSON.stringify(keep.rows[0])).toBe("valid");
    expect(keep.rows[0]).toMatchObject({ importQty: 2, currentQty: 3, afterQty: 5 });
    expect(planExcelImport(keep, v10Products, { updatePrice: true })[0]).toMatchObject({ qty: 5, price: 650000 });
    // Giá gốc N/A cho SKU đã có là thiếu -> lấy giá gốc hiện tại
    // (luật cũ), không đỏ oan; mã mới thiếu giá gốc mới đỏ.
    const costMissing = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, "N/A", ""]], v10Products);
    expect(costMissing.rows[0].status, JSON.stringify(costMissing.rows[0])).toBe("valid");
    expect(costMissing.rows[0].cost).toBe(200000);
    const costMissingNew = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["16", "Pin", "PIN-IP16", 2, "N/A", ""]], v10Products);
    expect(costMissingNew.rows[0].status).toBe("error");
    expect(planExcelImport(costMissingNew, v10Products, { updatePrice: true })).toEqual([]);
    for (const [cost, price] of [[210000, "abc"], [210000, "210k5"]] as const) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, cost, price]], v10Products);
      expect(pv.rows[0].status, `${cost}/${price}`).toBe("error");
      expect(pv.rows[0].checkStatus).toBe("red");
      expect(planExcelImport(pv, v10Products, { updatePrice: true })).toEqual([]);
    }
  });

  it("3 đường cùng XS: câu lệnh => / Excel đếm được + N/A / form cùng SKU tồn 0->2 vàng", () => {
    const before = JSON.stringify(v10Ds);
    const cmd = run10("Nhập kho pin XS => hai viên, vốn 210k");
    if (cmd.draft?.type !== "import") throw new Error(cmd.answer);
    expect(cmd.draft.preview).toMatchObject({
      sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, cost: 210000, checkStatus: "yellow",
    });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL chờ giao", "SL đếm được", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 5, 2, 210000, "N/A"]], v10Products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow(
      { name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "pxs10", importQty: 2, cost: 210000, price: null },
      v10Products);
    expect(form).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v10Ds)).toBe(before);
    const plan = planExcelImport(pv, v10Products, { updatePrice: false });
    expect(Object.keys(plan[0]).sort()).toEqual(["cost", "id", "kind", "name", "price", "qty", "sku"]);
  });
});

describe("VÒNG 11 — hậu tố FE/Ultra SL sau món/giá mỗi viên/Actual/cột đối chiếu/giá liên hệ/dịch vụ khôi phục", () => {
  const v11Products = [
    product({ id: "pxs11", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "ps26fe11", sku: "PIN-SSS26FE", name: "S26 FE", kind: "pin", cost: 430000, price: 0, qty: 0 }),
    product({ id: "ps25fe11", sku: "PIN-SSS25FE", name: "S25 FE", kind: "pin", cost: 410000, price: 0, qty: 0 }),
    product({ id: "ps26u11", sku: "PIN-SSS26ULTRA", name: "S26 Ultra", kind: "pin", cost: 500000, price: 0, qty: 0 }),
    product({ id: "plite11", sku: "PIN-XM13LITE", name: "13 Lite", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "pair11", sku: "PIN-IPAIR", name: "Air", kind: "pin", cost: 300000, price: 0, qty: 0 }),
    product({ id: "pturbo11", sku: "PIN-XMTURBO4", name: "Turbo 4", kind: "pin", cost: 280000, price: 0, qty: 0 }),
    product({ id: "p13prm11", sku: "PIN-IP13PRM", name: "13 prm", kind: "pin", cost: 325000, price: 650000, qty: 3 }),
    product({ id: "opfe11", sku: "OP-SSS26FE", name: "Ốp lưng S26 FE", kind: "phu_kien", cost: 30000, price: 99000, qty: 5 }),
  ];
  const v11Ds: StoreDataset = { ...dataset, products: v11Products };
  const run11 = (cmd: string, isAdmin = true) =>
    parseRobotCommand(cmd, { dataset: v11Ds, isAdmin, period });
  const expectImport11 = (cmd: string, sku: string, qty: number, total: string) => {
    const r = run11(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    expect(r.draft.sku, cmd).toBe(sku);
    expect(r.draft.existingProductId, cmd).toBeTruthy();
    expect(r.draft.qty, cmd).toBe(qty);
    expect(r.answer, cmd).toContain(`tổng tiền nhập ${total}`);
    expect(r.answer, cmd).toContain("Bản nháp kho");
    expect(r.answer, cmd).not.toContain("tự sinh");
    expect(r.answer, cmd).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
  };

  // Hậu tố model chữ (FE/Ultra/Lite/Air/Turbo như Pro/Max/Plus/
  // Mini/XS/SE) không nuốt cụm SL sau món mọi dạng/vị trí.
  it.each([
    ["Nhập kho pin Samsung S26 FE => hai viên, vốn 430k", "PIN-SSS26FE", 2, "860.000đ"],
    ["Nhập kho pin Samsung S26 FE | hai viên, vốn 430k", "PIN-SSS26FE", 2, "860.000đ"],
    ["Nhập kho pin Samsung S26 FE, hai viên, vốn 430k", "PIN-SSS26FE", 2, "860.000đ"],
    ["Nhập kho pin Samsung S26 FE hai viên, vốn 430k", "PIN-SSS26FE", 2, "860.000đ"],
    ["nhap kho pin samsung s26 fe hai vien, von 430k", "PIN-SSS26FE", 2, "860.000đ"],
    ["Nhập kho pin Samsung S26 FE 2 viên, vốn 430k", "PIN-SSS26FE", 2, "860.000đ"],
    ["Nhập kho pin Samsung S26 FE x2, vốn 430k", "PIN-SSS26FE", 2, "860.000đ"],
    ["Nhập kho pin Samsung S26 FE x2 viên, vốn 430k", "PIN-SSS26FE", 2, "860.000đ"],
    ["Nhập kho pin Samsung S26 FE ba viên, vốn 430k", "PIN-SSS26FE", 3, "1.290.000đ"],
    ["Nhập kho pin Samsung S25 FE => hai viên, vốn 410k", "PIN-SSS25FE", 2, "820.000đ"],
    ["Nhập kho pin Samsung S26 Ultra => hai viên, vốn 500k", "PIN-SSS26ULTRA", 2, "1.000.000đ"],
    ["Nhập kho pin Samsung S26 Ultra x2, vốn 500k", "PIN-SSS26ULTRA", 2, "1.000.000đ"],
    ["Nhập kho pin Xiaomi 13 Lite => hai viên, vốn 200k", "PIN-XM13LITE", 2, "400.000đ"],
    ["Nhập kho pin iPhone Air => hai viên, vốn 300k", "PIN-IPAIR", 2, "600.000đ"],
    ["Nhập kho pin iPhone Air x2, vốn 300k", "PIN-IPAIR", 2, "600.000đ"],
    ["Nhập kho 2 pin Samsung S26 FE, vốn 430k", "PIN-SSS26FE", 2, "860.000đ"],
    ["Nhập kho hai viên pin Samsung S26 FE, vốn 430k", "PIN-SSS26FE", 2, "860.000đ"],
    ["Nhập kho pin Samsung S26 FE, SL: 2, vốn 430k", "PIN-SSS26FE", 2, "860.000đ"],
  ] as const)("SL sau món hậu tố model: %s", (cmd, sku, qty, total) =>
    expectImport11(cmd, sku, qty, total));

  it("hậu tố FE hỏi giá/bán ốp/SALES cùng họ", () => {
    const ask = run11("Giá pin Samsung S26 FE bao nhiêu", false);
    expect(ask.answer).toContain("PIN-SSS26FE");
    expect(ask.answer).not.toContain("430.000");
    expect(run11("Nhập kho pin Samsung S26 FE => hai viên, vốn 430k", false).ok).toBe(false);
    const sale = run11("Bán ốp lưng S26 FE x2 trả đủ");
    expect(sale.ok, sale.answer).toBe(true);
    expect(sale.answer).toContain("× 2");
    expect(sale.answer).toContain("198.000đ");
  });

  // Cụm giá mỗi/một/từng/1 + đơn vị là đơn giá mỗi món, không
  // ghi đè SL đã ghi rõ; SL đầu câu giữ nguyên mọi dạng.
  it.each([
    "Nhập kho 2 pin XS, giá nhập 210k một viên",
    "Nhập kho 2 pin XS, vốn 210k một viên",
    "Nhập kho 2 pin XS, vốn 210k/một viên",
    "Nhập kho 2 pin XS, vốn 210k/1 viên",
    "Nhập kho 2 pin XS, giá 210k mỗi viên",
    "Nhập kho 2 pin XS, giá mỗi viên 210k",
    "Nhập kho 2 pin XS, mỗi viên vốn 210k",
    "Nhập kho 2 pin XS, vốn 210k từng viên",
    "Nhập kho hai viên pin XS, vốn 210k một viên",
    "Nhập kho pin XS x2, vốn 210k một cái",
    "Nhập kho pin XS, SL: 2, giá khách 450k một viên, vốn 210k",
    "nhap kho 2 pin xs, von 210k mot vien",
  ])("giá mỗi/một viên không nuốt SL: %s", (cmd) =>
    expectImport11(cmd, "PIN-IPXS", 2, "420.000đ"));

  it("giá mỗi món không SL đầu vẫn qty 1; bán ốp giá mỗi cái giữ SL", () => {
    expectImport11("Nhập kho pin XS, vốn 210k một viên", "PIN-IPXS", 1, "210.000đ");
    const sale = run11("Bán 2 ốp lưng S26 FE, giá 99k một cái trả đủ");
    expect(sale.ok, sale.answer).toBe(true);
    expect(sale.answer).toContain("× 2");
  });

  const H11 = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc", "Giá khách"];
  const expectExcel11 = (cols: string[], vals: Array<string | number>, realCol: string) => {
    const pv = buildExcelPreview([H11(cols), ["XS", "Pin", "PIN-IPXS", ...vals, 210000, ""]], v11Products);
    expect(pv.rows[0].status, `${cols.join("/")} :: ${JSON.stringify(pv.rows[0])}`).toBe("valid");
    expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
    expect(pv.rows[0].warnings.join(" "), cols.join("/")).toContain("hai cột số lượng lệch nhau");
    expect(pv.mapping, cols.join("/")).toContainEqual({ field: "SL nhập", header: realCol });
    expect(planExcelImport(pv, v11Products, { updatePrice: false })[0]?.qty).toBe(2);
    return pv;
  };

  it.each([
    ["Actual qty", "Planned qty"],
    ["Actual quantity", "Planned quantity"],
    ["SL thực tế", "SL kế hoạch"],
    ["SL thực hiện", "SL kế hoạch"],
    ["Số lượng thực tế", "Số lượng dự kiến"],
    ["SL thực tế nhập", "SL đặt hàng"],
  ])("Excel cột %s=2 thắng %s=5 mọi thứ tự + cảnh báo", (realCol, planCol) => {
    expectExcel11([planCol, realCol], [5, 2], realCol);
    expectExcel11([realCol, planCol], [2, 5], realCol);
  });

  it.each([
    "SL đổi trả", "SL thanh lý", "SL bảo hành", "SL dùng nội bộ", "SL hàng đổi",
    "SL nội bộ", "SL bán hàng", "SL xuất kho", "Số lượng đổi trả", "SL đổi hàng",
  ])("Excel chỉ cột %s: thiếu cột SL nhập, chặn chưa nhập gì", (col) => {
    expect(() => buildExcelPreview([H11([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000, ""]], v11Products), col)
      .toThrow(/thiếu cột|Chưa nhập gì/);
  });

  it.each(["SL đổi trả", "SL thanh lý", "SL bảo hành", "SL dùng nội bộ"])(
    "Excel giao thật thắng cột đối chiếu %s + cảnh báo hai cột", (col) => {
      expectExcel11([col, "SL giao hàng"], [5, 2], "SL giao hàng");
      expectExcel11(["SL giao hàng", col], [2, 5], "SL giao hàng");
    });

  it.each(["SL đổi trả về", "SL hàng đổi về"])(
    "Excel hàng đổi trả về tiệm %s là nhập lại thật thắng đặt", (col) => {
      expectExcel11(["SL đặt hàng", col], [5, 2], col);
    });

  it.each([
    "liên hệ", "chưa báo giá", "chưa niêm yết", "call", "inbox", "giá liên hệ",
    "báo giá sau", "thỏa thuận", "vui lòng liên hệ", "lien he", "chua bao gia",
  ])("Excel giá khách %s vàng đúng câu spec vẫn nhập, giữ trống không bịa giá", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], v11Products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].checkStatus, missing).toBe("yellow");
    expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, v11Products, { updatePrice: true })[0]).toMatchObject({ qty: 2, price: 0 });
  });

  it("Excel giá liên hệ mã mới vàng nhập; SKU có giá cũ giữ giá; giá rác thật vẫn đỏ", () => {
    const fresh = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["16", "Pin", "PIN-IP16", 2, 300000, "liên hệ"]], v11Products);
    expect(fresh.rows[0].status, JSON.stringify(fresh.rows[0])).toBe("valid");
    expect(planExcelImport(fresh, v11Products, { updatePrice: true })[0]).toMatchObject({ sku: "PIN-IP16", qty: 2, price: 0 });
    const keep = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["13 prm", "Pin", "PIN-IP13PRM", 2, 325000, "chưa báo giá"]], v11Products);
    expect(keep.rows[0].status, JSON.stringify(keep.rows[0])).toBe("valid");
    expect(planExcelImport(keep, v11Products, { updatePrice: true })[0]).toMatchObject({ qty: 5, price: 650000 });
    for (const price of ["abc", "210k5", "liên hệ 210k5"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, price]], v11Products);
      expect(pv.rows[0].status, price).toBe("error");
      expect(planExcelImport(pv, v11Products, { updatePrice: true })).toEqual([]);
    }
  });

  it.each([
    "Nhập kho 1 dịch vụ khôi phục dữ liệu, vốn 0, giá khách 300k",
    "Nhập kho dịch vụ khôi phục dữ liệu, giá khách 300k",
    "Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 200k",
    "Nhập kho dịch vụ chuyển dữ liệu, vốn 0, giá khách 150k",
  ])("dịch vụ dữ liệu khách vào Bản nháp kho: %s", (cmd) => {
    const r = run11(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer, cmd).toContain("Bản nháp kho");
    expect(r.answer, cmd).not.toContain("Robot không tự sao lưu");
    expect(["PIN-IPXS", "OP-SSS26FE"]).not.toContain((r.draft as { sku?: string } | null)?.sku);
  });

  it.each([
    "Khôi phục dữ liệu",
    "Sao lưu dữ liệu",
    "Khôi phục dữ liệu từ file .hqbak",
    "Backup dữ liệu hệ thống",
  ])("lệnh khôi phục hệ thống thật vẫn chặn an toàn: %s", (cmd) => {
    const r = run11(cmd);
    expect(r.answer, cmd).toContain("Robot không tự sao lưu/khôi phục dữ liệu");
    expect(r.draft, cmd).toBeFalsy();
  });

  it("3 đường cùng S26 FE vốn 430k: câu lệnh => / Excel Actual + liên hệ / form cùng SKU tồn 0->2 vàng", () => {
    const before = JSON.stringify(v11Ds);
    const cmd = run11("Nhập kho pin Samsung S26 FE => hai viên, vốn 430k");
    if (cmd.draft?.type !== "import") throw new Error(cmd.answer);
    expect(cmd.draft.preview).toMatchObject({
      sku: "PIN-SSS26FE", currentQty: 0, importQty: 2, afterQty: 2, cost: 430000, checkStatus: "yellow",
    });
    expect(cmd.draft.preview?.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Planned qty", "Actual qty", "Giá gốc", "Giá khách"],
       ["S26 FE", "Pin", "PIN-SSS26FE", 5, 2, 430000, "liên hệ"]], v11Products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-SSS26FE", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow(
      { name: "S26 FE", kind: "pin", sku: "PIN-SSS26FE", existingId: "ps26fe11", importQty: 2, cost: 430000, price: null },
      v11Products);
    expect(form).toMatchObject({ sku: "PIN-SSS26FE", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v11Ds)).toBe(before);
    const plan = planExcelImport(pv, v11Products, { updatePrice: false });
    expect(Object.keys(plan[0]).sort()).toEqual(["cost", "id", "kind", "name", "price", "qty", "sku"]);
  });
});

// VÒNG 12 — checker vòng 11 NO-GO 7 họ: model toàn chữ Win + SL
// sau món, Excel Qty in/out, chỉ cột ký gửi/trưng bày/mượn/tặng/
// khuyến mãi, cột giá Unit cost/Retail price, placeholder giá
// thương lượng/báo sau, nhóm Linh kiện zin/Phụ tùng thay thế,
// dịch vụ cài đặt ứng dụng. Sửa gốc tổng quát: model chữ suy từ
// dữ liệu món/SKU, cột vào/ra + họ đối chiếu, giá Anh/Việt, ô
// trống ngữ nghĩa, vỏ nhóm chứa kind thật, slot dịch vụ chung.
describe("VÒNG 12 — model chữ/Excel in-out/đối chiếu/giá Anh/placeholder/nhóm/dịch vụ", () => {
  const v12Products: Product[] = [
    product({ id: "pwin12", sku: "PIN-HNWIN", name: "Win", kind: "pin", cost: 390000, price: 0, qty: 0 }),
    product({ id: "pfind12", sku: "PIN-OPFIND", name: "Find", kind: "pin", cost: 300000, price: 600000, qty: 2 }),
    product({ id: "pmix12", sku: "PIN-XMMIX", name: "Mix", kind: "pin", cost: 280000, price: 0, qty: 1 }),
    product({ id: "pflip12", sku: "PIN-SSFLIP", name: "Flip", kind: "pin", cost: 500000, price: 900000, qty: 1 }),
    product({ id: "pxs12", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "opxs12", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
    product({ id: "vs12", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
  ];
  const v12Ds: StoreDataset = {
    rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" },
    products: v12Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run12 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v12Ds, isAdmin: admin, period: { year: 2026, month: 12 } } as RobotContext);

  it.each([
    ["Nhập kho pin Honor Win => hai viên, vốn 390k", "PIN-HNWIN", 2, "780.000"],
    ["Nhập kho pin Honor Win hai viên, vốn 390k", "PIN-HNWIN", 2, "780.000"],
    ["Nhập kho pin Honor Win x2, vốn 390k", "PIN-HNWIN", 2, "780.000"],
    ["Nhập kho pin Honor Win 2 viên, vốn 390k", "PIN-HNWIN", 2, "780.000"],
    ["Nhập kho pin Honor Win, ba viên, vốn 390k", "PIN-HNWIN", 3, "1.170.000"],
    ["Nhập kho pin Oppo Find => hai viên, vốn 300k", "PIN-OPFIND", 2, "600.000"],
    ["Nhập kho pin Xiaomi Mix x3, vốn 280k", "PIN-XMMIX", 3, "840.000"],
    ["Nhập kho pin Samsung Flip hai viên, vốn 500k", "PIN-SSFLIP", 2, "1.000.000"],
  ])("SL sau món model toàn chữ %s -> qty đúng tổng đúng SKU thật", (cmd, sku, q, total) => {
    const r = run12(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe(sku);
    expect(r.draft.qty).toBe(q);
    expect(r.answer).toContain(total);
    expect(r.answer).not.toContain("tự sinh");
  });

  it("hỏi giá/phiếu/tab Phiếu model chữ đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    expect(run12("Giá pin Honor Win bao nhiêu").answer).toContain("PIN-HNWIN");
    const sales = run12("Giá pin Honor Win bao nhiêu", false);
    expect(sales.answer).toContain("PIN-HNWIN");
    expect(sales.answer).not.toContain("390.000");
    expect(run12("Nhập kho pin Honor Win => hai viên, vốn 390k", false).ok).toBe(false);
    const ticket = run12("Tạo phiếu thay pin Honor Win cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" ")).toContain("PIN-HNWIN");
    const tab = resolveRobotTicketTemplatePart(v12Ds, { device: "Honor Win", name: "pin", request: "thay pin" });
    expect(tab?.product.sku).toBe("PIN-HNWIN");
    expect(tab?.statusText).toContain("Hết hàng");
  });

  it.each([
    ["Qty in", "Qty out"], ["Quantity in", "Quantity out"], ["Stock in", "Stock out"],
    ["Inbound qty", "Outbound qty"], ["SL vào", "SL ra"], ["Hàng vào", "Hàng ra"],
    ["SL nhập vào", "SL xuất ra"],
  ])("Excel cột vào %s=2 thắng cột ra %s=5, cảnh báo hai cột, plan cộng 2", (inCol, outCol) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", outCol, inCol, "Giá gốc"],
       ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], v12Products);
    expect(pv.rows[0].status, `${inCol}/${outCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    expect(planExcelImport(pv, v12Products, { updatePrice: false })[0]?.qty).toBe(2);
  });

  it("chỉ có cột ký gửi/trưng bày/mượn/tặng/khuyến mãi/ra: thiếu cột SL nhập, chặn chưa nhập gì", () => {
    for (const col of ["SL ký gửi", "SL trưng bày", "SL cho mượn", "SL tặng khách", "SL quà tặng",
      "SL khuyến mãi", "SL dùng thử", "Qty out", "SL ra", "Return qty", "Consignment qty", "Display qty"]) {
      expect(() => buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", col, "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 2, 210000]],
        v12Products), col).toThrow(/thiếu cột|Chưa nhập gì/);
    }
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL ký gửi", "SL giao hàng", "Giá gốc"],
       ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], v12Products);
    expect(pv.rows[0].importQty).toBe(2);
    expect(planExcelImport(pv, v12Products, { updatePrice: false })[0]?.qty).toBe(2);
  });

  it.each([
    ["Unit cost", "Retail price"], ["Cost price", "Selling price"],
    ["Purchase price", "Sale price"], ["Supplier price", "Customer price"],
    ["Wholesale price", "Retail price"], ["Supplier amount", "Retail amount"],
  ])("cột giá %s + %s đọc đúng, giá file khác giá cũ cảnh báo rõ, giữ/áp đúng xác nhận", (costCol, priceCol) => {
    const grid12: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    // Vòng58: giá theo vai Supplier/Wholesale unknown hỏi ánh xạ.
    const pv = /supplier|wholesale/i.test(costCol)
      ? expectAskThenManual(grid12, v12Products, costCol, "cost")
      : buildExcelPreview(grid12, v12Products);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].cost).toBe(210000);
    expect(pv.rows[0].price).toBe(450000);
    expect(pv.rows[0].warnings.join(" ")).toContain("210.000");
    expect(planExcelImport(pv, v12Products, { updatePrice: false })[0])
      .toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 200000, price: 0 });
    expect(planExcelImport(pv, v12Products, { updatePrice: true })[0])
      .toMatchObject({ cost: 210000, price: 450000 });
  });

  it.each(["giá thương lượng", "báo sau", "giá cập nhật sau", "tùy thời điểm",
    "giá theo thời điểm", "báo giá sau", "cập nhật giá sau", "giá thỏa thuận"])(
    "giá khách ghi %s = thiếu giá: vàng đúng câu spec, vẫn nhập, giữ trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], v12Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v12Products, { updatePrice: true })[0]?.price).toBe(0);
    });

  it("giá rác thật vẫn đỏ plan rỗng", () => {
    for (const price of ["abc", "thương lượng 210k5", "báo sau 450k5"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, price]], v12Products);
      expect(pv.rows[0].status, price).toBe("error");
      expect(planExcelImport(pv, v12Products, { updatePrice: true })).toEqual([]);
    }
  });

  it.each([
    ["XS", "Linh kiện zin", "PIN-IPXS"], ["XS", "Phụ tùng thay thế", "PIN-IPXS"],
    ["XS", "Linh kiện thay thế", "PIN-IPXS"], ["XS", "Phụ tùng zin", "PIN-IPXS"],
    ["XS", "Hàng linh kiện", "PIN-IPXS"], ["XS", "Hàng phụ tùng", "PIN-IPXS"],
  ])("nhóm %s + %s hợp lệ đúng SKU, không đỏ oan", (name, group, sku) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"], [name, group, sku, 1, 210000]], v12Products);
    expect(pv.rows[0].status, `${group} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].sku).toBe(sku);
  });

  it("nhóm lệch thật Ốp lưng/Màn hình + SKU pin vẫn đỏ plan rỗng", () => {
    for (const group of ["Ốp lưng", "Màn hình", "Phụ kiện", "Điện thoại"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"], ["XS", group, "PIN-IPXS", 1, 210000]], v12Products);
      expect(pv.rows[0].status, `${group} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v12Products, { updatePrice: false })).toEqual([]);
    }
  });

  it.each([
    "Nhập kho 1 dịch vụ cài đặt ứng dụng, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ cài ứng dụng, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ cập nhật ứng dụng, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ kiểm tra ứng dụng, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ cài đặt phần mềm, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ kiểm tra máy, vốn 0, giá khách 80k",
  ])("dịch vụ cài đặt/cập nhật/kiểm tra vào Bản nháp kho: %s", (cmd) => {
    const r = run12(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer, cmd).toContain("Bản nháp kho");
    expect(["PIN-IPXS", "OP-IPXS"]).not.toContain((r.draft as { sku?: string } | null)?.sku);
  });

  it("dịch vụ cài đặt ứng dụng Excel/form vốn 0 hợp lệ, vốn rác đỏ", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Cài đặt ứng dụng", "Dịch vụ", "DV-CDUD", 1, 0, 50000]], v12Products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    const form = validateImportRow(
      { name: "Cài đặt ứng dụng", kind: "dich_vu", sku: "DV-CDUD", importQty: 1, cost: 0, price: 50000 },
      v12Products);
    expect(form.checkStatus).not.toBe("red");
    const bad = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Cài đặt ứng dụng", "Dịch vụ", "DV-CDUD", 1, "abc", 50000]], v12Products);
    expect(bad.rows[0].status).toBe("error");
  });

  it("3 đường cùng Honor Win vốn 390k: câu lệnh => / Excel Qty in + giá thương lượng / form cùng SKU tồn 0->2 vàng", () => {
    const before = JSON.stringify(v12Ds);
    const cmd = run12("Nhập kho pin Honor Win => hai viên, vốn 390k");
    if (cmd.draft?.type !== "import") throw new Error(cmd.answer);
    expect(cmd.draft.preview).toMatchObject({
      sku: "PIN-HNWIN", currentQty: 0, importQty: 2, afterQty: 2, cost: 390000, checkStatus: "yellow",
    });
    expect(cmd.answer).toContain("Bản nháp kho");
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Qty out", "Qty in", "Unit cost", "Retail price"],
       ["Win", "Pin", "PIN-HNWIN", 5, 2, 390000, "giá thương lượng"]], v12Products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-HNWIN", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow(
      { name: "Win", kind: "pin", sku: "PIN-HNWIN", existingId: "pwin12", importQty: 2, cost: 390000, price: null },
      v12Products);
    expect(form).toMatchObject({ sku: "PIN-HNWIN", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v12Ds)).toBe(before);
    const plan = planExcelImport(pv, v12Products, { updatePrice: false });
    expect(Object.keys(plan[0]).sort()).toEqual(["cost", "id", "kind", "name", "price", "qty", "sku"]);
  });
});

// VÒNG 13 — checker vòng 12 NO-GO 5 họ: Excel cột received dạng
// Stock/Goods + cột xuất/ra đối chiếu, chỉ cột hao hụt/mất/hư/thất
// thoát, cột giá MSRP/RRP/list/retail, placeholder giá tốt liên hệ/
// chưa có giá bán/theo thị trường/báo giá khi nhập, tên clone/zin/
// bóc máy/lô lệch biến thể SKU thật. Sửa gốc họ cột chủ ngữ+động từ
// vào/ra, họ đối chiếu hao hụt, họ giá niêm yết, ô trống ngữ nghĩa,
// biến thể trong validator chung 3 đường.
describe("VÒNG 13 — Excel received/xuất-ra/hao hụt/MSRP/placeholder/biến thể clone-zin", () => {
  const v13Products: Product[] = [
    product({ id: "pxs13", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "p12zin13", sku: "PIN-IP12-ZIN", name: "12 zin", kind: "pin", cost: 280000, price: 560000, qty: 2 }),
    product({ id: "opxs13", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
  ];
  const v13Ds: StoreDataset = {
    rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" },
    products: v13Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run13 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v13Ds, isAdmin: admin, period: { year: 2026, month: 12 } } as RobotContext);
  const H13 = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];

  it.each([
    ["Stock received", "Stock issued"], ["Goods received", "Goods dispatched"],
    ["Hàng nhập", "Hàng xuất"], ["Nhập vào", "Xuất ra"],
    ["Items received", "Items issued"], ["Units received", "Units dispatched"],
    ["Received stock", "Issued stock"], ["Hàng nhận", "Hàng xuất"],
  ])("cột %s=2 thắng %s=5, cảnh báo hai cột + mapping đối chiếu, plan cộng 2", (realCol, altCol) => {
    const pv = buildExcelPreview([H13([altCol, realCol]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], v13Products);
    expect(pv.rows[0].status, `${realCol}/${altCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    expect(pv.mapping).toContainEqual({ field: "SL nhập", header: realCol });
    expect(pv.mapping).toContainEqual({ field: "SL đối chiếu (không dùng)", header: altCol });
    expect(planExcelImport(pv, v13Products, { updatePrice: false })[0]?.qty).toBe(2);
  });

  it.each(["SL hao hụt", "SL mất", "SL hư", "SL thất thoát", "SL vỡ", "SL gãy",
    "Shrinkage qty", "Loss qty", "Reserved qty", "SL tối thiểu"])(
    "chỉ cột %s: thiếu cột SL nhập, chặn chưa nhập gì", (col) => {
      expect(() => buildExcelPreview([H13([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], v13Products), col)
        .toThrow(/thiếu cột|Chưa nhập gì/);
    });

  it.each([
    ["Wholesale price", "MSRP"], ["Unit cost", "RRP"],
    ["Purchase cost", "List price"], ["Giá mua vào", "Giá đề xuất"],
    ["Cost price", "Suggested retail price"],
  ])("cột giá %s + %s đọc đúng vốn/giá khách, lệch giá cũ cảnh báo, giữ/áp đúng", (costCol, priceCol) => {
    const grid13: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    const pv = /wholesale/i.test(costCol)
      ? expectAskThenManual(grid13, v13Products, costCol, "cost")
      : buildExcelPreview(grid13, v13Products);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0]).toMatchObject({ cost: 210000, price: 450000 });
    expect(pv.rows[0].warnings.join(" ")).toContain("210.000");
    expect(pv.rows[0].warnings.join(" ")).toContain("450.000");
    expect(planExcelImport(pv, v13Products, { updatePrice: false })[0])
      .toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 200000, price: 0 });
    expect(planExcelImport(pv, v13Products, { updatePrice: true })[0])
      .toMatchObject({ cost: 210000, price: 450000 });
  });

  it.each(["giá tốt liên hệ", "chưa có giá bán", "theo thị trường", "báo giá khi nhập",
    "giá theo yêu cầu", "liên lạc báo giá", "giá thay đổi theo ngày", "báo giá"])(
    "giá khách ghi %s = thiếu giá: vàng đúng câu spec, vẫn nhập, giữ trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], v13Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v13Products, { updatePrice: true })[0]?.price).toBe(0);
    });

  it("giá rác thật vẫn đỏ plan rỗng", () => {
    for (const price of ["abc", "giá tốt 450k5", "theo thị trường 123"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, price]], v13Products);
      expect(pv.rows[0].status, price).toBe("error");
      expect(planExcelImport(pv, v13Products, { updatePrice: true })).toEqual([]);
    }
  });

  it.each([
    ["XS clone", "Pin", "PIN-IPXS", /clone/i],
    ["XS zin", "Pin", "PIN-IPXS", /zin/i],
    ["XS hàng lô", "Pin", "PIN-IPXS", /lô/i],
    ["XS", "Pin clone", "PIN-IPXS", /clone/i],
    ["12", "Pin", "PIN-IP12-ZIN", /zin/i],
  ])("tên/nhóm %s + %s lệch biến thể SKU: vàng cảnh báo rõ, không cộng tồn lặng", (name, group, sku, re) => {
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
      [name, group, sku, 2, sku === "PIN-IP12-ZIN" ? 280000 : 200000]], v13Products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings.join(" ")).toMatch(re);
    expect(pv.rows[0].warnings.join(" ")).toMatch(/lệch|kiểm tra/i);
  });

  it("clone lệch zin đỏ plan rỗng; đúng biến thể zin bóc máy/trần không cảnh báo biến thể", () => {
    const bad = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
      ["12 clone", "Pin", "PIN-IP12-ZIN", 2, 150000]], v13Products);
    expect(bad.rows[0].status, bad.rows[0].issues.join(";")).toBe("error");
    expect(planExcelImport(bad, v13Products, { updatePrice: false })).toEqual([]);
    const zin = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["12 zin bóc máy", "Pin", "PIN-IP12-ZIN", 2, 280000, 560000]], v13Products);
    expect(zin.rows[0].status, zin.rows[0].issues.join(";")).toBe("valid");
    expect(zin.rows[0].warnings.join(" ")).not.toMatch(/biến thể/);
    const plain = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
      ["XS", "Pin", "PIN-IPXS", 2, 200000]], v13Products);
    expect(plain.rows[0].warnings.join(" ")).not.toMatch(/biến thể/);
  });

  it("biến thể câu lệnh/form: clone mã trần vàng cảnh báo, clone mã zin chặn, đúng zin im lặng, SALES chặn", () => {
    const clone = run13("Nhập kho 2 pin XS clone mã PIN-IPXS, vốn 150k");
    expect(clone.ok, `${clone.answer} :: ${clone.warnings.join(";")}`).toBe(true);
    if (clone.draft?.type !== "import") throw new Error(clone.answer);
    expect(clone.draft.sku).toBe("PIN-IPXS");
    expect(clone.draft.preview.checkStatus).toBe("yellow");
    expect(clone.warnings.join(" ")).toMatch(/clone/i);
    expect(run13("Nhập kho 2 pin XS clone mã PIN-IPXS, vốn 150k", false).ok).toBe(false);
    expect(run13("Nhập kho 2 pin 12 clone mã PIN-IP12-ZIN, vốn 150k").ok).toBe(false);
    const zin = run13("Nhập kho 2 pin 12 zin bóc máy, vốn 280k");
    expect(zin.ok, `${zin.answer} :: ${zin.warnings.join(";")}`).toBe(true);
    if (zin.draft?.type !== "import") throw new Error(zin.answer);
    expect(zin.draft.sku).toBe("PIN-IP12-ZIN");
    expect(zin.warnings.join(" ")).not.toMatch(/biến thể/);
    const bare = run13("Nhập kho 2 pin 12, vốn 280k");
    expect(bare.ok, `${bare.answer} :: ${bare.warnings.join(";")}`).toBe(true);
    expect(bare.warnings.join(" ")).toMatch(/biến thể/);
    const form = validateImportRow(
      { name: "XS clone", kind: "pin", sku: "PIN-IPXS", existingId: "pxs13", importQty: 2, cost: 150000, price: null },
      v13Products);
    expect(form.checkStatus).toBe("yellow");
    expect(form.warnings.join(" ")).toMatch(/clone/i);
    const formBad = validateImportRow(
      { name: "12 clone", kind: "pin", sku: "PIN-IP12-ZIN", existingId: "p12zin13", importQty: 2, cost: 150000, price: null },
      v13Products);
    expect(formBad.checkStatus).toBe("red");
  });

  it("3 đường cùng XS clone vốn 150k: cùng SKU tồn 0->2 vàng cảnh báo clone, không trường tiền/quỹ", () => {
    const before = JSON.stringify(v13Ds);
    const cmd = run13("Nhập kho 2 pin XS clone mã PIN-IPXS, vốn 150k");
    if (cmd.draft?.type !== "import") throw new Error(cmd.answer);
    expect(cmd.draft.preview).toMatchObject({
      sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, cost: 150000, checkStatus: "yellow",
    });
    const pv = expectAskThenManual(
      [["Hàng hóa", "Nhóm", "SKU", "Stock received", "Stock issued", "Wholesale price", "MSRP"],
       ["XS clone", "Pin", "PIN-IPXS", 2, 5, 150000, "giá tốt liên hệ"]], v13Products, "Wholesale price", "cost");
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({
      sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow",
    });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.rows[0].warnings.join(" ")).toMatch(/clone/i);
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    const form = validateImportRow(
      { name: "XS clone", kind: "pin", sku: "PIN-IPXS", existingId: "pxs13", importQty: 2, cost: 150000, price: null },
      v13Products);
    expect(form).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(JSON.stringify(v13Ds)).toBe(before);
    const plan = planExcelImport(pv, v13Products, { updatePrice: false });
    expect(Object.keys(plan[0]).sort()).toEqual(["cost", "id", "kind", "name", "price", "qty", "sku"]);
    expect(cmd.answer).toContain("Bản nháp kho");
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
  });
});

// VÒNG 14 — checker vòng 13 NO-GO 3 họ: Excel cột vào/ra họ mới
// (Items in/out, Nhận/Giao hàng, Inward/Outward, Hàng về/đi),
// placeholder đang chờ báo giá/call for price, dịch vụ mở khóa máy.
// Sửa gốc: hướng vào/nhận/in/inward/received thắng ra/giao/out/
// outward mọi chủ ngữ/động từ Anh/Việt, cột ra chỉ đối chiếu +
// cảnh báo hai cột + mapping; ô trống ngữ nghĩa giá Anh/Việt vàng
// đúng câu spec, rác thật đỏ; tên dịch vụ mở/bẻ khóa/cài đặt/cập
// nhật/kiểm tra/khôi phục + vốn/giá vào Bản nháp kho như Excel/
// form, lệnh mở khóa hệ thống thật vẫn chặn an toàn.
describe("VÒNG 14 — Excel vào/ra + placeholder chờ báo giá + dịch vụ mở khóa", () => {
  const v14Products: Product[] = [
    product({ id: "pxs14", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "p13prm14", sku: "PIN-IP13PRM", name: "13 prm", kind: "pin", cost: 325000, price: 650000, qty: 3 }),
    product({ id: "opxs14", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
    product({ id: "dvmk14", sku: "DV-MK", name: "Mở khóa máy", kind: "dich_vu", cost: 0, price: 200000, qty: 1 }),
  ];
  const v14Ds: StoreDataset = {
    rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" },
    products: v14Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run14 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v14Ds, isAdmin: admin, period: { year: 2026, month: 12 } } as RobotContext);
  const H14 = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];

  it.each([
    ["Items in", "Items out"], ["Nhận hàng", "Giao hàng"],
    ["Inward quantity", "Outward quantity"], ["Hàng về", "Hàng đi"],
    ["Products in", "Products out"], ["SL vào", "SL ra"],
    ["Số lượng về", "Số lượng đi"], ["Input quantity", "Output quantity"],
    ["Stock input", "Stock output"], ["Entry quantity", "Exit quantity"],
    ["Goods receipt", "Goods issue"], ["Warehouse in", "Warehouse out"],
    ["Movement in", "Movement out"], ["Hàng đến", "Hàng đi"],
    ["SL nhận", "SL giao"], ["Quantity inward", "Quantity outward"],
    ["In", "Out"], ["Vào", "Ra"], ["Về", "Đi"],
    ["Sản phẩm nhập", "Sản phẩm xuất"], ["Món vào", "Món ra"],
    ["Received quantity", "Delivered quantity"],
    ["Hàng nhận về", "Hàng giao đi"], ["SL nhập vào", "SL xuất ra"],
  ])("cột vào %s=2 thắng cột ra %s=5 mọi thứ tự cột, cảnh báo + mapping đối chiếu, plan cộng 2", (realCol, altCol) => {
    for (const cols of [[altCol, realCol], [realCol, altCol]]) {
      const row = cols[0] === altCol ? [5, 2] : [2, 5];
      const pv = buildExcelPreview([H14(cols), ["XS", "Pin", "PIN-IPXS", ...row, 210000]], v14Products);
      expect(pv.rows[0].status, `${cols.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
      expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
      expect(pv.mapping).toContainEqual({ field: "SL nhập", header: realCol });
      expect(pv.mapping).toContainEqual({ field: "SL đối chiếu (không dùng)", header: altCol });
      expect(planExcelImport(pv, v14Products, { updatePrice: false })[0]?.qty).toBe(2);
    }
  });

  it("giao hàng một mình vẫn thắng đặt/kế hoạch; in stock là tồn đối chiếu không cướp SL nhập", () => {
    const giao = buildExcelPreview(
      [H14(["SL đặt hàng", "SL giao hàng"]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], v14Products);
    expect(giao.rows[0].importQty).toBe(2);
    expect(giao.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    const stock = buildExcelPreview(
      [H14(["In stock", "Stock in"]), ["XS", "Pin", "PIN-IPXS", 99, 2, 210000]], v14Products);
    expect(stock.rows[0].importQty).toBe(2);
    expect(stock.mapping).toContainEqual({ field: "SL nhập", header: "Stock in" });
    expect(stock.rows[0].info.join(" ")).toContain("tồn hiện tại trong file 99");
  });

  it.each(["Items out", "Hàng đi", "Outward quantity", "Output", "Ra", "Đi", "SL đi", "Hàng ra"])(
    "chỉ cột ra %s: thiếu cột SL nhập, chặn chưa nhập gì", (col) => {
      expect(() => buildExcelPreview([H14([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], v14Products), col)
        .toThrow(/thiếu cột|Chưa nhập gì/);
    });

  it.each([
    "đang chờ báo giá", "call for price", "chờ báo giá", "đợi nhà cung cấp báo giá",
    "giá đang chờ cập nhật", "chưa chốt giá", "giá tạm tính", "please call for pricing",
    "contact us for price", "awaiting supplier quote", "pending quotation",
    "price available on request", "inbox để báo giá", "liên hệ để được báo giá",
    "giá chưa cố định", "chờ niêm yết giá", "ask for price",
  ])("giá khách ghi %s = thiếu giá: vàng đúng câu spec, vẫn nhập, giữ trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], v14Products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, v14Products, { updatePrice: true })[0]?.price).toBe(0);
  });

  it("placeholder mã mới trống giá, SKU cũ giữ giá cũ; rác thật vẫn đỏ plan rỗng", () => {
    const fresh = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["16", "Pin", "PIN-IP16", 2, 300000, "đang chờ báo giá"]], v14Products);
    expect(fresh.rows[0].status, fresh.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(fresh, v14Products, { updatePrice: true })[0]?.price).toBe(0);
    const old = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["13 prm", "Pin", "PIN-IP13PRM", 2, 325000, "call for price"]], v14Products);
    expect(old.rows[0].status, old.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(old, v14Products, { updatePrice: true })[0]?.price).toBe(650000);
    for (const bad of ["call abc", "chờ hàng 123", "awaiting 450k5", "giá chờ xyz", "abc"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], v14Products);
      expect(pv.rows[0].status, bad).toBe("error");
      expect(planExcelImport(pv, v14Products, { updatePrice: true })).toEqual([]);
    }
  });

  it.each([
    "Nhập kho 1 dịch vụ mở khóa máy, vốn 0, giá khách 200k",
    "Nhập kho 1 dịch vụ bẻ khóa iCloud, vốn 0, giá khách 300k",
    "Nhập kho 1 dịch vụ cài đặt ứng dụng, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ cập nhật phần mềm, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ kiểm tra máy, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ khôi phục dữ liệu, vốn 0, giá khách 300k",
    "Nhập kho 1 dịch vụ tạo tài khoản, vốn 0, giá khách 50k",
    "Nhập kho 1 mở khóa máy, vốn 0, giá khách 200k",
    "Nhập kho 1 bẻ khóa iCloud, vốn 0, giá khách 300k",
    "Nhập kho 1 cài đặt ứng dụng, vốn 0, giá khách 50k",
    "Nhập kho 1 cập nhật phần mềm, vốn 0, giá khách 100k",
    "Nhập kho 1 kiểm tra máy, vốn 0, giá khách 50k",
    "Nhập kho 1 khôi phục dữ liệu, vốn 0, giá khách 300k",
  ])("%s -> Bản nháp kho dịch vụ, không cướp SKU pin/ốp", (cmd) => {
    const r = run14(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.kind).toBe("dich_vu");
    expect(["PIN-IPXS", "OP-IPXS"]).not.toContain(r.draft.sku);
    expect(r.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
  });

  it("dịch vụ mở khóa đã có khớp SKU dịch vụ thật; SALES chặn; vốn rác/âm chặn", () => {
    const r = run14("Nhập kho 1 dịch vụ mở khóa máy, vốn 0, giá khách 200k");
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe("DV-MK");
    expect(r.draft.existingProductId).toBe("dvmk14");
    expect(run14("Nhập kho 1 dịch vụ mở khóa máy, vốn 0, giá khách 200k", false).ok).toBe(false);
    expect(run14("Nhập kho 1 mở khóa máy, vốn -50k, giá khách 200k").ok).toBe(false);
    const pvBad = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["Mở khóa máy", "Dịch vụ", "DV-MK", 1, "abc", 200000]], v14Products);
    expect(pvBad.rows[0].status).toBe("error");
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["Mở khóa máy", "Dịch vụ", "DV-MK", 1, 0, "đang chờ báo giá"]], v14Products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, v14Products, { updatePrice: true })[0]?.price).toBe(200000);
    const form = validateImportRow(
      { name: "Mở khóa máy", kind: "dich_vu", sku: "DV-MK", existingId: "dvmk14", importQty: 1, cost: 0, price: null },
      v14Products);
    expect(form.checkStatus).not.toBe("red");
    expect(form.price).toBe(200000);
  });

  it("lệnh mở khóa hệ thống thật vẫn chặn an toàn; ý thứ hai ngoài slot dịch vụ vẫn chặn", () => {
    for (const cmd of ["Mở khóa máy", "Mở khóa hệ thống", "Mở khóa app", "Bẻ khóa iCloud"]) {
      const r = run14(cmd);
      expect(r.draft, `${cmd} :: ${r.answer}`).toBeNull();
      expect(r.answer + r.warnings.join(" "), cmd).toMatch(/không tự mở khóa|chặn|Hệ thống/);
    }
    expect(run14("Nhập kho 1 dịch vụ mở khóa máy, vốn 0, giá khách 200k và bán ốp XS").ok).toBe(false);
    expect(run14("Nhập kho 1 dịch vụ mở khóa máy rồi mở Kho, vốn 0, giá khách 200k").ok).toBe(false);
  });

  it("3 đường cùng mở khóa máy vốn 0: cùng SKU dịch vụ, thiếu giá khách vàng đúng câu spec", () => {
    const before = JSON.stringify(v14Ds);
    const cmd = run14("Nhập kho 1 mở khóa iCloud, vốn 0");
    expect(cmd.ok, `${cmd.answer} :: ${cmd.warnings.join(";")}`).toBe(true);
    if (cmd.draft?.type !== "import") throw new Error(cmd.answer);
    expect(cmd.draft.preview).toMatchObject({ importQty: 1, cost: 0, checkStatus: "yellow" });
    expect(cmd.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Items in", "Items out", "Giá gốc", "Giá khách"],
       ["Mở khóa iCloud", "Dịch vụ", "DV-MKI", 1, 5, 0, "call for price"]], v14Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({
      sku: "DV-MKI", importQty: 1, checkStatus: "yellow",
    });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    const form = validateImportRow(
      { name: "Mở khóa iCloud", kind: "dich_vu", sku: "DV-MKI", importQty: 1, cost: 0, price: null },
      v14Products);
    expect(form).toMatchObject({ sku: "DV-MKI", importQty: 1, cost: 0, checkStatus: "yellow" });
    expect(JSON.stringify(v14Ds)).toBe(before);
    const plan = planExcelImport(pv, v14Products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "DV-MKI", qty: 1, cost: 0, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
  });
});

// VÒNG 15 — checker vòng 14 NO-GO 2 họ: placeholder giá khách
// định giá sau/POA/TBA/price on application/inbox giá đỏ oan +
// dịch vụ gia hạn bảo hành chặn oan. Sửa gốc: họ ô trống ngữ
// nghĩa giá Anh/Việt (viết tắt bảng giá POA/TBA/TBC/RFQ, định
// giá sau, inbox/ib/pm/nhắn tin giá, price on application, to
// be advised) vàng đúng câu spec, rác thật đỏ; tên dịch vụ gia
// hạn/mở rộng/kéo dài bảo hành + vốn/giá vào Bản nháp kho như
// mọi dịch vụ (có/không chữ "dịch vụ", khớp SKU dịch vụ đã có),
// lệnh bảo hành hệ thống ngoài slot nhập vẫn chặn an toàn.
describe("VÒNG 15 — placeholder định giá sau/POA/inbox giá + dịch vụ gia hạn bảo hành", () => {
  const v15Products: Product[] = [
    product({ id: "pxs15", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "p13prm15", sku: "PIN-IP13PRM", name: "13 prm", kind: "pin", cost: 325000, price: 650000, qty: 3 }),
    product({ id: "opxs15", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
    product({ id: "dvbh15", sku: "DV-GHBH", name: "Gia hạn bảo hành", kind: "dich_vu", cost: 0, price: 400000, qty: 0 }),
    product({ id: "dvbhmr15", sku: "DV-BHMR", name: "Bảo hành mở rộng", kind: "dich_vu", cost: 0, price: 500000, qty: 0 }),
  ];
  const v15Ds: StoreDataset = {
    rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" },
    products: v15Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run15 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v15Ds, isAdmin: admin, period: { year: 2026, month: 12 } } as RobotContext);

  it.each([
    "định giá sau", "POA", "P.O.A", "TBA", "TBC", "price on application",
    "pricing on application", "price upon application", "on application",
    "to be advised", "price to be confirmed", "inbox giá", "giá inbox",
    "ib giá", "pm giá", "nhắn tin báo giá", "nhắn tin để biết giá",
    "comment báo giá", "sẽ định giá", "chờ định giá", "đang định giá",
    "giá riêng", "báo giá riêng", "tư vấn giá", "hỏi shop",
    "price tba", "tba price", "RFQ", "request for quotation",
  ])("giá khách ghi %s = thiếu giá: vàng đúng câu spec, vẫn nhập, giữ trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], v15Products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, v15Products, { updatePrice: true })[0]?.price).toBe(0);
  });

  it("placeholder POA/inbox mã mới trống giá, SKU cũ giữ giá cũ; giá gốc placeholder mã mới đỏ; rác thật đỏ", () => {
    const fresh = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["16", "Pin", "PIN-IP16", 2, 300000, "POA"]], v15Products);
    expect(fresh.rows[0].status, fresh.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(fresh, v15Products, { updatePrice: true })[0]?.price).toBe(0);
    for (const missing of ["POA", "inbox giá", "định giá sau"]) {
      const old = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["13 prm", "Pin", "PIN-IP13PRM", 2, 325000, missing]], v15Products);
      expect(old.rows[0].status, `${missing} :: ${old.rows[0].issues.join(";")}`).toBe("valid");
      expect(planExcelImport(old, v15Products, { updatePrice: true })[0]?.price).toBe(650000);
    }
    const badCost = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["16", "Pin", "PIN-IP16", 2, "POA", 450000]], v15Products);
    expect(badCost.rows[0].status, badCost.rows[0].issues.join(";")).toBe("error");
    expect(planExcelImport(badCost, v15Products, { updatePrice: true })).toEqual([]);
    for (const bad of ["abc", "call abc", "poa abc", "inbox 450k5", "định giá 450k", "price on application xyz", "giá chờ xyz"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], v15Products);
      expect(pv.rows[0].status, bad).toBe("error");
      expect(planExcelImport(pv, v15Products, { updatePrice: true })).toEqual([]);
    }
  });

  it.each([
    "Nhập kho 1 dịch vụ gia hạn bảo hành, vốn 0, giá khách 400k",
    "Nhập kho 1 gia hạn bảo hành, vốn 0, giá khách 400k",
    "Nhập kho 1 dịch vụ mở rộng bảo hành, vốn 0, giá khách 400k",
    "Nhập kho 1 mở rộng bảo hành, vốn 0, giá khách 400k",
    "Nhập kho 1 dịch vụ bảo hành mở rộng, vốn 0, giá khách 500k",
    "Nhập kho 1 bảo hành mở rộng, vốn 0, giá khách 500k",
    "Nhập kho 1 dịch vụ kéo dài bảo hành, vốn 0, giá khách 400k",
    "Nhập kho 1 kéo dài bảo hành, vốn 0, giá khách 400k",
    "Nhập kho 1 dịch vụ gia hạn gói bảo hành, vốn 0, giá khách 400k",
    "Nhập kho 1 gói bảo hành mở rộng, vốn 0, giá khách 400k",
    "Nhập kho 1 dịch vụ bảo hành gia hạn, vốn 0, giá khách 400k",
    "Nhập kho 1 extended warranty, vốn 0, giá khách 400k",
    "Nhập kho 1 dịch vụ gia hạn bảo hành 12 tháng, vốn 0, giá khách 400k",
    "Hàng về 1 dịch vụ gia hạn bảo hành, vốn 0, giá khách 400k",
    "Hàng về 1 dịch vụ mở rộng bảo hành, vốn 0, giá khách 400k",
  ])("%s -> Bản nháp kho dịch vụ, không cướp SKU pin/ốp", (cmd) => {
    const r = run15(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.kind).toBe("dich_vu");
    expect(r.draft.cost).toBe(0);
    expect(["PIN-IPXS", "OP-IPXS"]).not.toContain(r.draft.sku);
    expect(r.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
  });

  it("gia hạn/mở rộng bảo hành đã có khớp SKU dịch vụ thật; SALES chặn; vốn rác/âm chặn", () => {
    const r = run15("Nhập kho 1 dịch vụ gia hạn bảo hành, vốn 0, giá khách 400k");
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe("DV-GHBH");
    expect(r.draft.existingProductId).toBe("dvbh15");
    const r2 = run15("Nhập kho 1 mở rộng bảo hành, vốn 0, giá khách 500k");
    if (r2.draft?.type !== "import") throw new Error(r2.answer);
    expect(r2.draft.sku).toBe("DV-BHMR");
    expect(run15("Nhập kho 1 dịch vụ gia hạn bảo hành, vốn 0, giá khách 400k", false).ok).toBe(false);
    expect(run15("Nhập kho 1 dịch vụ gia hạn bảo hành, vốn -50k, giá khách 400k").ok).toBe(false);
    expect(run15("Nhập kho 1 dịch vụ gia hạn bảo hành, vốn abc, giá khách 400k").ok).toBe(false);
    const pvBad = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["Gia hạn bảo hành", "Dịch vụ", "DV-GHBH", 1, "abc", 400000]], v15Products);
    expect(pvBad.rows[0].status).toBe("error");
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["Gia hạn bảo hành", "Dịch vụ", "DV-GHBH", 1, 0, "POA"]], v15Products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, v15Products, { updatePrice: true })[0]?.price).toBe(400000);
    const form = validateImportRow(
      { name: "Gia hạn bảo hành", kind: "dich_vu", sku: "DV-GHBH", existingId: "dvbh15", importQty: 1, cost: 0, price: null },
      v15Products);
    expect(form.checkStatus).not.toBe("red");
    expect(form.price).toBe(400000);
  });

  it("lệnh bảo hành hệ thống ngoài slot nhập vẫn chặn an toàn; ý thứ hai vẫn chặn", () => {
    const soon = run15("Bảo hành sắp hết hạn");
    expect(soon.intent).toBe("query-warranty");
    expect(soon.draft).toBeNull();
    const check = run15("Kiểm tra bảo hành còn bao lâu");
    expect(check.intent).toBe("query-warranty");
    expect(check.draft).toBeNull();
    expect(run15("Gia hạn bảo hành cho khách, thu 400k").ok).toBe(false);
    expect(run15("Nhập kho 1 dịch vụ gia hạn bảo hành, vốn 0, giá khách 400k và bán ốp XS").ok).toBe(false);
    expect(run15("Nhập kho 1 dịch vụ gia hạn bảo hành, vốn 0, giá khách 400k, bảo hành 6 tháng").ok).toBe(false);
    expect(run15("Nhập kho 2 pin XS, vốn 210k, gia hạn bảo hành 400k").ok).toBe(false);
  });

  it("3 đường cùng gia hạn bảo hành vốn 0 + placeholder POA: cùng SKU, thiếu giá khách vàng đúng câu spec", () => {
    const before = JSON.stringify(v15Ds);
    const cmd = run15("Nhập kho 1 gia hạn bảo hành, vốn 0");
    expect(cmd.ok, `${cmd.answer} :: ${cmd.warnings.join(";")}`).toBe(true);
    if (cmd.draft?.type !== "import") throw new Error(cmd.answer);
    expect(cmd.draft.sku).toBe("DV-GHBH");
    expect(cmd.draft.preview).toMatchObject({ importQty: 1, cost: 0 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Gia hạn bảo hành", "Dịch vụ", "DV-GHBH", 1, 0, "inbox giá"]], v15Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ sku: "DV-GHBH", importQty: 1 });
    expect(planExcelImport(pv, v15Products, { updatePrice: true })[0]?.price).toBe(400000);
    const form = validateImportRow(
      { name: "Gia hạn bảo hành", kind: "dich_vu", sku: "DV-GHBH", existingId: "dvbh15", importQty: 1, cost: 0, price: null },
      v15Products);
    expect(form).toMatchObject({ sku: "DV-GHBH", importQty: 1, cost: 0, price: 400000 });
    expect(JSON.stringify(v15Ds)).toBe(before);
    const plan = planExcelImport(pv, v15Products, { updatePrice: false });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
  });
});

// ------------------------------------------------------------------
// VÒNG 16: (1) Excel cột đến/rời/đi/về kho Anh/Việt + placeholder
// DM/inbox/message (checker vòng 15); (2) câu lệnh ngẫu nhiên/lộn
// xộn từ demo Random Command anh gửi bổ sung (2 file demo soi hết:
// HTML 167 dòng + gemini js 218 dòng) — chỉ áp họ phrasing đúng
// spec anh chốt, không chép SKU/giá/tên mẫu demo, catalog clone
// của ma trận. Multi-item/fuzzy/mặc định lặng demo không áp:
// fail-safe chặn hỏi rõ giữ nguyên (test dưới khóa lại).
describe("vòng 16: Excel cột đến/rời + DM/inbox + câu lệnh demo lộn xộn", () => {
  const v16Products: Product[] = [
    product({ id: "v16xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v1613prm", sku: "PIN-IP13PRM", name: "13 prm", kind: "pin", cost: 325000, price: 650000, qty: 3 }),
    product({ id: "v16cap", sku: "CAP-TYPEC", name: "Type-C", kind: "phu_kien", cost: 30000, price: 60000, qty: 5 }),
    product({ id: "v16op", sku: "OP-IP13PRM", name: "13 prm", kind: "phu_kien", cost: 35000, price: 80000, qty: 4 }),
    product({ id: "v16mh", sku: "MH-IP12", name: "Màn 12", kind: "linh_kien", cost: 900000, price: 1500000, qty: 2 }),
    product({ id: "v16cu", sku: "CU-20W", name: "20W", kind: "phu_kien", cost: 80000, price: 150000, qty: 6 }),
    product({ id: "v16cl", sku: "CL-IP13PRM", name: "13 prm", kind: "cuong_luc", cost: 20000, price: 50000, qty: 9 }),
  ];
  const v16Ds: StoreDataset = {
    rev: 1, storeId: "v16", storeName: "V16", bank: { bin: "", account: "", name: "" },
    products: v16Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run16 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v16Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const H16 = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];

  it.each([
    ["Hàng đến", "Hàng rời"], ["Đến kho", "Đi kho"], ["Về kho", "Rời kho"],
    ["Hàng về", "Hàng rời kho"], ["Tới kho", "Rời khỏi kho"], ["Hàng tới", "Hàng đi"],
    ["Đến nơi", "Đi khỏi kho"], ["Về tới kho", "Rời kho"],
    ["Arrived", "Departed"], ["Qty arrived", "Qty departed"],
    ["Arrival qty", "Departure qty"], ["Items arrived", "Items departed"],
    ["SL đến kho", "SL rời kho"], ["Số lượng hàng đến", "Số lượng hàng rời"],
  ])("Excel cột %s=2 thắng %s=5 mọi thứ tự: cảnh báo hai cột + mapping đối chiếu + plan 2", (realCol, altCol) => {
    for (const cols of [[altCol, realCol], [realCol, altCol]]) {
      const row = cols[0] === altCol ? [5, 2] : [2, 5];
      const pv = buildExcelPreview([H16(cols), ["XS", "Pin", "PIN-IPXS", ...row, 210000]], v16Products);
      expect(pv.rows[0].status, `${cols.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
      expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
      expect(pv.mapping).toContainEqual({ field: "SL đối chiếu (không dùng)", header: altCol });
      expect(planExcelImport(pv, v16Products, { updatePrice: false })[0]?.qty).toBe(2);
    }
  });

  it.each([
    ["Đến kho", "SL sắp đến kho"], ["Hàng đến", "Hàng sắp đến"],
    ["Arrived", "Expected arrival"], ["Về kho", "Chờ về kho"],
  ])("Excel %s=2 thật thắng %s=5 kế hoạch: cảnh báo + mapping đối chiếu", (realCol, altCol) => {
    for (const cols of [[altCol, realCol], [realCol, altCol]]) {
      const row = cols[0] === altCol ? [5, 2] : [2, 5];
      const pv = buildExcelPreview([H16(cols), ["XS", "Pin", "PIN-IPXS", ...row, 210000]], v16Products);
      expect(pv.rows[0].importQty, `${cols.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe(2);
      expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
      expect(pv.mapping).toContainEqual({ field: "SL đối chiếu (không dùng)", header: altCol });
    }
  });

  it("chỉ cột rời/đi/departed: chặn thiếu cột SL chưa nhập gì; chỉ cột đến/arrived nhập đúng", () => {
    for (const col of ["Hàng rời", "Rời kho", "Đi kho", "Hàng rời kho", "Departed", "Qty departed"]) {
      expect(() => buildExcelPreview([H16([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], v16Products), col)
        .toThrow(/thiếu cột|Chưa nhập gì/);
    }
    for (const col of ["Đến kho", "Hàng đến", "Arrived", "Về kho"]) {
      const pv = buildExcelPreview([H16([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], v16Products);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty).toBe(2);
    }
  });

  it("Excel cột Nhà cung cấp/Ngày nhập chỉ đối chiếu + mapping rõ, plan không đổi; Supplier price là giá gốc", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Hàng đến", "Hàng rời", "Giá gốc", "Giá khách", "Nhà cung cấp", "Ngày nhập"],
       ["XS", "Pin", "PIN-IPXS", 2, 5, 210000, "DM for price", "NCC A", "30/12/2026"]], v16Products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Nhà cung cấp" });
    expect(pv.mapping).toContainEqual({ field: "Ngày nhập (đối chiếu)", header: "Ngày nhập" });
    expect(pv.rows[0].info.join(" ")).toContain("chưa lưu nhà cung cấp");
    expect(pv.rows[0].info.join(" ")).toContain("lịch sử ghi lúc anh xác nhận");
    expect(planExcelImport(pv, v16Products, { updatePrice: true })[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, price: 0 });
    const pv2 = expectAskThenManual(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Supplier price", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v16Products, "Supplier price", "cost");
    expect(pv2.rows[0].cost).toBe(210000);
    expect(pv2.mapping).not.toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Supplier price" });
  });

  it.each([
    "DM for price", "price in inbox", "DM for pricing", "message for price",
    "text for price", "chat for price", "price via DM", "DM us for price",
    "direct message for price", "giá qua inbox", "nhắn tin hỏi giá",
    "gửi tin nhắn báo giá", "DM", "inbox for price",
  ])("Excel giá khách ghi %s = thiếu giá: vàng đúng câu spec, vẫn nhập, giữ trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], v16Products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, v16Products, { updatePrice: true })[0]?.price).toBe(0);
  });

  it("DM/inbox mã mới trống giá, SKU cũ có giá giữ giá cũ xanh, giá gốc placeholder đỏ, rác đỏ", () => {
    const pvNew = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["16 Pro", "Pin", "PIN-IP16PRO", 2, 450000, "DM for price"]], v16Products);
    expect(pvNew.rows[0].status, pvNew.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvNew, v16Products, { updatePrice: true })[0]?.price).toBe(0);
    const pvOld = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["13 prm", "Pin", "PIN-IP13PRM", 2, 325000, "price in inbox"]], v16Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v16Products, { updatePrice: true })[0]?.price).toBe(650000);
    const pvCost = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["16 Pro", "Pin", "PIN-IP16PRO", 2, "DM for price", 900000]], v16Products);
    expect(pvCost.rows[0].status).toBe("error");
    for (const bad of ["DM abc", "DM 450k5", "price in abc", "message xyz", "chat 123", "giá qua DM xyz"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], v16Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v16Products, { updatePrice: true })).toEqual([]);
    }
  });

  it.each([
    ["Lấy thêm cho tôi 10 sợi cáp Type-C nhé, đầu vào 35k, bán ra 65k", "CAP-TYPEC", 10, 35000, 65000],
    ["Mình vừa lấy 2 viên pin iPhone XS, giá vốn 210k, để giá bán 450k", "PIN-IPXS", 2, 210000, 450000],
    ["Bổ sung kho 5 viên pin iPhone XS giá 180 nghìn một viên, bán 350 nghìn", "PIN-IPXS", 5, 180000, 350000],
    ["Mua 5 pin XS 210k/viên về bán 450k", "PIN-IPXS", 5, 210000, 450000],
    ["Cho nhập 10 cáp Type-C giá vốn 35 nghìn giá bán 65 nghìn", "CAP-TYPEC", 10, 35000, 65000],
    ["Nhập kho 10 cáp Type-C giá 35 nghìn một cái, bán 65 nghìn", "CAP-TYPEC", 10, 35000, 65000],
    ["Nhập kho 2 pin iPhone XS, vốn 210 nghìn một viên, giá bán 450 nghìn", "PIN-IPXS", 2, 210000, 450000],
    ["Nhập kho 2 pin iPhone XS, đầu vào 210k, đầu ra 450k", "PIN-IPXS", 2, 210000, 450000],
    ["Nhập kho 2 pin iPhone XS, giá vào 210k, giá ra 450k", "PIN-IPXS", 2, 210000, 450000],
    ["pin XS 2 viên đầu vào 210k bán ra 450k lấy thêm cho tôi", "PIN-IPXS", 2, 210000, 450000],
    ["450k giá bán, 210k đầu vào, nhập 2 pin XS", "PIN-IPXS", 2, 210000, 450000],
    ["Nhập hàng 2 pin XS vốn 210k", "PIN-IPXS", 2, 210000, null],
    ["Thêm kho 2 pin XS vốn 210k", "PIN-IPXS", 2, 210000, null],
    ["Lấy thêm 2 pin XS vốn 210k", "PIN-IPXS", 2, 210000, null],
    ["Mua vào 2 pin XS vốn 210k", "PIN-IPXS", 2, 210000, null],
    ["Nhập kho 5 hộp cường lực 13 Pro Max vốn 20k giá khách 50k", "CL-IP13PRM", 5, 20000, 50000],
    ["Nhập kho 2 cây pin XS vốn 210k", "PIN-IPXS", 2, 210000, null],
    ["Nhập kho 2 pin XS vốn 210.000 giá khách 450.000", "PIN-IPXS", 2, 210000, 450000],
    ["Nhập kho 2 pin XS vốn 2 triệu 5, giá khách 3 triệu", "PIN-IPXS", 2, 2500000, 3000000],
    ["Mình vừa lấy 3 màn 12, giá vào 950k, ra 1tr5", "MH-IP12", 3, 950000, 1500000],
    ["Lấy thêm cho tôi 4 củ sạc 20W, đầu vào 80k, bán ra 150k", "CU-20W", 4, 80000, 150000],
    ["Tôi mới lấy 2 pin iPhone 13 Pro Max, mỗi viên 325k, bán 650k", "PIN-IP13PRM", 2, 325000, 650000],
  ])("demo lộn xộn: %s -> %s qty/cost/price đúng, Bản nháp kho", (cmd, sku, qty, cost, price) => {
    const before = JSON.stringify(v16Ds);
    const r = run16(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe(sku);
    expect(r.draft.existingProductId).toBeTruthy();
    expect(r.draft.qty).toBe(qty);
    expect(r.draft.cost).toBe(cost);
    if (price != null) expect(r.draft.price).toBe(price);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    expect(JSON.stringify(v16Ds)).toBe(before);
  });

  it("demo IMEI máy: cụm tiền+nhãn không nuốt IMEI làm vốn, vốn/giá đúng", () => {
    const r = run16("Nhập kho iPhone 14 imei 353456789012400 vốn 12tr bán 14tr");
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.qty).toBe(1);
    expect(r.draft.cost).toBe(12000000);
    expect(r.draft.price).toBe(14000000);
    expect(r.draft.imei).toBe("353456789012400");
  });

  it("demo nhà cung cấp: ghi nhận đúng tên anh ghi, chưa lưu, không tự thêm; SALES chặn", () => {
    for (const cmd of [
      "Lấy thêm cho tôi 10 sợi cáp Type-C nhé, đầu vào 35k, bán ra 65k. Nhà cung cấp: NCC A.",
      "Nhà cung cấp: NCC A. Nhập kho 2 pin XS vốn 210k",
      "Nhập kho 2 pin XS vốn 210k, nhà cung cấp NCC A",
    ]) {
      const r = run16(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.answer).toContain("Nhà cung cấp anh ghi: NCC A");
      expect(r.answer).toContain("chưa lưu nhà cung cấp vào kho");
      expect(r.answer).toContain("không tự thêm nhà cung cấp khác");
    }
    expect(run16("Nhập kho 2 pin XS vốn 210k, nhà cung cấp NCC A", false).ok).toBe(false);
    expect(run16("Nhập kho 2 pin XS vốn 210k, nợ nhà cung cấp NCC A").ok).toBe(false);
  });

  it("demo tên chưa có SKU: ốp iPhone 16 Pro màu đen nháp mới chờ xác nhận, không lấy SKU gần; màu khác SKU cũ không cộng tồn lặng", () => {
    const r = run16("Tôi mới lấy 4 ốp lưng iPhone 16 Pro màu đen, mỗi cái 40 nghìn, bán 90 nghìn");
    expect(r.ok, `${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.existingProductId).toBeNull();
    expect(r.draft.sku).toBe("");
    expect(r.draft.qty).toBe(4);
    expect(r.draft.cost).toBe(40000);
    expect(r.warnings.join(" ")).toMatch(/Chưa có mã SKU/);
    const r2 = run16("Tôi mới lấy 4 ốp lưng 13 Pro Max màu đen, mỗi cái 40 nghìn, bán 90 nghìn");
    if (r2.draft?.type !== "import") throw new Error(r2.answer);
    expect(r2.draft.existingProductId).toBeNull();
    expect(r2.draft.sku).not.toBe("OP-IP13PRM");
  });

  it("demo không áp: nhiều món một câu chặn hỏi rõ, fuzzy subset không lặng vào SKU, tiền trần hai số chặn, xuất kho trực tiếp chặn", () => {
    expect(run16("Bổ sung kho 5 viên pin iPhone XS giá 180 nghìn một viên, bán 350 nghìn; với 3 màn 12 giá vào 420k, ra 650k").ok).toBe(false);
    expect(run16("Nhập kho 2 pin XS, vốn 210k và bán ốp 13 Pro Max").ok).toBe(false);
    const subset = run16("Nhập kho 2 pin iPhone 13, vốn 250k");
    expect(subset.draft?.type === "import" ? subset.draft.sku : "").not.toBe("PIN-IP13PRM");
    expect(run16("Nhập kho 2 pin XS 210k 450k").ok).toBe(false);
    expect(run16("Xuất kho 2 pin XS").ok).toBe(false);
    const amb = run16("Nhập kho 2 13 prm, vốn 100k");
    expect(amb.ok).toBe(false);
    expect(amb.answer).toContain("ứng viên");
  });

  it("3 đường cùng XS đầu vào/DM for price: cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const cmd = run16("Lấy thêm cho tôi 2 viên pin XS, đầu vào 210k");
    expect(cmd.ok, `${cmd.answer} :: ${cmd.warnings.join(";")}`).toBe(true);
    if (cmd.draft?.type !== "import") throw new Error(cmd.answer);
    expect(cmd.draft.preview).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, cost: 210000, checkStatus: "yellow" });
    expect(cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Hàng đến", "Hàng rời", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 5, 210000, "DM for price"]], v16Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ sku: "PIN-IPXS", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow(
      { name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "v16xs", importQty: 2, cost: 210000, price: null },
      v16Products);
    expect(form).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

// ------------------------------------------------------------------
// VÒNG 17: sửa gốc 4 họ checker vòng 16 NO-GO (probe 8/47 FAIL):
// (1) SL lặng sai 89 từ mã món X89 khi mỗi sợi//sợi sau giá — số
// trong mã món/model không bao giờ làm SL, rà mọi mã chứa số +
// đơn vị sợi/dây/cây/hộp; (2) pin Vivo V40/Infinix Hot 50 kèm
// hãng tự sinh SKU trùng — mã hãng rút gọn trong SKU suy từ
// chính tên món, mọi hãng khớp SKU thật; (3) Excel Actual
// arrival thua Expected arrival — thực tế thắng dự kiến mọi
// thứ tự cột Anh/Việt + cảnh báo hai cột; (4) demo chặn oan
// "lấy thêm cho mình/mình mới lấy" + NCC giữa câu.
describe("vòng 17: SL mã món + hãng kèm model + Excel actual/expected + tiền tố/NCC demo", () => {
  const v17Products: Product[] = [
    product({ id: "v17x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v17x100", sku: "CAP-X100", name: "Cáp X100", kind: "phu_kien", cost: 40000, price: 80000, qty: 8 }),
    product({ id: "v17k10", sku: "CL-K10", name: "Cường lực K10", kind: "cuong_luc", cost: 20000, price: 50000, qty: 20 }),
    product({ id: "v17v40", sku: "PIN-VOV40", name: "V40", kind: "pin", cost: 340000, price: 0, qty: 0 }),
    product({ id: "v17hot50", sku: "PIN-IFHOT50", name: "Hot 50", kind: "pin", cost: 140000, price: 0, qty: 0 }),
    product({ id: "v17zen11", sku: "PIN-ASZENFONE11", name: "Zenfone 11", kind: "pin", cost: 300000, price: 0, qty: 0 }),
    product({ id: "v17iq12", sku: "PIN-IQ12", name: "12", kind: "pin", cost: 280000, price: 0, qty: 0 }),
    product({ id: "v17nt2a", sku: "PIN-NT2A", name: "2a", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v17sony1", sku: "PIN-SONYXPERIA1", name: "Xperia 1", kind: "pin", cost: 320000, price: 0, qty: 0 }),
    product({ id: "v17xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
  ];
  const v17Ds: StoreDataset = {
    rev: 1, storeId: "v17", storeName: "V17", bank: { bin: "", account: "", name: "" },
    products: v17Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run17 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v17Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft17 = (cmd: string) => {
    const r = run17(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r;
  };

  it.each([
    ["Nhập hàng 3 dây X89 mỗi sợi 35k bán 65k", "PK-X89", 3, 35000, 65000],
    ["Thêm kho 4 dây X89 35k/sợi, bán ra 65k", "PK-X89", 4, 35000, 65000],
    ["Nhập kho 3 dây X89 mỗi dây 35k bán 65k", "PK-X89", 3, 35000, 65000],
    ["Nhập kho 3 sợi dây X89 35k/sợi bán 65k", "PK-X89", 3, 35000, 65000],
    ["Nhập kho ba dây X89 mỗi sợi 35k bán 65k", "PK-X89", 3, 35000, 65000],
    ["Nhập kho 5 cáp X100 mỗi sợi 40k bán 80k", "CAP-X100", 5, 40000, 80000],
    ["Nhập kho 5 cáp X100 40k/dây, bán ra 80k", "CAP-X100", 5, 40000, 80000],
    ["Nhập kho 6 hộp cường lực K10 mỗi hộp 20k bán 50k", "CL-K10", 6, 20000, 50000],
    ["Nhập kho 6 hộp cường lực K10 20k/hộp, bán ra 50k", "CL-K10", 6, 20000, 50000],
    ["Nhập kho 2 cây dây X89 mỗi cây 35k bán 65k", "PK-X89", 2, 35000, 65000],
    ["Nhập kho 3 dây X89 vốn 35k giá bán 65k", "PK-X89", 3, 35000, 65000],
    ["Bổ sung kho 7 dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 7, 35000, 65000],
  ])("SL rõ thắng mã món: %s -> %s qty/cost/price đúng", (cmd, sku, qty, cost, price) => {
    const r = draft17(cmd);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe(sku);
    expect(r.draft.existingProductId).toBeTruthy();
    expect(r.draft.qty).toBe(qty);
    expect(r.draft.cost).toBe(cost);
    expect(r.draft.price).toBe(price);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
  });

  it("mã món chưa có catalog: SL rõ vẫn thắng, nháp mới đúng tên mã, không qty 99", () => {
    const r = draft17("Nhập kho 3 dây X99 mỗi sợi 35k bán 65k");
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.qty).toBe(3);
    expect(r.draft.existingProductId).toBeNull();
    expect(r.draft.name).toContain("X99");
  });

  it.each([
    ["Nhập kho 2 pin Vivo V40, vốn 340k", "PIN-VOV40"],
    ["Nhập kho 2 pin Infinix Hot 50, vốn 140k", "PIN-IFHOT50"],
    ["Nhập kho 2 pin Asus Zenfone 11, vốn 300k", "PIN-ASZENFONE11"],
    ["Nhập kho 2 pin iQOO 12, vốn 280k", "PIN-IQ12"],
    ["Nhập kho 2 pin Nothing 2a, vốn 200k", "PIN-NT2A"],
    ["Nhập kho 2 pin Sony Xperia 1, vốn 320k", "PIN-SONYXPERIA1"],
    ["Nhập kho 2 pin V40, vốn 340k", "PIN-VOV40"],
    ["Nhập kho 2 pin Hot 50, vốn 140k", "PIN-IFHOT50"],
  ])("hãng kèm model khớp SKU thật không tự sinh: %s -> %s", (cmd, sku) => {
    const r = draft17(cmd);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe(sku);
    expect(r.draft.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
    expect(r.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });

  it("lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Oppo V40, vốn 340k", "PIN-VOV40"],
      ["Nhập kho 2 pin Samsung Hot 50, vốn 140k", "PIN-IFHOT50"],
      ["Nhập kho 2 pin Vivo Hot 50, vốn 140k", "PIN-IFHOT50"],
    ] as const) {
      const r = run17(cmd);
      expect(r.draft?.type === "import" && r.draft.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });

  const H17 = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["Actual arrival", "Expected arrival"],
    ["Arrival actual", "Arrival expected"],
    ["Thực tế đến kho", "Dự kiến đến kho"],
    ["SL thực tế đến", "SL dự kiến đến"],
    ["Actual received", "Expected received"],
    ["Hàng thực tế đến", "Hàng dự kiến đến"],
    ["Actual arrival qty", "Expected arrival qty"],
    ["Đã đến kho", "Dự kiến đến kho"],
  ])("Excel %s=2 thực tế thắng %s=5 dự kiến mọi thứ tự + cảnh báo hai cột + plan 2", (realCol, altCol) => {
    for (const cols of [[altCol, realCol], [realCol, altCol]]) {
      const row = cols[0] === altCol ? [5, 2] : [2, 5];
      const pv = buildExcelPreview([H17(cols), ["XS", "Pin", "PIN-IPXS", ...row, 210000]], v17Products);
      expect(pv.rows[0].status, `${cols.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
      expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
      expect(pv.mapping).toContainEqual({ field: "SL đối chiếu (không dùng)", header: altCol });
      expect(planExcelImport(pv, v17Products, { updatePrice: false })[0]?.qty).toBe(2);
    }
  });

  it("Excel chỉ cột departure/expected departure chặn; chỉ expected arrival nhập kế hoạch; actual arrival thắng actual departure", () => {
    for (const col of ["Actual departure", "Expected departure", "Thực tế rời kho"]) {
      expect(() => buildExcelPreview([H17([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], v17Products), col)
        .toThrow(/thiếu cột|Chưa nhập gì/);
    }
    const pvExp = buildExcelPreview([H17(["Expected arrival"]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], v17Products);
    expect(pvExp.rows[0].importQty).toBe(2);
    for (const cols of [["Actual departure", "Actual arrival"], ["Actual arrival", "Actual departure"]]) {
      const row = cols[0] === "Actual departure" ? [5, 2] : [2, 5];
      const pv = buildExcelPreview([H17(cols), ["XS", "Pin", "PIN-IPXS", ...row, 210000]], v17Products);
      expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
      expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    }
  });

  it.each([
    "Lấy thêm cho mình 10 sợi dây X89 nhé, đầu vào 35k, bán ra 65k",
    "Mình mới lấy 10 dây X89, bán ra 65k, đầu vào 35k",
    "Em mới lấy 10 dây X89, đầu vào 35k, bán ra 65k",
    "Anh vừa lấy 10 sợi dây X89, đầu vào 35k, bán ra 65k",
    "Lấy cho em 10 dây X89, đầu vào 35k, bán ra 65k",
    "Mình lấy 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("tiền tố tự nhiên demo vào Bản nháp kho đúng SKU/SL/vốn/giá: %s", (cmd) => {
    const r = draft17(cmd);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe("PK-X89");
    expect(r.draft.qty).toBe(10);
    expect(r.draft.cost).toBe(35000);
    expect(r.draft.price).toBe(65000);
  });

  it.each([
    "Lấy thêm cho tôi 10 sợi dây X89, nhà cung cấp NCC A, đầu vào 35k, bán ra 65k",
    "Lấy thêm cho tôi 10 sợi dây X89, nhà cung cấp NCC A đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89 của nhà cung cấp NCC A, vốn 35k, giá bán 65k",
    "Nhập kho 10 dây X89 từ NCC A, vốn 35k, giá bán 65k",
    "Nhà cung cấp NCC A, nhập kho 10 dây X89 vốn 35k giá bán 65k",
    "Nhập kho 10 dây X89 vốn 35k giá bán 65k, nhà cung cấp NCC A",
  ])("NCC mọi vị trí ghi nhận đúng tên không lưu lặng: %s", (cmd) => {
    const r = draft17(cmd);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe("PK-X89");
    expect(r.draft.qty).toBe(10);
    expect(r.draft.cost).toBe(35000);
    expect(r.answer).toContain("Nhà cung cấp anh ghi: NCC A");
    expect(r.answer).toContain("chưa lưu nhà cung cấp vào kho");
  });

  it("NCC nợ giữa câu chặn rõ; SALES tiền tố demo chặn không lộ vốn", () => {
    expect(run17("Lấy thêm cho mình 10 dây X89, nhà cung cấp NCC A, chưa trả tiền nhà cung cấp, đầu vào 35k").ok).toBe(false);
    const sales = run17("Lấy thêm cho mình 10 sợi dây X89 nhé, đầu vào 35k, bán ra 65k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer).not.toContain("35.000");
  });

  it("3 đường cùng V40/Actual arrival: cùng SKU tồn 0->2 vàng đúng câu spec, plan chỉ cộng tồn", () => {
    const before = JSON.stringify(v17Products);
    const cmd = draft17("Nhập kho 2 pin Vivo V40, vốn 340k");
    if (cmd.draft?.type !== "import") throw new Error(cmd.answer);
    expect(cmd.draft.preview).toMatchObject({ sku: "PIN-VOV40", currentQty: 0, importQty: 2, afterQty: 2, cost: 340000, checkStatus: "yellow" });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Expected arrival", "Actual arrival", "Giá gốc", "Giá khách"],
       ["V40", "Pin", "PIN-VOV40", 5, 2, 340000, "DM for price"]], v17Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ sku: "PIN-VOV40", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow(
      { name: "V40", kind: "pin", sku: "PIN-VOV40", existingId: "v17v40", importQty: 2, cost: 340000, price: null },
      v17Products);
    expect(form).toMatchObject({ sku: "PIN-VOV40", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(JSON.stringify(v17Products)).toBe(before);
    const plan = planExcelImport(pv, v17Products, { updatePrice: false });
    expect(plan[0]?.qty).toBe(2);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
  });
});

// VÒNG 18: sửa gốc 7 họ checker vòng 17 NO-GO (probe 22/62 FAIL):
// (1) hãng/dòng con/model số-chữ kèm hãng tự sinh trùng (Smart 9
// mất số, Realme Note 60, iQOO Neo 10, CMF Phone 2 Pro); (2) SL/
// đơn vị hộp + mã món chặn oan; (3) Excel actual/expected +
// hướng đến/giao/nhận Anh/Việt thua/chặn/bỏ cột lặng; (4)
// placeholder inbox shop nhé đỏ oan + IMEI rác valid; (5) tiền tố
// giùm/shop/tiệm + NCC nguồn hàng tự sinh trùng; (6) dịch vụ vệ
// sinh cổng sạc vốn 0 chặn oan; (7) 3 đường Excel Actual inbound.
describe("vòng 18: hãng/model số-chữ + hộp/mã món + Excel actual-inbound + IMEI + tiền tố/NCC + dịch vụ cổng sạc", () => {
  const v18Products: Product[] = [
    product({ id: "v18smart9", sku: "PIN-IFSMART9", name: "Smart 9", kind: "pin", cost: 130000, price: 0, qty: 0 }),
    product({ id: "v18note40", sku: "PIN-IFNOTE40", name: "Note 40", kind: "pin", cost: 210000, price: 0, qty: 0 }),
    product({ id: "v18note60", sku: "PIN-RMNOTE60", name: "Note 60", kind: "pin", cost: 170000, price: 0, qty: 0 }),
    product({ id: "v18c65", sku: "PIN-RMC65", name: "C65", kind: "pin", cost: 150000, price: 0, qty: 0 }),
    product({ id: "v18neo10", sku: "PIN-IQNEO10", name: "Neo 10", kind: "pin", cost: 360000, price: 0, qty: 0 }),
    product({ id: "v18z9", sku: "PIN-IQZ9", name: "Z9", kind: "pin", cost: 260000, price: 0, qty: 0 }),
    product({ id: "v18cmf2p", sku: "PIN-CMFPHONE2PRO", name: "Phone 2 Pro", kind: "pin", cost: 280000, price: 0, qty: 0 }),
    product({ id: "v18cmf1", sku: "PIN-CMFPHONE1", name: "Phone 1", kind: "pin", cost: 240000, price: 0, qty: 0 }),
    product({ id: "v18x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v18h65", sku: "PK-H65", name: "Hộp sạc H65", kind: "phu_kien", cost: 55000, price: 110000, qty: 5 }),
    product({ id: "v18cl11", sku: "CL-IP11", name: "Cường lực iPhone 11", kind: "cuong_luc", cost: 20000, price: 80000, qty: 20 }),
    product({ id: "v18xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v18dt13", sku: "DT-IP13-128X", name: "iPhone 13 128GB xanh", kind: "may_iphone", model: "iPhone 13", imei: "353456789012399", cost: 8000000, price: 9500000, qty: 1 }),
  ];
  const v18Ds: StoreDataset = {
    rev: 1, storeId: "v18", storeName: "V18", bank: { bin: "", account: "", name: "" },
    products: v18Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run18 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v18Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft18 = (cmd: string) => {
    const r = run18(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r;
  };

  it.each([
    ["Nhập kho 2 pin Infinix Smart 9, vốn 130k", "PIN-IFSMART9"],
    ["Nhập kho 2 pin Infinix Note 40, vốn 210k", "PIN-IFNOTE40"],
    ["Nhập kho 2 pin Realme Note 60, vốn 170k", "PIN-RMNOTE60"],
    ["Nhập kho 2 pin Realme C65, vốn 150k", "PIN-RMC65"],
    ["Nhập kho 2 pin iQOO Neo 10, vốn 360k", "PIN-IQNEO10"],
    ["Nhập kho 2 pin iQOO Z9, vốn 260k", "PIN-IQZ9"],
    ["Nhập kho 2 pin CMF Phone 2 Pro, vốn 280k", "PIN-CMFPHONE2PRO"],
    ["Nhập kho 2 pin CMF Phone 1, vốn 240k", "PIN-CMFPHONE1"],
    ["Giá pin Infinix Smart 9 bao nhiêu", "PIN-IFSMART9"],
  ])("hãng/dòng con/model số-chữ khớp SKU thật không mất token: %s -> %s", (cmd, sku) => {
    const r = run18(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain(sku);
    expect(r.answer).not.toContain("tự sinh");
    if (r.draft?.type === "import") expect(r.draft.existingProductId).toBeTruthy();
  });

  it("lệch hãng/model số-chữ không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Oppo Smart 9, vốn 130k", "PIN-IFSMART9"],
      ["Nhập kho 2 pin Xiaomi Note 60, vốn 170k", "PIN-RMNOTE60"],
      ["Nhập kho 2 pin iQOO Neo 9, vốn 360k", "PIN-IQNEO10"],
      ["Nhập kho 2 pin CMF Phone 2, vốn 280k", "PIN-CMFPHONE2PRO"],
      ["Nhập kho 2 pin Infinix Smart 8, vốn 130k", "PIN-IFSMART9"],
    ] as const) {
      const r = run18(cmd);
      expect(r.draft?.type === "import" && r.draft.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });

  it.each([
    ["Thêm kho 7 hộp sạc H65 55k/hộp, bán ra 110k", "PK-H65", 7, 55000, 110000],
    ["Thêm kho bảy hộp sạc H65 mỗi hộp 55k bán ra 110k", "PK-H65", 7, 55000, 110000],
    ["Nhập kho 5 hộp sạc H65 mỗi hộp 55k bán 110k", "PK-H65", 5, 55000, 110000],
    ["Nhập kho ba hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 3, 20000, 80000],
    ["Nhập kho 3 hộp cường lực iPhone 11 20k/hộp bán 80k", "CL-IP11", 3, 20000, 80000],
    ["Nhập kho bốn hộp cường lực iPhone 11 mỗi hộp 20k, giá bán 80k", "CL-IP11", 4, 20000, 80000],
  ])("SL/đơn vị hộp + mã món đúng SKU/SL/vốn/giá: %s", (cmd, sku, qty, cost, price) => {
    const r = draft18(cmd);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe(sku);
    expect(r.draft.existingProductId).toBeTruthy();
    expect(r.draft.qty).toBe(qty);
    expect(r.draft.cost).toBe(cost);
    expect(r.draft.price).toBe(price);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
  });

  const H18 = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["Actual inbound", "Expected inbound"],
    ["Inbound actual", "Inbound expected"],
    ["Actual inbound qty", "Expected inbound qty"],
    ["Thực nhận", "Dự kiến nhận"],
    ["Hàng thực đến", "Hàng dự kiến đến"],
    ["Hàng đã đến", "Hàng sắp đến"],
    ["Thực giao", "Dự kiến giao"],
    ["Delivered actual", "Delivery planned"],
    ["Delivery actual", "Delivery expected"],
    ["Đã giao tới kho", "Sắp giao tới kho"],
    ["Đã nhận vào kho", "Sắp nhận vào kho"],
  ])("Excel %s=2 thực thắng %s=5 dự kiến mọi thứ tự + cảnh báo hai cột + mapping + plan 2", (realCol, altCol) => {
    for (const cols of [[altCol, realCol], [realCol, altCol]]) {
      const row = cols[0] === altCol ? [5, 2] : [2, 5];
      const pv = buildExcelPreview([H18(cols), ["XS", "Pin", "PIN-IPXS", ...row, 210000]], v18Products);
      expect(pv.rows[0].status, `${cols.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
      expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
      expect(pv.mapping).toContainEqual({ field: "SL đối chiếu (không dùng)", header: altCol });
      expect(planExcelImport(pv, v18Products, { updatePrice: false })[0]?.qty).toBe(2);
    }
  });

  it("Excel chỉ cột rời/departure chặn; chỉ expected inbound/giao tới nhập kế hoạch kèm cảnh báo rõ", () => {
    for (const col of ["Actual departure", "Thực tế rời kho", "Expected departure", "Đã rời kho"]) {
      expect(() => buildExcelPreview([H18([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], v18Products), col)
        .toThrow(/thiếu cột|Chưa nhập gì/);
    }
    for (const col of ["Expected inbound", "Sắp giao tới kho", "Dự kiến nhận"]) {
      const pv = buildExcelPreview([H18([col]), ["XS", "Pin", "PIN-IPXS", 4, 210000]], v18Products);
      expect(pv.rows[0].importQty, col).toBe(4);
      expect(pv.rows[0].status, col).toBe("valid");
    }
  });

  it.each(["inbox shop nhé", "inbox em nhé", "pm shop nha", "inbox shop nha", "nhắn shop nhé"])(
    "placeholder %s vàng đúng câu spec vẫn nhập, giữ giá cũ/trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], v18Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v18Products, { updatePrice: true })[0]?.price).toBe(0);
    });

  it("IMEI rác/trùng máy khác đỏ mọi đường; IMEI đúng 15 số vào plan chuẩn", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "IMEI", "SL nhập", "Giá gốc", "Giá khách"],
       ["iPhone 14", "Điện thoại", "DT-IP14-MOI", "12345", 1, 9000000, 10500000],
       ["iPhone 14", "Điện thoại", "DT-IP14-MOI2", "35345678901234", 1, 9000000, 10500000],
       ["iPhone 14", "Điện thoại", "DT-IP14-MOI3", "353456789012399", 1, 9000000, 10500000],
       ["iPhone 14", "Điện thoại", "DT-IP14-MOI4", "3534 5678 9012 400", 1, 9000000, 10500000]], v18Products);
    expect(pv.rows.map((r) => r.status), pv.rows.map((r) => r.issues.join(";")).join(" | "))
      .toEqual(["error", "error", "error", "valid"]);
    expect(pv.rows[0].errors.join(" ")).toContain("15 số");
    expect(planExcelImport(pv, v18Products, { updatePrice: true })).toHaveLength(1);
    expect(planExcelImport(pv, v18Products, { updatePrice: true })[0]?.imei).toBe("353456789012400");
    const formBad = validateImportRow(
      { name: "iPhone 14", kind: "may_iphone", sku: "DT-IP14-MOI", imei: "12345", importQty: 1, cost: 9000000, price: 10500000 },
      v18Products);
    expect(formBad.checkStatus).toBe("red");
    expect(formBad.errors.join(" ")).toContain("15 số");
  });

  it.each([
    "Lấy thêm giùm mình 10 sợi dây X89 nhé, đầu vào 35k, bán ra 65k",
    "Lấy giùm anh 10 dây X89, đầu vào 35k, bán ra 65k",
    "Shop mới nhập 10 dây X89, đầu vào 35k, bán ra 65k",
    "Shop vừa lấy 10 dây X89, đầu vào 35k, bán ra 65k",
    "Tiệm vừa lấy 10 dây X89, đầu vào 35k, bán ra 65k",
    "Tiệm mới nhập 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập giùm em 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập dùm mình 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("tiền tố tự nhiên giùm/shop/tiệm vào Bản nháp kho đúng SKU/SL/vốn/giá: %s", (cmd) => {
    const r = draft18(cmd);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe("PK-X89");
    expect(r.draft.qty).toBe(10);
    expect(r.draft.cost).toBe(35000);
    expect(r.draft.price).toBe(65000);
  });

  it.each([
    "Lấy thêm cho tôi 10 sợi dây X89, nguồn hàng NCC A, đầu vào 35k, bán ra 65k",
    "Lấy thêm cho tôi 10 sợi dây X89, nguồn từ NCC A, đầu vào 35k, bán ra 65k",
    "Lấy thêm cho tôi 10 sợi dây X89, nguồn hàng của NCC A, đầu vào 35k, bán ra 65k",
    "Lấy thêm cho tôi 10 sợi dây X89, bên NCC A giao, đầu vào 35k, bán ra 65k",
    "Lấy thêm cho tôi 10 sợi dây X89, do NCC A cung cấp, đầu vào 35k, bán ra 65k",
  ])("NCC nguồn hàng ghi nhận đúng tên không dính tên món/tự sinh: %s", (cmd) => {
    const r = draft18(cmd);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe("PK-X89");
    expect(r.draft.qty).toBe(10);
    expect(r.answer).toContain("NCC A");
    expect(r.answer).toMatch(/chưa lưu|không tự thêm/);
    expect(r.answer).not.toContain("tự sinh");
  });

  it.each([
    "Nhập kho 1 dịch vụ vệ sinh cổng sạc, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ vệ sinh chân sạc, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ thay cổng sạc, vốn 0, giá khách 250k",
    "Nhập kho dịch vụ vệ sinh cổng sạc, giá khách 100k",
  ])("dịch vụ tên cổng/chân sạc vốn 0 vào Bản nháp kho: %s", (cmd) => {
    const r = draft18(cmd);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.kind).toBe("dich_vu");
    expect(r.draft.cost).toBe(0);
    expect(r.answer).toContain("Bản nháp kho");
    expect(["PIN-IPXS", "PK-X89", "PK-H65"]).not.toContain(r.draft.sku);
  });

  it("3 đường cùng Smart 9/Actual inbound: cùng SKU tồn 0->2 vàng đúng câu spec; SALES chặn không lộ vốn", () => {
    const before = JSON.stringify(v18Products);
    const cmd = draft18("Nhập kho 2 pin Infinix Smart 9, vốn 130k");
    if (cmd.draft?.type !== "import") throw new Error(cmd.answer);
    expect(cmd.draft.preview).toMatchObject({ sku: "PIN-IFSMART9", currentQty: 0, importQty: 2, afterQty: 2, cost: 130000, checkStatus: "yellow" });
    expect(cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Expected inbound", "Actual inbound", "Giá gốc", "Giá khách"],
       ["Smart 9", "Pin", "PIN-IFSMART9", 5, 2, 130000, "inbox shop nhé"]], v18Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ sku: "PIN-IFSMART9", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow(
      { name: "Smart 9", kind: "pin", sku: "PIN-IFSMART9", existingId: "v18smart9", importQty: 2, cost: 130000, price: null },
      v18Products);
    expect(form).toMatchObject({ sku: "PIN-IFSMART9", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(JSON.stringify(v18Products)).toBe(before);
    const plan = planExcelImport(pv, v18Products, { updatePrice: false });
    expect(plan[0]?.qty).toBe(2);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
    const sales = run18("Lấy thêm giùm mình 10 sợi dây X89 nhé, đầu vào 35k, bán ra 65k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer).not.toContain("35.000");
  });
});

// Vòng 19: checker vòng 18 NO-GO 4 họ — IMEI trùng chéo SKU/dòng,
// SL số chữ ghép + hộp/viên, tiền tố giúp/giùm/dùm/hộ mọi đại từ,
// NCC lấy từ nguồn/nguồn hàng/từ bên.
describe("vòng 19: IMEI trùng chéo SKU + SL số chữ ghép + giúp mọi đại từ + NCC lấy từ nguồn", () => {
  const v19Products: Product[] = [
    product({ id: "v19x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v19h65", sku: "PK-H65", name: "Hộp sạc H65", kind: "phu_kien", cost: 55000, price: 110000, qty: 5 }),
    product({ id: "v19cl11", sku: "CL-IP11", name: "Cường lực iPhone 11", kind: "cuong_luc", cost: 20000, price: 80000, qty: 20 }),
    product({ id: "v19xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
  ];
  const v19Ds: StoreDataset = {
    rev: 1, storeId: "v19", storeName: "V19", bank: { bin: "", account: "", name: "" },
    products: v19Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run19 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v19Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft19 = (cmd: string) => {
    const r = run19(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    ["Lấy thêm cho mình mười hai hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 12, 20000, 80000],
    ["Nhập kho hai mươi lăm hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 25, 20000, 80000],
    ["Nhập kho mười lăm viên pin iPhone XS mỗi viên 210k bán 450k", "PIN-IPXS", 15, 210000, 450000],
    ["Lấy thêm cho mình mười hai hộp sạc H65 mỗi hộp 55k bán 110k", "PK-H65", 12, 55000, 110000],
    ["Nhập kho cường lực iPhone 11, SL: mười hai hộp, vốn 20k, giá bán 80k", "CL-IP11", 12, 20000, 80000],
    ["Nhập kho cường lực iPhone 11, số lượng hai mươi lăm, vốn 20k, giá bán 80k", "CL-IP11", 25, 20000, 80000],
    ["Nhập kho chín mươi chín hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 99, 20000, 80000],
  ])("SL số chữ ghép + hộp/viên đúng SKU/SL/vốn/giá: %s", (cmd, sku, qty, cost, price) => {
    const d = draft19(cmd);
    expect(d.sku).toBe(sku);
    expect(d.existingProductId).toBeTruthy();
    expect(d.qty).toBe(qty);
    expect(d.preview?.cost).toBe(cost);
    expect(d.preview?.price).toBe(price);
  });

  it.each([
    "Lấy giúp mình 10 sợi dây X89 nhé, đầu vào 35k, bán ra 65k",
    "Lấy giúp em 10 sợi dây X89 nhé, đầu vào 35k, bán ra 65k",
    "Lấy giúp anh 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập giúp mình 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập giùm chị 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lấy dùm anh 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lấy hộ mình 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập thêm giúp tôi 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lấy cho chị 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("tiền tố giúp/giùm/dùm/hộ mọi đại từ vào Bản nháp kho: %s", (cmd) => {
    const d = draft19(cmd);
    expect(d.sku).toBe("PK-X89");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
  });
  it("giúp + nhiều món/chi tiền thật vẫn chặn; SALES giúp chặn không lộ vốn", () => {
    expect(run19("Lấy giúp mình 10 dây X89 đầu vào 35k bán ra 65k và 5 pin iPhone XS vốn 210k").ok).toBe(false);
    expect(run19("Nhập kho 10 dây X89, chi tiền mặt, đầu vào 35k, bán ra 65k").ok).toBe(false);
    const sales = run19("Lấy giúp mình 10 dây X89, đầu vào 35k, bán ra 65k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer).not.toContain("35.000");
  });

  it.each([
    "Nhập kho 10 dây X89, lấy từ nguồn NCC A, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy từ nguồn hàng NCC A, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, nguồn hàng NCC A, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, từ bên NCC A, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy từ bên nguồn hàng NCC A, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng lấy từ nguồn NCC A, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, mua từ nguồn NCC A, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, bên NCC A giao, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, do NCC A cung cấp, đầu vào 35k, bán ra 65k",
  ])("NCC lấy từ nguồn/nguồn hàng/từ bên ghi nhận đúng tên không lưu lặng: %s", (cmd) => {
    const r = run19(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe("PK-X89");
    expect(r.draft.qty).toBe(10);
    expect(r.answer).toContain("Nhà cung cấp anh ghi: NCC A —");
    expect(r.answer).toContain("chưa lưu nhà cung cấp vào kho");
    expect(r.answer).toContain("không tự thêm nhà cung cấp khác");
  });
  it("nguồn hàng + tên riêng ghi nhận đúng tên; nợ NCC lấy từ nguồn vẫn chặn", () => {
    const r = run19("Nhập kho 10 dây X89, lấy từ nguồn hàng Tuấn Anh, đầu vào 35k, bán ra 65k");
    expect(r.ok, r.answer).toBe(true);
    expect(r.answer).toContain("Nhà cung cấp anh ghi: Tuấn Anh —");
    expect(run19("Nhập kho 10 dây X89, lấy từ nguồn NCC A, nợ nhà cung cấp, đầu vào 35k, bán ra 65k").ok).toBe(false);
  });

  it("Excel IMEI trùng chuẩn hóa chéo SKU/dòng/định dạng đỏ dòng trùng, plan tối đa 1 máy", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "IMEI", "SL nhập", "Giá gốc", "Giá khách"];
    for (const rows of [
      [["iPhone 14", "Điện thoại", "DT-IP14-MOI", "353456789012388", 1, 9000000, 10500000],
       ["iPhone 14", "Điện thoại", "DT-IP14-MOI2", "3534 5678 9012 388", 1, 9000000, 10500000]],
      [["iPhone 14", "Điện thoại", "DT-IP14-MOI", "353456789012388", 1, 9000000, 10500000],
       ["iPhone 14", "Điện thoại", "DT-IP14-MOI2", "3534-5678-9012-388", 1, 9000000, 10500000]],
      [["iPhone 14", "Điện thoại", "353456789012388", "", 1, 9000000, 10500000],
       ["iPhone 14", "Điện thoại", "DT-IP14-MOI2", "3534.5678.9012.388", 1, 9000000, 10500000]],
    ]) {
      const pv = buildExcelPreview([head, ...rows], v19Products);
      expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
      expect(pv.rows[1].status).toBe("error");
      expect(pv.rows[1].checkStatus).toBe("red");
      expect(pv.rows[1].errors.join(" ")).toContain("trùng dòng 2");
      const plan = planExcelImport(pv, v19Products, { updatePrice: true });
      expect(plan).toHaveLength(1);
      expect(plan[0].imei).toBe("353456789012388");
      expect(plan[0].qty).toBe(1);
    }
    // Hai IMEI khác nhau vẫn plan đủ 2 máy.
    const pv2 = buildExcelPreview([head,
      ["iPhone 14", "Điện thoại", "DT-IP14-MOI", "353456789012388", 1, 9000000, 10500000],
      ["iPhone 15", "Điện thoại", "DT-IP15-MOI", "353456789012389", 1, 9000000, 10500000]], v19Products);
    expect(planExcelImport(pv2, v19Products, { updatePrice: true })).toHaveLength(2);
  });

  it("3 đường cùng XS mười hai viên: câu lệnh/Excel/form cùng SKU tồn 0->12 vàng đúng câu spec", () => {
    const before = JSON.stringify(v19Products);
    const d = draft19("Nhập kho mười hai viên pin iPhone XS, vốn 210k");
    expect(d.preview).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 12, afterQty: 12, cost: 210000, checkStatus: "yellow" });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 12, 210000, "inbox shop nhé"]], v19Products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-IPXS", importQty: 12, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow(
      { name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "v19xs", importQty: 12, cost: 210000, price: null },
      v19Products);
    expect(form).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 12, afterQty: 12, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v19Products)).toBe(before);
  });
});

describe("vòng 20: dòng con hãng + SL tròn chục/nhãn không đơn vị + placeholder giá khách + tiền tố về/shop + NCC tên riêng", () => {
  const v20Products: Product[] = [
    product({ id: "v20edge", sku: "PIN-MOEDGE60PRO", name: "Edge 60 Pro", kind: "pin", cost: 340000, price: 0, qty: 0 }),
    product({ id: "v20magic", sku: "PIN-HOMAGIC6PRO", name: "6 Pro", kind: "pin", cost: 300000, price: 0, qty: 0 }),
    product({ id: "v20nord", sku: "PIN-NONORD4", name: "Nord 4", kind: "pin", cost: 280000, price: 0, qty: 0 }),
    product({ id: "v20blade", sku: "PIN-ZTBLADEA75", name: "Blade A75", kind: "pin", cost: 150000, price: 0, qty: 0 }),
    product({ id: "v20xperia", sku: "PIN-SHXPERIA1", name: "Xperia 1", kind: "pin", cost: 500000, price: 0, qty: 0 }),
    product({ id: "v20reno", sku: "PIN-RENO12", name: "Reno 12", kind: "pin", cost: 260000, price: 0, qty: 0 }),
    product({ id: "v20xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v20x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v20h65", sku: "PK-H65", name: "Hộp sạc H65", kind: "phu_kien", cost: 55000, price: 110000, qty: 5 }),
    product({ id: "v20cl11", sku: "CL-IP11", name: "Cường lực iPhone 11", kind: "cuong_luc", cost: 20000, price: 80000, qty: 20 }),
  ];
  const v20Ds: StoreDataset = {
    rev: 1, storeId: "v20", storeName: "V20", bank: { bin: "", account: "", name: "" },
    products: v20Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run20 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v20Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft20 = (cmd: string) => {
    const r = run20(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    ["Nhập kho 2 pin Motorola Edge 60 Pro, vốn 340k", "PIN-MOEDGE60PRO", 340000],
    ["Nhập kho 2 pin Moto Edge 60 Pro, vốn 340k", "PIN-MOEDGE60PRO", 340000],
    ["Nhập kho 2 pin Honor Magic 6 Pro, vốn 300k", "PIN-HOMAGIC6PRO", 300000],
    ["Nhập kho 2 pin OnePlus Nord 4, vốn 280k", "PIN-NONORD4", 280000],
    ["Nhập kho 2 pin ZTE Blade A75, vốn 150k", "PIN-ZTBLADEA75", 150000],
    ["Nhập kho 2 pin Sony Xperia 1, vốn 500k", "PIN-SHXPERIA1", 500000],
    ["Nhập kho 2 pin Oppo Reno 12, vốn 260k", "PIN-RENO12", 260000],
  ])("hãng kèm dòng con/model khớp SKU thật không tự sinh trùng: %s", (cmd, sku, cost) => {
    const d = draft20(cmd);
    expect(d.sku).toBe(sku);
    expect(d.existingProductId).toBeTruthy();
    expect(d.qty).toBe(2);
    expect(d.preview?.cost).toBe(cost);
    expect(d.preview?.checkStatus).toBe("yellow");
    expect(d.preview?.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
  it("lệch hãng/subset dòng con không lặng vào SKU đã có; hỏi giá/SALES đúng SKU không lộ vốn", () => {
    for (const cmd of [
      "Nhập kho 2 pin Mobell Edge 60 Pro, vốn 340k",
      "Nhập kho 2 pin Motorola Edge 60, vốn 340k",
      "Nhập kho 2 pin Sharp Xperia 1, vốn 500k",
    ]) {
      const r = run20(cmd);
      expect(r.draft?.type === "import" ? r.draft.existingProductId : null, cmd).toBeFalsy();
    }
    expect(run20("Giá pin Motorola Edge 60 Pro bao nhiêu").answer).toContain("PIN-MOEDGE60PRO");
    const salesAsk = run20("Giá pin Motorola Edge 60 Pro bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-MOEDGE60PRO");
    expect(salesAsk.answer).not.toContain("340.000");
    expect(run20("Nhập kho 2 pin Motorola Edge 60 Pro, vốn 340k", false).ok).toBe(false);
  });

  it.each([
    ["Nhập kho hai mươi hộp sạc H65 mỗi hộp 55k bán 110k", "PK-H65", 20, 55000, 110000],
    ["Nhập kho ba mươi hộp sạc H65 mỗi hộp 55k bán 110k", "PK-H65", 30, 55000, 110000],
    ["Nhập kho mười hộp sạc H65 mỗi hộp 55k bán 110k", "PK-H65", 10, 55000, 110000],
    ["Nhập kho hai mươi viên pin XS, vốn 200k, bán 450k", "PIN-IPXS", 20, 200000, 450000],
    ["Nhập kho pin XS, số lượng hai mươi mốt, vốn 200k, bán 450k", "PIN-IPXS", 21, 200000, 450000],
    ["Nhập kho pin XS, số lượng hai mươi, vốn 200k, bán 450k", "PIN-IPXS", 20, 200000, 450000],
    ["Nhập kho pin XS, số lượng ba mươi tư, vốn 200k, bán 450k", "PIN-IPXS", 34, 200000, 450000],
    ["Nhập kho pin XS, số lượng mười một, vốn 200k, bán 450k", "PIN-IPXS", 11, 200000, 450000],
    ["Nhập kho pin XS, SL hai mươi, vốn 200k, bán 450k", "PIN-IPXS", 20, 200000, 450000],
  ])("SL số chữ tròn chục/ghép + hộp/nhãn không đơn vị đúng SKU/SL/vốn/giá: %s", (cmd, sku, qty, cost, price) => {
    const d = draft20(cmd);
    expect(d.sku).toBe(sku);
    expect(d.existingProductId).toBeTruthy();
    expect(d.qty).toBe(qty);
    expect(d.preview?.cost).toBe(cost);
    expect(d.preview?.price).toBe(price);
  });

  it.each([
    "chưa báo giá khách", "chưa báo giá bán lẻ", "giá khách chưa báo",
    "chưa chốt giá khách", "báo giá khách sau", "chưa có giá khách",
  ])("Excel giá khách %s = thiếu giá vàng đúng câu spec, vẫn nhập, giữ trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 200000, missing]], v20Products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, v20Products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("placeholder giá khách SKU cũ giữ giá cũ; rác kèm số/chữ lạ + giá gốc placeholder đỏ", () => {
    const pvOld = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Dây X89", "Phụ kiện", "PK-X89", 2, 35000, "chưa báo giá khách"]], v20Products);
    expect(planExcelImport(pvOld, v20Products, { updatePrice: true })[0]?.price).toBe(65000);
    for (const bad of ["chưa báo giá khách 123", "giá khách abc", "báo giá khách sau 450k5"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 200000, bad]], v20Products);
      expect(pv.rows[0].status, `BAD=${bad}`).toBe("error");
      expect(planExcelImport(pv, v20Products, { updatePrice: true })).toEqual([]);
    }
    const pvCost = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin mới XYZ", "Pin", "PIN-XYZ-MOI", 2, "chưa báo giá khách", 450000]], v20Products);
    expect(pvCost.rows[0].status).toBe("error");
  });

  it.each([
    "Lấy giúp shop 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lấy giúp tiệm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập hộ cửa hàng 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng mới về: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng vừa về 10 dây X89, đầu vào 35k, bán ra 65k",
    "Bên mình vừa về 10 dây X89, đầu vào 35k, bán ra 65k",
    "Bên em mới về 10 dây X89, đầu vào 35k, bán ra 65k",
    "Shop vừa về hàng 10 dây X89, đầu vào 35k, bán ra 65k",
    "Tiệm mới về 10 dây X89, đầu vào 35k, bán ra 65k",
    "Mới về kho 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("tiền tố giúp shop/hàng mới về/bên mình vừa về vào Bản nháp kho: %s", (cmd) => {
    const d = draft20(cmd);
    expect(d.sku).toBe("PK-X89");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
  });
  it("tiền tố về/shop + nhiều món/xuất kho vẫn chặn; SALES chặn không lộ vốn", () => {
    expect(run20("Hàng mới về 10 dây X89 đầu vào 35k bán ra 65k và 5 pin XS vốn 200k").ok).toBe(false);
    expect(run20("Xuất kho 10 dây X89, đầu vào 35k, bán ra 65k").draft?.type === "import"
      ? (run20("Xuất kho 10 dây X89, đầu vào 35k, bán ra 65k").draft as { sku?: string }).sku : "").not.toBe("PK-X89");
    const sales = run20("Hàng mới về: 10 dây X89, đầu vào 35k, bán ra 65k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer).not.toContain("35.000");
  });

  it.each([
    "Nhập kho 10 dây X89, hàng của bên Tuấn Anh giao, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, do bên Tuấn Anh cung cấp, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy hàng bên Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, mua từ Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, nguồn hàng: Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, của bên Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, từ bên Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, bên Tuấn Anh giao hàng, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, do Tuấn Anh cung cấp, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, đại lý Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, đặt hàng bên Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, nguồn: Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("NCC tên riêng không ghi NCC ghi nhận đúng tên không dính món/lưu lặng: %s", (cmd) => {
    const r = run20(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe("PK-X89");
    expect(r.draft.qty).toBe(10);
    expect(r.draft.preview?.cost).toBe(35000);
    expect(r.draft.preview?.price).toBe(65000);
    expect(r.answer).toContain("Nhà cung cấp anh ghi: Tuấn Anh —");
    expect(r.answer).toContain("chưa lưu nhà cung cấp vào kho");
    expect(r.answer).toContain("không tự thêm nhà cung cấp khác");
  });
  it("nợ NCC tên riêng vẫn chặn rõ, không trích thành ghi nhận", () => {
    expect(run20("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, nợ bên Tuấn Anh").ok).toBe(false);
    expect(run20("Nhập kho 10 dây X89, mua từ Tuấn Anh, nợ nhà cung cấp, đầu vào 35k, bán ra 65k").ok).toBe(false);
  });

  it("3 đường cùng Edge 60 Pro: câu lệnh/Excel/form cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const before = JSON.stringify(v20Products);
    const d = draft20("Nhập kho 2 pin Motorola Edge 60 Pro, vốn 340k");
    expect(d.preview).toMatchObject({ sku: "PIN-MOEDGE60PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 340000, checkStatus: "yellow" });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Edge 60 Pro", "Pin", "PIN-MOEDGE60PRO", 2, 340000, "chưa báo giá khách"]], v20Products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-MOEDGE60PRO", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow(
      { name: "Edge 60 Pro", kind: "pin", sku: "PIN-MOEDGE60PRO", existingId: "v20edge", importQty: 2, cost: 340000, price: null },
      v20Products);
    expect(form).toMatchObject({ sku: "PIN-MOEDGE60PRO", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v20Products)).toBe(before);
  });
});

describe("vòng 21: model dính số/lệch hãng + SL trăm-nghìn + Excel đặt mua/placeholder/IMEI2/SL nghìn + cập bến + NCC đại lý", () => {
  const v21Products: Product[] = [
    product({ id: "v21neo", sku: "PIN-IQNEO10PRO", name: "Neo10 Pro", kind: "pin", cost: 340000, price: 0, qty: 0 }),
    product({ id: "v21razr", sku: "PIN-MORAZR60", name: "Razr 60", kind: "pin", cost: 480000, price: 0, qty: 0 }),
    product({ id: "v21nord", sku: "PIN-OPNORD5", name: "Nord 5", kind: "pin", cost: 380000, price: 0, qty: 0 }),
    product({ id: "v21fusion", sku: "PIN-MOEDGE60FUSION", name: "Edge 60 Fusion", kind: "pin", cost: 350000, price: 0, qty: 0 }),
    product({ id: "v21gt", sku: "PIN-RMGT7", name: "GT7", kind: "pin", cost: 360000, price: 0, qty: 0 }),
    product({ id: "v21smart", sku: "PIN-IFSMART9", name: "Smart 9", kind: "pin", cost: 180000, price: 0, qty: 0 }),
    product({ id: "v21xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 450000, qty: 2 }),
    product({ id: "v21x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v21cl11", sku: "CL-IP11", name: "Cường lực iPhone 11", kind: "cuong_luc", cost: 20000, price: 80000, qty: 20 }),
  ];
  const v21Ds: StoreDataset = {
    rev: 1, storeId: "v21", storeName: "V21", bank: { bin: "", account: "", name: "" },
    products: v21Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run21 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v21Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft21 = (cmd: string) => {
    const r = run21(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    ["Nhập kho 2 pin iQOO Neo10 Pro, vốn 340k", "PIN-IQNEO10PRO"],
    ["Nhập kho 2 pin iQOO Neo 10 Pro, vốn 340k", "PIN-IQNEO10PRO"],
    ["Nhập kho 2 pin Motorola Razr 60, vốn 480k", "PIN-MORAZR60"],
    ["Nhập kho 2 pin Motorola Razr60, vốn 480k", "PIN-MORAZR60"],
    ["Nhập kho 2 pin Moto Razr 60, vốn 480k", "PIN-MORAZR60"],
    ["Nhập kho 2 pin OnePlus Nord 5, vốn 380k", "PIN-OPNORD5"],
    ["Nhập kho 2 pin OnePlus Nord5, vốn 380k", "PIN-OPNORD5"],
    ["Nhập kho 2 pin Motorola Edge 60 Fusion, vốn 350k", "PIN-MOEDGE60FUSION"],
    ["Nhập kho 2 pin Realme GT 7, vốn 360k", "PIN-RMGT7"],
    ["Nhập kho 2 pin Realme GT7, vốn 360k", "PIN-RMGT7"],
    ["Nhập kho 2 pin Infinix Smart 9, vốn 180k", "PIN-IFSMART9"],
    ["Nhập kho 2 pin Infinix Smart9, vốn 180k", "PIN-IFSMART9"],
  ])("model kèm hãng/dính số khớp SKU thật không tự sinh trùng: %s", (cmd, sku) => {
    const d = draft21(cmd);
    expect(d.sku).toBe(sku);
    expect(d.existingProductId).toBeTruthy();
    expect(d.preview?.checkStatus).toBe("yellow");
    expect(d.preview?.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
  it("lệch hãng/subset không lặng vào SKU; hỏi giá/SALES đúng SKU không lộ vốn", () => {
    for (const cmd of [
      "Nhập kho 2 pin Oppo Nord 5, vốn 380k",
      "Nhập kho 2 pin Mobell Razr 60, vốn 480k",
      "Nhập kho 2 pin Motorola Edge 60, vốn 350k",
      "Nhập kho 2 pin Realme Neo10 Pro, vốn 340k",
    ]) {
      const r = run21(cmd);
      expect(r.draft?.type === "import" ? r.draft.existingProductId : null, cmd).toBeFalsy();
    }
    expect(run21("Giá pin OnePlus Nord 5 bao nhiêu").answer).toContain("PIN-OPNORD5");
    const salesAsk = run21("Giá pin Motorola Razr 60 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-MORAZR60");
    expect(salesAsk.answer).not.toContain("480.000");
    expect(run21("Nhập kho 2 pin iQOO Neo10 Pro, vốn 340k", false).ok).toBe(false);
  });

  it.each([
    ["Nhập kho một trăm hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 100],
    ["Nhập kho hai trăm hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 200],
    ["Nhập kho một trăm hai mươi hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 120],
    ["Nhập kho một trăm lẻ năm viên pin XS, vốn 200k, bán 450k", "PIN-IPXS", 105],
    ["Nhập kho pin XS, số lượng một trăm, vốn 200k, bán 450k", "PIN-IPXS", 100],
    ["Nhập kho pin XS, SL hai trăm năm mươi, vốn 200k, bán 450k", "PIN-IPXS", 250],
    ["Nhập kho một nghìn hộp cường lực iPhone 11 mỗi hộp 20k bán 80k", "CL-IP11", 1000],
    ["Nhập kho một trăm sợi dây X89, đầu vào 35k, bán ra 65k", "PK-X89", 100],
  ])("SL số chữ trăm/nghìn + đơn vị/nhãn đúng qty: %s", (cmd, sku, qty) => {
    const d = draft21(cmd);
    expect(d.sku).toBe(sku);
    expect(d.existingProductId).toBeTruthy();
    expect(d.qty).toBe(qty);
    expect(d.preview?.importQty).toBe(qty);
  });
  it("tiền một trăm nghìn không thành SL; khoảng/ước lượng trăm vẫn chặn", () => {
    const d = draft21("Nhập kho 2 pin XS, vốn một trăm nghìn, bán 450k");
    expect(d.qty).toBe(2);
    expect(d.preview?.cost).toBe(100000);
    expect(run21("Nhập kho khoảng một trăm hộp cường lực iPhone 11 mỗi hộp 20k bán 80k").ok).toBe(false);
    expect(run21("Nhập kho một trăm đến hai trăm hộp cường lực iPhone 11 mỗi hộp 20k bán 80k").ok).toBe(false);
  });

  it.each([
    ["Hàng đặt mua", "Hàng nhận về"],
    ["Hàng mua", "Hàng về kho"],
    ["Order qty", "Goods received"],
    ["Purchase qty", "Received qty"],
    ["Đặt mua", "Nhận hàng"],
  ])("Excel cột đặt mua %s đối chiếu + cảnh báo hai cột, cột nhận %s thắng", (planned, received) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", planned, received, "Giá gốc", "Giá khách"],
       ["Dây X89", "Phụ kiện", "PK-X89", 5, 2, 35000, 65000]], v21Products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    expect(pv.mapping).toContainEqual({ field: "SL đối chiếu (không dùng)", header: planned });
    expect(planExcelImport(pv, v21Products, { updatePrice: false })[0]?.qty).toBe(12);
  });
  it.each(["price pending", "pricing pending", "liên hệ trực tiếp để biết giá", "giá pending", "pending price"])
  ("Excel giá khách %s vàng đúng câu spec, vẫn nhập giữ giá cũ", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Dây X89", "Phụ kiện", "PK-X89", 2, 35000, missing]], v21Products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].priceFromExisting).toBe(true);
    expect(planExcelImport(pv, v21Products, { updatePrice: true })[0]?.price).toBe(65000);
    const pvNew = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Nord 5", "Pin", "PIN-OPNORD5", 2, 380000, missing]], v21Products);
    expect(pvNew.rows[0].checkStatus).toBe("yellow");
    expect(pvNew.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
  it("Excel IMEI 1+2 một máy plan 1; IMEI 2 trùng hai dòng đỏ plan tối đa 1", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "IMEI 1", "IMEI 2", "SL nhập", "Giá gốc", "Giá khách"];
    const one = buildExcelPreview([head,
      ["iPhone 14 Pro", "Điện thoại", "DT-14P-A", "353456789012301", "353456789012302", 1, 13000000, 16500000]], v21Products);
    expect(one.rows[0].status, one.rows[0].issues.join(";")).toBe("valid");
    expect(one.rows[0].imeis).toEqual(["353456789012301", "353456789012302"]);
    expect(one.mapping).toContainEqual({ field: "IMEI 2", header: "IMEI 2" });
    const planOne = planExcelImport(one, v21Products, { updatePrice: false });
    expect(planOne).toHaveLength(1);
    expect(planOne[0].imeis).toEqual(["353456789012301", "353456789012302"]);
    const dup = buildExcelPreview([head,
      ["iPhone 14 Pro", "Điện thoại", "DT-14P-A", "353456789012301", "353456789012302", 1, 13000000, 16500000],
      ["iPhone 14 Pro", "Điện thoại", "DT-14P-B", "353456789012303", "3534 5678 9012 302", 1, 13000000, 16500000]], v21Products);
    expect(dup.rows[0].status).toBe("valid");
    expect(dup.rows[1].status).toBe("error");
    expect(dup.rows[1].checkStatus).toBe("red");
    expect(planExcelImport(dup, v21Products, { updatePrice: false })).toHaveLength(1);
  });
  it.each([["1.000", 1000], ["10.000", 10000], ["1,000", 1000], ["2.0", 2], ["2,00 cái", 2]])
  ("Excel ô SL %s đọc đúng %i", (cell, qty) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Dây X89", "Phụ kiện", "PK-X89", cell, 35000, 65000]], v21Products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].importQty).toBe(qty);
  });
  it.each(["2.5", "2,5", "-1.000", "0.000"])
  ("Excel ô SL lẻ/âm %s đỏ, plan rỗng", (cell) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Dây X89", "Phụ kiện", "PK-X89", cell, 35000, 65000]], v21Products);
    expect(pv.rows[0].status).toBe("error");
    expect(planExcelImport(pv, v21Products, { updatePrice: false })).toEqual([]);
  });

  it.each([
    "Hàng vừa cập bến: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng mới cập bến 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng đã về kho: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng đã về 10 dây X89, đầu vào 35k, bán ra 65k",
    "Vừa về thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Mới về thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Shop vừa cập bến 10 dây X89, đầu vào 35k, bán ra 65k",
    "Tiệm đã về kho 10 dây X89, đầu vào 35k, bán ra 65k",
    "Bên mình vừa về thêm 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("tiền tố hàng về tự nhiên vào Bản nháp kho: %s", (cmd) => {
    const d = draft21(cmd);
    expect(d.sku).toBe("PK-X89");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
  });
  it("cập bến/về thêm + nhiều món vẫn chặn; SALES chặn không lộ vốn", () => {
    expect(run21("Hàng vừa cập bến 10 dây X89 đầu vào 35k bán ra 65k và 5 pin XS vốn 200k").ok).toBe(false);
    const sales = run21("Vừa về thêm 10 dây X89, đầu vào 35k, bán ra 65k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer).not.toContain("35.000");
  });

  it.each([
    "Nhập kho 10 dây X89, hàng từ đại lý Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng từ xưởng Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, từ đại lý Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Tuấn Anh giao hàng: nhập kho 10 dây X89, đầu vào 35k, bán ra 65k",
    "Minh Khang cung cấp hàng: nhập kho 10 dây X89, đầu vào 35k, bán ra 65k",
    "Tuấn Anh giao hàng, nhập kho 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("NCC đại lý/tên riêng đầu câu ghi nhận đúng tên: %s", (cmd) => {
    const r = run21(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe("PK-X89");
    expect(r.draft.qty).toBe(10);
    expect(r.answer).toMatch(/Nhà cung cấp anh ghi: (Tuấn Anh|Minh Khang) —/);
    expect(r.answer).toContain("chưa lưu nhà cung cấp vào kho");
    expect(r.answer).toContain("không tự thêm nhà cung cấp khác");
  });
  it("nợ đại lý/NCC đầu câu vẫn chặn rõ", () => {
    expect(run21("Nhập kho 10 dây X89, hàng từ đại lý Tuấn Anh, nợ nhà cung cấp, đầu vào 35k, bán ra 65k").ok).toBe(false);
    expect(run21("Tuấn Anh giao hàng: nhập kho 10 dây X89, chưa trả nhà cung cấp, đầu vào 35k, bán ra 65k").ok).toBe(false);
  });

  it("3 đường cùng Nord 5: câu lệnh/Excel/form cùng SKU vàng đúng câu spec, không đổi catalog", () => {
    const before = JSON.stringify(v21Products);
    const d = draft21("Nhập kho 2 pin OnePlus Nord 5, vốn 380k");
    expect(d.preview).toMatchObject({ sku: "PIN-OPNORD5", currentQty: 0, importQty: 2, afterQty: 2, cost: 380000, checkStatus: "yellow" });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Nord 5", "Pin", "PIN-OPNORD5", 2, 380000, "price pending"]], v21Products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-OPNORD5", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow(
      { name: "Nord 5", kind: "pin", sku: "PIN-OPNORD5", existingId: "v21nord", importQty: 2, cost: 380000, price: null },
      v21Products);
    expect(form).toMatchObject({ sku: "PIN-OPNORD5", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v21Products)).toBe(before);
  });
});

describe("vòng 22: model chữ-số/hãng + tiền chữ + Excel received/pre-order/IMEI chính-phụ/Đại lý + tiền tố về rồi", () => {
  const v22Products: Product[] = [
    product({ id: "v22nordce", sku: "PIN-OPNORDCE4", name: "Nord CE4", kind: "pin", cost: 340000, price: 0, qty: 0 }),
    product({ id: "v22pulsepro", sku: "PIN-HMDPULSEPRO", name: "Pulse Pro", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v22pulse", sku: "PIN-HMDPULSE", name: "Pulse", kind: "pin", cost: 170000, price: 0, qty: 0 }),
    product({ id: "v22gtneo", sku: "PIN-RMGTNEO5", name: "GT Neo5", kind: "pin", cost: 360000, price: 0, qty: 0 }),
    product({ id: "v22opnordce", sku: "OP-OPNORDCE4", name: "Nord CE4", kind: "phu_kien", cost: 40000, price: 90000, qty: 3 }),
    product({ id: "v22mhpulse", sku: "MH-HMDPULSEPRO", name: "PulsePro", kind: "linh_kien", cost: 700000, price: 0, qty: 0 }),
    product({ id: "v22xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 450000, qty: 2 }),
    product({ id: "v22x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  ];
  const v22Ds: StoreDataset = {
    rev: 1, storeId: "v22", storeName: "V22", bank: { bin: "", account: "", name: "" },
    products: v22Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run22 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v22Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft22 = (cmd: string) => {
    const r = run22(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    ["Nhập kho 2 pin OnePlus Nord CE 4, vốn 340k", "PIN-OPNORDCE4"],
    ["Nhập kho 2 pin OnePlus Nord CE4, vốn 340k", "PIN-OPNORDCE4"],
    ["Nhập kho 2 pin Nord CE 4, vốn 340k", "PIN-OPNORDCE4"],
    ["Nhập kho 2 pin HMD Pulse Pro, vốn 200k", "PIN-HMDPULSEPRO"],
    ["Nhập kho 2 pin HMD PulsePro, vốn 200k", "PIN-HMDPULSEPRO"],
    ["Nhập kho 2 pin Pulse Pro, vốn 200k", "PIN-HMDPULSEPRO"],
    ["Nhập kho 2 pin HMD Pulse, vốn 170k", "PIN-HMDPULSE"],
    ["Nhập kho 2 pin Realme GT Neo 5, vốn 360k", "PIN-RMGTNEO5"],
    ["Nhập kho 2 pin Realme GT Neo5, vốn 360k", "PIN-RMGTNEO5"],
    ["Nhập kho 5 ốp lưng OnePlus Nord CE 4, vốn 40k, bán 90k", "OP-OPNORDCE4"],
    ["Nhập kho 2 màn hình HMD Pulse Pro, vốn 700k", "MH-HMDPULSEPRO"],
  ])("model chữ-số/dòng con kèm hãng khớp SKU thật, không rớt token/tự sinh trùng: %s", (cmd, sku) => {
    const d = draft22(cmd);
    expect(d.sku, cmd).toBe(sku);
    expect(d.existingProductId).toBeTruthy();
    expect(d.name).not.toMatch(/Nord CE$/);
  });
  it("lệch hãng/subset chữ-số không lặng vào SKU; hỏi giá/SALES đúng SKU không lộ vốn", () => {
    for (const cmd of [
      "Nhập kho 2 pin Oppo Nord CE 4, vốn 340k",
      "Nhập kho 2 pin Oppo Pulse Pro, vốn 200k",
      "Nhập kho 2 pin HMD Nord CE 4, vốn 340k",
      "Nhập kho 2 pin OnePlus Nord CE 3, vốn 340k",
      "Nhập kho 2 pin Realme GT Neo 6, vốn 360k",
    ]) {
      const r = run22(cmd);
      expect(r.draft?.type === "import" ? r.draft.existingProductId : null, cmd).toBeFalsy();
    }
    expect(run22("Giá pin OnePlus Nord CE 4 bao nhiêu").answer).toContain("PIN-OPNORDCE4");
    expect(run22("Giá pin HMD Pulse Pro bao nhiêu").answer).toContain("PIN-HMDPULSEPRO");
    const salesAsk = run22("Giá pin HMD Pulse Pro bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-HMDPULSEPRO");
    expect(salesAsk.answer).not.toContain("200.000");
    expect(run22("Nhập kho 2 pin HMD Pulse Pro, vốn 200k", false).ok).toBe(false);
  });
  it("Excel tên chữ-số tách/dính khớp SKU; subset Pulse + SKU Pulse Pro đỏ", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const [name, sku, cost] of [
      ["Nord CE 4", "PIN-OPNORDCE4", 340000],
      ["OnePlus Nord CE 4", "PIN-OPNORDCE4", 340000],
      ["Pulse Pro", "PIN-HMDPULSEPRO", 200000],
      ["HMD Pulse Pro", "PIN-HMDPULSEPRO", 200000],
    ] as const) {
      const pv = buildExcelPreview([head, [name, "Pin", sku, 2, cost, ""]], v22Products);
      expect(pv.rows[0].status, `${name}/${sku} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    }
    const subset = buildExcelPreview([head, ["Pulse", "Pin", "PIN-HMDPULSEPRO", 2, 200000, 400000]], v22Products);
    expect(subset.rows[0].status).toBe("error");
    expect(planExcelImport(subset, v22Products, { updatePrice: false })).toEqual([]);
  });

  it.each([
    ["Nhập kho 10 pin XS, vốn một trăm năm mươi nghìn, bán hai trăm nghìn", 10, 150000, 200000],
    ["Nhập kho 5 pin XS, vốn năm mươi nghìn, bán một trăm hai mươi nghìn", 5, 50000, 120000],
    ["Nhập kho 2 pin XS, vốn mười nghìn, bán hai mươi lăm nghìn", 2, 10000, 25000],
    ["Nhập kho 2 pin XS, vốn một trăm lẻ năm nghìn, bán hai trăm mười nghìn", 2, 105000, 210000],
    ["Nhập kho 1 pin XS, vốn một triệu hai trăm nghìn, bán một triệu năm trăm nghìn", 1, 1200000, 1500000],
    ["Nhập kho 1 pin XS, vốn hai triệu rưỡi, bán ba triệu", 1, 2500000, 3000000],
    ["Nhập kho 3 pin XS, giá vốn ba trăm nghìn, giá bán bốn trăm năm mươi nghìn", 3, 300000, 450000],
  ])("tiền chữ trăm/nghìn/triệu đọc đúng vốn/giá, không thành SL/chặn nhiều ý: %s", (cmd, qty, cost, price) => {
    const d = draft22(cmd);
    expect(d.sku).toBe("PIN-IPXS");
    expect(d.qty).toBe(qty);
    expect(d.preview?.cost).toBe(cost);
    expect(d.preview?.price).toBe(price);
  });
  it("tiền chữ + ý bán cho khách/nợ vẫn chặn, không nuốt ý thứ hai", () => {
    expect(run22("Nhập kho 10 pin XS, vốn một trăm năm mươi nghìn, bán hai trăm nghìn cho khách").ok).toBe(false);
    expect(run22("Nhập kho 10 pin XS, vốn một trăm năm mươi nghìn, khách nợ").ok).toBe(false);
  });

  it.each([
    ["Qty in stock received", "Pre-order qty"],
    ["Received into stock", "Preorder quantity"],
    ["Stock received", "Backorder qty"],
    ["SL nhận vào kho", "SL đặt trước"],
    ["Hàng nhận về kho", "Hàng đặt trước"],
    ["SL thực nhận", "Advance order qty"],
    ["Qty received", "Back order quantity"],
  ])("Excel nhận thật %s=2 thắng đặt trước %s=5 mọi thứ tự + cảnh báo/mapping, plan 2", (realCol, altCol) => {
    for (const cols of [[altCol, realCol], [realCol, altCol]]) {
      const row = cols[0] === altCol ? [5, 2] : [2, 5];
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", ...row, 210000, 450000]], v22Products);
      expect(pv.rows[0].status, `${cols.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
      expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
      expect(pv.mapping).toContainEqual({ field: "SL đối chiếu (không dùng)", header: altCol });
      expect(planExcelImport(pv, v22Products, { updatePrice: false })[0]?.qty).toBe(4);
    }
  });

  it.each([
    ["IMEI chính", "IMEI phụ"],
    ["IMEI SIM chính", "IMEI SIM phụ"],
    ["IMEI máy chính", "IMEI máy phụ"],
    ["Primary IMEI", "Secondary IMEI"],
    ["IMEI primary", "IMEI secondary"],
    ["Số IMEI chính", "Số IMEI phụ"],
  ])("Excel %s/%s: một máy plan 1, trùng chéo chính-phụ đỏ plan tối đa 1", (c1, c2) => {
    const head = ["Hàng hóa", "Nhóm", "SKU", c1, c2, "SL nhập", "Giá gốc", "Giá khách"];
    const one = buildExcelPreview([head,
      ["iPhone 14", "Điện thoại", "DT-IP14-A", "353456789012401", "353456789012402", 1, 9000000, 10500000]], v22Products);
    expect(one.rows[0].status, `${c1}/${c2} :: ${one.rows[0].issues.join(";")}`).toBe("valid");
    expect(one.rows[0].imeis).toEqual(["353456789012401", "353456789012402"]);
    expect(JSON.stringify(one.mapping)).toContain(c1);
    expect(JSON.stringify(one.mapping)).toContain(c2);
    expect(planExcelImport(one, v22Products, { updatePrice: true })).toHaveLength(1);
    const cross = buildExcelPreview([head,
      ["iPhone 14", "Điện thoại", "DT-IP14-A", "353456789012401", "353456789012402", 1, 9000000, 10500000],
      ["iPhone 14", "Điện thoại", "DT-IP14-B", "3534 5678 9012 402", "353456789012403", 1, 9000000, 10500000]], v22Products);
    expect(cross.rows[1].status, `${c1}/${c2} cross :: ${JSON.stringify(cross.rows.map((r) => r.issues))}`).toBe("error");
    expect(planExcelImport(cross, v22Products, { updatePrice: true })).toHaveLength(1);
  });

  it.each(["Đại lý", "Tổng đại lý", "Tên đại lý", "Nhà bán sỉ", "Supplier name", "Nguồn hàng", "Bên cung cấp"])
  ("Excel cột %s mapping đối chiếu NCC chưa lưu, thiếu giá khách vàng vẫn nhập", (supplierColName) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", supplierColName, "Ngày giao hàng"],
       ["Nord CE4", "Pin", "PIN-OPNORDCE4", 2, 340000, "", "Tuấn Anh", "30/12/2026"]], v22Products);
    expect(pv.rows[0].status, `${supplierColName} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: supplierColName });
    expect(pv.mapping).toContainEqual({ field: "Ngày nhập (đối chiếu)", header: "Ngày giao hàng" });
    expect(pv.rows[0].info.join(" ")).toContain("Tuấn Anh");
    expect(pv.rows[0].info.join(" ")).toContain("chưa lưu");
    expect(planExcelImport(pv, v22Products, { updatePrice: false })[0]?.qty).toBe(2);
  });
  it("Excel hai cột NCC cùng file đều mapping đối chiếu, không bỏ cột sau", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Đại lý", "Nhà cung cấp", "Ngày nhận hàng"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "Tuấn Anh", "Minh Khang", "30/12/2026"]], v22Products);
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Đại lý" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Nhà cung cấp" });
    expect(pv.mapping).toContainEqual({ field: "Ngày nhập (đối chiếu)", header: "Ngày nhận hàng" });
    expect(pv.rows[0].info.join(" ")).toContain("Tuấn Anh");
    expect(pv.rows[0].info.join(" ")).toContain("Minh Khang");
  });

  it.each([
    "Đã về thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng cập bến rồi: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng về rồi: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đã cập bến 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng đã cập bến rồi: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Kho đã về rồi: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Về thêm rồi: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Cập bến rồi: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Shop đã về thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng về kho rồi: 10 dây X89, đầu vào 35k, bán ra 65k",
    "Tiệm mới cập bến 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("tiền tố hàng về tự nhiên vào Bản nháp kho: %s", (cmd) => {
    const d = draft22(cmd);
    expect(d.sku).toBe("PK-X89");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
    expect(d.preview?.name).not.toMatch(/rồi|thêm|cập bến/i);
  });
  it("về rồi/cập bến rồi + vệ sinh/nhiều món/nợ NCC vẫn chặn; SALES chặn không lộ vốn", () => {
    const veSinh = run22("Vệ sinh máy cho khách, giá 50k").draft;
    expect(veSinh?.type === "import" ? veSinh.sku : "").not.toBe("PK-X89");
    expect(run22("Hàng về rồi: 10 dây X89 đầu vào 35k bán ra 65k và 5 pin XS vốn 200k").ok).toBe(false);
    expect(run22("Hàng cập bến rồi: 10 dây X89 đầu vào 35k bán ra 65k, chưa trả tiền đại lý Tuấn Anh").ok).toBe(false);
    const sales = run22("Đã về thêm 10 dây X89, đầu vào 35k, bán ra 65k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer).not.toContain("35.000");
  });

  it("3 đường cùng Nord CE4: câu lệnh/Excel/form cùng SKU tồn 0->2 vàng đúng câu spec, không đổi catalog", () => {
    const before = JSON.stringify(v22Products);
    const d = draft22("Nhập kho 2 pin OnePlus Nord CE 4, vốn 340k");
    expect(d.preview).toMatchObject({ sku: "PIN-OPNORDCE4", currentQty: 0, importQty: 2, afterQty: 2, cost: 340000, checkStatus: "yellow" });
    expect(d.preview?.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Pre-order qty", "Qty in stock received", "Giá gốc", "Giá khách", "Đại lý"],
       ["Nord CE4", "Pin", "PIN-OPNORDCE4", 5, 2, 340000, "", "Tuấn Anh"]], v22Products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-OPNORDCE4", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Đại lý" });
    const plan = planExcelImport(pv, v22Products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPNORDCE4", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "Nord CE4", kind: "pin", sku: "PIN-OPNORDCE4", existingId: "v22nordce", importQty: 2, cost: 340000, price: null },
      v22Products);
    expect(form).toMatchObject({ sku: "PIN-OPNORDCE4", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v22Products)).toBe(before);
  });
});

describe("vòng 23: hãng con/model dính + SL chữ tiền chữ đơn giá + Excel đầu vào-ra + NCC tổng đại lý", () => {
  const v23Products: Product[] = [
    product({ id: "v23redmagic", sku: "PIN-ZTEREDMAGIC9PRO", name: "RedMagic 9 Pro", kind: "pin", cost: 520000, price: 0, qty: 0 }),
    product({ id: "v23z60", sku: "PIN-ZTEZ60ULTRA", name: "Z60 Ultra", kind: "pin", cost: 480000, price: 0, qty: 0 }),
    product({ id: "v2312r", sku: "PIN-OP12R", name: "12R", kind: "pin", cost: 380000, price: 0, qty: 0 }),
    product({ id: "v2313", sku: "PIN-OP13", name: "13", kind: "pin", cost: 450000, price: 0, qty: 0 }),
    product({ id: "v23z9", sku: "PIN-VOZ9", name: "Z9", kind: "pin", cost: 250000, price: 0, qty: 0 }),
    product({ id: "v23neo10", sku: "PIN-VONEO10", name: "Neo 10", kind: "pin", cost: 360000, price: 0, qty: 0 }),
    product({ id: "v23v40", sku: "PIN-VOV40", name: "V40", kind: "pin", cost: 300000, price: 0, qty: 0 }),
    product({ id: "v23cmf", sku: "PIN-NTCMFPHONE2PRO", name: "CMF Phone 2 Pro", kind: "pin", cost: 280000, price: 0, qty: 0 }),
    product({ id: "v23rog", sku: "PIN-ASROGPHONE8", name: "ROG Phone 8", kind: "pin", cost: 600000, price: 0, qty: 0 }),
    product({ id: "v23bs", sku: "PIN-XMBLACKSHARK5", name: "Black Shark 5", kind: "pin", cost: 400000, price: 0, qty: 0 }),
    product({ id: "v23moto", sku: "PIN-MOMOTOG84", name: "Moto G84", kind: "pin", cost: 240000, price: 0, qty: 0 }),
    product({ id: "v23nokia", sku: "PIN-NKG42", name: "Nokia G42", kind: "pin", cost: 220000, price: 0, qty: 0 }),
    product({ id: "v23xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 450000, qty: 2 }),
    product({ id: "v23x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  ];
  const v23Ds: StoreDataset = {
    rev: 1, storeId: "v23", storeName: "V23", bank: { bin: "", account: "", name: "" },
    products: v23Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run23 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v23Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft23 = (cmd: string) => {
    const r = run23(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    ["Nhập kho 2 pin ZTE Nubia RedMagic 9 Pro, vốn 520k", "PIN-ZTEREDMAGIC9PRO"],
    ["Nhập kho 2 pin Nubia RedMagic 9 Pro, vốn 520k", "PIN-ZTEREDMAGIC9PRO"],
    ["Nhập kho 2 pin ZTE RedMagic 9 Pro, vốn 520k", "PIN-ZTEREDMAGIC9PRO"],
    ["Nhập kho 2 pin Nubia Z60 Ultra, vốn 480k", "PIN-ZTEZ60ULTRA"],
    ["Nhập kho 2 pin ZTE Nubia Z60 Ultra, vốn 480k", "PIN-ZTEZ60ULTRA"],
    ["Nhập kho 2 pin OnePlus 12R, vốn 380k", "PIN-OP12R"],
    ["Nhập kho 2 pin OnePlus 13, vốn 450k", "PIN-OP13"],
    ["Nhập kho 2 pin iQOO Z9, vốn 250k", "PIN-VOZ9"],
    ["Nhập kho 2 pin Vivo iQOO Z9, vốn 250k", "PIN-VOZ9"],
    ["Nhập kho 2 pin iQOO Neo 10, vốn 360k", "PIN-VONEO10"],
    ["Nhập kho 2 pin Vivo V40, vốn 300k", "PIN-VOV40"],
    ["Nhập kho 2 pin Nothing CMF Phone 2 Pro, vốn 280k", "PIN-NTCMFPHONE2PRO"],
    ["Nhập kho 2 pin CMF Phone 2 Pro, vốn 280k", "PIN-NTCMFPHONE2PRO"],
    ["Nhập kho 2 pin Asus ROG Phone 8, vốn 600k", "PIN-ASROGPHONE8"],
    ["Nhập kho 2 pin Xiaomi Black Shark 5, vốn 400k", "PIN-XMBLACKSHARK5"],
    ["Nhập kho 2 pin BlackShark 5, vốn 400k", "PIN-XMBLACKSHARK5"],
    ["Nhập kho 2 pin Lenovo Motorola Moto G84, vốn 240k", "PIN-MOMOTOG84"],
    ["Nhập kho 2 pin HMD Nokia G42, vốn 220k", "PIN-NKG42"],
  ])("hãng con/dòng con/model dính kèm hãng mẹ khớp SKU thật, không tự sinh trùng: %s", (cmd, sku) => {
    const d = draft23(cmd);
    expect(d.sku, cmd).toBe(sku);
    expect(d.existingProductId).toBeTruthy();
  });
  it("lệch hãng anh em/hãng con ngược không lặng vào SKU; hỏi giá/SALES đúng SKU không lộ vốn", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Oppo 12R, vốn 380k", "PIN-OP12R"],
      ["Nhập kho 2 pin Oppo 13, vốn 450k", "PIN-OP13"],
      ["Nhập kho 2 pin iQOO V40, vốn 300k", "PIN-VOV40"],
      ["Nhập kho 2 pin Realme Neo 10, vốn 360k", "PIN-VONEO10"],
      ["Nhập kho 2 pin Samsung RedMagic 9 Pro, vốn 520k", "PIN-ZTEREDMAGIC9PRO"],
      ["Nhập kho 2 pin Huawei ROG Phone 8, vốn 600k", "PIN-ASROGPHONE8"],
      ["Nhập kho 2 pin Oppo Z9, vốn 250k", "PIN-VOZ9"],
      ["Nhập kho 2 pin ZTE Z9, vốn 250k", "PIN-VOZ9"],
    ] as const) {
      const r = run23(cmd);
      expect(r.draft?.type === "import" && r.draft.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run23("Giá pin OnePlus 12R bao nhiêu").answer).toContain("PIN-OP12R");
    const salesAsk = run23("Giá pin iQOO Z9 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-VOZ9");
    expect(salesAsk.answer).not.toContain("250.000");
    expect(run23("Nhập kho 2 pin ZTE Nubia RedMagic 9 Pro, vốn 520k", false).ok).toBe(false);
  });

  it.each([
    ["Nhập kho hai mươi pin XS, vốn một trăm năm mươi nghìn một viên, bán hai trăm nghìn", 20, 150000, 200000],
    ["Nhập kho 20 pin XS, vốn một trăm năm mươi nghìn một viên, bán hai trăm nghìn", 20, 150000, 200000],
    ["Nhập kho mười hai pin XS, vốn một trăm tám mươi nghìn mỗi cái, bán ba trăm nghìn mỗi cái", 12, 180000, 300000],
    ["Nhập kho ba mươi lăm dây X89, đầu vào ba mươi lăm nghìn một sợi, bán ra sáu mươi lăm nghìn một sợi", 35, 35000, 65000],
    ["Nhập kho hai mươi viên pin XS, vốn một trăm năm mươi nghìn từng viên, bán hai trăm nghìn", 20, 150000, 200000],
    ["Nhập kho 2 pin XS, vốn một triệu rưỡi một viên, bán hai triệu một viên", 2, 1500000, 2000000],
    ["Nhập kho 2 pin XS, vốn hai triệu năm một máy, bán ba triệu một máy", 2, 2500000, 3000000],
    ["Nhập kho mười pin XS, mỗi viên vốn một trăm năm mươi nghìn, bán hai trăm nghìn", 10, 150000, 200000],
    ["Nhập kho hai mươi pin XS, vốn một trăm năm mươi nghìn/viên, bán hai trăm nghìn/viên", 20, 150000, 200000],
  ])("SL chữ/số trước danh từ + tiền chữ đơn giá mỗi viên không nuốt SL: %s", (cmd, qty, cost, price) => {
    const d = draft23(cmd);
    expect(d.qty, cmd).toBe(qty);
    expect(d.preview?.cost, cmd).toBe(cost);
    expect(d.preview?.price, cmd).toBe(price);
  });

  it.each([
    ["Giá đầu vào", "Giá đầu ra"],
    ["Giá đầu ra", "Giá đầu vào"],
    ["Đầu vào", "Đầu ra"],
    ["Giá vào", "Giá ra"],
    ["Đơn giá đầu vào", "Đơn giá đầu ra"],
    ["Giá đầu vào (VND)", "Giá đầu ra (VND)"],
    ["Input price", "Output price"],
  ])("Excel cột %s/%s ánh xạ đầu vào=vốn đầu ra=giá khách mọi thứ tự, cảnh báo giá khác cũ", (c1, c2) => {
    const reversed = /đầu ra|ra|output/i.test(c1) && !/đầu vào|vào|input/i.test(c1);
    const row = reversed ? [450000, 210000] : [210000, 450000];
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", c1, c2],
       ["XS", "Pin", "PIN-IPXS", 2, ...row]], v23Products);
    expect(pv.rows[0].status, `${c1}/${c2} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: reversed ? c2 : c1 });
    expect(pv.mapping).toContainEqual({ field: "Giá khách", header: reversed ? c1 : c2 });
    expect(pv.rows[0].warnings.join(" ")).toContain("khác giá gốc đang lưu");
    expect(planExcelImport(pv, v23Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 4, cost: 210000, price: 450000 });
  });
  it("Excel hai cột cùng phía giá gốc/đầu vào lệch nhau: đối chiếu cảnh báo, cấm đảo sang giá khách/bỏ lặng", () => {
    const grid23: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá đầu vào", "Giá đầu ra"],
       ["XS", "Pin", "PIN-IPXS", 2, 200000, 210000, 450000]];
    const pv = expectAskThenManual(grid23, v23Products, "Giá đầu vào", "ignore");
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, v23Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 4, cost: 200000, price: 450000 });
  });

  it.each([
    "Nhập kho 10 dây X89, hàng lấy từ tổng đại lý Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy từ tổng đại lý Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, từ tổng đại lý Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, tổng đại lý Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng nhập từ nhà bán sỉ Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy hàng từ đại lý phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, do tổng đại lý Tuấn Anh cung cấp, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, bên nhà bán sỉ Tuấn Anh giao, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, từ Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, nguồn hàng tổng đại lý Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("NCC role/tên riêng ghi nhận đúng tên chưa lưu, không dính tên món: %s", (cmd) => {
    const r = run23(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.type === "import" ? r.draft.sku : "").toBe("PK-X89");
    expect(r.draft?.type === "import" ? r.draft.qty : 0).toBe(10);
    expect(r.answer).toContain("Tuấn Anh");
    expect(r.answer).toMatch(/chưa lưu|không tự thêm/);
    expect(r.answer).not.toContain("tổng đại lý Tuấn Anh — Robot chỉ ghi nhận tên anh cung cấp, chưa lưu nhà cung cấp vào kho và không tự thêm nhà cung cấp khác. Nhà cung cấp anh ghi: tổng");
  });
  it("nợ NCC mọi role vẫn chặn, không trích tên rồi nhập lặng", () => {
    for (const cmd of [
      "Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn nợ tổng đại lý Tuấn Anh",
      "Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, chưa trả tiền nhà bán sỉ Tuấn Anh",
      "Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn nợ tiền hàng Tuấn Anh",
      "Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, nợ đại lý Tuấn Anh",
    ]) expect(run23(cmd).ok, cmd).toBe(false);
  });

  it("3 đường cùng hãng con: câu lệnh/Excel/form tên đầy đủ hãng mẹ-con cùng SKU, lệch hãng Excel đỏ", () => {
    const before = JSON.stringify(v23Products);
    const d = draft23("Nhập kho 2 pin ZTE Nubia RedMagic 9 Pro, vốn 520k");
    expect(d.preview).toMatchObject({ sku: "PIN-ZTEREDMAGIC9PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 520000, checkStatus: "yellow" });
    expect(d.preview?.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá đầu vào", "Giá đầu ra", "Tổng đại lý"],
       ["ZTE Nubia RedMagic 9 Pro", "Pin", "PIN-ZTEREDMAGIC9PRO", 2, 520000, "", "Tuấn Anh"],
       ["OnePlus 12R", "Pin", "PIN-OP12R", 2, 380000, "", "Tuấn Anh"],
       ["iQOO Z9", "Pin", "PIN-VOZ9", 2, 250000, "", "Tuấn Anh"],
       ["Oppo 12R", "Pin", "PIN-OP12R", 2, 380000, 600000, "Tuấn Anh"]], v23Products);
    expect(pv.rows.slice(0, 3).map((r) => r.status)).toEqual(["valid", "valid", "valid"]);
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Giá đầu vào" });
    expect(pv.mapping).toContainEqual({ field: "Giá khách", header: "Giá đầu ra" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Tổng đại lý" });
    expect(pv.rows[3].status, pv.rows[3].issues.join(";")).toBe("error");
    const plan = planExcelImport(pv, v23Products, { updatePrice: false });
    expect(plan.map((x) => x.sku)).toEqual(["PIN-ZTEREDMAGIC9PRO", "PIN-OP12R", "PIN-VOZ9"]);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "ZTE Nubia RedMagic 9 Pro", kind: "pin", sku: "PIN-ZTEREDMAGIC9PRO", existingId: "v23redmagic", importQty: 2, cost: 520000, price: null },
      v23Products);
    expect(form).toMatchObject({ sku: "PIN-ZTEREDMAGIC9PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 520000, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v23Products)).toBe(before);
  });
});

describe("vòng 24: hãng con/model dính mọi hãng + NCC tổng kho/kênh/đối tác + Excel Đối tác/placeholder + dịch vụ tên chứa nhãn tiền", () => {
  const v24Products: Product[] = [
    product({ id: "v24z10turbo", sku: "PIN-VOZ10TURBO", name: "Z10 Turbo", kind: "pin", cost: 330000, price: 0, qty: 0 }),
    product({ id: "v24neo9pro", sku: "PIN-VONEO9PRO", name: "Neo 9 Pro", kind: "pin", cost: 390000, price: 0, qty: 0 }),
    product({ id: "v2413s", sku: "PIN-OP13S", name: "13s", kind: "pin", cost: 470000, price: 0, qty: 0 }),
    product({ id: "v2413t", sku: "PIN-OP13T", name: "13T", kind: "pin", cost: 460000, price: 0, qty: 0 }),
    product({ id: "v24ace5", sku: "PIN-OPACE5", name: "Ace 5", kind: "pin", cost: 410000, price: 0, qty: 0 }),
    product({ id: "v24k13", sku: "PIN-OPK13", name: "K13", kind: "pin", cost: 230000, price: 0, qty: 0 }),
    product({ id: "v24neo3", sku: "PIN-ZTENEO3", name: "Neo 3", kind: "pin", cost: 240000, price: 0, qty: 0 }),
    product({ id: "v24z70s", sku: "PIN-ZTEZ70S", name: "Z70S", kind: "pin", cost: 550000, price: 0, qty: 0 }),
    product({ id: "v24xfold5", sku: "PIN-VOXFOLD5", name: "X Fold5", kind: "pin", cost: 880000, price: 0, qty: 0 }),
    product({ id: "v24xflip", sku: "PIN-VOXFLIP", name: "X Flip", kind: "pin", cost: 620000, price: 0, qty: 0 }),
    product({ id: "v2421note", sku: "PIN-MZ21NOTE", name: "21 Note", kind: "pin", cost: 320000, price: 0, qty: 0 }),
    product({ id: "v2421pro", sku: "PIN-MZ21PRO", name: "21 Pro", kind: "pin", cost: 380000, price: 0, qty: 0 }),
    product({ id: "v2460xe", sku: "PIN-TCL60XE", name: "60 XE", kind: "pin", cost: 180000, price: 0, qty: 0 }),
    product({ id: "v2450pro", sku: "PIN-TCL50PRO", name: "50 Pro", kind: "pin", cost: 210000, price: 0, qty: 0 }),
    product({ id: "v24fair5", sku: "PIN-FP5", name: "5", kind: "pin", cost: 300000, price: 0, qty: 0 }),
    product({ id: "v24al1s", sku: "PIN-AL1S", name: "1S", kind: "pin", cost: 120000, price: 0, qty: 0 }),
    product({ id: "v24opz10", sku: "OP-VOZ10TURBO", name: "Z10 Turbo", kind: "phu_kien", cost: 45000, price: 110000, qty: 4 }),
    product({ id: "v24mh13s", sku: "MH-OP13S", name: "13s", kind: "linh_kien", cost: 900000, price: 1200000, qty: 1 }),
    product({ id: "v24xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 450000, qty: 2 }),
    product({ id: "v24x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  ];
  const v24Ds: StoreDataset = {
    rev: 1, storeId: "v24", storeName: "V24", bank: { bin: "", account: "", name: "" },
    products: v24Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run24 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v24Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft24 = (cmd: string) => {
    const r = run24(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    ["Nhập kho 2 pin iQOO Z10 Turbo, vốn 330k", "PIN-VOZ10TURBO"],
    ["Nhập kho 2 pin Vivo iQOO Z10 Turbo, vốn 330k", "PIN-VOZ10TURBO"],
    ["Nhập kho 2 pin iQOO Neo 9 Pro, vốn 390k", "PIN-VONEO9PRO"],
    ["Nhập kho 2 pin OnePlus 13s, vốn 470k", "PIN-OP13S"],
    ["Nhập kho 2 pin OnePlus 13T, vốn 460k", "PIN-OP13T"],
    ["Nhập kho 2 pin OnePlus Ace 5, vốn 410k", "PIN-OPACE5"],
    ["Nhập kho 2 pin Oppo K13, vốn 230k", "PIN-OPK13"],
    ["Nhập kho 2 pin Nubia Neo 3, vốn 240k", "PIN-ZTENEO3"],
    ["Nhập kho 2 pin ZTE Nubia Neo 3, vốn 240k", "PIN-ZTENEO3"],
    ["Nhập kho 2 pin Nubia Z70S, vốn 550k", "PIN-ZTEZ70S"],
    ["Nhập kho 2 pin Vivo X Fold5, vốn 880k", "PIN-VOXFOLD5"],
    ["Nhập kho 2 pin Vivo X Flip, vốn 620k", "PIN-VOXFLIP"],
    ["Nhập kho 2 pin Meizu 21 Note, vốn 320k", "PIN-MZ21NOTE"],
    ["Nhập kho 2 pin Meizu 21 Pro, vốn 380k", "PIN-MZ21PRO"],
    ["Nhập kho 2 pin TCL 60 XE, vốn 180k", "PIN-TCL60XE"],
    ["Nhập kho 2 pin TCL 50 Pro, vốn 210k", "PIN-TCL50PRO"],
    ["Nhập kho 2 pin Fairphone 5, vốn 300k", "PIN-FP5"],
    ["Nhập kho 2 pin Alcatel 1S, vốn 120k", "PIN-AL1S"],
    ["Nhập kho 5 ốp lưng iQOO Z10 Turbo, vốn 45k, bán 110k", "OP-VOZ10TURBO"],
    ["Nhập kho 2 màn hình OnePlus 13s, vốn 900k, bán 1200k", "MH-OP13S"],
  ])("hãng/dòng con/model dính kèm hãng khớp SKU thật mọi nhóm, không tự sinh trùng: %s", (cmd, sku) => {
    const d = draft24(cmd);
    expect(d.sku, cmd).toBe(sku);
    expect(d.existingProductId).toBeTruthy();
  });
  it("lệch hãng/subset số đời không lặng vào SKU; SALES hỏi giá đúng SKU không lộ vốn + nhập chặn ADMIN", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Oppo 13s, vốn 470k", "PIN-OP13S"],
      ["Nhập kho 2 pin Oppo 13T, vốn 460k", "PIN-OP13T"],
      ["Nhập kho 2 pin OnePlus K13, vốn 230k", "PIN-OPK13"],
      ["Nhập kho 2 pin Realme Z10 Turbo, vốn 330k", "PIN-VOZ10TURBO"],
      ["Nhập kho 2 pin Samsung X Fold5, vốn 880k", "PIN-VOXFOLD5"],
      ["Nhập kho 2 pin Xiaomi 21 Note, vốn 320k", "PIN-MZ21NOTE"],
      ["Nhập kho 2 pin Meizu 60 XE, vốn 180k", "PIN-TCL60XE"],
      ["Nhập kho 2 pin TCL 21 Note, vốn 320k", "PIN-MZ21NOTE"],
      ["Nhập kho 2 pin Vivo X Fold, vốn 880k", "PIN-VOXFOLD5"],
      ["Nhập kho 2 pin Nubia Neo, vốn 240k", "PIN-ZTENEO3"],
      ["Nhập kho 2 pin iQOO Z10, vốn 330k", "PIN-VOZ10TURBO"],
      ["Nhập kho 2 pin OnePlus 13, vốn 470k", "PIN-OP13S"],
      ["Nhập kho 2 pin Meizu Note, vốn 320k", "PIN-MZ21NOTE"],
      ["Nhập kho 2 pin TCL XE, vốn 180k", "PIN-TCL60XE"],
    ] as const) {
      const r = run24(cmd);
      expect(r.draft?.type === "import" && r.draft.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    const salesAsk = run24("Giá pin OnePlus 13s bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-OP13S");
    expect(salesAsk.answer).not.toContain("470.000");
    const salesAsk2 = run24("Giá pin iQOO Z10 Turbo bao nhiêu", false);
    expect(salesAsk2.answer).toContain("PIN-VOZ10TURBO");
    expect(salesAsk2.answer).not.toContain("330.000");
    expect(run24("Nhập kho 2 pin OnePlus 13s, vốn 470k", false).ok).toBe(false);
  });

  it.each([
    "Nhập kho 10 dây X89, hàng lấy từ tổng kho Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng lấy từ kho tổng Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, nhập qua kênh phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, nhập thông qua kênh phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, nguồn cung cấp Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, đối tác Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, đối tác cung cấp Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, mua tại nhà nhập khẩu Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, từ phía trung tâm phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy từ kho sỉ Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, đầu mối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, partner Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("NCC tổng kho/kênh phân phối/nguồn cung cấp/đối tác ghi nhận đúng tên chưa lưu: %s", (cmd) => {
    const r = run24(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.type === "import" ? r.draft.sku : "").toBe("PK-X89");
    expect(r.draft?.type === "import" ? r.draft.qty : 0).toBe(10);
    expect(r.answer).toContain("Tuấn Anh");
    expect(r.answer).toMatch(/chưa lưu|không tự thêm/);
  });
  it("nợ NCC tổng kho/kênh phân phối/đối tác vẫn chặn, không nhập lặng", () => {
    for (const cmd of [
      "Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn nợ tổng kho Tuấn Anh",
      "Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, chưa trả tiền kênh phân phối Tuấn Anh",
      "Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, nợ đối tác Tuấn Anh",
      "Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn nợ nguồn cung cấp Tuấn Anh",
    ]) expect(run24(cmd).ok, cmd).toBe(false);
  });

  it.each(["Đối tác", "Partner", "Tên đối tác", "Mã đối tác", "Đối tác cung cấp", "Tổng kho", "Kênh phân phối", "Nhà nhập khẩu"])(
    "Excel cột NCC %s mapping đối chiếu chưa lưu, không bỏ lặng, thiếu giá khách vàng vẫn nhập", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["iQOO Z10 Turbo", "Pin", "PIN-VOZ10TURBO", 2, 330000, "chưa có giá", "Tuấn Anh"]], v24Products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(pv.rows[0].info.join(" ")).toContain("Tuấn Anh");
      expect(pv.rows[0].info.join(" ")).toMatch(/chưa lưu/);
    });
  it.each(["sắp có giá", "giá dự kiến", "giá tham khảo", "giá ước tính", "sẽ có giá", "chốt giá sau", "lên giá sau", "dự kiến", "sắp báo giá"])(
    "Excel giá khách %s = thiếu giá vàng đúng câu spec, SKU cũ giữ giá cũ/mã mới trống vẫn nhập", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 200000, missing],
         ["Z10 Turbo", "Pin", "PIN-VOZ10TURBO", 2, 330000, missing]], v24Products);
      expect(pv.rows.map((r) => r.status), `${missing} :: ${pv.rows.map((r) => r.issues.join(";")).join(" | ")}`)
        .toEqual(["valid", "valid"]);
      // SKU cũ có giá: giữ giá cũ, xanh; mã/SKU chưa giá: vàng đúng câu spec.
      expect(pv.rows[0].checkStatus).toBe("yellow"); // vòng58 thiếu Giá khách vàng
      expect(pv.rows[1].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      const plan = planExcelImport(pv, v24Products, { updatePrice: true });
      expect(plan.find((x) => x.sku === "PIN-IPXS")?.price).toBe(450000);
      expect(plan.find((x) => x.sku === "PIN-VOZ10TURBO")?.price).toBe(0);
    });
  it("Excel giá rác thật vẫn đỏ, không nuốt thành placeholder", () => {
    for (const junk of ["abc", "210k5", "giá sắp có 123", "dự kiến xyz"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, junk]], v24Products);
      expect(pv.rows[0].status, junk).toBe("error");
      expect(planExcelImport(pv, v24Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it.each([
    "Nhập kho 1 dịch vụ khôi phục cài đặt gốc, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ đặt lại cài đặt gốc, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ cài đặt gốc vốn 0 giá khách 100k",
    "Nhập kho 1 dịch vụ định giá máy, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ chăm sóc khách hàng, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ vệ sinh cổng sạc, vốn 0, giá khách 80k",
    "Nhập kho 1 dịch vụ khôi phục dữ liệu, vốn 0, giá khách 150k",
    "Nhập kho 1 dịch vụ reset máy, giá khách 100k",
  ])("dịch vụ tên chứa nhãn tiền/khôi phục-cài đặt vốn 0 vào Bản nháp kho: %s", (cmd) => {
    const r = run24(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.type === "import" ? r.draft.kind : "").toBe("dich_vu");
    expect(r.draft?.type === "import" ? (r.draft.preview?.cost ?? r.draft.cost) : -1).toBe(0);
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
  });
  it("dịch vụ khôi phục cài đặt gốc thiếu giá khách vàng vẫn nhập; vốn rác + SALES chặn; Excel/form vốn 0", () => {
    const miss = run24("Nhập kho 1 dịch vụ khôi phục cài đặt gốc, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run24("Nhập kho 1 dịch vụ khôi phục cài đặt gốc, vốn xyz, giá khách 100k").ok).toBe(false);
    expect(run24("Nhập kho 1 dịch vụ khôi phục cài đặt gốc, vốn 0, giá khách 100k", false).ok).toBe(false);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Đối tác"],
       ["Khôi phục cài đặt gốc", "Dịch vụ", "DV-KPCDG", 1, 0, "sắp có giá", "Tuấn Anh"]], v24Products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping)).toContain("Đối tác");
    const form = validateImportRow(
      { name: "Khôi phục cài đặt gốc", kind: "dich_vu", sku: "DV-KPCDG", importQty: 1, cost: 0, price: null },
      v24Products);
    expect(form.checkStatus).toBe("yellow");
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });

  it("3 đường cùng Z10 Turbo/13s + Excel Đối tác/placeholder, hủy không đổi dataset, plan không tiền/quỹ/nợ", () => {
    const before = JSON.stringify(v24Products);
    const d = draft24("Nhập kho 2 pin iQOO Z10 Turbo, vốn 330k");
    expect(d.preview).toMatchObject({ sku: "PIN-VOZ10TURBO", currentQty: 0, importQty: 2, afterQty: 2, cost: 330000, checkStatus: "yellow" });
    expect(d.preview?.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Đối tác"],
       ["iQOO Z10 Turbo", "Pin", "PIN-VOZ10TURBO", 2, 330000, "giá dự kiến", "Tuấn Anh"],
       ["OnePlus 13s", "Pin", "PIN-OP13S", 2, 470000, "sắp có giá", "Tuấn Anh"],
       ["Oppo 13s", "Pin", "PIN-OP13S", 2, 470000, 700000, "Tuấn Anh"]], v24Products);
    expect(pv.rows.slice(0, 2).map((r) => r.status)).toEqual(["valid", "valid"]);
    expect(pv.rows[2].status, pv.rows[2].issues.join(";")).toBe("error");
    expect(JSON.stringify(pv.mapping)).toContain("Đối tác");
    const plan = planExcelImport(pv, v24Products, { updatePrice: false });
    expect(plan.map((x) => x.sku)).toEqual(["PIN-VOZ10TURBO", "PIN-OP13S"]);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "OnePlus 13s", kind: "pin", sku: "PIN-OP13S", existingId: "v2413s", importQty: 2, cost: 470000, price: null },
      v24Products);
    expect(form).toMatchObject({ sku: "PIN-OP13S", currentQty: 0, importQty: 2, afterQty: 2, cost: 470000, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v24Products)).toBe(before);
  });
});

describe("vòng 25: series Flip/Phantom/Focus hãng mẹ-con + tiền lô + dịch vụ báo giá khách", () => {
  const v25Products: Product[] = [
    product({ id: "v25flip2", sku: "PIN-ZTEFLIP2", name: "Flip 2", kind: "pin", cost: 380000, price: 700000, qty: 3 }),
    product({ id: "v25phantom", sku: "PIN-TCPHANTOMVFOLD", name: "Phantom V Fold", kind: "pin", cost: 690000, price: 900000, qty: 2 }),
    product({ id: "v25focus2", sku: "PIN-ZTEFOCUS2", name: "Focus 2", kind: "pin", cost: 200000, price: 400000, qty: 2 }),
    product({ id: "v25axon60", sku: "PIN-ZTEAXON60", name: "Axon 60", kind: "pin", cost: 260000, price: 450000, qty: 2 }),
    product({ id: "v25pop8", sku: "PIN-TCPOP8", name: "Pop 8", kind: "pin", cost: 150000, price: 300000, qty: 2 }),
    product({ id: "v25lucky08", sku: "PIN-MZLUCKY08", name: "Lucky 08", kind: "pin", cost: 170000, price: 320000, qty: 2 }),
    product({ id: "v25opflip2", sku: "OP-ZTEFLIP2", name: "Flip 2", kind: "phu_kien", cost: 40000, price: 100000, qty: 4 }),
    product({ id: "v25mhfocus2", sku: "MH-ZTEFOCUS2", name: "Focus 2", kind: "linh_kien", cost: 800000, price: 1100000, qty: 1 }),
    product({ id: "v25xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 450000, qty: 2 }),
    product({ id: "v25se2022", sku: "PIN-IPSE2022", name: "SE 2022", kind: "pin", cost: 180000, price: 350000, qty: 2 }),
  ];
  const v25Ds: StoreDataset = {
    rev: 1, storeId: "v25", storeName: "V25", bank: { bin: "", account: "", name: "" },
    products: v25Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run25 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v25Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft25 = (cmd: string) => {
    const r = run25(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    ["Nhập kho 2 pin Nubia Flip 2, vốn 380k", "PIN-ZTEFLIP2"],
    ["Nhập kho 2 pin ZTE Nubia Flip 2, vốn 380k", "PIN-ZTEFLIP2"],
    ["Nhập kho 2 pin ZTE Flip 2, vốn 380k", "PIN-ZTEFLIP2"],
    ["Nhập kho 5 ốp lưng Nubia Flip 2, vốn 40k, bán 100k", "OP-ZTEFLIP2"],
    ["Nhập kho 2 pin Tecno Phantom V Fold, vốn 690k", "PIN-TCPHANTOMVFOLD"],
    ["Nhập kho 2 pin Phantom V Fold, vốn 690k", "PIN-TCPHANTOMVFOLD"],
    ["Nhập kho 2 pin Nubia Focus 2, vốn 200k", "PIN-ZTEFOCUS2"],
    ["Nhập kho 2 pin ZTE Focus 2, vốn 200k", "PIN-ZTEFOCUS2"],
    ["Nhập kho 2 màn hình Nubia Focus 2, vốn 800k, bán 1100k", "MH-ZTEFOCUS2"],
    ["Nhập kho 2 pin ZTE Axon 60, vốn 260k", "PIN-ZTEAXON60"],
    ["Nhập kho 2 pin Tecno Pop 8, vốn 150k", "PIN-TCPOP8"],
    ["Nhập kho 2 pin Meizu Lucky 08, vốn 170k", "PIN-MZLUCKY08"],
  ])("series/hãng mẹ-con kèm hãng đúng khớp SKU thật mọi nhóm, không tự sinh trùng: %s", (cmd, sku) => {
    const d = draft25(cmd);
    expect(d.sku, cmd).toBe(sku);
    expect(d.existingProductId).toBeTruthy();
    expect(d.preview?.sku).toBe(sku);
  });
  it("hỏi giá/bán/phiếu series đúng SKU; SALES không lộ vốn", () => {
    for (const [cmd, sku] of [
      ["Giá pin Nubia Flip 2 bao nhiêu", "PIN-ZTEFLIP2"],
      ["Giá pin Tecno Phantom V Fold bao nhiêu", "PIN-TCPHANTOMVFOLD"],
      ["Giá pin Nubia Focus 2 bao nhiêu", "PIN-ZTEFOCUS2"],
      ["Giá ốp lưng Nubia Flip 2 bao nhiêu", "OP-ZTEFLIP2"],
    ] as const) {
      const r = run25(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
      expect(r.answer).toContain(sku);
    }
    const sale = run25("Bán 1 ốp lưng Nubia Flip 2");
    expect(sale.ok, sale.answer).toBe(true);
    expect(sale.answer).toContain("OP-ZTEFLIP2");
    const pinSale = run25("Bán 1 pin Nubia Flip 2");
    expect(pinSale.answer + pinSale.warnings.join(" ")).toContain("PIN-ZTEFLIP2");
    for (const [cmd, sku] of [
      ["Thay pin Nubia Flip 2 cho khách Anh, SĐT 0901234567, giá khách 700k", "PIN-ZTEFLIP2"],
      ["Thay pin Tecno Phantom V Fold cho khách Anh, SĐT 0901234567, giá khách 900k", "PIN-TCPHANTOMVFOLD"],
      ["Thay pin Nubia Focus 2 cho khách Anh, SĐT 0901234567, giá khách 400k", "PIN-ZTEFOCUS2"],
    ] as const) {
      const r = run25(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.answer).toContain(sku);
    }
    const salesAsk = run25("Giá pin Nubia Flip 2 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-ZTEFLIP2");
    expect(salesAsk.answer).not.toContain("380.000");
    expect(run25("Nhập kho 2 pin Nubia Flip 2, vốn 380k", false).ok).toBe(false);
  });
  it("lệch hãng/subset series không lặng vào SKU; tên nháp mới giữ số đời", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Flip 2, vốn 380k", "PIN-ZTEFLIP2"],
      ["Nhập kho 2 pin Infinix Phantom V Fold, vốn 690k", "PIN-TCPHANTOMVFOLD"],
      ["Nhập kho 2 pin Samsung Focus 2, vốn 200k", "PIN-ZTEFOCUS2"],
      ["Nhập kho 2 pin Nubia Flip, vốn 380k", "PIN-ZTEFLIP2"],
      ["Nhập kho 2 pin Tecno Phantom V, vốn 690k", "PIN-TCPHANTOMVFOLD"],
      ["Nhập kho 2 pin Nubia Focus, vốn 200k", "PIN-ZTEFOCUS2"],
      ["Nhập kho 2 pin Tecno Pop, vốn 150k", "PIN-TCPOP8"],
    ] as const) {
      const r = run25(cmd);
      expect(r.draft?.type === "import" && r.draft.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run25("Giá pin Samsung Flip 2 bao nhiêu").ok).toBe(false);
    const focus3 = draft25("Nhập kho 2 pin Nubia Focus 3, vốn 200k");
    expect(focus3.name).toContain("Focus 3");
    expect(focus3.existingProductId || "").toBe("");
    const zebra3 = draft25("Nhập kho 2 pin Nubia Zebra 3, vốn 200k");
    expect(zebra3.name).toContain("Zebra 3");
  });

  it.each([
    "Nhập kho 18 pin XS, tổng vốn 2 triệu 7 cả lô, bán 300k",
    "Nhập kho 18 pin XS, tổng vốn cả lô 2 triệu 7, bán 300k",
    "Nhập kho 18 pin XS, tổng tiền lô 2 triệu 7, bán 300k",
    "Nhập kho 18 pin XS, tiền lô 2 triệu 7, bán 300k",
    "Nhập kho 18 pin XS, vốn 2 triệu 7 cả lô, bán 300k",
    "Nhập kho 18 pin XS, cả lô vốn 2 triệu 7, bán 300k",
    "Nhập kho 18 pin XS, tổng vốn 2700k, bán 300k",
    "Nhập kho 18 pin XS, tổng vốn 2.700.000, bán 300k",
    "Nhập kho 18 pin XS, tổng vốn hai triệu bảy trăm nghìn cả lô, bán ba trăm nghìn",
    "Nhập kho 18 pin XS, tổng vốn 2 triệu 7 cả lô",
    "Nhập kho 18 pin XS, vốn 150k một viên, bán 300k",
    "Nhập kho 18 pin XS, vốn 150k, bán 300k",
  ])("tiền lô/đơn giá chia đúng vốn 150k giá khách 300k vào Bản nháp kho chưa tăng tồn: %s", (cmd) => {
    const before = JSON.stringify(v25Products);
    const d = draft25(cmd);
    expect(d.sku).toBe("PIN-IPXS");
    expect(d.qty).toBe(18);
    expect(d.preview?.cost).toBe(150000);
    if (!cmd.endsWith("cả lô")) expect(d.preview?.price).toBe(300000);
    expect(d.preview?.currentQty).toBe(2);
    expect(d.preview?.afterQty).toBe(20);
    expect(JSON.stringify(v25Products)).toBe(before);
  });
  it("tiền lô SL thiếu/không chia hết/lệch vốn-món/ý thứ hai chặn rõ, không nhân đôi vốn", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng vốn 300k cả lô, bán 450k",
      "Nhập kho 3 pin XS, tổng vốn 160k cả lô, bán 300k",
      "Nhập kho 18 pin XS, tổng vốn 2 triệu 7 cả lô, vốn 200k, bán 300k",
      "Nhập kho 18 pin XS, tổng vốn 2 triệu 7 cả lô, thu nợ khách 500k",
    ]) {
      const r = run25(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
      expect(r.draft?.type === "import" ? r.draft.preview?.cost : -1).not.toBe(2700000);
    }
    const miss = run25("Nhập kho pin XS, tổng vốn 300k cả lô, bán 450k");
    expect(miss.answer + miss.warnings.join(" ")).toContain("Tổng vốn cả lô");
  });

  it.each([
    ["Nhập kho 1 dịch vụ báo giá sửa chữa, vốn 0, giá khách 50k", "báo giá sửa chữa"],
    ["Nhập kho 1 dịch vụ báo giá khách sửa chữa, vốn 0, giá khách 50k", "báo giá khách sửa chữa"],
    ["Nhập kho 1 dịch vụ tư vấn giá khách, vốn 0, giá bán 50k", "tư vấn giá khách"],
    ["Nhập kho 1 dịch vụ định giá vốn lưu động, vốn 0, giá khách 50k", "định giá vốn lưu động"],
    ["Nhập kho 1 báo giá sửa chữa, vốn 0, giá khách 50k", "báo giá sửa chữa"],
    ["Nhập kho 1 dịch vụ kiểm định giá trị máy, vốn 0, giá khách 50k", "kiểm định giá trị máy"],
    ["Nhập kho 1 dịch vụ báo giá khách sửa chữa điện thoại, vốn 0, giá khách 50k", "báo giá khách sửa chữa điện thoại"],
    ["Nhập kho 1 dịch vụ chăm sóc khách hàng, vốn 0, giá khách 50k", "chăm sóc khách hàng"],
  ])("dịch vụ tên chứa báo giá/giá/khách/vốn vốn 0 giá khách 50k vào Bản nháp kho: %s", (cmd, frag) => {
    const r = run25(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.type === "import" ? r.draft.kind : "").toBe("dich_vu");
    expect(r.draft?.type === "import" ? r.draft.name.toLowerCase() : "").toContain(frag);
    expect(r.draft?.type === "import" ? (r.draft.preview?.cost ?? r.draft.cost) : -1).toBe(0);
    expect(r.draft?.type === "import" ? r.draft.preview?.price : -1).toBe(50000);
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
  });
  it("dịch vụ báo giá thiếu giá vàng vẫn nhập; vốn rác/SALES/ý thứ hai chặn; Excel/form vốn 0", () => {
    const miss = run25("Nhập kho 1 dịch vụ báo giá khách sửa chữa, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run25("Nhập kho 1 dịch vụ báo giá khách sửa chữa, vốn xyz, giá khách 50k").ok).toBe(false);
    expect(run25("Nhập kho 1 dịch vụ báo giá khách sửa chữa, vốn 0, giá khách 50k", false).ok).toBe(false);
    expect(run25("Nhập kho 1 dịch vụ báo giá khách sửa chữa, vốn 0, giá khách 50k, thu nợ khách 200k").ok).toBe(false);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Báo giá khách sửa chữa", "Dịch vụ", "DV-BGKC", 1, 0, "sắp có giá"]], v25Products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow(
      { name: "Báo giá khách sửa chữa", kind: "dich_vu", sku: "DV-BGKC", importQty: 1, cost: 0, price: null },
      v25Products);
    expect(form.checkStatus).toBe("yellow");
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });

  it("3 đường cùng Flip 2/Phantom/Focus; Excel subset số đời đỏ, SE không đỏ oan, plan không tiền/quỹ/nợ", () => {
    const before = JSON.stringify(v25Products);
    const d = draft25("Nhập kho 2 pin Nubia Flip 2, vốn 380k");
    expect(d.preview).toMatchObject({ sku: "PIN-ZTEFLIP2", currentQty: 3, importQty: 2, afterQty: 5, cost: 380000, price: 700000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Nubia Flip 2", "Pin", "PIN-ZTEFLIP2", 2, 380000, ""],
       ["Tecno Phantom V Fold", "Pin", "PIN-TCPHANTOMVFOLD", 2, 690000, ""],
       ["Nubia Focus 2", "Pin", "PIN-ZTEFOCUS2", 2, 200000, ""],
       ["Flip", "Pin", "PIN-ZTEFLIP2", 2, 380000, 700000],
       ["SE", "Pin", "PIN-IPSE2022", 2, 180000, ""]], v25Products);
    expect(pv.rows.slice(0, 3).map((r) => r.status)).toEqual(["valid", "valid", "valid"]);
    expect(pv.rows[3].status, pv.rows[3].issues.join(";")).toBe("error");
    expect(pv.rows[4].status, pv.rows[4].issues.join(";")).toBe("valid");
    const plan = planExcelImport(pv, v25Products, { updatePrice: false });
    expect(plan.map((x) => x.sku)).toEqual(["PIN-ZTEFLIP2", "PIN-TCPHANTOMVFOLD", "PIN-ZTEFOCUS2", "PIN-IPSE2022"]);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "Nubia Flip 2", kind: "pin", sku: "PIN-ZTEFLIP2", existingId: "v25flip2", importQty: 2, cost: 380000, price: null },
      v25Products);
    expect(form).toMatchObject({ sku: "PIN-ZTEFLIP2", currentQty: 3, importQty: 2, afterQty: 5, cost: 380000, price: 700000 });
    expect(JSON.stringify(v25Products)).toBe(before);
  });
});

describe("vòng 26: hãng mẹ-con ghi cả hai + subset series + tiền lô/đơn giá + Excel cột giá/NCC/placeholder", () => {
  const v26Products: Product[] = [
    product({ id: "v26ace5", sku: "PIN-OPACE5", name: "Ace 5", kind: "pin", cost: 390000, price: 650000, qty: 2 }),
    product({ id: "v26g42", sku: "PIN-HMDG42", name: "G42", kind: "pin", cost: 180000, price: 350000, qty: 1 }),
    product({ id: "v26rog9", sku: "PIN-ASUSROG9", name: "ROG Phone 9", kind: "pin", cost: 620000, price: 950000, qty: 1 }),
    product({ id: "v26magic6", sku: "PIN-HNMAGIC6", name: "Magic 6", kind: "pin", cost: 420000, price: 700000, qty: 2 }),
    product({ id: "v26gt6", sku: "PIN-RMGT6", name: "GT 6", kind: "pin", cost: 360000, price: 600000, qty: 2 }),
    product({ id: "v26cmf", sku: "PIN-NOTHINGCMF2PRO", name: "CMF Phone 2 Pro", kind: "pin", cost: 330000, price: 550000, qty: 2 }),
    product({ id: "v26bs6", sku: "PIN-XMBLACKSHARK6", name: "Black Shark 6", kind: "pin", cost: 470000, price: 750000, qty: 2 }),
    product({ id: "v26iqoo13", sku: "PIN-VOIQOO13", name: "iQOO 13", kind: "pin", cost: 510000, price: 800000, qty: 2 }),
    product({ id: "v26opace5", sku: "OP-OPACE5", name: "Ace 5", kind: "phu_kien", cost: 45000, price: 110000, qty: 3 }),
    product({ id: "v26mhg42", sku: "MH-HMDG42", name: "G42", kind: "linh_kien", cost: 480000, price: 750000, qty: 1 }),
    product({ id: "v26xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
  ];
  const v26Ds: StoreDataset = {
    rev: 1, storeId: "v26", storeName: "V26", bank: { bin: "", account: "", name: "" },
    products: v26Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run26 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v26Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft26 = (cmd: string) => {
    const r = run26(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    ["Nhập kho 2 pin Oppo OnePlus Ace 5, vốn 390k", "PIN-OPACE5"],
    ["Nhập kho 2 pin OnePlus Ace 5, vốn 390k", "PIN-OPACE5"],
    ["Nhập kho 2 pin Nokia G42, vốn 180k", "PIN-HMDG42"],
    ["Nhập kho 2 pin HMD Nokia G42, vốn 180k", "PIN-HMDG42"],
    ["Nhập kho 2 pin HMD G42, vốn 180k", "PIN-HMDG42"],
    ["Nhập kho 2 pin Asus ROG Phone 9, vốn 620k", "PIN-ASUSROG9"],
    ["Nhập kho 2 pin ROG Phone 9, vốn 620k", "PIN-ASUSROG9"],
    ["Nhập kho 2 pin Huawei Honor Magic 6, vốn 420k", "PIN-HNMAGIC6"],
    ["Nhập kho 2 pin Honor Magic 6, vốn 420k", "PIN-HNMAGIC6"],
    ["Nhập kho 2 pin Oppo Realme GT 6, vốn 360k", "PIN-RMGT6"],
    ["Nhập kho 2 pin Realme GT 6, vốn 360k", "PIN-RMGT6"],
    ["Nhập kho 2 pin Nothing CMF Phone 2 Pro, vốn 330k", "PIN-NOTHINGCMF2PRO"],
    ["Nhập kho 2 pin Xiaomi Black Shark 6, vốn 470k", "PIN-XMBLACKSHARK6"],
    ["Nhập kho 2 pin Vivo iQOO 13, vốn 510k", "PIN-VOIQOO13"],
    ["Nhập kho 5 ốp lưng Oppo OnePlus Ace 5, vốn 45k, bán 110k", "OP-OPACE5"],
    ["Nhập kho 2 màn hình Nokia G42, vốn 480k, bán 750k", "MH-HMDG42"],
  ])("hãng mẹ-con/series kèm hãng đúng khớp SKU thật mọi nhóm, không tự sinh trùng: %s", (cmd, sku) => {
    const d = draft26(cmd);
    expect(d.sku, cmd).toBe(sku);
    expect(d.existingProductId).toBeTruthy();
    expect(d.preview?.sku).toBe(sku);
  });
  it("hỏi giá/bán/phiếu hãng mẹ-con đúng SKU; SALES không lộ vốn + nhập chặn ADMIN", () => {
    for (const [cmd, sku] of [
      ["Giá pin Oppo OnePlus Ace 5 bao nhiêu", "PIN-OPACE5"],
      ["Giá pin Nokia G42 bao nhiêu", "PIN-HMDG42"],
      ["Giá pin HMD Nokia G42 bao nhiêu", "PIN-HMDG42"],
      ["Giá pin Asus ROG Phone 9 bao nhiêu", "PIN-ASUSROG9"],
      ["Giá ốp lưng Oppo OnePlus Ace 5 bao nhiêu", "OP-OPACE5"],
    ] as const) {
      const r = run26(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
      expect(r.answer).toContain(sku);
    }
    const sale = run26("Bán 1 ốp lưng Oppo OnePlus Ace 5");
    expect(sale.ok, sale.answer).toBe(true);
    expect(sale.answer).toContain("OP-OPACE5");
    expect(run26("Bán 1 pin Nokia G42").answer + run26("Bán 1 pin Nokia G42").warnings.join(" "))
      .toContain("PIN-HMDG42");
    for (const [cmd, sku] of [
      ["Thay pin Oppo OnePlus Ace 5 cho khách Anh, SĐT 0901234567, giá khách 650k", "PIN-OPACE5"],
      ["Thay pin Nokia G42 cho khách Anh, SĐT 0901234567, giá khách 350k", "PIN-HMDG42"],
      ["Thay pin Asus ROG Phone 9 cho khách Anh, SĐT 0901234567, giá khách 950k", "PIN-ASUSROG9"],
    ] as const) {
      const r = run26(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.answer).toContain(sku);
    }
    const salesAsk = run26("Giá pin Oppo OnePlus Ace 5 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-OPACE5");
    expect(salesAsk.answer).not.toContain("390.000");
    expect(run26("Nhập kho 2 pin Nokia G42, vốn 180k", false).ok).toBe(false);
  });
  it("lệch hãng mẹ một mình/subset thiếu số đời không lặng vào SKU có số", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Oppo Ace 5, vốn 390k", "PIN-OPACE5"],
      ["Nhập kho 2 pin Huawei Magic 6, vốn 420k", "PIN-HNMAGIC6"],
      ["Nhập kho 2 pin Oppo GT 6, vốn 360k", "PIN-RMGT6"],
      ["Nhập kho 2 pin Tecno G42, vốn 180k", "PIN-HMDG42"],
      ["Nhập kho 2 pin Asus ROG Phone, vốn 620k", "PIN-ASUSROG9"],
      ["Nhập kho 2 pin ROG Phone, vốn 620k", "PIN-ASUSROG9"],
      ["Nhập kho 2 pin Nothing CMF Phone, vốn 330k", "PIN-NOTHINGCMF2PRO"],
      ["Nhập kho 2 pin Xiaomi Black Shark, vốn 470k", "PIN-XMBLACKSHARK6"],
      ["Nhập kho 2 pin Vivo iQOO, vốn 510k", "PIN-VOIQOO13"],
      ["Nhập kho 2 pin Honor Magic, vốn 420k", "PIN-HNMAGIC6"],
      ["Nhập kho 2 pin Realme GT, vốn 360k", "PIN-RMGT6"],
      ["Nhập kho 2 pin OnePlus Ace, vốn 390k", "PIN-OPACE5"],
    ] as const) {
      const r = run26(cmd);
      expect(r.draft?.type === "import" && r.draft.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run26("Giá pin Oppo Ace 5 bao nhiêu").ok).toBe(false);
    expect(run26("Giá pin Asus ROG Phone bao nhiêu").ok).toBe(false);
  });

  it.each([
    "Nhập kho 12 pin XS, tổng vốn lô 1.800.000đ, giá khách 300k",
    "Nhập kho 12 pin XS, tổng tiền lô 1.800.000, giá khách 300k",
    "Nhập kho 12 pin XS, vốn lô 1800k, bán 300k",
    "Nhập kho 12 pin XS, tổng lô 1tr8, bán 300k",
    "Nhập kho 12 pin XS, tổng vốn lô một triệu tám trăm nghìn, bán ba trăm nghìn",
    "Nhập kho 12 pin XS, vốn lô 1.800.000đ một lô, bán 300k",
    "Nhập kho 12 pin XS, đơn giá vốn 150k, bán 300k",
    "Nhập kho 12 pin XS, đơn giá gốc 150.000đ, giá khách 300k",
    "Nhập kho 12 pin XS, đơn giá nhập 150k, bán 300k",
    "Nhập kho 12 pin XS, giá vốn đơn vị 150k, bán 300k",
    "Nhập kho 12 pin XS, vốn đơn vị 150k, đơn giá bán 300k",
    "Nhập kho 12 pin XS, đơn giá vốn một trăm năm mươi nghìn, bán 300k",
  ])("tiền lô/đơn giá chia đúng vốn 150k giá khách 300k Bản nháp kho chưa tăng tồn: %s", (cmd) => {
    const before = JSON.stringify(v26Products);
    const d = draft26(cmd);
    expect(d.sku).toBe("PIN-IPXS");
    expect(d.qty).toBe(12);
    expect(d.preview?.cost).toBe(150000);
    expect(d.preview?.price).toBe(300000);
    expect(d.preview?.currentQty).toBe(0);
    expect(d.preview?.afterQty).toBe(12);
    expect(JSON.stringify(v26Products)).toBe(before);
  });
  it("tiền lô/đơn giá SL thiếu/không chia hết/lệch tổng-vốn-món/ý thứ hai/residual thật chặn rõ", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng vốn lô 300k, bán 450k",
      "Nhập kho 7 pin XS, tổng vốn lô 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng vốn lô 1.800.000đ, đơn giá vốn 160k, bán 300k",
      "Nhập kho 12 pin XS, đơn giá vốn 150k, bán 300k rồi bán cho khách Lan",
      "Nhập kho 12 pin XS, tổng vốn lô 1.800.000đ, bán 300k, thu nợ khách Lan 500k",
      "Nhập kho 12 pin XS, đơn giá vốn abc, bán 300k",
    ]) {
      const r = run26(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    }
  });

  it.each([
    ["Wholesale unit price", "Retail unit price"],
    ["Unit wholesale price", "Unit retail price"],
    ["Supplier unit price", "Customer unit price"],
    ["Purchase unit price", "Selling unit price"],
    ["Wholesale amount", "Retail amount"],
    ["Cost unit price", "Sale unit price"],
    ["Giá mua sỉ", "Giá bán lẻ"],
    ["Cost per unit", "Price per unit"],
  ])("Excel cột giá %s/%s đúng chiều vốn/khách, mapping đủ, không lấy giá cũ thay giá file", (costCol, priceCol) => {
    const gridPair: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    const pv = /wholesale|supplier|dealer|trade|distributor/i.test(costCol)
      ? expectAskThenManual(gridPair, v26Products, costCol, "cost")
      : buildExcelPreview(gridPair, v26Products);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, v26Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Supplier partner", "Đại lý cung cấp", "Vendor partner", "Tổng đại lý cung cấp", "Partner supplier", "Nhà cung cấp đối tác"])(
    "Excel cột NCC %s mapping đối chiếu chưa lưu + info từng dòng, thiếu giá vàng", (nccCol) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "giá đang chờ duyệt", "Tuấn Anh"]], v26Products);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping)).toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
      expect(pv.rows[0].info.join(" ")).toContain("Tuấn Anh");
      expect(pv.rows[0].info.join(" ")).toContain("chưa lưu");
    });
  it.each(["giá đang chờ duyệt", "chờ duyệt giá", "giá chờ xác nhận", "đang chờ xác nhận giá", "pending approval", "price pending approval"])(
    "Excel giá khách %s vàng đúng câu spec, mã mới trống/SKU cũ giữ giá cũ", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing],
         ["Ace 5", "Pin", "PIN-OPACE5", 2, 390000, missing]], v26Products);
      expect(pv.rows.map((r) => r.status), `${missing} :: ${pv.rows.map((r) => r.issues.join(";")).join(" | ")}`)
        .toEqual(["valid", "valid"]);
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      const plan = planExcelImport(pv, v26Products, { updatePrice: true });
      expect(plan[0]?.price).toBe(0);
      expect(plan[1]?.price).toBe(650000);
    });
  it("Excel placeholder rác kèm số/chữ lạ vẫn đỏ; 3 đường Ace/G42/ROG + subset/lệch đỏ", () => {
    const before = JSON.stringify(v26Products);
    for (const bad of ["giá đang chờ duyệt 123", "chờ duyệt abc", "pending approval xyz"]) {
      const pvBad = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], v26Products);
      expect(pvBad.rows[0].status, `${bad} :: ${pvBad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pvBad, v26Products, { updatePrice: true })).toHaveLength(0);
    }
    const d = draft26("Nhập kho 2 pin Oppo OnePlus Ace 5, vốn 390k");
    expect(d.preview).toMatchObject({ sku: "PIN-OPACE5", currentQty: 2, importQty: 2, afterQty: 4, cost: 390000, price: 650000 });
    const pvAsk26 = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Wholesale unit price", "Retail unit price", "Supplier partner"],
       ["Oppo OnePlus Ace 5", "Pin", "PIN-OPACE5", 2, 390000, "giá đang chờ duyệt", "Tuấn Anh"],
       ["Nokia G42", "Pin", "PIN-HMDG42", 2, 180000, "chờ duyệt giá", "Tuấn Anh"],
       ["ROG Phone", "Pin", "PIN-ASUSROG9", 2, 620000, 950000, "Tuấn Anh"],
       ["Oppo Ace 5", "Pin", "PIN-OPACE5", 2, 390000, 650000, "Tuấn Anh"]], v26Products);
    expect(pvAsk26.mappingCore.blocking).toBe(true);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Wholesale unit price", "Retail unit price", "Supplier partner"],
       ["Oppo OnePlus Ace 5", "Pin", "PIN-OPACE5", 2, 390000, "giá đang chờ duyệt", "Tuấn Anh"],
       ["Nokia G42", "Pin", "PIN-HMDG42", 2, 180000, "chờ duyệt giá", "Tuấn Anh"],
       ["ROG Phone", "Pin", "PIN-ASUSROG9", 2, 620000, 950000, "Tuấn Anh"],
       ["Oppo Ace 5", "Pin", "PIN-OPACE5", 2, 390000, 650000, "Tuấn Anh"]], v26Products, { 4: "cost" } as any);
    expect(pv.rows.slice(0, 2).map((r) => r.status)).toEqual(["valid", "valid"]);
    expect(pv.rows.slice(2).map((r) => r.status)).toEqual(["error", "error"]);
    expect(pv.rows[0].info.join(" ")).toContain("đã lấy giá khách hiện tại");
    const plan = planExcelImport(pv, v26Products, { updatePrice: false });
    expect(plan.map((x) => x.sku)).toEqual(["PIN-OPACE5", "PIN-HMDG42"]);
    expect(plan[0]).toMatchObject({ qty: 4, cost: 390000, price: 650000 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "Oppo OnePlus Ace 5", kind: "pin", sku: "PIN-OPACE5", existingId: "v26ace5", importQty: 2, cost: 390000, price: null },
      v26Products);
    expect(form).toMatchObject({ sku: "PIN-OPACE5", currentQty: 2, importQty: 2, afterQty: 4, cost: 390000, price: 650000 });
    const formBad = validateImportRow(
      { name: "ROG Phone", kind: "pin", sku: "PIN-ASUSROG9", existingId: "v26rog9", importQty: 2, cost: 620000, price: 950000 },
      v26Products);
    expect(formBad.checkStatus).toBe("red");
    expect(JSON.stringify(v26Products)).toBe(before);
  });
});

describe("vòng 27: mẹ-con mọi nhóm + tiền lô/đơn giá nhãn mới + Excel Dealer/NCC cung ứng/đợi duyệt + tiền tố/NCC cung ứng", () => {
  const v27Products: Product[] = [
    product({ id: "v27mhxr21", sku: "MH-HMDXR21", name: "XR21", kind: "linh_kien", cost: 520000, price: 820000, qty: 1 }),
    product({ id: "v27opnord4", sku: "OP-OPNORD4", name: "Nord 4", kind: "phu_kien", cost: 40000, price: 100000, qty: 4 }),
    product({ id: "v27clx9b", sku: "CL-HNX9B", name: "X9b", kind: "cuong_luc", cost: 30000, price: 80000, qty: 5 }),
    product({ id: "v27lkneo10", sku: "LK-VOIQOONEO10", name: "iQOO Neo 10", kind: "linh_kien", cost: 200000, price: 350000, qty: 2 }),
    product({ id: "v27pkc65", sku: "PK-RMC65", name: "C65", kind: "phu_kien", cost: 50000, price: 120000, qty: 3 }),
    product({ id: "v27pinxr21", sku: "PIN-HMDXR21", name: "XR21", kind: "pin", cost: 270000, price: 0, qty: 1 }),
    product({ id: "v27xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v27x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  ];
  const v27Ds: StoreDataset = {
    rev: 1, storeId: "v27", storeName: "V27", bank: { bin: "", account: "", name: "" },
    products: v27Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run27 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v27Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft27 = (cmd: string) => {
    const r = run27(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    ["Nhập kho 2 màn hình HMD Nokia XR21, vốn 520k, bán 820k", "MH-HMDXR21"],
    ["Nhập kho 2 màn hình Nokia XR21, vốn 520k, bán 820k", "MH-HMDXR21"],
    ["Nhập kho 5 ốp lưng Oppo OnePlus Nord 4, vốn 40k, bán 100k", "OP-OPNORD4"],
    ["Nhập kho 5 cường lực Huawei Honor X9b, vốn 30k, bán 80k", "CL-HNX9B"],
    ["Nhập kho 2 linh kiện Vivo iQOO Neo 10, vốn 200k, bán 350k", "LK-VOIQOONEO10"],
    ["Nhập kho 3 phụ kiện Oppo Realme C65, vốn 50k, bán 120k", "PK-RMC65"],
    ["Nhập kho 2 pin HMD Nokia XR21, vốn 270k", "PIN-HMDXR21"],
  ])("mẹ-con/series mọi nhóm khớp SKU thật, không gate nhiều ý oan: %s", (cmd, sku) => {
    const d = draft27(cmd);
    expect(d.sku, cmd).toBe(sku);
    expect(d.existingProductId).toBeTruthy();
    expect(d.preview?.sku).toBe(sku);
  });
  it("hỏi/bán/phiếu màn mẹ-con đúng SKU; lệch hãng/subset mọi nhóm không lặng; SALES không lộ vốn/không nhập", () => {
    expect(run27("Giá màn hình HMD Nokia XR21 bao nhiêu").answer).toContain("MH-HMDXR21");
    expect(run27("Bán 1 ốp lưng Oppo OnePlus Nord 4").answer).toContain("OP-OPNORD4");
    const ticket = run27("Tạo phiếu thay màn hình HMD Nokia XR21 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-HMDXR21");
    for (const [cmd, badSku] of [
      ["Nhập kho 2 màn hình Tecno XR21, vốn 520k, bán 820k", "MH-HMDXR21"],
      ["Nhập kho 5 ốp lưng Oppo Nord 4, vốn 40k, bán 100k", "OP-OPNORD4"],
      ["Nhập kho 5 ốp lưng OnePlus Nord, vốn 40k, bán 100k", "OP-OPNORD4"],
      ["Nhập kho 2 màn hình HMD Nokia XR, vốn 520k, bán 820k", "MH-HMDXR21"],
      ["Nhập kho 5 cường lực Huawei X9b, vốn 30k, bán 80k", "CL-HNX9B"],
      ["Nhập kho 2 linh kiện Vivo iQOO Neo, vốn 200k, bán 350k", "LK-VOIQOONEO10"],
    ] as const) {
      const r = run27(cmd);
      expect(r.draft?.type === "import" && r.draft.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    const salesAsk = run27("Giá màn hình HMD Nokia XR21 bao nhiêu", false);
    expect(salesAsk.answer).toContain("MH-HMDXR21");
    expect(salesAsk.answer).not.toContain("520.000");
    expect(run27("Nhập kho 2 màn hình HMD Nokia XR21, vốn 520k, bán 820k", false).ok).toBe(false);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["HMD Nokia XR21", "Linh kiện", "MH-HMDXR21", 2, 520000, 820000],
       ["XR", "Linh kiện", "MH-HMDXR21", 2, 520000, 820000]], v27Products);
    expect(pv.rows.map((r) => r.status)).toEqual(["valid", "error"]);
    const form = validateImportRow(
      { name: "HMD Nokia XR21", kind: "linh_kien", sku: "MH-HMDXR21", existingId: "v27mhxr21", importQty: 2, cost: 520000, price: 820000 },
      v27Products);
    expect(form).toMatchObject({ sku: "MH-HMDXR21", currentQty: 1, importQty: 2, afterQty: 3, cost: 520000, price: 820000 });
  });

  it.each([
    "Nhập kho 12 pin XS, giá lô 1.800.000đ, bán 300k",
    "Nhập kho 12 pin XS, tiền vốn lô 1.800.000 vnđ, bán 300k",
    "Nhập kho 12 pin XS, tổng giá nhập lô 1,8 triệu, bán 300k",
    "Nhập kho 12 pin XS, tổng tiền mua lô 1.800.000 đồng, bán 300k",
    "Nhập kho 12 pin XS, giá nhập lô 1800 nghìn, bán 300k",
    "Nhập kho 12 pin XS, tiền lô 1,800,000đ, bán 300k",
    "Nhập kho 12 pin XS, vốn lô 1.8 triệu, bán 300k",
    "Nhập kho 12 pin XS, đơn giá mua vào 150k, bán 300k",
    "Nhập kho 12 pin XS, đơn giá nhập vào 150k, bán 300k",
    "Nhập kho 12 pin XS, giá mua đơn vị 150.000đ, đơn giá khách hàng 300k",
    "Nhập kho 12 pin XS, giá nhập đơn vị 150.000đ, đơn giá bán hàng 300k",
    "Nhập kho 12 pin XS, đơn giá vốn 150k, giá khách hàng 300k",
  ])("tiền lô/đơn giá nhãn mới đúng vốn 150k giá 300k Bản nháp kho: %s", (cmd) => {
    const before = JSON.stringify(v27Products);
    const d = draft27(cmd);
    expect(d.sku).toBe("PIN-IPXS");
    expect(d.qty).toBe(12);
    expect(d.preview?.cost).toBe(150000);
    expect(d.preview?.price).toBe(300000);
    expect(JSON.stringify(v27Products)).toBe(before);
  });
  it("tiền lô/đơn giá thiếu SL/không chia hết/lệch/ý hai/residual thật vẫn chặn", () => {
    for (const cmd of [
      "Nhập kho pin XS, giá lô 300k, bán 450k",
      "Nhập kho 7 pin XS, giá lô 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, giá lô 1.800.000đ, đơn giá mua vào 160k, bán 300k",
      "Nhập kho 12 pin XS, đơn giá mua vào 150k, bán 300k rồi bán cho khách Lan",
      "Nhập kho 12 pin XS, giá lô 1.800.000đ, bán 300k, thu nợ khách Lan 500k",
      "Nhập kho 12 pin XS, đơn giá mua vào abc, bán 300k",
      "Nhập kho 12 pin XS, đơn giá khách hàng abc, vốn 150k",
    ]) {
      expect(run27(cmd).ok, `${cmd} :: ${run27(cmd).answer}`).toBe(false);
    }
  });

  it.each([
    ["Dealer price", "Customer price"],
    ["Dealer unit price", "Customer unit price"],
    ["Unit dealer price", "Unit customer price"],
    ["Trade price", "Client price"],
    ["Distributor price", "Retail price"],
  ])("Excel cột giá %s/%s đúng vốn 210k giá 450k mapping đủ", (costCol, priceCol) => {
    const gridPair: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    const pv = /wholesale|supplier|dealer|trade|distributor/i.test(costCol)
      ? buildExcelPreview(gridPair, v27Products, { 4: "cost", 5: "price" } as any)
      : buildExcelPreview(gridPair, v27Products);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, v27Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it("Excel cột giá hai hint mơ hồ không tự chọn phía, mapping đối chiếu rõ", () => {
    const gridHint: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Dealer price", "Wholesale retail price"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    const pvAsk = buildExcelPreview(gridHint, v27Products);
    expect(pvAsk.mappingCore.blocking).toBe(true);
    expect(planExcelImport(pvAsk, v27Products, { updatePrice: true })).toEqual([]);
    const pv = buildExcelPreview(gridHint, v27Products, { 4: "cost", 5: "ignore" } as any);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, v27Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 0 });
  });
  it.each(["Đối tác cung ứng", "Đơn vị cung ứng", "Bên cung ứng", "Công ty cung ứng", "Đối tác cung cấp", "Nhà cung ứng"])(
    "Excel cột NCC %s mapping đối chiếu chưa lưu + info từng dòng", (nccCol) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "đang đợi duyệt giá", "Tuấn Anh"]], v27Products);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping)).toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
      expect(pv.rows[0].info.join(" ")).toContain("Tuấn Anh");
      expect(pv.rows[0].info.join(" ")).toContain("chưa lưu");
    });
  it.each(["đang đợi duyệt giá", "đợi phê duyệt giá", "giá đang đợi phê duyệt", "chờ được duyệt giá", "đang chờ phê duyệt giá", "đợi duyệt giá bán"])(
    "Excel giá khách %s vàng đúng câu spec, mã mới trống/SKU cũ giữ giá cũ", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing],
         ["XR21", "Linh kiện", "MH-HMDXR21", 2, 520000, missing]], v27Products);
      expect(pv.rows.map((r) => r.status), `${missing} :: ${pv.rows.map((r) => r.issues.join(";")).join(" | ")}`)
        .toEqual(["valid", "valid"]);
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      const plan = planExcelImport(pv, v27Products, { updatePrice: true });
      expect(plan[0]?.price).toBe(0);
      expect(plan[1]?.price).toBe(820000);
    });
  it("Excel placeholder đợi duyệt rác kèm số/chữ lạ vẫn đỏ plan rỗng", () => {
    for (const bad of ["đang đợi duyệt giá 123", "đợi phê duyệt abc", "chờ duyệt giá xyz"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], v27Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v27Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it.each([
    "Lô hàng mới cập kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng mới cập bến, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng mới cập kho 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô hàng cập bến rồi, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Bổ sung kho đợt này 10 dây X89 cho tiệm, đầu vào 35k, bán ra 65k",
    "Bổ sung hàng chuyến này 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập kho đợt này 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng từ đơn vị cung ứng Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng từ đối tác cung ứng Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy từ bên cung ứng Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của công ty cung ứng Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("tiền tố/NCC cung ứng đúng SKU/SL/tiền, tên NCC không dính tên món: %s", (cmd) => {
    const r = run27(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    expect(r.draft.sku).toBe("PK-X89");
    expect(r.draft.qty).toBe(10);
    expect(r.draft.preview?.cost).toBe(35000);
    expect(r.draft.preview?.price).toBe(65000);
    expect(r.draft.name).not.toContain("Tuấn Anh");
    if (cmd.includes("Tuấn Anh")) {
      expect(r.answer).toContain("Tuấn Anh");
      expect(r.answer).toMatch(/chưa lưu|không tự thêm/);
    }
  });
  it("nợ/ý hai NCC cung ứng vẫn chặn; 3 đường màn HMD cùng SKU/tồn/giá, hủy không đổi dataset", () => {
    expect(run27("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn thiếu tiền đơn vị cung ứng Tuấn Anh").ok).toBe(false);
    expect(run27("Nhập kho 10 dây X89, hàng từ đơn vị cung ứng Tuấn Anh, đầu vào 35k, bán ra 65k rồi bán cho khách Lan").ok).toBe(false);
    const before = JSON.stringify(v27Products);
    const d = draft27("Nhập kho 2 màn hình HMD Nokia XR21, vốn 520k, bán 820k");
    expect(d.preview).toMatchObject({ sku: "MH-HMDXR21", currentQty: 1, importQty: 2, afterQty: 3, cost: 520000, price: 820000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Dealer price", "Customer price", "Đối tác cung ứng"],
       ["HMD Nokia XR21", "Linh kiện", "MH-HMDXR21", 2, 520000, "đang đợi duyệt giá", "Tuấn Anh"]], v27Products, { 4: "cost" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].info.join(" ")).toContain("đã lấy giá khách hiện tại");
    const plan = planExcelImport(pv, v27Products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "MH-HMDXR21", qty: 3, cost: 520000, price: 820000 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "HMD Nokia XR21", kind: "linh_kien", sku: "MH-HMDXR21", existingId: "v27mhxr21", importQty: 2, cost: 520000, price: null },
      v27Products);
    expect(form).toMatchObject({ sku: "MH-HMDXR21", currentQty: 1, importQty: 2, afterQty: 3, cost: 520000, price: 820000 });
    expect(JSON.stringify(v27Products)).toBe(before);
  });
});

describe("vòng 28: tiền lô/đơn giá nhãn kề + Excel Supplier company/giá sắp duyệt + tiền tố lô về kho", () => {
  const v28Products: Product[] = [
    product({ id: "v28xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v28mhxr21", sku: "MH-HMDXR21", name: "XR21", kind: "linh_kien", cost: 520000, price: 820000, qty: 1 }),
    product({ id: "v28x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  ];
  const v28Ds: StoreDataset = {
    rev: 1, storeId: "v28", storeName: "V28", bank: { bin: "", account: "", name: "" },
    products: v28Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run28 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v28Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft28 = (cmd: string) => {
    const r = run28(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    ["Nhập kho 12 pin XS, thành tiền lô 1,800,000, bán 300k", 12],
    ["Nhập kho 10 pin XS, tiền nhập cả lô 1,5 triệu, bán 300k", 10],
    ["Nhập kho 10 pin XS, thành tiền cả lô 1,5 triệu, bán 300k", 10],
    ["Nhập kho 10 pin XS, tiền mua cả lô 1.500.000, bán 300k", 10],
    ["Nhập kho 10 pin XS, giá nhập cả lô 1,5 triệu, bán 300k", 10],
    ["Nhập kho 12 pin XS, tổng thành tiền lô 1,800,000, bán 300k", 12],
    ["Nhập kho 12 pin XS, thành tiền nhập lô 1,8 triệu, bán 300k", 12],
    ["Nhập kho 12 pin XS, giá mua một viên 150k, giá bán một viên 300k", 12],
    ["Nhập kho 12 pin XS, giá mua một cái 150k, giá bán một cái 300k", 12],
    ["Nhập kho 12 pin XS, vốn một cái 150k, bán 300k", 12],
    ["Nhập kho 12 pin XS, vốn một viên 150k, giá khách một viên 300k", 12],
    ["Nhập kho 12 pin XS, gốc một chiếc 150k, bán 300k", 12],
    ["Nhập kho 12 pin XS, đơn giá mua một viên 150k, đơn giá bán một viên 300k", 12],
    ["Nhập kho 12 pin XS, đầu vào một viên 150k, đầu ra một viên 300k", 12],
    ["Nhập kho 12 pin XS, đơn giá nhập kho 150k, đơn giá bán ra 300k", 12],
    ["Nhập kho 12 pin XS, giá nhập kho 150k, giá bán ra 300k", 12],
    ["Nhập kho 12 pin XS, đơn giá nhập kho 150k, đơn giá bán lẻ 300k", 12],
    ["Nhập kho 12 pin XS giá mua một viên 150k giá bán một viên 300k", 12],
  ])("tiền lô/đơn giá nhãn kề đúng vốn-món 150k giá 300k, không nhân đôi: %s", (cmd, qty) => {
    const before = JSON.stringify(v28Products);
    const d = draft28(cmd);
    expect(d.sku, cmd).toBe("PIN-IPXS");
    expect(d.existingProductId).toBeTruthy();
    expect(d.qty).toBe(qty);
    expect(d.preview?.cost).toBe(150000);
    expect(d.preview?.price).toBe(300000);
    expect(JSON.stringify(v28Products)).toBe(before);
  });
  it("tiền lô/đơn giá thiếu SL/không chia hết/lệch/ý hai/residual thật vẫn chặn; SALES không nhập", () => {
    for (const cmd of [
      "Nhập kho pin XS, thành tiền lô 300k, bán 450k",
      "Nhập kho 7 pin XS, thành tiền lô 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, thành tiền lô 1.800.000đ, giá mua một viên 160k, bán 300k",
      "Nhập kho 12 pin XS, giá mua một viên 150k, bán 300k rồi thu nợ khách Lan 500k",
      "Nhập kho 12 pin XS, vốn một cái 150k, bán 300k rồi bán cho khách Lan",
      "Nhập kho 12 pin XS, giá mua một viên abc, bán 300k",
      "Nhập kho 12 pin XS, đơn giá bán ra abc, vốn 150k",
    ]) {
      expect(run28(cmd).ok, `${cmd} :: ${run28(cmd).answer}`).toBe(false);
    }
    const sales = run28("Nhập kho 12 pin XS, thành tiền lô 1.800.000đ, bán 300k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer + sales.warnings.join(" ")).toContain("ADMIN");
  });

  it.each(["Supplier company", "Vendor company", "Supply company", "Doanh nghiệp cung ứng", "Tổ chức cung cấp", "Công ty cung cấp"])(
    "Excel cột NCC %s mapping Nhà cung cấp đối chiếu chưa lưu + info, giá sắp duyệt vàng đúng câu", (nccCol) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "giá sắp duyệt", "Tuấn Anh"]], v28Products);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping)).toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
      expect(pv.rows[0].info.join(" ")).toContain("Tuấn Anh");
      expect(pv.rows[0].info.join(" ")).toContain("chưa lưu");
    });
  it("Excel cột mơ hồ Company/Supplier customer không tự chọn NCC; Supplier price là giá gốc đối chiếu", () => {
    for (const col of ["Company", "Supplier customer"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v28Products);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(JSON.stringify(pv.mapping), col).not.toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
    }
    const pv = expectAskThenManual(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Supplier price"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, 999000]], v28Products, "Supplier price", "ignore");
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(JSON.stringify(pv.mapping)).not.toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
    expect(planExcelImport(pv, v28Products, { updatePrice: false })[0]?.cost).toBe(200000);
  });
  it.each(["giá sắp duyệt", "giá sắp phê duyệt", "chuẩn bị duyệt giá", "giá chuẩn bị phê duyệt", "sắp duyệt", "đang chuẩn bị duyệt giá bán"])(
    "Excel giá khách %s vàng đúng câu spec, mã mới trống/SKU cũ giữ giá cũ", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing],
         ["XR21", "Linh kiện", "MH-HMDXR21", 2, 520000, missing]], v28Products);
      expect(pv.rows.map((r) => r.status), `${missing} :: ${pv.rows.map((r) => r.issues.join(";")).join(" | ")}`)
        .toEqual(["valid", "valid"]);
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      const plan = planExcelImport(pv, v28Products, { updatePrice: true });
      expect(plan[0]?.price).toBe(0);
      expect(plan[1]?.price).toBe(820000);
    });
  it("Excel placeholder sắp/chuẩn bị duyệt rác kèm số/chữ lạ vẫn đỏ plan rỗng", () => {
    for (const bad of ["sắp duyệt 123", "giá sắp duyệt abc", "chuẩn bị phê duyệt xyz"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], v28Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v28Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it.each([
    "Lô mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô hàng mới về, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô hàng mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Cập kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô vừa cập kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô mới về, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô hàng mới về kho 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô mới cập bến, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("tiền tố lô về/cập kho + lấy thêm đúng SKU/SL/tiền, số mã X89 không thành SL: %s", (cmd) => {
    const before = JSON.stringify(v28Products);
    const d = draft28(cmd);
    expect(d.sku, cmd).toBe("PK-X89");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
    expect(JSON.stringify(v28Products)).toBe(before);
  });
  it("nợ/ý hai sau tiền tố lô về kho vẫn chặn; SALES không nhập", () => {
    expect(run28("Lô mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k, còn thiếu tiền nhà cung cấp Tuấn Anh").ok).toBe(false);
    expect(run28("Lô mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k rồi bán cho khách Lan").ok).toBe(false);
    expect(run28("Lô mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
  });
  it("3 đường XS cùng SKU/tồn/vốn, Excel Supplier company + giá sắp duyệt vàng, hủy không đổi dataset", () => {
    const before = JSON.stringify(v28Products);
    const d = draft28("Nhập kho 2 pin XS, giá mua một viên 210k");
    expect(d.preview).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, cost: 210000 });
    expect(d.preview?.warnings ?? []).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Supplier company"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "giá sắp duyệt", "Tuấn Anh"]], v28Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    const plan = planExcelImport(pv, v28Products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "v28xs", importQty: 2, cost: 210000, price: null },
      v28Products);
    expect(form).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, cost: 210000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v28Products)).toBe(before);
  });
});

describe("vòng 29: tiền hàng lô/đơn giá cho khách-khách lẻ + Excel Unit price/Đơn vị phân phối + đợt hàng/NCC phân phối", () => {
  const v29Products: Product[] = [
    product({ id: "v29xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v29mhxr21", sku: "MH-HMDXR21", name: "XR21", kind: "linh_kien", cost: 520000, price: 820000, qty: 1 }),
    product({ id: "v29x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  ];
  const v29Ds: StoreDataset = {
    rev: 1, storeId: "v29", storeName: "V29", bank: { bin: "", account: "", name: "" },
    products: v29Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run29 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v29Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft29 = (cmd: string) => {
    const r = run29(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    ["Nhập kho 12 pin XS, tổng tiền hàng cả lô 1.800.000đ, bán 300k", 12],
    ["Nhập kho 12 pin XS, thành tiền nhập kho cả lô 1,8 triệu, bán 300k", 12],
    ["Nhập kho 10 pin XS, tiền hàng lô 1,5 triệu, bán 300k", 10],
    ["Nhập kho 10 pin XS, tiền hàng cả lô 1,5 triệu, bán 300k", 10],
    ["Nhập kho 12 pin XS, tổng tiền hàng lô 1,8 triệu, bán 300k", 12],
    ["Nhập kho 12 pin XS, thành tiền hàng cả lô 1,8 triệu, bán 300k", 12],
    ["Nhập kho 12 pin XS, tiền nhập kho cả lô 1,8 triệu, bán 300k", 12],
    ["Nhập kho 12 pin XS, giá nhập một viên 150k, giá bán cho khách một viên 300k", 12],
    ["Nhập kho 12 pin XS, vốn cho một viên 150k, bán 300k", 12],
    ["Nhập kho 12 pin XS, vốn cho một cái 150k, giá khách lẻ một cái 300k", 12],
    ["Nhập kho 12 pin XS, giá nhập cho một viên 150k, giá cho khách một viên 300k", 12],
    ["Nhập kho 12 pin XS, đơn giá cho khách 300k, vốn 150k", 12],
    ["Nhập kho 12 pin XS, giá khách lẻ một cái 300k, vốn 150k", 12],
    ["Nhập kho 12 pin XS, giá nhập một viên 150k, bán cho khách một viên 300k", 12],
    ["Nhập kho 12 pin XS, đơn giá khách lẻ một cái 300k, vốn cho một cái 150k", 12],
    ["Nhập kho 12 pin XS, giá khách lẻ 300k, vốn 150k", 12],
  ])("tiền hàng lô/đơn giá cho-khách lẻ đúng vốn-món 150k giá 300k, tổng chia SL không nhân đôi: %s", (cmd, qty) => {
    const before = JSON.stringify(v29Products);
    const d = draft29(cmd);
    expect(d.sku, cmd).toBe("PIN-IPXS");
    expect(d.existingProductId).toBeTruthy();
    expect(d.qty).toBe(qty);
    expect(d.preview?.cost).toBe(150000);
    expect(d.preview?.price).toBe(300000);
    expect(JSON.stringify(v29Products)).toBe(before);
  });
  it("tiền hàng lô/đơn giá cho thiếu SL/không chia hết/lệch/ý hai/residual thật vẫn chặn; SALES không nhập", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền hàng cả lô 300k, bán 450k",
      "Nhập kho 7 pin XS, tiền hàng lô 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền hàng cả lô 1.800.000đ, giá nhập một viên 160k, bán 300k",
      "Nhập kho 12 pin XS, giá nhập một viên 150k, bán 300k rồi thu nợ khách Lan 500k",
      "Nhập kho 12 pin XS, vốn cho một viên 150k, bán 300k rồi bán cho khách Lan",
      "Nhập kho 12 pin XS, giá nhập một viên abc, bán 300k",
      "Nhập kho 12 pin XS, đơn giá cho khách abc, vốn 150k",
      "Nhập kho 12 pin XS, giá khách lẻ một cái abc, vốn 150k",
    ]) {
      expect(run29(cmd).ok, `${cmd} :: ${run29(cmd).answer}`).toBe(false);
    }
    const sales = run29("Nhập kho 12 pin XS, tổng tiền hàng cả lô 1.800.000đ, bán 300k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer + sales.warnings.join(" ")).toContain("ADMIN");
  });

  it.each([
    ["Unit purchase price", "Unit selling price"],
    ["Unit cost price", "Unit retail price"],
    ["Purchase price per unit", "Selling price per unit"],
    ["Unit buying price", "Unit sale price"],
  ])("Excel cột giá %s/%s đúng vốn/giá, unit không thành SL đối chiếu", (costCol, priceCol) => {
    const gridPair: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    const pv = /wholesale|supplier|dealer|trade|distributor|trading/i.test(costCol)
      ? expectAskThenManual(gridPair, v29Products, costCol, "cost")
      : buildExcelPreview(gridPair, v29Products);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, v29Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
    expect(JSON.stringify(pv.mapping)).not.toContain("SL đối chiếu");
    expect(pv.rows[0].issues.join(" ")).not.toContain("hai cột");
  });
  it.each(["Đơn vị phân phối", "Bên phân phối", "Đối tác phân phối", "Công ty phân phối", "Nhà phân phối", "Doanh nghiệp phân phối"])(
    "Excel cột NCC %s mapping Nhà cung cấp đối chiếu chưa lưu + info, giá chờ duyệt vàng đúng câu", (nccCol) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "giá chờ duyệt", "Tuấn Anh"]], v29Products);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping)).toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
      expect(pv.rows[0].info.join(" ")).toContain("Tuấn Anh");
      expect(pv.rows[0].info.join(" ")).toContain("chưa lưu");
    });
  it("Excel cột mơ hồ Company/Đơn vị không tự chọn NCC; cột SL thật vẫn thắng", () => {
    for (const col of ["Company", "Đơn vị"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v29Products);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(JSON.stringify(pv.mapping), col).not.toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
    }
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Units", "SL nhập", "Unit purchase price", "Unit selling price"],
       ["XS", "Pin", "PIN-IPXS", 5, 2, 210000, 450000]], v29Products);
    expect(pv.rows[0].importQty).toBe(2);
    expect(planExcelImport(pv, v29Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
  });

  it.each([
    "Đợt hàng mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đợt này hàng về, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đợt hàng vừa về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Chuyến hàng mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của đơn vị phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của nhà phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của bên phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, lấy từ đối tác phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("tiền tố đợt hàng/NCC phân phối đúng SKU/SL/tiền, NCC ghi nhận chưa lưu, X89 không thành SL: %s", (cmd) => {
    const before = JSON.stringify(v29Products);
    const r = run29(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    expect(r.draft.sku, cmd).toBe("PK-X89");
    expect(r.draft.qty).toBe(10);
    expect(r.draft.preview?.cost).toBe(35000);
    expect(r.draft.preview?.price).toBe(65000);
    if (cmd.includes("Tuấn Anh")) {
      expect(r.answer + r.warnings.join(" ")).toContain("Tuấn Anh");
      expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
    }
    expect(JSON.stringify(v29Products)).toBe(before);
  });
  it("nợ/ý hai đợt hàng-NCC phân phối vẫn chặn; SALES không nhập", () => {
    expect(run29("Đợt hàng mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k, còn thiếu tiền đơn vị phân phối Tuấn Anh").ok).toBe(false);
    expect(run29("Nhập kho 10 dây X89, hàng của đơn vị phân phối Tuấn Anh, đầu vào 35k, bán ra 65k rồi bán cho khách Lan").ok).toBe(false);
    expect(run29("Đợt hàng mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
  });
  it("3 đường XS cùng SKU/tồn/vốn, Excel Unit purchase/selling + Đơn vị phân phối + giá chờ duyệt vàng, hủy không đổi dataset", () => {
    const before = JSON.stringify(v29Products);
    const d = draft29("Nhập kho 2 pin XS, vốn cho một viên 210k");
    expect(d.preview).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, cost: 210000 });
    expect(d.preview?.warnings ?? []).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Unit purchase price", "Unit selling price", "Đơn vị phân phối"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "giá chờ duyệt", "Tuấn Anh"]], v29Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(JSON.stringify(pv.mapping)).not.toContain("SL đối chiếu");
    const plan = planExcelImport(pv, v29Products, { updatePrice: true });
    expect(plan[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 210000, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "v29xs", importQty: 2, cost: 210000, price: null },
      v29Products);
    expect(form).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, cost: 210000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v29Products)).toBe(before);
  });
});

describe("vòng 30: tiền cả đợt/lô hàng/bán lẻ cho khách/cho mỗi + Excel xin giá + đợt nhập/NCC nhập khẩu", () => {
  const v30Products: Product[] = [
    product({ id: "v30xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v30x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v30a5pro", sku: "PIN-OPA5PRO", name: "A5 Pro", kind: "pin", cost: 280000, price: 0, qty: 0 }),
  ];
  const v30Ds: StoreDataset = {
    rev: 1, storeId: "v30", storeName: "V30", bank: { bin: "", account: "", name: "" },
    products: v30Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run30 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v30Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft30 = (cmd: string) => {
    const r = run30(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    ["Nhập kho 12 pin XS, tổng tiền cả đợt nhập 1,8 triệu, bán 300k", 12],
    ["Nhập kho 10 pin XS, tiền hàng cả đợt 1,5 triệu, bán 300k", 10],
    ["Nhập kho 12 pin XS, tổng vốn lô hàng 1.800.000đ, bán 300k", 12],
    ["Nhập kho 12 pin XS, tổng tiền cả đợt hàng 1,8 triệu, bán 300k", 12],
    ["Nhập kho 12 pin XS, tiền cả đợt nhập 1,8 triệu, bán 300k", 12],
    ["Nhập kho 12 pin XS, tổng vốn cả đợt 1,8 triệu, bán 300k", 12],
    ["Nhập kho 12 pin XS, vốn lô hàng 1,8 triệu, bán 300k", 12],
    ["Nhập kho 12 pin XS, thành tiền cả đợt nhập 1,8 triệu, bán 300k", 12],
    ["Nhập kho 12 pin XS, tổng tiền chuyến hàng 1,8 triệu, bán 300k", 12],
    ["Nhập kho 12 pin XS, tiền hàng cả chuyến 1,8 triệu, bán 300k", 12],
    ["Nhập kho 12 pin XS, tổng tiền lần nhập 1,8 triệu, bán 300k", 12],
    ["Nhập kho 12 pin XS, vốn 1,8 triệu cả đợt nhập, bán 300k", 12],
    ["Nhập kho 12 pin XS, giá bán lẻ cho khách 300k, vốn 150k", 12],
    ["Nhập kho 12 pin XS, giá bán lẻ cho khách mỗi viên 300k, vốn 150k", 12],
    ["Nhập kho 12 pin XS, đơn giá bán lẻ cho khách 300k, vốn 150k", 12],
    ["Nhập kho 12 pin XS, giá lẻ cho khách 300k, vốn 150k", 12],
    ["Nhập kho 12 pin XS, bán lẻ cho khách 300k, vốn 150k", 12],
    ["Nhập kho 12 pin XS, giá bán cho khách lẻ 300k, vốn 150k", 12],
    ["Nhập kho 12 pin XS, vốn cho mỗi cái 150k, bán 300k", 12],
    ["Nhập kho 12 pin XS, vốn cho mỗi viên 150k, bán 300k", 12],
    ["Nhập kho 12 pin XS, giá vốn cho mỗi cái 150k, bán 300k", 12],
    ["Nhập kho 12 pin XS, vốn cho từng cái 150k, bán 300k", 12],
    ["Nhập kho 12 pin XS, đầu vào cho mỗi cái 150k, bán ra 300k", 12],
    ["Nhập kho 12 pin XS, gốc cho mỗi món 150k, bán 300k", 12],
  ])("tiền đợt/lô/bán lẻ cho khách/cho mỗi đúng vốn-món 150k giá 300k, tổng chia SL không nhân đôi: %s", (cmd, qty) => {
    const before = JSON.stringify(v30Products);
    const d = draft30(cmd);
    expect(d.sku, cmd).toBe("PIN-IPXS");
    expect(d.existingProductId).toBeTruthy();
    expect(d.qty).toBe(qty);
    expect(d.preview?.cost).toBe(150000);
    expect(d.preview?.price).toBe(300000);
    expect(JSON.stringify(v30Products)).toBe(before);
  });
  it("tiền đợt/lô thiếu SL/không chia hết/lệch/ý hai/residual thật vẫn chặn; SALES không nhập", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền cả đợt nhập 300k, bán 450k",
      "Nhập kho 7 pin XS, tiền hàng cả đợt 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền cả đợt nhập 1,8 triệu, vốn cho mỗi cái 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn cho mỗi cái 150k, bán 300k rồi thu nợ khách Lan 500k",
      "Nhập kho 12 pin XS, giá bán lẻ cho khách 300k, vốn 150k rồi bán cho khách Lan",
      "Nhập kho 12 pin XS, giá bán lẻ cho khách abc, vốn 150k",
      "Nhập kho 12 pin XS, vốn cho mỗi cái abc, bán 300k",
    ]) {
      expect(run30(cmd).ok, `${cmd} :: ${run30(cmd).answer}`).toBe(false);
    }
    const sales = run30("Nhập kho 12 pin XS, tổng tiền cả đợt nhập 1,8 triệu, bán 300k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer + sales.warnings.join(" ")).toContain("ADMIN");
  });

  it.each(["đang xin giá", "xin giá", "đang hỏi giá", "chờ xin giá", "xin báo giá",
    "đang xin báo giá", "chờ xin báo giá", "hỏi giá", "đang chờ xin giá"])(
    "Excel giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống, SKU cũ giữ giá", (missing) => {
      const pvNew = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v30Products);
      expect(pvNew.rows[0].status, `${missing} :: ${pvNew.rows[0].issues.join(";")}`).toBe("valid");
      expect(pvNew.rows[0].checkStatus).toBe("yellow");
      expect(pvNew.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pvNew, v30Products, { updatePrice: true })[0]?.price).toBe(0);
      const pvOld = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Dây X89", "Phụ kiện", "PK-X89", 2, 35000, missing]], v30Products);
      expect(pvOld.rows[0].status, `${missing} :: ${pvOld.rows[0].issues.join(";")}`).toBe("valid");
      expect(planExcelImport(pvOld, v30Products, { updatePrice: false })[0]?.price).toBe(65000);
    });
  it("Excel rác xin giá kèm số/chữ lạ vẫn đỏ, plan rỗng; chặn duy nhất giữ nguyên", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const row of [
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "đang xin giá 123"],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "xin giá abc"],
      ["", "Pin", "PIN-IPXS", 2, 210000, 450000],
      ["XS", "Pin", "", 2, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", 0, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", -2, 210000, 450000],
      ["Pin 16", "Pin", "PIN-IP16", 2, "", 450000],
    ]) {
      const pv = buildExcelPreview([head, row], v30Products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(pv.rows[0].checkStatus).toBe("red");
      expect(planExcelImport(pv, v30Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it.each([
    "Đợt nhập mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đợt nhập vừa về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng đợt này mới về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng đợt này về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đợt này mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Chuyến nhập mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của bên nhập khẩu Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của bên phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của bên cung cấp Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của bên bán sỉ Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của đơn vị nhập khẩu Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X89, hàng của nhà nhập khẩu Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("tiền tố đợt nhập/hàng đợt này/NCC bên nhập khẩu đúng SKU/SL/tiền, NCC ghi nhận chưa lưu không dính món: %s", (cmd) => {
    const before = JSON.stringify(v30Products);
    const r = run30(cmd);
    const d = draft30(cmd);
    expect(d.sku, cmd).toBe("PK-X89");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
    if (cmd.includes("Tuấn Anh")) {
      expect(r.answer + r.warnings.join(" ")).toContain("Tuấn Anh");
      expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
      expect(r.answer).not.toContain("nhập khẩu Tuấn Anh — Robot chỉ ghi nhận tên anh cung cấp: nhập khẩu");
    }
    expect(JSON.stringify(v30Products)).toBe(before);
  });
  it("nợ/ý hai đợt nhập-NCC nhập khẩu vẫn chặn; SALES không nhập", () => {
    expect(run30("Nhập kho 10 dây X89 đầu vào 35k bán ra 65k, còn thiếu tiền bên nhập khẩu Tuấn Anh").ok).toBe(false);
    expect(run30("Đợt nhập mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k rồi bán cho khách Lan").ok).toBe(false);
    expect(run30("Hàng đợt này mới về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k, còn nợ nhà nhập khẩu Tuấn Anh").ok).toBe(false);
    expect(run30("Đợt nhập mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
  });
  it("3 đường A5 Pro cùng SKU, Excel đang xin giá vàng, hủy không đổi dataset", () => {
    const before = JSON.stringify(v30Products);
    const d = draft30("Nhập kho 2 pin Oppo A5 Pro, vốn cho mỗi viên 280k");
    expect(d.preview).toMatchObject({ sku: "PIN-OPA5PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 280000 });
    expect(d.preview?.warnings ?? []).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Qty issued", "Qty received", "Purchase unit price", "Selling unit price", "Đơn vị nhập khẩu"],
       ["Oppo A5 Pro", "Pin", "PIN-OPA5PRO", 5, 2, 280000, "đang xin giá", "Tuấn Anh"]], v30Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, v30Products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPA5PRO", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "Oppo A5 Pro", kind: "pin", sku: "PIN-OPA5PRO", existingId: "v30a5pro", importQty: 2, cost: 280000, price: null },
      v30Products);
    expect(form).toMatchObject({ sku: "PIN-OPA5PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 280000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v30Products)).toBe(before);
  });
});

describe("vòng 31: tiền lô này/chuyến nhập + bán cho khách lẻ + Excel Importer/chờ bên bán + đợt hàng này/hàng chuyến này", () => {
  const v31Products: Product[] = [
    product({ id: "v31xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v31x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v31a5pro", sku: "PIN-OPA5PRO", name: "A5 Pro", kind: "pin", cost: 280000, price: 0, qty: 0 }),
  ];
  const v31Ds: StoreDataset = {
    rev: 1, storeId: "v31", storeName: "V31", bank: { bin: "", account: "", name: "" },
    products: v31Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run31 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v31Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft31 = (cmd: string) => {
    const r = run31(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    "Nhập kho 12 pin XS, tổng tiền lô này 1,8 triệu, bán 300k",
    "Nhập kho 12 pin XS, tổng tiền cả lô này 1,8 triệu, bán 300k",
    "Nhập kho 12 pin XS, tổng tiền lô hàng này 1,8 triệu, bán 300k",
    "Nhập kho 12 pin XS, vốn cả chuyến nhập 1,8 triệu, bán 300k",
    "Nhập kho 12 pin XS, vốn chuyến nhập này 1,8 triệu, bán 300k",
    "Nhập kho 12 pin XS, tổng tiền chuyến này 1,8 triệu, bán 300k",
    "Nhập kho 12 pin XS, tổng tiền hàng chuyến này 1,8 triệu, bán 300k",
    "Nhập kho 12 pin XS, vốn cả lô này 1,8 triệu, bán 300k",
    "Nhập kho 12 pin XS, tiền đợt hàng này 1,8 triệu, bán 300k",
    "Nhập kho 12 pin XS, vốn 1,8 triệu cả chuyến nhập, bán 300k",
    "Nhập kho 12 pin XS, bán cho khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, bán cho khách 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá lẻ bán cho khách 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá lẻ bán cho khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá lẻ bán cho khách 300k, vốn 150k",
    "Nhập kho 12 pin XS, bán ra cho khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, bán ra cho khách 300k, vốn 150k",
    "Nhập kho 12 pin XS, bán lẻ cho khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán lẻ cho khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, đầu vào cho mỗi viên 150k, bán ra cho khách lẻ 300k",
  ])("tiền lô này/chuyến nhập/bán cho khách lẻ đúng vốn-món 150k giá 300k, không nhân đôi: %s", (cmd) => {
    const before = JSON.stringify(v31Products);
    const d = draft31(cmd);
    expect(d.sku, cmd).toBe("PIN-IPXS");
    expect(d.existingProductId).toBeTruthy();
    expect(d.qty).toBe(12);
    expect(d.preview?.cost).toBe(150000);
    expect(d.preview?.price).toBe(300000);
    expect(JSON.stringify(v31Products)).toBe(before);
  });
  it.each([
    "Nhập kho 10 dây X89, đầu vào cho mỗi sợi 35k, bán ra cho khách lẻ 65k",
    "Nhập kho 10 dây X89, đầu vào cho từng sợi 35k, bán cho khách lẻ 65k",
    "Nhập kho 10 dây X89, đầu vào cho mỗi dây 35k, giá lẻ bán cho khách 65k",
    "Nhập kho 10 dây X89, vốn cho mỗi sợi 35k, bán ra cho mỗi sợi 65k",
  ])("đầu vào cho mỗi sợi-đơn vị đúng vốn/giá dây: %s", (cmd) => {
    const d = draft31(cmd);
    expect(d.sku, cmd).toBe("PK-X89");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
  });
  it("tiền lô này/chuyến nhập thiếu SL/không chia hết/lệch/ý hai/residual thật vẫn chặn; SALES không nhập", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền lô này 300k, bán 450k",
      "Nhập kho 7 pin XS, vốn cả chuyến nhập 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền lô này 1,8 triệu, vốn cho mỗi viên 160k, bán 300k",
      "Nhập kho 12 pin XS, bán cho khách lẻ 300k, vốn 150k rồi thu nợ khách Lan 500k",
      "Nhập kho 12 pin XS, bán cho khách lẻ 300k, vốn 150k rồi bán cho khách Lan",
      "Nhập kho 12 pin XS, giá lẻ bán cho khách abc, vốn 150k",
      "Nhập kho 12 pin XS, bán cho khách lẻ abc, vốn 150k",
      "Nhập kho 10 dây X89, đầu vào cho mỗi sợi abc, bán ra cho khách lẻ 65k",
    ]) {
      expect(run31(cmd).ok, `${cmd} :: ${run31(cmd).answer}`).toBe(false);
    }
    const sales = run31("Nhập kho 12 pin XS, tổng tiền lô này 1,8 triệu, bán cho khách lẻ 300k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer + sales.warnings.join(" ")).toContain("ADMIN");
  });

  it.each(["Importer name", "Importer company", "Vendor name", "Supplier name",
    "Distributor name", "Wholesaler name", "Dealer name", "Importing company"])(
    "Excel cột NCC %s mapping Nhà cung cấp đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ bên bán báo giá", "Tuấn Anh"]], v31Products);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].checkStatus).toBe("yellow");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping)).toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
      expect(pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    });
  it.each(["chờ bên bán báo giá", "đang chờ bên bán báo giá", "chờ nhà bán báo giá",
    "chờ người bán báo giá", "chờ bên cung cấp báo giá", "chờ nhà cung cấp báo giá",
    "chờ bên phân phối báo giá", "đợi bên bán báo giá"])(
    "Excel giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống, SKU cũ giữ giá", (missing) => {
      const pvNew = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v31Products);
      expect(pvNew.rows[0].status, `${missing} :: ${pvNew.rows[0].issues.join(";")}`).toBe("valid");
      expect(pvNew.rows[0].checkStatus).toBe("yellow");
      expect(pvNew.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pvNew, v31Products, { updatePrice: true })[0]?.price).toBe(0);
      const pvOld = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Dây X89", "Phụ kiện", "PK-X89", 2, 35000, missing]], v31Products);
      expect(pvOld.rows[0].status, `${missing} :: ${pvOld.rows[0].issues.join(";")}`).toBe("valid");
      expect(planExcelImport(pvOld, v31Products, { updatePrice: false })[0]?.price).toBe(65000);
    });
  it("Excel rác chờ bên bán báo giá kèm số/chữ lạ vẫn đỏ, plan rỗng; chặn duy nhất giữ nguyên", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Importer name"];
    for (const row of [
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ bên bán báo giá 123", "Tuấn Anh"],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ bên bán báo giá abc", "Tuấn Anh"],
      ["", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"],
      ["XS", "Pin", "", 2, 210000, 450000, "Tuấn Anh"],
      ["XS", "Pin", "PIN-IPXS", 0, 210000, 450000, "Tuấn Anh"],
      ["XS", "Pin", "PIN-IPXS", -2, 210000, 450000, "Tuấn Anh"],
      ["Pin 16", "Pin", "PIN-IP16", 2, "", 450000, "Tuấn Anh"],
    ]) {
      const pv = buildExcelPreview([head, row], v31Products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(pv.rows[0].checkStatus).toBe("red");
      expect(planExcelImport(pv, v31Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it.each([
    "Đợt hàng này mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng chuyến này mới về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Chuyến hàng này mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lần hàng này mới về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng lần này mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô hàng này mới về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Hàng lô này mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đợt này hàng mới về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đợt hàng này về kho, lấy thêm 10 dây X89, đầu vào cho mỗi sợi 35k, bán ra cho khách lẻ 65k",
  ])("tiền tố đợt hàng này/hàng chuyến này đúng SKU/SL/tiền, X89 không thành SL: %s", (cmd) => {
    const before = JSON.stringify(v31Products);
    const d = draft31(cmd);
    expect(d.sku, cmd).toBe("PK-X89");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
    expect(JSON.stringify(v31Products)).toBe(before);
  });
  it("nợ/ý hai tiền tố đợt hàng này vẫn chặn; SALES không nhập", () => {
    expect(run31("Đợt hàng này mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k, còn nợ nhà phân phối Tuấn Anh").ok).toBe(false);
    expect(run31("Hàng chuyến này mới về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k rồi bán cho khách Lan").ok).toBe(false);
    expect(run31("Đợt hàng này mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
  });
  it("3 đường A5 Pro cùng SKU, Excel Importer name + chờ bên bán báo giá vàng, hủy không đổi dataset", () => {
    const before = JSON.stringify(v31Products);
    const d = draft31("Nhập kho 2 pin Oppo A5 Pro, vốn cho mỗi viên 280k");
    expect(d.preview).toMatchObject({ sku: "PIN-OPA5PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 280000 });
    expect(d.preview?.warnings ?? []).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Importer name"],
       ["Oppo A5 Pro", "Pin", "PIN-OPA5PRO", 2, 280000, "chờ bên bán báo giá", "Tuấn Anh"]], v31Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping)).toContain("Importer name");
    const plan = planExcelImport(pv, v31Products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPA5PRO", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "Oppo A5 Pro", kind: "pin", sku: "PIN-OPA5PRO", existingId: "v31a5pro", importQty: 2, cost: 280000, price: null },
      v31Products);
    expect(form).toMatchObject({ sku: "PIN-OPA5PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 280000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v31Products)).toBe(before);
  });
});

describe("vòng 32: (đơn) giá cho khách lẻ (+mỗi/từng/một+đơn vị) + Excel Importer company/đợi bên bán báo giá", () => {
  const v32Products: Product[] = [
    product({ id: "v32xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v32x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v32a5pro", sku: "PIN-OPA5PRO", name: "A5 Pro", kind: "pin", cost: 280000, price: 0, qty: 0 }),
  ];
  const v32Ds: StoreDataset = {
    rev: 1, storeId: "v32", storeName: "V32", bank: { bin: "", account: "", name: "" },
    products: v32Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run32 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v32Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft32 = (cmd: string) => {
    const r = run32(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    "Nhập kho 12 pin XS, giá cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cho khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá cho khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cho khách lẻ từng viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cho khách lẻ một viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá cho khách lẻ từng cái 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá cho khách lẻ một cái 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cho khách lẻ cho mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá lẻ cho khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá lẻ cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, vốn từng viên 150k, giá cho khách lẻ từng viên 300k",
    "Nhập kho 12 pin XS, tổng tiền lô hàng này 1,8 triệu, giá cho khách lẻ 300k",
    "Nhập kho 12 pin XS, tiền lô hàng này 1,8 triệu, đơn giá cho khách lẻ mỗi viên 300k",
  ])("(đơn) giá cho khách lẻ đúng vốn-món 150k giá khách 300k, không nhân đôi: %s", (cmd) => {
    const before = JSON.stringify(v32Products);
    const d = draft32(cmd);
    expect(d.sku, cmd).toBe("PIN-IPXS");
    expect(d.existingProductId).toBeTruthy();
    expect(d.qty).toBe(12);
    expect(d.preview?.cost).toBe(150000);
    expect(d.preview?.price).toBe(300000);
    expect(JSON.stringify(v32Products)).toBe(before);
  });
  it.each([
    "Nhập kho 10 dây X89, đầu vào từng sợi 35k, giá cho khách lẻ mỗi sợi 65k",
    "Nhập kho 10 dây X89, đầu vào từng sợi 35k, đơn giá cho khách lẻ từng sợi 65k",
    "Nhập kho 10 dây X89, vốn 35k, giá cho khách lẻ một sợi 65k",
  ])("giá cho khách lẻ + đơn vị dây đúng vốn/giá: %s", (cmd) => {
    const d = draft32(cmd);
    expect(d.sku, cmd).toBe("PK-X89");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
  });
  it("ý hai thật/thiếu SL/không chia hết/lệch/residual thật vẫn chặn; SALES không nhập", () => {
    for (const cmd of [
      "Nhập kho 12 pin XS, vốn 150k, bán cho khách Lan",
      "Nhập kho 12 pin XS, giá cho khách lẻ abc, vốn 150k",
      "Nhập kho 12 pin XS, đơn giá cho khách lẻ abc, vốn 150k",
      "Nhập kho 12 pin XS, giá cho khách lẻ mỗi viên abc, vốn 150k",
      "Nhập kho pin XS, tiền lô hàng này 300k, giá cho khách lẻ 450k",
      "Nhập kho 7 pin XS, vốn chuyến hàng này 1.000.000đ, giá cho khách lẻ 300k",
      "Nhập kho 12 pin XS, tiền lô hàng này 1,8 triệu, vốn từng viên 160k, giá cho khách lẻ 300k",
      "Nhập kho 12 pin XS, giá cho khách lẻ 300k, vốn 150k rồi thu nợ khách Lan 500k",
    ]) {
      expect(run32(cmd).ok, `${cmd} :: ${run32(cmd).answer}`).toBe(false);
    }
    const sales = run32("Nhập kho 12 pin XS, giá cho khách lẻ mỗi viên 300k, vốn 150k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer + sales.warnings.join(" ")).toContain("ADMIN");
  });
  it.each(["Importer company", "Importing company", "Wholesaler name"])(
    "Excel cột NCC %s mapping đối chiếu chưa lưu, đợi bên bán báo giá vàng đúng câu", (nccCol) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "đợi bên bán báo giá", "Tuấn Anh"]], v32Products);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].checkStatus).toBe("yellow");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping)).toContain(nccCol);
      expect(JSON.stringify(pv.mapping)).toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
      expect(planExcelImport(pv, v32Products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it("3 đường A5 Pro cùng SKU, Excel Importer company + đợi bên bán báo giá vàng, hủy không đổi dataset", () => {
    const before = JSON.stringify(v32Products);
    const d = draft32("Nhập kho 2 pin Oppo A5 Pro, vốn 280k, giá cho khách lẻ 510k");
    expect(d.preview).toMatchObject({ sku: "PIN-OPA5PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 280000, price: 510000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Importer company"],
       ["Oppo A5 Pro", "Pin", "PIN-OPA5PRO", 2, 280000, "đợi bên bán báo giá", "Tuấn Anh"]], v32Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, v32Products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPA5PRO", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "Oppo A5 Pro", kind: "pin", sku: "PIN-OPA5PRO", existingId: "v32a5pro", importQty: 2, cost: 280000, price: null },
      v32Products);
    expect(form).toMatchObject({ sku: "PIN-OPA5PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 280000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v32Products)).toBe(before);
  });
});

describe("vòng 33: giá tới/đến tay khách/người mua + Excel Import company + tiền tố lô này hàng mới cập kho", () => {
  const v33Products: Product[] = [
    product({ id: "v33xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v33x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v33a5pro", sku: "PIN-OPA5PRO", name: "A5 Pro", kind: "pin", cost: 280000, price: 0, qty: 0 }),
  ];
  const v33Ds: StoreDataset = {
    rev: 1, storeId: "v33", storeName: "V33", bank: { bin: "", account: "", name: "" },
    products: v33Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run33 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v33Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft33 = (cmd: string) => {
    const r = run33(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    "Nhập kho 12 pin XS, giá tới tay khách 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá tới tay khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá tới tay khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá tới tay khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá tới tay khách lẻ từng viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá tới tay khách một viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá tới tay khách lẻ cho mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá tới tay người mua 300k, vốn 150k",
    "Nhập kho 12 pin XS, tới tay người mua mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá đến tay khách 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá đến tay khách lẻ từng viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá đến tay người mua 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá lẻ tới tay khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, tổng tiền lô hàng này 1,8 triệu, giá tới tay khách lẻ 300k",
  ])("giá tới/đến tay đúng vốn-món 150k giá khách 300k, không nhân đôi: %s", (cmd) => {
    const before = JSON.stringify(v33Products);
    const d = draft33(cmd);
    expect(d.sku, cmd).toBe("PIN-IPXS");
    expect(d.existingProductId).toBeTruthy();
    expect(d.qty).toBe(12);
    expect(d.preview?.cost).toBe(150000);
    expect(d.preview?.price).toBe(300000);
    expect(JSON.stringify(v33Products)).toBe(before);
  });
  it.each([
    "Nhập kho 10 dây X89, đầu vào từng sợi 35k, giá tới tay khách lẻ mỗi sợi 65k",
    "Nhập kho 10 dây X89, vốn 35k, giá đến tay người mua từng sợi 65k",
    "Nhập kho 10 dây X89, vốn 35k, tới tay khách một sợi 65k",
  ])("giá tới/đến tay + đơn vị dây đúng vốn/giá, X89 không thành SL: %s", (cmd) => {
    const d = draft33(cmd);
    expect(d.sku, cmd).toBe("PK-X89");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
  });
  it("ý hai thật/thiếu SL/không chia hết/lệch/residual thật vẫn chặn; SALES không nhập", () => {
    for (const cmd of [
      "Nhập kho 12 pin XS, vốn 150k, bán cho khách Lan",
      "Nhập kho 12 pin XS, giá tới tay khách lẻ abc, vốn 150k",
      "Nhập kho 12 pin XS, giá tới tay người mua abc, vốn 150k",
      "Nhập kho 12 pin XS, giá đến tay khách lẻ mỗi viên abc, vốn 150k",
      "Nhập kho pin XS, tiền lô hàng này 300k, giá tới tay khách lẻ 450k",
      "Nhập kho 7 pin XS, vốn chuyến hàng này 1.000.000đ, giá tới tay khách lẻ 300k",
      "Nhập kho 12 pin XS, tiền lô hàng này 1,8 triệu, vốn từng viên 160k, giá tới tay khách lẻ 300k",
      "Nhập kho 12 pin XS, giá tới tay khách lẻ 300k, vốn 150k rồi thu nợ khách Lan 500k",
    ]) {
      expect(run33(cmd).ok, `${cmd} :: ${run33(cmd).answer}`).toBe(false);
    }
    const sales = run33("Nhập kho 12 pin XS, giá tới tay khách lẻ mỗi viên 300k, vốn 150k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer + sales.warnings.join(" ")).toContain("ADMIN");
  });
  it.each(["Import company", "Import firm", "Import corp", "Importing company", "Importing firm"])(
    "Excel cột NCC %s mapping đối chiếu chưa lưu, chờ nhà bán báo giá vàng đúng câu", (nccCol) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ nhà bán báo giá", "Tuấn Anh"]], v33Products);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].checkStatus).toBe("yellow");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping)).toContain(nccCol);
      expect(JSON.stringify(pv.mapping)).toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
      expect(pv.rows[0].info.join(" ")).toContain("chưa lưu");
      expect(planExcelImport(pv, v33Products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it("Excel Import price vẫn giá gốc; cột Import/Company mơ hồ không tự chọn làm NCC", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Import price", "Giá khách", "Import company"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v33Products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(JSON.stringify(pv.mapping)).toContain("Import price");
    expect(JSON.stringify(pv.mapping)).toContain("Giá gốc");
    expect(planExcelImport(pv, v33Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    for (const amb of ["Import", "Company"]) {
      const pvAmb = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", amb],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "Tuấn Anh"]], v33Products);
      expect(JSON.stringify(pvAmb.mapping), amb).not.toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
    }
  });
  it.each([
    "Lô này hàng mới cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đợt này hàng mới cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Chuyến này hàng mới cập kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Lô này hàng mới về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Đợt này hàng mới về kho, lấy thêm 10 dây X89, đầu vào 35k, bán ra 65k",
    "Chuyến này hàng mới về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k",
  ])("tiền tố lô/đợt/chuyến này hàng mới cập/về kho đúng SKU/SL/tiền, X89 không thành SL: %s", (cmd) => {
    const d = draft33(cmd);
    expect(d.sku, cmd).toBe("PK-X89");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
  });
  it("nợ/ý thứ hai sau tiền tố vẫn chặn; SALES tiền tố chặn ADMIN", () => {
    for (const cmd of [
      "Lô này hàng mới cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k, còn thiếu tiền nhà cung cấp Tuấn Anh",
      "Lô này hàng mới cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k rồi thu nợ khách Lan 500k",
      "Đợt này hàng mới về kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k rồi bán 1 pin XS",
    ]) {
      expect(run33(cmd).ok, `${cmd} :: ${run33(cmd).answer}`).toBe(false);
    }
    const sales = run33("Lô này hàng mới cập kho, nhập thêm 10 dây X89, đầu vào 35k, bán ra 65k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer + sales.warnings.join(" ")).toContain("ADMIN");
  });
  it("3 đường A5 Pro cùng SKU, Excel Import company + chờ nhà bán báo giá vàng, hủy không đổi dataset", () => {
    const before = JSON.stringify(v33Products);
    const d = draft33("Nhập kho 2 pin Oppo A5 Pro, vốn 280k, giá tới tay khách lẻ 510k");
    expect(d.preview).toMatchObject({ sku: "PIN-OPA5PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 280000, price: 510000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Import company"],
       ["Oppo A5 Pro", "Pin", "PIN-OPA5PRO", 2, 280000, "chờ nhà bán báo giá", "Tuấn Anh"]], v33Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, v33Products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPA5PRO", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "Oppo A5 Pro", kind: "pin", sku: "PIN-OPA5PRO", existingId: "v33a5pro", importQty: 2, cost: 280000, price: null },
      v33Products);
    expect(form).toMatchObject({ sku: "PIN-OPA5PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 280000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v33Products)).toBe(before);
  });
});

describe("vòng 34: giá cuối/chốt/niêm yết/khách lẻ trả/tới tay người dùng cuối + Excel Trading/Import vendor + placeholder công ty nhập khẩu", () => {
  const v34Products: Product[] = [
    product({ id: "v34xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v34x89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v34reno15", sku: "PIN-OPRENO15", name: "Reno 15", kind: "pin", cost: 350000, price: 0, qty: 0 }),
  ];
  const v34Ds: StoreDataset = {
    rev: 1, storeId: "v34", storeName: "V34", bank: { bin: "", account: "", name: "" },
    products: v34Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run34 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v34Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft34 = (cmd: string) => {
    const r = run34(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    "Nhập kho 12 pin XS, giá đến tay người dùng cuối mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá tới tay người dùng cuối từng viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá tới tay người mua lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá tới tay khách mua lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá đến tay khách mua lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cuối cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cuối cùng cho khách lẻ từng viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá chốt cho khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá chốt khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, khách lẻ trả mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, tiền khách lẻ phải trả mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, khách mua lẻ trả từng viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, người mua lẻ phải trả mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá cuối cho khách lẻ mỗi viên 300k",
  ])("nhãn giá khách họ cuối/chốt/niêm yết/trả/tới tay người dùng cuối đúng vốn-món 150k giá 300k, không nhân đôi: %s", (cmd) => {
    const before = JSON.stringify(v34Products);
    const d = draft34(cmd);
    expect(d.sku, cmd).toBe("PIN-IPXS");
    expect(d.existingProductId).toBeTruthy();
    expect(d.qty).toBe(12);
    expect(d.preview?.cost).toBe(150000);
    expect(d.preview?.price).toBe(300000);
    expect(JSON.stringify(v34Products)).toBe(before);
  });
  it.each([
    "Nhập kho 10 dây X89, vốn từng sợi 35k, giá cuối cho khách lẻ mỗi sợi 65k",
    "Nhập kho 10 dây X89, vốn 35k, khách lẻ trả mỗi sợi 65k",
    "Nhập kho 10 dây X89, vốn 35k, giá niêm yết khách lẻ từng sợi 65k",
  ])("nhãn giá cuối/trả/niêm yết + đơn vị dây đúng vốn/giá, X89 không thành SL: %s", (cmd) => {
    const d = draft34(cmd);
    expect(d.sku, cmd).toBe("PK-X89");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
  });
  it("thiếu SL/không chia hết/lệch/ý hai/residual thật vẫn chặn; SALES không nhập", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá cuối cho khách lẻ 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, giá chốt cho khách lẻ 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, giá niêm yết khách lẻ 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá cuối cho khách lẻ abc",
      "Nhập kho 12 pin XS, vốn 150k, khách lẻ trả mỗi viên abc",
      "Nhập kho 12 pin XS, vốn 150k, giá đến tay người dùng cuối abc",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá cuối cho khách lẻ 300k rồi thu nợ khách Lan 500k",
      "Nhập kho 12 pin XS, vốn 150k, bán cho khách Lan",
    ]) {
      expect(run34(cmd).ok, `${cmd} :: ${run34(cmd).answer}`).toBe(false);
    }
    const sales = run34("Nhập kho 12 pin XS, giá cuối cho khách lẻ mỗi viên 300k, vốn 150k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer + sales.warnings.join(" ")).toContain("ADMIN");
  });
  it.each(["Trading company", "Trading firm", "Trading supplier", "Trade company",
    "Import vendor", "Import supplier", "Import distributor", "Importing vendor"])(
    "Excel cột NCC %s mapping đối chiếu chưa lưu, chờ công ty nhập khẩu báo giá vàng đúng câu", (nccCol) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ công ty nhập khẩu báo giá", "Tuấn Anh"]], v34Products);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].checkStatus).toBe("yellow");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping)).toContain(nccCol);
      expect(JSON.stringify(pv.mapping)).toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
      expect(pv.rows[0].info.join(" ")).toContain("chưa lưu");
      expect(planExcelImport(pv, v34Products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it("Excel Import/Trading price vẫn giá gốc; cột Import/Trading/Company mơ hồ không tự chọn làm NCC", () => {
    for (const costCol of ["Import price", "Trading price"]) {
      const grid34: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, "Giá khách", "Trading company"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]];
      const pv = costCol === "Trading price"
        ? expectAskThenManual(grid34, v34Products, costCol, "cost")
        : buildExcelPreview(grid34, v34Products);
      expect(pv.rows[0].status, `${costCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(JSON.stringify(pv.mapping)).toContain(costCol);
      expect(JSON.stringify(pv.mapping)).toContain("Giá gốc");
      expect(planExcelImport(pv, v34Products, { updatePrice: true })[0])
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    for (const amb of ["Import", "Trading", "Company"]) {
      const pvAmb = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", amb],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "Tuấn Anh"]], v34Products);
      expect(JSON.stringify(pvAmb.mapping), amb).not.toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
    }
  });
  it.each([
    "chờ công ty nhập khẩu báo giá",
    "công ty phân phối chưa báo giá",
    "chờ đơn vị cung cấp báo giá",
    "đơn vị nhập khẩu chưa báo giá",
    "bên phân phối chưa báo giá",
    "chờ công ty cung ứng báo giá",
    "doanh nghiệp nhập khẩu đang báo giá",
    "tổ chức phân phối chưa báo giá",
  ])("giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v34Products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, v34Products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("placeholder công ty nhập khẩu SKU cũ giữ giá cũ, không bịa giá", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Dây X89", "Phụ kiện", "PK-X89", 2, 35000, "chờ công ty nhập khẩu báo giá"]], v34Products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(planExcelImport(pv, v34Products, { updatePrice: false })[0])
      .toMatchObject({ sku: "PK-X89", qty: 12, price: 65000 });
  });
  it("rác placeholder kèm số/chữ lạ vẫn đỏ, plan rỗng", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const bad of ["chờ công ty nhập khẩu báo giá 123", "công ty phân phối chưa báo giá abc"]) {
      const pv = buildExcelPreview([head, ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], v34Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(pv.rows[0].checkStatus).toBe("red");
      expect(planExcelImport(pv, v34Products, { updatePrice: true })).toHaveLength(0);
    }
  });
  it("3 đường Reno 15 giá cuối cho khách lẻ, Excel Trading company + chờ công ty nhập khẩu vàng, hủy không đổi dataset", () => {
    const before = JSON.stringify(v34Products);
    const d = draft34("Nhập kho 2 pin Oppo Reno 15, vốn 350k, giá cuối cho khách lẻ mỗi viên 630k");
    expect(d.preview).toMatchObject({ sku: "PIN-OPRENO15", currentQty: 0, importQty: 2, afterQty: 2, cost: 350000, price: 630000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Trading company"],
       ["Oppo Reno 15", "Pin", "PIN-OPRENO15", 2, 350000, "chờ công ty nhập khẩu báo giá", "Tuấn Anh"]], v34Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping)).toContain("Trading company");
    const plan = planExcelImport(pv, v34Products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO15", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "Oppo Reno 15", kind: "pin", sku: "PIN-OPRENO15", existingId: "v34reno15", importQty: 2, cost: 350000, price: null },
      v34Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO15", currentQty: 0, importQty: 2, afterQty: 2, cost: 350000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v34Products)).toBe(before);
  });
});

describe("vòng 35: giá sau cùng/cố định/bán chốt/niêm yết bán lẻ/khách lẻ thanh toán/đến người mua cuối + Excel Purchase/Selling each", () => {
  const v35Products: Product[] = [
    product({ id: "v35xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v35x90", sku: "PK-X90", name: "Dây X90", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v35reno16", sku: "PIN-OPRENO16", name: "Reno 16", kind: "pin", cost: 360000, price: 0, qty: 0 }),
  ];
  const v35Ds: StoreDataset = {
    rev: 1, storeId: "v35", storeName: "V35", bank: { bin: "", account: "", name: "" },
    products: v35Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run35 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v35Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft35 = (cmd: string) => {
    const r = run35(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    "Nhập kho 12 pin XS, giá sau cùng cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cố định cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán chốt cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết bán lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết bán lẻ cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, khách lẻ thanh toán mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá đến người mua cuối mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá tới người mua cuối từng viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá sau cùng khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán sau cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán cố định cho khách lẻ 300k, vốn 150k",
    "Nhập kho 12 pin XS, vốn 150k, giá sau cùng mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn từng viên 150k, khách hàng lẻ thanh toán từng viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, người mua cuối thanh toán mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá đến tay người mua cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá sau cùng cho khách lẻ mỗi viên 300k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, khách lẻ thanh toán mỗi viên 300k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá đến người mua cuối mỗi viên 300k",
  ])("nhãn giá khách họ sau cùng/cố định/bán chốt/niêm yết bán lẻ/thanh toán/đến người mua cuối đúng vốn-món 150k giá 300k, không nhân đôi: %s", (cmd) => {
    const before = JSON.stringify(v35Products);
    const d = draft35(cmd);
    expect(d.sku, cmd).toBe("PIN-IPXS");
    expect(d.existingProductId).toBeTruthy();
    expect(d.qty).toBe(12);
    expect(d.preview?.cost).toBe(150000);
    expect(d.preview?.price).toBe(300000);
    expect(JSON.stringify(v35Products)).toBe(before);
  });
  it.each([
    "Nhập kho 10 dây X90, vốn từng sợi 35k, giá sau cùng cho khách lẻ từng sợi 65k",
    "Nhập kho 10 dây X90, vốn 35k, khách lẻ thanh toán mỗi sợi 65k",
    "Nhập kho 10 dây X90, vốn 35k, giá niêm yết bán lẻ từng sợi 65k",
  ])("nhãn giá sau cùng/thanh toán/niêm yết bán lẻ + đơn vị dây đúng vốn/giá, X90 không thành SL: %s", (cmd) => {
    const d = draft35(cmd);
    expect(d.sku, cmd).toBe("PK-X90");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
  });
  it("thiếu SL/không chia hết/lệch/ý hai/residual thật vẫn chặn; SALES không nhập", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá sau cùng cho khách lẻ 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, giá cố định cho khách lẻ 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, giá bán chốt cho khách lẻ 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá sau cùng cho khách lẻ abc",
      "Nhập kho 12 pin XS, vốn 150k, khách lẻ thanh toán mỗi viên abc",
      "Nhập kho 12 pin XS, vốn 150k, giá đến người mua cuối abc",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá sau cùng cho khách lẻ 300k rồi thu nợ khách Lan 500k",
      "Nhập kho 12 pin XS, vốn 150k, bán cho khách Lan",
    ]) {
      expect(run35(cmd).ok, `${cmd} :: ${run35(cmd).answer}`).toBe(false);
    }
    const sales = run35("Nhập kho 12 pin XS, giá sau cùng cho khách lẻ mỗi viên 300k, vốn 150k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer + sales.warnings.join(" ")).toContain("ADMIN");
  });
  it.each([
    ["Purchase each", "Selling each"],
    ["Purchase per piece", "Selling per piece"],
    ["Purchase per unit", "Retail per unit"],
    ["Cost each", "Retail each"],
    ["Cost per piece", "Retail per piece"],
    ["Buying each", "Sell each"],
    ["Supplier each", "Customer each"],
    ["Wholesale per piece", "Customer per piece"],
  ])("Excel cột giá %s/%s đúng vốn/giá, mapping đủ, Cập nhật giá áp 210k/450k không giữ vốn cũ", (costCol, priceCol) => {
    const gridPair: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    const pv = /wholesale|supplier|dealer|trade|distributor|trading/i.test(costCol)
      ? expectAskThenManual(gridPair, v35Products, costCol, "cost")
      : buildExcelPreview(gridPair, v35Products);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
    expect(planExcelImport(pv, v35Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(planExcelImport(pv, v35Products, { updatePrice: false })[0])
      .toMatchObject({ qty: 2, cost: 200000, price: 0 });
  });
  it("Excel cột SL thật Purchase qty vẫn là SL, Purchase/Selling each vẫn là giá", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Purchase qty", "Purchase each", "Selling each"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v35Products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(planExcelImport(pv, v35Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
  });
  it("Excel cột Each/Per piece trần + Purchase retail each mơ hồ không tự chọn phía", () => {
    for (const amb of ["Each", "Per piece", "Purchase retail each"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", amb],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, 999000]], v35Products);
      expect(pv.rows[0].status, `${amb} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mappingCore.blocking, amb).toBe(true);
      expect(planExcelImport(pv, v35Products, { updatePrice: true }), amb).toEqual([]);
    }
    const pvAmb = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Purchase retail each"],
       ["XS", "Pin", "PIN-IPXS", 2, 999000]], v35Products);
    expect(pvAmb.mappingCore.blocking).toBe(true);
    expect(planExcelImport(pvAmb, v35Products, { updatePrice: true })).toEqual([]);
  });
  it("3 đường Reno 16 giá sau cùng cho khách lẻ, Excel Purchase/Selling each + Trade vendor + chờ doanh nghiệp phân phối vàng, hủy không đổi dataset", () => {
    const before = JSON.stringify(v35Products);
    const d = draft35("Nhập kho 2 pin Oppo Reno 16, vốn 360k, giá sau cùng cho khách lẻ mỗi viên 650k");
    expect(d.preview).toMatchObject({ sku: "PIN-OPRENO16", currentQty: 0, importQty: 2, afterQty: 2, cost: 360000, price: 650000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL thực nhận", "SL dự kiến nhận", "Purchase each", "Selling each", "Trade vendor"],
       ["Oppo Reno 16", "Pin", "PIN-OPRENO16", 2, 5, 360000, "chờ doanh nghiệp phân phối báo giá", "Tuấn Anh"]], v35Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping)).toContain("Purchase each");
    expect(JSON.stringify(pv.mapping)).toContain("Trade vendor");
    const plan = planExcelImport(pv, v35Products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO16", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "Oppo Reno 16", kind: "pin", sku: "PIN-OPRENO16", existingId: "v35reno16", importQty: 2, cost: 360000, price: null },
      v35Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO16", currentQty: 0, importQty: 2, afterQty: 2, cost: 360000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v35Products)).toBe(before);
  });
});

describe("vòng 36: giá chốt cuối/khách lẻ trả tiền/cố định bán lẻ + Excel đại lý/hãng/nhà sản xuất chưa báo giá", () => {
  const v36Products: Product[] = [
    product({ id: "v36xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 450000, qty: 0 }),
    product({ id: "v36x90", sku: "PK-X90", name: "Dây X90", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v36reno16", sku: "PIN-OPRENO16", name: "Reno 16", kind: "pin", cost: 360000, price: 650000, qty: 0 }),
  ];
  const v36Ds: StoreDataset = {
    rev: 1, storeId: "v36", storeName: "V36", bank: { bin: "", account: "", name: "" },
    products: v36Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run36 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v36Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft36 = (cmd: string) => {
    const r = run36(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    "Nhập kho 12 pin XS, giá chốt cuối cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, khách lẻ trả tiền mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cố định bán lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá chốt cuối cùng cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá chốt sau cùng từng viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá chốt cuối khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán chốt cuối mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, khách lẻ phải trả tiền mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, người mua cuối trả tiền từng viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, khách mua lẻ thanh toán tiền mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, khách hàng lẻ trả tiền mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cố định bán lẻ cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cuối bán lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cuối cùng bán lẻ từng viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá sau cùng bán lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá chốt bán lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá chốt cuối bán lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá chốt cuối cho khách lẻ mỗi viên 300k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, khách lẻ trả tiền mỗi viên 300k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá cố định bán lẻ mỗi viên 300k",
  ])("nhãn giá chốt cuối/trả tiền/cố định bán lẻ đúng vốn-món 150k giá 300k, không nhân đôi: %s", (cmd) => {
    const before = JSON.stringify(v36Products);
    const d = draft36(cmd);
    expect(d.sku, cmd).toBe("PIN-IPXS");
    expect(d.existingProductId).toBeTruthy();
    expect(d.qty).toBe(12);
    expect(d.preview?.cost).toBe(150000);
    expect(d.preview?.price).toBe(300000);
    expect(JSON.stringify(v36Products)).toBe(before);
  });
  it.each([
    "Nhập kho 10 dây X90, vốn từng sợi 35k, giá chốt cuối cho khách lẻ từng sợi 65k",
    "Nhập kho 10 dây X90, vốn 35k, khách lẻ trả tiền mỗi sợi 65k",
    "Nhập kho 10 dây X90, vốn 35k, giá cố định bán lẻ từng sợi 65k",
  ])("nhãn giá chốt cuối/trả tiền/cố định bán lẻ + đơn vị dây đúng vốn/giá: %s", (cmd) => {
    const d = draft36(cmd);
    expect(d.sku, cmd).toBe("PK-X90");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
  });
  it("thiếu SL/không chia hết/lệch/ý hai/residual thật vẫn chặn; SALES không nhập", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá chốt cuối cho khách lẻ 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, giá cố định bán lẻ 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, khách lẻ trả tiền mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá chốt cuối cho khách lẻ abc",
      "Nhập kho 12 pin XS, vốn 150k, khách lẻ trả tiền mỗi viên abc",
      "Nhập kho 12 pin XS, vốn 150k, giá cố định bán lẻ abc",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá chốt cuối cho khách lẻ 300k rồi thu nợ khách Lan 500k",
    ]) {
      expect(run36(cmd).ok, `${cmd} :: ${run36(cmd).answer}`).toBe(false);
    }
    const sales = run36("Nhập kho 12 pin XS, giá chốt cuối cho khách lẻ mỗi viên 300k, vốn 150k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer + sales.warnings.join(" ")).toContain("ADMIN");
  });
  it.each([
    "đại lý phân phối chưa báo giá", "hãng chưa báo giá", "đại lý chưa báo giá",
    "tổng đại lý phân phối chưa báo giá", "nhà sản xuất chưa báo giá",
    "nhà sản xuất chờ báo giá", "hãng sản xuất chưa báo giá",
    "đại lý phân phối đang báo giá", "chờ đại lý phân phối báo giá", "chờ hãng báo giá",
  ])("Excel giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v36Products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, v36Products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("Excel placeholder đại lý/hãng SKU cũ giữ giá cũ; rác kèm số/chữ lạ đỏ plan rỗng", () => {
    for (const missing of ["đại lý phân phối chưa báo giá", "hãng chưa báo giá"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], v36Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(planExcelImport(pv, v36Products, { updatePrice: true })[0]?.price, missing).toBe(450000);
      expect(planExcelImport(pv, v36Products, { updatePrice: false })[0]?.price, missing).toBe(450000);
    }
    for (const bad of ["đại lý phân phối chưa báo giá 123", "hãng chưa báo giá abc"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v36Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(pv.rows[0].checkStatus).toBe("red");
      expect(planExcelImport(pv, v36Products, { updatePrice: true })).toEqual([]);
    }
  });
  it("3 đường Reno 16 giá chốt cuối, Excel Cost/Retail each + Trade supplier + đại lý phân phối chưa báo giá giữ giá cũ, hủy không đổi dataset", () => {
    const before = JSON.stringify(v36Products);
    const d = draft36("Nhập kho 2 pin Oppo Reno 16, vốn 360k, giá chốt cuối cho khách lẻ mỗi viên 650k");
    expect(d.preview).toMatchObject({ sku: "PIN-OPRENO16", currentQty: 0, importQty: 2, afterQty: 2, cost: 360000, price: 650000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Cost each", "Retail each", "Trade supplier", "Import company"],
       ["Oppo Reno 16", "Pin", "PIN-OPRENO16", 2, 360000, "đại lý phân phối chưa báo giá", "Tuấn Anh", "Minh Phát"]], v36Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].info.join(" ")).toContain("đã lấy giá khách hiện tại trong kho");
    expect(JSON.stringify(pv.mapping)).toContain("Cost each");
    expect(JSON.stringify(pv.mapping)).toContain("Retail each");
    expect(JSON.stringify(pv.mapping)).toContain("Trade supplier");
    expect(JSON.stringify(pv.mapping)).toContain("Import company");
    const plan = planExcelImport(pv, v36Products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO16", qty: 2, price: 650000 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "Oppo Reno 16", kind: "pin", sku: "PIN-OPRENO16", existingId: "v36reno16", importQty: 2, cost: 360000, price: null },
      v36Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO16", currentQty: 0, importQty: 2, afterQty: 2, cost: 360000, price: 650000 });
    expect(JSON.stringify(v36Products)).toBe(before);
  });
});

describe("vòng 37: cố định/niêm yết/chốt + cuối cùng/sau cùng, Excel wholesale/distribution NCC, NCC nhà sản xuất, nhãn Ngày làm việc/toàn năm", () => {
  const v37Products: Product[] = [
    product({ id: "v37xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v37x92", sku: "PK-X92", name: "Dây X92", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v37reno18", sku: "PIN-OPRENO18", name: "Reno 18", kind: "pin", cost: 380000, price: 0, qty: 0 }),
  ];
  const v37Ds: StoreDataset = {
    rev: 1, storeId: "v37", storeName: "V37", bank: { bin: "", account: "", name: "" },
    products: v37Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run37 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v37Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft37 = (cmd: string) => {
    const r = run37(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };

  it.each([
    "Nhập kho 12 pin XS, giá cố định cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết cuối cùng cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cố định sau cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết sau cùng cho người mua lẻ từng viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cố định bán lẻ cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết bán lẻ sau cùng cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá cố định cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá niêm yết sau cùng từng viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán cố định cuối cùng cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán niêm yết cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cố định cuối mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết cuối cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá cố định cuối cùng mỗi viên 300k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá niêm yết cuối cùng cho khách lẻ mỗi viên 300k",
  ])("nhãn giá cố định/niêm yết + cuối cùng/sau cùng đúng SKU/SL/vốn/giá, không thiếu giá oan: %s", (cmd) => {
    const before = JSON.stringify(v37Products);
    const d = draft37(cmd);
    expect(d.sku, cmd).toBe("PIN-IPXS");
    expect(d.qty).toBe(12);
    expect(d.preview?.cost).toBe(150000);
    expect(d.preview?.price).toBe(300000);
    expect(JSON.stringify(v37Products)).toBe(before);
  });
  it.each([
    "Nhập kho 10 dây X92, vốn từng sợi 35k, giá cố định cuối cùng từng sợi 65k",
    "Nhập kho 10 dây X92, vốn 35k, giá niêm yết cuối cùng cho khách lẻ mỗi sợi 65k",
    "Nhập kho 10 dây X92, vốn 35k, giá cố định sau cùng bán lẻ mỗi sợi 65k",
  ])("nhãn giá cố định/niêm yết cuối cùng dây đúng vốn/giá: %s", (cmd) => {
    const d = draft37(cmd);
    expect(d.sku, cmd).toBe("PK-X92");
    expect(d.qty).toBe(10);
    expect(d.preview?.cost).toBe(35000);
    expect(d.preview?.price).toBe(65000);
  });
  it("thiếu SL/không chia hết/lệch/residual/ý hai vẫn chặn; SALES không nhập", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá cố định cuối cùng 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, giá niêm yết cuối cùng cho khách lẻ 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, giá cố định cuối cùng mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá cố định cuối cùng mỗi viên abc",
      "Nhập kho 12 pin XS, vốn 150k, giá niêm yết cuối cùng cho khách lẻ abc",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá cố định cuối cùng mỗi viên 300k rồi thu nợ khách Lan 500k",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá niêm yết cuối cùng cho khách lẻ mỗi viên 300k rồi bán 1 pin XS",
    ]) {
      expect(run37(cmd).ok, `${cmd} :: ${run37(cmd).answer}`).toBe(false);
    }
    const sales = run37("Nhập kho 12 pin XS, giá cố định cuối cùng mỗi viên 300k, vốn 150k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer + sales.warnings.join(" ")).toContain("ADMIN");
  });
  it.each([
    "Wholesale supplier", "Distribution company", "Wholesale company",
    "Wholesale distributor", "Distribution supplier", "Wholesale vendor",
    "Distribution partner", "Wholesale firm", "Distribution distributor",
  ])("Excel cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng đúng câu", (nccCol) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ nhà bán báo giá", "Tuấn Anh"]], v37Products);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping)).toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
    expect(planExcelImport(pv, v37Products, { updatePrice: true })[0])
      .toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 210000, price: 0 });
  });
  it("Excel Wholesale/Distribution price là Giá gốc; Wholesale/Distribution/Company trần mơ hồ không tự chọn NCC/giá", () => {
    for (const costCol of ["Wholesale price", "Distribution price", "Wholesale unit price", "Distribution unit price"]) {
      const pv = expectAskThenManual(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, "Retail price"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v37Products, costCol, "cost");
      expect(pv.rows[0].status, `${costCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(JSON.stringify(pv.mapping), costCol).toContain(`"field":"Giá gốc","header":"${costCol}"`);
      expect(planExcelImport(pv, v37Products, { updatePrice: true })[0], costCol)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    for (const amb of ["Wholesale", "Distribution", "Company"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", amb],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v37Products);
      expect(pv.rows[0].status, `${amb} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mappingCore.blocking, amb).toBe(true);
      expect(planExcelImport(pv, v37Products, { updatePrice: true }), amb).toEqual([]);
    }
  });
  it.each([
    "Nhập kho 10 dây X92, lấy từ nhà sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, lấy từ hãng sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, hàng của nhà chế tạo Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, do hãng chế tạo Tuấn Anh giao, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, hàng lấy từ nhà sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, lay tu nha san xuat Tuan Anh, dau vao 35k, ban ra 65k",
  ])("NCC nhà/hãng sản xuất/chế tạo ghi đúng tên chưa lưu, không dính món: %s", (cmd) => {
    const before = JSON.stringify(v37Products);
    const r = run37(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.type === "import" ? r.draft.sku : "").toBe("PK-X92");
    expect(r.answer).toContain(cmd.includes("Tuan Anh") ? "Tuan Anh" : "Tuấn Anh");
    expect(r.answer).toMatch(/chưa lưu/);
    expect(r.draft?.type === "import" ? r.draft.preview?.cost : null).toBe(35000);
    expect(r.draft?.type === "import" ? r.draft.preview?.price : null).toBe(65000);
    expect(JSON.stringify(v37Products)).toBe(before);
  });
  it("nợ nhà sản xuất/hãng chế tạo + ý hai chặn; SALES không nhập", () => {
    for (const cmd of [
      "Nhập kho 10 dây X92 đầu vào 35k bán ra 65k, còn thiếu tiền nhà sản xuất Tuấn Anh",
      "Nhập kho 10 dây X92 đầu vào 35k bán ra 65k, nợ hãng chế tạo Tuấn Anh",
      "Nhập kho 10 dây X92, lấy từ nhà sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k rồi thu nợ khách Lan 500k",
    ]) {
      expect(run37(cmd).ok, `${cmd} :: ${run37(cmd).answer}`).toBe(false);
    }
    expect(run37("Nhập kho 10 dây X92, lấy từ nhà sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
  });
  it("nhãn cũ hết ở UI: Sổ quỹ Ngày làm việc/Tiền vào két, Robot (toàn năm), đầu vào cả năm vẫn hiểu", () => {
    const cashbook = readFileSync("app/(tabs)/cashbook.tsx", "utf8");
    const robot = readFileSync("features/ai-bot/robot-intent.ts", "utf8");
    expect(cashbook).not.toContain("Ngày gốc:");
    expect(cashbook).toContain("Ngày làm việc:");
    expect(cashbook).toContain("Ngày tiền vào két:");
    expect(robot).not.toContain("(cả năm)");
    expect(robot).not.toContain(", cả năm)");
    expect(robot).toContain("(toàn năm)");
    expect(robot).toContain("Sổ quỹ tiền vào két");
    for (const cmd of ["doanh thu cả năm", "doanh thu toàn năm", "doanh thu năm 2026"]) {
      const r = parseRobotCommand(cmd, { dataset: v37Ds, isAdmin: true, period: { year: 2026, month: "all" } });
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
      expect(r.answer, cmd).toContain("toàn năm");
      expect(r.answer, cmd).not.toContain("cả năm");
      expect(r.answer, cmd).toContain("doanh thu theo tháng làm việc");
    }
    const sales = parseRobotCommand("doanh thu cả năm", { dataset: v37Ds, isAdmin: false, period: { year: 2026, month: "all" } });
    expect(sales.answer).not.toContain("lời ròng");
  });
  it("3 đường Reno 18 giá cố định cuối cùng, Excel Wholesale supplier + Distribution company vàng, form thiếu giá vàng, hủy không đổi dataset", () => {
    const before = JSON.stringify(v37Products);
    const d = draft37("Nhập kho 2 pin Oppo Reno 18, vốn 380k, giá cố định cuối cùng mỗi viên 680k");
    expect(d.preview).toMatchObject({ sku: "PIN-OPRENO18", currentQty: 0, importQty: 2, afterQty: 2, cost: 380000, price: 680000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Wholesale price", "Giá khách", "Wholesale supplier", "Distribution company"],
       ["Oppo Reno 18", "Pin", "PIN-OPRENO18", 2, 380000, "đại lý chính thức chưa báo giá", "Tuấn Anh", "Minh Phát"]], v37Products, { 4: "cost" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping)).toContain("Wholesale supplier");
    expect(JSON.stringify(pv.mapping)).toContain("Distribution company");
    expect(JSON.stringify(pv.mapping).match(/Nhà cung cấp \(đối chiếu, chưa lưu\)/g)).toHaveLength(2);
    const plan = planExcelImport(pv, v37Products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO18", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "Oppo Reno 18", kind: "pin", sku: "PIN-OPRENO18", existingId: "v37reno18", importQty: 2, cost: 380000, price: null },
      v37Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO18", currentQty: 0, importQty: 2, afterQty: 2, cost: 380000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v37Products)).toBe(before);
  });
});

// Vòng 38: checker 37 NO-GO 2 họ — nhãn giá mọi thứ tự bán lẻ ×
// cố định/niêm yết/chốt × cuối cùng/sau cùng (+ cho khách lẻ/mỗi
// đơn vị), Excel Purchase unit/Selling unit họ vai + unit.
describe("vòng 38: nhãn giá hoán vị + Excel vai unit", () => {
  const v38Products: Product[] = [
    product({ id: "v38xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v38x92", sku: "PK-X92", name: "Dây X92", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v38reno19", sku: "PIN-OPRENO19", name: "Reno 19", kind: "pin", cost: 390000, price: 0, qty: 0 }),
  ];
  const v38Ds: StoreDataset = {
    rev: 1, storeId: "v38", storeName: "V38", bank: { bin: "", account: "", name: "" },
    products: v38Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run38 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v38Ds, isAdmin: admin, period: { year: 2026, month: 12 } });
  const draft38 = (cmd: string) => {
    const r = run38(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).not.toContain("Tổng giỏ");
    if (r.draft?.type !== "import") throw new Error(`${cmd} :: ${r.answer}`);
    return r.draft;
  };
  const permCases: string[] = [];
  for (const b of ["cố định", "niêm yết", "chốt"]) {
    for (const f of ["cuối cùng", "sau cùng"]) {
      for (const blocks of [
        ["bán lẻ", b, f], ["bán lẻ", f, b], [b, "bán lẻ", f],
        [b, f, "bán lẻ"], [f, "bán lẻ", b], [f, b, "bán lẻ"],
      ]) permCases.push(`Nhập kho 12 pin XS, giá ${blocks.join(" ")} mỗi viên 300k, vốn 150k`);
    }
  }
  it.each(permCases)("hoán vị bán lẻ × tính chất × cuối/sau đúng 300k/150k: %s", (cmd) => {
    const before = JSON.stringify(v38Products);
    const d = draft38(cmd);
    expect(d.sku, cmd).toBe("PIN-IPXS");
    expect(d.preview, cmd).toMatchObject({ importQty: 12, cost: 150000, price: 300000 });
    expect(JSON.stringify(v38Products)).toBe(before);
  });
  it.each([
    "Nhập kho 12 pin XS, giá bán lẻ cố định mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cố định bán lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán lẻ cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cuối cùng bán lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cuối cùng cố định mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá sau cùng niêm yết mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cuối chốt mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán lẻ cố định cuối cùng cho khách lẻ mỗi đơn vị 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cuối cùng cố định cho khách lẻ từng đơn vị 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá sau cùng niêm yết bán lẻ mỗi đơn vị 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán lẻ sau cùng chốt một đơn vị 300k, vốn 150k",
    "Nhập kho 12 pin XS, gia ban le co dinh cuoi cung moi vien 300k, von 150k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá bán lẻ cố định cuối cùng mỗi viên 300k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá cuối cùng cố định mỗi viên 300k",
    "Nhập kho 10 dây X92, vốn từng sợi 35k, giá bán lẻ cố định cuối cùng từng sợi 65k",
  ])("tập con/cho khách lẻ/mỗi đơn vị/tổng lô đúng vốn-món/giá: %s", (cmd) => {
    const d = draft38(cmd);
    const isDay = cmd.includes("dây");
    expect(d.sku, cmd).toBe(isDay ? "PK-X92" : "PIN-IPXS");
    expect(d.preview, cmd).toMatchObject(isDay
      ? { importQty: 10, cost: 35000, price: 65000 }
      : { importQty: 12, cost: 150000, price: 300000 });
  });
  it("thiếu SL/không chia hết/lệch/residual/ý hai/SALES vẫn chặn", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá bán lẻ cố định cuối cùng 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, giá bán lẻ cố định cuối cùng mỗi viên 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, giá cuối cùng cố định mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá bán lẻ cố định cuối cùng abc",
      "Nhập kho 12 pin XS, vốn 150k, giá sau cùng niêm yết mỗi viên 300k rồi thu nợ khách Lan 500k",
    ]) expect(run38(cmd).ok, `${cmd} :: ${run38(cmd).answer}`).toBe(false);
    expect(run38("Nhập kho 12 pin XS, giá bán lẻ cố định cuối cùng mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });
  it.each([
    ["Purchase unit", "Selling unit"],
    ["Cost unit", "Retail unit"],
    ["Unit purchase", "Unit selling"],
    ["Unit cost", "Unit retail"],
    ["Supplier unit", "Customer unit"],
    ["Wholesale unit", "Retail unit"],
    ["Buying unit", "Sale unit"],
    ["Import unit", "Client unit"],
  ])("Excel cột %s/%s đúng Giá gốc/Giá khách, mapping đủ", (costCol, priceCol) => {
    const gridPair: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    const pv = /wholesale|supplier|dealer|trade|distributor|trading|import|buying/i.test(costCol)
      ? buildExcelPreview(gridPair, v38Products, { 4: "cost", 5: "price" } as any)
      : buildExcelPreview(gridPair, v38Products);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping)).toContain(`"field":"Giá gốc","header":"${costCol}"`);
    expect(JSON.stringify(pv.mapping)).toContain(`"field":"Giá khách","header":"${priceCol}"`);
    expect(planExcelImport(pv, v38Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
  });
  it("Excel Unit trần không tự chọn, SL thật Purchase units/unit qty giữ SL, mơ hồ không chọn", () => {
    const bare = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Unit"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, 999]], v38Products);
    expect(bare.rows[0].status, bare.rows[0].issues.join(";")).toBe("valid");
    expect(bare.mappingCore.blocking).toBe(true);
    expect(planExcelImport(bare, v38Products, { updatePrice: true })).toEqual([]);
    for (const qtyCol of ["Purchase units", "Purchase unit qty", "Selling units"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", qtyCol, "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v38Products);
      expect(pv.rows[0].status, `${qtyCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, qtyCol).toBe(2);
      expect(planExcelImport(pv, v38Products, { updatePrice: true })[0], qtyCol)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    const amb = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Purchase retail unit"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, 999]], v38Products);
    expect(amb.rows[0].status, amb.rows[0].issues.join(";")).toBe("valid");
    expect(amb.mappingCore.blocking).toBe(true);
    expect(planExcelImport(amb, v38Products, { updatePrice: true })).toEqual([]);
  });
  it("Excel chỉ Purchase unit thiếu giá khách vàng đúng câu, mã cũ giữ trống", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Purchase unit"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000]], v38Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, v38Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 0 });
  });
  it("3 đường Reno 19 bán lẻ cố định cuối cùng/Purchase-Selling unit/form, hủy không đổi dataset", () => {
    const before = JSON.stringify(v38Products);
    const d = draft38("Nhập kho 2 pin Oppo Reno 19, vốn 390k, giá bán lẻ cố định cuối cùng mỗi viên 700k");
    expect(d.preview).toMatchObject({ sku: "PIN-OPRENO19", currentQty: 0, importQty: 2, afterQty: 2, cost: 390000, price: 700000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Purchase unit", "Selling unit", "Distributing supplier"],
       ["Oppo Reno 19", "Pin", "PIN-OPRENO19", 2, 390000, "nhà bán sỉ chưa báo giá", "Tuấn Anh"]], v38Products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping)).toContain("Distributing supplier");
    const plan = planExcelImport(pv, v38Products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO19", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow(
      { name: "Oppo Reno 19", kind: "pin", sku: "PIN-OPRENO19", existingId: "v38reno19", importQty: 2, cost: 390000, price: null },
      v38Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO19", currentQty: 0, importQty: 2, afterQty: 2, cost: 390000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v38Products)).toBe(before);
  });
});

// Vòng 38 bổ sung (file anh gửi CODE-PROMPT-SapXep-Tab-LinhKien):
// sắp xếp tự động tab Linh kiện — nhóm → đời model → loại hàng,
// viết tắt/SKU, substring đối kháng, thêm/sửa/Excel/tải lại.
describe("vòng 38: sắp xếp tab Linh kiện", () => {
  const lk = (id: string, sku: string, name: string, kind: Product["kind"] = "pin", extra: Partial<Product> = {}) =>
    product({ id, sku, name, kind, qty: 2, cost: 150000, price: 300000, ...extra });
  const sortedSkus = (items: Product[]) => sortLinhKienInPlace(items.slice()).map((p) => p.sku);

  it("toàn đời pin 7 Plus→17 Pro Max→Galaxy→Reno 11→đa model, xáo trộn đầu vào", () => {
    const models: Array<[string, string]> = [
      ["PIN-IP7PLUS", "7 Plus"], ["PIN-IP8PLUS", "8 plus"], ["PIN-IPX", "X"],
      ["PIN-IPXS", "XS"], ["PIN-IPXSM", "XSM"], ["PIN-IPXR", "XR"],
      ["PIN-IP11", "11"], ["PIN-IP11P", "11 Pro"], ["PIN-IP11PRM", "11 prm"],
      ["PIN-IP12", "12"], ["PIN-IP12P", "12 Pro"], ["PIN-IP12PRM", "12 prm"],
      ["PIN-IP13", "13"], ["PIN-IP13P", "13 Pro"], ["PIN-IP13PM", "13 prm"],
      ["PIN-IP14", "14"], ["PIN-IP14PLUS", "14 Plus"], ["PIN-IP14P", "14 Pro"],
      ["PIN-IP14PM", "14 Pro Max"], ["PIN-IP15", "15"], ["PIN-IP15PLUS", "15 Plus"],
      ["PIN-IP15P", "15 Pro"], ["PIN-IP15PM", "15 Pro Max"], ["PIN-IP16", "16"],
      ["PIN-IP16PLUS", "16 Plus"], ["PIN-IP16P", "16 Pro"], ["PIN-IP16PM", "16 Pro Max"],
      ["PIN-IP17", "17"], ["PIN-IP17P", "17 Pro"], ["PIN-IP17PM", "17 Pro Max"],
      ["PIN-SSS22", "Galaxy S22"], ["PIN-SSS23", "Galaxy S23"],
      ["PIN-SSS23ULTRA", "Galaxy S23 Ultra"], ["PIN-SSS24", "Galaxy S24"],
      ["PIN-SSS24ULTRA", "Galaxy S24 Ultra"], ["PIN-OPRENO11", "Oppo Reno 11"],
      ["KEO-DAMODEL", "Keo ron đa model"],
    ];
    const items = models.map(([sku, name], i) =>
      lk(`lk${i}`, sku, name, sku.startsWith("KEO") ? "linh_kien" : "pin"));
    const shuffled = items.slice().reverse();
    expect(sortedSkus(shuffled)).toEqual(models.map(([sku]) => sku));
    // Tải lại app: JSON roundtrip rồi sắp lại vẫn đúng thứ tự.
    const reloaded = JSON.parse(JSON.stringify(shuffled)) as Product[];
    expect(sortedSkus(reloaded)).toEqual(models.map(([sku]) => sku));
  });

  it("nhóm Pin→Màn→Camera→Cổng sạc→Loa/Mic→Vỏ/Lưng→Keo→khác, trong nhóm theo đời", () => {
    const items = [
      lk("g8", "LK-KHAC13", "Rung 13", "linh_kien"),
      lk("g7", "KEO-13", "Keo dán 13", "linh_kien"),
      lk("g6", "VO-IP13", "Vỏ lưng 13", "linh_kien"),
      lk("g5", "LOA-IP13", "Loa trong 13", "linh_kien"),
      lk("g4", "CS-IP13", "Chân sạc 13", "linh_kien"),
      lk("g3", "CAM-IP13", "Camera 13", "linh_kien"),
      lk("g2b", "MH-IP13PM", "Màn hình 13 Pro Max", "linh_kien"),
      lk("g2a", "MH-IP11", "Màn 11", "linh_kien"),
      lk("g1b", "PIN-IP13", "13"),
      lk("g1a", "PIN-IP11", "11"),
      lk("g5b", "MIC-IP12", "Mic 12", "linh_kien"),
      lk("g4b", "CS-IP12", "Cổng sạc 12", "linh_kien"),
    ];
    expect(sortedSkus(items)).toEqual([
      "PIN-IP11", "PIN-IP13", "MH-IP11", "MH-IP13PM", "CAM-IP13",
      "CS-IP12", "CS-IP13", "MIC-IP12", "LOA-IP13", "VO-IP13", "KEO-13", "LK-KHAC13",
    ]);
  });

  it("cùng model Zin→Chính hãng→Pisen→Linh kiện→Incell; hai SKU riêng không gộp", () => {
    const items = [
      lk("q5", "MH-IP13-INCELL", "Màn 13 Incell", "linh_kien"),
      lk("q4", "MH-IP13-LK", "Màn 13 Linh kiện", "linh_kien"),
      lk("q3", "MH-IP13-PISEN", "Màn 13 Pisen", "linh_kien"),
      lk("q2", "MH-IP13-CH", "Màn 13 Chính hãng", "linh_kien"),
      lk("q1b", "MH-IP13-ZIN-B", "Màn 13 Zin", "linh_kien"),
      lk("q1a", "MH-IP13-ZIN-A", "Màn 13 Zin", "linh_kien"),
    ];
    const sorted = sortLinhKienInPlace(items.slice());
    expect(sorted.map((p) => p.sku)).toEqual([
      "MH-IP13-ZIN-A", "MH-IP13-ZIN-B", "MH-IP13-CH", "MH-IP13-PISEN", "MH-IP13-LK", "MH-IP13-INCELL",
    ]);
    expect(sorted).toHaveLength(6);
  });

  it("viết tắt/SKU IP13P/IP13PM/PIN-IP11PRM/PIN-IPXSM + substring đối kháng", () => {
    // Tên trần không model, chỉ SKU mang model.
    expect(linhKienModelRank(lk("s1", "PIN-IP13PM", "Pin"))).toBe(15);
    expect(linhKienModelRank(lk("s2", "PIN-IP13P", "Pin"))).toBe(14);
    expect(linhKienModelRank(lk("s3", "PIN-IP11PRM", "Pin"))).toBe(9);
    expect(linhKienModelRank(lk("s4", "PIN-IPXSM", "Pin"))).toBe(5);
    expect(linhKienModelRank(lk("s5", "PIN-IP13PM", "IP13PM"))).toBe(15);
    // Substring file mẫu khớp nhầm: Pisen không phải Pin, X92
    // không phải X, 1100mAh/110 không phải 11, Note 13 không phải
    // iPhone 13, "13 prm" trùng tên ốp vẫn đúng đời khi là pin.
    expect(linhKienGroupRank(lk("a1", "MH-IP13-PISEN", "Màn 13 Pisen", "linh_kien"))).toBe(2);
    expect(linhKienModelRank(lk("a2", "PK-X92", "Dây X92", "linh_kien"))).toBe(900);
    expect(linhKienModelRank(lk("a3", "PIN-1100", "Pin 1100mAh"))).toBe(900);
    expect(linhKienModelRank(lk("a4", "PIN-XMNOTE13", "Note 13"))).toBe(900);
    expect(linhKienModelRank(lk("a5", "PIN-IP13PRM", "13 prm"))).toBe(15);
    const items = [
      lk("a6", "PIN-IP11", "11"),
      lk("a7", "PIN-1100B", "Pin 1100mAh"),
      lk("a8", "PIN-IPX", "X"),
      lk("a9", "LK-X92", "Linh kiện X92", "linh_kien"),
    ];
    expect(sortedSkus(items)).toEqual(["PIN-IPX", "PIN-IP11", "PIN-1100B", "LK-X92"]);
  });

  it("model mới tự vào đúng vị trí (16/18 Pro Max/Galaxy S25/Reno 12), không xuống cuối", () => {
    const base = [
      lk("m1", "PIN-IP15PM", "15 Pro Max"), lk("m2", "PIN-IP17", "17"),
      lk("m3", "PIN-SSS24ULTRA", "Galaxy S24 Ultra"), lk("m4", "PIN-OPRENO11", "Oppo Reno 11"),
      lk("m5", "KEO-DM", "Keo đa model", "linh_kien"),
    ];
    const added = [...base,
      lk("m6", "PIN-IP16", "16"), lk("m7", "PIN-IP18PM", "18 Pro Max"),
      lk("m8", "PIN-SSS25", "Galaxy S25"), lk("m9", "PIN-OPRENO12", "Oppo Reno 12")];
    expect(sortedSkus(added)).toEqual([
      "PIN-IP15PM", "PIN-IP16", "PIN-IP17", "PIN-IP18PM",
      "PIN-SSS24ULTRA", "PIN-SSS25", "PIN-OPRENO11", "PIN-OPRENO12", "KEO-DM",
    ]);
  });

  it("thêm/sửa/nhập Excel xong sắp lại đúng; dữ liệu tiền/tồn không đổi", () => {
    const before = [
      lk("e1", "PIN-IP13", "13", "pin", { qty: 3, cost: 260000, price: 520000 }),
      lk("e2", "PIN-IP11", "11", "pin", { qty: 1, cost: 220000, price: 450000 }),
      lk("e3", "MH-IP12", "Màn 12", "linh_kien", { qty: 2, cost: 900000, price: 1400000 }),
    ];
    const snapshot = JSON.stringify(before);
    // Thêm model mới + sửa tên món cũ (11 -> 12 Pro) rồi render lại.
    const edited = before.map((p) => p.sku === "PIN-IP11" ? { ...p, name: "12 Pro", sku: "PIN-IP12P" } : p);
    const withNew = [...edited, lk("e4", "PIN-IP12", "12")];
    expect(sortedSkus(withNew)).toEqual(["PIN-IP12", "PIN-IP12P", "PIN-IP13", "MH-IP12"]);
    // Nhập Excel: preview + plan, áp plan vào clone như xác nhận.
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Purchase unit", "Selling unit"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000],
       ["Màn 11", "Linh kiện", "MH-IP11", 1, 800000, 1200000]], before);
    expect(pv.rows.every((r) => r.status === "valid")).toBe(true);
    const plan = planExcelImport(pv, before, { updatePrice: true });
    const afterImport = [...before, ...plan.map((pl, i) =>
      lk(`imp${i}`, pl.sku, pl.name, pl.kind as Product["kind"], { qty: pl.qty, cost: pl.cost, price: pl.price }))];
    expect(sortedSkus(afterImport)).toEqual(["PIN-IPXS", "PIN-IP11", "PIN-IP13", "MH-IP11", "MH-IP12"]);
    // Sort không sửa dữ liệu gốc.
    expect(JSON.stringify(before)).toBe(snapshot);
    const sorted = sortLinhKienInPlace(afterImport.slice());
    for (const p of sorted) {
      const orig = afterImport.find((x) => x.id === p.id)!;
      expect([p.sku, p.qty, p.cost, p.price]).toEqual([orig.sku, orig.qty, orig.cost, orig.price]);
    }
  });

  it("một implementation duy nhất trong Kho, áp Android+Windows; SALES/ADMIN cùng thứ tự", () => {
    const inv = readFileSync("app/(tabs)/inventory.tsx", "utf8");
    expect(inv).toContain("sortLinhKienInPlace");
    expect(inv.match(/sortLinhKienInPlace\(/g)).toHaveLength(1);
    const sortSrc = readFileSync("lib/linh-kien-sort.ts", "utf8");
    expect(sortSrc).not.toMatch(/PaymentEvent|computeCashbook|computeDashboard/);
    expect(sortSrc).toContain('import type { Product }');
  });
});

// Vòng 39 (checker 38 NO-GO mục 1–4): nhãn lẻ trần, Excel bán buôn,
// tiền tố hàng này/NCC nhà máy, sort SKU cụ thể/16e/keo dán pin-màn.
describe("vòng 39: lẻ trần + bán buôn + hàng này/nhà máy + sort", () => {
  const v39Products: Product[] = [
    product({ id: "v39xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v39reno", sku: "PIN-OPRENO20", name: "Reno 20", kind: "pin", cost: 400000, price: 0, qty: 0 }),
    product({ id: "v39x92", sku: "PK-X92", name: "Dây X92", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
    product({ id: "v39p13", sku: "PIN-IP13", name: "13", kind: "pin", cost: 260000, price: 520000, qty: 2 }),
  ];
  const v39Ds: StoreDataset = {
    rev: 1, storeId: "v39", storeName: "Clone", bank: { bin: "", account: "", name: "" },
    products: v39Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  };
  const run39 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v39Ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

  // Mọi thứ tự lẻ × tính chất × cuối (6 hoán vị × 3 × 2 = 36) +
  // tập con lẻ+tính chất/tính chất+lẻ/lẻ+cuối/cuối+lẻ (12).
  const qual39: string[] = [];
  for (const b of ["cố định", "niêm yết", "chốt"]) {
    for (const f of ["cuối cùng", "sau cùng"]) {
      qual39.push(`lẻ ${b} ${f}`, `lẻ ${f} ${b}`, `${b} lẻ ${f}`,
        `${b} ${f} lẻ`, `${f} lẻ ${b}`, `${f} ${b} lẻ`);
    }
    qual39.push(`lẻ ${b}`, `${b} lẻ`);
  }
  for (const f of ["cuối cùng", "sau cùng", "cuối"]) qual39.push(`lẻ ${f}`, `${f} lẻ`);
  it.each(qual39)("giá %s mỗi viên 300k -> giá 300.000 vốn 150.000", (qual) => {
    const r = run39(`Nhập kho 12 pin XS, giá ${qual} mỗi viên 300k, vốn 150k`);
    expect(r.ok, `${qual} :: ${r.answer}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.preview).toMatchObject({ importQty: 12, cost: 150000, price: 300000 });
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
  });
  it("tổng vốn lô + giá lẻ trần chia đúng, không thiếu vốn oan/nhân đôi; dây X92", () => {
    const r = run39("Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá lẻ cố định cuối cùng mỗi viên 300k");
    expect(r.ok, r.answer).toBe(true);
    expect(r.draft?.preview).toMatchObject({ importQty: 12, cost: 150000, price: 300000 });
    const day = run39("Nhập kho 10 dây X92, vốn từng sợi 35k, giá niêm yết lẻ sau cùng từng sợi 65k");
    expect(day.ok, day.answer).toBe(true);
    expect(day.draft?.preview).toMatchObject({ sku: "PK-X92", importQty: 10, cost: 35000, price: 65000 });
  });
  it("chặn thiếu SL/không chia hết/lệch/residual/ý hai/SALES nhãn lẻ trần", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá lẻ cố định cuối cùng 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, giá lẻ niêm yết sau cùng 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, giá cố định lẻ cuối cùng 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ cố định cuối cùng abc",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ cố định cuối cùng 300k rồi thu nợ khách Lan 500k",
    ]) expect(run39(cmd).ok, cmd).toBe(false);
    expect(run39("Nhập kho 12 pin XS, giá lẻ cố định cuối cùng mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });

  it.each([
    "nhà bán buôn chưa báo giá", "công ty bán buôn đang báo giá",
    "đơn vị bán buôn chờ báo giá", "bên bán buôn chưa báo giá",
    "doanh nghiệp bán buôn sắp báo giá", "nhà bán sỉ chờ báo giá",
    "công ty bán sỉ chưa báo giá", "đơn vị bán sỉ đang báo giá",
    "chờ nhà bán buôn báo giá", "chờ công ty bán buôn báo giá",
  ])("Excel giá khách %s vàng đúng câu, mã mới trống/SKU cũ giữ giá", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing],
       ["13", "Pin", "PIN-IP13", 2, 260000, missing]], v39Products);
    expect(pv.rows.map((r) => r.status), pv.rows.map((r) => r.issues.join(";")).join(" | "))
      .toEqual(["valid", "valid"]);
    // Mã mới thiếu giá khách vàng đúng câu; SKU cũ đã có giá thì
    // giữ giá cũ, không thiếu giá nữa nên không cảnh báo vàng.
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, v39Products, { updatePrice: false });
    expect(plan.find((x) => x.sku === "PIN-IP16")?.price).toBe(0);
    expect(plan.find((x) => x.sku === "PIN-IP13")?.price).toBe(520000);
  });
  it("Excel placeholder bán buôn kèm số/chữ lạ vẫn đỏ plan rỗng", () => {
    for (const bad of ["nhà bán buôn chưa báo giá 123", "công ty bán buôn báo giá abc"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], v39Products);
      expect(pv.rows[0].status, bad).toBe("error");
      expect(planExcelImport(pv, v39Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it.each([
    "Hàng này mới về kho, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k",
    "Hàng này vừa cập kho, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k",
    "Hàng đó mới cập bến, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k",
    "Hàng này đã về kho rồi, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, lấy từ nhà máy Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, lấy từ xưởng sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, hàng của nhà máy sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, do nhà máy Tuấn Anh giao, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi chưa lưu nếu có", (cmd) => {
    const before = JSON.stringify(v39Products);
    const r = run39(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
    expect(r.draft?.preview).toMatchObject({ sku: "PK-X92", importQty: 10, cost: 35000, price: 65000 });
    if (/Tuấn Anh/.test(cmd)) {
      expect(r.answer).toContain("Tuấn Anh");
      expect(r.answer).toMatch(/chưa lưu|không tự thêm/);
    }
    expect(JSON.stringify(v39Products)).toBe(before);
  });
  it("nợ nhà máy/xưởng sản xuất + ý hai + SALES tiền tố vẫn chặn", () => {
    expect(run39("Nhập kho 10 dây X92 đầu vào 35k bán ra 65k, còn thiếu tiền nhà máy Tuấn Anh").ok).toBe(false);
    expect(run39("Nhập kho 10 dây X92 đầu vào 35k bán ra 65k, còn nợ xưởng sản xuất Tuấn Anh").ok).toBe(false);
    expect(run39("Hàng này mới về kho, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k rồi bán 1 pin XS").ok).toBe(false);
    expect(run39("Hàng này mới về kho, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    expect(run39("Nhập kho 10 dây X92, lấy từ nhà máy Tuấn Anh, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
  });
  it("3 đường Reno 20 nhãn lẻ trần/placeholder bán buôn cùng SKU", () => {
    const cmd = run39("Nhập kho 2 pin Oppo Reno 20, vốn 400k, giá lẻ cố định cuối cùng mỗi viên 720k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO20", importQty: 2, cost: 400000, price: 720000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Oppo Reno 20", "Pin", "PIN-OPRENO20", 2, 400000, "nhà bán buôn chưa báo giá"]], v39Products);
    expect(pv.rows[0].status).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow(
      { name: "Oppo Reno 20", kind: "pin", sku: "PIN-OPRENO20", existingId: "v39reno", importQty: 2, cost: 400000, price: null },
      v39Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO20", importQty: 2, cost: 400000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });

  const lk39 = (id: string, sku: string, name: string, kind: Product["kind"] = "pin") =>
    product({ id, sku, name, kind, qty: 2, cost: 150000, price: 300000 });
  const skus39 = (items: Product[]) => sortLinhKienInPlace(items.slice()).map((p) => p.sku);
  it("sort SKU cụ thể thắng tên rút gọn: 13<13 Pro<13 Pro Max, XS<XSM, tên đầy đủ thắng SKU ngắn", () => {
    const items = [
      lk39("a", "PIN-IP13PM", "13"), lk39("b", "PIN-IP13P", "13 Pro"),
      lk39("c", "PIN-IP13", "13"), lk39("d", "PIN-IPXSM", "XS"),
      lk39("e", "PIN-IPXS", "XS"), lk39("f", "PIN-IP11PRM", "11"),
      lk39("g", "PIN-IP11P", "11 Pro"), lk39("h", "PIN-IP11", "11"),
    ];
    expect(skus39(items)).toEqual([
      "PIN-IPXS", "PIN-IPXSM", "PIN-IP11", "PIN-IP11P", "PIN-IP11PRM",
      "PIN-IP13", "PIN-IP13P", "PIN-IP13PM",
    ]);
    expect(linhKienModelRank(lk39("i", "PIN-IP13", "13 Pro Max"))).toBe(15);
    expect(linhKienModelRank(lk39("j", "PIN-IP13PM", "13"))).toBe(15);
    // Hai SKU hai dòng riêng, tải lại giữ thứ tự.
    const reloaded = JSON.parse(JSON.stringify(items.slice().reverse())) as Product[];
    expect(skus39(reloaded)).toEqual(skus39(items));
    expect(sortLinhKienInPlace(items.slice())).toHaveLength(8);
  });
  it("sort 16e/17e đúng vị trí đời, trước Plus/17, sau bản thường", () => {
    const items = [
      lk39("a", "PIN-OPRENO11", "Oppo Reno 11"), lk39("b", "PIN-IP17", "17"),
      lk39("c", "PIN-IP16PLUS", "16 Plus"), lk39("d", "PIN-IP16E", "16e"),
      lk39("e", "PIN-IP16", "16"), lk39("f", "PIN-IP17E", "17e"),
      lk39("g", "PIN-IP15PM", "15 Pro Max"),
    ];
    expect(skus39(items)).toEqual([
      "PIN-IP15PM", "PIN-IP16", "PIN-IP16E", "PIN-IP16PLUS",
      "PIN-IP17", "PIN-IP17E", "PIN-OPRENO11",
    ]);
    expect(linhKienModelRank(lk39("h", "PIN-IP16E", "16e"))).toBeGreaterThan(linhKienModelRank(lk39("i", "PIN-IP16", "16")));
    expect(linhKienModelRank(lk39("j", "PIN-IP16E", "16e"))).toBeLessThan(linhKienModelRank(lk39("k", "PIN-IP17", "17")));
  });
  it("sort keo/vật tư/ron thắng pin/màn trong tên, sau Vỏ/Lưng", () => {
    const items = [
      lk39("a", "KEO-PIN", "Keo dán pin đa model", "linh_kien"),
      lk39("b", "KEO-MH", "Keo dán màn hình đa model", "linh_kien"),
      lk39("c", "VT-MH", "Vật tư dán màn hình", "linh_kien"),
      lk39("d", "RON-PIN", "Ron dán pin 13", "linh_kien"),
      lk39("e", "VO-13", "Vỏ lưng 13", "linh_kien"),
      lk39("f", "MH-13", "Màn hình 13", "linh_kien"),
      lk39("g", "PIN-IP13", "13"),
      lk39("h", "CAM-13", "Camera sau 13", "linh_kien"),
    ];
    expect(skus39(items)).toEqual([
      "PIN-IP13", "MH-13", "CAM-13", "VO-13", "RON-PIN", "VT-MH", "KEO-MH", "KEO-PIN",
    ]);
    expect(linhKienGroupRank(lk39("i", "KEO-PIN2", "Keo dán pin", "linh_kien"))).toBe(7);
    expect(linhKienGroupRank(lk39("j", "VT-1", "Vật tư màn hình", "linh_kien"))).toBe(7);
  });
  it("sort thêm/sửa/Excel/tải lại giữ, token nguyên vẹn, một implementation", () => {
    const base = [lk39("a", "PIN-IP13PM", "13"), lk39("b", "PIN-IP13P", "13 Pro"), lk39("c", "PIN-IP16", "16")];
    const added = [...base, lk39("d", "PIN-IP16E", "16e")];
    expect(skus39(added)).toEqual(["PIN-IP13P", "PIN-IP13PM", "PIN-IP16", "PIN-IP16E"]);
    const edited = added.map((p) => p.id === "c" ? { ...p, name: "17", sku: "PIN-IP17" } : p);
    expect(skus39(edited)).toEqual(["PIN-IP13P", "PIN-IP13PM", "PIN-IP16E", "PIN-IP17"]);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["16e", "Pin", "PIN-IP16E", 2, 320000, "nhà bán buôn chưa báo giá"]], base);
    expect(pv.rows[0].status).toBe("valid");
    const plan = planExcelImport(pv, base, { updatePrice: false });
    const after = [...base, lk39("x", plan[0].sku, "16e")];
    expect(skus39(after)).toEqual(["PIN-IP13P", "PIN-IP13PM", "PIN-IP16", "PIN-IP16E"]);
    expect(skus39(JSON.parse(JSON.stringify(after.slice().reverse())) as Product[]))
      .toEqual(["PIN-IP13P", "PIN-IP13PM", "PIN-IP16", "PIN-IP16E"]);
    expect(linhKienModelRank(lk39("t1", "PIN-X92", "X92"))).toBe(900);
    expect(linhKienGroupRank(lk39("t2", "MH-13-PISEN", "Màn 13 Pisen", "linh_kien"))).toBe(2);
    const inv = readFileSync("app/(tabs)/inventory.tsx", "utf8");
    expect(inv.match(/sortLinhKienInPlace\(/g)).toHaveLength(1);
  });
});

// ---------- VÒNG 40: họ Wholesaler Excel (checker 39 mục 1-2) ----------
describe("vòng 40: Excel Wholesaler unit/dealer toàn họ vai nhà bán buôn", () => {
  const v40Products: Product[] = [
    product({ id: "v40xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
  ];
  const priceForms = (role: string) => [
    `${role} unit`, `${role} per unit`, `${role} each`,
    `${role} price`, `${role} unit price`, `Unit ${role}`,
  ];
  const priceCases = ["Wholesaler", "Distributor", "Dealer", "Supplier", "Vendor", "Importer"]
    .flatMap(priceForms);
  it.each(priceCases)("cột giá %s + Client unit -> Giá gốc 210k/Giá khách 450k, Cập nhật giá áp, mặc định giữ cũ", (costCol) => {
    const grid40: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, "Client unit"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    const pvAsk = buildExcelPreview(grid40, v40Products);
    expect(pvAsk.mappingCore.blocking, costCol).toBe(true);
    expect(planExcelImport(pvAsk, v40Products, { updatePrice: true })).toEqual([]);
    const pv = buildExcelPreview(grid40, v40Products, { 4: "cost", 5: "price" } as any);
    expect(pv.rows[0].status, `${costCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: costCol });
    expect(pv.mapping).toContainEqual({ field: "Giá khách", header: "Client unit" });
    expect(pv.mapping.some((m) => m.field.includes("Nhà cung cấp"))).toBe(false);
    expect(planExcelImport(pv, v40Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(planExcelImport(pv, v40Products, { updatePrice: false })[0])
      .toMatchObject({ qty: 2, cost: 200000, price: 0 });
  });

  it.each([
    "Wholesaler dealer", "Wholesaler distributor", "Wholesaler supplier",
    "Wholesaler company", "Wholesaler vendor", "Wholesaler importer",
    "Wholesaler firm", "Wholesaler partner", "Wholesaler name",
    "Distributor dealer", "Distributor wholesaler", "Dealer distributor",
    "Dealer wholesaler", "Vendor dealer", "Vendor wholesaler",
    "Importer dealer", "Importer distributor", "Supplier dealer",
    "Supplier distributor", "Supplier wholesaler", "Wholesale dealer",
    "Distribution wholesaler", "Trading wholesaler", "Import distributor",
  ])("cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng đúng câu", (nccCol) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "đơn vị bán buôn chờ báo giá", "Tuấn Anh"]], v40Products);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: nccCol });
    expect(pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    expect(planExcelImport(pv, v40Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 0 });
  });

  it.each([
    "Wholesaler retail unit", "Retail wholesaler unit",
    "Wholesaler client unit", "Client wholesaler price",
    "Wholesaler customer each", "Dealer retail price",
  ])("cột giá hai vai ngược %s mơ hồ không tự chọn phía", (ambCol) => {
    const grid40b: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", ambCol, "Client unit"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    const pv = buildExcelPreview(grid40b, v40Products);
    expect(pv.mappingCore.blocking, ambCol).toBe(true);
    expect(planExcelImport(pv, v40Products, { updatePrice: true })).toEqual([]);
    const manual = buildExcelPreview(grid40b, v40Products, { 4: "ignore", 5: "price" } as any);
    expect(planExcelImport(manual, v40Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 200000, price: 450000 });
  });

  it.each(["Unit", "Units", "Wholesaler units", "Wholesaler unit qty"])(
    "cột %s trần/SL thật không nhầm thành giá gốc, SL nhập vẫn 2", (col) => {
      const grid40c: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", col, "Client unit"],
         ["XS", "Pin", "PIN-IPXS", 2, 5, 450000]];
      const pv = buildExcelPreview(grid40c, v40Products, { 5: "price" } as any);
      expect(pv.rows[0].importQty, col).toBe(2);
      expect(pv.mapping.some((m) => m.header === col && m.field === "Giá gốc")).toBe(false);
      const manual = buildExcelPreview(grid40c, v40Products, { 4: "ignore", 5: "price" } as any);
      expect(planExcelImport(manual, v40Products, { updatePrice: true })[0])
        .toMatchObject({ qty: 2, cost: 200000, price: 450000 });
    });

  it.each(["Wholesaler client", "Wholesaler retail", "Supplier customer", "Company", "Wholesale", "Distribution"])(
    "cột NCC mơ hồ %s không tự chọn làm nhà cung cấp", (col) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "Tuấn Anh"]], v40Products);
      expect(pv.mapping.some((m) => m.header === col && m.field.includes("Nhà cung cấp"))).toBe(false);
    });

  it("file gộp Wholesaler unit + Client unit + Wholesaler dealer + placeholder bán buôn + dòng đỏ subset", () => {
    const before = JSON.stringify(v40Products);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Wholesaler unit", "Client unit", "Wholesaler dealer"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, "đơn vị bán buôn chờ báo giá", "Tuấn Anh"],
       ["X", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v40Products, { 4: "cost", 5: "price" } as any);
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Wholesaler unit" });
    expect(pv.mapping).toContainEqual({ field: "Giá khách", header: "Client unit" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Wholesaler dealer" });
    expect(pv.rows[0].status).toBe("valid");
    expect(pv.rows[1].status).toBe("valid");
    expect(pv.rows[1].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.rows[2].status).toBe("error");
    const plan = planExcelImport(pv, v40Products, { updatePrice: true });
    expect(plan).toHaveLength(2);
    expect(plan[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 210000, price: 450000 });
    expect(plan[1]).toMatchObject({ sku: "PIN-IP16", qty: 2, cost: 320000, price: 0 });
    expect(JSON.stringify(v40Products)).toBe(before);
  });
});

describe("vòng 41: Excel Retailer/cửa hàng bán buôn toàn họ vai giá khách + placeholder", () => {
  const v41Products: Product[] = [
    product({ id: "v41xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
  ];
  const priceForms = (role: string) => [
    `${role} unit`, `${role} per unit`, `${role} each`,
    `${role} price`, `${role} unit price`, `Unit ${role}`,
  ];
  const priceCases = ["Retailer", "Client", "Customer", "End user"]
    .flatMap(priceForms);
  it.each(priceCases)("cột giá Importer per unit + %s -> Giá gốc 210k/Giá khách 450k, Cập nhật giá áp, mặc định giữ cũ", (priceCol) => {
    const grid41: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Importer per unit", priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    const pvAsk = buildExcelPreview(grid41, v41Products);
    expect(pvAsk.mappingCore.blocking, priceCol).toBe(true);
    expect(planExcelImport(pvAsk, v41Products, { updatePrice: true })).toEqual([]);
    const pv = buildExcelPreview(grid41, v41Products, { 4: "cost", 5: "price" } as any);
    expect(pv.rows[0].status, `${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Importer per unit" });
    expect(pv.mapping).toContainEqual({ field: "Giá khách", header: priceCol });
    expect(pv.mapping.some((m) => m.field.includes("Nhà cung cấp"))).toBe(false);
    expect(planExcelImport(pv, v41Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(planExcelImport(pv, v41Products, { updatePrice: false })[0])
      .toMatchObject({ qty: 2, cost: 200000, price: 0 });
  });

  it.each([
    "Retailer wholesale unit", "Wholesaler retailer unit",
    "Retailer dealer price", "Dealer retailer each",
    "Retailer wholesaler per unit", "End user wholesale price",
    "Wholesale end user unit", "Client dealer price",
    "Customer supplier each",
  ])("cột giá hai vai ngược %s mơ hồ không tự chọn phía", (ambCol) => {
    const grid41b: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Importer per unit", ambCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    const pv = buildExcelPreview(grid41b, v41Products);
    expect(pv.mappingCore.blocking, ambCol).toBe(true);
    expect(planExcelImport(pv, v41Products, { updatePrice: true })).toEqual([]);
    const manual = buildExcelPreview(grid41b, v41Products, { 4: "cost", 5: "ignore" } as any);
    expect(planExcelImport(manual, v41Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 0 });
  });

  it.each(["Unit", "Units", "Retailer units", "Retailer unit qty", "End user units"])(
    "cột %s trần/SL thật không nhầm thành giá khách, SL nhập vẫn 2", (col) => {
      const grid41c: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Importer per unit", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 5]];
      const pv = buildExcelPreview(grid41c, v41Products, { 4: "cost" } as any);
      expect(pv.rows[0].importQty, col).toBe(2);
      expect(pv.mapping.some((m) => m.header === col && m.field === "Giá khách")).toBe(false);
      const manual = buildExcelPreview(grid41c, v41Products, { 4: "cost", 5: "ignore" } as any);
      expect(planExcelImport(manual, v41Products, { updatePrice: true })[0])
        .toMatchObject({ qty: 2, cost: 210000, price: 0 });
    });

  const placeholderCases = ["cửa hàng", "tiệm", "shop"]
    .flatMap((subject) => ["bán buôn", "bán sỉ"]
      .flatMap((kind) => ["chưa", "chờ", "đang", "sắp"]
        .map((state) => `${subject} ${kind} ${state} báo giá`)));
  it.each(placeholderCases)("giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v41Products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, v41Products, { updatePrice: true })[0]?.price).toBe(0);
  });

  it("placeholder cửa hàng bán buôn: SKU cũ chưa giá vàng giữ 0, SKU cũ có giá giữ giá cũ", () => {
    const missing = "cửa hàng bán buôn chưa báo giá";
    const noPrice = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], v41Products);
    expect(noPrice.rows[0].status, noPrice.rows[0].issues.join(";")).toBe("valid");
    expect(noPrice.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(noPrice, v41Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 0 });
    const priced: Product[] = [
      product({ id: "v41xs650", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 650000, qty: 0 }),
    ];
    const keep = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "tiệm bán sỉ chờ báo giá"]], priced);
    expect(keep.rows[0].status, keep.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(keep, priced, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 650000 });
  });

  it.each([
    "cửa hàng bán buôn chưa báo giá 123",
    "tiệm bán sỉ chờ báo giá 450",
    "shop bán buôn báo giá abc",
  ])("giá khách rác %s đỏ, plan rỗng", (garbage) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, garbage]], v41Products);
    expect(pv.rows[0].status, `${garbage} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
    expect(planExcelImport(pv, v41Products, { updatePrice: true })).toHaveLength(0);
  });

  it("file gộp Importer per unit + Retailer per unit + placeholder cửa hàng bán buôn + dòng đỏ subset", () => {
    const before = JSON.stringify(v41Products);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Importer per unit", "Retailer per unit"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, "cửa hàng bán buôn chưa báo giá"],
       ["X", "Pin", "PIN-IPXS", 2, 210000, 450000]], v41Products, { 4: "cost", 5: "price" } as any);
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Importer per unit" });
    expect(pv.mapping).toContainEqual({ field: "Giá khách", header: "Retailer per unit" });
    expect(pv.rows[0].status).toBe("valid");
    expect(pv.rows[1].status).toBe("valid");
    expect(pv.rows[1].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.rows[2].status).toBe("error");
    const plan = planExcelImport(pv, v41Products, { updatePrice: true });
    expect(plan).toHaveLength(2);
    expect(plan[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 210000, price: 450000 });
    expect(plan[1]).toMatchObject({ sku: "PIN-IP16", qty: 2, cost: 320000, price: 0 });
    expect(JSON.stringify(v41Products)).toBe(before);
  });
});

describe("vòng 42: nhãn giá nhiều tính chất + Excel Exporter/Shop/NCC outlet + tiền tố cơ sở/hộ/cửa hàng/tiệm + sort SE theo năm", () => {
  const v42Products: Product[] = [
    product({ id: "v42xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v42day", sku: "PK-X95", name: "Dây X95", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  ];
  const v42Ds: StoreDataset = { rev: 1, storeId: "v42", storeName: "V42", bank: { bin: "", account: "", name: "" }, products: v42Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run42 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v42Ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

  // 1) Nhãn giá: lẻ/bán lẻ × niêm yết/cố định/chốt (ghép nhiều
  // tính chất phân biệt) × cuối/cuối cùng/sau cùng mọi thứ tự.
  const labelPhrases = [
    "giá lẻ niêm yết chốt cuối", "giá cuối lẻ cố định chốt",
    "giá bán lẻ niêm yết cố định cuối cùng", "giá niêm yết lẻ chốt sau cùng",
    "giá cố định cuối cùng bán lẻ chốt", "giá chốt sau cùng lẻ niêm yết",
    "giá lẻ cố định niêm yết chốt cuối cùng", "giá cuối cùng chốt niêm yết cố định lẻ",
    "đơn giá lẻ chốt cố định cuối", "giá bán cuối lẻ niêm yết chốt",
    "giá bán lẻ chốt cuối niêm yết", "giá sau cùng cố định lẻ chốt",
    "giá niêm yết chốt cố định bán lẻ cuối", "giá lẻ cuối cùng cố định chốt",
    "giá cố định chốt lẻ sau cùng", "giá chốt niêm yết cuối lẻ",
    "giá bán lẻ cố định chốt sau cùng", "giá cuối niêm yết bán lẻ cố định chốt",
  ];
  it.each(labelPhrases)("%s mỗi viên 300k -> giá 300k/vốn 150k đúng SKU/SL", (label) => {
    const before = JSON.stringify(v42Products);
    const r = run42(`Nhập kho 12 pin XS, ${label} mỗi viên 300k, vốn 150k`);
    expect(r.ok, `${label} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(12);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(150000);
    expect(r.draft?.preview?.price).toBe(300000);
    expect(r.answer).toContain("Bản nháp kho");
    expect(JSON.stringify(v42Products)).toBe(before);
  });
  it("nhãn nhiều tính chất: từng viên/không đơn vị/cho khách lẻ/tổng lô chia SL", () => {
    for (const cmd of [
      "Nhập kho 12 pin XS, giá lẻ niêm yết chốt cuối từng viên 300k, vốn 150k",
      "Nhập kho 12 pin XS, giá lẻ niêm yết chốt cuối 300k, vốn 150k",
      "Nhập kho 12 pin XS, giá lẻ niêm yết chốt cuối cho khách lẻ mỗi viên 300k, vốn 150k",
      "Nhập kho 12 pin XS, tổng vốn cả lô này 1,8 triệu, giá cuối lẻ cố định chốt mỗi viên 300k",
    ]) {
      const r = run42(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.preview?.cost ?? r.draft?.cost, cmd).toBe(150000);
      expect(r.draft?.preview?.price, cmd).toBe(300000);
    }
  });
  it("nhãn nhiều tính chất chặn: thiếu SL/không chia hết/lệch/abc/trùng tính chất/ý hai/SALES", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng vốn cả lô này 300k, giá lẻ niêm yết chốt cuối 450k",
      "Nhập kho 7 pin XS, tổng vốn cả lô này 1.000.000đ, giá lẻ niêm yết chốt cuối 300k",
      "Nhập kho 12 pin XS, tổng vốn cả lô này 1,8 triệu, vốn từng viên 160k, giá lẻ niêm yết chốt cuối 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết chốt cuối abc",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ chốt chốt cuối mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá lẻ niêm yết chốt cuối 300k rồi thu nợ khách Lan 500k",
    ]) expect(run42(cmd).ok, cmd).toBe(false);
    expect(run42("Nhập kho 12 pin XS, giá lẻ niêm yết chốt cuối mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });

  // 2) Excel giá Exporter/Manufacturer/Factory -> Giá gốc,
  // Shop/Outlet/End user -> Giá khách, mọi dạng unit/each/price.
  const forms42 = (role: string) => [
    `${role} unit`, `${role} per unit`, `${role} each`,
    `${role} price`, `${role} unit price`, `Unit ${role}`,
  ];
  const costCases42 = ["Exporter", "Manufacturer", "Factory"].flatMap(forms42);
  it.each(costCases42)("cột vốn %s + Shop per unit -> 210k/450k, Cập nhật giá áp, mặc định giữ cũ", (costCol) => {
    const grid42: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, "Shop per unit"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    expect(buildExcelPreview(grid42, v42Products).mappingCore.blocking, costCol).toBe(true);
    const pv = buildExcelPreview(grid42, v42Products, { 4: "cost", 5: "price" } as any);
    expect(pv.rows[0].status, `${costCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: costCol });
    expect(pv.mapping).toContainEqual({ field: "Giá khách", header: "Shop per unit" });
    expect(planExcelImport(pv, v42Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(planExcelImport(pv, v42Products, { updatePrice: false })[0])
      .toMatchObject({ qty: 2, cost: 200000, price: 0 });
  });
  const priceCases42 = ["Shop", "Outlet"].flatMap(forms42);
  it.each(priceCases42)("cột giá Factory per unit + %s -> 210k/450k mapping đủ", (priceCol) => {
    const grid42b: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Factory per unit", priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    expect(buildExcelPreview(grid42b, v42Products).mappingCore.blocking, priceCol).toBe(true);
    const pv = buildExcelPreview(grid42b, v42Products, { 4: "cost", 5: "price" } as any);
    expect(pv.rows[0].status, `${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Factory per unit" });
    expect(pv.mapping).toContainEqual({ field: "Giá khách", header: priceCol });
    expect(pv.mapping.some((m) => m.field.includes("Nhà cung cấp"))).toBe(false);
    expect(planExcelImport(pv, v42Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
  });
  it.each([
    "Exporter shop unit", "Shop exporter price", "Manufacturer outlet each",
    "Outlet manufacturer per unit", "Factory retail unit", "Retail factory price",
    "Exporter end user unit", "End user exporter each",
  ])("cột giá hai vai ngược %s mơ hồ không tự chọn phía", (ambCol) => {
    const grid42c: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Importer per unit", ambCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    const pv = buildExcelPreview(grid42c, v42Products);
    expect(pv.mappingCore.blocking, ambCol).toBe(true);
    expect(planExcelImport(pv, v42Products, { updatePrice: true })).toEqual([]);
    const manual = buildExcelPreview(grid42c, v42Products, { 4: "cost", 5: "ignore" } as any);
    expect(planExcelImport(manual, v42Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 0 });
  });
  it.each(["Unit", "Units", "Exporter units", "Shop units", "Factory unit qty", "Outlet unit qty"])(
    "cột %s trần/SL thật không nhầm giá, SL nhập vẫn 2", (col) => {
      const grid42d: ExcelGrid = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Exporter per unit", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 5]];
      const pv = buildExcelPreview(grid42d, v42Products, { 4: "cost" } as any);
      expect(pv.rows[0].importQty, col).toBe(2);
      expect(pv.mapping.some((m) => m.header === col && m.field === "Giá khách")).toBe(false);
      const manual = buildExcelPreview(grid42d, v42Products, { 4: "cost", 5: "ignore" } as any);
      expect(planExcelImport(manual, v42Products, { updatePrice: true })[0])
        .toMatchObject({ qty: 2, cost: 210000, price: 0 });
    });

  // 3) Excel NCC họ outlet/store/shop đối chiếu chưa lưu.
  const nccCases42 = ["Wholesale", "Supplier", "Dealer", "Importer", "Distributor",
    "Vendor", "Wholesaler", "Retail", "Retailer", "Reseller"]
    .flatMap((role) => ["outlet", "store", "shop"].map((kind) => `${role} ${kind}`));
  it.each(nccCases42)("cột NCC %s mapping đối chiếu chưa lưu + info, thiếu giá vàng đúng câu", (nccCol) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "cửa hàng bán buôn chưa báo giá", "Tuấn Anh"]], v42Products);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: nccCol });
    expect(pv.rows[0].info.join(" ")).toContain("Tuấn Anh");
    expect(pv.rows[0].info.join(" ")).toMatch(/chưa lưu/);
    expect(planExcelImport(pv, v42Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 0 });
  });
  it.each(["Outlet", "Store", "Shop"])("cột %s trần mơ hồ không tự chọn NCC/giá", (col) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "Tuấn Anh"]], v42Products);
    expect(pv.mappingCore.blocking, col).toBe(true); // vòng58 hỏi ánh xạ, không bỏ lặng
  });

  // 4) Tiền tố NCC cơ sở/hộ/cửa hàng/tiệm + hoạt động + tên.
  const supCases42 = ["cơ sở", "hộ", "cửa hàng", "tiệm"]
    .flatMap((subject) => ["sản xuất", "kinh doanh", "bán buôn", "bán sỉ"]
      .map((act) => `${subject} ${act}`));
  it.each(supCases42)("lấy từ %s Tuấn Anh -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu", (role) => {
    const r = run42(`Nhập kho 10 dây X95, lấy từ ${role} Tuấn Anh, đầu vào 35k, bán ra 65k`);
    expect(r.ok, `${role} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, role).toBe("PK-X95");
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(10);
    expect(r.answer).toContain("Tuấn Anh");
    expect(r.answer).toMatch(/chưa lưu/);
    expect(r.answer).not.toContain("cơ sở");
  });
  it("tiền tố NCC khung hàng của/do...giao/trần role + tên không dính món", () => {
    for (const cmd of [
      "Nhập kho 10 dây X95, hàng của hộ kinh doanh Tuấn Anh, đầu vào 35k, bán ra 65k",
      "Nhập kho 10 dây X95, do cửa hàng bán buôn Tuấn Anh giao, đầu vào 35k, bán ra 65k",
      "Nhập kho 10 dây X95, cơ sở sản xuất Tuấn Anh giao, đầu vào 35k, bán ra 65k",
      "Nhập kho 10 dây X95, lấy từ tiệm bán sỉ Tuấn Anh, đầu vào 35k, bán ra 65k",
    ]) {
      const r = run42(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.sku, cmd).toBe("PK-X95");
      expect(r.answer, cmd).toContain("Tuấn Anh");
    }
  });
  it("nợ/ý hai/SALES tiền tố NCC cơ sở/hộ/cửa hàng/tiệm chặn", () => {
    for (const role of ["cơ sở sản xuất", "hộ kinh doanh", "cửa hàng bán buôn", "tiệm bán sỉ"]) {
      expect(run42(`Nhập kho 10 dây X95 đầu vào 35k bán ra 65k, còn thiếu tiền ${role} Tuấn Anh`).ok, role).toBe(false);
    }
    expect(run42("Nhập kho 10 dây X95, lấy từ cơ sở sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k rồi thu nợ khách Lan 500k").ok).toBe(false);
    expect(run42("Nhập kho 10 dây X95, lấy từ cơ sở sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
  });

  // 5) Sort SE theo năm đời nhất quán, tên/SKU, token nguyên vẹn.
  const lk42 = (sku: string, name: string) =>
    product({ id: sku, sku, name, kind: "pin", cost: 150000, price: 300000, qty: 2 });
  it("SE mọi năm đúng vị trí theo năm: 2020 trước 12, 2022 trước 14, 2024 trước 16 sau 15 Pro Max, 2025 trước 17, 2026 trước 18", () => {
    const items = [
      lk42("PIN-IP18", "18"), lk42("PIN-IPSE2026", "SE 2026"),
      lk42("PIN-IP17PRM", "17 Pro Max"), lk42("PIN-IPSE2025", "SE 2025"),
      lk42("PIN-IP17", "17"), lk42("PIN-IP16", "16"),
      lk42("PIN-IPSE2024", "SE 2024"), lk42("PIN-IP15PRM", "15 Pro Max"),
      lk42("PIN-IP15", "15"), lk42("PIN-IP14", "14"),
      lk42("PIN-IPSE2022", "SE 2022"), lk42("PIN-IP13PRM", "13 Pro Max"),
      lk42("PIN-IP13", "13"), lk42("PIN-IPSE2021", "SE 2021"),
      lk42("PIN-IP12PRM", "12 Pro Max"), lk42("PIN-IP12", "12"),
      lk42("PIN-IPSE2020", "SE 2020"), lk42("PIN-IP11PRM", "11 Pro Max"),
      lk42("PIN-IPSE2023", "SE 2023"), lk42("PIN-IPSE", "SE"),
      lk42("PIN-IP7PLUS", "7 Plus"),
    ];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual([
      "PIN-IPSE", "PIN-IP7PLUS", "PIN-IP11PRM", "PIN-IPSE2020",
      "PIN-IP12", "PIN-IP12PRM", "PIN-IPSE2021", "PIN-IP13",
      "PIN-IP13PRM", "PIN-IPSE2022", "PIN-IP14", "PIN-IPSE2023",
      "PIN-IP15", "PIN-IP15PRM", "PIN-IPSE2024", "PIN-IP16",
      "PIN-IPSE2025", "PIN-IP17", "PIN-IP17PRM", "PIN-IPSE2026",
      "PIN-IP18",
    ]);
    // SE 2023 trước 15, SE 2024 sau 15 Pro Max trước 16.
    expect(linhKienModelRank(lk42("PIN-IPSE2023", "SE 2023")))
      .toBeLessThan(linhKienModelRank(lk42("PIN-IP15", "15")));
    expect(linhKienModelRank(lk42("PIN-IPSE2024", "SE 2024")))
      .toBeGreaterThan(linhKienModelRank(lk42("PIN-IP14", "14")));
  });
  it("SE tên/SKU: SKU năm thắng tên SE trần, tên năm thắng SKU SE trần, SE2/SE3 đúng đời", () => {
    expect(linhKienModelRank(lk42("PIN-IPSE2024", "SE")))
      .toBe(linhKienModelRank(lk42("PIN-IPSE2024", "SE 2024")));
    expect(linhKienModelRank(lk42("PIN-IPSE", "SE 2024")))
      .toBe(linhKienModelRank(lk42("PIN-IPSE2024", "SE 2024")));
    expect(linhKienModelRank(lk42("PIN-IPSE2", "SE2")))
      .toBe(linhKienModelRank(lk42("PIN-IPSE2020", "SE 2020")));
    expect(linhKienModelRank(lk42("PIN-IPSE3", "SE3")))
      .toBe(linhKienModelRank(lk42("PIN-IPSE2022", "SE 2022")));
    const items = [
      lk42("PIN-OPRENO11", "Oppo Reno 11"), lk42("PIN-SSS24ULTRA", "Galaxy S24 Ultra"),
      lk42("PIN-IP17PRM", "17 Pro Max"), lk42("PIN-IPSE2024", "SE"),
      lk42("PIN-IP14", "14"), lk42("PIN-IP16", "16"),
    ];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual([
      "PIN-IP14", "PIN-IPSE2024", "PIN-IP16", "PIN-IP17PRM",
      "PIN-SSS24ULTRA", "PIN-OPRENO11",
    ]);
  });

  it("file gộp Exporter/Shop + Wholesale outlet + placeholder + dòng đỏ subset, dataset không đổi", () => {
    const before = JSON.stringify(v42Products);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Exporter per unit", "Shop per unit", "Wholesale outlet"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, "cửa hàng bán buôn chưa báo giá", "Tuấn Anh"],
       ["X", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v42Products, { 4: "cost", 5: "price" } as any);
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Exporter per unit" });
    expect(pv.mapping).toContainEqual({ field: "Giá khách", header: "Shop per unit" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Wholesale outlet" });
    expect(pv.rows.map((r) => r.status)).toEqual(["valid", "valid", "error"]);
    expect(pv.rows[1].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, v42Products, { updatePrice: true });
    expect(plan).toHaveLength(2);
    expect(plan[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 210000, price: 450000 });
    expect(plan[1]).toMatchObject({ sku: "PIN-IP16", qty: 2, cost: 320000, price: 0 });
    expect(JSON.stringify(v42Products)).toBe(before);
  });
});

describe("vòng 43: Excel placeholder cơ sở/hộ/xưởng báo giá + nhãn giá lặp lẻ/bán lẻ", () => {
  const v43Products: Product[] = [
    product({ id: "v43xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v43a04", sku: "PIN-SSA04", name: "A04", kind: "pin", cost: 460000, price: 650000, qty: 1 }),
  ];
  const v43Ds: StoreDataset = { rev: 1, storeId: "v43", storeName: "V43", bank: { bin: "", account: "", name: "" }, products: v43Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run43 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v43Ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

  it("Excel placeholder chủ thể × hoạt động × chưa/chờ/đang/sắp báo giá: 140 tổ hợp vàng đúng câu, mã mới trống", () => {
    const subjects = ["cơ sở", "hộ", "xưởng", "cửa hàng", "tiệm"];
    const activities = ["sản xuất", "chế tạo", "kinh doanh", "bán buôn", "bán sỉ", "phân phối", "nhập khẩu"];
    const timings = ["chưa", "chờ", "đang", "sắp"];
    let count = 0;
    for (const s of subjects) for (const a of activities) for (const t of timings) {
      const missing = `${s} ${a} ${t} báo giá`;
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v43Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v43Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(140);
  });
  it("Excel placeholder cơ sở/hộ/xưởng: SKU cũ giữ giá cũ/kho chưa giá trống, NCC outlet/store/shop mapping giữ", () => {
    for (const missing of ["cơ sở sản xuất chưa báo giá", "hộ kinh doanh chờ báo giá", "xưởng chế tạo sắp báo giá"]) {
      const pvOld = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["A04", "Pin", "PIN-SSA04", 2, 460000, missing]], v43Products);
      expect(pvOld.rows[0].status, missing).toBe("valid");
      // SKU cũ đã có giá: lấy/giữ giá hiện tại, không cảnh báo thiếu.
      expect(planExcelImport(pvOld, v43Products, { updatePrice: true })[0]?.price, missing).toBe(650000);
      const pvXs = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], v43Products);
      expect(planExcelImport(pvXs, v43Products, { updatePrice: true })[0]?.price, missing).toBe(0);
    }
    for (const nccCol of ["Distributor outlet", "Vendor store", "Wholesaler shop", "Retailer outlet",
      "Reseller store", "Trading shop", "Distribution outlet", "Importing store",
      "Exporter outlet", "Manufacturer store"]) {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "cơ sở sản xuất chưa báo giá", "Tuấn Anh"]], v43Products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    }
  });
  it("Excel placeholder rác kèm số/chữ lạ vẫn đỏ plan rỗng", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const bad of [
      "cơ sở sản xuất chưa báo giá 123", "hộ kinh doanh chờ báo giá đẹp",
      "xưởng sản xuất chưa báo giá abc", "cơ sở chế tạo đang báo giá khách quen",
      "tiệm phân phối sắp báo giá 210k5", "giá khách abc",
    ]) {
      const pv = buildExcelPreview([head, ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], v43Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v43Products, { updatePrice: true }), bad).toHaveLength(0);
    }
  });
  it("nhãn giá lặp lẻ/bán lẻ mọi thứ tự chặn hỏi rõ, không tạo nháp", () => {
    for (const label of [
      "giá lẻ lẻ niêm yết chốt cuối", "giá bán lẻ bán lẻ niêm yết chốt cuối",
      "giá lẻ bán lẻ niêm yết chốt cuối", "giá bán lẻ lẻ niêm yết chốt cuối",
      "giá niêm yết lẻ lẻ chốt cuối", "giá lẻ niêm yết lẻ chốt cuối",
      "giá cuối lẻ lẻ niêm yết chốt", "giá lẻ cuối cùng bán lẻ niêm yết",
      "đơn giá lẻ lẻ chốt cuối", "lẻ lẻ niêm yết chốt cuối",
      "bán lẻ bán lẻ niêm yết chốt cuối", "giá cố định lẻ bán lẻ chốt",
      "giá lẻ lẻ", "giá bán lẻ bán lẻ",
    ]) {
      const cmd = `Nhập kho 12 pin XS, vốn 150k, ${label} mỗi viên 300k`;
      const r = run43(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
      expect(r.draft, cmd).toBeNull();
    }
    expect(run43("Nhập kho 12 pin XS, vốn 150k, giá lẻ lẻ niêm yết chốt cuối mỗi viên 300k", false).ok).toBe(false);
  });
  it("nhãn giá đúng một lần mọi thứ tự + đuôi khách lẻ vẫn 300k/150k đúng SKU/SL", () => {
    for (const label of [
      "giá lẻ niêm yết chốt cuối", "giá bán lẻ niêm yết chốt cuối",
      "giá niêm yết bán lẻ cuối chốt", "giá cuối cùng lẻ cố định chốt",
      "giá lẻ niêm yết chốt cuối cho khách lẻ", "giá bán lẻ cho khách lẻ",
    ]) {
      const cmd = `Nhập kho 12 pin XS, vốn 150k, ${label} mỗi viên 300k`;
      const r = run43(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.sku, cmd).toBe("PIN-IPXS");
      expect(r.draft?.preview?.cost ?? r.draft?.cost, cmd).toBe(150000);
      expect(r.draft?.preview?.price, cmd).toBe(300000);
    }
  });
  it("nhãn đúng vẫn chặn thiếu SL/không chia hết/lệch/ý hai/SALES/residual lạ", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng vốn cả lô này 300k, giá lẻ niêm yết chốt cuối 450k",
      "Nhập kho 7 pin XS, tổng vốn cả lô này 1.000.000đ, giá lẻ niêm yết chốt cuối 300k",
      "Nhập kho 12 pin XS, tổng vốn cả lô này 1,8 triệu, vốn từng viên 160k, giá lẻ niêm yết chốt cuối 300k",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá lẻ niêm yết chốt cuối mỗi viên 300k rồi thu nợ khách Lan 500k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết chốt cuối đẹp mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết chốt cuối cho khách quen mỗi viên 300k",
    ]) expect(run43(cmd).ok, `${cmd} :: ${run43(cmd).answer}`).toBe(false);
    expect(run43("Nhập kho 12 pin XS, giá lẻ niêm yết chốt cuối mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });
});

describe("vòng 44: chủ thể kho/chi nhánh/showroom/siêu thị/trung tâm/quầy/văn phòng + lặp bán + SE token + nhãn F", () => {
  const v44Products: Product[] = [
    product({ id: "v44xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v44a65", sku: "PIN-SSA65", name: "A65", kind: "pin", cost: 470000, price: 790000, qty: 1 }),
    product({ id: "v44day", sku: "PK-X97", name: "Dây X97", kind: "phu_kien", cost: 37000, price: 69000, qty: 10 }),
  ];
  const v44Ds: StoreDataset = { rev: 1, storeId: "v44", storeName: "V44", bank: { bin: "", account: "", name: "" }, products: v44Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run44 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v44Ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
  const head44 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

  it("Excel placeholder chủ thể mới × hoạt động × chưa/chờ/đang/sắp báo giá vàng đúng câu, mã mới trống/SKU cũ giữ giá", () => {
    const subjects = ["kho hàng", "chi nhánh", "showroom", "siêu thị", "trung tâm", "quầy", "tổng kho", "văn phòng"];
    const activities = ["phân phối", "bán buôn", "bán lẻ", "bán sỉ", "điện máy", "đại diện", "nhập khẩu", "kinh doanh"];
    const timings = ["chưa", "chờ", "đang", "sắp"];
    let count = 0;
    for (const s of subjects) for (const a of activities) for (const t of timings) {
      const missing = `${s} ${a} ${t} báo giá`;
      const pv = buildExcelPreview([head44, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v44Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v44Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(256);
    for (const missing of ["warehouse chưa báo giá", "branch chờ báo giá", "depot chưa báo giá",
      "center chưa báo giá", "supermarket chờ báo giá", "outlet chưa báo giá", "store chưa báo giá",
      "counter chưa báo giá", "office chưa báo giá", "kho hàng phân phối đang chờ báo giá",
      "chi nhánh nhập khẩu sắp báo giá", "trung tâm bán sỉ đang báo giá"]) {
      const pv = buildExcelPreview([head44, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v44Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    }
    const pvOld = buildExcelPreview([head44, ["A65", "Pin", "PIN-SSA65", 2, 470000, "kho hàng phân phối chưa báo giá"]], v44Products);
    expect(pvOld.rows[0].status).toBe("valid");
    expect(planExcelImport(pvOld, v44Products, { updatePrice: true })[0]?.price).toBe(790000);
  });
  it("Excel placeholder chủ thể mới rác kèm số/chữ lạ vẫn đỏ plan rỗng", () => {
    for (const bad of ["kho hàng phân phối chưa báo giá 123", "chi nhánh bán buôn chờ báo giá đẹp",
      "showroom bán lẻ chưa báo giá abc", "siêu thị điện máy chờ báo giá xyz",
      "trung tâm phân phối chưa báo giá khách quen", "quầy bán buôn chưa báo giá 450k",
      "tổng kho chưa báo giá liên hệ 0901234567", "văn phòng đại diện chưa báo giá đẹp"]) {
      const pv = buildExcelPreview([head44, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v44Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v44Products, { updatePrice: true }), bad).toHaveLength(0);
    }
  });
  it("Excel cột NCC chủ thể EN/VN × outlet/store/shop/hoạt động mapping đối chiếu chưa lưu, thiếu giá vàng", () => {
    const enCols = ["Warehouse", "Branch", "Showroom", "Supermarket", "Depot", "Center", "Centre",
      "Hypermarket", "Mall", "Counter", "Office"]
      .flatMap((s) => ["outlet", "store", "shop"].map((k) => `${s} ${k}`));
    const vnCols = ["Kho hàng phân phối", "Chi nhánh bán buôn", "Showroom bán lẻ", "Siêu thị điện máy",
      "Trung tâm phân phối", "Quầy bán buôn", "Tổng kho", "Văn phòng đại diện",
      "Kho phân phối", "Chi nhánh phân phối", "Warehouse", "Branch", "Showroom", "Supermarket", "Depot", "Siêu thị", "Chi nhánh"];
    for (const nccCol of [...enCols, ...vnCols]) {
      const pv = expectSupplierCol([[...head44, nccCol], ["XS", "Pin", "PIN-IPXS", 2, 210000, "kho hàng phân phối chưa báo giá", "Tuấn Anh"]], v44Products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, nccCol).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(pv.mapping, nccCol).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: nccCol });
      expect(pv.rows[0].info.join(" "), nccCol).toContain("Tuấn Anh");
      expect(pv.rows[0].info.join(" "), nccCol).toMatch(/chưa lưu/);
    }
  });
  it("Excel cột giá thượng nguồn warehouse/branch/depot × price/per unit/each/unit là Giá gốc, hạ nguồn showroom/supermarket là Giá khách", () => {
    const forms = (role: string) => [`${role} price`, `${role} per unit`, `${role} each`,
      `${role} unit`, `${role} unit price`, `Unit ${role}`, `${role} pricing`];
    for (const costCol of ["Warehouse", "Branch", "Depot", "Distribution center"].flatMap(forms)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, "Showroom price"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v44Products, costCol, "Showroom price");
      expect(pv.rows[0].status, `${costCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, costCol).toContainEqual({ field: "Giá gốc", header: costCol });
      expect(pv.mapping, costCol).toContainEqual({ field: "Giá khách", header: "Showroom price" });
      expect(planExcelImport(pv, v44Products, { updatePrice: true })[0], costCol)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    for (const priceCol of ["Showroom", "Supermarket", "Hypermarket", "Store", "Mall", "Counter"].flatMap(forms)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Warehouse price", priceCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v44Products, "Warehouse price", priceCol);
      expect(pv.rows[0].status, `${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, priceCol).toContainEqual({ field: "Giá gốc", header: "Warehouse price" });
      expect(pv.mapping, priceCol).toContainEqual({ field: "Giá khách", header: priceCol });
      expect(planExcelImport(pv, v44Products, { updatePrice: true })[0], priceCol)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    for (const costCol of ["Giá kho", "Giá tổng kho", "Giá kho phân phối", "Giá trung tâm phân phối",
      "Giá chi nhánh", "Giá văn phòng đại diện", "Giá bán buôn", "Giá phân phối", "Giá đại lý"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, "Giá showroom"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v44Products, costCol, "Giá showroom");
      expect(pv.mapping, costCol).toContainEqual({ field: "Giá gốc", header: costCol });
      expect(planExcelImport(pv, v44Products, { updatePrice: true })[0], costCol)
        .toMatchObject({ cost: 210000, price: 450000 });
    }
    for (const priceCol of ["Giá showroom", "Giá siêu thị", "Giá quầy bán lẻ", "Giá điểm bán lẻ", "Giá cửa hàng bán lẻ"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá kho", priceCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v44Products, "Giá kho", priceCol);
      expect(pv.mapping, priceCol).toContainEqual({ field: "Giá khách", header: priceCol });
      expect(planExcelImport(pv, v44Products, { updatePrice: true })[0], priceCol)
        .toMatchObject({ cost: 210000, price: 450000 });
    }
  });
  it("Excel cột giá center/office/trung tâm/văn phòng/quầy trần + hai phía ngược mơ hồ đối chiếu, không lặng chọn phía", () => {
    for (const ambCol of ["Center price", "Center per unit", "Center each", "Center unit",
      "Office price", "Giá trung tâm", "Giá văn phòng", "Giá quầy",
      "Branch store price", "Depot shop per unit",
      "Supermarket warehouse price", "Showroom depot each", "Giá chi nhánh bán lẻ"]) {
      const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", ambCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v44Products);
      expect(pv.mappingCore.blocking, ambCol).toBe(true);
      expect(planExcelImport(pv, v44Products, { updatePrice: true }), ambCol).toEqual([]);
      const manualAmb = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", ambCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v44Products, { 5: "ignore" } as any);
      expect(planExcelImport(manualAmb, v44Products, { updatePrice: true })[0], ambCol)
        .toMatchObject({ cost: 210000, price: 0 });
    }
  });
  it("tiền tố NCC chủ thể mới mọi khung ghi nhận đúng tên chưa lưu, nợ/SALES chặn", () => {
    const roles = ["chi nhánh bán buôn", "showroom bán lẻ", "siêu thị điện máy", "trung tâm phân phối",
      "quầy bán buôn", "văn phòng đại diện", "kho hàng phân phối", "kho phân phối", "tổng kho",
      "chi nhánh", "showroom", "siêu thị", "warehouse outlet", "branch store", "depot shop", "supermarket outlet"];
    for (const role of roles) {
      for (const frame of [`lấy từ ${role} Tuấn Anh`, `hàng của ${role} Tuấn Anh`, `do ${role} Tuấn Anh giao`]) {
        const cmd = `Nhập kho 10 dây X97, ${frame}, đầu vào 37k, bán ra 69k`;
        const r = run44(cmd);
        expectSubjectCmd(r, cmd, "PK-X97", 10);
      }
    }
    for (const role of ["chi nhánh bán buôn", "showroom bán lẻ", "siêu thị điện máy", "kho hàng phân phối"]) {
      expect(run44(`Nhập kho 10 dây X97 đầu vào 37k bán ra 69k, còn thiếu tiền ${role} Tuấn Anh`).ok, role).toBe(false);
    }
    expect(run44("Nhập kho 10 dây X97, lấy từ chi nhánh bán buôn Tuấn Anh, đầu vào 37k, bán ra 69k", false).ok).toBe(false);
    expect(run44("Nhập kho 10 dây X97, lấy từ showroom bán lẻ Tuấn Anh, đầu vào 37k, bán ra 69k rồi thu nợ khách Lan 500k").ok).toBe(false);
  });
  it("nhãn giá lặp bán/bán lẻ/lẻ đầu nhãn chặn hỏi rõ, đuôi bán cho khách lẻ giữ nguyên", () => {
    for (const label of ["giá bán bán lẻ niêm yết chốt cuối", "bán bán lẻ niêm yết chốt cuối",
      "đơn giá bán bán lẻ niêm yết chốt cuối", "giá bán bán niêm yết chốt cuối",
      "giá bán lẻ bán niêm yết chốt cuối", "giá lẻ bán niêm yết chốt cuối",
      "giá niêm yết bán bán lẻ chốt cuối", "bán bán niêm yết chốt cuối",
      "giá bán bán lẻ", "giá lẻ bán bán lẻ niêm yết"]) {
      const cmd = `Nhập kho 12 pin XS, vốn 150k, ${label} mỗi viên 300k`;
      const r = run44(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
      expect(r.draft, cmd).toBeNull();
    }
    for (const label of ["giá bán cuối lẻ niêm yết chốt", "giá lẻ bán cho khách lẻ",
      "giá bán lẻ cho khách lẻ", "giá bán lẻ niêm yết chốt cuối cho người mua lẻ"]) {
      const cmd = `Nhập kho 12 pin XS, vốn 150k, ${label} mỗi viên 300k`;
      const r = run44(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.preview?.price, cmd).toBe(300000);
      expect(r.draft?.preview?.cost ?? r.draft?.cost, cmd).toBe(150000);
    }
  });
  it("sort SE token năm nguyên vẹn: SE202/SE20245/SE2024x hạng 900, SE/SE2/SE3/SE năm đúng hạng", () => {
    const lk44 = (sku: string, name: string) =>
      product({ id: sku, sku, name, kind: "pin", cost: 150000, price: 300000, qty: 2 });
    for (const [sku, name] of [["PIN-IPSE202", "SE202"], ["PIN-IPSE20245", "SE20245"],
      ["PIN-IPSE2024X", "SE2024x"], ["PIN-IPSE202", "SE 202"], ["PIN-IPSE20245", "SE 20245"],
      ["PIN-IPSE2024X", "SE 2024x"], ["PIN-IPSE1899", "SE1899"], ["PIN-IPSE2015", "SE2015"],
      ["PIN-IPSE9999", "SE9999"], ["PIN-IPSE20245", "SE"]] as const) {
      expect(linhKienModelRank(lk44(sku, name)), `${sku}/${name}`).toBe(900);
    }
    expect(linhKienModelRank(lk44("PIN-IPSE", "SE"))).toBe(0.2);
    expect(linhKienModelRank(lk44("PIN-IPSE2", "SE2"))).toBeLessThan(linhKienModelRank(lk44("PIN-IP12", "12")));
    expect(linhKienModelRank(lk44("PIN-IPSE3", "SE3"))).toBeLessThan(linhKienModelRank(lk44("PIN-IP14", "14")));
    expect(linhKienModelRank(lk44("PIN-IPSE2024", "SE 2024"))).toBeGreaterThan(linhKienModelRank(lk44("PIN-IP15PRM", "15 Pro Max")));
    expect(linhKienModelRank(lk44("PIN-IPSE2024", "SE 2024"))).toBeLessThan(linhKienModelRank(lk44("PIN-IP16", "16")));
    const items = [lk44("PIN-IPSE20245", "SE20245"), lk44("PIN-OPRENO11", "Oppo Reno 11"),
      lk44("PIN-IP17PRM", "17 Pro Max"), lk44("PIN-IPSE2027", "SE 2027"), lk44("PIN-IP19", "19")];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual([
      "PIN-IP17PRM", "PIN-IPSE2027", "PIN-IP19", "PIN-OPRENO11", "PIN-IPSE20245",
    ]);
  });
  it("Robot đầu vào nhãn F lời/tiền vào két/lời ròng sau chi + kỳ trả báo cáo tháng làm việc, SALES không lộ", () => {
    for (const q of ["lời tháng này", "tiền vào két tháng này", "lời ròng sau chi tháng này",
      "lãi ròng sau chi tháng này", "thu vào két tháng này", "doanh thu theo tháng làm việc",
      "lời theo tháng làm việc", "đã thu theo tháng làm việc", "tiền vào két",
      "lời tháng 11", "tiền vào két tháng 11/2026", "lời năm nay",
      "doanh thu bán hàng tháng này", "lời bán hàng tháng này", "lợi nhuận tháng này", "lãi tháng này"]) {
      const r = run44(q);
      expect(r.answer, q).not.toContain("Ngày gốc");
      expect(r.answer, q).toMatch(/tháng làm việc|tiền vào két|lời ròng sau chi/i);
      const sales = run44(q, false);
      expect(sales.ok, q).toBe(false);
      expect(sales.answer, q).not.toMatch(/vốn|giá gốc|lời ròng sau chi \d/i);
    }
  });
});

describe("vòng 45: chủ thể cửa hiệu/gian hàng/sạp/ki ốt/chợ đầu mối/trạm/hệ thống/chuỗi + terminal/hub/gallery/plaza/mart/kiosk + mơ hồ location/site/venue + lặp bán không kề + thu kỳ", () => {
  const v45Products: Product[] = [
    product({ id: "v45xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v45a67", sku: "PIN-SSA67", name: "A67", kind: "pin", cost: 490000, price: 820000, qty: 1 }),
    product({ id: "v45reno27", sku: "PIN-OPRENO27", name: "Reno 27", kind: "pin", cost: 470000, price: 0, qty: 0 }),
    product({ id: "v45day", sku: "PK-X98", name: "Dây X98", kind: "phu_kien", cost: 38000, price: 72000, qty: 10 }),
  ];
  const v45Ds: StoreDataset = { rev: 1, storeId: "v45", storeName: "V45", bank: { bin: "", account: "", name: "" }, products: v45Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run45 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v45Ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
  const head45 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

  it("Excel placeholder chủ thể mới VN × hoạt động × chưa/chờ + EN × pending/awaiting vàng đúng câu, mã mới trống/SKU cũ giữ 820k, rác đỏ", () => {
    const subjects = ["cửa hiệu", "hiệu buôn", "gian hàng", "sạp hàng", "sạp", "ki ốt", "chợ đầu mối", "trạm", "hệ thống", "chuỗi", "chuỗi cửa hàng"];
    const activities = ["phân phối", "bán buôn", "bán lẻ", "điện máy"];
    const timings = ["chưa", "chờ"];
    let count = 0;
    for (const s of subjects) for (const a of activities) for (const t of timings) {
      const missing = `${s} ${a} ${t} báo giá`;
      const pv = buildExcelPreview([head45, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v45Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v45Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(88);
    const enSubjects = ["terminal", "hub", "gallery", "kiosk", "plaza", "mart", "boutique", "franchise",
      "booth", "stall", "market", "bazaar", "arcade", "emporium", "pavilion", "venue", "site", "location"];
    const enForms = ["pending quotation", "awaiting price", "price pending", "awaiting quotation", "pending price", "awaiting price quote"];
    let enCount = 0;
    for (const s of enSubjects) for (const f of enForms) {
      const missing = `${s} ${f}`;
      const pv = buildExcelPreview([head45, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v45Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v45Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      enCount++;
    }
    expect(enCount).toBe(108);
    const pvOld = buildExcelPreview([head45, ["A67", "Pin", "PIN-SSA67", 2, 490000, "gian hàng bán lẻ chờ báo giá"]], v45Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v45Products, { updatePrice: true })[0]?.price).toBe(820000);
    for (const bad of ["cửa hiệu bán lẻ chưa báo giá 123", "gian hàng bán lẻ chờ báo giá đẹp",
      "terminal pending quotation abc", "kiosk awaiting quotation 450k",
      "chợ đầu mối chờ báo giá liên hệ 0901234567", "hub awaiting price xyz",
      "chuỗi cửa hàng chưa báo giá 820k", "plaza pending price đẹp"]) {
      const pv = buildExcelPreview([head45, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v45Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v45Products, { updatePrice: true }), bad).toHaveLength(0);
    }
  });
  it("Excel cột NCC chủ thể mới EN outlet/store/shop + trần + VN mapping đối chiếu chưa lưu, Sạp hàng không thành SL", () => {
    const en = ["Terminal", "Hub", "Gallery", "Plaza", "Mart", "Kiosk", "Boutique", "Franchise",
      "Booth", "Stall", "Market", "Bazaar", "Arcade", "Emporium", "Pavilion"];
    const cols = [...en.flatMap((s) => [`${s} outlet`, `${s} store`, `${s} shop`, s]),
      "Cửa hiệu", "Hiệu buôn", "Gian hàng", "Sạp hàng", "Sạp", "Ki ốt", "Chợ đầu mối",
      "Trạm phân phối", "Trạm", "Hệ thống bán lẻ", "Hệ thống", "Chuỗi cửa hàng", "Chuỗi",
      "Cửa hiệu bán lẻ", "Gian hàng bán lẻ", "Sạp bán buôn", "Ki ốt điện máy", "Hệ thống phân phối"];
    for (const nccCol of cols) {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "gian hàng bán lẻ chờ báo giá", "Tuấn Anh"]], v45Products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, nccCol).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(pv.mapping, nccCol).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: nccCol });
      expect(pv.mapping.some((m) => m.header === nccCol && m.field.includes("SL")), nccCol).toBe(false);
      expect(pv.rows[0].issues.join(" "), nccCol).toMatch(/chưa lưu/);
    }
  });
  it("Excel cột giá thượng/hạ nguồn chủ thể mới × price/pricing/per unit/each/unit đúng phía vốn/khách, mơ hồ location/site/venue/địa điểm + hai phía ngược đối chiếu", () => {
    const forms = (s: string) => [`${s} price`, `${s} pricing`, `${s} per unit`, `${s} each`,
      `${s} unit`, `${s} unit price`, `Unit ${s.toLowerCase()}`];
    for (const costCol of ["Terminal", "Hub"].flatMap(forms)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, "Gallery price"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v45Products, costCol, "Gallery price");
      expect(pv.mapping, costCol).toContainEqual({ field: "Giá gốc", header: costCol });
      expect(pv.mapping, costCol).toContainEqual({ field: "Giá khách", header: "Gallery price" });
      expect(planExcelImport(pv, v45Products, { updatePrice: true })[0], costCol)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    for (const priceCol of ["Gallery", "Plaza", "Mart", "Kiosk", "Boutique", "Franchise",
      "Booth", "Stall", "Market", "Bazaar", "Arcade", "Emporium", "Pavilion"].flatMap(forms)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Terminal price", priceCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v45Products, "Terminal price", priceCol);
      expect(pv.mapping, priceCol).toContainEqual({ field: "Giá gốc", header: "Terminal price" });
      expect(pv.mapping, priceCol).toContainEqual({ field: "Giá khách", header: priceCol });
      expect(planExcelImport(pv, v45Products, { updatePrice: true })[0], priceCol)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    for (const costCol of ["Giá chợ đầu mối", "Giá đầu mối", "Giá trạm phân phối", "Giá trạm", "Giá hiệu buôn"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, "Giá cửa hiệu"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v45Products, costCol, "Giá cửa hiệu");
      expect(pv.mapping, costCol).toContainEqual({ field: "Giá gốc", header: costCol });
      expect(planExcelImport(pv, v45Products, { updatePrice: true })[0], costCol)
        .toMatchObject({ cost: 210000, price: 450000 });
    }
    for (const priceCol of ["Giá cửa hiệu", "Giá gian hàng", "Giá ki ốt", "Giá chuỗi cửa hàng",
      "Giá chuỗi", "Giá hệ thống bán lẻ", "Giá sạp hàng", "Giá sạp"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá chợ đầu mối", priceCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v45Products, "Giá chợ đầu mối", priceCol);
      expect(pv.mapping, priceCol).toContainEqual({ field: "Giá khách", header: priceCol });
      expect(planExcelImport(pv, v45Products, { updatePrice: true })[0], priceCol)
        .toMatchObject({ cost: 210000, price: 450000 });
    }
    for (const ambCol of ["Location price", "Location per unit", "Location each", "Site price",
      "Site per unit", "Venue price", "Venue each", "Place price", "Giá địa điểm",
      "Terminal outlet price", "Hub shop per unit", "Gallery warehouse price",
      "Giá trạm bán lẻ", "Giá gian hàng phân phối"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", ambCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v45Products);
      expect(pv.mapping.some((m) => m.header === ambCol && (m.field === "Giá gốc" || m.field === "Giá khách" || m.field === "Vị trí")), ambCol).toBe(false);
      expect(pv.mappingCore.blocking, ambCol).toBe(true);
      expect(planExcelImport(pv, v45Products, { updatePrice: true }), ambCol).toEqual([]);
    }
  });
  it("tiền tố NCC chủ thể mới mọi khung lấy từ/hàng của/do giao ghi nhận chưa lưu, nợ/SALES/ý hai chặn", () => {
    const roles = ["cửa hiệu bán lẻ", "hiệu buôn phân phối", "gian hàng bán lẻ", "sạp bán buôn",
      "sạp hàng", "ki ốt điện máy", "chợ đầu mối", "trạm phân phối", "hệ thống bán lẻ",
      "chuỗi cửa hàng", "terminal outlet", "hub store", "gallery shop", "plaza outlet",
      "mart shop", "kiosk outlet", "boutique store", "franchise shop"];
    for (const role of roles) {
      for (const frame of [`lấy từ ${role} Tuấn Anh`, `hàng của ${role} Tuấn Anh`, `do ${role} Tuấn Anh giao`]) {
        const cmd = `Nhập kho 10 dây X98, ${frame}, đầu vào 38k, bán ra 72k`;
        const r = run45(cmd);
        expectSubjectCmd(r, cmd, "PK-X98", 10);
      }
    }
    for (const role of ["gian hàng", "cửa hiệu bán lẻ", "chợ đầu mối", "chuỗi cửa hàng"]) {
      expect(run45(`Nhập kho 10 dây X98 đầu vào 38k bán ra 72k, còn thiếu tiền ${role} Tuấn Anh`).ok, role).toBe(false);
    }
    expect(run45("Nhập kho 10 dây X98, lấy từ gian hàng bán lẻ Tuấn Anh, đầu vào 38k, bán ra 72k", false).ok).toBe(false);
    expect(run45("Nhập kho 10 dây X98, lấy từ gian hàng bán lẻ Tuấn Anh, đầu vào 38k, bán ra 72k rồi thu nợ khách Lan 500k").ok).toBe(false);
  });
  it("nhãn giá lặp bán không kề mọi vị trí chặn hỏi rõ, nhãn đúng lẻ trần/đuôi khách lẻ giữ nguyên", () => {
    for (const label of ["giá bán niêm yết bán lẻ chốt cuối", "giá bán cố định bán lẻ chốt cuối",
      "giá bán chốt bán lẻ niêm yết cuối", "đơn giá bán niêm yết bán lẻ chốt cuối",
      "bán niêm yết bán lẻ chốt cuối", "giá niêm yết bán chốt cuối",
      "giá lẻ niêm yết bán chốt cuối", "giá cố định bán niêm yết chốt cuối",
      "giá bán cuối cùng bán lẻ niêm yết chốt"]) {
      const cmd = `Nhập kho 12 pin XS, vốn 150k, ${label} mỗi viên 300k`;
      const r = run45(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
      expect(r.draft, cmd).toBeNull();
    }
    for (const label of ["giá bán niêm yết lẻ chốt cuối", "giá bán cuối lẻ niêm yết chốt",
      "giá niêm yết bán lẻ chốt cuối", "giá lẻ bán cho khách lẻ",
      "bán lẻ niêm yết chốt cuối", "giá bán lẻ niêm yết chốt cuối cho người mua lẻ"]) {
      const cmd = `Nhập kho 12 pin XS, vốn 150k, ${label} mỗi viên 300k`;
      const r = run45(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.preview?.price, cmd).toBe(300000);
      expect(r.draft?.preview?.cost ?? r.draft?.cost, cmd).toBe(150000);
    }
  });
  it("Robot thu/tiền thu/đã thu/thu vào/tiền vào + kỳ trả nhãn F tháng làm việc/tiền vào két, SALES khóa, ý hai/thu nợ chặn", () => {
    for (const q of ["thu tháng này", "tiền thu tháng này", "đã thu tháng này", "thu năm nay",
      "thu tháng 11", "tiền thu tháng trước", "đã thu năm nay", "thu vào tháng này",
      "tiền vào tháng này", "tháng này đã thu", "tháng 11 tiền thu", "năm nay thu được",
      "thu theo tháng làm việc", "lời tháng này", "doanh thu tháng này"]) {
      const r = run45(q);
      expect(r.answer, q).not.toContain("Ngày gốc");
      expect(r.answer, q).toMatch(/tháng làm việc|tiền vào két|lời ròng sau chi/i);
      const sales = run45(q, false);
      expect(sales.ok, q).toBe(false);
      expect(sales.answer, q).not.toMatch(/vốn|giá gốc|lời ròng sau chi \d/i);
    }
    expect(run45("thu tháng này rồi bán 1 dây X98").ok).toBe(false);
    expect(run45("thu nợ khách Lan tháng này").answer).not.toMatch(/tháng làm việc/);
  });
  it("3 đường Reno 27 gian hàng + placeholder cùng SKU/vàng, dataset không đổi trước xác nhận", () => {
    const before = JSON.stringify(v45Products);
    const cmd = run45("Nhập kho 2 pin Oppo Reno 27, lấy từ gian hàng bán lẻ Tuấn Anh, vốn 470k");
    expectSubjectCmd(cmd, "Nhập kho 2 pin Oppo Reno 27, lấy từ gian hàng bán lẻ Tuấn Anh, vốn 470k", "PIN-OPRENO27", 2);
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Gian hàng"],
       ["Oppo Reno 27", "Pin", "PIN-OPRENO27", 2, 470000, "gian hàng bán lẻ chờ báo giá", "Tuấn Anh"]], v45Products, { 4: "cost", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Gian hàng" });
    const form = validateImportRow({ name: "Oppo Reno 27", kind: "pin", sku: "PIN-OPRENO27", existingId: "v45reno27", importQty: 2, cost: 470000, price: null } as any, v45Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO27", currentQty: 0, importQty: 2, afterQty: 2, cost: 470000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v45Products)).toBe(before);
  });
});

describe("vòng 46: chủ thể nhà kho/quầy hàng/hội chợ/chợ phiên/sàn giao dịch/trung tâm mua sắm/khu thương mại + merchant/storefront/convenience/corner/flagship/pop-up/distribution centre/department store + lặp giá không kề + thu/lời kỳ đảo vị trí", () => {
  const v46Products: Product[] = [
    product({ id: "v46xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v46a69", sku: "PIN-SSA69", name: "A69", kind: "pin", cost: 510000, price: 850000, qty: 1 }),
    product({ id: "v46reno29", sku: "PIN-OPRENO29", name: "Reno 29", kind: "pin", cost: 490000, price: 0, qty: 0 }),
    product({ id: "v46day", sku: "PK-X97", name: "Dây X97", kind: "phu_kien", cost: 37000, price: 71000, qty: 10 }),
    product({ id: "v46p11", sku: "PIN-IP11", name: "11", kind: "pin", cost: 220000, price: 450000, qty: 2 }),
  ];
  const v46Ds: StoreDataset = { rev: 1, storeId: "v46", storeName: "V46", bank: { bin: "", account: "", name: "" }, products: v46Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run46 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v46Ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
  const head46 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

  it("Excel placeholder chủ thể lân cận VN × hoạt động × chưa/chờ + EN × pending/awaiting vàng đúng câu, mã mới trống/SKU cũ giữ 850k, rác đỏ", () => {
    const subjects = ["nhà kho", "quầy hàng", "hội chợ", "chợ phiên", "sàn giao dịch",
      "trung tâm mua sắm", "khu thương mại", "trung tâm thương mại", "khu mua sắm",
      "phố thương mại", "chợ đêm", "chợ truyền thống", "cửa hàng tiện lợi",
      "cửa hàng bách hóa", "đại siêu thị", "sàn thương mại điện tử"];
    const activities = ["phân phối", "bán buôn", "bán lẻ", "điện máy"];
    const timings = ["chưa", "chờ"];
    let count = 0;
    for (const s of subjects) for (const a of activities) for (const t of timings) {
      const missing = `${s} ${a} ${t} báo giá`;
      const pv = buildExcelPreview([head46, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v46Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v46Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(128);
    const enSubjects = ["merchant", "storefront", "convenience store", "corner shop",
      "flagship store", "pop-up shop", "distribution centre", "distribution center",
      "department store", "marketplace", "shopping mall", "shopping centre",
      "shopping center", "retail store", "chain store", "concept store", "brand store",
      "grocery store", "general store", "discount store", "variety store"];
    const enForms = ["pending quotation", "awaiting price", "price pending", "awaiting quotation", "pending price", "awaiting price quote"];
    let enCount = 0;
    for (const s of enSubjects) for (const f of enForms) {
      const missing = `${s} ${f}`;
      const pv = buildExcelPreview([head46, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v46Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v46Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      enCount++;
    }
    expect(enCount).toBe(126);
    const pvOld = buildExcelPreview([head46, ["A69", "Pin", "PIN-SSA69", 2, 510000, "chợ phiên chờ báo giá"]], v46Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v46Products, { updatePrice: true })[0]?.price).toBe(850000);
    for (const bad of ["chợ phiên chờ báo giá 123", "sàn giao dịch chưa báo giá đẹp",
      "merchant pending price abc", "flagship store awaiting price 450k",
      "trung tâm mua sắm chờ báo giá liên hệ 0901234567", "pop-up shop pending price xyz",
      "khu thương mại chưa báo giá 850k", "department store pending price đẹp"]) {
      const pv = buildExcelPreview([head46, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v46Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v46Products, { updatePrice: true }), bad).toHaveLength(0);
    }
  });
  it("Excel cột NCC chủ thể lân cận EN outlet/store/shop/company/firm/trần + VN trần/hoạt động mapping đối chiếu chưa lưu, không bỏ lặng/không thành SL", () => {
    const en = ["Merchant", "Storefront", "Convenience store", "Corner shop", "Flagship store",
      "Pop-up shop", "Distribution centre", "Distribution center", "Department store",
      "Marketplace", "Shopping mall", "Shopping centre", "Shopping center", "Retail store",
      "Chain store", "Concept store", "Brand store", "Grocery store", "General store",
      "Discount store", "Variety store"];
    const vn = ["Nhà kho", "Quầy hàng", "Hội chợ", "Chợ phiên", "Sàn giao dịch",
      "Trung tâm mua sắm", "Khu thương mại", "Trung tâm thương mại", "Khu mua sắm",
      "Phố thương mại", "Chợ đêm", "Chợ truyền thống", "Cửa hàng tiện lợi",
      "Cửa hàng bách hóa", "Đại siêu thị", "Sàn thương mại điện tử"];
    const cols = [...en.flatMap((s) => [`${s} outlet`, `${s} store`, `${s} shop`, `${s} company`, `${s} firm`, s]),
      ...vn.flatMap((s) => [s, `${s} phân phối`, `${s} bán lẻ`])];
    for (const nccCol of cols) {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chợ phiên chờ báo giá", "Tuấn Anh"]], v46Products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, nccCol).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(pv.mapping, nccCol).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: nccCol });
      expect(pv.mapping.some((m) => m.header === nccCol && m.field.includes("SL")), nccCol).toBe(false);
      expect(pv.rows[0].issues.join(" "), nccCol).toMatch(/chưa lưu/);
    }
  });
  it("Excel cột giá thượng/hạ nguồn chủ thể lân cận × price/pricing/per unit/each/unit mọi dạng đúng phía vốn/khách, hai phía ngược mơ hồ đối chiếu", () => {
    const forms = (s: string) => [`${s} price`, `${s} pricing`, `${s} per unit`, `${s} each`,
      `${s} unit`, `${s} unit price`, `Unit ${s.toLowerCase()}`];
    for (const costCol of ["Merchant", "Distribution centre", "Distribution center"].flatMap(forms)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, "Flagship store price"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v46Products, costCol, "Flagship store price");
      expect(pv.mapping, costCol).toContainEqual({ field: "Giá gốc", header: costCol });
      expect(pv.mapping, costCol).toContainEqual({ field: "Giá khách", header: "Flagship store price" });
      expect(planExcelImport(pv, v46Products, { updatePrice: true })[0], costCol)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    for (const priceCol of ["Storefront", "Convenience store", "Corner shop", "Flagship store",
      "Pop-up shop", "Department store", "Marketplace", "Shopping mall", "Shopping centre",
      "Shopping center", "Retail store", "Chain store", "Concept store", "Brand store",
      "Grocery store", "General store", "Discount store", "Variety store"].flatMap(forms)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Merchant price", priceCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v46Products, "Merchant price", priceCol);
      expect(pv.mapping, priceCol).toContainEqual({ field: "Giá gốc", header: "Merchant price" });
      expect(pv.mapping, priceCol).toContainEqual({ field: "Giá khách", header: priceCol });
      expect(planExcelImport(pv, v46Products, { updatePrice: true })[0], priceCol)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    for (const costCol of ["Giá nhà kho", "Giá sàn giao dịch", "Giá sàn thương mại",
      "Giá sàn thương mại điện tử", "Nhà kho per unit", "Nhà kho each", "Unit nhà kho"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, "Giá quầy hàng"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v46Products, costCol, "Giá quầy hàng");
      expect(pv.mapping, costCol).toContainEqual({ field: "Giá gốc", header: costCol });
      expect(planExcelImport(pv, v46Products, { updatePrice: true })[0], costCol)
        .toMatchObject({ cost: 210000, price: 450000 });
    }
    for (const priceCol of ["Giá quầy hàng", "Giá hội chợ", "Giá chợ phiên",
      "Giá trung tâm mua sắm", "Giá khu thương mại", "Giá trung tâm thương mại",
      "Giá khu mua sắm", "Giá phố thương mại", "Giá chợ đêm", "Giá chợ truyền thống",
      "Giá cửa hàng tiện lợi", "Giá cửa hàng bách hóa", "Giá đại siêu thị",
      "Quầy hàng per unit", "Hội chợ each", "Unit quầy hàng"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá nhà kho", priceCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v46Products, "Giá nhà kho", priceCol);
      expect(pv.mapping, priceCol).toContainEqual({ field: "Giá khách", header: priceCol });
      expect(planExcelImport(pv, v46Products, { updatePrice: true })[0], priceCol)
        .toMatchObject({ cost: 210000, price: 450000 });
    }
    for (const ambCol of ["Merchant store price", "Distribution centre outlet price",
      "Flagship warehouse price", "Giá nhà kho bán lẻ", "Giá quầy hàng phân phối",
      "Giá sàn giao dịch bán lẻ", "Giá trung tâm mua sắm phân phối"]) {
      const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", ambCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v46Products);
      expect(pv.mappingCore.blocking, ambCol).toBe(true);
      expect(planExcelImport(pv, v46Products, { updatePrice: true }), ambCol).toEqual([]);
      const manualAmb = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", ambCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v46Products, { 5: "ignore" } as any);
      expect(planExcelImport(manualAmb, v46Products, { updatePrice: true })[0], ambCol)
        .toMatchObject({ cost: 210000, price: 0 });
    }
  });
  it("tiền tố NCC chủ thể lân cận mọi khung lấy từ/hàng của/do giao ghi nhận chưa lưu, nợ/SALES/ý hai chặn", () => {
    const roles = ["nhà kho", "quầy hàng", "hội chợ", "chợ phiên", "sàn giao dịch",
      "trung tâm mua sắm", "khu thương mại", "trung tâm thương mại", "khu mua sắm",
      "phố thương mại", "chợ đêm", "chợ truyền thống", "cửa hàng tiện lợi",
      "cửa hàng bách hóa", "đại siêu thị", "sàn thương mại điện tử",
      "nhà kho phân phối", "quầy hàng bán lẻ", "sàn giao dịch điện máy",
      "trung tâm mua sắm bán lẻ", "merchant", "storefront", "convenience store",
      "corner shop", "flagship store", "pop-up shop", "distribution centre",
      "department store", "marketplace", "shopping mall"];
    for (const role of roles) {
      for (const frame of [`lấy từ ${role} Tuấn Anh`, `hàng của ${role} Tuấn Anh`, `do ${role} Tuấn Anh giao`]) {
        const cmd = `Nhập kho 10 dây X97, ${frame}, đầu vào 37k, bán ra 71k`;
        const r = run46(cmd);
        expectSubjectCmd(r, cmd, "PK-X97", 10);
      }
    }
    for (const role of ["nhà kho", "quầy hàng", "sàn giao dịch", "trung tâm mua sắm", "khu thương mại", "merchant"]) {
      expect(run46(`Nhập kho 10 dây X97 đầu vào 37k bán ra 71k, còn thiếu tiền ${role} Tuấn Anh`).ok, role).toBe(false);
    }
    expect(run46("Nhập kho 10 dây X97, lấy từ nhà kho Tuấn Anh, đầu vào 37k, bán ra 71k", false).ok).toBe(false);
    expect(run46("Nhập kho 10 dây X97, lấy từ nhà kho Tuấn Anh, đầu vào 37k, bán ra 71k rồi thu nợ khách Lan 500k").ok).toBe(false);
  });
  it("nhãn giá lặp giá/đơn giá không kề mọi vị trí chặn hỏi rõ, nhãn đúng một đầu giá/đuôi khách lẻ giữ nguyên", () => {
    for (const label of ["giá lẻ giá niêm yết chốt cuối", "giá niêm yết giá lẻ chốt cuối",
      "giá bán giá lẻ niêm yết chốt cuối", "đơn giá lẻ giá niêm yết chốt cuối",
      "giá lẻ đơn giá niêm yết chốt cuối", "đơn giá bán lẻ đơn giá niêm yết chốt",
      "giá cố định giá chốt cuối lẻ", "giá chốt cuối giá lẻ niêm yết",
      "lẻ giá lẻ niêm yết chốt cuối", "bán lẻ giá bán lẻ niêm yết chốt cuối",
      "giá giá lẻ niêm yết chốt cuối", "giá bán giá bán lẻ niêm yết chốt cuối"]) {
      const cmd = `Nhập kho 12 pin XS, vốn 150k, ${label} mỗi viên 300k`;
      const r = run46(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
      expect(r.draft, cmd).toBeNull();
    }
    for (const label of ["giá lẻ niêm yết chốt cuối", "bán lẻ giá niêm yết chốt cuối",
      "lẻ niêm yết chốt cuối", "giá bán lẻ niêm yết chốt cuối cho khách lẻ",
      "đơn giá bán lẻ niêm yết chốt cuối", "giá bán niêm yết lẻ chốt cuối"]) {
      const cmd = `Nhập kho 12 pin XS, vốn 150k, ${label} mỗi viên 300k`;
      const r = run46(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.preview?.price, cmd).toBe(300000);
      expect(r.draft?.preview?.cost ?? r.draft?.cost, cmd).toBe(150000);
    }
  });
  it("Robot kỳ đứng trước + thu/lời/lãi bao nhiêu/trần trả nhãn F tháng làm việc/tiền vào két, SALES khóa, ý hai/thu nợ/ghi thu chặn", () => {
    for (const q of ["tháng này thu bao nhiêu", "năm nay thu bao nhiêu", "tháng 11 thu bao nhiêu",
      "tháng này lời bao nhiêu", "năm nay lời bao nhiêu", "hôm nay lời bao nhiêu",
      "tháng này thu", "năm nay lời", "tháng 11 lời", "tháng này thu tiền bao nhiêu",
      "tháng này lời được bao nhiêu", "tháng này lãi bao nhiêu",
      "tháng 11 lời bao nhiêu", "tiền thu tháng 11 bao nhiêu", "thu tháng 11 bao nhiêu"]) {
      const r = run46(q);
      expect(r.answer, q).not.toContain("Ngày gốc");
      expect(r.answer, q).toMatch(/tháng làm việc|tiền vào két|lời ròng sau chi/i);
      const sales = run46(q, false);
      expect(sales.ok, q).toBe(false);
      expect(sales.answer, q).not.toMatch(/vốn|giá gốc|lời ròng sau chi \d/i);
    }
    expect(run46("tháng này thu bao nhiêu rồi nhập kho 2 pin XS, vốn 210k").ok).toBe(false);
    expect(run46("tháng này lời bao nhiêu rồi bán 1 dây X97").ok).toBe(false);
    expect(run46("tháng này thu nợ bao nhiêu").answer).not.toMatch(/tháng làm việc/);
    expect(run46("tháng này thu tiền khách Lan 200k").answer).not.toMatch(/tháng làm việc/);
  });
  it("3 đường Reno 29 nhà kho + placeholder chợ phiên cùng SKU/vàng, dataset không đổi trước xác nhận", () => {
    const before = JSON.stringify(v46Products);
    const cmd = run46("Nhập kho 2 pin Oppo Reno 29, lấy từ nhà kho Tuấn Anh, vốn 490k");
    expectSubjectCmd(cmd, "Nhập kho 2 pin Oppo Reno 29, lấy từ nhà kho Tuấn Anh, vốn 490k", "PIN-OPRENO29", 2);
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Nhà kho"],
       ["Oppo Reno 29", "Pin", "PIN-OPRENO29", 2, 490000, "chợ phiên chờ báo giá", "Tuấn Anh"]], v46Products, { 4: "cost", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Nhà kho" });
    const form = validateImportRow({ name: "Oppo Reno 29", kind: "pin", sku: "PIN-OPRENO29", existingId: "v46reno29", importQty: 2, cost: 490000, price: null } as any, v46Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO29", currentQty: 0, importQty: 2, afterQty: 2, cost: 490000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v46Products)).toBe(before);
  });
});

describe("vòng 47: chủ thể tạp hóa/chợ dân sinh/cửa hàng tổng hợp/siêu thị mini/bách hóa + wholesale market/flea market/night market/trade fair/shopping arcade/outlet mall/retail park + lặp giá cách bởi bán + thu/lời quý/tuần/hôm qua", () => {
  const v47Products: Product[] = [
    product({ id: "v47xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v47a70", sku: "PIN-SSA70", name: "A70", kind: "pin", cost: 520000, price: 860000, qty: 1 }),
    product({ id: "v47reno30", sku: "PIN-OPRENO30", name: "Reno 30", kind: "pin", cost: 490000, price: 0, qty: 0 }),
    product({ id: "v47day", sku: "PK-X99", name: "Dây X99", kind: "phu_kien", cost: 39000, price: 75000, qty: 10 }),
  ];
  const v47Ds: StoreDataset = { rev: 1, storeId: "v47", storeName: "V47", bank: { bin: "", account: "", name: "" }, products: v47Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run47 = (cmd: string, admin = true, ds: StoreDataset = v47Ds) =>
    parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
  const head47 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

  it("Excel placeholder chủ thể lân cận VN × hoạt động × chưa/chờ + EN × pending/awaiting vàng đúng câu, mã mới trống/SKU cũ giữ 860k, rác đỏ", () => {
    const subjects = ["tạp hóa", "chợ dân sinh", "cửa hàng tổng hợp", "siêu thị mini",
      "bách hóa", "chợ bình dân", "tiệm tạp hóa", "cửa hàng tạp hóa", "siêu thị nhỏ", "siêu thị"];
    let count = 0;
    for (const s of subjects) for (const a of ["", " phân phối", " bán lẻ", " điện máy"]) for (const t of ["chưa", "chờ"]) {
      const missing = `${s}${a} ${t} báo giá`;
      const pv = buildExcelPreview([head47, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v47Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v47Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(80);
    const enSubjects = ["wholesale market", "wholesale centre", "wholesale center",
      "flea market", "night market", "trade fair", "trade show", "trade expo",
      "trade centre", "trade center", "shopping arcade", "shopping park",
      "shopping precinct", "outlet mall", "outlet centre", "outlet center",
      "retail park", "market hall", "supermarket", "bazaar"];
    let enCount = 0;
    for (const s of enSubjects) for (const f of ["pending quotation", "awaiting price", "price pending", "awaiting quotation", "pending price", "awaiting price quote"]) {
      const missing = `${s} ${f}`;
      const pv = buildExcelPreview([head47, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v47Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v47Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      enCount++;
    }
    expect(enCount).toBe(120);
    const pvOld = buildExcelPreview([head47, ["A70", "Pin", "PIN-SSA70", 2, 520000, "tạp hóa chưa báo giá"]], v47Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v47Products, { updatePrice: true })[0]?.price).toBe(860000);
    for (const bad of ["tạp hóa chưa báo giá 123", "chợ dân sinh chưa báo giá đẹp",
      "cửa hàng tổng hợp chờ báo giá abc", "siêu thị mini chưa báo giá 450k",
      "wholesale market awaiting quotation 0901234567", "flea market awaiting price xyz",
      "night market pending quotation đẹp", "trade fair awaiting price 123",
      "retail park pending price abc", "bách hóa chờ báo giá 860k"]) {
      const pv = buildExcelPreview([head47, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v47Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v47Products, { updatePrice: true }), bad).toHaveLength(0);
    }
  });
  it("Excel cột NCC chủ thể lân cận trần/hoạt động/outlet-store-shop-company-firm mapping đối chiếu chưa lưu, không bỏ lặng/không thành SL", () => {
    const vn = ["Tạp hóa", "Chợ dân sinh", "Cửa hàng tổng hợp", "Siêu thị mini", "Bách hóa",
      "Chợ bình dân", "Tiệm tạp hóa", "Cửa hàng tạp hóa", "Siêu thị nhỏ", "Siêu thị", "Chợ đầu mối"];
    const en = ["Wholesale market", "Wholesale centre", "Wholesale center", "Flea market",
      "Night market", "Trade fair", "Trade show", "Trade expo", "Trade centre", "Trade center",
      "Shopping arcade", "Shopping park", "Shopping precinct", "Outlet mall", "Outlet centre",
      "Outlet center", "Retail park", "Market hall", "Supermarket", "Bazaar"];
    const cols = [...vn.flatMap((s) => [s, `${s} phân phối`, `${s} bán lẻ`]),
      ...en.flatMap((s) => [s, `${s} outlet`, `${s} store`, `${s} shop`, `${s} company`, `${s} firm`])];
    for (const nccCol of cols) {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v47Products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, nccCol).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: nccCol });
      expect(pv.mapping.some((m) => m.header === nccCol && m.field.includes("SL")), nccCol).toBe(false);
      expect(pv.rows[0].issues.join(" "), nccCol).toMatch(/chưa lưu/);
      expect(planExcelImport(pv, v47Products, { updatePrice: true })[0], nccCol)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
  });
  it("Excel cột giá Wholesale market/Supermarket + họ lân cận mọi dạng đúng vốn 210k/giá 450k không đảo/bỏ lặng, hai phía ngược mơ hồ", () => {
    const forms = (s: string) => [`${s} price`, `${s} pricing`, `${s} per unit`, `${s} each`,
      `${s} unit`, `${s} unit price`, `Unit ${s.toLowerCase()}`];
    for (const costCol of ["Wholesale market", "Wholesale centre", "Wholesale center"].flatMap(forms)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, "Supermarket price"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v47Products, costCol, "Supermarket price");
      expect(pv.mapping, costCol).toContainEqual({ field: "Giá gốc", header: costCol });
      expect(pv.mapping, costCol).toContainEqual({ field: "Giá khách", header: "Supermarket price" });
      expect(planExcelImport(pv, v47Products, { updatePrice: true })[0], costCol)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    for (const priceCol of ["Supermarket", "Flea market", "Night market", "Trade fair",
      "Trade show", "Trade expo", "Trade centre", "Trade center", "Shopping arcade",
      "Shopping park", "Shopping precinct", "Outlet mall", "Outlet centre", "Outlet center",
      "Retail park", "Market hall", "Bazaar"].flatMap(forms)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Wholesale market price", priceCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v47Products, "Wholesale market price", priceCol);
      expect(pv.mapping, priceCol).toContainEqual({ field: "Giá gốc", header: "Wholesale market price" });
      expect(pv.mapping, priceCol).toContainEqual({ field: "Giá khách", header: priceCol });
      expect(planExcelImport(pv, v47Products, { updatePrice: true })[0], priceCol)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    for (const priceCol of ["Giá tạp hóa", "Giá chợ dân sinh", "Giá cửa hàng tổng hợp",
      "Giá siêu thị mini", "Giá bách hóa", "Giá chợ bình dân", "Giá tiệm tạp hóa",
      "Giá siêu thị", "Tạp hóa per unit", "Chợ dân sinh each", "Unit tạp hóa",
      "Siêu thị mini pricing", "Bách hóa unit price"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Wholesale market price", priceCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v47Products, "Wholesale market price", priceCol);
      expect(pv.mapping, priceCol).toContainEqual({ field: "Giá khách", header: priceCol });
      expect(planExcelImport(pv, v47Products, { updatePrice: true })[0], priceCol)
        .toMatchObject({ cost: 210000, price: 450000 });
    }
    for (const ambCol of ["Wholesale retail price", "Wholesale market retail price",
      "Merchant store price", "Giá tạp hóa phân phối", "Giá siêu thị mini bán buôn"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", ambCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v47Products);
      expect(pv.mapping.some((m) => m.header === ambCol && (m.field === "Giá gốc" || m.field === "Giá khách")), ambCol).toBe(false);
      expect(pv.mappingCore.blocking, ambCol).toBe(true);
    }
  });
  it("tiền tố NCC chủ thể lân cận mọi khung ghi nhận chưa lưu nháp đúng SKU/SL/tiền, nợ/SALES/ý hai chặn", () => {
    const roles = ["tạp hóa", "chợ dân sinh", "cửa hàng tổng hợp", "siêu thị mini", "bách hóa",
      "chợ bình dân", "tiệm tạp hóa", "cửa hàng tạp hóa", "siêu thị nhỏ", "siêu thị", "chợ đầu mối",
      "wholesale market", "flea market", "night market", "trade fair", "shopping arcade",
      "outlet mall", "retail park", "market hall", "supermarket", "bazaar"];
    for (const role of roles) {
      for (const frame of [`lấy từ ${role} Tuấn Anh`, `hàng của ${role} Tuấn Anh`, `do ${role} Tuấn Anh giao`]) {
        const cmd = `Nhập kho 10 dây X99, ${frame}, đầu vào 39k, bán ra 75k`;
        const r = run47(cmd);
        expectSubjectCmd(r, cmd, "PK-X99", 10);
      }
    }
    for (const role of ["tạp hóa", "chợ dân sinh", "cửa hàng tổng hợp", "siêu thị mini", "bách hóa", "wholesale market", "retail park"]) {
      expect(run47(`Nhập kho 10 dây X99 đầu vào 39k bán ra 75k, còn thiếu tiền ${role} Tuấn Anh`).ok, role).toBe(false);
    }
    expect(run47("Nhập kho 10 dây X99, lấy từ cửa hàng tổng hợp Tuấn Anh, đầu vào 39k, bán ra 75k", false).ok).toBe(false);
    expect(run47("Nhập kho 10 dây X99, lấy từ chợ dân sinh Tuấn Anh, đầu vào 39k, bán ra 75k rồi thu nợ khách Lan 500k").ok).toBe(false);
  });
  it("nhãn giá lặp giá/bán cách bởi bán mọi vị trí chặn hỏi rõ, nhãn đúng/đuôi khách lẻ giữ nguyên", () => {
    for (const label of ["giá lẻ bán giá niêm yết chốt cuối", "giá lẻ bán đơn giá niêm yết chốt cuối",
      "giá bán lẻ bán giá niêm yết chốt cuối", "giá niêm yết bán giá lẻ chốt cuối",
      "đơn giá lẻ bán giá chốt cuối", "giá cố định bán giá lẻ niêm yết",
      "lẻ niêm yết bán giá chốt cuối", "bán lẻ niêm yết bán giá chốt cuối",
      "giá chốt bán giá cuối lẻ", "giá lẻ bán giá bán lẻ niêm yết"]) {
      const cmd = `Nhập kho 12 pin XS, vốn 150k, ${label} mỗi viên 300k`;
      const r = run47(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
      expect(r.draft, cmd).toBeNull();
    }
    for (const label of ["giá lẻ niêm yết chốt cuối", "giá bán lẻ niêm yết chốt cuối",
      "giá lẻ bán cho khách lẻ", "bán lẻ giá niêm yết chốt cuối",
      "đơn giá bán lẻ niêm yết chốt cuối", "giá bán niêm yết lẻ chốt cuối"]) {
      const cmd = `Nhập kho 12 pin XS, vốn 150k, ${label} mỗi viên 300k`;
      const r = run47(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.preview?.price, cmd).toBe(300000);
    }
  });
  it("Robot quý/tuần/hôm qua + họ kỳ thu/lời trả nhãn F số clone đúng kỳ, SALES khóa, ý hai/thu nợ/ghi thu chặn", () => {
    // Vòng 51 động hóa fixture ngày: hôm nay/hôm qua theo giờ
    // Sài Gòn (todayYmd như Robot), không theo UTC — qua giao
    // thừa UTC còn 31/12 trong khi Sài Gòn đã 01/01 làm lệch 1 ngày.
    const today = todayYmd();
    const ymd = (d: Date) => d.toISOString().slice(0, 10);
    const shift = (n: number) => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d; };
    const cash = (id: string, date: string, amount: number, kind: "thu" | "chi" = "thu") =>
      ({ id, kind, amount, method: "tien_mat", date, note: "", category: "khac", rev: 1, createdAt: 1 } as any);
    const dsCash: StoreDataset = { ...v47Ds, cash: [
      cash("c1", ymd(shift(0)), 1000000), cash("c2", ymd(shift(-1)), 2000000),
      cash("c3", ymd(shift(-1)), 500000, "chi"),
    ] };
    const homQua = run47("hôm qua thu bao nhiêu", true, dsCash);
    expect(homQua.answer).toContain("tiền vào két");
    expect(homQua.answer).toContain("thu 2.000.000đ");
    expect(homQua.answer).toContain("chi 500.000đ");
    for (const q of ["quý này thu bao nhiêu", "tuần này thu bao nhiêu", "hôm qua thu bao nhiêu",
      "quý trước thu bao nhiêu", "tuần trước lời bao nhiêu", "hôm kia thu bao nhiêu",
      "thu quý này bao nhiêu", "lời tuần này bao nhiêu", "tiền thu hôm qua bao nhiêu",
      "quý này lời bao nhiêu", "tuần này lãi bao nhiêu", "quý 4 thu bao nhiêu",
      "doanh thu quý này", "doanh thu tuần này", "quý này thu", "tuần này lời"]) {
      const r = run47(q, true, dsCash);
      expect(r.answer, q).not.toContain("Ngày gốc");
      expect(r.answer, q).toMatch(/tháng làm việc|tiền vào két|lời ròng sau chi/i);
      const sales = run47(q, false, dsCash);
      expect(sales.answer, q).not.toMatch(/vốn|giá gốc|lời ròng sau chi \d/i);
    }
    expect(run47("quý này thu bao nhiêu rồi nhập kho 2 pin XS, vốn 210k").ok).toBe(false);
    expect(run47("tuần này lời bao nhiêu rồi bán 1 dây X99").ok).toBe(false);
    expect(run47("quý này thu nợ bao nhiêu").answer).not.toMatch(/tháng làm việc/);
    expect(run47("tuần này thu tiền khách Lan 200k").answer).not.toMatch(/tháng làm việc/);
    expect(run47("doanh thu đầu quý").warnings.join(" ")).toMatch(/chưa rõ quý/);
  });
  it("3 đường Reno 30 cửa hàng tổng hợp + placeholder tạp hóa + Wholesale market/Supermarket cùng SKU/vàng/giá, dataset không đổi", () => {
    const before = JSON.stringify(v47Products);
    const cmd = run47("Nhập kho 2 pin Oppo Reno 30, lấy từ cửa hàng tổng hợp Tuấn Anh, vốn 490k, giá lẻ niêm yết chốt cuối mỗi viên 830k");
    expectSubjectCmd(cmd, "Nhập kho 2 pin Oppo Reno 30, lấy từ cửa hàng tổng hợp Tuấn Anh, vốn 490k, giá lẻ niêm yết chốt cuối mỗi viên 830k", "PIN-OPRENO30", 2);
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Wholesale market price", "Giá khách", "Cửa hàng tổng hợp"],
       ["Oppo Reno 30", "Pin", "PIN-OPRENO30", 2, 490000, "tạp hóa chưa báo giá", "Tuấn Anh"]], v47Products, { 4: "cost", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Wholesale market price" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Cửa hàng tổng hợp" });
    const pvPrice = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Wholesale market price", "Supermarket price"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v47Products, { 4: "cost", 5: "price" } as any);
    expect(planExcelImport(pvPrice, v47Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    const form = validateImportRow({ name: "Oppo Reno 30", kind: "pin", sku: "PIN-OPRENO30", existingId: "v47reno30", importQty: 2, cost: 490000, price: null } as any, v47Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO30", currentQty: 0, importQty: 2, afterQty: 2, cost: 490000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v47Products)).toBe(before);
  });
});

describe("vòng 48: chủ thể chợ cóc/quê/huyện/quầy tạp hóa/tiệm bách hóa/siêu thị tổng hợp + farmers/street/mini-minimarket/grocery market/outlet village/shopping district/wholesale depot/cash and carry + nhãn bán cho khách lẻ + nửa năm này", () => {
  const v48Products: Product[] = [
    product({ id: "v48xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v48a80", sku: "PIN-SSA80", name: "A80", kind: "pin", cost: 540000, price: 890000, qty: 1 }),
    product({ id: "v48reno40", sku: "PIN-OPRENO40", name: "Reno 40", kind: "pin", cost: 510000, price: 0, qty: 0 }),
    product({ id: "v48day", sku: "PK-X99", name: "Dây X99", kind: "phu_kien", cost: 39000, price: 75000, qty: 10 }),
  ];
  const v48Ds: StoreDataset = { rev: 1, storeId: "v48", storeName: "V48", bank: { bin: "", account: "", name: "" }, products: v48Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run48 = (cmd: string, admin = true, ds: StoreDataset = v48Ds) =>
    parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
  const head48 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
  const vn48 = ["chợ cóc", "chợ quê", "chợ huyện", "chợ xã", "chợ làng", "chợ tỉnh",
    "chợ lẻ", "quầy tạp hóa", "quầy bách hóa", "tiệm bách hóa", "tiệm tổng hợp", "siêu thị tổng hợp"];
  const en48 = ["farmers market", "farmer market", "street market", "mini market",
    "minimarket", "grocery market", "outlet village", "shopping district",
    "wholesale depot", "cash and carry", "cash carry", "mini mart"];

  it("Excel placeholder chủ thể lân cận VN × hoạt động × chưa/chờ + EN × pending/awaiting vàng đúng câu, mã mới trống/SKU cũ A80 giữ 890k, rác đỏ", () => {
    let count = 0;
    for (const s of vn48) for (const a of ["", " phân phối", " bán lẻ", " điện máy"]) for (const t of ["chưa", "chờ"]) {
      const missing = `${s}${a} ${t} báo giá`;
      const pv = buildExcelPreview([head48, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v48Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v48Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(96);
    let enCount = 0;
    for (const s of en48) for (const f of ["pending quotation", "awaiting price", "price pending", "awaiting quotation", "pending price", "awaiting price quote"]) {
      const missing = `${s} ${f}`;
      const pv = buildExcelPreview([head48, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v48Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v48Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      enCount++;
    }
    expect(enCount).toBe(72);
    const pvOld = buildExcelPreview([head48, ["A80", "Pin", "PIN-SSA80", 2, 540000, "chợ cóc chưa báo giá"]], v48Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v48Products, { updatePrice: true })[0]?.price).toBe(890000);
    for (const bad of ["chợ cóc chưa báo giá 123", "chợ quê chờ báo giá đẹp",
      "quầy tạp hóa chưa báo giá abc", "tiệm bách hóa chờ báo giá 450k",
      "farmers market pending price xyz", "street market awaiting price 0901234567",
      "minimarket awaiting price đẹp", "cash and carry pending quotation 123",
      "outlet village awaiting quotation abc", "shopping district pending price 450k"]) {
      const pv = buildExcelPreview([head48, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v48Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v48Products, { updatePrice: true }), bad).toHaveLength(0);
    }
  });
  it("Excel cột NCC chủ thể lân cận trần/hoạt động/outlet-store-shop-company-firm mapping đối chiếu chưa lưu, không bỏ lặng/không thành SL", () => {
    let count = 0;
    for (const s of vn48) for (const suf of ["", " phân phối", " bán lẻ"]) {
      const col = `${s[0].toUpperCase()}${s.slice(1)}${suf}`;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v48Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    for (const s of en48) for (const suf of ["", " outlet", " store", " shop", " company", " firm"]) {
      const col = `${s[0].toUpperCase()}${s.slice(1)}${suf}`;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v48Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    expect(count).toBe(108);
  });
  it("Excel cột giá thượng nguồn cash and carry/wholesale depot/chợ sỉ = Giá gốc, hạ nguồn mini-farmers-street-grocery market/outlet village/shopping district/chợ cóc/quầy tạp hóa/tiệm bách hóa/siêu thị tổng hợp = Giá khách mọi dạng, đúng 210k/450k, hai phía ngược mơ hồ", () => {
    const forms = ["price", "pricing", "per unit", "each", "unit", "unit price"];
    let count = 0;
    for (const s of ["Cash and carry", "Wholesale depot"]) for (const f of forms) {
      const col = `${s} ${f}`;
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", col, "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v48Products, col, "Giá khách");
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(planExcelImport(pv, v48Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      expect(pv.mapping, col).toContainEqual({ field: "Giá gốc", header: col });
      count++;
    }
    for (const s of ["Mini market", "Minimarket", "Farmers market", "Street market",
      "Grocery market", "Outlet village", "Shopping district"]) for (const f of forms) {
      const col = `${s} ${f}`;
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v48Products, "Giá gốc", col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(planExcelImport(pv, v48Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      expect(pv.mapping, col).toContainEqual({ field: "Giá khách", header: col });
      count++;
    }
    for (const col of ["Unit cash and carry", "Unit wholesale depot"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", col, "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v48Products, col, "Giá khách");
      expect(planExcelImport(pv, v48Products, { updatePrice: true })[0], col)
        .toMatchObject({ cost: 210000, price: 450000 });
      count++;
    }
    for (const col of ["Unit mini market", "Unit farmers market", "Unit grocery market"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v48Products, "Giá gốc", col);
      expect(planExcelImport(pv, v48Products, { updatePrice: true })[0], col)
        .toMatchObject({ cost: 210000, price: 450000 });
      count++;
    }
    const pvSi = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá chợ sỉ", "Giá chợ cóc"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v48Products, { 4: "cost", 5: "price" } as any);
    expect(planExcelImport(pvSi, v48Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(pvSi.mapping).toContainEqual({ field: "Giá gốc", header: "Giá chợ sỉ" });
    expect(pvSi.mapping).toContainEqual({ field: "Giá khách", header: "Giá chợ cóc" });
    count++;
    for (const col of ["Giá chợ quê", "Giá chợ huyện", "Giá quầy tạp hóa",
      "Giá quầy bách hóa", "Giá tiệm bách hóa", "Giá siêu thị tổng hợp"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v48Products, "Giá gốc", col);
      expect(planExcelImport(pv, v48Products, { updatePrice: true })[0], col)
        .toMatchObject({ cost: 210000, price: 450000 });
      expect(pv.mapping, col).toContainEqual({ field: "Giá khách", header: col });
      count++;
    }
    expect(count).toBe(66);
    for (const col of ["Cash and carry retail price", "Giá chợ cóc phân phối", "Mini market wholesale price"]) {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, 999000]], v48Products, col);
      expect(JSON.stringify(pv.mapping), col).toContain(col);
      expect(JSON.stringify(pv.mapping), col).toContain("Nhà cung cấp (đối chiếu, chưa lưu)");
      expect(planExcelImport(pv, v48Products, { updatePrice: true })[0], col)
        .toMatchObject({ cost: 210000, price: 450000 });
    }
  });
  it("tiền tố NCC chủ thể lân cận mọi khung lấy từ/hàng của/do...giao ghi nhận chưa lưu đúng SKU/SL/tiền, nợ/SALES/ý hai chặn", () => {
    const roles = ["chợ cóc", "chợ quê", "chợ huyện", "quầy tạp hóa", "quầy bách hóa",
      "tiệm bách hóa", "siêu thị tổng hợp", "farmers market", "street market",
      "mini market", "minimarket", "grocery market", "outlet village",
      "shopping district", "wholesale depot", "cash and carry"];
    let count = 0;
    for (const role of roles) for (const frame of [
      `lấy từ ${role} Tuấn Anh`, `hàng của ${role} Tuấn Anh`, `do ${role} Tuấn Anh giao`,
    ]) {
      const cmd = `Nhập kho 10 dây X99, ${frame}, đầu vào 39k, bán ra 75k`;
      const r = run48(cmd);
      expectSubjectCmd(r, cmd, "PK-X99", 10);
      count++;
    }
    expect(count).toBe(48);
    expect(run48("Nhập kho 10 dây X99 đầu vào 39k bán ra 75k, còn thiếu tiền quầy tạp hóa Tuấn Anh").ok).toBe(false);
    expect(run48("Nhập kho 10 dây X99 đầu vào 39k bán ra 75k, còn nợ tiệm bách hóa Tuấn Anh").ok).toBe(false);
    expect(run48("Nhập kho 10 dây X99, do quầy tạp hóa Tuấn Anh giao, đầu vào 39k, bán ra 75k", false).ok).toBe(false);
    expect(run48("Nhập kho 10 dây X99, lấy từ tiệm bách hóa Tuấn Anh, đầu vào 39k, bán ra 75k rồi bán 1 dây X99").ok).toBe(false);
  });
  it("nhãn đúng đuôi bán cho khách lẻ/người mua cuối không residual, lặp thật vẫn chặn", () => {
    for (const cmd of [
      "Nhập kho 12 pin XS, giá lẻ niêm yết bán cho khách lẻ mỗi viên 300k, vốn 150k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết bán cho khách lẻ mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá niêm yết bán cho khách lẻ mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, đơn giá bán lẻ niêm yết bán cho người mua cuối mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, lẻ niêm yết bán cho khách hàng lẻ mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá chốt cuối bán cho khách lẻ mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ cố định bán khách lẻ mỗi viên 300k",
    ]) {
      const r = run48(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.sku, cmd).toBe("PIN-IPXS");
      expect(r.draft?.preview?.price, cmd).toBe(300000);
      expect(r.draft?.preview?.cost, cmd).toBe(150000);
    }
    for (const cmd of [
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ bán giá niêm yết mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết bán giá chốt cuối mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết bán lẻ mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết niêm yết bán cho khách lẻ mỗi viên 300k",
    ]) {
      const r = run48(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
      expect(r.draft ?? null, cmd).toBeNull();
    }
  });
  it("Robot nửa năm này/trước/sau/ngoái thu/lời số clone nhãn F, SALES khóa, thu nợ/ý hai chặn", () => {
    const cash = (id: string, date: string, amount: number, kind: "thu" | "chi" = "thu") =>
      ({ id, kind, amount, method: "tien_mat", date, note: "", category: "khac", rev: 1, createdAt: 1 } as any);
    // Vòng 51 động hóa fixture ngày: nửa năm chứa tháng hiện
    // tại (Sài Gòn), số tiền giữ nguyên 16tr/chi 700k.
    const Y48 = Number(todayYmd().slice(0, 4)), M48 = Number(todayYmd().slice(5, 7));
    const half48 = M48 <= 6 ? 1 : 7;
    const ym48 = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-15`;
    const prevHalf48: [number, number] = half48 === 1 ? [Y48 - 1, 12] : [Y48, 6];
    const dsCash: StoreDataset = { ...v48Ds, cash: [
      cash("h1", ym48(Y48, half48 + 3), 3000000),
      cash("h2", ym48(Y48, half48 + 4), 4000000),
      cash("h3", ym48(Y48, half48 + 4), 700000, "chi"),
      cash("h4", ym48(Y48, half48 + 2), 9000000),
      cash("h5", ym48(prevHalf48[0], prevHalf48[1]), 2000000),
      cash("h6", ym48(Y48 - 1, half48 + 4), 5000000),
    ] };
    const r = run48("nửa năm này thu bao nhiêu", true, dsCash);
    expect(r.answer).toContain(`Nửa năm này (${String(half48).padStart(2, "0")}/${Y48}–${String(half48 + 5).padStart(2, "0")}/${Y48})`);
    expect(r.answer).toContain("tiền vào két thu 16.000.000đ");
    expect(r.answer).toContain("chi 700.000đ");
    expect(r.answer).not.toContain("Ngày gốc");
    for (const q of ["nửa năm này lời bao nhiêu", "thu nửa năm này bao nhiêu",
      "doanh thu nửa năm nay", "nửa năm trước thu bao nhiêu",
      "nửa năm sau thu bao nhiêu", "nửa năm ngoái thu bao nhiêu",
      "nửa năm tới lời bao nhiêu"]) {
      const rr = run48(q, true, dsCash);
      expect(rr.answer, q).toMatch(/tháng làm việc|tiền vào két|lời ròng sau chi/i);
      expect(rr.answer, q).not.toContain("Ngày gốc");
      const sales = run48(q, false, dsCash);
      expect(sales.answer, q).not.toMatch(/vốn|giá gốc|lời ròng sau chi \d/i);
    }
    const prevRange48 = half48 === 1 ? `07/${Y48 - 1}–12/${Y48 - 1}` : `01/${Y48}–06/${Y48}`;
    expect(run48("nửa năm trước thu bao nhiêu", true, dsCash).answer).toContain(prevRange48);
    expect(run48("nửa năm ngoái thu bao nhiêu", true, dsCash).answer)
      .toContain(`${String(half48).padStart(2, "0")}/${Y48 - 1}–${String(half48 + 5).padStart(2, "0")}/${Y48 - 1}`);
    expect(run48("nửa năm này thu nợ bao nhiêu", true, dsCash).answer).not.toMatch(/tháng làm việc/);
    expect(run48("nửa năm này thu bao nhiêu rồi nhập kho 2 pin XS, vốn 210k", true, dsCash).ok).toBe(false);
    expect(run48("doanh thu nửa tháng này", true, dsCash).warnings.join(" ")).toMatch(/nửa/);
  });
  it("3 đường Reno 40 chợ cóc + placeholder chợ cóc + Cash and carry/Mini market cùng SKU/vàng/giá, dataset không đổi", () => {
    const before = JSON.stringify(v48Products);
    const cmd = run48("Nhập kho 2 pin Oppo Reno 40, lấy từ chợ cóc Tuấn Anh, vốn 510k, giá lẻ niêm yết bán cho khách lẻ mỗi viên 840k");
    expectSubjectCmd(cmd, "Nhập kho 2 pin Oppo Reno 40, lấy từ chợ cóc Tuấn Anh, vốn 510k, giá lẻ niêm yết bán cho khách lẻ mỗi viên 840k", "PIN-OPRENO40", 2);
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Cash and carry price", "Giá khách", "Chợ cóc"],
       ["Oppo Reno 40", "Pin", "PIN-OPRENO40", 2, 510000, "chợ cóc chưa báo giá", "Tuấn Anh"]], v48Products, { 4: "cost", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Cash and carry price" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Chợ cóc" });
    const pvPrice = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Cash and carry price", "Mini market price"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v48Products, { 4: "cost", 5: "price" } as any);
    expect(planExcelImport(pvPrice, v48Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    const form = validateImportRow({ name: "Oppo Reno 40", kind: "pin", sku: "PIN-OPRENO40", existingId: "v48reno40", importQty: 2, cost: 510000, price: null } as any, v48Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO40", currentQty: 0, importQty: 2, afterQty: 2, cost: 510000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v48Products)).toBe(before);
  });
});

describe("vòng 49: chủ thể chợ tự phát/vùng cao/cửa hàng tiện ích/tiệm-quầy tạp phẩm + local/town/central/public/municipal/community/country market/superstore/thrift-dollar store + nhãn dành cho/tới tay/người tiêu dùng cuối + hai quý cuối năm", () => {
  const v49Products: Product[] = [
    product({ id: "v49xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v49a90", sku: "PIN-SSA90", name: "A90", kind: "pin", cost: 580000, price: 940000, qty: 1 }),
    product({ id: "v49reno50", sku: "PIN-OPRENO50", name: "Reno 50", kind: "pin", cost: 550000, price: 0, qty: 0 }),
    product({ id: "v49day", sku: "PK-X99", name: "Dây X99", kind: "phu_kien", cost: 39000, price: 75000, qty: 10 }),
  ];
  const v49Ds: StoreDataset = { rev: 1, storeId: "v49", storeName: "V49", bank: { bin: "", account: "", name: "" }, products: v49Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run49 = (cmd: string, admin = true, ds: StoreDataset = v49Ds) =>
    parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
  const head49 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
  const vn49 = ["chợ tự phát", "chợ vùng cao", "cửa hàng tiện ích", "tiệm tạp phẩm", "quầy tạp phẩm",
    "chợ ven đô", "chợ ngoại ô", "chợ nội thành", "chợ trung tâm", "chợ công cộng", "chợ nổi",
    "cửa hàng tạp phẩm", "tiệm tiện ích", "quầy tiện ích", "siêu thị tiện ích"];
  const en49 = ["local market", "village market", "town market", "central market", "public market",
    "municipal market", "community market", "country market", "superstore", "thrift store", "dollar store",
    "neighborhood market", "neighbourhood market", "suburban market", "urban market", "rural market",
    "city market", "district market", "regional market", "provincial market", "floating market",
    "wet market", "fresh market", "produce market", "food market", "megastore", "bargain store", "big box store"];
  const upper49 = ["kho sỉ", "warehouse club"];
  const title49 = (s: string) => s[0].toUpperCase() + s.slice(1);

  it("Excel placeholder chủ thể lân cận VN × hoạt động × chưa/chờ + EN × pending/awaiting vàng đúng câu, mã mới trống/SKU cũ A90 giữ 940k, rác đỏ", () => {
    let count = 0;
    for (const s of vn49) for (const a of ["", " phân phối", " bán lẻ", " điện máy"]) for (const t of ["chưa", "chờ"]) {
      const missing = `${s}${a} ${t} báo giá`;
      const pv = buildExcelPreview([head49, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v49Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v49Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(120);
    let enCount = 0;
    for (const s of [...en49, ...upper49]) for (const f of ["pending quotation", "awaiting price", "price pending", "awaiting quotation", "pending price", "awaiting price quote"]) {
      const missing = `${s} ${f}`;
      const pv = buildExcelPreview([head49, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v49Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v49Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      enCount++;
    }
    expect(enCount).toBe(180);
    const pvOld = buildExcelPreview([head49, ["A90", "Pin", "PIN-SSA90", 2, 580000, "chợ tự phát chưa báo giá"]], v49Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v49Products, { updatePrice: true })[0]?.price).toBe(940000);
    for (const bad of ["chợ tự phát chưa báo giá 123", "local market pending price abc",
      "warehouse club pending quotation đẹp", "cửa hàng tiện ích chưa báo giá 0901234567",
      "superstore awaiting price xyz"]) {
      const pv = buildExcelPreview([head49, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v49Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v49Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it("Excel cột NCC chủ thể lân cận trần/hoạt động/outlet-store-shop-company-firm mapping đối chiếu chưa lưu, không bỏ lặng/không SL", () => {
    let count = 0;
    for (const s of vn49) for (const suf of ["", " phân phối", " bán lẻ", " bán buôn"]) {
      const col = title49(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v49Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    for (const s of [...en49, ...upper49]) for (const suf of ["", " outlet", " store", " shop", " company", " firm"]) {
      const col = title49(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v49Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    expect(count).toBe(240);
  });

  it("Excel cột giá kho sỉ/warehouse club thượng nguồn Giá gốc vs chủ thể lân cận hạ nguồn Giá khách mọi dạng, hai phía ngược mơ hồ", () => {
    const forms = (s: string) => [`${title49(s)} price`, `${title49(s)} pricing`, `${title49(s)} per unit`,
      `${title49(s)} each`, `${title49(s)} unit`, `Unit ${s}`, `Giá ${s}`];
    let count = 0;
    for (const s of upper49) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", col, "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v49Products, col, "Giá khách");
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá gốc", header: col });
      expect(planExcelImport(pv, v49Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    for (const s of [...vn49, ...en49]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v49Products, "Giá gốc", col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá khách", header: col });
      expect(planExcelImport(pv, v49Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    expect(count).toBe(315);
    for (const col of ["Warehouse club retail price", "Local market wholesale price",
      "Giá chợ tự phát phân phối", "Giá kho sỉ bán lẻ", "Superstore wholesale price"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v49Products, "Giá gốc", col);
      expect(pv.mapping).toContainEqual({ field: "Giá khách", header: col });
    }
  });

  it("tiền tố NCC chủ thể lân cận mọi khung ghi nhận chưa lưu đúng SKU/SL/tiền, nợ/SALES/ý hai chặn", () => {
    const frames = [
      (s: string) => `Nhập kho 10 dây X99, lấy từ ${s} Tuấn Anh, đầu vào 39k, bán ra 75k`,
      (s: string) => `Nhập kho 10 dây X99, hàng của ${s} Tuấn Anh, đầu vào 39k, bán ra 75k`,
      (s: string) => `Nhập kho 10 dây X99, do ${s} Tuấn Anh giao, đầu vào 39k, bán ra 75k`,
      (s: string) => `Nhập kho 10 dây X99, mua từ ${s} Tuấn Anh, đầu vào 39k, bán ra 75k`,
    ];
    let count = 0;
    for (const s of [...vn49, ...en49, ...upper49]) for (const f of frames) {
      const cmd = f(s);
      const r = run49(cmd);
      expectSubjectCmd(r, cmd, "PK-X99", 10);
      count++;
    }
    expect(count).toBe(180);
    for (const s of ["chợ tự phát", "cửa hàng tiện ích", "tiệm tạp phẩm", "local market", "warehouse club"]) {
      expect(run49(`Nhập kho 10 dây X99 đầu vào 39k bán ra 75k, còn thiếu tiền ${s} Tuấn Anh`).ok, s).toBe(false);
      expect(run49(`Nhập kho 10 dây X99, lấy từ ${s} Tuấn Anh, đầu vào 39k, bán ra 75k`, false).ok, s).toBe(false);
    }
    expect(run49("Nhập kho 10 dây X99, lấy từ chợ tự phát Tuấn Anh, đầu vào 39k, bán ra 75k rồi bán 1 dây X99").ok).toBe(false);
  });

  it("nhãn đúng đuôi dành cho/tới tay/đến tay/bán cho khách lẻ/người dùng cuối/người tiêu dùng cuối không residual, lặp thật chặn", () => {
    for (const label of [
      "giá lẻ niêm yết dành cho khách lẻ", "giá bán lẻ niêm yết tới tay người dùng cuối",
      "đơn giá lẻ chốt cuối bán cho người tiêu dùng cuối", "giá niêm yết cố định dành cho người tiêu dùng cuối",
      "giá lẻ chốt đến tay khách hàng lẻ", "đơn giá bán lẻ cố định tới tay khách lẻ",
      "giá lẻ niêm yết bán tới tay người mua cuối", "giá chốt cuối dành cho khách hàng lẻ",
      "đơn giá lẻ niêm yết đến tay người tiêu dùng cuối", "giá bán lẻ chốt cuối cho người dùng cuối",
    ]) {
      const cmd = `Nhập kho 12 pin XS, ${label} mỗi viên 300k, vốn 150k`;
      const r = run49(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.sku, cmd).toBe("PIN-IPXS");
      expect(r.draft?.preview?.price, cmd).toBe(300000);
      expect(r.draft?.preview?.cost, cmd).toBe(150000);
    }
    for (const label of [
      "giá lẻ niêm yết bán giá lẻ cho khách lẻ", "giá bán lẻ niêm yết bán giá chốt cuối cho khách lẻ",
      "đơn giá lẻ bán đơn giá niêm yết dành cho khách lẻ", "giá lẻ niêm yết giá lẻ dành cho khách lẻ",
      "giá lẻ lẻ niêm yết dành cho khách lẻ", "giá niêm yết niêm yết tới tay người dùng cuối",
    ]) {
      const cmd = `Nhập kho 12 pin XS, vốn 150k, ${label} mỗi viên 300k`;
      const r = run49(cmd);
      expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
      expect(r.draft ?? null, cmd).toBeNull();
    }
  });

  it("Robot hai quý cuối năm + họ kỳ ghép quý thu/lời số clone nhãn F, SALES khóa, thu nợ/ý hai/quý gần nhất chặn rõ", () => {
    const cash = (id: string, date: string, amount: number, kind: "thu" | "chi" = "thu") =>
      ({ id, kind, amount, method: "tien_mat", date, note: "", category: "khac", rev: 1, createdAt: 1 } as any);
    // Vòng 51 động hóa fixture ngày: năm hiện tại (Sài Gòn),
    // số tiền giữ nguyên từng ca.
    const Y49 = Number(todayYmd().slice(0, 4));
    const dsCash: StoreDataset = { ...v49Ds, cash: [
      cash("h1", `${Y49}-10-15`, 3000000), cash("h2", `${Y49}-11-15`, 4000000),
      cash("h3", `${Y49}-11-15`, 700000, "chi"), cash("h4", `${Y49}-09-15`, 9000000),
      cash("h5", `${Y49}-06-15`, 2000000), cash("h6", `${Y49 - 1}-11-15`, 5000000),
    ] };
    const cases: Array<[string, string, string]> = [
      ["hai quý cuối năm thu bao nhiêu", `07/${Y49}–12/${Y49}`, "tiền vào két thu 16.000.000đ"],
      ["hai quý đầu năm thu bao nhiêu", `01/${Y49}–06/${Y49}`, "tiền vào két thu 2.000.000đ"],
      ["ba quý cuối năm thu bao nhiêu", `04/${Y49}–12/${Y49}`, "tiền vào két thu 18.000.000đ"],
      ["bốn quý cuối năm thu bao nhiêu", `01/${Y49}–12/${Y49}`, "tiền vào két thu 18.000.000đ"],
      ["quý cuối năm thu bao nhiêu", `10/${Y49}–12/${Y49}`, "tiền vào két thu 7.000.000đ"],
      ["quý đầu năm nay thu bao nhiêu", `01/${Y49}–03/${Y49}`, "tiền vào két thu 0đ"],
      ["hai quý cuối năm ngoái thu bao nhiêu", `07/${Y49 - 1}–12/${Y49 - 1}`, "tiền vào két thu 5.000.000đ"],
      [`2 quý đầu năm ${Y49} thu bao nhiêu`, `01/${Y49}–06/${Y49}`, "tiền vào két thu 2.000.000đ"],
      ["quý 3 đến quý 4 thu bao nhiêu", `07/${Y49}–12/${Y49}`, "tiền vào két thu 16.000.000đ"],
      ["thu hai quý cuối năm bao nhiêu", `07/${Y49}–12/${Y49}`, "tiền vào két thu 16.000.000đ"],
    ];
    for (const [q, range, thu] of cases) {
      const r = run49(q, true, dsCash);
      expect(r.answer, q).toContain(range);
      expect(r.answer, q).toContain(thu);
      expect(r.answer, q).toMatch(/tháng làm việc/);
      expect(r.answer, q).not.toContain("Ngày gốc");
      const sales = run49(q.replace("thu", "lời"), false, dsCash);
      expect(sales.answer, q).not.toMatch(/vốn|giá gốc|lời ròng sau chi \d/i);
    }
    expect(run49("hai quý cuối năm thu bao nhiêu", true, dsCash).answer).toContain("chi 700.000đ");
    expect(run49("hai quý cuối năm lời bao nhiêu", true, dsCash).answer).toMatch(/lời ròng sau chi/);
    expect(run49("hai quý cuối năm thu nợ bao nhiêu", true, dsCash).answer).not.toMatch(/tháng làm việc/);
    expect(run49("hai quý cuối năm thu bao nhiêu rồi nhập kho 2 pin XS, vốn 210k", true, dsCash).ok).toBe(false);
    const near = run49("hai quý gần nhất thu bao nhiêu", true, dsCash);
    expect(near.answer).not.toMatch(/tháng làm việc/);
    expect(near.warnings.join(" ")).toMatch(/quý/);
  });

  it("3 đường Reno 50 chợ tự phát + placeholder + Warehouse club/Local market cùng SKU/vàng/giá, dataset không đổi", () => {
    const before = JSON.stringify(v49Products);
    const cmd = run49("Nhập kho 2 pin Oppo Reno 50, lấy từ chợ tự phát Tuấn Anh, vốn 550k, giá lẻ niêm yết dành cho khách lẻ mỗi viên 890k");
    expectSubjectCmd(cmd, "Nhập kho 2 pin Oppo Reno 50, lấy từ chợ tự phát Tuấn Anh, vốn 550k, giá lẻ niêm yết dành cho khách lẻ mỗi viên 890k", "PIN-OPRENO50", 2);
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Warehouse club price", "Giá khách", "Chợ tự phát"],
       ["Oppo Reno 50", "Pin", "PIN-OPRENO50", 2, 550000, "chợ tự phát chưa báo giá", "Tuấn Anh"]], v49Products, { 4: "cost", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Warehouse club price" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Chợ tự phát" });
    const pvPrice = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Warehouse club price", "Local market price"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v49Products, { 4: "cost", 5: "price" } as any);
    expect(planExcelImport(pvPrice, v49Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    const form = validateImportRow({ name: "Oppo Reno 50", kind: "pin", sku: "PIN-OPRENO50", existingId: "v49reno50", importQty: 2, cost: 550000, price: null } as any, v49Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO50", currentQty: 0, importQty: 2, afterQty: 2, cost: 550000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v49Products)).toBe(before);
  });
});

describe("vòng 50: chủ thể chợ xóm/phường/khu phố/dân cư/đầu ngõ + residential market/village-local-community-town-rural-suburban store-shop/bulk-membership warehouse/bulk store", () => {
  const v50Products: Product[] = [
    product({ id: "v50xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v50a100", sku: "PIN-SSA100", name: "A100", kind: "pin", cost: 620000, price: 990000, qty: 1 }),
    product({ id: "v50reno60", sku: "PIN-OPRENO60", name: "Reno 60", kind: "pin", cost: 590000, price: 0, qty: 0 }),
    product({ id: "v50day", sku: "PK-X99", name: "Dây X99", kind: "phu_kien", cost: 39000, price: 75000, qty: 10 }),
  ];
  const v50Ds: StoreDataset = { rev: 1, storeId: "v50", storeName: "V50", bank: { bin: "", account: "", name: "" }, products: v50Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run50 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v50Ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
  const head50 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
  const vn50 = ["chợ xóm", "chợ phường", "chợ khu phố", "chợ dân cư", "chợ đầu ngõ",
    "chợ thôn", "chợ ấp", "chợ bản", "chợ hẻm", "chợ ngách", "chợ khu dân cư", "chợ tổ dân phố"];
  const en50 = ["residential market", "housing market", "estate market", "apartment market", "condo market",
    "village store", "village shop", "local store", "local shop", "community store", "community shop",
    "town store", "town shop", "rural store", "rural shop", "suburban store", "suburban shop",
    "neighborhood store", "neighborhood shop"];
  const upper50 = ["bulk warehouse", "membership warehouse", "bulk store", "bulk club", "membership store", "membership club"];
  const title50 = (s: string) => s[0].toUpperCase() + s.slice(1);

  it("Excel placeholder chủ thể lân cận VN × hoạt động × chưa/chờ + EN × pending/awaiting vàng đúng câu, mã mới trống/SKU cũ A100 giữ 990k, rác đỏ", () => {
    let count = 0;
    for (const s of vn50) for (const a of ["", " phân phối", " bán lẻ", " điện máy"]) for (const t of ["chưa", "chờ"]) {
      const missing = `${s}${a} ${t} báo giá`;
      const pv = buildExcelPreview([head50, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v50Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v50Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(96);
    let enCount = 0;
    for (const s of [...en50, ...upper50]) for (const f of ["pending quotation", "awaiting price", "price pending", "awaiting quotation", "pending price", "awaiting price quote"]) {
      const missing = `${s} ${f}`;
      const pv = buildExcelPreview([head50, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v50Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v50Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      enCount++;
    }
    expect(enCount).toBe(150);
    const pvOld = buildExcelPreview([head50, ["A100", "Pin", "PIN-SSA100", 2, 620000, "chợ xóm chưa báo giá"]], v50Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v50Products, { updatePrice: true })[0]?.price).toBe(990000);
    for (const bad of ["chợ xóm chưa báo giá 123", "local shop pending price abc",
      "bulk warehouse pending quotation đẹp", "chợ khu phố chờ báo giá 0901234567",
      "residential market awaiting price xyz", "bulk store pending quotation 450k"]) {
      const pv = buildExcelPreview([head50, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v50Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v50Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it("Excel cột NCC chủ thể lân cận trần/hoạt động/outlet-store-shop-company-firm mapping đối chiếu chưa lưu, không bỏ lặng/không SL", () => {
    let count = 0;
    for (const s of vn50) for (const suf of ["", " phân phối", " bán lẻ", " bán buôn"]) {
      const col = title50(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v50Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    for (const s of [...en50, ...upper50]) for (const suf of ["", " outlet", " store", " shop", " company", " firm"]) {
      const col = title50(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v50Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    expect(count).toBe(198);
  });

  it("Excel cột giá bulk/membership warehouse + bulk store thượng nguồn Giá gốc vs chợ xóm/residential market/store-shop hạ nguồn Giá khách mọi dạng, hai phía ngược mơ hồ", () => {
    const forms = (s: string) => [`${title50(s)} price`, `${title50(s)} pricing`, `${title50(s)} per unit`,
      `${title50(s)} each`, `${title50(s)} unit`, `Unit ${s}`, `Giá ${s}`];
    let count = 0;
    for (const s of upper50) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", col, "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v50Products, col, "Giá khách");
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá gốc", header: col });
      expect(planExcelImport(pv, v50Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    for (const s of [...vn50, ...en50]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v50Products, "Giá gốc", col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá khách", header: col });
      expect(planExcelImport(pv, v50Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    expect(count).toBe(259);
    for (const col of ["Bulk store retail price", "Residential market wholesale price",
      "Giá chợ xóm phân phối", "Giá bulk store bán lẻ", "Village store wholesale price",
      "Membership warehouse retail price"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v50Products, "Giá gốc", col);
      expect(pv.mapping).toContainEqual({ field: "Giá khách", header: col });
    }
  });

  it("tiền tố NCC chủ thể lân cận mọi khung ghi nhận chưa lưu đúng SKU/SL/tiền, nợ/SALES/ý hai chặn", () => {
    const frames = [
      (s: string) => `Nhập kho 10 dây X99, lấy từ ${s} Tuấn Anh, đầu vào 39k, bán ra 75k`,
      (s: string) => `Nhập kho 10 dây X99, hàng của ${s} Tuấn Anh, đầu vào 39k, bán ra 75k`,
      (s: string) => `Nhập kho 10 dây X99, do ${s} Tuấn Anh giao, đầu vào 39k, bán ra 75k`,
      (s: string) => `Nhập kho 10 dây X99, mua từ ${s} Tuấn Anh, đầu vào 39k, bán ra 75k`,
    ];
    let count = 0;
    for (const s of [...vn50, ...en50, ...upper50]) for (const f of frames) {
      const cmd = f(s);
      const r = run50(cmd);
      expectSubjectCmd(r, cmd, "PK-X99", 10);
      count++;
    }
    expect(count).toBe(148);
    for (const s of ["chợ xóm", "chợ khu phố", "chợ dân cư", "residential market", "village store", "bulk store", "membership warehouse"]) {
      expect(run50(`Nhập kho 10 dây X99 đầu vào 39k bán ra 75k, còn thiếu tiền ${s} Tuấn Anh`).ok, s).toBe(false);
      expect(run50(`Nhập kho 10 dây X99, lấy từ ${s} Tuấn Anh, đầu vào 39k, bán ra 75k`, false).ok, s).toBe(false);
    }
    expect(run50("Nhập kho 10 dây X99, do chợ khu phố Tuấn Anh giao, đầu vào 39k, bán ra 75k rồi bán 1 dây X99").ok).toBe(false);
  });

  it("3 đường Reno 60 chợ khu phố + placeholder chợ xóm + Bulk store/Residential market cùng SKU/vàng/giá, dataset không đổi", () => {
    const before = JSON.stringify(v50Products);
    const cmd = run50("Nhập kho 2 pin Oppo Reno 60, do chợ khu phố Tuấn Anh giao, vốn 590k, giá lẻ niêm yết chốt cuối mỗi viên 930k");
    expectSubjectCmd(cmd, "Nhập kho 2 pin Oppo Reno 60, do chợ khu phố Tuấn Anh giao, vốn 590k, giá lẻ niêm yết chốt cuối mỗi viên 930k", "PIN-OPRENO60", 2);
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Bulk store price", "Giá khách", "Chợ khu phố"],
       ["Oppo Reno 60", "Pin", "PIN-OPRENO60", 2, 590000, "chợ xóm chưa báo giá", "Tuấn Anh"]], v50Products, { 4: "cost", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Bulk store price" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Chợ khu phố" });
    const pvPrice = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Bulk store price", "Residential market price"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v50Products, { 4: "cost", 5: "price" } as any);
    expect(planExcelImport(pvPrice, v50Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    const form = validateImportRow({ name: "Oppo Reno 60", kind: "pin", sku: "PIN-OPRENO60", existingId: "v50reno60", importQty: 2, cost: 590000, price: null } as any, v50Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO60", currentQty: 0, importQty: 2, afterQty: 2, cost: 590000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v50Products)).toBe(before);
  });
});

describe("vòng 51: chủ thể chợ ven biển/biên giới/miền núi + downtown/uptown store-shop + bulk depot/outlet + warehouse outlet/suburban market", () => {
  const v51Products: Product[] = [
    product({ id: "v51xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v51a110", sku: "PIN-SSA110", name: "A110", kind: "pin", cost: 660000, price: 1050000, qty: 1 }),
    product({ id: "v51reno70", sku: "PIN-OPRENO70", name: "Reno 70", kind: "pin", cost: 630000, price: 0, qty: 0 }),
    product({ id: "v51day", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
  ];
  const v51Ds: StoreDataset = { rev: 1, storeId: "v51", storeName: "V51", bank: { bin: "", account: "", name: "" }, products: v51Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run51 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v51Ds, isAdmin: admin, period: { year: 2027, month: 1 } }) as any;
  const head51 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
  const vn51 = ["chợ ven biển", "chợ biên giới", "chợ miền núi", "chợ miền biển", "chợ vùng biển",
    "chợ vùng núi", "chợ miền xuôi", "chợ đồng bằng", "chợ cao nguyên", "chợ hải đảo",
    "chợ ven sông", "chợ ven hồ", "chợ cửa khẩu", "chợ miền trung", "chợ miền bắc",
    "chợ miền nam", "chợ vùng sâu", "chợ vùng xa"];
  const en51 = ["downtown store", "downtown shop", "downtown market", "downtown mart",
    "uptown store", "uptown shop", "uptown market", "uptown mart",
    "midtown store", "midtown shop", "midtown market", "midtown mart",
    "inner city store", "inner city shop", "inner city market",
    "outer city store", "outer city shop", "outer city market", "suburban market"];
  const upper51 = ["bulk depot", "bulk outlet", "bulk center", "bulk centre", "bulk mart", "bulk market", "bulk hub",
    "membership depot", "membership outlet", "membership center", "membership centre", "membership mart", "membership market", "membership hub",
    "warehouse outlet", "warehouse store", "warehouse shop", "warehouse depot", "warehouse mart", "warehouse market", "warehouse hub"];
  const title51 = (s: string) => s[0].toUpperCase() + s.slice(1);

  it("Excel placeholder chủ thể lân cận VN × hoạt động × chưa/chờ + EN × pending/awaiting vàng đúng câu, mã mới trống/SKU cũ A110 giữ 1050k, rác đỏ", () => {
    let count = 0;
    for (const s of vn51) for (const a of ["", " phân phối", " bán lẻ", " điện máy"]) for (const t of ["chưa", "chờ"]) {
      const missing = `${s}${a} ${t} báo giá`;
      const pv = buildExcelPreview([head51, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v51Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v51Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(144);
    let enCount = 0;
    for (const s of [...en51, ...upper51]) for (const f of ["pending quotation", "awaiting price", "price pending", "awaiting quotation", "pending price", "awaiting price quote"]) {
      const missing = `${s} ${f}`;
      const pv = buildExcelPreview([head51, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v51Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v51Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      enCount++;
    }
    expect(enCount).toBe(240);
    const pvOld = buildExcelPreview([head51, ["A110", "Pin", "PIN-SSA110", 2, 660000, "chợ biên giới chờ báo giá"]], v51Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v51Products, { updatePrice: true })[0]?.price).toBe(1050000);
    for (const bad of ["chợ biên giới chờ báo giá 123", "downtown store awaiting price abc",
      "bulk depot pending quotation đẹp", "chợ miền núi chưa báo giá 0901234567",
      "uptown shop pending price xyz", "warehouse outlet pending quotation 450k"]) {
      const pv = buildExcelPreview([head51, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v51Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v51Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it("Excel cột NCC chủ thể lân cận trần/hoạt động/outlet-store-shop-company-firm mapping đối chiếu chưa lưu, không bỏ lặng/không SL", () => {
    let count = 0;
    for (const s of vn51) for (const suf of ["", " phân phối", " bán lẻ", " bán buôn"]) {
      const col = title51(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v51Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    for (const s of [...en51, ...upper51]) for (const suf of ["", " outlet", " store", " shop", " company", " firm"]) {
      const col = title51(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v51Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    expect(count).toBe(312);
  });

  it("Excel cột giá bulk depot/outlet + warehouse outlet thượng nguồn Giá gốc vs chợ ven biển/downtown store/suburban market hạ nguồn Giá khách mọi dạng, hai phía ngược mơ hồ", () => {
    const forms = (s: string) => [`${title51(s)} price`, `${title51(s)} pricing`, `${title51(s)} per unit`,
      `${title51(s)} each`, `${title51(s)} unit`, `Unit ${s}`, `Giá ${s}`];
    let count = 0;
    for (const s of upper51) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", col, "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v51Products, col, "Giá khách");
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá gốc", header: col });
      expect(planExcelImport(pv, v51Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    for (const s of [...vn51, ...en51]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v51Products, "Giá gốc", col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá khách", header: col });
      expect(planExcelImport(pv, v51Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    expect(count).toBe(406);
    for (const col of ["Warehouse outlet retail price", "Downtown store wholesale price",
      "Giá chợ biên giới phân phối", "Giá bulk depot bán lẻ", "Suburban market wholesale price",
      "Bulk outlet retail price", "Giá chợ miền núi phân phối"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v51Products, "Giá gốc", col);
      expect(pv.mapping).toContainEqual({ field: "Giá khách", header: col });
    }
  });

  it("tiền tố NCC chủ thể lân cận mọi khung ghi nhận chưa lưu đúng SKU/SL/tiền, nợ/SALES/ý hai chặn", () => {
    const frames = [
      (s: string) => `Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, hàng của ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, do ${s} Tuấn Anh giao, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, mua từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
    ];
    let count = 0;
    for (const s of [...vn51, ...en51, ...upper51]) for (const f of frames) {
      const cmd = f(s);
      const r = run51(cmd);
      expectSubjectCmd(r, cmd, "PK-X100", 10);
      count++;
    }
    expect(count).toBe(232);
    for (const s of ["chợ ven biển", "chợ biên giới", "chợ miền núi", "downtown store", "uptown shop", "bulk depot", "bulk outlet", "warehouse outlet"]) {
      expect(run51(`Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền ${s} Tuấn Anh`).ok, s).toBe(false);
      expect(run51(`Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`, false).ok, s).toBe(false);
    }
    expect(run51("Nhập kho 10 dây X100, do chợ biên giới Tuấn Anh giao, đầu vào 42k, bán ra 82k rồi bán 1 dây X100").ok).toBe(false);
  });

  it("3 đường Reno 70 chợ biên giới + placeholder chợ miền núi + Warehouse outlet/Suburban market cùng SKU/vàng/giá, dataset không đổi", () => {
    const before = JSON.stringify(v51Products);
    const cmd = run51("Nhập kho 2 pin Oppo Reno 70, do chợ biên giới Tuấn Anh giao, vốn 630k, giá lẻ niêm yết chốt cuối mỗi viên 990k");
    expectSubjectCmd(cmd, "Nhập kho 2 pin Oppo Reno 70, do chợ biên giới Tuấn Anh giao, vốn 630k, giá lẻ niêm yết chốt cuối mỗi viên 990k", "PIN-OPRENO70", 2);
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Warehouse outlet price", "Giá khách", "Chợ biên giới"],
       ["Oppo Reno 70", "Pin", "PIN-OPRENO70", 2, 630000, "chợ miền núi chưa báo giá", "Tuấn Anh"]], v51Products, { 4: "cost", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Warehouse outlet price" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Chợ biên giới" });
    const pvPrice = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Warehouse outlet price", "Suburban market price"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v51Products, { 4: "cost", 5: "price" } as any);
    expect(planExcelImport(pvPrice, v51Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    const form = validateImportRow({ name: "Oppo Reno 70", kind: "pin", sku: "PIN-OPRENO70", existingId: "v51reno70", importQty: 2, cost: 630000, price: null } as any, v51Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO70", currentQty: 0, importQty: 2, afterQty: 2, cost: 630000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v51Products)).toBe(before);
  });
});

describe("vòng 52: chủ thể địa lý chợ miền tây/duyên hải/ven rừng/thung lũng/bến xe/ga tàu/ven kênh/bán đảo/đồng quê/ven cảng + EN seaside/coastal/border/mountain/riverside/lakeside/harbor/port/valley/highland/peninsula/delta/frontier/remote/island/countryside + supply depot/logistics hub/trade depot/cargo hub/freight terminal/import depot/bonded warehouse + sort SE năm xa", () => {
  const v52Products: Product[] = [
    product({ id: "v52xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v52a130", sku: "PIN-SSA130", name: "A130", kind: "pin", cost: 700000, price: 1150000, qty: 1 }),
    product({ id: "v52reno90", sku: "PIN-OPRENO90", name: "Reno 90", kind: "pin", cost: 650000, price: 0, qty: 0 }),
    product({ id: "v52day", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
  ];
  const v52Ds: StoreDataset = { rev: 1, storeId: "v52", storeName: "V52", bank: { bin: "", account: "", name: "" }, products: v52Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run52 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v52Ds, isAdmin: admin, period: { year: 2027, month: 1 } }) as any;
  const head52 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
  const vn52 = ["chợ bán đảo", "chợ đồng quê", "chợ miền đông", "chợ miền tây", "chợ trung du", "chợ duyên hải",
    "chợ ven rừng", "chợ ven đồi", "chợ thung lũng", "chợ ven cảng", "chợ bến xe", "chợ ga tàu", "chợ ven kênh",
    "chợ miền đông bắc", "chợ miền tây bắc", "chợ miền đông nam", "chợ miền tây nam", "chợ đông bắc", "chợ tây bắc",
    "chợ đông nam", "chợ tây nam", "chợ bờ biển", "chợ ven bờ", "chợ hải cảng", "chợ thương cảng", "chợ bến cảng",
    "chợ bến tàu", "chợ bến phà", "chợ cầu cảng", "chợ sân bay", "chợ nhà ga", "chợ đồi núi", "chợ rừng núi",
    "chợ sông nước", "chợ kênh rạch", "chợ đồng ruộng", "chợ làng quê", "chợ thôn quê", "chợ bán sơn địa",
    "chợ ngư trường", "chợ quần đảo", "chợ vùng ven", "chợ ven đường", "chợ ven phố", "chợ ven làng", "chợ ven núi", "chợ ven ruộng"];
  const en52 = ["seaside market", "coastal market", "border market", "mountain market", "riverside store",
    "lakeside shop", "harbor store", "port shop", "valley market", "highland market", "lowland market",
    "peninsula shop", "delta market", "frontier store", "remote market", "island shop", "countryside store",
    "beach market", "ocean market", "bay store", "waterfront market", "forest shop", "desert store",
    "railway store", "airport shop", "highway store", "roadside shop", "outskirts market", "hinterland store",
    "alpine shop", "lagoon market", "northern market", "southern store", "eastern shop", "western market",
    "inner store", "outer shop"];
  const upper52 = ["supply depot", "supply hub", "supply warehouse", "logistics hub", "logistics depot",
    "logistics terminal", "trade depot", "trade hub", "cargo hub", "cargo terminal", "freight terminal",
    "freight hub", "import depot", "import warehouse", "export depot", "shipping hub", "transport terminal",
    "transit hub", "container terminal", "customs warehouse", "procurement center", "sourcing hub",
    "fulfillment center", "distribution outlet", "distribution depot", "distribution store", "wholesale outlet",
    "wholesale store", "bonded warehouse", "cold storage", "cross dock"];
  const title52 = (s: string) => s[0].toUpperCase() + s.slice(1);

  it("Excel placeholder chủ thể địa lý/hậu cần VN × hoạt động × chưa/chờ + EN × pending/awaiting vàng đúng câu, mã mới trống/SKU cũ A130 giữ 1150k, rác đỏ", () => {
    let count = 0;
    for (const s of vn52) for (const a of ["", " phân phối", " bán lẻ", " điện máy"]) for (const t of ["chưa", "chờ"]) {
      const missing = `${s}${a} ${t} báo giá`;
      const pv = buildExcelPreview([head52, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v52Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v52Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(376);
    let enCount = 0;
    for (const s of [...en52, ...upper52]) for (const f of ["pending quotation", "awaiting price", "price pending", "awaiting quotation", "pending price", "awaiting price quote"]) {
      const missing = `${s} ${f}`;
      const pv = buildExcelPreview([head52, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v52Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v52Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      enCount++;
    }
    expect(enCount).toBe(408);
    const pvOld = buildExcelPreview([head52, ["A130", "Pin", "PIN-SSA130", 2, 700000, "chợ bán đảo chưa báo giá"]], v52Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v52Products, { updatePrice: true })[0]?.price).toBe(1150000);
    for (const bad of ["chợ miền tây chờ báo giá 0901234567", "seaside market pending price đẹp",
      "supply depot pending 450k", "logistics hub pending quotation abc", "chợ bán đảo chưa báo giá xyz",
      "mountain market awaiting price 123", "chợ ven cảng chưa báo giá 450k"]) {
      const pv = buildExcelPreview([head52, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v52Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v52Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it("Excel cột NCC chủ thể địa lý/hậu cần trần/hoạt động/outlet-store-shop-company-firm mapping đối chiếu chưa lưu, không bỏ lặng/không SL", () => {
    let count = 0;
    for (const s of vn52) for (const suf of ["", " phân phối", " bán lẻ", " bán buôn"]) {
      const col = title52(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v52Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    for (const s of [...en52, ...upper52]) for (const suf of ["", " outlet", " store", " shop", " company", " firm"]) {
      const col = title52(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v52Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    expect(count).toBe(596);
  });

  it("Excel cột giá supply depot/logistics hub/trade-cargo-import depot/bonded warehouse thượng nguồn Giá gốc vs chợ bán đảo/mountain market/riverside store hạ nguồn Giá khách mọi dạng, hai phía ngược mơ hồ", () => {
    const forms = (s: string) => [`${title52(s)} price`, `${title52(s)} pricing`, `${title52(s)} per unit`,
      `${title52(s)} each`, `${title52(s)} unit`, `Unit ${s}`, `Giá ${s}`];
    let count = 0;
    for (const s of upper52) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", col, "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v52Products, col, "Giá khách");
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá gốc", header: col });
      expect(planExcelImport(pv, v52Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    for (const s of [...vn52, ...en52]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v52Products, "Giá gốc", col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá khách", header: col });
      expect(planExcelImport(pv, v52Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    expect(count).toBe(805);
    for (const col of ["Supply depot retail price", "Seaside market wholesale price",
      "Giá chợ bán đảo phân phối", "Logistics hub retail price", "Mountain market wholesale price",
      "Giá chợ miền tây phân phối", "Bonded warehouse retail price", "Riverside store wholesale price"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v52Products, "Giá gốc", col);
      expect(pv.mapping).toContainEqual({ field: "Giá khách", header: col });
    }
  });

  it("tiền tố NCC chủ thể địa lý/hậu cần mọi khung ghi nhận chưa lưu đúng SKU/SL/tiền, nợ/SALES/ý hai chặn", () => {
    const frames = [
      (s: string) => `Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, hàng của ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, do ${s} Tuấn Anh giao, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, mua từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
    ];
    let count = 0;
    for (const s of [...vn52, ...en52, ...upper52]) for (const f of frames) {
      const cmd = f(s);
      const r = run52(cmd);
      expectSubjectCmd(r, cmd, "PK-X100", 10);
      count++;
    }
    expect(count).toBe(460);
    for (const cmd of [
      "Nhập kho 10 dây X100, lấy từ chợ bán đảo Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, lấy từ cho ban dao Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, hàng của chợ đồng quê Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, do chợ ven cảng Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    ]) {
      const r = run52(cmd);
      expectSubjectCmd(r, cmd, "PK-X100", 10);
    }
    for (const s of ["chợ bán đảo", "chợ đồng quê", "chợ ven cảng", "chợ miền tây", "seaside market", "mountain market", "supply depot", "logistics hub", "bonded warehouse"]) {
      expect(run52(`Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền ${s} Tuấn Anh`).ok, s).toBe(false);
      expect(run52(`Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`, false).ok, s).toBe(false);
    }
    expect(run52("Nhập kho 10 dây X100, lấy từ chợ bán đảo Tuấn Anh, đầu vào 42k, bán ra 82k rồi bán 1 dây X100").ok).toBe(false);
  });

  it("3 đường Reno 90 chợ bán đảo + placeholder chợ miền tây + Supply depot/Seaside market + sort SE2040/SE2050/model tương lai một implementation, dataset không đổi", () => {
    const before = JSON.stringify(v52Products);
    const cmd = run52("Nhập kho 2 pin Oppo Reno 90, lấy từ chợ bán đảo Tuấn Anh, vốn 650k, giá lẻ niêm yết chốt cuối mỗi viên 1010k");
    expectSubjectCmd(cmd, "Nhập kho 2 pin Oppo Reno 90, lấy từ chợ bán đảo Tuấn Anh, vốn 650k, giá lẻ niêm yết chốt cuối mỗi viên 1010k", "PIN-OPRENO90", 2);
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Supply depot price", "Giá khách", "Chợ bán đảo"],
       ["Oppo Reno 90", "Pin", "PIN-OPRENO90", 2, 650000, "chợ miền tây chờ báo giá", "Tuấn Anh"]], v52Products, { 4: "cost", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Supply depot price" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Chợ bán đảo" });
    const pvPrice = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Mountain market price", "Riverside store price"],
       ["XS", "Pin", "PIN-IPXS", 2, 450000, 450000]], v52Products);
    expect(JSON.stringify(pvPrice.mapping)).toContain("Mountain market price");
    const pvPair = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Distribution outlet price", "Mountain market price"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v52Products, { 4: "cost", 5: "price" } as any);
    expect(planExcelImport(pvPair, v52Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    const pvPair2 = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Wholesale outlet price", "Riverside store price"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v52Products, { 4: "cost", 5: "price" } as any);
    expect(planExcelImport(pvPair2, v52Products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    const form = validateImportRow({ name: "Oppo Reno 90", kind: "pin", sku: "PIN-OPRENO90", existingId: "v52reno90", importQty: 2, cost: 650000, price: null } as any, v52Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO90", currentQty: 0, importQty: 2, afterQty: 2, cost: 650000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v52Products)).toBe(before);
    const lk52 = (id: string, sku: string, name: string) =>
      product({ id, sku, name, kind: "pin", cost: 100000, price: 200000, qty: 1 });
    const sorted52 = sortLinhKienInPlace([
      lk52("a", "PIN-IP32", "32"), lk52("b", "PIN-IPSE2040", "SE 2040"),
      lk52("c", "PIN-IP31PRM", "31 Pro Max"), lk52("d", "PIN-IP31", "31"),
      lk52("e", "PIN-IPSE2038", "SE 2038"), lk52("f", "PIN-IP30PRM", "30 Pro Max"),
      lk52("g", "PIN-IP42", "42"), lk52("h", "PIN-IPSE2050", "SE 2050"),
      lk52("i", "PIN-IP41PRM", "41 Pro Max"), lk52("j", "PIN-IP35PRM", "35 Pro Max"),
      lk52("k", "PIN-IPSE2041", "SE 2041"),
    ].slice()).map((p) => p.sku);
    expect(sorted52).toEqual(["PIN-IPSE2038", "PIN-IP30PRM", "PIN-IP31", "PIN-IP31PRM",
      "PIN-IPSE2040", "PIN-IP32", "PIN-IPSE2041", "PIN-IP35PRM", "PIN-IP41PRM",
      "PIN-IPSE2050", "PIN-IP42"]);
    expect(linhKienModelRank(lk52("x", "PIN-IPSE2041", "SE 2041"))).not.toBe(900);
    expect(linhKienModelRank(lk52("y", "PIN-IP31PRM", "31 Pro Max")))
      .toBeLessThan(linhKienModelRank(lk52("z", "PIN-IPSE2040", "SE 2040")));
  });
});

describe("vòng 53: chủ thể địa lý chợ ven suối/ven đầm/cửa sông/ven phá + EN creekside/streamside/marshland/wetland/estuary/oasis/fjord + inland-dry port/container yard/logistics-distribution park/bonded-free trade zone/kho ngoại quan/cảng cạn/bãi container", () => {
  const v53Products: Product[] = [
    product({ id: "v53xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v53a140", sku: "PIN-SSA140", name: "A140", kind: "pin", cost: 720000, price: 1160000, qty: 1 }),
    product({ id: "v53reno90", sku: "PIN-OPRENO90", name: "Reno 90", kind: "pin", cost: 660000, price: 0, qty: 0 }),
    product({ id: "v53day", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
  ];
  const v53Ds: StoreDataset = { rev: 1, storeId: "v53", storeName: "V53", bank: { bin: "", account: "", name: "" }, products: v53Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run53 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v53Ds, isAdmin: admin, period: { year: 2027, month: 1 } }) as any;
  const head53 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
  const vn53 = ["chợ ven suối", "chợ ven đầm", "chợ cửa sông", "chợ ven phá", "chợ ven ao", "chợ ven thác",
    "chợ ven ghềnh", "chợ ven bãi", "chợ ven vịnh", "chợ cửa biển", "chợ cửa vịnh", "chợ cửa đầm",
    "chợ cửa phá", "chợ đầm lầy", "chợ vùng trũng", "chợ vùng đầm", "chợ vùng phá", "chợ vùng vịnh"];
  const vnUp53 = ["kho ngoại quan", "cảng cạn", "bãi container", "kho bảo thuế", "khu chế xuất",
    "khu công nghiệp", "khu kinh tế", "khu thương mại tự do", "cảng nội địa", "cảng khô",
    "cảng container", "bến container", "bãi tập kết", "bãi hàng", "kho cảng", "kho bãi",
    "kho logistics", "bãi logistics", "trung tâm logistics", "ICD"];
  const en53 = ["creekside market", "streamside store", "marshland store", "wetland shop", "estuary market",
    "oasis market", "fjord shop", "brookside market", "pondside store", "poolside shop", "gorge market",
    "ravine store", "glen shop", "moorland market", "heathland store", "grassland shop", "savanna market",
    "steppe store", "tundra shop", "bayou market", "inlet store", "cove shop", "waterfall market",
    "dune store", "cliffside shop", "mountainside market", "seashore store", "lakeshore shop"];
  const upper53 = ["inland port", "dry port", "container yard", "logistics park", "distribution park",
    "bonded zone", "free trade zone", "inland terminal", "dry terminal", "inland yard", "container park",
    "container zone", "logistics zone", "distribution zone", "bonded area", "free port", "free zone",
    "special economic zone", "export processing zone", "industrial park", "industrial zone",
    "warehouse park", "cargo yard", "freight yard", "intermodal terminal", "transshipment hub",
    "trade zone", "customs zone"];
  const title53 = (s: string) => s[0].toUpperCase() + s.slice(1);

  it("Excel placeholder chủ thể địa lý/hậu cần VN × hoạt động × chưa/chờ + EN × pending/awaiting vàng đúng câu, mã mới trống/SKU cũ A140 giữ 1160k, rác đỏ", () => {
    let count = 0;
    for (const s of [...vn53, ...vnUp53]) for (const a of ["", " phân phối", " bán lẻ", " điện máy"]) for (const t of ["chưa", "chờ"]) {
      const missing = `${s}${a} ${t} báo giá`;
      const pv = buildExcelPreview([head53, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v53Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v53Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(304);
    let enCount = 0;
    for (const s of [...en53, ...upper53]) for (const f of ["pending quotation", "awaiting price", "price pending", "awaiting quotation", "pending price", "awaiting price quote"]) {
      const missing = `${s} ${f}`;
      const pv = buildExcelPreview([head53, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v53Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v53Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      enCount++;
    }
    expect(enCount).toBe(336);
    const pvOld = buildExcelPreview([head53, ["A140", "Pin", "PIN-SSA140", 2, 720000, "chợ ven suối chưa báo giá"]], v53Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v53Products, { updatePrice: true })[0]?.price).toBe(1160000);
    for (const bad of ["chợ ven suối chưa báo giá 0901234567", "creekside market pending price đẹp",
      "inland port pending 450k", "logistics park pending quotation abc", "kho ngoại quan chưa báo giá xyz",
      "estuary market awaiting price 123", "cảng cạn chưa báo giá 450k"]) {
      const pv = buildExcelPreview([head53, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v53Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v53Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it("Excel cột NCC chủ thể địa lý/hậu cần trần/hoạt động/outlet-store-shop-company-firm mapping đối chiếu chưa lưu, không bỏ lặng/không SL", () => {
    let count = 0;
    for (const s of [...vn53, ...vnUp53]) for (const suf of ["", " phân phối", " bán lẻ", " bán buôn"]) {
      const col = title53(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v53Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    for (const s of [...en53, ...upper53]) for (const suf of ["", " outlet", " store", " shop", " company", " firm"]) {
      const col = title53(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v53Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    expect(count).toBe(488);
  });

  it("Excel cột giá inland-dry port/container yard/logistics park/bonded zone/bãi container thượng nguồn Giá gốc vs creekside/hillside/woodland/estuary/oasis/chợ hải đảo hạ nguồn Giá khách mọi dạng, hai phía ngược mơ hồ", () => {
    const forms = (s: string) => [`${title53(s)} price`, `${title53(s)} pricing`, `${title53(s)} per unit`,
      `${title53(s)} each`, `${title53(s)} unit`, `Unit ${s}`, `Giá ${s}`];
    let count = 0;
    for (const s of [...upper53, ...vnUp53]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", col, "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v53Products, col, "Giá khách");
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá gốc", header: col });
      expect(planExcelImport(pv, v53Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    for (const s of [...vn53, ...en53]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v53Products, "Giá gốc", col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá khách", header: col });
      expect(planExcelImport(pv, v53Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    expect(count).toBe(658);
    for (const col of ["Inland port retail price", "Creekside market wholesale price",
      "Giá chợ ven suối phân phối", "Logistics park retail price", "Estuary market wholesale price",
      "Giá chợ cửa sông phân phối", "Container yard retail price", "Oasis market wholesale price"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v53Products, "Giá gốc", col);
      expect(pv.mapping).toContainEqual({ field: "Giá khách", header: col });
    }
  });

  it("tiền tố NCC chủ thể địa lý/hậu cần mọi khung ghi nhận chưa lưu đúng SKU/SL/tiền, nợ/SALES/ý hai chặn", () => {
    const frames = [
      (s: string) => `Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, hàng của ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, do ${s} Tuấn Anh giao, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, mua từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
    ];
    let count = 0;
    for (const s of [...vn53, ...vnUp53, ...en53, ...upper53]) for (const f of frames) {
      const cmd = f(s);
      const r = run53(cmd);
      expectSubjectCmd(r, cmd, "PK-X100", 10);
      count++;
    }
    expect(count).toBe(376);
    for (const cmd of [
      "Nhập kho 10 dây X100, lấy từ chợ ven suối Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, lấy từ cho ven suoi Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, do kho ngoại quan Tuấn Anh giao, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, do kho ngoai quan Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    ]) {
      const r = run53(cmd);
      expectSubjectCmd(r, cmd, "PK-X100", 10);
    }
    for (const s of ["chợ ven suối", "chợ cửa sông", "kho ngoại quan", "cảng cạn", "bãi container", "creekside market", "estuary market", "inland port", "logistics park", "bonded zone"]) {
      expect(run53(`Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền ${s} Tuấn Anh`).ok, s).toBe(false);
      expect(run53(`Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`, false).ok, s).toBe(false);
    }
    expect(run53("Nhập kho 10 dây X100, lấy từ chợ ven suối Tuấn Anh, đầu vào 42k, bán ra 82k rồi bán 1 dây X100").ok).toBe(false);
  });

  it("3 đường Reno 90 chợ ven suối + placeholder chợ ven suối + Inland port/Creekside market + cặp Container yard/Creekside, Logistics park/Estuary, Giá bãi container/Giá chợ hải đảo, dataset không đổi", () => {
    const before = JSON.stringify(v53Products);
    const cmd = run53("Nhập kho 2 pin Oppo Reno 90, lấy từ chợ ven suối Tuấn Anh, vốn 660k, giá lẻ niêm yết chốt cuối mỗi viên 1010k");
    expectSubjectCmd(cmd, "Nhập kho 2 pin Oppo Reno 90, lấy từ chợ ven suối Tuấn Anh, vốn 660k, giá lẻ niêm yết chốt cuối mỗi viên 1010k", "PIN-OPRENO90", 2);
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Inland port price", "Giá khách", "Chợ ven suối"],
       ["Oppo Reno 90", "Pin", "PIN-OPRENO90", 2, 660000, "chợ ven suối chưa báo giá", "Tuấn Anh"]], v53Products, { 4: "cost", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Inland port price" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Chợ ven suối" });
    for (const [costCol, priceCol] of [
      ["Inland port price", "Creekside market price"],
      ["Dry port price", "Hillside shop price"],
      ["Container yard price", "Woodland market price"],
      ["Logistics park price", "Estuary market price"],
      ["Bonded zone price", "Oasis market price"],
      ["Giá bãi container", "Giá chợ hải đảo"],
      ["Giá kho ngoại quan", "Giá chợ ven suối"],
    ]) {
      const pvPair = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v53Products, { 4: "cost", 5: "price" } as any);
      expect(planExcelImport(pvPair, v53Products, { updatePrice: true })[0], `${costCol}/${priceCol}`)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    const form = validateImportRow({ name: "Oppo Reno 90", kind: "pin", sku: "PIN-OPRENO90", existingId: "v53reno90", importQty: 2, cost: 660000, price: null } as any, v53Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO90", currentQty: 0, importQty: 2, afterQty: 2, cost: 660000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v53Products)).toBe(before);
  });
});

describe("vòng 54: chủ thể lân cận chợ đầu cầu/cuối làng/ngã ba/bến đò/sân đình/gốc đa/triền đê/bãi bồi + EN quayside/wharfside/pierside/beachside/canalside/floodplain/meadow + rail yard/sortation centre/seaport/river port/truck terminal/kho trung chuyển-gom hàng-phân loại-lạnh/cảng sông-biển/ga hàng hóa/trạm trung chuyển", () => {
  const v54Products: Product[] = [
    product({ id: "v54xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v54a150", sku: "PIN-SSA150", name: "A150", kind: "pin", cost: 730000, price: 1130000, qty: 1 }),
    product({ id: "v54reno100", sku: "PIN-OPRENO100", name: "Reno 100", kind: "pin", cost: 680000, price: 0, qty: 0 }),
    product({ id: "v54day", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
  ];
  const v54Ds: StoreDataset = { rev: 1, storeId: "v54", storeName: "V54", bank: { bin: "", account: "", name: "" }, products: v54Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run54 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v54Ds, isAdmin: admin, period: { year: 2027, month: 1 } }) as any;
  const head54 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
  const vn54 = ["chợ đầu cầu", "chợ cuối làng", "chợ ngã ba", "chợ bến đò", "chợ sân đình", "chợ gốc đa", "chợ triền đê", "chợ bãi bồi",
    "chợ ngã tư", "chợ ngã năm", "chợ đầu làng", "chợ cuối xóm", "chợ đầu xóm", "chợ cuối phố", "chợ đầu phố", "chợ chân cầu",
    "chợ chân đê", "chợ bờ đê", "chợ bờ sông", "chợ bờ kênh", "chợ bờ hồ", "chợ bãi cát", "chợ bãi cỏ", "chợ bãi đất",
    "chợ gốc cây", "chợ gốc si", "chợ sân chùa", "chợ sân trường", "chợ sân kho", "chợ cầu treo", "chợ cầu phao", "chợ bến thuyền",
    "chợ bến nước", "chợ triền sông", "chợ triền núi", "chợ sườn đê", "chợ chân núi", "chợ đầu đê", "chợ cuối đê", "chợ đầu bãi",
    "chợ cuối bãi", "chợ đầu kênh", "chợ cuối kênh", "chợ đình làng", "chợ cổng làng", "chợ cổng đình", "chợ miếu", "chợ chùa", "chợ đền"];
  const vnUp54 = ["kho trung chuyển", "kho gom hàng", "kho phân loại", "kho lạnh", "cảng sông", "cảng biển", "ga hàng hóa", "trạm trung chuyển",
    "kho gom", "kho tập kết", "kho chuyển phát", "kho giao nhận", "kho vận chuyển", "kho bảo quản", "kho mát", "kho đông lạnh",
    "trạm gom hàng", "trạm phân loại", "trạm giao nhận", "trạm chuyển phát", "trạm vận chuyển", "cảng cá", "cảng dầu", "cảng than",
    "cảng tổng hợp", "cảng hàng hóa", "ga xe lửa", "ga tàu hỏa", "ga tàu", "bến xe tải", "bãi xe tải", "trung tâm trung chuyển",
    "trung tâm phân loại", "trung tâm gom hàng", "điểm trung chuyển", "điểm gom hàng", "điểm phân loại"];
  const en54 = ["quayside market", "wharfside store", "pierside shop", "beachside market", "canalside store", "floodplain shop", "meadow market",
    "harborside market", "harbourside store", "portside shop", "lockside market", "embankment store", "levee market", "towpath shop",
    "floodland store", "meadowland market", "pasture store", "pastureland shop", "farmland market", "parkland store",
    "scrubland shop", "peatland market", "greenfield store"];
  const upper54 = ["rail yard", "sortation centre", "seaport", "river port", "truck terminal", "rail depot", "rail hub", "rail terminal",
    "sorting centre", "sorting center", "sortation center", "sortation hub", "sea port", "riverport", "truck depot", "truck hub",
    "truck yard", "lorry park", "haulage depot", "forwarding depot", "marshalling yard", "cold store", "refrigerated warehouse",
    "chill store", "freezer warehouse", "cargo port", "freight port"];
  const title54 = (s: string) => s[0].toUpperCase() + s.slice(1);

  it("Excel placeholder chủ thể lân cận VN × hoạt động × chưa/chờ + EN × pending/awaiting vàng đúng câu, mã mới trống/SKU cũ A150 giữ 1130k, rác đỏ", () => {
    let count = 0;
    for (const s of [...vn54, ...vnUp54]) for (const a of ["", " phân phối", " bán lẻ", " điện máy"]) for (const t of ["chưa", "chờ"]) {
      const missing = `${s}${a} ${t} báo giá`;
      const pv = buildExcelPreview([head54, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v54Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v54Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(688);
    let enCount = 0;
    for (const s of [...en54, ...upper54]) for (const f of ["pending quotation", "awaiting price", "price pending", "awaiting quotation", "pending price", "awaiting price quote"]) {
      const missing = `${s} ${f}`;
      const pv = buildExcelPreview([head54, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v54Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v54Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      enCount++;
    }
    expect(enCount).toBe(300);
    const pvOld = buildExcelPreview([head54, ["A150", "Pin", "PIN-SSA150", 2, 730000, "chợ đầu cầu chưa báo giá"]], v54Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v54Products, { updatePrice: true })[0]?.price).toBe(1130000);
    for (const bad of ["chợ đầu cầu chưa báo giá 0901234567", "quayside market pending price đẹp",
      "rail yard pending 450k", "kho trung chuyển chưa báo giá xyz", "meadow market awaiting price 123",
      "ga hàng hóa chờ báo giá 450k", "chợ ngã ba chưa báo giá abc"]) {
      const pv = buildExcelPreview([head54, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v54Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v54Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it("Excel cột NCC chủ thể lân cận trần/hoạt động/outlet-store-shop-company-firm mapping đối chiếu chưa lưu, không bỏ lặng/không SL", () => {
    let count = 0;
    for (const s of [...vn54, ...vnUp54]) for (const suf of ["", " phân phối", " bán lẻ", " bán buôn"]) {
      const col = title54(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v54Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    for (const s of [...en54, ...upper54]) for (const suf of ["", " outlet", " store", " shop", " company", " firm"]) {
      const col = title54(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v54Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    expect(count).toBe(644);
  });

  it("Excel cột giá rail yard/sortation centre/seaport/river port/ga hàng hóa thượng nguồn Giá gốc vs quayside/wharfside/pierside/beachside/canalside/floodplain/meadow/chợ đầu cầu-triền đê hạ nguồn Giá khách mọi dạng, hai phía ngược mơ hồ", () => {
    const forms = (s: string) => [`${title54(s)} price`, `${title54(s)} pricing`, `${title54(s)} per unit`,
      `${title54(s)} each`, `${title54(s)} unit`, `Unit ${s}`, `Giá ${s}`];
    let count = 0;
    for (const s of [...upper54, ...vnUp54]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", col, "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v54Products, col, "Giá khách");
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá gốc", header: col });
      expect(planExcelImport(pv, v54Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    for (const s of [...vn54, ...en54]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v54Products, "Giá gốc", col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá khách", header: col });
      expect(planExcelImport(pv, v54Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    expect(count).toBe(952);
    for (const col of ["Rail yard retail price", "Quayside market wholesale price",
      "Giá chợ đầu cầu phân phối", "Truck terminal retail price", "Meadow market wholesale price",
      "Giá chợ triền đê phân phối", "Seaport retail price", "Floodplain shop wholesale price"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v54Products, "Giá gốc", col);
      expect(pv.mapping).toContainEqual({ field: "Giá khách", header: col });
    }
  });

  it("tiền tố NCC chủ thể lân cận mọi khung ghi nhận chưa lưu đúng SKU/SL/tiền, nợ/SALES/ý hai chặn", () => {
    const frames = [
      (s: string) => `Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, hàng của ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, do ${s} Tuấn Anh giao, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, mua từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
    ];
    let count = 0;
    for (const s of [...vn54, ...vnUp54, ...en54, ...upper54]) for (const f of frames) {
      const cmd = f(s);
      const r = run54(cmd);
      expectSubjectCmd(r, cmd, "PK-X100", 10);
      count++;
    }
    expect(count).toBe(544);
    for (const cmd of [
      "Nhập kho 10 dây X100, lấy từ chợ đầu cầu Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, lấy từ cho dau cau Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, do kho trung chuyển Tuấn Anh giao, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, do kho trung chuyen Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    ]) {
      const r = run54(cmd);
      expectSubjectCmd(r, cmd, "PK-X100", 10);
    }
    for (const s of ["chợ đầu cầu", "chợ cuối làng", "chợ bến đò", "kho trung chuyển", "ga hàng hóa", "quayside market", "meadow market", "rail yard", "seaport", "truck terminal"]) {
      expect(run54(`Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền ${s} Tuấn Anh`).ok, s).toBe(false);
      expect(run54(`Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`, false).ok, s).toBe(false);
    }
    expect(run54("Nhập kho 10 dây X100, lấy từ chợ đầu cầu Tuấn Anh, đầu vào 42k, bán ra 82k rồi bán 1 dây X100").ok).toBe(false);
  });

  it("3 đường Reno 100 chợ đầu cầu + placeholder chợ ngã ba + Rail yard/Wharfside + cặp Sortation/Pierside, Seaport/Meadow, Giá ga hàng hóa/Giá chợ bến đò, dataset không đổi", () => {
    const before = JSON.stringify(v54Products);
    const cmd = run54("Nhập kho 2 pin Oppo Reno 100, lấy từ chợ đầu cầu Tuấn Anh, vốn 680k, giá lẻ niêm yết chốt cuối mỗi viên 1050k");
    expectSubjectCmd(cmd, "Nhập kho 2 pin Oppo Reno 100, lấy từ chợ đầu cầu Tuấn Anh, vốn 680k, giá lẻ niêm yết chốt cuối mỗi viên 1050k", "PIN-OPRENO100", 2);
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Rail yard price", "Giá khách", "Chợ đầu cầu"],
       ["Oppo Reno 100", "Pin", "PIN-OPRENO100", 2, 680000, "chợ ngã ba chưa báo giá", "Tuấn Anh"]], v54Products, { 4: "cost", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Rail yard price" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Chợ đầu cầu" });
    for (const [costCol, priceCol] of [
      ["Rail yard price", "Wharfside store price"],
      ["Sortation centre price", "Pierside shop price"],
      ["Seaport price", "Meadow market price"],
      ["River port price", "Bayside store price"],
      ["Giá ga hàng hóa", "Giá chợ bến đò"],
      ["Giá kho trung chuyển", "Giá chợ đầu cầu"],
      ["Giá trạm trung chuyển", "Giá chợ triền đê"],
    ]) {
      const pvPair = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v54Products, { 4: "cost", 5: "price" } as any);
      expect(planExcelImport(pvPair, v54Products, { updatePrice: true })[0], `${costCol}/${priceCol}`)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    const form = validateImportRow({ name: "Oppo Reno 100", kind: "pin", sku: "PIN-OPRENO100", existingId: "v54reno100", importQty: 2, cost: 680000, price: null } as any, v54Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO100", currentQty: 0, importQty: 2, afterQty: 2, cost: 680000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v54Products)).toBe(before);
  });
});

describe("vòng 55: chủ thể lân cận chợ cầu gỗ/mé sông/gốc sung/đầu dốc/bờ ruộng/lề đường/vỉa hè + EN waterside/boardwalk/promenade/esplanade + freight-goods-cargo station/air cargo terminal/kho chuyển tải-hàng lẻ/bãi trung chuyển-sang hàng/ga liên vận/trạm cân hàng", () => {
  const v55Products: Product[] = [
    product({ id: "v55xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v55a160", sku: "PIN-SSA160", name: "A160", kind: "pin", cost: 740000, price: 1140000, qty: 1 }),
    product({ id: "v55reno110", sku: "PIN-OPRENO110", name: "Reno 110", kind: "pin", cost: 690000, price: 0, qty: 0 }),
    product({ id: "v55day", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
  ];
  const v55Ds: StoreDataset = { rev: 1, storeId: "v55", storeName: "V55", bank: { bin: "", account: "", name: "" }, products: v55Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run55 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v55Ds, isAdmin: admin, period: { year: 2027, month: 1 } }) as any;
  const head55 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
  const vn55 = ["chợ cầu gỗ", "chợ mé sông", "chợ gốc sung", "chợ đầu dốc", "chợ bờ ruộng", "chợ lề đường", "chợ vỉa hè", "chợ triền đồi", "chợ bãi đá", "chợ chân đồi",
    "chợ cầu sắt", "chợ cầu bê tông", "chợ cầu tre", "chợ cầu đá", "chợ mé kênh", "chợ mé hồ", "chợ mé biển", "chợ mé đầm", "chợ mé ruộng", "chợ mé đường",
    "chợ gốc me", "chợ gốc bàng", "chợ gốc phượng", "chợ gốc bồ đề", "chợ gốc tre", "chợ gốc dừa", "chợ gốc cau", "chợ đầu đường", "chợ đầu hẻm", "chợ đầu ao",
    "chợ đầu hồ", "chợ đầu kênh", "chợ đầu suối", "chợ bờ ao", "chợ bờ biển", "chợ bờ đầm", "chợ bờ phá", "chợ bờ vịnh", "chợ bờ bãi", "chợ lề phố",
    "chợ sườn đồi", "chợ sườn núi", "chợ chân dốc", "chợ lưng đồi", "chợ đỉnh đồi"];
  const vnUp55 = ["kho chuyển tải", "kho hàng lẻ", "bãi trung chuyển", "bãi sang hàng", "ga liên vận", "trạm cân hàng",
    "kho sang hàng", "kho lưu kho", "kho lưu trữ", "kho hàng hóa", "kho hàng rời", "bãi sang tải", "bãi chuyển tải", "bãi bốc xếp", "bãi bốc dỡ", "bãi hàng lẻ",
    "ga hàng lẻ", "ga đầu mối", "trạm cân xe", "trạm cân tải", "trạm bốc xếp", "trạm sang hàng", "trạm chuyển tải", "trạm hàng lẻ",
    "trung tâm chuyển tải", "trung tâm sang hàng", "điểm chuyển tải", "điểm sang hàng", "cảng sang hàng", "cảng chuyển tải"];
  const en55 = ["waterside store", "boardwalk market", "promenade store", "esplanade shop", "riverwalk market", "lakewalk store", "seawall market",
    "boulevard store", "avenue shop", "sidewalk market", "curbside store", "kerbside shop", "streetside market", "lane market", "square market",
    "boardwalk", "promenade", "esplanade", "waterside"];
  const upper55 = ["freight station", "goods station", "cargo station", "air cargo terminal", "freight shed", "goods shed", "cargo shed",
    "goods yard", "goods depot", "goods hub", "goods terminal", "goods warehouse", "air freight terminal", "air cargo hub", "air cargo depot",
    "air cargo centre", "airport cargo terminal", "parcel hub", "parcel depot", "parcel centre", "parcel terminal",
    "freight facility", "goods facility", "cargo facility"];
  const title55 = (s: string) => s[0].toUpperCase() + s.slice(1);

  it("Excel placeholder chủ thể lân cận VN × hoạt động × chưa/chờ + EN × pending/awaiting vàng đúng câu, mã mới trống/SKU cũ A160 giữ 1140k, rác đỏ", () => {
    let count = 0;
    for (const s of [...vn55, ...vnUp55]) for (const a of ["", " phân phối", " bán lẻ", " điện máy"]) for (const t of ["chưa", "chờ"]) {
      const missing = `${s}${a} ${t} báo giá`;
      const pv = buildExcelPreview([head55, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v55Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v55Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(600);
    let enCount = 0;
    for (const s of [...en55, ...upper55]) for (const f of ["pending quotation", "awaiting price", "price pending", "awaiting quotation", "pending price", "awaiting price quote"]) {
      const missing = `${s} ${f}`;
      const pv = buildExcelPreview([head55, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v55Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v55Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      enCount++;
    }
    expect(enCount).toBe(258);
    const pvOld = buildExcelPreview([head55, ["A160", "Pin", "PIN-SSA160", 2, 740000, "chợ cầu gỗ chưa báo giá"]], v55Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v55Products, { updatePrice: true })[0]?.price).toBe(1140000);
    for (const bad of ["chợ cầu gỗ chưa báo giá 0901234567", "boardwalk market pending price đẹp",
      "goods station pending 450k", "bãi sang hàng chưa báo giá xyz", "esplanade shop awaiting price 123",
      "ga liên vận chờ báo giá 450k", "chợ mé sông chưa báo giá abc"]) {
      const pv = buildExcelPreview([head55, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v55Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v55Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it("Excel cột NCC chủ thể lân cận trần/hoạt động/outlet-store-shop-company-firm mapping đối chiếu chưa lưu, không bỏ lặng/không SL", () => {
    let count = 0;
    for (const s of [...vn55, ...vnUp55]) for (const suf of ["", " phân phối", " bán lẻ", " bán buôn"]) {
      const col = title55(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v55Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    for (const s of [...en55, ...upper55]) for (const suf of ["", " outlet", " store", " shop", " company", " firm"]) {
      const col = title55(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v55Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    expect(count).toBe(558);
  });

  it("Excel cột giá freight-goods-cargo station/air cargo terminal/ga liên vận thượng nguồn Giá gốc vs waterside-boardwalk-promenade-esplanade/chợ cầu gỗ-bờ ruộng hạ nguồn Giá khách mọi dạng, hai phía ngược mơ hồ", () => {
    const forms = (s: string) => [`${title55(s)} price`, `${title55(s)} pricing`, `${title55(s)} per unit`,
      `${title55(s)} each`, `${title55(s)} unit`, `Unit ${s}`, `Giá ${s}`];
    let count = 0;
    for (const s of [...upper55, ...vnUp55]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", col, "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v55Products, col, "Giá khách");
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá gốc", header: col });
      expect(planExcelImport(pv, v55Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    for (const s of [...vn55, ...en55]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v55Products, "Giá gốc", col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá khách", header: col });
      expect(planExcelImport(pv, v55Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    expect(count).toBe(826);
    for (const col of ["Freight station retail price", "Boardwalk market wholesale price",
      "Giá chợ cầu gỗ phân phối", "Air cargo terminal retail price", "Esplanade shop wholesale price",
      "Giá chợ bờ ruộng phân phối", "Goods station retail price", "Waterside store wholesale price"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v55Products, "Giá gốc", col);
      expect(pv.mapping).toContainEqual({ field: "Giá khách", header: col });
    }
  });

  it("tiền tố NCC chủ thể lân cận mọi khung ghi nhận chưa lưu đúng SKU/SL/tiền, nợ/SALES/ý hai chặn", () => {
    const frames = [
      (s: string) => `Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, hàng của ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, do ${s} Tuấn Anh giao, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, mua từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
    ];
    let count = 0;
    for (const s of [...vn55, ...vnUp55, ...en55, ...upper55]) for (const f of frames) {
      const cmd = f(s);
      const r = run55(cmd);
      expectSubjectCmd(r, cmd, "PK-X100", 10);
      count++;
    }
    expect(count).toBe(472);
    for (const cmd of [
      "Nhập kho 10 dây X100, hàng của chợ cầu gỗ Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, hàng của cho cau go Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, do chợ bờ ruộng Tuấn Anh giao, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, do cho bo ruong Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    ]) {
      const r = run55(cmd);
      expectSubjectCmd(r, cmd, "PK-X100", 10);
    }
    for (const s of ["chợ cầu gỗ", "chợ bờ ruộng", "chợ mé sông", "kho chuyển tải", "ga liên vận", "boardwalk market", "esplanade shop", "freight station", "goods station", "air cargo terminal"]) {
      expect(run55(`Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền ${s} Tuấn Anh`).ok, s).toBe(false);
      expect(run55(`Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`, false).ok, s).toBe(false);
    }
    expect(run55("Nhập kho 10 dây X100, hàng của chợ cầu gỗ Tuấn Anh, đầu vào 42k, bán ra 82k rồi bán 1 dây X100").ok).toBe(false);
  });

  it("3 đường Reno 110 chợ cầu gỗ + placeholder chợ mé sông + Freight station/Boardwalk + cặp Goods/Promenade, Cargo/Esplanade, Giá ga liên vận/Giá chợ bờ ruộng, dataset không đổi", () => {
    const before = JSON.stringify(v55Products);
    const cmd = run55("Nhập kho 2 pin Oppo Reno 110, hàng của chợ cầu gỗ Tuấn Anh, vốn 690k, giá lẻ niêm yết chốt cuối mỗi viên 1090k");
    expectSubjectCmd(cmd, "Nhập kho 2 pin Oppo Reno 110, hàng của chợ cầu gỗ Tuấn Anh, vốn 690k, giá lẻ niêm yết chốt cuối mỗi viên 1090k", "PIN-OPRENO110", 2);
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Freight station price", "Giá khách", "Chợ cầu gỗ"],
       ["Oppo Reno 110", "Pin", "PIN-OPRENO110", 2, 690000, "chợ mé sông chưa báo giá", "Tuấn Anh"]], v55Products, { 4: "cost", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Freight station price" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Chợ cầu gỗ" });
    for (const [costCol, priceCol] of [
      ["Freight station price", "Boardwalk market price"],
      ["Goods station price", "Promenade store price"],
      ["Cargo station price", "Esplanade shop price"],
      ["Air cargo terminal price", "Waterside store price"],
      ["Giá ga liên vận", "Giá chợ bờ ruộng"],
      ["Giá kho chuyển tải", "Giá chợ cầu gỗ"],
      ["Giá trạm cân hàng", "Giá chợ mé sông"],
    ]) {
      const pvPair = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v55Products, { 4: "cost", 5: "price" } as any);
      expect(planExcelImport(pvPair, v55Products, { updatePrice: true })[0], `${costCol}/${priceCol}`)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    const form = validateImportRow({ name: "Oppo Reno 110", kind: "pin", sku: "PIN-OPRENO110", existingId: "v55reno110", importQty: 2, cost: 690000, price: null } as any, v55Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO110", currentQty: 0, importQty: 2, afterQty: 2, cost: 690000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v55Products)).toBe(before);
  });
});

describe("vòng 56: chủ thể lân cận chợ xóm chài/bãi ngang/gò cao + EN seafront/riverfront/lakefront/oceanfront/trackside + consolidation centre/cross-docking facility/bãi-trung tâm-kho điều phối/điểm-trạm tập kết/kho trung gian/rail freight terminal + sort SE năm rất xa", () => {
  const v56Products: Product[] = [
    product({ id: "v56xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v56a170", sku: "PIN-SSA170", name: "A170", kind: "pin", cost: 760000, price: 1180000, qty: 1 }),
    product({ id: "v56reno120", sku: "PIN-OPRENO120", name: "Reno 120", kind: "pin", cost: 710000, price: 0, qty: 0 }),
    product({ id: "v56day", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
  ];
  const v56Ds: StoreDataset = { rev: 1, storeId: "v56", storeName: "V56", bank: { bin: "", account: "", name: "" }, products: v56Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run56 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v56Ds, isAdmin: admin, period: { year: 2027, month: 1 } }) as any;
  const head56 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
  const vn56 = ["chợ xóm chài", "chợ bãi ngang", "chợ gò cao", "chợ đồi cát", "chợ thung sâu", "chợ cầu treo",
    "chợ ven hồ", "chợ bờ đê", "chợ ven phá", "chợ cửa biển", "chợ ven vịnh", "chợ bờ kênh"];
  const vnUp56 = ["bãi điều phối", "trung tâm điều phối", "kho điều phối", "điểm tập kết", "trạm tập kết", "kho trung gian",
    "bãi tập kết", "kho tập kết", "trung tâm tập kết", "điểm điều phối", "trạm điều phối"];
  const en56 = ["seafront shop", "riverfront market", "lakefront store", "oceanfront shop", "trackside store",
    "harborside market", "bayside store", "beachfront market", "cliffside store", "hillside market", "mountainside shop", "roadside market",
    "seafront", "riverfront", "lakefront", "oceanfront", "trackside"];
  const upper56 = ["rail freight terminal", "consolidation centre", "cross-docking facility", "container terminal", "bulk terminal",
    "logistics terminal", "freight yard", "cargo yard", "distribution terminal", "bonded terminal", "customs warehouse", "bonded depot",
    "consolidation center", "cross docking hub"];
  const title56 = (s: string) => s[0].toUpperCase() + s.slice(1);

  it("Excel placeholder chủ thể lân cận VN × hoạt động × chưa/chờ + EN × pending/awaiting vàng đúng câu, mã mới trống/SKU cũ A170 giữ 1180k, rác đỏ", () => {
    let count = 0;
    for (const s of [...vn56, ...vnUp56]) for (const a of ["", " phân phối", " bán lẻ", " điện máy"]) for (const t of ["chưa", "chờ"]) {
      const missing = `${s}${a} ${t} báo giá`;
      const pv = buildExcelPreview([head56, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v56Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v56Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(184);
    let enCount = 0;
    for (const s of [...en56, ...upper56]) for (const f of ["pending quotation", "awaiting price", "price pending", "awaiting quotation", "pending price", "awaiting price quote"]) {
      const missing = `${s} ${f}`;
      const pv = buildExcelPreview([head56, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v56Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v56Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      enCount++;
    }
    expect(enCount).toBe(186);
    const pvOld = buildExcelPreview([head56, ["A170", "Pin", "PIN-SSA170", 2, 760000, "chợ xóm chài chưa báo giá"]], v56Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v56Products, { updatePrice: true })[0]?.price).toBe(1180000);
    for (const bad of ["chợ xóm chài chưa báo giá 0901234567", "seafront shop pending price đẹp",
      "consolidation centre pending 450k", "kho điều phối chưa báo giá xyz", "trackside store awaiting price 123",
      "cross-docking facility chờ báo giá 450k", "chợ bãi ngang chưa báo giá abc"]) {
      const pv = buildExcelPreview([head56, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v56Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v56Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it("Excel cột NCC chủ thể lân cận trần/hoạt động/outlet-store-shop-company-firm mapping đối chiếu chưa lưu, không bỏ lặng/không SL", () => {
    let count = 0;
    for (const s of [...vn56, ...vnUp56]) for (const suf of ["", " phân phối", " bán lẻ", " bán buôn"]) {
      const col = title56(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v56Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    for (const s of [...en56, ...upper56]) for (const suf of ["", " outlet", " store", " shop", " company", " firm"]) {
      const col = title56(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v56Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    expect(count).toBe(278);
  });

  it("Excel cột giá consolidation/cross-docking/điều phối/tập kết/trung gian/rail freight thượng nguồn Giá gốc vs seafront-riverfront-lakefront-oceanfront-trackside/chợ xóm chài-bãi ngang-gò cao hạ nguồn Giá khách mọi dạng, hai phía ngược mơ hồ", () => {
    const forms = (s: string) => [`${title56(s)} price`, `${title56(s)} pricing`, `${title56(s)} per unit`,
      `${title56(s)} each`, `${title56(s)} unit`, `Unit ${s}`, `Giá ${s}`];
    let count = 0;
    for (const s of [...upper56, ...vnUp56]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", col, "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v56Products, col, "Giá khách");
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá gốc", header: col });
      expect(planExcelImport(pv, v56Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    for (const s of [...vn56, ...en56]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v56Products, "Giá gốc", col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá khách", header: col });
      expect(planExcelImport(pv, v56Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    expect(count).toBe(378);
    for (const col of ["Consolidation centre retail price", "Seafront shop wholesale price",
      "Giá chợ xóm chài phân phối", "Cross-docking facility retail price", "Trackside store wholesale price",
      "Giá chợ gò cao phân phối", "Rail freight terminal retail price", "Oceanfront shop wholesale price"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v56Products, "Giá gốc", col);
      expect(pv.mapping).toContainEqual({ field: "Giá khách", header: col });
    }
  });

  it("tiền tố NCC chủ thể lân cận mọi khung ghi nhận chưa lưu đúng SKU/SL/tiền, nợ/SALES/ý hai chặn", () => {
    const frames = [
      (s: string) => `Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, hàng của ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, do ${s} Tuấn Anh giao, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, mua từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
    ];
    let count = 0;
    for (const s of [...vn56, ...vnUp56, ...en56, ...upper56]) for (const f of frames) {
      const cmd = f(s);
      const r = run56(cmd);
      expectSubjectCmd(r, cmd, "PK-X100", 10);
      count++;
    }
    expect(count).toBe(216);
    for (const cmd of [
      "Nhập kho 10 dây X100, lấy từ rail freight terminal Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, mua từ kho trung gian Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, hàng của cho xom chai Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, do kho dieu phoi Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    ]) {
      const r = run56(cmd);
      expectSubjectCmd(r, cmd, "PK-X100", 10);
    }
    for (const s of ["chợ xóm chài", "chợ gò cao", "kho trung gian", "rail freight terminal", "consolidation centre", "seafront shop", "trackside store", "kho điều phối", "điểm tập kết", "cross-docking facility"]) {
      expect(run56(`Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền ${s} Tuấn Anh`).ok, s).toBe(false);
      expect(run56(`Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`, false).ok, s).toBe(false);
    }
    expect(run56("Nhập kho 10 dây X100, hàng của chợ xóm chài Tuấn Anh, đầu vào 42k, bán ra 82k rồi bán 1 dây X100").ok).toBe(false);
  });

  it("3 đường Reno 120 chợ xóm chài + placeholder chợ bãi ngang + Consolidation/Cliffside, Cross-docking/Hillside, Giá trung tâm điều phối/Giá chợ xóm chài + sort SE2102/SE2112/SE2202, dataset không đổi", () => {
    const before = JSON.stringify(v56Products);
    const cmd = run56("Nhập kho 2 pin Oppo Reno 120, hàng của chợ xóm chài Tuấn Anh, vốn 710k, giá lẻ niêm yết chốt cuối mỗi viên 1110k");
    expectSubjectCmd(cmd, "Nhập kho 2 pin Oppo Reno 120, hàng của chợ xóm chài Tuấn Anh, vốn 710k, giá lẻ niêm yết chốt cuối mỗi viên 1110k", "PIN-OPRENO120", 2);
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Consolidation centre price", "Giá khách", "Chợ xóm chài"],
       ["Oppo Reno 120", "Pin", "PIN-OPRENO120", 2, 710000, "chợ bãi ngang chưa báo giá", "Tuấn Anh"]], v56Products, { 4: "cost", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Consolidation centre price" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Chợ xóm chài" });
    for (const [costCol, priceCol] of [
      ["Consolidation centre price", "Cliffside store price"],
      ["Cross-docking facility price", "Hillside market price"],
      ["Giá trung tâm điều phối", "Giá chợ xóm chài"],
      ["Rail freight terminal price", "Seafront shop price"],
      ["Giá kho trung gian", "Giá chợ gò cao"],
      ["Giá điểm tập kết", "Giá chợ bãi ngang"],
    ]) {
      const pvPair = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v56Products, { 4: "cost", 5: "price" } as any);
      expect(planExcelImport(pvPair, v56Products, { updatePrice: true })[0], `${costCol}/${priceCol}`)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    const form = validateImportRow({ name: "Oppo Reno 120", kind: "pin", sku: "PIN-OPRENO120", existingId: "v56reno120", importQty: 2, cost: 710000, price: null } as any, v56Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO120", currentQty: 0, importQty: 2, afterQty: 2, cost: 710000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const pin56 = (id: string, sku: string, name: string) => product({ id, sku, name, kind: "pin", cost: 150000, price: 0, qty: 0 });
    expect(sortLinhKienInPlace([pin56("a", "PIN-IP94", "94"), pin56("b", "PIN-IPSE2102", "SE 2102"), pin56("c", "PIN-IP93PRM", "93 Pro Max")]).map((p) => p.sku))
      .toEqual(["PIN-IP93PRM", "PIN-IPSE2102", "PIN-IP94"]);
    expect(sortLinhKienInPlace([pin56("d", "PIN-IP104", "104"), pin56("e", "PIN-IPSE2112", "SE 2112"), pin56("f", "PIN-IP103PRM", "103 Pro Max")]).map((p) => p.sku))
      .toEqual(["PIN-IP103PRM", "PIN-IPSE2112", "PIN-IP104"]);
    expect(sortLinhKienInPlace([pin56("g", "PIN-IP194", "194"), pin56("h", "PIN-IPSE2202", "SE 2202"), pin56("i", "PIN-IP193PRM", "193 Pro Max")]).map((p) => p.sku))
      .toEqual(["PIN-IP193PRM", "PIN-IPSE2202", "PIN-IP194"]);
    expect(linhKienModelRank(pin56("j", "PIN-IPSE2102", "SE 2102"))).not.toBe(900);
    expect(JSON.stringify(v56Products)).toBe(before);
  });
});

describe("vòng 57: chủ thể lân cận chợ bến phà/ven bãi/đầu bến/ven đê/bờ bãi/xóm bãi/ven cồn/đầu cồn + EN dockside/portside/marina/inlet/lagoon/cove/bayou/soundside + intermodal/freight-cargo-container-logistics depot/transfer-transshipment-interchange terminal + kho-bãi-trung tâm luân chuyển/điểm-trạm-kho-bãi-trung tâm gom hàng", () => {
  const v57Products: Product[] = [
    product({ id: "v57xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 0, qty: 0 }),
    product({ id: "v57a190", sku: "PIN-SSA190", name: "A190", kind: "pin", cost: 780000, price: 1210000, qty: 1 }),
    product({ id: "v57reno130", sku: "PIN-OPRENO130", name: "Reno 130", kind: "pin", cost: 730000, price: 0, qty: 0 }),
    product({ id: "v57day", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
  ];
  const v57Ds: StoreDataset = { rev: 1, storeId: "v57", storeName: "V57", bank: { bin: "", account: "", name: "" }, products: v57Products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
  const run57 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: v57Ds, isAdmin: admin, period: { year: 2027, month: 1 } }) as any;
  const head57 = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
  const vn57 = ["chợ bến phà", "chợ ven bãi", "chợ đầu bến", "chợ ven đê", "chợ bờ bãi", "chợ xóm bãi",
    "chợ ven cồn", "chợ đầu cồn", "chợ xóm cồn", "chợ bờ cồn", "chợ đầu sông", "chợ cuối bãi"];
  const vnUp57 = ["kho luân chuyển", "bãi luân chuyển", "trung tâm luân chuyển", "điểm gom hàng", "trạm gom hàng",
    "kho gom hàng", "bãi gom hàng", "trung tâm gom hàng", "điểm luân chuyển", "trạm luân chuyển"];
  const en57 = ["dockside market", "portside store", "marina market", "inlet store", "lagoon market", "cove store",
    "bayou market", "soundside store", "marina store", "soundside market", "dockside store", "portside market",
    "marina", "soundside"];
  const upper57 = ["intermodal terminal", "freight depot", "cargo depot", "container depot", "logistics depot",
    "transfer terminal", "transshipment terminal", "interchange terminal", "transfer hub", "interchange hub",
    "transfer depot", "interchange depot"];
  const title57 = (s: string) => s[0].toUpperCase() + s.slice(1);

  it("Excel placeholder chủ thể lân cận VN × hoạt động × chưa/chờ + EN × pending/awaiting vàng đúng câu, mã mới trống/SKU cũ A190 giữ 1210k, rác đỏ", () => {
    let count = 0;
    for (const s of [...vn57, ...vnUp57]) for (const a of ["", " phân phối", " bán lẻ", " điện máy"]) for (const t of ["chưa", "chờ"]) {
      const missing = `${s}${a} ${t} báo giá`;
      const pv = buildExcelPreview([head57, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v57Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v57Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      count++;
    }
    expect(count).toBe(176);
    let enCount = 0;
    for (const s of [...en57, ...upper57]) for (const f of ["pending quotation", "awaiting price", "price pending", "awaiting quotation", "pending price", "awaiting price quote"]) {
      const missing = `${s} ${f}`;
      const pv = buildExcelPreview([head57, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], v57Products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings, missing).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, v57Products, { updatePrice: true })[0]?.price, missing).toBe(0);
      enCount++;
    }
    expect(enCount).toBe(156);
    const pvOld = buildExcelPreview([head57, ["A190", "Pin", "PIN-SSA190", 2, 780000, "chợ ven cồn chưa báo giá"]], v57Products);
    expect(pvOld.rows[0].status, pvOld.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pvOld, v57Products, { updatePrice: true })[0]?.price).toBe(1210000);
    for (const bad of ["chợ ven cồn chưa báo giá 0901234567", "marina market pending price đẹp",
      "transfer terminal pending 450k", "kho luân chuyển chưa báo giá xyz", "soundside store awaiting price 123",
      "interchange terminal chờ báo giá 450k", "chợ đầu cồn chưa báo giá abc"]) {
      const pv = buildExcelPreview([head57, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, bad]], v57Products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, v57Products, { updatePrice: true })).toHaveLength(0);
    }
  });

  it("Excel cột NCC chủ thể lân cận trần/hoạt động/outlet-store-shop-company-firm mapping đối chiếu chưa lưu, không bỏ lặng/không SL", () => {
    let count = 0;
    for (const s of [...vn57, ...vnUp57]) for (const suf of ["", " phân phối", " bán lẻ", " bán buôn"]) {
      const col = title57(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v57Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    for (const s of [...en57, ...upper57]) for (const suf of ["", " outlet", " store", " shop", " company", " firm"]) {
      const col = title57(s) + suf;
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], v57Products, col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: col });
      count++;
    }
    expect(count).toBe(244);
  });

  it("Excel cột giá intermodal/depot/transfer-transshipment-interchange/luân chuyển/gom hàng thượng nguồn Giá gốc vs chợ bến phà-ven bãi-đầu bến-xóm bãi-ven-đầu cồn + dockside-portside-marina-soundside hạ nguồn Giá khách mọi dạng, hai phía ngược mơ hồ", () => {
    const forms = (s: string) => [`${title57(s)} price`, `${title57(s)} pricing`, `${title57(s)} per unit`,
      `${title57(s)} each`, `${title57(s)} unit`, `Unit ${s}`, `Giá ${s}`];
    let count = 0;
    for (const s of [...upper57, ...vnUp57]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", col, "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v57Products, col, "Giá khách");
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá gốc", header: col });
      expect(planExcelImport(pv, v57Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    for (const s of [...vn57, ...en57]) for (const col of forms(s)) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v57Products, "Giá gốc", col);
      expect(pv.rows[0].status, `${col} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.mapping, col).toContainEqual({ field: "Giá khách", header: col });
      expect(planExcelImport(pv, v57Products, { updatePrice: true })[0], col)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
      count++;
    }
    expect(count).toBe(336);
    for (const col of ["Transfer terminal retail price", "Marina market wholesale price",
      "Giá chợ đầu bến phân phối", "Interchange terminal retail price", "Soundside store wholesale price",
      "Giá chợ ven cồn phân phối", "Giá kho luân chuyển bán lẻ", "Giá chợ xóm bãi phân phối"]) {
      const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v57Products, "Giá gốc", col);
      expect(pv.mapping).toContainEqual({ field: "Giá khách", header: col });
    }
  });

  it("tiền tố NCC chủ thể lân cận mọi khung ghi nhận chưa lưu đúng SKU/SL/tiền, nợ/SALES/ý hai chặn", () => {
    const frames = [
      (s: string) => `Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, hàng của ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, do ${s} Tuấn Anh giao, đầu vào 42k, bán ra 82k`,
      (s: string) => `Nhập kho 10 dây X100, mua từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`,
    ];
    let count = 0;
    for (const s of [...vn57, ...vnUp57, ...en57, ...upper57]) for (const f of frames) {
      const cmd = f(s);
      const r = run57(cmd);
      expectSubjectCmd(r, cmd, "PK-X100", 10);
      count++;
    }
    expect(count).toBe(192);
    for (const cmd of [
      "Nhập kho 10 dây X100, do chợ đầu bến Tuấn Anh giao, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, do kho luân chuyển Tuấn Anh giao, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, hàng của cho dau ben Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, do kho luan chuyen Tuấn Anh giao, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, hàng của cho xom bai Tuấn Anh, đầu vào 42k, bán ra 82k",
      "Nhập kho 10 dây X100, lấy từ marina market Tuấn Anh, đầu vào 42k, bán ra 82k",
    ]) {
      const r = run57(cmd);
      expectSubjectCmd(r, cmd, "PK-X100", 10);
    }
    for (const s of ["chợ đầu bến", "chợ xóm bãi", "chợ ven cồn", "chợ đầu cồn", "kho luân chuyển", "bãi gom hàng", "transfer terminal", "interchange terminal", "marina market", "soundside store"]) {
      expect(run57(`Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền ${s} Tuấn Anh`).ok, s).toBe(false);
      expect(run57(`Nhập kho 10 dây X100, lấy từ ${s} Tuấn Anh, đầu vào 42k, bán ra 82k`, false).ok, s).toBe(false);
    }
    expect(run57("Nhập kho 10 dây X100, hàng của chợ đầu bến Tuấn Anh, đầu vào 42k, bán ra 82k rồi bán 1 dây X100").ok).toBe(false);
  });

  it("3 đường Reno 130 chợ đầu bến + placeholder chợ ven cồn + cặp giá bãi/trung tâm luân chuyển vs chợ ven bãi/đầu bến, Transfer/Cove, Interchange/Soundside, Giá kho luân chuyển/Giá chợ xóm bãi, dataset không đổi", () => {
    const before = JSON.stringify(v57Products);
    const cmd = run57("Nhập kho 2 pin Oppo Reno 130, hàng của chợ đầu bến Tuấn Anh, vốn 730k, giá lẻ niêm yết chốt cuối mỗi viên 1110k");
    expectSubjectCmd(cmd, "Nhập kho 2 pin Oppo Reno 130, hàng của chợ đầu bến Tuấn Anh, vốn 730k, giá lẻ niêm yết chốt cuối mỗi viên 1110k", "PIN-OPRENO130", 2);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá bãi luân chuyển", "Giá chợ ven bãi", "Chợ đầu bến"],
       ["Oppo Reno 130", "Pin", "PIN-OPRENO130", 2, 730000, "chợ ven cồn chưa báo giá", "Tuấn Anh"]], v57Products, { 4: "cost", 6: "supplier" } as any);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(pv.mapping).toContainEqual({ field: "Giá gốc", header: "Giá bãi luân chuyển" });
    expect(pv.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Chợ đầu bến" });
    for (const [costCol, priceCol] of [
      ["Giá bãi luân chuyển", "Giá chợ ven bãi"],
      ["Giá trung tâm luân chuyển", "Giá chợ đầu bến"],
      ["Transfer terminal price", "Cove store price"],
      ["Interchange terminal price", "Soundside store price"],
      ["Giá kho luân chuyển", "Giá chợ xóm bãi"],
      ["Giá bãi gom hàng", "Giá chợ đầu cồn"],
      ["Cargo depot price", "Marina market price"],
    ]) {
      const pvPair = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], v57Products, { 4: "cost", 5: "price" } as any);
      expect(planExcelImport(pvPair, v57Products, { updatePrice: true })[0], `${costCol}/${priceCol}`)
        .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    }
    const form = validateImportRow({ name: "Oppo Reno 130", kind: "pin", sku: "PIN-OPRENO130", existingId: "v57reno130", importQty: 2, cost: 730000, price: null } as any, v57Products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO130", currentQty: 0, importQty: 2, afterQty: 2, cost: 730000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(v57Products)).toBe(before);
  });
});
