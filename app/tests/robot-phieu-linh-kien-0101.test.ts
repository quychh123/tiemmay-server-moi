// Tạo phiếu linh kiện toàn họ (01/01/2027, anh báo màn hình Vivo
// X43 kẹt "Chờ khớp mã kho"): mọi loại linh kiện × mọi hãng/model ×
// trong kho/hết tồn/không có trong kho/chưa rõ nguồn. Không có
// trong kho → "Ngoài kho — chờ mua linh kiện", điền giá tay, nháp
// phiếu được, không tự sinh SKU/trừ tồn/ghi quỹ. Chưa rõ nguồn →
// "Chưa chọn nguồn" cho chọn Trong/Ngoài, không đoán. Cảnh báo gọn
// một lần; SALES không thấy giá gốc.
import { describe, expect, it } from "vitest";
import { parseRobotCommand, type RobotContext } from "../features/ai-bot/robot-intent";
import type { Product, StoreDataset } from "../shared/money-engine";

const product = (over: Partial<Product>): Product => ({
  id: "p_x", sku: "SKU-X", name: "Món", kind: "linh_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1,
  ...over,
});
// Catalog: một số món trong kho, một số hết tồn; còn lại vắng mặt.
const products: Product[] = [
  product({ id: "pin-xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 400000, qty: 2 }),
  product({ id: "pin-13prm", sku: "PIN-IP13PRM", name: "13 prm", kind: "pin", cost: 325000, price: 650000, qty: 0 }),
  product({ id: "mh-12", sku: "MH-IP12", name: "Màn 12", cost: 900000, price: 1500000, qty: 2 }),
  product({ id: "mh-a54", sku: "MH-SSA54", name: "Màn hình Samsung A54", model: "Samsung A54", cost: 800000, price: 1300000, qty: 1 }),
  product({ id: "cam-12", sku: "CAM-IP12", name: "Camera sau iPhone 12 Zin", cost: 700000, price: 1200000, qty: 1 }),
  product({ id: "cs-12", sku: "CS-IP12", name: "Chân sạc 12", cost: 90000, price: 250000, qty: 4 }),
  product({ id: "loa-11", sku: "LOA-IP11", name: "Loa trong 11", cost: 120000, price: 300000, qty: 0 }),
  product({ id: "kl-13prm", sku: "KL-IP13PM", name: "Kính lưng iPhone 13 Pro Max", cost: 300000, price: 600000, qty: 2 }),
];
const dataset: StoreDataset = {
  rev: 1, storeId: "clone", storeName: "Clone",
  bank: { bin: "", account: "", name: "" },
  products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
};
const admin: RobotContext = { dataset, isAdmin: true, period: { year: 2027, month: 1 } };
const sales: RobotContext = { dataset, isAdmin: false, period: { year: 2027, month: 1 } };
const parse = (cmd: string, ctx: RobotContext = admin) => parseRobotCommand(cmd, ctx) as any;
const partOf = (r: any) => r.draft?.ticket?.parts?.[0];

describe("linh kiện không có trong kho: Ngoài kho — chờ mua, không kẹt Chờ khớp", () => {
  it("ca anh báo: màn hình Vivo X43 → ngoài kho, giá tay, nháp được", () => {
    const r = parse("tạo phiếu thay màn hình Vivo X43 cho anh Hùng gốc 900000 khách 1500000");
    expect(r.draft?.type).toBe("ticket");
    const part = partOf(r);
    expect(part.where).toBe("ngoài kho");
    expect(part.sku).toBe("");
    expect(part.productId).toBeNull();
    expect(part.cost).toBe(900000);
    expect(part.sale).toBe(1500000);
    expect(r.answer).toContain("Ngoài kho");
    expect(r.warnings.join(" ")).not.toContain("Chờ khớp mã kho");
    expect(r.ok).toBe(true);
  });

  // Mọi loại linh kiện × hãng/model vắng mặt trong catalog.
  const ABSENT: Array<[string, string]> = [
    ["pin", "Vivo X43"], ["màn hình", "Vivo X43"], ["camera sau", "Oppo Reno 11"],
    ["chân sạc", "Xiaomi Redmi Note 13"], ["loa trong", "Samsung S23"],
    ["mic", "iPhone 14"], ["kính lưng", "iPhone 15"], ["vỏ máy", "Oppo A58"],
    ["ron", "iPhone 12"], ["rung", "Samsung A54"], ["khay sim", "Vivo Y36"],
    ["cảm biến", "Xiaomi 13"], ["keo dán màn hình", "iPhone 13"],
    ["pin", "Samsung A54"], ["màn hình", "iPhone 15 Pro Max"],
    ["camera trước", "Oppo Find X7"], ["loa ngoài", "Realme 12"],
    ["nút nguồn", "Vivo V30"], ["vân tay", "Samsung A15"],
  ];
  it.each(ABSENT)("vắng mặt %s %s: ngoài kho chờ mua, không Chờ khớp, cảnh báo một lần", (type, model) => {
    const r = parse(`tạo phiếu thay ${type} ${model} cho anh Hùng gốc 200000 khách 450000`);
    const part = partOf(r);
    expect(part, `${type} ${model} :: ${r.answer} :: ${r.warnings.join(";")}`).toBeTruthy();
    expect(part.where, `${type} ${model}`).toBe("ngoài kho");
    expect(part.sku).toBe("");
    expect(r.warnings.join(" ")).not.toContain("Chờ khớp mã kho");
    const dup = r.warnings.filter((w: string, i: number) => r.warnings.indexOf(w) !== i);
    expect(dup).toEqual([]);
  });

  it("thiếu giá: để trống, không bịa, cảnh báo chưa có giá khách một lần", () => {
    const r = parse("tạo phiếu thay màn hình Vivo X43 cho anh Hùng");
    const part = partOf(r);
    expect(part.where).toBe("ngoài kho");
    expect(part.sale == null || part.sale <= 0).toBe(true);
    expect(r.warnings.filter((w: string) => w.includes("chưa có giá khách"))).toHaveLength(1);
    expect(r.ok).toBe(false); // chặn xác nhận phiếu chính tới khi điền giá
  });

  it("SALES: ngoài kho không thấy giá gốc trong nháp/answer", () => {
    const r = parse("tạo phiếu thay màn hình Vivo X43 cho anh Hùng gốc 900000 khách 1500000", sales);
    expect(partOf(r).cost).toBeNull();
    expect(r.answer).not.toContain("900.000");
  });
});

describe("linh kiện trong kho / hết tồn / chưa rõ nguồn", () => {
  it.each([
    ["thay pin iPhone XS", "PIN-IPXS", 200000, 400000, 2],
    ["thay màn hình iPhone 12", "MH-IP12", 900000, 1500000, 2],
    ["thay màn hình Samsung A54", "MH-SSA54", 800000, 1300000, 1],
    ["thay camera sau iPhone 12", "CAM-IP12", 700000, 1200000, 1],
    ["thay chân sạc iPhone 12", "CS-IP12", 90000, 250000, 4],
    ["thay kính lưng iPhone 13 Pro Max", "KL-IP13PM", 300000, 600000, 2],
  ])("trong kho %s: đúng SKU/giá gốc/giá khách/tồn", (cmd, sku, cost, sale, stock) => {
    const r = parse(`tạo phiếu ${cmd} cho anh Hùng`);
    const part = partOf(r);
    expect(part.where, cmd).toBe("trong kho");
    expect(part.sku).toBe(sku);
    expect(part.cost).toBe(cost);
    expect(part.sale).toBe(sale);
    expect(part.stock).toBe(stock);
  });

  it.each([
    ["thay pin iPhone 13 Pro Max", "PIN-IP13PRM"],
    ["thay loa trong iPhone 11", "LOA-IP11"],
  ])("hết tồn %s: báo đúng SKU + Hết hàng, chưa chọn nguồn", (cmd, sku) => {
    const r = parse(`tạo phiếu ${cmd} cho anh Hùng`);
    const part = partOf(r);
    expect(part.where).toBe("chờ khớp mã kho");
    expect(r.warnings.join(" ")).toContain(sku);
    expect(r.warnings.join(" ")).toContain("Hết hàng");
    expect(r.answer + r.warnings.join(" ")).toMatch(/Chưa chọn nguồn|chọn.*Ngoài kho/);
  });

  it("ghi rõ trong kho mà không có món: Chưa chọn nguồn, không tự thành ngoài kho", () => {
    const r = parse("tạo phiếu thay màn hình Vivo X43 trong kho cho anh Hùng gốc 900000 khách 1500000");
    const part = partOf(r);
    expect(part.where).toBe("chờ khớp mã kho");
    expect(r.answer + r.warnings.join(" ")).toContain("Chưa chọn nguồn");
  });

  it("mẫu phiếu tab Phiếu: chưa chọn nguồn + không có trong kho → ngoài kho chờ mua", () => {
    const tpl = [
      "THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: Vivo X43", "",
      "Linh kiện 1", "Tên linh kiện: Màn hình Vivo X43", "Yêu cầu thay: Thay màn hình",
      "Nguồn:", "Mã kho:", "Giá gốc: 900000", "Giá khách: 1500000",
    ].join("\n");
    const r = parse(tpl);
    const part = partOf(r);
    expect(part, `${r.answer} :: ${r.warnings.join(";")}`).toBeTruthy();
    expect(part.where).toBe("ngoài kho");
    expect(r.warnings.join(" ")).not.toContain("Chờ khớp mã kho");
  });

  it("mẫu phiếu: nguồn Trong kho + mã sai → Chưa chọn nguồn/chờ khớp, không tự ngoài kho", () => {
    const tpl = [
      "THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: Vivo X43", "",
      "Linh kiện 1", "Tên linh kiện: Màn hình Vivo X43", "Yêu cầu thay: Thay màn hình",
      "Nguồn: Trong kho", "Mã kho: MH-VIVOX43", "Giá gốc: 900000", "Giá khách: 1500000",
    ].join("\n");
    const r = parse(tpl);
    expect(partOf(r).where).toBe("chờ khớp mã kho");
  });
});

describe("đối chiếu HTML demo ROOTFIX-OUTSIDE (01/01/2027)", () => {
  it("Samsung S21 FE thay màn hình gốc 860k khách 1600k: Ngoài kho chờ mua, tổng đúng, đã thu 0", () => {
    const r = parse("Tạo phiếu cho anh Hùng, Samsung s21 fe, thay màn hình gốc 860k khách 1600k");
    const part = partOf(r);
    expect(part, `${r.answer} :: ${r.warnings.join(";")}`).toBeTruthy();
    expect(part.where).toBe("ngoài kho");
    expect(part.cost).toBe(860000);
    expect(part.sale).toBe(1600000);
    expect(r.draft.total).toBe(1600000);
    expect(r.draft.ticket.paidBefore ?? 0).toBe(0);
    expect(r.answer).toContain("Ngoài kho");
    expect(r.warnings.join(" ")).not.toContain("Chờ khớp mã kho");
  });

  it("nhập kho pin 13 Pro Max vốn 325k: khớp đúng model Pro Max, không lấy pin 13 Pro của demo", () => {
    const r = parse("Nhập kho thêm 2 viên pin iPhone 13 Pro Max, vốn 325k");
    // Catalog test: 13 prm tồn 0 (PIN-IP13PRM) — nhập kho cộng tồn đúng mã đó.
    expect(r.draft?.type, `${r.answer} :: ${r.warnings.join(";")}`).toBe("import");
    expect(r.draft.sku).toBe("PIN-IP13PRM");
    expect(r.draft.qty).toBe(2);
    expect(r.answer).not.toContain("Giỏ TT");
    expect(r.answer).toContain("không đưa vào Giỏ thanh toán"); // phủ định đúng spec Bản nháp kho
    expect(r.answer).not.toContain("Tổng giỏ nhập kho");
  });
});
