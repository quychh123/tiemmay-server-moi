// SO SÁNH MÃ MỚI (zip tiemmay-robot-ai-source-20270102, 02/01/2027):
// extracted.js là bản trích HTML ROOTFIX-OUTSIDE đã thay vào app
// (531/534 dòng dài nguyên văn trong HTML), engine.js 129 dòng là
// bản rút gọn thiếu bán nhanh/bán máy/thu-chi/QA/Excel-file/SAF và
// lệch luật live (Vtech không đối chiếu SKU, SL mơ hồ lặng qty,
// loại cụ thể gộp generic, đầu vào/bán ra tự map). Test này khóa
// implementation DUY NHẤT hiện tại (HTML + 3 vòng sửa checker)
// không hồi quy về hành vi mã zip trên đúng các ca probe so sánh.
import { describe, expect, it } from "vitest";
import { parseRobotCommand, type RobotContext } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { buildInventoryMapping } from "../lib/robot-inventory-mapping-core";
import type { Product, StoreDataset } from "../shared/money-engine";

const product = (o: Partial<Product>): Product => ({
  id: "x", sku: "X", name: "M", kind: "linh_kien", model: "iPhone 12", brand: "",
  color: "", imei: "", cost: 100000, price: 200000, qty: 2, status: "trong_kho",
  rev: 1, createdAt: 1, ...o,
});
const stock: Product[] = [
  product({ id: "pin-xs", sku: "PIN-IPXS", name: "Pin iPhone XS", kind: "pin", model: "iPhone XS", cost: 210000, price: 450000, qty: 4 }),
  product({ id: "pin-pisen", sku: "PIN-IPXS-PISEN", name: "Pin Pisen iPhone XS", kind: "pin", model: "iPhone XS", brand: "Pisen", cost: 230000, price: 480000 }),
  product({ id: "pin-deji", sku: "PIN-IPXS-DEJI", name: "Pin Deji iPhone XS", kind: "pin", model: "iPhone XS", brand: "Deji", cost: 240000, price: 500000, qty: 1 }),
  product({ id: "man12", sku: "MH-IP12", name: "Màn hình iPhone 12", cost: 700000, price: 1200000 }),
  product({ id: "camtruoc", sku: "CAMTRUOC-IP12", name: "Camera trước iPhone 12", cost: 200000, price: 400000 }),
  product({ id: "camsau", sku: "CAMSAU-IP12", name: "Camera sau iPhone 12", cost: 300000, price: 600000 }),
  product({ id: "cap", sku: "CAP-TC", name: "Dây sạc Type-C", kind: "phu_kien", model: "", cost: 60000, price: 150000, qty: 10 }),
  product({ id: "dt14", sku: "DT-IP14P-128", name: "iPhone 14 Pro 128GB", kind: "may_iphone", model: "iPhone 14 Pro", imei: "353456789012388", cost: 14000000, price: 16500000, qty: 1 }),
];
const dsOf = (products: Product[]): StoreDataset => ({
  rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" },
  products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
});
const admin: RobotContext = { dataset: dsOf(stock), isAdmin: true, period: { year: 2027, month: 1 } };
const sales: RobotContext = { dataset: dsOf(stock), isAdmin: false, period: { year: 2027, month: 1 } };

describe("so sánh mã zip — thương hiệu pin / loại cụ thể (mã zip: Vtech sku rỗng, camera trước ambiguous, cáp màn hình vào MH)", () => {
  it("Vtech chưa SKU riêng vào PIN-IPXS không sinh trùng; Pisen/Deji vào SKU hãng; cảnh báo không lặp", () => {
    const v = parseRobotCommand("Nhập kho 2 pin Vtech iPhone XS vốn 210k", admin);
    expect(v.draft?.type).toBe("import");
    if (v.draft?.type === "import") {
      expect(v.draft.sku).toBe("PIN-IPXS");
      expect(v.draft.existingProductId).toBe("pin-xs");
      expect(v.draft.qty).toBe(2);
    }
    expect(new Set(v.warnings).size).toBe(v.warnings.length);
    expect(v.answer).toContain("Bản nháp kho");
    expect(v.answer).not.toContain("Giỏ TT");
    for (const [cmd, sku] of [
      ["Nhập kho 2 pin Pisen iPhone XS vốn 230k", "PIN-IPXS-PISEN"],
      ["Nhập kho 2 pin Deji iPhone XS vốn 240k", "PIN-IPXS-DEJI"],
    ] as const) {
      const r = parseRobotCommand(cmd, admin);
      expect(r.draft?.type, cmd).toBe("import");
      if (r.draft?.type === "import") expect(r.draft.sku, cmd).toBe(sku);
    }
    // SALES nhập kho bị chặn, không lộ vốn.
    const s = parseRobotCommand("Nhập kho 2 pin Vtech iPhone XS vốn 210k", sales);
    expect(s.ok).toBe(false);
    expect(JSON.stringify(s)).not.toContain("210000");
  });

  it("camera trước đúng SKU; ic wifi / cáp màn hình là loại riêng Ngoài kho, không gộp generic", () => {
    const cam = parseRobotCommand("tạo phiếu máy iPhone 12 thay camera trước gốc 200k khách 400k", admin);
    expect(cam.draft?.type).toBe("ticket");
    if (cam.draft?.type === "ticket") expect(cam.draft.ticket.parts[0].sku).toBe("CAMTRUOC-IP12");
    for (const [cmd, label] of [
      ["tạo phiếu máy Samsung A55 thay ic wifi gốc 100k khách 300k", "ic wifi"],
      ["tạo phiếu máy iPhone 12 thay cáp màn hình gốc 100k khách 300k", "cáp màn hình"],
    ] as const) {
      const r = parseRobotCommand(cmd, admin);
      expect(r.draft?.type, cmd).toBe("ticket");
      if (r.draft?.type === "ticket") {
        expect(r.draft.ticket.parts[0].status, cmd).toContain("Ngoài kho · Chờ mua linh kiện");
        expect(r.draft.ticket.parts[0].name.toLowerCase(), cmd).toContain(label);
        expect(r.draft.ticket.parts[0].sku, cmd).not.toBe("MH-IP12");
      }
    }
    const vivo = parseRobotCommand("Tạo phiếu máy Vivo X43 thay màn hình gốc 250k khách 550k", admin);
    expect(vivo.draft?.type).toBe("ticket");
    if (vivo.draft?.type === "ticket") {
      expect(vivo.draft.ticket.parts[0].status).toContain("Ngoài kho · Chờ mua linh kiện");
      expect(vivo.draft.total).toBe(550000);
    }
  });
});

describe("so sánh mã zip — SL mơ hồ / nghiệp vụ mã zip thiếu", () => {
  it("khoảng/vài/2.5/0 chặn hỏi rõ draft null (mã zip lặng qty 1/2)", () => {
    for (const f of ["khoảng 2", "vài", "2.5", "0", "-2", "hai tá", "2 hoặc 3"]) {
      const r = parseRobotCommand(`Nhập kho ${f} pin iPhone XS vốn 210k`, admin);
      expect(r.ok, f + " => " + r.answer).toBe(false);
      expect(r.draft, f).toBeNull();
    }
  });

  it("bán nhanh / bán máy nợ / chi / doanh thu có draft-guide đúng luật (mã zip unknown/price)", () => {
    const ban = parseRobotCommand("Bán 2 dây sạc Type-C", admin);
    expect(ban.intent).toBe("sale-accessory");
    expect(ban.answer).toContain("thu đủ 100%");
    const may = parseRobotCommand("Bán iPhone 14 Pro 128GB cho anh Hùng, giá 16tr5, trả trước 6tr5", admin);
    expect(may.intent).toBe("sale-phone");
    expect(may.draft?.type).toBe("sale-phone");
    if (may.draft?.type === "sale-phone") expect(may.draft.debt).toBe(10000000);
    const chi = parseRobotCommand("Chi điện nước 450k", admin);
    expect(chi.intent).toBe("cash-draft");
    const dt = parseRobotCommand("Doanh thu tháng này bao nhiêu", admin);
    expect(dt.intent).not.toBe("query-price");
    expect(dt.draft).toBeNull();
  });
});

describe("so sánh mã zip — Excel/mapping (mã zip: không đọc file/header, tên lệch model vẫn ready)", () => {
  it("cột Đầu vào/Bán ra unknown hỏi ánh xạ; Giá/Đơn giá ambiguous; thiếu Giá khách vàng vẫn nhập", () => {
    const m1 = buildInventoryMapping(["Hàng hóa", "SKU", "SL nhập", "Đầu vào", "Bán ra"]);
    expect(m1.blocking).toBe(true);
    expect(m1.questions.map((q) => q.header)).toEqual(expect.arrayContaining(["Đầu vào", "Bán ra"]));
    const m2 = buildInventoryMapping(["Hàng hóa", "SKU", "SL nhập", "Giá", "Đơn giá"]);
    expect(m2.blocking).toBe(true);
    expect(m2.columns.filter((c) => c.state === "ambiguous").length).toBe(2);
    const hdr = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    const pv = buildExcelPreview([hdr, ["Pin iPhone XS", "Pin", "PIN-IPXS", 2, 210000, ""]] as never, stock);
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(planExcelImport(pv, stock, { updatePrice: true }).length).toBe(1);
  });

  it("tên lệch model + SKU khác đỏ plan rỗng; dòng tiêu đề trên header tự tìm header thật", () => {
    const hdr = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    const pv = buildExcelPreview([hdr, ["Pin iPhone 11", "Pin", "PIN-IPXS", 2, 210000, 450000]] as never, stock);
    expect(pv.rows[0].checkStatus).toBe("red");
    expect(planExcelImport(pv, stock, { updatePrice: true })).toEqual([]);
    const pv2 = buildExcelPreview([
      ["DANH MUC PIN IPHONE"],
      hdr,
      ["Pin iPhone XS", "Pin", "PIN-IPXS", 2, 210000, 450000],
    ] as never, stock);
    expect(pv2.rows.length).toBe(1);
    expect(pv2.rows[0].checkStatus).not.toBe("red");
  });
});
