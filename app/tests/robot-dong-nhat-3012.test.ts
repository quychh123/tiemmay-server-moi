// Robot đồng nhất Android/Windows 30/12 — ca mẫu anh báo: cùng lệnh
// "Nghiệp vụ: Nhập kho thêm 2 viên pin iPhone 13 Pro Max, vốn 325k."
// Android (bundle cũ, 21 món) khớp "Linh kiện 2× Pin iPhone 13 Pro Max
// Zin bóc máy", Windows (45 món) báo chưa có SKU + đòi giá bán.
// Nguyên nhân: món pin thật lưu kind "linh_kien" (nhóm Linh kiện),
// handler nhập kho suy kind "pin" rồi so bằng tuyệt đối -> loại món
// đã có, tạo SKU trùng. File này khóa TOÀN HỌ: mọi nhóm hàng × biến
// thể tên (Zin/bóc máy/clone/loại tốt/chính hãng, Pro Max/Plus/Ultra,
// thiếu dấu/viết tắt/đảo thứ tự/tiền tố/đơn vị đếm) × nhập kho/bán/
// phiếu/hỏi giá-tồn, cùng catalog hai nền tảng so SKU/giá/trạng thái.
// FAIL trên cây live 2026.12.30.1008, PASS trên cây đã sửa.
import { describe, expect, it } from "vitest";
import { parseRobotCommand, type RobotContext } from "../features/ai-bot/robot-intent";
import type { Product, StoreDataset } from "../shared/money-engine";

const product = (over: Partial<Product>): Product => ({
  id: "p_x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 5, status: "trong_kho", rev: 1, createdAt: 1,
  ...over,
});

// Catalog clone 45 món: kind lưu LỆCH nhóm suy từ câu lệnh như dữ liệu
// thật cũ (pin/màn = linh_kien, cường lực/SIM = phu_kien, cáp = linh_kien).
const products: Product[] = [
  product({ id: "pin13pm", sku: "PIN-IP13PM-ZIN", name: "Pin iPhone 13 Pro Max Zin bóc máy", kind: "linh_kien", model: "iPhone 13 Pro Max", cost: 300000, price: 650000, qty: 3 }),
  product({ id: "pin13p_tot", sku: "PIN-IP13P-TOT", name: "Pin iPhone 13 Pro loại tốt", kind: "linh_kien", model: "iPhone 13 Pro", cost: 620000, price: 920000, qty: 1 }),
  product({ id: "pin13p_clone", sku: "PIN-IP13P-CLONE", name: "Pin iPhone 13 Pro clone", kind: "pin", model: "iPhone 13 Pro", cost: 200000, price: 450000, qty: 2 }),
  product({ id: "pin14plus", sku: "PIN-IP14PLUS", name: "Pin iPhone 14 Plus chính hãng", kind: "linh_kien", model: "iPhone 14 Plus", cost: 500000, price: 900000, qty: 2 }),
  product({ id: "man_s23u", sku: "MH-SS23U-ZIN", name: "Màn hình Samsung S23 Ultra Zin bóc máy", kind: "linh_kien", model: "Samsung S23 Ultra", cost: 4000000, price: 5500000, qty: 1 }),
  product({ id: "man_ip12", sku: "MH-IP12-TOT", name: "Màn hình iPhone 12 loại tốt", kind: "linh_kien", model: "iPhone 12", cost: 900000, price: 1500000, qty: 2 }),
  product({ id: "cl13pm", sku: "CL-IP13PM", name: "Cường lực iPhone 13 Pro Max chống nhìn trộm", kind: "phu_kien", model: "iPhone 13 Pro Max", cost: 40000, price: 120000, qty: 9 }),
  product({ id: "sim_vt", sku: "SIM-VT", name: "SIM Viettel", kind: "phu_kien", cost: 30000, price: 80000, qty: 20 }),
  product({ id: "cap_tc", sku: "CAP-TC-TOT", name: "Cáp sạc Type-C loại tốt", kind: "linh_kien", cost: 45000, price: 119000, qty: 6 }),
  product({ id: "cu20", sku: "CU-20W", name: "Củ sạc nhanh 20W", kind: "phu_kien", cost: 90000, price: 199000, qty: 7 }),
  product({ id: "tn_bt", sku: "TN-BT", name: "Tai nghe Bluetooth", kind: "phu_kien", cost: 150000, price: 350000, qty: 4 }),
  product({ id: "sdp", sku: "SDP-10000", name: "Sạc dự phòng 10000mAh", kind: "phu_kien", cost: 180000, price: 399000, qty: 5 }),
  product({ id: "op13pm", sku: "OP-IP13PM", name: "Ốp lưng iPhone 13 Pro Max", kind: "phu_kien", model: "iPhone 13 Pro Max", cost: 30000, price: 99000, qty: 8 }),
  product({ id: "loa_ip11", sku: "LOA-IP11-ZIN", name: "Loa trong iPhone 11 Zin bóc máy", kind: "linh_kien", model: "iPhone 11", cost: 120000, price: 300000, qty: 2 }),
  product({ id: "cam_ip12", sku: "CAM-IP12-ZIN", name: "Camera sau iPhone 12 Zin", kind: "linh_kien", model: "iPhone 12", cost: 700000, price: 1200000, qty: 1 }),
  product({ id: "ip14p", sku: "DT-IP14P-128", name: "iPhone 14 Pro 128GB", kind: "may_iphone", model: "iPhone 14 Pro", imei: "353456789012388", cost: 13000000, price: 16500000, qty: 1 }),
];
for (let i = 0; i < 29; i++) {
  products.push(product({ id: `f${i}`, sku: `F-${i}`, name: `Phụ kiện mẫu Zeta${i}`, kind: "phu_kien", qty: 5 }));
}
const dataset: StoreDataset = {
  rev: 1, storeId: "clone", storeName: "Clone",
  bank: { bin: "", account: "", name: "" },
  products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
};
const period = { year: 2026, month: 12 };
// Hai nền tảng dùng CHUNG một dataset (useStore) + một parser: ctx
// Android/Windows phải cho kết quả giống hệt từng trường.
const android: RobotContext = { dataset, isAdmin: true, period };
const windows: RobotContext = { dataset, isAdmin: true, period };
const sales: RobotContext = { dataset, isAdmin: false, period };
const parseBoth = (cmd: string) => {
  const a = parseRobotCommand(cmd, android);
  const w = parseRobotCommand(cmd, windows);
  expect(
    { intent: w.intent, ok: w.ok, draft: w.draft, answer: w.answer, warnings: w.warnings },
    `lệch Android/Windows: ${cmd}`,
  ).toEqual({ intent: a.intent, ok: a.ok, draft: a.draft, answer: a.answer, warnings: a.warnings });
  return a;
};

// Nhập kho: [câu lệnh, SKU đã có phải khớp, qty, vốn/món, giá bán hiện có]
const IMPORT_MATCH: Array<[string, string, number, number, string]> = [
  ["Nghiệp vụ: Nhập kho thêm 2 viên pin iPhone 13 Pro Max, vốn 325k.", "PIN-IP13PM-ZIN", 2, 325000, "650.000"],
  ["Nhập kho 2 viên pin iPhone 13 Pro Max Zin bóc máy, vốn 325k.", "PIN-IP13PM-ZIN", 2, 325000, "650.000"],
  ["Nhập kho 2 viên pin Zin bóc máy iPhone 13 Pro Max, vốn 325k.", "PIN-IP13PM-ZIN", 2, 325000, "650.000"],
  ["nhap kho 2 vien pin iphone 13 pro max zin boc may, von 325k", "PIN-IP13PM-ZIN", 2, 325000, "650.000"],
  ["Nhập kho 2 viên pin ip13prm, vốn 325k.", "PIN-IP13PM-ZIN", 2, 325000, "650.000"],
  ["Nhập kho 2 linh kiện pin iPhone 13 Pro Max, vốn 325k.", "PIN-IP13PM-ZIN", 2, 325000, "650.000"],
  ["Nhập kho 2 viên pin iPhone 13 Pro loại tốt, vốn 620k.", "PIN-IP13P-TOT", 2, 620000, "920.000"],
  ["Nhập kho 2 viên pin iPhone 13 Pro clone, vốn 200k.", "PIN-IP13P-CLONE", 2, 200000, "450.000"],
  ["Nhập kho 2 viên pin iPhone 14 Plus, vốn 500k.", "PIN-IP14PLUS", 2, 500000, "900.000"],
  ["Nhập kho 3 màn hình Samsung S23 Ultra, vốn 4tr.", "MH-SS23U-ZIN", 3, 4000000, "5.500.000"],
  ["Nhập kho 3 màn hình Samsung S23 Ultra Zin bóc máy, vốn 4tr.", "MH-SS23U-ZIN", 3, 4000000, "5.500.000"],
  ["Nhập kho 2 màn hình iPhone 12, vốn 900k.", "MH-IP12-TOT", 2, 900000, "1.500.000"],
  ["Nhập kho 10 tấm cường lực iPhone 13 Pro Max, vốn 40k.", "CL-IP13PM", 10, 40000, "120.000"],
  ["Nhập kho 10 cường lực iPhone 13 Pro Max chống nhìn trộm, vốn 40k.", "CL-IP13PM", 10, 40000, "120.000"],
  ["Nhập kho 20 SIM Viettel, vốn 30k.", "SIM-VT", 20, 30000, "80.000"],
  ["Nhập kho 5 sợi cáp sạc Type-C, vốn 45k.", "CAP-TC-TOT", 5, 45000, "119.000"],
  ["Nhập kho 5 cáp sạc Type-C loại tốt, vốn 45k.", "CAP-TC-TOT", 5, 45000, "119.000"],
  ["Nhập kho 5 củ sạc nhanh 20W, vốn 90k.", "CU-20W", 5, 90000, "199.000"],
  ["Nhập kho 4 tai nghe Bluetooth, vốn 150k.", "TN-BT", 4, 150000, "350.000"],
  ["Nhập kho 5 sạc dự phòng 10000mAh, vốn 180k.", "SDP-10000", 5, 180000, "399.000"],
  ["Nhập kho 8 ốp lưng iPhone 13 Pro Max, vốn 30k.", "OP-IP13PM", 8, 30000, "99.000"],
  ["Nhập kho 2 loa trong iPhone 11, vốn 120k.", "LOA-IP11-ZIN", 2, 120000, "300.000"],
  ["Nhập kho 1 camera sau iPhone 12, vốn 700k.", "CAM-IP12-ZIN", 1, 700000, "1.200.000"],
];

describe("Robot đồng nhất catalog Android/Windows 30/12", () => {
  it("catalog clone đúng 45 món như ảnh Windows", () => {
    expect(dataset.products).toHaveLength(45);
  });

  it.each(IMPORT_MATCH)("nhập kho khớp SKU đã có, không SKU trùng/tự sinh: %s", (cmd, sku, qty, cost, priceText) => {
    const before = JSON.stringify(dataset);
    const r = parseBoth(cmd);
    expect(r.intent).toBe("import");
    expect(r.ok).toBe(true);
    if (r.draft?.type !== "import") throw new Error("không phải nháp nhập kho: " + r.answer);
    expect(r.draft.sku).toBe(sku);
    expect(r.draft.existingProductId).toBeTruthy();
    expect(r.draft.qty).toBe(qty);
    expect(r.draft.cost).toBe(cost);
    expect(r.answer).toContain(sku);
    expect(r.answer).toContain(priceText); // giá bán hiện có, không đòi bổ sung
    expect(r.answer).toMatch(/không tạo SKU trùng/);
    expect(r.warnings.join(" ")).not.toMatch(/Chưa có mã SKU|bổ sung giá bán/);
    expect(JSON.stringify(dataset)).toBe(before);
  });

  it("nhiều ứng viên nhập kho (pin 13 Pro loại tốt + clone): liệt kê chọn, không tự chọn/tạo SKU mới", () => {
    const r = parseBoth("Nhập kho 2 viên pin iPhone 13 Pro, vốn 300k.");
    expect(r.ok).toBe(false);
    expect(r.draft).toBeNull();
    expect(r.answer).toContain("PIN-IP13P-TOT");
    expect(r.answer).toContain("PIN-IP13P-CLONE");
    expect(r.answer).toMatch(/chọn đúng SKU/);
  });

  it("không có thật (pin 15 Pro Max): báo chưa khớp, không lấy pin 13 thay", () => {
    const r = parseBoth("Nhập kho 2 viên pin iPhone 15 Pro Max, vốn 400k.");
    if (r.draft?.type !== "import") throw new Error("không phải nháp nhập kho: " + r.answer);
    expect(r.draft.existingProductId).toBeNull();
    expect(r.draft.sku).toBe("");
    expect(r.answer).not.toContain("PIN-IP13PM-ZIN");
    expect(r.warnings.join(" ")).toMatch(/Chưa có mã SKU/);
  });

  it("hỏi giá/tồn mọi nhóm: đúng SKU + giá bán + giá gốc ADMIN", () => {
    const cases: Array<[string, string, string, string]> = [
      ["hỏi giá pin iPhone 13 Pro Max", "PIN-IP13PM-ZIN", "650.000", "300.000"],
      ["hỏi tồn màn hình Samsung S23 Ultra", "MH-SS23U-ZIN", "5.500.000", "4.000.000"],
      ["hỏi giá cường lực iPhone 13 Pro Max", "CL-IP13PM", "120.000", "40.000"],
      ["hỏi giá SIM Viettel", "SIM-VT", "80.000", "30.000"],
      ["hỏi tồn cáp sạc Type-C", "CAP-TC-TOT", "119.000", "45.000"],
    ];
    for (const [cmd, sku, price, cost] of cases) {
      const r = parseBoth(cmd);
      expect(r.answer, cmd).toContain(sku);
      expect(r.answer, cmd).toContain(price);
      expect(r.answer, cmd).toContain(cost);
    }
  });

  it("SALES hỏi giá pin: không lộ giá gốc; SALES nhập kho bị chặn", () => {
    const q = parseRobotCommand("hỏi giá pin iPhone 13 Pro Max", sales);
    expect(q.answer).toContain("PIN-IP13PM-ZIN");
    expect(q.answer).not.toContain("300.000");
    const imp = parseRobotCommand("Nghiệp vụ: Nhập kho thêm 2 viên pin iPhone 13 Pro Max, vốn 325k.", sales);
    expect(imp.ok).toBe(false);
    expect(imp.warnings.join(" ")).toMatch(/chỉ ADMIN/);
  });

  it("bán nhanh phụ kiện/CL/SIM kind lệch nhóm vẫn đúng SKU; pin không vào giỏ bán nhanh", () => {
    for (const [cmd, sku] of [
      ["bán 1 cáp sạc Type-C loại tốt", "CAP-TC-TOT"],
      ["bán 1 cường lực iPhone 13 Pro Max", "CL-IP13PM"],
      ["bán 1 SIM Viettel", "SIM-VT"],
      ["bán 1 ốp lưng iPhone 13 Pro Max", "OP-IP13PM"],
    ] as Array<[string, string]>) {
      const r = parseBoth(cmd);
      expect(r.ok, cmd + " => " + r.answer).toBe(true);
      expect(r.answer, cmd).toContain(sku);
    }
    const pin = parseBoth("bán 1 pin iPhone 13 Pro Max");
    expect(pin.ok).toBe(false);
    expect(pin.answer + pin.warnings.join(" ")).toContain("PIN-IP13PM-ZIN");
  });

  it("phiếu thay pin 13 Pro Max khớp món kho Zin bóc máy", () => {
    const r = parseBoth("Tạo phiếu cho anh Hùng, iPhone 13 Pro Max, thay pin 650k.");
    expect(r.intent).toBe("ticket");
    expect(r.answer).toContain("Pin iPhone 13 Pro Max Zin bóc máy");
    expect(r.answer).toMatch(/Trong kho/);
  });

  it("điện thoại IMEI: hỏi/bán đúng máy, nhập máy mới IMEI khác không khớp máy cũ", () => {
    const q = parseBoth("hỏi giá iPhone 14 Pro");
    expect(q.answer).toContain("DT-IP14P-128");
    const imp = parseBoth("Nhập kho điện thoại iPhone 15 Pro Max IMEI 353456789012399 vốn 20tr giá bán 25tr");
    if (imp.draft?.type !== "import") throw new Error("không phải nháp nhập kho: " + imp.answer + imp.warnings.join(";"));
    expect(imp.draft.existingProductId).toBeNull();
    expect(imp.draft.imei).toBe("353456789012399");
  });
});

// Vòng 2 (checker NO-GO 30/12): TOÀN HỌ danh từ linh kiện sửa chữa
// × model — rung/Face ID/vân tay/nút nguồn/ăng ten/vỏ từng bị xếp
// "điện thoại + chưa có SKU, Kho tự sinh" dù món đã có (họ hại SKU
// trùng ca pin). Ma trận mở rộng ngoài 6 món checker nêu: mọi linh
// kiện phổ biến + đồng nghĩa (cụm sạc≡chân sạc, nắp lưng≡kính lưng,
// anten≡ăng ten, main≡bo mạch...) + thiếu dấu + kind lưu lệch nhóm.
// FAIL trên cây vòng 1, PASS trên cây vòng 2.
describe("Robot họ linh kiện toàn bộ — nhập kho khớp SKU đã có (vòng 2)", () => {
  const dsOf = (products: Product[]): StoreDataset => ({
    rev: 1, storeId: "clone", storeName: "Clone",
    bank: { bin: "", account: "", name: "" },
    products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  });
  const ctxOf = (products: Product[], isAdmin = true): RobotContext =>
    ({ dataset: dsOf(products), isAdmin, period });

  // [SKU, tên món kho, kind lưu, câu nhập kho, vốn]
  const PARTS: Array<[string, string, Product["kind"], string, number]> = [
    ["RUNG-IP12-ZIN", "Rung iPhone 12 Zin bóc máy", "linh_kien", "Nhập kho 2 rung iPhone 12, vốn 80k.", 80000],
    ["RUNG-IP12-CLONE", "Rung iPhone 12 clone", "linh_kien", "Nhập kho 2 rung iPhone 12 clone, vốn 50k.", 50000],
    ["FACE-IP12", "Face ID iPhone 12", "phu_kien", "Nhập kho 1 face id iPhone 12, vốn 500k.", 500000],
    ["FACE-IP12B", "Face ID iPhone 12", "linh_kien", "Nhập kho 1 faceid iPhone 12, vốn 500k.", 500000],
    ["VT-IP11", "Vân tay iPhone 11", "linh_kien", "Nhập kho 2 vân tay iPhone 11, vốn 100k.", 100000],
    ["VT-IP11B", "Vân tay iPhone 11", "linh_kien", "nhap kho 2 van tay iphone 11 von 100k", 100000],
    ["HOME-IP8", "Nút home iPhone 8", "linh_kien", "Nhập kho 2 nút home iPhone 8, vốn 60k.", 60000],
    ["NG-IP12", "Nút nguồn iPhone 12", "linh_kien", "Nhập kho 2 nút nguồn iPhone 12, vốn 60k.", 60000],
    ["NG-IP12B", "Nút nguồn iPhone 12", "linh_kien", "Nhập kho 2 phím nguồn iPhone 12, vốn 60k.", 60000],
    ["NAL-IP12", "Nút âm lượng iPhone 12", "linh_kien", "Nhập kho 2 nút âm lượng iPhone 12, vốn 60k.", 60000],
    ["ANT-IP12", "Ăng ten iPhone 12", "linh_kien", "Nhập kho 2 ăng ten iPhone 12, vốn 50k.", 50000],
    ["ANT-IP12B", "Ăng ten iPhone 12", "linh_kien", "Nhập kho 2 anten iPhone 12, vốn 50k.", 50000],
    ["VO-IP12", "Vỏ iPhone 12", "linh_kien", "Nhập kho 1 vỏ iPhone 12, vốn 400k.", 400000],
    ["VOM-IP12", "Vỏ máy iPhone 12", "linh_kien", "Nhập kho 1 vỏ máy iPhone 12, vốn 400k.", 400000],
    ["NL-IP12", "Kính lưng iPhone 12", "linh_kien", "Nhập kho 2 nắp lưng iPhone 12, vốn 150k.", 150000],
    ["KL-IP12B", "Nắp lưng iPhone 12", "linh_kien", "Nhập kho 2 kính lưng iPhone 12, vốn 150k.", 150000],
    ["KV-IP12", "Khung viền iPhone 12", "linh_kien", "Nhập kho 1 khung viền iPhone 12, vốn 300k.", 300000],
    ["LT-IP11", "Loa trong iPhone 11", "phu_kien", "Nhập kho 2 loa trong iPhone 11, vốn 120k.", 120000],
    ["LN-IP11", "Loa ngoài iPhone 11", "linh_kien", "Nhập kho 2 loa ngoài iPhone 11, vốn 120k.", 120000],
    ["LN-IP11B", "Loa trong iPhone 11", "linh_kien", "Nhập kho 2 loa nghe iPhone 11, vốn 120k.", 120000],
    ["MIC-IP11", "Mic iPhone 11", "phu_kien", "Nhập kho 3 mic iPhone 11, vốn 50k.", 50000],
    ["MIC-IP11B", "Mic iPhone 11", "linh_kien", "Nhập kho 3 micro iPhone 11, vốn 50k.", 50000],
    ["CAMT-IP12", "Camera trước iPhone 12", "linh_kien", "Nhập kho 1 camera trước iPhone 12, vốn 400k.", 400000],
    ["CAMS-IP12", "Camera sau iPhone 12 Zin", "linh_kien", "Nhập kho 1 camera sau iPhone 12, vốn 700k.", 700000],
    ["KC-IP12", "Kính camera iPhone 12", "linh_kien", "Nhập kho 2 kính camera iPhone 12, vốn 70k.", 70000],
    ["CS-IP12", "Chân sạc iPhone 12", "linh_kien", "Nhập kho 2 chân sạc iPhone 12, vốn 90k.", 90000],
    ["CS-IP12B", "Chân sạc iPhone 12", "linh_kien", "Nhập kho 2 cụm sạc iPhone 12, vốn 90k.", 90000],
    ["CS-IP12C", "Chân sạc iPhone 12", "linh_kien", "Nhập kho 2 đuôi sạc iPhone 12, vốn 90k.", 90000],
    ["CAPMH-IP12", "Cáp màn hình iPhone 12", "linh_kien", "Nhập kho 2 cáp màn hình iPhone 12, vốn 80k.", 80000],
    ["CAPNG-IP12", "Cáp nguồn iPhone 12", "linh_kien", "Nhập kho 2 cáp nguồn iPhone 12, vốn 80k.", 80000],
    ["CAPAL-IP12", "Cáp âm lượng iPhone 12", "linh_kien", "Nhập kho 2 cáp âm lượng iPhone 12, vốn 80k.", 80000],
    ["KHAY-IP12", "Khay SIM iPhone 12", "linh_kien", "Nhập kho 5 khay SIM iPhone 12, vốn 20k.", 20000],
    ["KM-IP12", "Kính mắt iPhone 12", "linh_kien", "Nhập kho 2 kính mắt iPhone 12, vốn 100k.", 100000],
    ["MH-IP12B", "Màn hình iPhone 12 loại tốt", "linh_kien", "Nhập kho 2 màn iPhone 12, vốn 900k.", 900000],
    ["ICNG-IP12", "IC nguồn iPhone 12", "linh_kien", "Nhập kho 2 ic nguồn iPhone 12, vốn 150k.", 150000],
    ["ICS-IP12", "IC sạc iPhone 12", "linh_kien", "Nhập kho 2 ic sạc iPhone 12, vốn 150k.", 150000],
    ["ICA-IP12", "IC audio iPhone 12", "linh_kien", "Nhập kho 2 ic audio iPhone 12, vốn 150k.", 150000],
    ["MAIN-IP12", "Bo mạch iPhone 12", "linh_kien", "Nhập kho 1 main iPhone 12, vốn 2tr.", 2000000],
    ["CB-IP12", "Cảm biến iPhone 12", "linh_kien", "Nhập kho 2 cảm biến iPhone 12, vốn 90k.", 90000],
    ["RON-IP12", "Ron iPhone 12", "linh_kien", "Nhập kho 5 ron iPhone 12, vốn 10k.", 10000],
    ["RON-IP12B", "Ron iPhone 12", "linh_kien", "Nhập kho 5 gioăng iPhone 12, vốn 10k.", 10000],
    ["FL-IP12", "Đèn flash iPhone 12", "linh_kien", "Nhập kho 2 đèn flash iPhone 12, vốn 60k.", 60000],
    ["WIFI-IP12", "Wifi iPhone 12", "linh_kien", "Nhập kho 1 wifi iPhone 12, vốn 200k.", 200000],
    ["LL-IP12", "Lưới loa iPhone 12", "linh_kien", "Nhập kho 5 lưới loa iPhone 12, vốn 10k.", 10000],
    ["OC-IP12", "Ốc vít iPhone 12", "linh_kien", "Nhập kho 10 ốc vít iPhone 12, vốn 5k.", 5000],
    ["RUNG-SSA54", "Rung Samsung A54", "linh_kien", "nhap kho 3 rung samsung a54 von 60k", 60000],
    ["FACE-IP13PM", "Face ID iPhone 13 Pro Max", "linh_kien", "Nhập kho 1 face id iPhone 13 Pro Max, vốn 900k.", 900000],
  ];

  it.each(PARTS)("nhập linh kiện khớp SKU đã có, không điện thoại/SKU tự sinh: %s", (sku, name, kind, cmd, cost) => {
    const products = [product({ id: sku, sku, name, kind, cost: 100000, price: 250000, qty: 2 })];
    const r = parseRobotCommand(cmd, ctxOf(products));
    expect(r.intent, cmd).toBe("import");
    expect(r.ok, cmd + " => " + r.answer + r.warnings.join(";")).toBe(true);
    if (r.draft?.type !== "import") throw new Error(cmd + " => " + r.answer);
    expect(r.draft.sku, cmd).toBe(sku);
    expect(r.draft.existingProductId, cmd).toBe(sku);
    expect(r.draft.kind, cmd).toBe(kind);
    expect(r.draft.cost, cmd).toBe(cost);
    expect(r.answer, cmd).toContain("250.000"); // giá bán hiện có
    expect(r.answer, cmd).not.toMatch(/điện thoại|chưa có SKU/);
    expect(r.warnings.join(" "), cmd).not.toMatch(/Chưa có mã SKU|bổ sung giá bán|thiếu IMEI/i);
  });

  it("nhiều ứng viên linh kiện (rung Zin + clone): liệt kê chọn; nói clone khớp clone", () => {
    const products = [
      product({ id: "rz", sku: "RUNG-IP12-ZIN", name: "Rung iPhone 12 Zin bóc máy", kind: "linh_kien", cost: 80000, price: 250000, qty: 2 }),
      product({ id: "rc", sku: "RUNG-IP12-CLONE", name: "Rung iPhone 12 clone", kind: "linh_kien", cost: 50000, price: 150000, qty: 3 }),
    ];
    const g = parseRobotCommand("Nhập kho 2 rung iPhone 12, vốn 80k.", ctxOf(products));
    expect(g.ok).toBe(false);
    expect(g.draft).toBeNull();
    expect(g.answer).toContain("RUNG-IP12-ZIN");
    expect(g.answer).toContain("RUNG-IP12-CLONE");
    const c = parseRobotCommand("Nhập kho 2 rung iPhone 12 clone, vốn 50k.", ctxOf(products));
    if (c.draft?.type !== "import") throw new Error(c.answer);
    expect(c.draft.sku).toBe("RUNG-IP12-CLONE");
    expect(c.answer).toContain("150.000");
  });

  it("linh kiện chưa có thật: nháp linh kiện chưa khớp, không xếp điện thoại/không lấy model khác thay", () => {
    const products = [
      product({ id: "rz", sku: "RUNG-IP12-ZIN", name: "Rung iPhone 12 Zin bóc máy", kind: "linh_kien", qty: 2 }),
      product({ id: "p12", sku: "PIN-IP12", name: "Pin iPhone 12", kind: "linh_kien", qty: 2 }),
    ];
    for (const cmd of [
      "Nhập kho 2 rung iPhone 15, vốn 90k, giá bán 200k.",
      "Nhập kho 2 pin iPhone 15, vốn 300k, giá bán 600k.",
      "Nhập kho 1 face id iPhone 15, vốn 900k, giá bán 1tr5.",
      "Nhập kho 1 vỏ iPhone 15, vốn 500k, giá bán 900k.",
    ]) {
      const r = parseRobotCommand(cmd, ctxOf(products));
      if (r.draft?.type !== "import") throw new Error(cmd + " => " + r.answer);
      expect(r.draft.existingProductId, cmd).toBeNull();
      expect(r.draft.sku, cmd).toBe("");
      expect(r.draft.kind, cmd).toBe(cmd.includes(" pin ") ? "pin" : "linh_kien");
      expect(r.answer, cmd).not.toMatch(/điện thoại|RUNG-IP12-ZIN|PIN-IP12/);
      expect(r.warnings.join(" "), cmd).toMatch(/Chưa có mã SKU/);
    }
  });

  it("vốn > giá bán hiện có khớp một món: cảnh báo lỗ, vẫn khớp SKU cũ (checker nhẹ)", () => {
    const products = [
      product({ id: "pc", sku: "PIN-IP13PM-CLONE", name: "Pin iPhone 13 Pro Max clone", kind: "pin", cost: 180000, price: 400000, qty: 4 }),
      product({ id: "rz", sku: "RUNG-IP12-ZIN", name: "Rung iPhone 12 Zin bóc máy", kind: "linh_kien", cost: 80000, price: 250000, qty: 2 }),
    ];
    for (const [cmd, sku] of [
      ["Nhập kho 2 viên pin iPhone 13 Pro Max clone, vốn 500k.", "PIN-IP13PM-CLONE"],
      ["Nhập kho 2 rung iPhone 12 Zin, vốn 300k.", "RUNG-IP12-ZIN"],
    ] as Array<[string, string]>) {
      const r = parseRobotCommand(cmd, ctxOf(products));
      if (r.draft?.type !== "import") throw new Error(cmd + " => " + r.answer);
      expect(r.draft.sku, cmd).toBe(sku);
      expect(r.answer + r.warnings.join(" "), cmd).toMatch(/lỗ|cao hơn giá bán|thấp hơn vốn/i);
    }
    // Vốn thấp hơn giá bán: không cảnh báo lỗ oan.
    const ok = parseRobotCommand("Nhập kho 2 rung iPhone 12 Zin, vốn 80k.", ctxOf(products));
    expect(ok.warnings.join(" ")).not.toMatch(/lỗ/i);
  });

  it("hỏi giá/tồn linh kiện: đúng SKU, không báo kho không có điện thoại; SALES không lộ vốn", () => {
    const products = [
      product({ id: "rz", sku: "RUNG-IP12-ZIN", name: "Rung iPhone 12 Zin bóc máy", kind: "linh_kien", cost: 80000, price: 250000, qty: 2 }),
      product({ id: "fc", sku: "FACE-IP12", name: "Face ID iPhone 12", kind: "phu_kien", cost: 500000, price: 900000, qty: 1 }),
      product({ id: "vo", sku: "VO-IP12", name: "Vỏ iPhone 12", kind: "linh_kien", cost: 400000, price: 750000, qty: 1 }),
    ];
    for (const [cmd, sku, price] of [
      ["hỏi giá rung iPhone 12", "RUNG-IP12-ZIN", "250.000"],
      ["hỏi tồn face id iPhone 12", "FACE-IP12", "900.000"],
      ["hỏi giá vỏ iPhone 12", "VO-IP12", "750.000"],
    ] as Array<[string, string, string]>) {
      const r = parseRobotCommand(cmd, ctxOf(products));
      expect(r.answer, cmd).toContain(sku);
      expect(r.answer, cmd).toContain(price);
      expect(r.answer + r.warnings.join(" "), cmd).not.toMatch(/không có điện thoại/);
    }
    const sales = parseRobotCommand("hỏi giá rung iPhone 12", ctxOf(products, false));
    expect(sales.answer).toContain("250.000");
    expect(sales.answer).not.toContain("80.000");
    const imp = parseRobotCommand("Nhập kho 2 rung iPhone 12, vốn 80k.", ctxOf(products, false));
    expect(imp.ok).toBe(false);
    expect(imp.warnings.join(" ")).toMatch(/chỉ ADMIN/);
  });

  it("bán nhanh linh kiện (kể cả lưu phu_kien): chặn gắn phiếu, không vào giỏ/không thành máy", () => {
    const products = [
      product({ id: "rz", sku: "RUNG-IP12-ZIN", name: "Rung iPhone 12 Zin bóc máy", kind: "linh_kien", cost: 80000, price: 250000, qty: 2 }),
      product({ id: "fc", sku: "FACE-IP12", name: "Face ID iPhone 12", kind: "phu_kien", cost: 500000, price: 900000, qty: 1 }),
      product({ id: "vo", sku: "VO-IP12", name: "Vỏ iPhone 12", kind: "phu_kien", cost: 400000, price: 750000, qty: 1 }),
      product({ id: "vt", sku: "VT-IP11", name: "Vân tay iPhone 11", kind: "phu_kien", cost: 100000, price: 300000, qty: 2 }),
    ];
    for (const [cmd, sku] of [
      ["bán 1 rung iPhone 12", "RUNG-IP12-ZIN"],
      ["bán 1 face id iPhone 12", "FACE-IP12"],
      ["bán 1 vỏ iPhone 12", "VO-IP12"],
      ["bán 1 vân tay iPhone 11", "VT-IP11"],
    ] as Array<[string, string]>) {
      const r = parseRobotCommand(cmd, ctxOf(products));
      expect(r.ok, cmd + " => " + r.answer).toBe(false);
      expect(r.draft?.type === "sale-accessory" && r.draft.items.length > 0, cmd).toBe(false);
      expect(r.answer + r.warnings.join(" "), cmd).toContain(sku);
    }
  });
});

describe("Robot khớp catalog thắng phân loại — vòng 3 (NO-GO checker vòng 2)", () => {
  const dsOf = (products: Product[]): StoreDataset => ({
    rev: 1, storeId: "clone", storeName: "Clone",
    bank: { bin: "", account: "", name: "" },
    products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
  });
  const ctxOf = (products: Product[], isAdmin = true): RobotContext =>
    ({ dataset: dsOf(products), isAdmin, period });
  const run = (products: Product[], cmd: string, isAdmin = true) =>
    parseRobotCommand(cmd, ctxOf(products, isAdmin));

  // Probe checker vòng 2 nguyên văn: món đã có ngoài vocab builder.
  const IMPORT_EXISTING: Array<[string, string, Product["kind"], string]> = [
    ["CU-IP12", "Cảm ứng iPhone 12", "linh_kien", "Nhập kho 2 cảm ứng iPhone 12, vốn 300k."],
    ["MH-CU-IP12", "Màn hình cảm ứng iPhone 12", "linh_kien", "Nhập kho 2 màn hình cảm ứng iPhone 12, vốn 900k."],
    ["LC-IP11", "Loa chuông iPhone 11", "linh_kien", "Nhập kho 2 loa chuông iPhone 11, vốn 120k."],
    ["PPF-IP13PM", "Dán PPF iPhone 13 Pro Max", "phu_kien", "Nhập kho 10 dán PPF iPhone 13 Pro Max, vốn 30k."],
    ["PPF-IP12", "PPF iPhone 12", "phu_kien", "Nhập kho 10 PPF iPhone 12, vốn 30k."],
    ["DAN-LUNG-IP12", "Dán lưng iPhone 12", "phu_kien", "Nhập kho 10 dán lưng iPhone 12, vốn 20k."],
    ["KINH-EP-IP12", "Kính ép iPhone 12", "linh_kien", "Nhập kho 2 kính ép iPhone 12, vốn 100k."],
    ["OP-CS-IP12", "Ốp chống sốc iPhone 12", "phu_kien", "Nhập kho 5 ốp chống sốc iPhone 12, vốn 50k."],
    ["QUAT-TN", "Quạt tản nhiệt điện thoại", "phu_kien", "Nhập kho 2 quạt tản nhiệt điện thoại, vốn 120k."],
    ["OCUNG-IP12", "Ổ cứng iPhone 12", "linh_kien", "Nhập kho 1 ổ cứng iPhone 12, vốn 500k."],
    ["BO-NHO-IP12", "Bộ nhớ iPhone 12 128GB", "linh_kien", "Nhập kho 1 bộ nhớ iPhone 12 128GB, vốn 500k."],
    ["TAPTIC-IP12", "Taptic Engine iPhone 12", "linh_kien", "Nhập kho 2 taptic engine iPhone 12, vốn 80k."],
    ["JACK-35", "Jack chuyển 3.5mm", "phu_kien", "Nhập kho 5 jack chuyển 3.5mm, vốn 30k."],
    ["BUT-CU", "Bút cảm ứng", "phu_kien", "Nhập kho 2 bút cảm ứng, vốn 100k."],
    ["GIA-DO", "Giá đỡ điện thoại", "phu_kien", "Nhập kho 5 giá đỡ điện thoại, vốn 40k."],
    ["MIC-THU", "Micro thu âm", "phu_kien", "Nhập kho 2 micro thu âm, vốn 300k."],
    ["CBT-IP12", "Cảm biến tiệm cận iPhone 12", "linh_kien", "Nhập kho 2 cảm biến tiệm cận iPhone 12, vốn 90k."],
    ["KEO-MH", "Keo dán màn hình", "linh_kien", "Nhập kho 5 keo dán màn hình, vốn 20k."],
    ["MAGSAFE-15W", "Đế sạc MagSafe 15W", "phu_kien", "Nhập kho 3 đế sạc MagSafe 15W, vốn 200k."],
    ["TNC-64", "Thẻ nhớ 64GB", "phu_kien", "Nhập kho 5 thẻ nhớ 64GB, vốn 100k."],
    ["BAO-DA-IP12", "Bao da iPhone 12", "phu_kien", "Nhập kho 5 bao da iPhone 12, vốn 60k."],
    ["CAP-DU-TC", "Cáp dù Type-C", "phu_kien", "Nhập kho 5 cáp dù Type-C, vốn 40k."],
    ["KEP-DT", "Kẹp điện thoại", "phu_kien", "Nhập kho 5 kẹp điện thoại, vốn 40k."],
  ];
  it.each(IMPORT_EXISTING)("nhập khớp SKU đã có, không điện thoại/SKU tự sinh: %s", (sku, name, kind, cmd) => {
    const r = run([product({ id: sku, sku, name, kind, qty: 2 })], cmd);
    expect(r.intent, cmd).toBe("import");
    expect(r.ok, cmd + " => " + r.answer + r.warnings.join(";")).toBe(true);
    if (r.draft?.type !== "import") throw new Error(cmd + " => " + r.answer);
    expect(r.draft.sku, cmd).toBe(sku);
    expect(r.draft.existingProductId, cmd).toBe(sku);
    expect(r.draft.kind, cmd).toBe(kind);
    expect(r.answer, cmd).not.toMatch(/nhập điện thoại|chưa có SKU/);
  });

  it("hỏi giá/bán cảm ứng + loa chuông + dán PPF đúng SKU; phiếu thay cảm ứng/ép kính có tổng", () => {
    const cu = product({ id: "cu", sku: "CU-IP12", name: "Cảm ứng iPhone 12", kind: "linh_kien", cost: 300000, price: 700000, qty: 2 });
    const ep = product({ id: "ep", sku: "DV-EPKINH", name: "Ép kính", kind: "dich_vu", cost: 100000, price: 500000, qty: 2 });
    expect(run([cu], "hỏi giá cảm ứng iPhone 12").answer).toContain("CU-IP12");
    const b = run([cu], "bán 1 cảm ứng iPhone 12");
    expect(b.ok).toBe(false);
    expect(b.answer + b.warnings.join(" ")).toContain("CU-IP12");
    expect(b.draft?.type === "sale-phone").toBe(false);
    const lc = product({ id: "lc", sku: "LC-IP11", name: "Loa chuông iPhone 11", kind: "linh_kien", cost: 120000, price: 300000, qty: 2 });
    expect(run([lc], "hỏi giá loa chuông iPhone 11").answer).toContain("LC-IP11");
    const ppf = product({ id: "ppf", sku: "PPF-IP13PM", name: "Dán PPF iPhone 13 Pro Max", kind: "phu_kien", cost: 30000, price: 99000, qty: 9 });
    const b2 = run([ppf], "bán 1 dán PPF iPhone 13 Pro Max");
    expect(b2.ok, b2.answer + b2.warnings.join(";")).toBe(true);
    expect(b2.answer).toContain("PPF-IP13PM");
    const t1 = run([cu, ep], "Tạo phiếu cho chị Lan, iPhone 12, thay cảm ứng 700k.");
    expect(t1.draft?.type, t1.answer + t1.warnings.join(";")).toBe("ticket");
    expect(t1.answer).toContain("700.000");
    if (t1.draft?.type === "ticket") {
      expect(t1.draft.total).toBe(700000);
      expect(t1.draft.ticket.parts[0]?.sku).toBe("CU-IP12");
    }
    const t2 = run([cu, ep], "Tạo phiếu cho chị Lan, iPhone 12, ép kính 500k.");
    expect(t2.draft?.type, t2.answer + t2.warnings.join(";")).toBe("ticket");
    expect(t2.answer).toContain("500.000");
    if (t2.draft?.type === "ticket") expect(t2.draft.total).toBe(500000);
    // SALES: hỏi giá không lộ vốn, nhập kho bị chặn.
    const sales = run([cu], "hỏi giá cảm ứng iPhone 12", false);
    expect(sales.answer).toContain("700.000");
    expect(sales.answer).not.toContain("300.000");
    expect(run([cu], "Nhập kho 2 cảm ứng iPhone 12, vốn 300k.", false).ok).toBe(false);
  });

  // Tên lạ tự chế ngoài mọi vocab: khớp catalog phải thắng phân loại
  // điện thoại/chặn nhiều-ý kể cả tên chứa chữ nghiệp vụ thu/chuyển/
  // ứng/giá/bán/chi/sửa/nhập.
  const STRANGE: Array<[string, string, Product["kind"]]> = [
    ["ZORBAX-1", "Miếng đệm nhiệt Graphene Zorbax", "linh_kien"],
    ["XYLO-2", "Keo tản nhiệt Xylophone Pro", "linh_kien"],
    ["XORB-3", "Bàn chải thu bụi Xorb", "phu_kien"],
    ["WOB-4", "Giá treo chuyển hướng Wobble", "phu_kien"],
    ["NANO-5", "Tấm ứng lực Nanoplate iPhone 12", "linh_kien"],
    ["VEX-6", "Hộp đựng chi tiết Vex", "phu_kien"],
    ["QUARK-7", "Dây bán dẫn Quark", "phu_kien"],
    ["ZETA-8", "Cụm sửa sóng Zeta iPhone 12", "linh_kien"],
    ["NKPPF-9", "Miếng dán nhập khẩu PPF", "phu_kien"],
    ["GLORP-10", "Vòng đệm Glorp iPhone 13 Pro Max", "linh_kien"],
  ];
  it.each(STRANGE)("tên lạ tự chế nhập/hỏi/bán khớp SKU: %s", (sku, name, kind) => {
    const prod = product({ id: sku, sku, name, kind, cost: 50000, price: 150000, qty: 3 });
    const imp = run([prod], `Nhập kho 2 ${name}, vốn 50k.`);
    expect(imp.ok, imp.answer + imp.warnings.join(";")).toBe(true);
    if (imp.draft?.type !== "import") throw new Error(imp.answer);
    expect(imp.draft.sku).toBe(sku);
    expect(imp.draft.kind).toBe(kind);
    expect(run([prod], `hỏi giá ${name}`).answer).toContain(sku);
    const sale = run([prod], `bán 1 ${name}`);
    if (kind === "linh_kien") {
      expect(sale.ok, sale.answer).toBe(false);
      expect(sale.answer + sale.warnings.join(" ")).toContain(sku);
      expect(sale.draft?.type === "sale-phone").toBe(false);
    } else {
      expect(sale.ok, sale.answer + sale.warnings.join(";")).toBe(true);
      expect(sale.answer).toContain(sku);
    }
  });

  it("phiếu thay linh kiện tên lạ + nhiều ứng viên liệt kê, không tự chọn", () => {
    const zorbax = product({ id: "z", sku: "ZORBAX-1", name: "Miếng đệm nhiệt Graphene Zorbax", kind: "linh_kien", cost: 50000, price: 150000, qty: 3 });
    const t = run([zorbax], "Tạo phiếu cho chị Lan, iPhone 12, thay miếng đệm nhiệt Graphene Zorbax 150k.");
    expect(t.draft?.type, t.answer + t.warnings.join(";")).toBe("ticket");
    if (t.draft?.type === "ticket") {
      expect(t.draft.total).toBe(150000);
      expect(t.draft.ticket.parts[0]?.sku).toBe("ZORBAX-1");
    }
    const cuZ = product({ id: "cuz", sku: "CU-IP12-ZIN", name: "Cảm ứng iPhone 12 Zin", kind: "linh_kien", cost: 350000, price: 800000, qty: 2 });
    const cuC = product({ id: "cuc", sku: "CU-IP12-CLONE", name: "Cảm ứng iPhone 12 clone", kind: "linh_kien", cost: 200000, price: 500000, qty: 2 });
    const imp = run([cuZ, cuC], "Nhập kho 2 cảm ứng iPhone 12, vốn 300k.");
    expect(imp.ok).toBe(false);
    expect(imp.draft).toBeNull();
    expect(imp.answer).toContain("CU-IP12-ZIN");
    expect(imp.answer).toContain("CU-IP12-CLONE");
    const tAmb = run([cuZ, cuC], "Tạo phiếu cho chị Lan, iPhone 12, thay cảm ứng 700k.");
    expect(tAmb.draft?.type).toBe("ticket");
    expect(tAmb.answer + tAmb.warnings.join(" ")).toContain("CU-IP12-ZIN");
    expect(tAmb.answer + tAmb.warnings.join(" ")).toContain("CU-IP12-CLONE");
    if (tAmb.draft?.type === "ticket") {
      expect(tAmb.draft.ticket.parts[0]?.where).toBe("chờ khớp mã kho");
    }
    // Model trần không bị món theo model cướp thành món đó.
    const phoneImp = run([cuZ], "Nhập kho 1 iPhone 12, vốn 5tr, giá bán 6tr.");
    if (phoneImp.draft?.type !== "import") throw new Error(phoneImp.answer);
    expect(phoneImp.draft.existingProductId).toBeNull();
    expect(phoneImp.draft.kind).toBe("may_iphone");
  });

  it("tiền lô: tổng vốn cả lô chia theo SL, không nhân đôi; không chia hết chặn", () => {
    const rung = product({ id: "rz", sku: "RUNG-IP12-ZIN", name: "Rung iPhone 12 Zin bóc máy", kind: "linh_kien", cost: 80000, price: 250000, qty: 2 });
    for (const cmd of [
      "Nhập kho 2 rung iPhone 12, tổng vốn 160k.",
      "Nhập kho 2 rung iPhone 12, tổng tiền vốn 160k.",
      "Nhập kho 2 rung iPhone 12, vốn 160k cả hai.",
      "Nhập kho 2 rung iPhone 12, tổng giá vốn 160k.",
      "Nhập kho 2 rung iPhone 12, 160k cả lô.",
      "Nhập kho 2 rung iPhone 12, vốn 160k tất cả.",
      "Nhập kho 2 rung iPhone 12, tổng nhập 160k.",
    ]) {
      const r = run([rung], cmd);
      expect(r.ok, cmd + " => " + r.answer + r.warnings.join(";")).toBe(true);
      if (r.draft?.type !== "import") throw new Error(cmd + " => " + r.answer);
      expect(r.draft.cost, cmd).toBe(80000);
      expect(r.answer, cmd).toContain("tổng tiền nhập 160.000");
    }
    const three = run([rung], "Nhập kho 3 rung iPhone 12, tổng vốn 240k.");
    if (three.draft?.type !== "import") throw new Error(three.answer);
    expect(three.draft.cost).toBe(80000);
    const bad = run([rung], "Nhập kho 3 rung iPhone 12, tổng vốn 160k.");
    expect(bad.ok).toBe(false);
    expect(bad.warnings.join(" ")).toMatch(/tổng vốn|chia/i);
    // Vốn/món ghi rõ giữ nguyên, không bị tổng suy diễn cướp.
    const perUnit = run([rung], "Nhập kho 2 rung iPhone 12, vốn 80k.");
    if (perUnit.draft?.type !== "import") throw new Error(perUnit.answer);
    expect(perUnit.draft.cost).toBe(80000);
  });
});
