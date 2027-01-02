// Robot prompt 30/12 (PROMPT-SUA-ROBOT-AI-APP-CHINH.md): 13 câu bắt buộc
// + họ liên quan (tiền tố, SKU khớp/ứng viên/không khớp, phiếu trống,
// bán nhanh/máy, thu/chi, tra cứu). File này FAIL trên cây live
// 2026.12.30.0847 và PASS trên cây đã sửa. Dataset chỉ là mẫu clone test.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildRobotTicketTemplateText,
  emptyRobotTicketTemplatePart,
  parseRobotCommand,
  robotResultState,
  type RobotContext,
  type RobotResult,
} from "../features/ai-bot/robot-intent";
import type { Product, StoreDataset } from "../shared/money-engine";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const product = (over: Partial<Product>): Product => ({
  id: "p_x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 5, status: "trong_kho", rev: 1, createdAt: 1,
  ...over,
});

const dataset: StoreDataset = {
  rev: 1, storeId: "clone", storeName: "Clone",
  bank: { bin: "", account: "", name: "" },
  products: [
    product({ id: "p_pin13pm", sku: "PIN-IP13PM", name: "Pin iPhone 13 Pro Max", kind: "pin", model: "iPhone 13 Pro Max", cost: 300000, price: 650000, qty: 3 }),
    product({ id: "p_pin13p", sku: "PIN-IP13P", name: "Pin iPhone 13 Pro", kind: "pin", model: "iPhone 13 Pro", cost: 580000, price: 850000, qty: 2 }),
    product({ id: "p_pin13p_tot", sku: "PIN-IP13P-TOT", name: "Pin iPhone 13 Pro loại tốt", kind: "pin", model: "iPhone 13 Pro", cost: 620000, price: 920000, qty: 1 }),
    product({ id: "p_pin11", sku: "PIN-IP11", name: "Pin iPhone 11", kind: "pin", model: "iPhone 11", cost: 250000, price: 650000, qty: 4 }),
    product({ id: "p_mh_s23u", sku: "MH-SS23U", name: "Màn hình Samsung S23 Ultra", kind: "linh_kien", model: "Samsung S23 Ultra", cost: 400000, price: 900000, qty: 1 }),
    product({ id: "p_cap", sku: "CAP-TC", name: "Dây sạc Type-C", kind: "phu_kien", cost: 35000, price: 89000, qty: 10 }),
    product({ id: "p_cl13p", sku: "CL-IP13P", name: "Cường lực iPhone 13 Pro", kind: "cuong_luc", model: "iPhone 13 Pro", cost: 40000, price: 120000, qty: 5 }),
    product({ id: "p_ip14p", sku: "DT-IP14P-128", name: "iPhone 14 Pro 128GB", kind: "may_iphone", model: "iPhone 14 Pro", imei: "353456789012388", cost: 13000000, price: 16500000, qty: 1 }),
    product({ id: "p_cap_tot", sku: "CAP-TC-TOT", name: "Dây sạc Type-C loại tốt", kind: "phu_kien", cost: 45000, price: 119000, qty: 6 }),
    product({ id: "p_low", sku: "PK-LOW", name: "Tai nghe sắp hết", kind: "phu_kien", cost: 50000, price: 120000, qty: 1 }),
    product({ id: "p_het", sku: "PK-HET", name: "Ốp hết hàng", kind: "phu_kien", cost: 20000, price: 60000, qty: 0 }),
  ],
  orders: [{
    id: "o_hung", ref: "DH-HUNG", date: "2026-12-20", createdAt: 1,
    customerName: "anh Hùng", customerPhone: "0912345678",
    items: [{ productId: "p_x", ticketId: null, sku: "X", name: "iPhone nợ", kind: "may_iphone", price: 3000000, cost: 1000000, qty: 1, imei: "", color: "" }],
    total: 3000000, method: "tien_mat", note: "", warrantyMonths: 0, touchWarranty: false,
    status: "partial", rev: 1,
    paymentEvents: [{ paymentId: "pe_hung", orderId: "o_hung", amount: 1000000, paymentMethod: "tien_mat", timestamp: 1 }],
  } as StoreDataset["orders"][number]],
  tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
};
const now = new Date();
const period = { year: now.getFullYear(), month: now.getMonth() + 1 };
const admin: RobotContext = { dataset, isAdmin: true, period };
const sales: RobotContext = { dataset, isAdmin: false, period };
const parse = (cmd: string, ctx: RobotContext = admin) => parseRobotCommand(cmd, ctx);
const snap = () => JSON.stringify(dataset);
const logLine = (n: number, cmd: string, r: RobotResult) =>
  console.log(`[13TEST ${n}] ${cmd} => intent=${r.intent} ok=${r.ok} draft=${r.draft?.type ?? "-"} state=${robotResultState(r).label} | ${r.answer.replace(/\n/g, " / ").slice(0, 300)} | warn=${r.warnings.join(" ; ").slice(0, 200)}`);

describe("13 câu bắt buộc prompt Robot 30/12", () => {
  it("1 nhập kho tiền tố Nghiệp vụ: pin 13 Pro Max ×2 vốn 325k khớp SKU, tổng 650k, chưa tăng tồn, vốn không thành vỏ", () => {
    const before = snap();
    const cmd = "Nghiệp vụ: Nhập kho thêm 2 viên pin iPhone 13 Pro Max, vốn 325k.";
    const r = parse(cmd); logLine(1, cmd, r);
    expect(r.intent).toBe("import");
    expect(r.ok).toBe(true);
    if (r.draft?.type !== "import") throw new Error("không phải nháp nhập kho: " + r.answer);
    expect(r.draft.qty).toBe(2);
    expect(r.draft.cost).toBe(325000);
    expect(r.draft.name.toLowerCase()).toContain("pin iphone 13 pro max");
    expect(r.draft.name.toLowerCase()).not.toContain("vỏ");
    expect(r.draft.sku).toBe("PIN-IP13PM");
    expect(r.draft.existingProductId).toBe("p_pin13pm");
    expect(r.answer).toContain("PIN-IP13PM");
    expect(r.answer).toContain("650.000");
    expect(r.answer).toMatch(/Chưa tăng tồn/);
    expect(robotResultState(r).label).toContain("Cần kiểm tra"); // vòng58 thiếu Giá khách vàng
    expect(snap()).toBe(before);
  });

  it("2 nhập kho tiền tố Lệnh: màn S23 Ultra ×3 giá nhập 450k khớp SKU tổng 1.350.000", () => {
    const cmd = "Lệnh: nhập kho 3 màn hình Samsung S23 Ultra, giá nhập 450k một món.";
    const r = parse(cmd); logLine(2, cmd, r);
    expect(r.intent).toBe("import");
    if (r.draft?.type !== "import") throw new Error("không phải nháp nhập kho: " + r.answer);
    expect(r.draft.qty).toBe(3);
    expect(r.draft.cost).toBe(450000);
    expect(r.draft.sku).toBe("MH-SS23U");
    expect(r.draft.existingProductId).toBe("p_mh_s23u");
    expect(r.answer).toContain("1.350.000");
    expect(r.answer).toMatch(/Chưa tăng tồn/);
  });

  it("3 nhập kho mơ hồ: chặn hỏi rõ, không nháp", () => {
    const cmd = "Nhập kho giúp em.";
    const r = parse(cmd); logLine(3, cmd, r);
    expect(r.draft).toBeNull();
    expect(r.ok).toBe(false);
    expect(robotResultState(r).label).toContain("Chưa rõ — hỏi lại");
    expect(r.answer + r.warnings.join(" ")).toContain("Thiếu");
  });

  it("4 phiếu Hùng Vivo X43 màn gốc 250k khách 550k: Ngoài kho chờ mua (luật mới 01/01/2027 + demo ROOTFIX)", () => {
    const before = snap();
    const cmd = "Tạo phiếu cho anh Hùng, SĐT 0984847573, IMEI 948483838448584, máy Vivo X43, thay màn hình gốc 250k khách 550k.";
    const r = parse(cmd); logLine(4, cmd, r);
    expect(r.intent).toBe("ticket");
    if (r.draft?.type !== "ticket") throw new Error("không phải nháp phiếu: " + r.answer);
    expect(r.draft.ticket.customerName).toContain("Hùng");
    expect(r.draft.ticket.customerPhone).toBe("0984847573");
    expect(r.draft.ticket.imei).toBe("948483838448584");
    expect(r.draft.ticket.model).toBe("Vivo X43");
    expect(r.draft.ticket.parts).toHaveLength(1);
    expect(r.draft.ticket.parts[0].where).toBe("ngoài kho");
    expect(r.draft.ticket.parts[0].cost).toBe(250000);
    expect(r.draft.ticket.parts[0].sale).toBe(550000);
    expect(r.draft.total).toBe(550000);
    expect(r.answer + r.warnings.join(" ")).toMatch(/Ngoài kho · Chờ mua linh kiện/);
    expect(snap()).toBe(before);
  });

  it("5 phiếu trống khách/SĐT, màn ngoài kho + pin trong kho: 2 dòng tách nguồn/trạng thái", () => {
    const cmd = "Yêu cầu: lập phiếu tiếp nhận, khách và SĐT để trống, thay màn hình ngoài kho và pin trong kho.";
    const r = parse(cmd); logLine(5, cmd, r);
    expect(r.intent).toBe("ticket");
    if (r.draft?.type !== "ticket") throw new Error("không phải nháp phiếu: " + r.answer + " warn=" + r.warnings.join(";"));
    expect(r.draft.ticket.customerName).toBe("");
    expect(r.draft.ticket.customerPhone).toBe("");
    expect(r.draft.ticket.parts.length).toBeGreaterThanOrEqual(2);
    const mh = r.draft.ticket.parts.find((p) => /màn|man/i.test(p.name));
    const pin = r.draft.ticket.parts.find((p) => /pin/i.test(p.name));
    expect(mh?.where).toBe("ngoài kho");
    expect(pin).toBeTruthy();
    expect(pin?.where).not.toBe("ngoài kho");
    expect(r.answer).toMatch(/Chờ mua linh kiện/);
    expect(r.answer).toMatch(/Chờ xác nhận xuất kho|Chưa chọn nguồn/); // nhãn mới 01/01/2027
    expect(r.answer).toMatch(/Chưa ghi sổ|chưa trừ kho/i);
  });

  it("6 bán nhanh 2 dây sạc + 1 cường lực 13 Pro: giỏ nháp khớp SKU, không nợ", () => {
    const before = snap();
    const cmd = "Bán 2 dây sạc Type-C và 1 cường lực iPhone 13 Pro.";
    const r = parse(cmd); logLine(6, cmd, r);
    expect(r.intent).toBe("sale-accessory");
    if (r.draft?.type !== "sale-accessory") throw new Error("không phải giỏ nháp: " + r.answer);
    const cap = r.draft.items.find((i) => i.sku === "CAP-TC");
    const cl = r.draft.items.find((i) => i.sku === "CL-IP13P");
    expect(cap?.qty).toBe(2);
    expect(cl?.qty).toBe(1);
    expect(r.draft.total).toBe(2 * 89000 + 120000);
    expect(r.answer).not.toMatch(/Còn nợ|Công nợ/);
    expect(snap()).toBe(before);
  });

  it("7 giá pin 13 Pro: liệt kê ứng viên pin đúng, không tạo giỏ/đơn", () => {
    const cmd = "Giá pin iPhone 13 Pro bao nhiêu?";
    const r = parse(cmd); logLine(7, cmd, r);
    expect(r.intent).toBe("query-price");
    expect(r.draft).toBeNull();
    expect(r.answer).toContain("PIN-IP13P");
    expect(r.answer).toContain("850.000");
    expect(r.answer).not.toContain("Tai nghe");
  });

  it("8 bán máy 14 Pro 16tr5 trả trước 6tr5: còn phải thu 10tr, chưa ghi quỹ", () => {
    const before = snap();
    const cmd = "Bán iPhone 14 Pro 128GB cho anh Hùng, giá 16tr5, trả trước 6tr5.";
    const r = parse(cmd); logLine(8, cmd, r);
    expect(r.intent).toBe("sale-phone");
    if (r.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy: " + r.answer);
    expect(r.draft.total).toBe(16500000);
    expect(r.draft.paid).toBe(6500000);
    expect(r.draft.debt).toBe(10000000);
    expect(r.answer).toMatch(/Chưa ghi sổ|chưa ghi quỹ|chưa ghi/i);
    expect(snap()).toBe(before);
  });

  it("9 thu Hùng 2 triệu: preview thu, chưa ghi sổ, không quỹ tay nhân đôi", () => {
    const before = snap();
    const cmd = "Thu khách Hùng 2 triệu tiền sửa máy.";
    const r = parse(cmd); logLine(9, cmd, r);
    // Luật tiền live thắng chữ prompt: thu tiền sửa/nợ phải xác nhận
    // tại đúng đơn/phiếu (PaymentEvent), Robot chỉ dựng preview +
    // điều hướng, tuyệt đối không nháp quỹ tay (nhân đôi tiền).
    expect(r.draft).toBeNull();
    expect(r.navigate?.route).toBeTruthy();
    expect(r.answer).toContain("Thu");
    expect(r.answer).toContain("Hùng");
    expect(r.answer).toContain("2.000.000");
    expect(r.answer).toMatch(/Chưa ghi sổ/);
    expect(snap()).toBe(before);
  });

  it("10 chi điện 500k: preview chi, chưa ghi sổ", () => {
    const cmd = "Ghi chi tiền điện 500k.";
    const r = parse(cmd); logLine(10, cmd, r);
    expect(r.intent).toBe("cash-draft");
    if (r.draft?.type !== "cash") throw new Error("không phải nháp chi: " + r.answer);
    expect(r.draft.kind).toBe("chi");
    expect(r.draft.amount).toBe(500000);
    expect(r.answer).toMatch(/Chưa ghi sổ/);
  });

  it("11 tiền tố trống Nghiệp vụ: chặn nhập lại, không báo tiền tố là lệnh lạ", () => {
    const cmd = "Nghiệp vụ:";
    const r = parse(cmd); logLine(11, cmd, r);
    expect(r.draft).toBeNull();
    expect(r.ok).toBe(false);
    expect(r.answer).toMatch(/nhập.*lệnh|nội dung/i);
    expect(r.answer).not.toMatch(/chưa nhận diện.*Nghiệp vụ/i);
  });

  it("12 Nội dung: hỏi tồn pin 13 Pro trả đúng SKU pin + tồn + giá, không báo cáo sắp hết", () => {
    const cmd = "Nội dung: hỏi tồn kho pin iPhone 13 Pro.";
    const r = parse(cmd); logLine(12, cmd, r);
    expect(r.intent).toBe("query-stock");
    expect(r.draft).toBeNull();
    expect(r.answer).toContain("PIN-IP13P");
    expect(r.answer).toMatch(/tồn\s*2|còn\s*2/i);
    expect(r.answer).toContain("850.000");
    expect(r.answer).not.toContain("Tai nghe sắp hết");
    expect(r.answer).not.toContain("Ốp hết hàng");
  });

  it("13 Nghiệp vụ: hỏi tồn pin 13 Pro — hồi quy: đúng SKU pin, mọi ứng viên pin, không cảnh báo kho chung", () => {
    const cmd = "Nghiệp vụ: hỏi tồn kho pin iPhone 13 Pro.";
    const r = parse(cmd); logLine(13, cmd, r);
    expect(r.intent).toBe("query-stock");
    expect(r.intent).not.toBe("query-low-stock");
    expect(r.draft).toBeNull();
    expect(r.answer).toContain("PIN-IP13P");
    expect(r.answer).toContain("PIN-IP13P-TOT");
    expect(r.answer).not.toContain("PIN-IP13PM");
    expect(r.answer).not.toContain("Tai nghe");
    expect(r.answer).not.toContain("Ốp hết");
  });
});

describe("Họ liên quan prompt", () => {
  it("tiền tố không dấu + lặp tiền tố vẫn hiểu; tiền tố trống không dấu chặn", () => {
    const r = parse("Nghiep vu: Lenh: nhap kho 2 pin iphone 13 pro max von 325k");
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.sku).toBe("PIN-IP13PM");
    expect(parse("Noi dung:").draft).toBeNull();
    expect(parse("Yeu cau:   ").draft).toBeNull();
  });

  it("nhập kho dây sạc vốn 35k giá bán 89k khớp SKU cũ không tạo trùng", () => {
    const r = parse("Nhập thêm vào kho 5 dây sạc Type-C, vốn 35k một dây, giá bán 89k.");
    if (r.draft?.type !== "import") throw new Error(r.answer);
    expect(r.draft.qty).toBe(5);
    expect(r.draft.cost).toBe(35000);
    expect(r.draft.price).toBe(89000);
    expect(r.draft.sku).toBe("CAP-TC");
    expect(r.draft.existingProductId).toBe("p_cap");
    expect(r.answer).toContain("175.000");
  });

  it("SKU nhiều ứng viên: bán pin 13 Pro mơ hồ phải hỏi chọn, không tự đưa giỏ", () => {
    const r = parse("Bán 1 pin iPhone 13 Pro.");
    console.log("[UNG-VIEN]", r.intent, r.answer.replace(/\n/g, " / "), r.warnings.join(";"));
    const text = r.answer + " " + r.warnings.join(" ");
    if (r.draft?.type === "sale-accessory") {
      // Chỉ chấp nhận nếu preview liệt kê ứng viên + cảnh báo chọn.
      expect(text).toContain("PIN-IP13P-TOT");
      expect(text).toMatch(/chọn|ứng viên|nhiều/i);
    } else {
      expect(text).toContain("PIN-IP13P");
      expect(text).toContain("PIN-IP13P-TOT");
      expect(text).toMatch(/chọn|ứng viên|nhiều/i);
    }
  });

  it("SKU không khớp: bán món lạ không tự tạo hàng/giỏ, báo chưa khớp mã kho", () => {
    const before = snap();
    const r = parse("Bán 1 ốp magsafe iPhone 99.");
    console.log("[KHONG-KHOP]", r.intent, r.answer.replace(/\n/g, " / "), r.warnings.join(";"));
    expect(r.draft).toBeNull();
    expect(r.answer + r.warnings.join(" ")).toMatch(/Chưa khớp mã kho|chưa khớp|không.*kho/i);
    expect(snap()).toBe(before);
  });

  it("phiếu chị Ly iPhone 11 thay pin 650k lưng ngoài kho 550k: pin khớp kho, lưng ngoài kho", () => {
    const r = parse("Nghiệp vụ: tạo phiếu sửa máy cho chị Ly, iPhone 11, thay pin 650k, lưng ngoài kho 550k.");
    console.log("[PHIEU-LY]", r.answer.replace(/\n/g, " / "), JSON.stringify(r.draft));
    if (r.draft?.type !== "ticket") throw new Error(r.answer);
    expect(r.draft.ticket.customerName).toContain("Ly");
    expect(r.draft.ticket.model).toContain("iPhone 11");
    const pin = r.draft.ticket.parts.find((p) => /pin/i.test(p.name));
    const lung = r.draft.ticket.parts.find((p) => /lưng|lung/i.test(p.name));
    expect(pin?.where).toBe("trong kho");
    expect(pin?.sku).toBe("PIN-IP11");
    expect(lung?.where).toBe("ngoài kho");
    expect(r.draft.total).toBe(1200000);
    expect(r.answer).toMatch(/Chờ xác nhận xuất kho/);
    expect(r.answer).toMatch(/Chờ mua linh kiện/);
  });

  it("phiếu trống mẫu: 4 dòng linh kiện, thêm dòng, trống khách/SĐT/IMEI/thiết bị", () => {
    const text = buildRobotTicketTemplateText(
      { customer: "", phone: "", imei: "", device: "" },
      [1, 2, 3, 4].map(() => emptyRobotTicketTemplatePart()));
    expect((text.match(/Linh kiện \d/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect(text).toContain("[+ Thêm linh kiện]");
    const ui = read("components/robot-internal.tsx");
    expect(ui).toContain("Phiếu tiếp nhận trống");
    expect(ui).toContain("robot-tpl-blank");
    expect(ui).toMatch(/Thêm linh kiện/);
  });

  it("bán nhanh tiền tố Lệnh thêm giỏ sạc/cáp; tra cứu doanh thu/công nợ/Sổ quỹ chỉ đọc", () => {
    const r = parse("Lệnh: thêm vào giỏ 2 dây cáp Type-C.");
    if (r.draft?.type !== "sale-accessory") throw new Error(r.answer);
    expect(r.draft.items[0].sku).toBe("CAP-TC");
    const rev = parse("Báo cáo doanh thu tháng này.");
    expect(rev.draft).toBeNull();
    expect(rev.intent).toMatch(/query-revenue|query-report/);
    const debt = parse("Công nợ khách Hùng còn bao nhiêu?");
    expect(debt.draft).toBeNull();
    expect(debt.intent).toBe("query-debt");
    expect(debt.answer).toContain("2.000.000");
    const nav = parse("Mở Sổ quỹ.");
    expect(nav.draft).toBeNull();
    expect(nav.navigate?.route ?? nav.answer).toMatch(/cashbook|Sổ quỹ/);
    const low = parse("Món nào sắp hết?");
    expect(low.intent).toBe("query-low-stock");
  });

  it("SALES: không lộ vốn pin, nhập kho/thu chi bị chặn ADMIN, tồn pin vẫn xem giá bán", () => {
    const stock = parse("Nghiệp vụ: hỏi tồn kho pin iPhone 13 Pro.", sales);
    expect(stock.answer).toContain("PIN-IP13P");
    expect(stock.answer).not.toContain("580.000");
    expect(stock.answer).not.toContain("620.000");
    const imp = parse("Nghiệp vụ: Nhập kho thêm 2 viên pin iPhone 13 Pro Max, vốn 325k.", sales);
    expect(imp.draft).toBeNull();
    expect(imp.answer + imp.warnings.join(" ")).toMatch(/chỉ ADMIN|ADMIN/);
    const cash = parse("Ghi chi tiền điện 500k.", sales);
    expect(cash.draft).toBeNull();
  });

  it("preview UI nhãn trạng thái prompt + nút nhóm giữ nguyên", () => {
    const ui = read("components/robot-internal.tsx");
    for (const s of ["Chưa ghi sổ / chưa trừ kho", "Phiếu tiếp nhận", "Thông báo", "Bảng phiếu", "Báo cáo", "Ép:"]) {
      expect(ui, s).toContain(s);
    }
    const st = robotResultState(parse("Giá pin iPhone 13 Pro bao nhiêu?"));
    expect(st.label).toContain("Đã nhận diện");
  });
});

describe("Đối kháng prompt 30/12", () => {
  it("tiền tố không cướp khung guide/đa ý/phủ định", () => {
    const guide = parse("Nội dung: cách tạo phiếu thay pin iPhone 11");
    expect(guide.draft).toBeNull();
    const multi = parse("Nghiệp vụ: nhập kho 2 pin iPhone 13 Pro Max vốn 325k rồi bán 1 dây sạc Type-C");
    expect(multi.draft).toBeNull();
    const neg = parse("Lệnh: đừng nhập kho 2 pin iPhone 13 Pro Max vốn 325k");
    expect(neg.draft).toBeNull();
  });

  it("bán phụ kiện nhiều ứng viên phẩm chất: hỏi chọn SKU, không nạp lặng", () => {
    const r = parse("Bán dây sạc Type-C");
    // Tên chính xác CAP-TC tồn tại nên tự khớp là đúng; câu mơ hồ
    // phẩm chất dùng pin đã kiểm ở trên. Ở đây chỉ chắc không nạp
    // món loại tốt lặng khi anh ghi tên đầy đủ món thường.
    if (r.draft?.type === "sale-accessory") expect(r.draft.items[0].sku).toBe("CAP-TC");
    else expect(r.answer + r.warnings.join(" ")).toContain("CAP-TC-TOT");
  });

  it("tồn cụ thể sắp hết vẫn trả đúng món; hỏi chung mới báo cáo sắp hết", () => {
    const specific = parse("Nghiệp vụ: hỏi tồn kho pin iPhone 13 Pro sắp hết chưa?");
    expect(specific.intent).toBe("query-stock");
    expect(specific.answer).toContain("PIN-IP13P");
    expect(specific.answer).not.toContain("Tai nghe");
    const general = parse("Báo cáo tồn thấp");
    expect(general.intent).toBe("query-low-stock");
  });

  it("SALES phiếu không lộ giá gốc trong preview; ADMIN thấy", () => {
    const cmd = "Nghiệp vụ: tạo phiếu sửa máy cho chị Ly, iPhone 11, thay pin 650k, lưng ngoài kho 550k.";
    expect(parse(cmd).answer).toContain("giá gốc 250.000");
    const salesR = parse(cmd, sales);
    expect(salesR.answer).not.toContain("250.000");
    expect(salesR.answer).not.toContain("giá gốc");
    if (salesR.draft?.type === "ticket") {
      expect(salesR.draft.ticket.parts.every((x) => x.cost == null)).toBe(true);
    }
  });

  it("vốn/gốc không thành vỏ/nắp lưng ở biến thể nhập kho", () => {
    for (const cmd of [
      "Nhập kho 2 pin iPhone 13 Pro Max, giá vốn 325k.",
      "Nhập kho 2 pin iPhone 13 Pro Max, gốc 325k.",
      "Nghiep vu: nhap kho 2 vien pin iphone 13 pro max, von 325k.",
    ]) {
      const r = parse(cmd);
      if (r.draft?.type !== "import") throw new Error(cmd + " -> " + r.answer);
      expect(r.draft.sku, cmd).toBe("PIN-IP13PM");
      expect(r.draft.cost, cmd).toBe(325000);
      expect(r.draft.name.toLowerCase(), cmd).not.toContain("vỏ");
    }
  });
});
