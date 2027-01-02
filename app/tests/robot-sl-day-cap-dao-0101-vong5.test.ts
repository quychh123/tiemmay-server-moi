// Hồi quy vòng 5 (checker vòng 4 NO-GO 42/61): SL chữ/cặp/đôi/bộ
// mọi loại ở phiếu + nhập kho (qty + tổng tiền), token thương hiệu
// chứa số không thành SL, cụm dây X + ứng viên dây/cáp/X trần hỏi
// nhất quán 5 đường (nhập/phiếu/mẫu phiếu/Excel/form), đảo thứ tự
// X cáp/X dây một dòng SL 1. Không whitelist token/thương hiệu mới.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand, resolveRobotTicketTemplatePart } from "../features/ai-bot/robot-intent";
import { validateImportRow } from "../lib/import-validator";

const product = (o: any) => ({
  id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const ds = (products: any[]) => ({
  rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" },
  products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
});
const parse = (products: any[], cmd: string, isAdmin = true) =>
  parseRobotCommand(cmd, { dataset: ds(products), isAdmin, period: { year: 2027, month: 1 } } as any) as any;
const vnd = (n: number) => `${n.toLocaleString("vi-VN")}đ`;
const formOf = (name: string, cand: any) => validateImportRow(
  { name, kind: "linh_kien", sku: "", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any,
  [cand]) as any;
const excelOf = (name: string, cand: any) => buildExcelPreview(
  [["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"], [name, "Linh kiện", "", "1", "215000"]] as any,
  [cand] as any) as any;

const TYPES: Array<[string, string]> = [
  ["pin", "iPhone XS"], ["loa", "Samsung A34"], ["mic", "Samsung A34"],
  ["camera", "Samsung A34"], ["rung", "Samsung A34"], ["chân sạc", "Samsung A34"],
  ["vân tay", "Samsung A34"], ["nút nguồn", "Samsung A34"], ["màn hình", "Samsung A34"],
  ["khay sim", "Samsung A34"], ["wifi", "Samsung A34"], ["kính lưng", "Samsung A34"],
  ["vỏ máy", "Samsung A34"], ["khung viền", "Samsung A34"], ["ron", "Samsung A34"],
  ["ic", "Samsung A34"], ["đèn flash", "Samsung A34"], ["ốc vít", "Samsung A34"],
  ["face id", "iPhone XS"], ["cáp loa", "Samsung A34"], ["dây loa", "Samsung A34"],
  ["loa cáp", "Samsung A34"], ["loa dây", "Samsung A34"],
];

describe("vòng 5: SL chữ mọi loại × phiếu + nhập — qty + tổng tiền đúng", () => {
  it.each(TYPES)("%s %s: phiếu hai ×2 tổng 900k, nhập ba ×3 tổng 645k", (type, model) => {
    const tkt = parse([], `tạo phiếu thay hai ${type} ${model} cho anh Hùng gốc 215000 khách 450000`);
    expect(tkt.draft?.ticket?.parts?.length, tkt.answer).toBe(1);
    expect(tkt.draft.ticket.parts[0].qty, tkt.answer).toBe(2);
    expect(tkt.answer).toContain(vnd(900000));
    const imp = parse([], `nhập kho ba ${type} ${model} gốc 215000`);
    expect(imp.draft?.preview?.importQty, imp.answer).toBe(3);
    expect(imp.answer).toContain(vnd(645000));
  });
  it.each([
    ["sáu", 6], ["bốn", 4], ["năm", 5], ["bảy", 7], ["tám", 8], ["chín", 9], ["mười", 10],
  ] as const)("phiếu + nhập SL chữ %s pin/loa/vân tay", (word, qty) => {
    for (const [type, model] of [["pin", "iPhone XS"], ["loa", "Samsung A34"], ["vân tay", "Samsung A34"]] as const) {
      const tkt = parse([], `tạo phiếu thay ${word} ${type} ${model} cho anh Hùng gốc 215000 khách 450000`);
      expect(tkt.draft?.ticket?.parts?.[0]?.qty, tkt.answer).toBe(qty);
      expect(tkt.answer).toContain(vnd(qty * 450000));
      const imp = parse([], `nhập kho ${word} ${type} ${model} gốc 215000`);
      expect(imp.draft?.preview?.importQty, imp.answer).toBe(qty);
      expect(imp.answer).toContain(vnd(qty * 215000));
    }
  });
  it.each(TYPES)("%s: cặp/đôi/bộ/hai bộ phiếu + nhập đúng qty", (type, model) => {
    for (const [phrase, qty] of [["một cặp", 2], ["đôi", 2], ["bộ", 1], ["hai bộ", 2], ["một bộ", 1]] as const) {
      const tkt = parse([], `tạo phiếu thay ${phrase} ${type} ${model} cho anh Hùng gốc 215000 khách 450000`);
      expect(tkt.draft?.ticket?.parts?.length, `${phrase} ${type} :: ${tkt.answer}`).toBe(1);
      expect(tkt.draft.ticket.parts[0].qty, `${phrase} ${type} :: ${tkt.answer}`).toBe(qty);
      expect(tkt.answer).toContain(vnd(qty * 450000));
      const imp = parse([], `nhập kho ${phrase} ${type} ${model} gốc 215000`);
      expect(imp.draft?.preview?.importQty, `${phrase} ${type} :: ${imp.answer}`).toBe(qty);
      expect(imp.answer).toContain(vnd(qty * 215000));
    }
  });
});

describe("vòng 5: token chứa số không thành SL phiếu + nhập", () => {
  it.each(["Bravon7", "Vorpe9", "Klynt2", "NexCell9", "Zantix2027", "Melor3"])(
    "%s cáp loa/dây loa/loa: qty 1 tổng đúng", (tok) => {
      for (const type of ["cáp loa", "dây loa", "loa", "loa cáp"]) {
        const tkt = parse([], `tạo phiếu thay ${type} ${tok} Samsung A34 cho anh Hùng gốc 215000 khách 450000`);
        expect(tkt.draft?.ticket?.parts?.length, `${type} ${tok} :: ${tkt.answer}`).toBe(1);
        expect(tkt.draft.ticket.parts[0].qty, `${type} ${tok} :: ${tkt.answer}`).toBe(1);
        expect(tkt.answer).toContain(vnd(450000));
        const imp = parse([], `nhập kho ${type} ${tok} Samsung A34 gốc 215000`);
        expect(imp.draft?.preview?.importQty, `${type} ${tok} :: ${imp.answer}`).toBe(1);
        expect(imp.answer).toContain(vnd(215000));
      }
    });
});

describe("vòng 5: dây X + ứng viên dây/cáp/X trần hỏi 5 đường", () => {
  it.each(["loa", "mic", "camera", "rung", "chân sạc", "vân tay", "nút nguồn", "màn hình", "khay sim", "wifi"])(
    "dây %s Klynt, kho dây trần: nhập/phiếu/mẫu/Excel/form đều hỏi DAY-A34", (x) => {
      const cand = product({ id: "DAY-A34", sku: "DAY-A34", name: "dây Samsung A34", model: "Samsung A34" });
      const imp = parse([cand], `nhập kho dây ${x} Klynt Samsung A34 gốc 215000`);
      expect(imp.draft, imp.answer).toBeNull();
      expect(imp.answer).toContain("DAY-A34");
      const tkt = parse([cand], `tạo phiếu thay dây ${x} Klynt Samsung A34 cho anh Hùng gốc 215000 khách 450000`);
      expect(tkt.draft?.ticket?.parts?.length, tkt.answer).toBe(1);
      expect(tkt.draft.ticket.parts[0].where, tkt.answer).not.toBe("ngoài kho");
      expect(tkt.warnings.join(" ")).toContain("DAY-A34");
      const mau: any = resolveRobotTicketTemplatePart(ds([cand]) as any,
        { device: "Samsung A34", name: `dây ${x} Klynt Samsung A34` });
      expect(mau, JSON.stringify(mau)).toBeNull();
      const form = formOf(`dây ${x} Klynt Samsung A34`, cand);
      expect(form.checkStatus, JSON.stringify(form)).toBe("red");
      expect(form.errors.join(" ")).toContain("DAY-A34");
      const excel = excelOf(`Dây ${x} Klynt Samsung A34`, cand);
      expect(excel.rows[0].checkStatus, JSON.stringify(excel.rows[0])).toBe("red");
      expect(excel.rows[0].errors.join(" ")).toContain("DAY-A34");
    });
  it.each([
    ["dây loa", "cáp iPhone XR", "CAP-XR"],
    ["cáp loa", "dây iPhone XR", "DAY-XR"],
    ["loa cáp", "dây iPhone XR", "DAY-XR"],
    ["loa dây", "cáp iPhone XR", "CAP-XR"],
    ["dây loa", "loa iPhone XR", "LOA-XR"],
    ["cáp mic", "dây iPhone XR", "DAY-XR"],
    ["mic dây", "cáp iPhone XR", "CAP-XR"],
  ] as const)("%s Klynt, kho %s: hỏi %s mọi đường", (typed, candName, sku) => {
    const cand = product({ id: sku, sku, name: candName, model: "iPhone XR" });
    const imp = parse([cand], `nhập kho ${typed} Klynt iPhone XR gốc 215000`);
    expect(imp.draft, imp.answer).toBeNull();
    expect(imp.answer).toContain(sku);
    const tkt = parse([cand], `tạo phiếu thay ${typed} Klynt iPhone XR cho anh Hùng gốc 215000 khách 450000`);
    expect(tkt.draft?.ticket?.parts?.length, tkt.answer).toBe(1);
    expect(tkt.draft.ticket.parts[0].where, tkt.answer).not.toBe("ngoài kho");
    expect(tkt.warnings.join(" ")).toContain(sku);
    const mau: any = resolveRobotTicketTemplatePart(ds([cand]) as any,
      { device: "iPhone XR", name: `${typed} Klynt iPhone XR` });
    expect(mau, JSON.stringify(mau)).toBeNull();
    const form = formOf(`${typed} Klynt iPhone XR`, cand);
    expect(form.checkStatus, JSON.stringify(form)).toBe("red");
    expect(form.errors.join(" ")).toContain(sku);
    const excel = excelOf(`${typed} Klynt iPhone XR`, cand);
    expect(excel.rows[0].checkStatus, JSON.stringify(excel.rows[0])).toBe("red");
    expect(excel.rows[0].errors.join(" ")).toContain(sku);
  });
  it("đối chứng dương: dây loa đúng token khớp SKU, không ứng viên món mới vàng/Ngoài kho", () => {
    const exact = product({ id: "DL-K", sku: "DL-K", name: "dây loa Klynt Samsung A34", model: "Samsung A34" });
    const imp = parse([exact], "nhập kho dây loa Klynt Samsung A34 gốc 215000");
    expect(imp.draft?.preview?.sku, imp.answer).toBe("DL-K");
    const tkt = parse([exact], "tạo phiếu thay dây loa Klynt Samsung A34 cho anh Hùng gốc 215000 khách 450000");
    expect(tkt.draft?.ticket?.parts?.[0]?.sku, tkt.answer).toBe("DL-K");
    const fresh = parse([], "nhập kho dây loa Klynt Samsung A34 gốc 215000");
    expect(fresh.draft?.preview?.importQty, fresh.answer).toBe(1);
    expect(fresh.draft.preview.checkStatus).toBe("yellow");
    const freshTkt = parse([], "tạo phiếu thay dây loa Klynt Samsung A34 cho anh Hùng gốc 215000 khách 450000");
    expect(freshTkt.draft?.ticket?.parts?.[0]?.where, freshTkt.answer).toBe("ngoài kho");
  });
});

describe("vòng 5: đảo thứ tự X cáp/X dây — một dòng SL 1", () => {
  it.each(["loa cáp", "mic cáp", "camera cáp", "rung cáp", "chân sạc cáp", "vân tay cáp",
    "nút nguồn cáp", "màn hình cáp", "khay sim cáp", "wifi cáp",
    "loa dây", "mic dây", "camera dây", "chân sạc dây"])(
    "%s Samsung A34: nhập ×1 tổng 215k, phiếu 1 dòng ×1 tổng 450k", (typed) => {
      const imp = parse([], `nhập kho ${typed} Samsung A34 gốc 215000`);
      expect(imp.draft?.preview?.importQty, imp.answer).toBe(1);
      expect(imp.answer).toContain(vnd(215000));
      const tkt = parse([], `tạo phiếu thay ${typed} Samsung A34 cho anh Hùng gốc 215000 khách 450000`);
      expect(tkt.draft?.ticket?.parts?.length, tkt.answer).toBe(1);
      expect(tkt.draft.ticket.parts[0].qty, tkt.answer).toBe(1);
      expect(tkt.answer).toContain(vnd(450000));
    });
  it("cáp mặt lưng + cáp loa chuông: phiếu 1 dòng, form/Excel đỏ ứng viên đồng nghĩa", () => {
    const kl = product({ id: "KL-R7", sku: "KL-R7", name: "kính lưng Asus ROG Phone 7", model: "Asus ROG Phone 7" });
    const tkt = parse([kl], "tạo phiếu thay cáp mặt lưng Klynt Asus ROG Phone 7 cho anh Hùng gốc 215000 khách 450000");
    expect(tkt.draft?.ticket?.parts?.length, tkt.answer).toBe(1);
    expect(formOf("cáp mặt lưng Klynt Asus ROG Phone 7", kl).checkStatus).toBe("red");
    expect(excelOf("Cáp mặt lưng Klynt Asus ROG Phone 7", kl).rows[0].checkStatus).toBe("red");
    const ln = product({ id: "LN-Y82", sku: "LN-Y82", name: "loa ngoài Wiko Y82", model: "Wiko Y82" });
    const form = formOf("cáp loa chuông Melor Wiko Y82", ln);
    expect(form.checkStatus, JSON.stringify(form)).toBe("red");
    expect(form.errors.join(" ")).toContain("LN-Y82");
    expect(excelOf("Cáp loa chuông Melor Wiko Y82", ln).rows[0].checkStatus).toBe("red");
    const tkt2 = parse([ln], "tạo phiếu thay cáp loa chuông Melor Wiko Y82 cho anh Hùng gốc 215000 khách 450000");
    expect(tkt2.draft?.ticket?.parts?.length, tkt2.answer).toBe(1);
    expect(tkt2.draft.ticket.parts[0].where, tkt2.answer).not.toBe("ngoài kho");
  });
  it("Excel header sau dòng trống: headerLine là dòng gốc trong file", () => {
    const grid = [["BẢNG GIÁ"], ["Tháng 1"], ["Cập nhật"], [""],
      ["Hàng hóa", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ["Loa Klynt Honor Magic6", "LOA-MG6", "2", "120000", "300000"]];
    const prev: any = buildExcelPreview(grid as any, [] as any);
    expect(prev.headerLine).toBe(5);
    expect(prev.rows[0].line).toBe(6);
    expect(prev.rows[0].cost).toBe(120000);
    expect(prev.rows[0].price).toBe(300000);
  });
});
