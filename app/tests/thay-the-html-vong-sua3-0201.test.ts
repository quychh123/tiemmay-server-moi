// Hồi quy vòng sửa 3 (sau checker vòng sửa 2 NO-GO 11/15,
// probe 2 PASS/6 FAIL): họ 1 loại ghép đầu danh từ + loại mới,
// họ 2 SL khoảng-đến/giới hạn/lượng từ/hệ số trần, họ 3 Excel/
// form tên lệch model/thương hiệu chứa số/Titan/loại ghép đỏ.
// Implementation HTML duy nhất, không parser cũ/whitelist.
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
const stock: Product[] = [
  product({ id: "pin-xs", sku: "PIN-IPXS", name: "Pin iPhone XS", kind: "pin", model: "iPhone XS", cost: 200000, price: 400000 }),
  product({ id: "pin-2uul", sku: "PIN-IPXS-2UUL", name: "Pin 2UUL iPhone XS", kind: "pin", model: "iPhone XS", brand: "2UUL", cost: 190000, price: 380000, qty: 4 }),
  product({ id: "pin-titan", sku: "PIN-IPXS-TITAN", name: "Pin Titan iPhone XS", kind: "pin", model: "iPhone XS", brand: "Titan", cost: 210000, price: 420000 }),
  product({ id: "man12", sku: "MH-IP12", name: "Màn hình iPhone 12", cost: 900000, price: 1500000 }),
  product({ id: "wifi-a55", sku: "WIFI-A55", name: "Wifi Samsung Galaxy A55", model: "Samsung Galaxy A55" }),
  product({ id: "mic12", sku: "MIC-IP12", name: "Mic iPhone 12" }),
  product({ id: "loa12", sku: "LOA-IP12", name: "Loa iPhone 12" }),
  product({ id: "cap", sku: "CAP-01", name: "Dây sạc Type-C", kind: "phu_kien", model: "", cost: 60000, price: 150000, qty: 10 }),
];
const dsOf = (products: Product[]): StoreDataset => ({
  rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" },
  products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
});
const admin: RobotContext = { dataset: dsOf(stock), isAdmin: true, period: { year: 2027, month: 1 } };
const sales: RobotContext = { dataset: dsOf(stock), isAdmin: false, period: { year: 2027, month: 1 } };
const empty: RobotContext = { dataset: dsOf([]), isAdmin: true, period: { year: 2027, month: 1 } };
const part = (cmd: string, ctx = admin) => {
  const r = parseRobotCommand(cmd, ctx);
  if (r.draft?.type !== "ticket" || !r.draft.ticket.parts[0]) throw new Error(cmd + " => " + r.answer);
  return r.draft.ticket.parts[0];
};
const imp = (cmd: string, ctx = admin) => {
  const r = parseRobotCommand(cmd, ctx);
  if (r.draft?.type !== "import") throw new Error(cmd + " => " + r.answer);
  return r.draft;
};

describe("họ 1 — loại ghép đầu danh từ là loại riêng + loại mới", () => {
  it("kho có generic: cáp/kính màn hình, board/dây wifi, mic/loa đàm thoại, socket/chân pin không khớp SKU generic", () => {
    const cases: Array<[string, string, string]> = [
      ["tạo phiếu iPhone 12 thay cáp màn hình gốc 100k khách 250k", "MH-IP12", "cáp màn hình"],
      ["tạo phiếu iPhone 12 thay kính màn hình gốc 100k khách 250k", "MH-IP12", "kính màn hình"],
      ["tạo phiếu Samsung A55 thay board wifi gốc 100k khách 250k", "WIFI-A55", "board wifi"],
      ["tạo phiếu Samsung A55 thay dây wifi gốc 100k khách 250k", "WIFI-A55", "dây wifi"],
      ["tạo phiếu iPhone 12 thay mic đàm thoại gốc 100k khách 250k", "MIC-IP12", "mic đàm thoại"],
      ["tạo phiếu iPhone 12 thay loa đàm thoại gốc 100k khách 250k", "LOA-IP12", "loa đàm thoại"],
      ["tạo phiếu iPhone XS thay socket pin gốc 100k khách 250k", "PIN-IPXS", "socket pin"],
      ["tạo phiếu iPhone XS thay chân pin gốc 100k khách 250k", "PIN-IPXS", "chân pin"],
      ["tạo phiếu iPhone 12 thay mạch wifi gốc 100k khách 250k", "WIFI-A55", "mạch wifi"],
      ["tạo phiếu iPhone 12 thay cáp loa gốc 100k khách 250k", "LOA-IP12", "cáp loa"],
    ];
    for (const [cmd, genericSku, label] of cases) {
      const p = part(cmd);
      expect(p.sku, cmd).not.toBe(genericSku);
      expect(p.status, cmd).toContain("Ngoài kho · Chờ mua linh kiện");
      expect(p.name.toLowerCase(), cmd).toContain(label);
    }
    expect(imp("Nhập kho 2 cáp màn hình iPhone 12 vốn 90k").sku).not.toBe("MH-IP12");
    expect(imp("Nhập kho 2 board wifi Samsung A55 vốn 90k").sku).not.toBe("WIFI-A55");
    expect(imp("Nhập kho 2 mic đàm thoại iPhone 12 vốn 90k").sku).not.toBe("MIC-IP12");
    expect(resolveRobotTicketTemplatePart(dsOf(stock),
      { device: "iPhone 12", name: "Cáp màn hình", request: "thay cáp màn hình" })?.product.sku).not.toBe("MH-IP12");
    expect(resolveRobotTicketTemplatePart(dsOf(stock),
      { device: "Samsung A55", name: "Board wifi", request: "thay board wifi" })?.product.sku).not.toBe("WIFI-A55");
  });

  it("vắng mặt: mặt kính/mạch sạc/nút home/khay thẻ/đèn nền + cụm ghép phiếu Ngoài kho đúng tên, nhập linh_kien không thành điện thoại", () => {
    const types = ["mặt kính", "mạch sạc", "nút home", "khay thẻ", "đèn nền",
      "cáp màn hình", "kính màn hình", "board wifi", "dây wifi", "mic đàm thoại",
      "loa đàm thoại", "socket pin", "chân pin", "mic thu âm"];
    for (const t of types) {
      const p = part(`tạo phiếu iPhone 12 thay ${t} gốc 100k khách 250k`, empty);
      expect(p.status, t).toContain("Ngoài kho · Chờ mua linh kiện");
      expect(p.name.toLowerCase(), t).toContain(t);
      expect(p.cost, t).toBe(100000);
      expect(p.sale, t).toBe(250000);
      const d = imp(`Nhập kho 2 ${t} iPhone 12 vốn 90k`, empty);
      expect(d.kind, t).toBe("linh_kien");
      expect(d.name.toLowerCase(), t).toContain(t);
      expect(d.qty, t).toBe(2);
    }
    // Không ghi model vẫn là linh kiện, không đòi IMEI điện thoại.
    for (const t of ["mặt kính", "mạch sạc", "nút home", "khay thẻ", "đèn nền", "board wifi", "cáp màn hình"]) {
      const d = imp(`Nhập kho 2 ${t} vốn 90k`, empty);
      expect(d.kind, t).toBe("linh_kien");
    }
    // SALES phiếu cụm ghép: Ngoài kho đúng tên, không lộ giá gốc.
    const s = parseRobotCommand("tạo phiếu iPhone 12 thay cáp màn hình gốc 100k khách 250k", sales);
    expect(JSON.stringify(s)).toContain("Cáp màn hình");
    expect(JSON.stringify(s)).not.toContain("100000");
  });
});

describe("họ 2 — SL khoảng-đến/giới hạn/lượng từ/hệ số trần chặn hỏi rõ", () => {
  it("trước tên món: độ/khoảng đến/không quá/trở lên/dăm ba/vài ba/gần chục/chục/tá chặn nhập/phiếu/bán, draft null", () => {
    const forms = ["độ 2", "2 đến 3", "từ 2 đến 3", "2 tới 3", "hai đến ba",
      "không quá 2", "2 trở lên", "2 trở xuống", "dăm ba", "vài ba", "dăm bảy",
      "gần chục", "chục", "tá", "hàng chục", "cả tá"];
    for (const f of forms) {
      for (const cmd of [
        `Nhập kho ${f} pin iPhone XS vốn 210k`,
        `tạo phiếu iPhone XS thay ${f} pin`,
        `bán ${f} dây sạc`,
      ]) {
        const r = parseRobotCommand(cmd, admin);
        expect(r.ok, cmd + " => " + r.answer).toBe(false);
        expect(r.draft, cmd).toBeNull();
        expect(r.answer, cmd).toContain("Số lượng chưa rõ");
      }
      expect(ambiguousQuantityPhrase(`nhập kho ${f} pin`), f).toBeTruthy();
    }
  });

  it("sau tên món + Excel ô SL mơ hồ đỏ plan rỗng; SL nguyên/model/giá/ngày/% không chặn oan", () => {
    for (const cmd of [
      "Nhập kho pin iPhone XS 2 đến 3 cái vốn 210k",
      "tạo phiếu iPhone XS thay pin 2 đến 3 cái",
      "Nhập kho pin iPhone XS không quá 2 cái vốn 210k",
      "tạo phiếu iPhone XS thay pin 2 cái trở lên",
      "Nhập kho pin iPhone XS chục cái vốn 210k",
      "tạo phiếu iPhone XS thay pin tá cái",
    ]) {
      const r = parseRobotCommand(cmd, admin);
      expect(r.ok, cmd + " => " + r.answer).toBe(false);
      expect(r.draft, cmd).toBeNull();
    }
    const hdr = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const cell of ["độ 2", "2 đến 3", "từ 2 đến 3", "không quá 2", "2 trở lên", "dăm ba", "vài ba", "gần chục", "chục", "tá"]) {
      const pv = buildExcelPreview([hdr, ["Pin iPhone XS", "Pin", "PIN-IPXS", cell, 200000, 400000]] as never, stock);
      expect(pv.rows[0].checkStatus, cell).toBe("red");
      expect(planExcelImport(pv, stock, { updatePrice: true }), cell).toEqual([]);
    }
    // Không chặn oan: SL nguyên rõ, model, giá khoảng, hẹn ngày, % pin.
    expect(imp("Nhập kho 2 pin iPhone XS vốn 210k").qty).toBe(2);
    expect(part("tạo phiếu iPhone 13 Pro Max thay pin").name).toContain("Pin");
    expect(parseRobotCommand("bán 2 dây sạc", admin).ok).toBe(true);
    expect(ambiguousQuantityPhrase("giá từ 200 đến 300k")).toBeNull();
    expect(ambiguousQuantityPhrase("hẹn trả từ 2 đến 3 ngày")).toBeNull();
    expect(ambiguousQuantityPhrase("pin trên 85%")).toBeNull();
    expect(ambiguousQuantityPhrase("nhập kho 2 pin iphone xs vốn 210k")).toBeNull();
  });
});

describe("họ 3 — Excel/form tên lệch model/thương hiệu/loại ghép đỏ", () => {
  const hdr = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
  it("lệch model đỏ plan rỗng; đúng model xanh; thiếu Giá khách vàng; Vtech vàng", () => {
    const redRows: unknown[][] = [
      ["Pin iPhone 11", "Pin", "PIN-IPXS", 2, 200000, 400000],
      ["Pin Samsung Galaxy A55", "Pin", "PIN-IPXS", 2, 200000, 400000],
      ["Màn hình iPhone 13", "Linh kiện", "MH-IP12", 2, 900000, 1500000],
      ["Màn hình 13", "Linh kiện", "MH-IP12", 2, 900000, 1500000],
      ["Pin XS Max", "Pin", "PIN-IPXS", 2, 200000, 400000],
      ["Wifi Samsung Galaxy A54", "Linh kiện", "WIFI-A55", 2, 100000, 200000],
    ];
    for (const row of redRows) {
      const pv = buildExcelPreview([hdr, row] as never, stock);
      expect(pv.rows[0].checkStatus, row.join("|")).toBe("red");
      expect(pv.rows[0].errors.join(" "), row.join("|")).toContain("không khớp tên SKU");
      expect(planExcelImport(pv, stock, { updatePrice: true }), row.join("|")).toEqual([]);
    }
    expect(validateImportRow(
      { name: "Pin iPhone 11", kind: "pin", sku: "PIN-IPXS", importQty: 2, cost: 200000, price: 400000 },
      stock).checkStatus).toBe("red");
    const green = buildExcelPreview([hdr, ["Pin iPhone XS", "Pin", "PIN-IPXS", 2, 200000, 400000]] as never, stock);
    expect(green.rows[0].checkStatus).toBe("green");
    expect(planExcelImport(green, stock, { updatePrice: true }).length).toBe(1);
    const yellow = buildExcelPreview([hdr, ["Pin iPhone XS", "Pin", "PIN-IPXS", 2, 200000, ""]] as never, stock);
    expect(yellow.rows[0].checkStatus).toBe("yellow");
    const vtech = buildExcelPreview([hdr, ["Pin Vtech iPhone XS", "Pin", "PIN-IPXS", 2, 210000, 400000]] as never, stock);
    expect(vtech.rows[0].checkStatus).toBe("yellow");
    expect(planExcelImport(vtech, stock, { updatePrice: true }).length).toBe(1);
  });

  it("lệch brand chứa số/Titan/loại ghép + tên trần SKU brand riêng đỏ plan rỗng; đúng hãng xanh", () => {
    const redRows: unknown[][] = [
      ["Pin 2UUL iPhone XS", "Pin", "PIN-IPXS", 2, 190000, 380000],
      ["Pin Titan iPhone XS", "Pin", "PIN-IPXS", 2, 210000, 420000],
      ["Cáp màn hình iPhone 12", "Linh kiện", "MH-IP12", 2, 90000, 200000],
      ["Kính màn hình iPhone 12", "Linh kiện", "MH-IP12", 2, 90000, 200000],
      ["Board wifi Samsung Galaxy A55", "Linh kiện", "WIFI-A55", 2, 90000, 200000],
      ["Mic đàm thoại iPhone 12", "Linh kiện", "MIC-IP12", 2, 90000, 200000],
      ["Pin iPhone XS", "Pin", "PIN-IPXS-2UUL", 2, 200000, 400000],
      ["Pin iPhone XS", "Pin", "PIN-IPXS-TITAN", 2, 200000, 400000],
      ["Pin Titan iPhone XS", "Pin", "PIN-IPXS-2UUL", 2, 210000, 420000],
    ];
    for (const row of redRows) {
      const pv = buildExcelPreview([hdr, row] as never, stock);
      expect(pv.rows[0].checkStatus, row.join("|")).toBe("red");
      expect(planExcelImport(pv, stock, { updatePrice: true }), row.join("|")).toEqual([]);
    }
    expect(validateImportRow(
      { name: "Pin iPhone XS", kind: "pin", sku: "PIN-IPXS-2UUL", importQty: 2, cost: 200000, price: 400000 },
      stock).checkStatus).toBe("red");
    for (const row of [
      ["Pin 2UUL iPhone XS", "Pin", "PIN-IPXS-2UUL", 2, 190000, 380000],
      ["Pin Titan iPhone XS", "Pin", "PIN-IPXS-TITAN", 2, 210000, 420000],
    ]) {
      const pv = buildExcelPreview([hdr, row] as never, stock);
      expect(pv.rows[0].checkStatus, row.join("|")).toBe("green");
      expect(planExcelImport(pv, stock, { updatePrice: true }).length).toBe(1);
    }
    // Câu lệnh brand chứa số/Titan đúng SKU riêng, SALES không lộ giá gốc.
    expect(part("tạo phiếu iPhone XS thay pin 2UUL").sku).toBe("PIN-IPXS-2UUL");
    expect(part("tạo phiếu iPhone XS thay pin Titan").sku).toBe("PIN-IPXS-TITAN");
    expect(imp("Nhập kho 2 pin Titan iPhone XS vốn 205k").sku).toBe("PIN-IPXS-TITAN");
    const s = parseRobotCommand("tạo phiếu iPhone XS thay pin Titan", sales);
    expect(JSON.stringify(s)).toContain("PIN-IPXS-TITAN");
    expect(JSON.stringify(s)).not.toContain("210000");
  });
});
