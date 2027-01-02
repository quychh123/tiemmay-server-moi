// Hồi quy vòng sửa NO-GO THAY THẾ HTML (02/01/2027): họ 1 loại/
// thương hiệu cụ thể + họ 2 SL mơ hồ, phủ mọi model/loại/thương
// hiệu, nhất quán nhập/phiếu/bán với Excel/form. Implementation
// HTML duy nhất, không parser cũ/whitelist tích lũy.
import { describe, expect, it } from "vitest";
import { parseRobotCommand, type RobotContext } from "../features/ai-bot/robot-intent";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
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

const MODELS = ["iPhone XS", "iPhone 12", "iPhone 13 Pro Max", "Samsung A55", "Samsung S23 Ultra", "Vivo X43", "Oppo Reno 11"];
const SPECIFIC: Array<[string, string]> = [
  ["camera trước", "Camera trước"], ["camera sau", "Camera sau"],
  ["loa trong", "Loa trong"], ["loa ngoài", "Loa ngoài"],
  ["cảm biến vân tay siêu âm", "Cảm biến vân tay"], ["keo dán màn hình", "Keo"],
  ["ic nguồn", "IC nguồn"], ["đèn flash", "Đèn flash"], ["ốc vít", "Ốc vít"],
  ["màn hình", "Màn hình"], ["cổng sạc", "Cổng sạc"], ["mic", "Mic"],
];

describe("họ 1 — phiếu vắng mặt giữ đúng loại cụ thể mọi model", () => {
  it("12 loại × 7 model: Ngoài kho, tên đúng loại, không generic khác", () => {
    for (const model of MODELS) {
      for (const [phrase, label] of SPECIFIC) {
        const r = parseRobotCommand(
          `tạo phiếu ${model} thay ${phrase} gốc 100k khách 250k`, ctxOf([]));
        if (r.draft?.type !== "ticket") throw new Error(`${model} ${phrase}: ${r.answer}`);
        const part = r.draft.ticket.parts[0];
        expect(part.name, `${model} ${phrase}`).toContain(label);
        expect(part.status, `${model} ${phrase}`).toContain("Ngoài kho · Chờ mua linh kiện");
        expect(part.sale).toBe(250000);
      }
    }
  });
});

describe("họ 1 — phiếu/nhập khớp đúng biến thể + thương hiệu trong kho", () => {
  const stock: Product[] = [
    product({ id: "pin-xs", sku: "PIN-IPXS", name: "Pin iPhone XS", kind: "pin", model: "iPhone XS", cost: 200000, price: 400000 }),
    product({ id: "pin-pisen", sku: "PIN-IPXS-PISEN", name: "Pin Pisen iPhone XS", kind: "pin", model: "iPhone XS", brand: "Pisen", cost: 230000, price: 450000, qty: 3 }),
    product({ id: "pin-zin", sku: "PIN-IPXS-ZIN", name: "Pin Zin iPhone XS", kind: "pin", model: "iPhone XS", brand: "Zin", cost: 260000, price: 500000 }),
    product({ id: "cam-sau", sku: "CAMSAU-IP12", name: "Camera sau iPhone 12" }),
    product({ id: "cam-truoc", sku: "CAMTRUOC-IP12", name: "Camera trước iPhone 12", cost: 150000, price: 300000 }),
    product({ id: "loa-trong", sku: "LOATRONG-IP12", name: "Loa trong iPhone 12" }),
    product({ id: "loa-ngoai", sku: "LOANGOAI-IP12", name: "Loa ngoài iPhone 12", cost: 120000, price: 240000 }),
    product({ id: "man", sku: "MH-IP12", name: "Màn hình iPhone 12", cost: 900000, price: 1500000 }),
    product({ id: "cap", sku: "CAP-01", name: "Dây sạc Type-C", kind: "phu_kien", model: "", cost: 60000, price: 150000, qty: 10 }),
  ];
  const admin = ctxOf(stock);
  const part = (cmd: string, ctx = admin) => {
    const r = parseRobotCommand(cmd, ctx);
    if (r.draft?.type !== "ticket") throw new Error(cmd + " => " + r.answer);
    return r.draft.ticket.parts[0];
  };

  it("phiếu thương hiệu Pisen/Zin khớp SKU thương hiệu; trần giữ trần", () => {
    expect(part("tạo phiếu iPhone XS thay pin Pisen").sku).toBe("PIN-IPXS-PISEN");
    expect(part("tạo phiếu iPhone XS thay pin Pisen").sale).toBe(450000);
    expect(part("tạo phiếu iPhone XS thay pin Zin").sku).toBe("PIN-IPXS-ZIN");
    expect(part("tạo phiếu iPhone XS thay pin").sku).toBe("PIN-IPXS");
    // Thương hiệu chưa có SKU riêng (Vtech) → SKU trần cùng loại+model như nhập kho
    expect(part("tạo phiếu iPhone XS thay pin Vtech").sku).toBe("PIN-IPXS");
  });

  it("phiếu biến thể trước/sau, trong/ngoài khớp đúng SKU", () => {
    expect(part("tạo phiếu iPhone 12 thay camera trước").sku).toBe("CAMTRUOC-IP12");
    expect(part("tạo phiếu iPhone 12 thay camera sau").sku).toBe("CAMSAU-IP12");
    expect(part("tạo phiếu iPhone 12 thay loa ngoài").sku).toBe("LOANGOAI-IP12");
    expect(part("tạo phiếu iPhone 12 thay loa trong").sku).toBe("LOATRONG-IP12");
  });

  it("nhập kho biến thể khớp đúng SKU; generic chỉ hỏi ứng viên cùng loại", () => {
    for (const [phrase, sku] of [["camera sau", "CAMSAU-IP12"], ["camera trước", "CAMTRUOC-IP12"],
      ["loa ngoài", "LOANGOAI-IP12"], ["loa trong", "LOATRONG-IP12"]] as const) {
      const r = parseRobotCommand(`Nhập kho 2 ${phrase} iPhone 12 vốn 100k`, admin);
      expect(r.ok, r.answer).toBe(true);
      if (r.draft?.type !== "import") throw new Error(r.answer);
      expect(r.draft.sku).toBe(sku);
    }
    const g = parseRobotCommand("Nhập kho 2 camera iPhone 12 vốn 100k", admin);
    expect(g.ok).toBe(false);
    expect(g.answer).toContain("CAMTRUOC-IP12");
    expect(g.answer).toContain("CAMSAU-IP12");
    expect(g.answer).not.toContain("LOATRONG-IP12");
    expect(g.answer).not.toContain("MH-IP12");
  });

  it("nhập kho họ ic/flash/ốc/keo/cảm biến là linh kiện mọi model, không điện thoại", () => {
    for (const model of MODELS) {
      for (const phrase of ["ic nguồn", "đèn flash", "ốc vít", "keo dán màn hình", "cảm biến vân tay"]) {
        const r = parseRobotCommand(`Nhập kho 2 ${phrase} ${model} vốn 100k`, ctxOf([]));
        expect(r.ok, `${phrase} ${model}: ${r.answer}`).toBe(true);
        if (r.draft?.type !== "import") throw new Error(r.answer);
        expect(r.draft.kind, `${phrase} ${model}`).toBe("linh_kien");
      }
    }
  });

  it("SALES phiếu pin Pisen không lộ giá gốc; SALES nhập kho bị chặn", () => {
    const sales = ctxOf(stock, false);
    const s = parseRobotCommand("tạo phiếu iPhone XS thay pin Pisen", sales);
    expect(JSON.stringify(s)).not.toContain("230000");
    expect(s.answer).not.toContain("giá gốc");
    if (s.draft?.type !== "ticket") throw new Error(s.answer);
    expect(s.draft.ticket.parts[0].sku).toBe("PIN-IPXS-PISEN");
    expect(parseRobotCommand("Nhập kho 2 camera sau iPhone 12 vốn 100k", sales).ok).toBe(false);
  });
});

describe("họ 2 — SL mơ hồ chặn nhất quán nhập/phiếu/bán + Excel/form", () => {
  const stock: Product[] = [
    product({ id: "pin-xs", sku: "PIN-IPXS", name: "Pin iPhone XS", kind: "pin", model: "iPhone XS", cost: 200000, price: 400000 }),
    product({ id: "cap", sku: "CAP-01", name: "Dây sạc Type-C", kind: "phu_kien", model: "", cost: 60000, price: 150000, qty: 10 }),
  ];
  const admin = ctxOf(stock);
  const AMBIG = ["khoảng 2", "vài", "mấy", "2-3", "~2", "ba", "hai tá", "2.5", "0", "-2"];
  const blocked = (cmd: string) => {
    const r = parseRobotCommand(cmd, admin);
    return !r.ok && r.draft == null
      && r.warnings.some((w) => /số lượng chưa rõ/i.test(w));
  };

  it("nhập/phiếu/bán mọi dạng mơ hồ đều chặn hỏi rõ, không ok lặng", () => {
    for (const q of AMBIG) {
      expect(blocked(`Nhập kho ${q} pin iPhone XS vốn 210k`), `nhập ${q}`).toBe(true);
      expect(blocked(`tạo phiếu iPhone XS thay ${q} pin`), `phiếu ${q}`).toBe(true);
      expect(blocked(`Bán ${q} dây sạc`), `bán ${q}`).toBe(true);
    }
  });

  it("SL nguyên rõ giữ nguyên; tiền/model không chặn oan", () => {
    const imp = parseRobotCommand("Nhập kho 2 pin Vtech iPhone XS vốn 210k", admin);
    expect(imp.ok, imp.answer).toBe(true);
    if (imp.draft?.type !== "import") throw new Error(imp.answer);
    expect(imp.draft.qty).toBe(2);
    expect(imp.draft.sku).toBe("PIN-IPXS");
    const ticket = parseRobotCommand("tạo phiếu iPhone XS thay 2 pin", admin);
    expect(ticket.ok, ticket.answer).toBe(true);
    if (ticket.draft?.type !== "ticket") throw new Error(ticket.answer);
    expect(ticket.draft.ticket.parts[0].qty).toBe(2);
    expect(ticket.draft.total).toBe(800000);
    const sale = parseRobotCommand("Bán 2 dây sạc", admin);
    expect(sale.ok, sale.answer).toBe(true);
    if (sale.draft?.type !== "sale-accessory") throw new Error(sale.answer);
    expect(sale.draft.total).toBe(300000);
    // "một dây" là đơn giá, không phải SL mơ hồ
    expect(ambiguousQuantityPhrase("Nhập thêm vào kho 5 dây sạc Type-C, vốn 35k một dây, giá bán 89k")).toBeNull();
    expect(ambiguousQuantityPhrase("Nhập kho 2 pin iPhone 13 Pro Max vốn 210k")).toBeNull();
  });

  it("Excel/form cùng dạng đỏ; validator chung nhận diện cụm mơ hồ", () => {
    for (const q of ["khoảng 2", "vài", "2-3", "~2", "ba", "2.5", "0", "-2"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin iPhone XS", "Pin", "PIN-IPXS", q, 210000, 400000]] as never, stock);
      expect(pv.rows[0].checkStatus, `Excel ${q}`).toBe("red");
    }
    for (const qty of [0, -2, 2.5]) {
      expect(validateImportRow(
        { name: "Pin iPhone XS", kind: "pin", sku: "PIN-IPXS", importQty: qty, cost: 210000, price: 400000 },
        stock).checkStatus, `form ${qty}`).toBe("red");
    }
    expect(validateImportRow(
      { name: "Pin iPhone XS", kind: "pin", sku: "PIN-IPXS", importQty: 2, cost: 210000, price: null },
      stock).checkStatus).toBe("yellow"); // thiếu Giá khách vàng vẫn nhập
  });
});
