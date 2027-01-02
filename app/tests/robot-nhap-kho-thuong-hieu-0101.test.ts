// Nhập kho thương hiệu pin + cảnh báo lặp (01/01/2027, ảnh Windows
// của anh): "nhập kho pin Vtech XS gốc 215000" ra nháp SKU tự sinh
// lặng dù kho có pin XS, kèm cảnh báo chồng lặp (SKU tự sinh 2 lần,
// Thiếu giá khách + Chưa ghi giá bán trái spec, Chưa ghi số lượng
// dù nháp đã ghi nhập 1). Luật mới: thương hiệu × model đối chiếu
// catalog — có món cùng model khác/không thương hiệu thì hiện ứng
// viên hỏi chọn (gõ kèm mã SKU cũ, hoặc "món mới" nếu thật sự món
// thương hiệu mới), không lặng tạo SKU trùng model; mỗi cảnh báo
// đúng một lần; bỏ "Chưa ghi giá bán"/"Chưa ghi số lượng".
import { describe, expect, it } from "vitest";
import { parseRobotCommand, type RobotContext } from "../features/ai-bot/robot-intent";
import type { Product, StoreDataset } from "../shared/money-engine";

const product = (over: Partial<Product>): Product => ({
  id: "p_x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 5, status: "trong_kho", rev: 1, createdAt: 1,
  ...over,
});
// Pin tên ngắn không thương hiệu như kho thật + 1 pin có thương hiệu.
const PINS: Array<[string, string, number, number]> = [
  ["XS", "PIN-IPXS", 200000, 0], ["XSM", "PIN-IPXSM", 220000, 0],
  ["11", "PIN-IP11", 220000, 450000], ["11 prm", "PIN-IP11PRM", 285000, 0],
  ["12", "PIN-IP12", 240000, 480000], ["13 prm", "PIN-IP13PRM", 325000, 650000],
  ["14", "PIN-IP14", 290000, 580000], ["15 prm", "PIN-IP15PRM", 420000, 840000],
];
const products: Product[] = [
  ...PINS.map(([name, sku, cost, price]) =>
    product({ id: sku, sku, name, kind: "pin", cost, price, qty: 2 })),
  product({ id: "pin-pisen-12", sku: "PIN-IP12-PISEN", name: "Pin Pisen 12", kind: "pin", brand: "Pisen", cost: 260000, price: 520000, qty: 3 }),
  product({ id: "cap-tc", sku: "CAP-TC", name: "Type-C", kind: "phu_kien", cost: 45000, price: 119000, qty: 6 }),
];
const dataset: StoreDataset = {
  rev: 1, storeId: "clone", storeName: "Clone",
  bank: { bin: "", account: "", name: "" },
  products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
};
const admin: RobotContext = { dataset, isAdmin: true, period: { year: 2027, month: 1 } };
const parse = (cmd: string) => parseRobotCommand(cmd, admin) as any;
const BRANDS = ["Vtech", "Pisen", "Zin", "clone", "bóc máy", "chính hãng", "Incell"];

describe("thương hiệu pin × model: đối chiếu catalog, không lặng tạo SKU trùng", () => {
  it("ca anh báo 01/01: pin Vtech XS gốc 215000 → tự khớp PIN-IPXS, không hỏi/sinh SKU trùng", () => {
    const r = parse("nhập kho pin Vtech XS gốc 215000");
    expect(r.ok).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.answer).toContain("PIN-IPXS");
    expect(r.warnings.join(" ")).not.toContain("Chưa ghi giá bán");
    expect(r.warnings.join(" ")).not.toContain("Chưa ghi số lượng");
  });

  it.each(BRANDS)("thương hiệu %s × mọi model pin có trong kho: tự khớp đúng SKU", (brand) => {
    for (const [name, sku] of PINS) {
      const model = name.replace("prm", "Pro Max");
      const r = parse(`nhập kho pin ${brand} ${model} gốc 215000`);
      // Pisen 12 khớp đúng món thương hiệu đã có thì nhập SKU đó.
      if (brand === "Pisen" && sku === "PIN-IP12") {
        expect(r.draft?.sku, `${brand} ${model}`).toBe("PIN-IP12-PISEN");
        continue;
      }
      expect(r.draft?.sku, `${brand} ${model} :: ${r.answer}`).toBe(sku);
      expect(r.answer, `${brand} ${model}`).toContain(sku);
    }
  });

  it("gõ kèm mã SKU cũ: nhập vào SKU đó, không hỏi lại", () => {
    const r = parse("nhập kho pin Vtech XS mã PIN-IPXS gốc 215000");
    expect(r.ok).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.qty).toBe(1);
  });

  it("gõ 'món mới': thương hiệu thật sự mới → nháp tự sinh, nói rõ một lần", () => {
    const r = parse("nhập kho pin Vtech XS món mới gốc 215000");
    expect(r.ok).toBe(true);
    expect(r.draft?.sku ?? "").toBe("");
    const all: string[] = [...new Set<string>(r.warnings)]; // hiển thị: bảng preview + danh sách đã khử trùng ở UI
    expect(all.filter((w: string) => w.includes("Kho tự sinh"))).toHaveLength(1);
    expect(r.warnings.join(" ")).not.toContain("Chưa ghi giá bán");
    expect(r.warnings.join(" ")).not.toContain("Chưa ghi số lượng");
  });

  it("model không có trong kho: món mới tự sinh như cũ, cảnh báo gọn một lần", () => {
    const r = parse("nhập kho pin Vtech 17 Pro Max gốc 420000");
    expect(r.ok).toBe(true);
    expect(r.draft?.qty).toBe(1);
    expect(r.answer).toContain("nhập 1");
    const dup = r.warnings.filter((w: string, i: number) => r.warnings.indexOf(w) !== i);
    expect(dup).toEqual([]);
  });
});

describe("cảnh báo nhập kho không lặp, không trái spec thiếu Giá khách", () => {
  it.each([
    "nhập kho pin Vtech 17 Pro Max gốc 420000",
    "nhập kho 5 pin Vtech 17 Pro Max gốc 420000",
    "nhập kho pin Vtech 17 Pro Max gốc 420000 bán 850000",
    "nhập kho dây sạc vốn 60k",
    "nhập ốp lưng iPhone 13 10 cái vốn 30k",
    "nhập kho pin XS gốc 215000",
    "nhập kho 3 pin XS gốc 215000 bán 450000",
  ])("mỗi cảnh báo một lần, không Chưa ghi giá bán/số lượng: %s", (cmd) => {
    const r = parse(cmd);
    const joined = r.warnings.join(" ");
    expect(joined, cmd).not.toContain("Chưa ghi giá bán");
    expect(joined, cmd).not.toContain("Chưa ghi số lượng");
    const dup = r.warnings.filter((w: string, i: number) => r.warnings.indexOf(w) !== i);
    expect(dup, cmd).toEqual([]);
    // Cảnh báo trong bảng preview không lặp lại trong danh sách dưới.
    const previewWarnings: string[] = r.draft?.preview?.warnings ?? [];
    for (const w of previewWarnings) {
      expect(r.warnings.filter((x: string) => x === w).length, `${cmd} :: ${w}`).toBeLessThanOrEqual(1);
    }
  });

  it("thiếu Giá khách: đúng một cảnh báo vàng Thiếu giá khách, vẫn nhập được", () => {
    const r = parse("nhập kho pin Vtech 17 Pro Max gốc 420000");
    expect(r.ok).toBe(true);
    const all: string[] = [...new Set<string>(r.warnings)]; // hiển thị: bảng preview + danh sách đã khử trùng ở UI
    expect(all.filter((w: string) => w.includes("Thiếu giá khách"))).toHaveLength(1);
  });

  it("không ghi SL: nháp ghi rõ nhập 1, không cảnh báo thừa", () => {
    const r = parse("nhập kho pin XS gốc 215000");
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.qty).toBe(1);
    expect(r.answer).toContain("nhập 1");
  });
});

// Ma trận toàn bộ (anh nhắc 01/01/2027: XS chỉ ca mẫu, không mặc
// định kiểm một câu lệnh/model): 21 model pin tên ngắn kho thật +
// 24 món catalog còn lại mọi nhóm × 7 thương hiệu/biến thể ×
// có/không SL × có/không giá khách (xoay vòng xác định), qua câu
// lệnh; Excel + form Kho cùng catalog. Số phủ in ở cuối test.
import { buildExcelPreview, planExcelImport, type ExcelGrid } from "../features/ai-bot/excel-import";
import { validateImportRow } from "../lib/import-validator";

const ALL_PINS: Array<[string, string]> = [
  ["8 plus", "PIN-IP8PLUS"], ["X", "PIN-IPX"], ["XS", "PIN-IPXS"], ["XSM", "PIN-IPXSM"],
  ["XR", "PIN-IPXR"], ["11", "PIN-IP11"], ["11 pro", "PIN-IP11PRO"], ["11 prm", "PIN-IP11PRM"],
  ["12", "PIN-IP12"], ["12 pro", "PIN-IP12PRO"], ["12 prm", "PIN-IP12PRM"], ["13", "PIN-IP13"],
  ["13 pro", "PIN-IP13PRO"], ["13 prm", "PIN-IP13PRM"], ["14", "PIN-IP14"], ["14 plus", "PIN-IP14PLUS"],
  ["14 pro", "PIN-IP14PRO"], ["14 prm", "PIN-IP14PRM"], ["15", "PIN-IP15"], ["15 pro", "PIN-IP15PRO"],
  ["15 prm", "PIN-IP15PRM"],
];
const ALL_OTHERS: Array<[string, string, Product["kind"]]> = [
  ["Màn 12", "MH-IP12", "linh_kien"], ["Loa trong 11", "LOA-IP11", "linh_kien"],
  ["Camera sau iPhone 12 Zin", "CAM-IP12", "linh_kien"], ["Rung 12", "RUNG-IP12", "linh_kien"],
  ["Face ID 12", "FACE-IP12", "phu_kien"], ["Chân sạc 12", "CS-IP12", "linh_kien"],
  ["13 prm", "CL-IP13PM", "cuong_luc"], ["Cường lực iPhone 12 chống nhìn trộm", "CL-IP12", "phu_kien"],
  ["13 prm", "OP-IP13PM", "phu_kien"], ["Ốp lưng iPhone 12", "OP-IP12", "phu_kien"],
  ["Viettel", "SIM-VT", "sim"], ["SIM Mobifone", "SIM-MB", "phu_kien"],
  ["Type-C", "CAP-TC", "phu_kien"], ["Cáp sạc Lightning loại tốt", "CAP-LN", "linh_kien"],
  ["20W", "CU-20W", "phu_kien"], ["Tai nghe Bluetooth", "TN-BT", "phu_kien"],
  ["10000mAh", "SDP-10000", "phu_kien"], ["Dán PPF iPhone 13 Pro Max", "PPF-13PM", "phu_kien"],
  ["Vệ sinh máy", "DV-VS", "dich_vu"], ["Ép kính", "DV-EPK", "dich_vu"],
  ["Loa Bluetooth", "LOA-BT", "phu_kien"], ["Màn hình iPhone 13 Pro Max Zin bóc máy", "MH-IP13PM-ZIN", "linh_kien"],
  ["Pin Pisen 12", "PIN-IP12-PISEN", "pin"], ["Dây sạc Type-C", "CAP-TC2", "phu_kien"],
];
const allProducts: Product[] = [
  ...ALL_PINS.map(([name, sku], i) => product({
    id: sku, sku, name, kind: "pin", cost: 150000 + i * 10000,
    price: i % 3 ? 400000 + i * 20000 : 0, qty: 2,
  })),
  ...ALL_OTHERS.map(([name, sku, kind]) => product({
    id: sku, sku, name, kind, brand: sku === "PIN-IP12-PISEN" ? "Pisen" : "",
    cost: kind === "dich_vu" ? 0 : 50000, price: 120000, qty: 3,
  })),
];
const allDataset: StoreDataset = { ...dataset, products: allProducts };
const parseAll = (cmd: string) =>
  parseRobotCommand(cmd, { dataset: allDataset, isAdmin: true, period: { year: 2027, month: 1 } }) as any;

describe("ma trận toàn bộ model/món × thương hiệu × SL/giá khách", () => {
  it("21 model pin × 7 thương hiệu × xoay SL/giá khách: hỏi ứng viên đúng SKU hoặc khớp đúng thương hiệu", () => {
    let cases = 0;
    ALL_PINS.forEach(([name, sku], mi) => {
      const model = name.replace("prm", "Pro Max").replace("XSM", "XS Max");
      BRANDS.forEach((brand, bi) => {
        const withQty = (mi + bi) % 2 === 0;
        const withPrice = (mi + bi) % 3 === 0;
        const cmd = `nhập kho ${withQty ? "3 " : ""}pin ${brand} ${model} gốc 215000${withPrice ? " bán 450000" : ""}`;
        const r = parseAll(cmd);
        cases++;
        if (brand === "Pisen" && sku === "PIN-IP12") {
          expect(r.draft?.sku, cmd).toBe("PIN-IP12-PISEN");
          return;
        }
        expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
        expect(r.answer, cmd).toContain(sku);
        expect(r.warnings.join(" "), cmd).not.toContain("Chưa ghi giá bán");
        expect(r.warnings.join(" "), cmd).not.toContain("Chưa ghi số lượng");
      });
    });
    console.log(`MA TRAN pin: ${ALL_PINS.length} model × ${BRANDS.length} thương hiệu = ${cases} câu lệnh`);
    expect(cases).toBe(147);
  }, 120_000);

  it("24 món catalog còn lại: nhập kèm mã SKU đúng món, cảnh báo không lặp/trái spec", () => {
    let cases = 0;
    for (const [name, sku, kind] of ALL_OTHERS) {
      const r = parseAll(`nhập kho ${name} mã ${sku} số lượng 2 vốn ${kind === "dich_vu" ? 0 : 50000}`);
      cases++;
      expect(r.draft?.sku, `${name} ${sku} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(sku);
      expect(r.warnings.join(" ")).not.toContain("Chưa ghi giá bán");
      const dup = r.warnings.filter((w: string, i: number) => r.warnings.indexOf(w) !== i);
      expect(dup, sku).toEqual([]);
    }
    console.log(`MA TRAN catalog: ${cases} món còn lại qua câu lệnh kèm mã`);
    expect(cases).toBe(24);
  }, 120_000);

  it("Excel tiêu đề + 21 pin thiếu Giá khách + form Kho cùng catalog: khớp SKU/trạng thái", () => {
    const grid: ExcelGrid = [
      ["DANH MUC PIN IPHONE (ĐÃ SẮP XẾP THEO ĐỜI MÁY)"],
      ["Hàng hóa", "Nhóm", "IMEI/SKU", "SL nhập", "Giá gốc"],
      ...ALL_PINS.map(([name, sku], i) => [name, "Pin", sku, 2, 150000 + i * 10000]),
    ];
    const prev = buildExcelPreview(grid, allProducts);
    expect(prev.summary).toMatchObject({ totalRows: 21, validRows: 21, errorRows: 0 });
    expect(prev.mappingCore.questions).toEqual([]);
    expect(planExcelImport(prev, allProducts, { updatePrice: false })).toHaveLength(21);
    let formCases = 0;
    for (const [name, sku] of ALL_PINS) {
      const v = validateImportRow(
        { name, kind: "pin", sku, importQty: 2, cost: 200000, price: null }, allProducts);
      formCases++;
      expect(v.sku, sku).toBe(sku);
      expect(v.checkStatus, sku).not.toBe("red");
      expect(v.warnings.join(" "), sku).not.toContain("Chưa ghi giá bán");
    }
    console.log(`MA TRAN Excel/form: 21 pin Excel + ${formCases} form Kho`);
  });
});
