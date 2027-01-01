// Robot AI nội bộ app chính 28/12: câu lệnh đầy đủ trên dataset mẫu
// clone (chỉ test), luật live tiền/nợ/lãi/phiếu/kho/ADMIN-SALES.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  appendRobotMemory,
  appendRobotMemoryEntry,
  appendRobotQuickNote,
  buildRobotCashNote,
  buildRobotLogLine,
  buildRobotStructuredNote,
  buildRobotMemoryEntry,
  buildRobotNotifications,
  buildRobotQuickReport,
  buildRobotTicketBoard,
  detectModel,
  migrateRobotMemoryEntries,
  migrateRobotQuickNotes,
  parseRobotCommand,
  sanitizeRobotMemory,
  shouldBlockRobotDuplicate,
  type RobotContext,
} from "../features/ai-bot/robot-intent";
import type { Product, StoreDataset } from "../shared/money-engine";
import { validateTicketDraft } from "../components/repairs-form-summary";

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
    product({ id: "p_pin13p", sku: "PIN-IP13P-TEST", name: "Pin iPhone 13 Pro", kind: "pin", model: "iPhone 13 Pro", cost: 580000, price: 850000, qty: 2 }),
    product({ id: "p_cl13", sku: "CL-IP13-TEST", name: "Cường lực iPhone 13", kind: "cuong_luc", model: "iPhone 13", cost: 40000, price: 90000, qty: 0 }),
    product({ id: "p_cap", sku: "CAP-TEST", name: "Dây sạc Type-C", kind: "phu_kien", cost: 60000, price: 150000, qty: 10 }),
    product({ id: "p_sim", sku: "SIM-TEST", name: "SIM 4G", kind: "sim", cost: 30000, price: 80000, qty: 0 }),
    product({ id: "p_dv", sku: "DV-TEST", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 0 }),
    product({ id: "p_phone", sku: "DT-IP13-TEST", name: "iPhone 13 128GB", kind: "may_iphone", model: "iPhone 13", imei: "353456789012399", cost: 9000000, price: 11500000, qty: 1 }),
    product({ id: "p_low", sku: "PK-LOW-TEST", name: "Tai nghe test", kind: "phu_kien", cost: 50000, price: 120000, qty: 1 }),
    product({ id: "p_cl_vivo", sku: "CL-VIVOX43-TEST", name: "Cường lực Vivo X43", kind: "cuong_luc", model: "Vivo X43", cost: 40000, price: 90000, qty: 0 }),
    product({ id: "p_cl_oppo", sku: "CL-OPPOX7-TEST", name: "Cường lực Oppo Find X7", kind: "cuong_luc", model: "Oppo Find X7", cost: 40000, price: 90000, qty: 0 }),
    product({ id: "p_cap01", sku: "CAP-01", name: "Phụ kiện mã CAP-01", kind: "phu_kien", cost: 60000, price: 150000, qty: 5 }),
    product({ id: "p_pin13p_real", sku: "PIN-IP13P", name: "Pin mã PIN-IP13P", kind: "pin", model: "iPhone 13 Pro", cost: 580000, price: 850000, qty: 0 }),
  ],
  orders: [],
  tickets: [{
    id: "t1", date: "2026-12-20", createdAt: 1, status: "sua_xong", model: "iPhone 12", imei: "",
    color: "", customerName: "anh Hùng", customerPhone: "0984847573", intake: "Pin chai", note: "",
    partsNote: "", unlockPassword: "", conditionTags: [], accessories: [], parts: [], laborFee: 0,
    costTotal: 0, price: 550000, warrantyMonths: 0, warrantyTest7: false, warrantyUntil: null,
    returnDate: null, paidAt: null, method: "", rev: 1,
  }],
  cash: [],
  botDrafts: [],
  botTicketDrafts: [],
};

const now = new Date();
const period = { year: now.getFullYear(), month: now.getMonth() + 1 };
const admin: RobotContext = { dataset, isAdmin: true, period };
const sales: RobotContext = { dataset, isAdmin: false, period };
const parse = (cmd: string, ctx: RobotContext = admin) => parseRobotCommand(cmd, ctx);

describe("Robot nội bộ — phiếu sửa chữa", () => {
  it("Vivo X43 chuẩn Manus: chờ khớp mã kho, tổng 550k", () => {
    const r = parse("tạo phiếu cho anh Hùng, SĐT: 0984847573, Imei: 948483838448584, máy vivo x43, thay màn hình gốc 250.000 khách 550.000");
    expect(r.intent).toBe("ticket");
    expect(r.draft?.type).toBe("ticket");
    if (r.draft?.type !== "ticket") return;
    expect(r.draft.ticket.customerName).toContain("Hùng");
    expect(r.draft.ticket.customerPhone).toBe("0984847573");
    expect(r.draft.ticket.model).toBe("Vivo X43");
    expect(r.draft.ticket.imei).toBe("948483838448584");
    expect(r.draft.ticket.parts[0].where).toBe("chờ khớp mã kho");
    expect(r.draft.ticket.parts[0].cost).toBe(250000);
    expect(r.draft.ticket.parts[0].sale).toBe(550000);
    expect(r.draft.total).toBe(550000);
  });

  it("không dấu/viết tắt cho kết quả tương đương", () => {
    const r = parse("tao phieu cho a Hung, sdt 0984847573, imei 948483838448584, may vivo x43, thay mh goc 250k khach 550k");
    expect(r.draft?.type).toBe("ticket");
    if (r.draft?.type !== "ticket") return;
    expect(r.draft.ticket.model).toBe("Vivo X43");
    expect(r.draft.total).toBe(550000);
    expect(r.draft.ticket.parts[0].where).toBe("chờ khớp mã kho");
  });

  it("pin iPhone 13 Pro khớp kho thật, giá khách từ kho", () => {
    const r = parse("tạo phiếu anh Ron iPhone 13 Pro thay pin khách 700k công 100k");
    if (r.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(r.draft.ticket.parts[0].where).toBe("trong kho");
    expect(r.draft.ticket.parts[0].sku).toBe("PIN-IP13P-TEST");
    expect(r.draft.ticket.parts[0].sale).toBe(850000);
    expect(r.draft.total).toBe(950000);
  });

  it("pin iPhone 13 không khớp mã = chờ khớp, ghi rõ ngoài kho mới ngoài kho", () => {
    const pending = parse("tạo phiếu iPhone 13 thay pin khách 650k");
    if (pending.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(pending.draft.ticket.parts[0].where).toBe("chờ khớp mã kho");
    const outside = parse("tạo phiếu iPhone 13 thay pin ngoài kho gốc 400k khách 650k");
    if (outside.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(outside.draft.ticket.parts[0].where).toBe("ngoài kho");
  });

  it("model mở rộng Huawei/Pixel/Samsung Ultra + BH/bao test/màu/tình trạng/trả trước/giảm", () => {
    expect(parse("tạo phiếu Huawei Mate 50 Pro thay mic khách 300k").draft?.type).toBe("ticket");
    const r = parse("tạo phiếu chị Lan Google Pixel 8 Pro màu trắng trầy nhẹ thay loa gốc 200k khách 500k công 100k giảm 50k trả trước 200k BH 3 tháng bao test 7 ngày hẹn 30/12 phụ kiện đi kèm ốp lưng passcode 1234");
    if (r.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(r.draft.ticket.model).toBe("Google Pixel 8 Pro");
    expect(r.draft.ticket.color).toContain("trắng");
    expect(r.draft.ticket.condition).toContain("Trầy nhẹ");
    expect(r.draft.ticket.warrantyMonths).toBe(3);
    expect(r.draft.ticket.warrantyTest7).toBe(true);
    expect(r.draft.ticket.paidBefore).toBe(200000);
    expect(r.draft.total).toBe(550000);
    expect(r.draft.remaining).toBe(350000);
    expect(r.draft.ticket.accessories.join(" ")).toContain("ốp");
    expect(r.answer).toContain("còn lại dự kiến");
    expect(r.answer).not.toContain("còn nợ");
  });

  it("thiếu model/lỗi/giá, IMEI ngắn, thu vượt tổng đều cảnh báo giữ nháp", () => {
    expect(parse("tạo phiếu thay pin").ok).toBe(false);
    expect(parse("tạo phiếu iPhone 13").warnings.join(" ")).toMatch(/lỗi|linh kiện/i);
    expect(parse("tạo phiếu iPhone 13 thay màn hình").warnings.join(" ")).toContain("chưa có giá");
    expect(parse("tạo phiếu iPhone 13 imei 12345 thay pin khách 650k").warnings.join(" ")).toContain("IMEI không đủ 15");
    expect(parse("tạo phiếu iPhone 13 thay màn hình khách 500k trả trước 900k").ok).toBe(false);
  });
});

describe("Robot nội bộ — bán hàng", () => {
  it("bán nhiều phụ kiện 1 lệnh vào giỏ nháp, thu đủ không nợ", () => {
    const r = parse("bán dây sạc và cường lực iPhone 13");
    expect(r.intent).toBe("sale-accessory");
    expect(r.ok).toBe(true);
    if (r.draft?.type !== "sale-accessory") throw new Error("không phải nháp bán");
    expect(r.draft.items).toHaveLength(2);
    expect(r.draft.total).toBe(240000);
    expect(r.answer).toContain("thu đủ 100%");
    expect(r.answer).toContain("không công nợ");
  });

  it("bán SIM/dịch vụ vệ sinh, không tìm thấy thì không nạp giỏ", () => {
    expect(parse("bán sim").ok).toBe(true);
    expect(parse("bán dịch vụ vệ sinh máy").ok).toBe(true);
    const miss = parse("bán cường lực iPhone 15 Pro Max");
    expect(miss.ok).toBe(false);
    expect(miss.warnings.join(" ")).toContain("không tự nạp giỏ");
  });

  it("bán điện thoại trong kho được nợ + hẹn, ghi nợ thiếu tên/SĐT bị chặn", () => {
    const r = parse("bán điện thoại iPhone 13 cho anh Hùng sdt 0984847573 trả trước 5tr hẹn 30/12");
    expect(r.intent).toBe("sale-phone");
    expect(r.ok).toBe(true);
    if (r.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(r.draft.productId).toBe("p_phone");
    expect(r.draft.debt).toBe(6500000);
    expect(parse("bán điện thoại iPhone 13 trả trước 5tr").ok).toBe(false);
    expect(parse("bán điện thoại iPhone 13 trả trước 5tr").warnings.join(" ")).toContain("bắt buộc tên hoặc SĐT");
    expect(parse("bán điện thoại Samsung S23 Ultra").ok).toBe(false);
  });
});

describe("Robot nội bộ — nhập kho + thu/chi nháp", () => {
  it("nhập điện thoại/linh kiện/phụ kiện là nháp, thiếu vốn bị chặn, dịch vụ vào Bản nháp kho không cộng tồn", () => {
    const phone = parse("nhập điện thoại iPhone 13 imei 353456789012388 vốn 9tr giá bán 11tr5");
    expect(phone.intent).toBe("import");
    expect(phone.ok).toBe(true);
    expect(parse("nhập linh kiện màn hình iPhone 13 mã LK-MAN13 vốn 1tr2").ok).toBe(true);
    expect(parse("nhập phụ kiện dây sạc mã CAP-TEST số lượng 10 vốn 60k").draft?.type).toBe("import");
    expect(parse("nhập phụ kiện dây sạc").ok).toBe(false);
    // Vòng 2 checker §4.4: dịch vụ nhập qua Bản nháp kho như
    // Excel/form, giá gốc 0 hợp lệ, không cộng tồn, không chữ cũ
    // "giỏ nhập kho hữu hình".
    const svc = parse("nhập dịch vụ vệ sinh máy vốn 50k");
    expect(svc.ok).toBe(true);
    expect(svc.draft?.type).toBe("import");
    expect(svc.warnings.join(" ")).toContain("Bản nháp kho");
    expect(svc.warnings.join(" ")).toContain("không cộng tồn");
    expect(svc.warnings.join(" ")).not.toContain("giỏ nhập kho");
    expect(parse("nhập phụ kiện dây sạc vốn 60k", sales).ok).toBe(false);
  });

  it("thu/chi chỉ nháp điền modal Sổ quỹ, SALES bị chặn", () => {
    const chi = parse("chi điện nước 200k tiền mặt");
    expect(chi.intent).toBe("cash-draft");
    if (chi.draft?.type !== "cash") throw new Error("không phải nháp chi");
    expect(chi.draft).toMatchObject({ kind: "chi", amount: 200000, category: "operating", method: "tien_mat" });
    expect(chi.answer).toContain("chưa ghi Sổ quỹ");
    expect(parse("ghi thu 500k chuyển khoản").ok).toBe(true);
    expect(parse("chi điện nước 200k", sales).ok).toBe(false);
  });
});

describe("Robot nội bộ — hỏi đáp + điều hướng + an toàn", () => {
  it("hỏi giá/tồn/công nợ/doanh thu/tiến độ/báo cáo/Sổ quỹ từ dữ liệu thật", () => {
    expect(parse("hỏi giá cường lực iPhone 13").answer).toContain("90.000đ");
    expect(parse("tồn pin iPhone 13 Pro còn bao nhiêu").answer).toContain("còn 2");
    expect(parse("công nợ").answer).toContain("Công nợ điện thoại + phiếu");
    expect(parse("doanh thu và tiền đã thu thật").answer).toContain("đã thu theo tháng làm việc");
    expect(parse("tiến độ phiếu sdt 0984847573").answer).toContain("Đã sửa xong");
    expect(parse("báo cáo sổ quỹ").intent).toBe("query-report");
    expect(parse("sắp hết hàng").answer).toContain("Tai nghe test còn 1");
    expect(parse("bao nhiêu máy đang sửa").answer).toContain("Phiếu đang mở 1/1");
  });

  it("SALES không vốn/lời/doanh thu, vẫn hỏi giá khách/tồn", () => {
    const price = parse("hỏi giá pin iPhone 13 Pro", sales);
    expect(price.answer).toContain("850.000đ");
    expect(price.answer).not.toContain("580.000đ");
    expect(price.answer).not.toContain("giá gốc");
    expect(parse("doanh thu", sales).ok).toBe(false);
    expect(parse("báo cáo sổ quỹ", sales).ok).toBe(false);
    expect(buildRobotQuickReport(sales)).not.toContain("lãi");
    expect(buildRobotQuickReport(admin)).toContain("lời ròng");
  });

  it("điều hướng đủ màn, SALES chặn màn ADMIN", () => {
    expect(parse("mở Tổng quan").navigate?.route).toBe("/(tabs)");
    expect(parse("mở Sửa chữa").navigate?.route).toBe("/(tabs)/repairs");
    expect(parse("mở Đơn hàng").navigate?.route).toBe("/(tabs)/orders");
    expect(parse("mở Kho hàng").navigate?.route).toBe("/(tabs)/inventory");
    expect(parse("mở Bán nhanh").navigate?.route).toBe("/(tabs)/sales");
    expect(parse("mở Khách hàng").navigate?.route).toBe("/(tabs)/customers");
    expect(parse("mở Sổ quỹ").navigate?.route).toBe("/(tabs)/cashbook");
    expect(parse("mở Sao lưu").navigate?.route).toBe("/(tabs)/backup");
    expect(parse("mở Kho hàng", sales).ok).toBe(false);
  });

  it("câu vô nghĩa/giá âm không tạo nghiệp vụ; preview thuần không đổi dataset", () => {
    const before = JSON.stringify(dataset);
    expect(parse("hôm nay trời đẹp quá").intent).toBe("unknown");
    expect(parse("bán dây sạc giá -50k").ok).toBe(false);
    parse("tạo phiếu iPhone 13 Pro thay pin");
    parse("bán dây sạc và cường lực iPhone 13");
    expect(JSON.stringify(dataset)).toBe(before);
  });

  it("thông báo + bảng phiếu từ dữ liệu thật, chờ lấy máy chưa phải nợ", () => {
    const notes = buildRobotNotifications(admin);
    expect(notes.some((n) => n.sub.includes("chờ khách lấy máy"))).toBe(true);
    expect(notes.some((n) => n.kind === "low-stock")).toBe(true);
    const board = buildRobotTicketBoard(admin);
    expect(board[0]).toMatchObject({ customerName: "anh Hùng", status: "Đã sửa xong", remainingLabel: "Còn lại dự kiến" });
  });
});

describe("Robot nội bộ — bộ nhớ không giới hạn, ẩn nhạy cảm", () => {
  it("không cap số lượng trong code, không lưu passcode/SĐT/IMEI/tiền", () => {
    const cmd = "tạo phiếu anh Hùng sdt 0984847573 imei 948483838448584 passcode 1234 thay màn hình khách 550k";
    let list = appendRobotMemoryEntry([], buildRobotMemoryEntry(parse(cmd), cmd));
    expect(list[0].text).not.toContain("0984847573");
    expect(list[0].text).not.toContain("948483838448584");
    expect(list[0].text).not.toContain("1234");
    expect(list[0].text).not.toContain("550k");
    expect(list[0].text).not.toContain("Hùng");
    for (let i = 0; i < 500; i++) list = appendRobotMemoryEntry(list, buildRobotMemoryEntry(parse("bán cường lực"), "bán cường lực"));
    expect(list.length).toBe(501);
    expect(sanitizeRobotMemory("chi điện nước 200.000đ")).not.toContain("200.000");
    const src = read("features/ai-bot/robot-intent.ts");
    expect(src).not.toMatch(/\.slice\(0,\s*12\)/);
    expect(src).not.toContain("PIN-IP13P',");
  });

  it("UI Robot gắn app chính, không native module mới, không Sheets, không dữ liệu mẫu Manus", () => {
    const layout = read("app/(tabs)/_layout.tsx");
    const ui = read("components/robot-internal.tsx");
    const intent = read("features/ai-bot/robot-intent.ts");
    expect(layout).toContain("<RobotInternal />");
    expect(ui).toContain('testID="robot-internal-open"');
    expect(ui).toContain('testID="robot-command-input"');
    expect(ui).toContain("130");
    expect(ui + intent).not.toMatch(/expo-speech|expo-av|react-native-voice|google.*sheets|GOOGLE_SHEETS/i);
    expect(intent).not.toContain("CAP-TC20");
    expect(intent).not.toContain("0901234567");
    // Đường xác nhận sẵn có: giỏ/form phiếu/form Kho/modal Sổ quỹ
    expect(read("app/(tabs)/sales.tsx")).toContain("takeRobotPendingAction");
    expect(read("app/(tabs)/repairs.tsx")).toContain("Chờ khớp mã kho");
    expect(read("app/(tabs)/inventory.tsx")).toContain("takeRobotPendingAction");
    expect(read("app/(tabs)/cashbook.tsx")).toContain("takeRobotPendingAction");
  });
});

describe("Robot NO-GO checker 28/12 — hồi quy", () => {
  it("sanitize ẩn tiền số trần >=5 chữ số mọi ngữ cảnh, giữ số ngắn/model/năm", () => {
    for (const raw of [
      "thay màn hình khách 550000",
      "giá bán 11500000 còn nợ 6500000",
      "chi điện nước 200000 tiền mặt",
      "ghi nhanh: thu 1500000 chuyển khoản",
      "tổng 550 000",
      "khách 550000 đồng",
      "mã ghi 12345",
      "Nháp bán iPhone 13 11500000, thu trước 5000000",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/\d{5,}/);
      expect(clean, raw).not.toContain("550000");
    }
    expect(sanitizeRobotMemory("khách 550000 còn nợ 6500000 hẹn mai")).toBe("công nợ · hẹn ngày mai");
    expect(sanitizeRobotMemory("iPhone 13 BH 3 tháng năm 2026 số lượng 10")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("iPhone 13 BH 3 tháng năm 2026 số lượng 10")).not.toContain("2026");
    const list = appendRobotQuickNote([], "bán máy khách 11500000 trả trước 5000000");
    expect(list[0].text).not.toMatch(/\d{5,}/);
  });

  it("route bán có chữ nợ vẫn là bán, không rơi sang hỏi công nợ", () => {
    const phone = parse("bán điện thoại iPhone 13 cho anh Hùng sdt 0984847573 trả trước 5tr còn nợ 6500000 hẹn 30/12");
    expect(phone.intent).toBe("sale-phone");
    expect(phone.ok).toBe(true);
    const acc = parse("bán dây sạc cho khách nợ 100k");
    expect(acc.intent).toBe("sale-accessory");
    expect(acc.warnings.join(" ")).toContain("không ghi nợ");
    expect(parse("công nợ").intent).toBe("query-debt");
    expect(parse("khách còn nợ bao nhiêu").intent).toBe("query-debt");
  });

  it("UI: ẩn robot khi sheet/modal ngoài mở + phân trang lịch sử, lưu vẫn không giới hạn", () => {
    const ui = read("components/robot-internal.tsx");
    expect(ui).toContain("aria-modal");
    expect(ui).toContain("sheetOpen");
    expect(ui).toContain("robot-history-more");
    expect(ui).toMatch(/history\.slice\(0, historyVisible\)/);
    // Nạp bộ nhớ cũ từ storage migrate sang cấu trúc (không giữ nguyên văn)
    expect(ui).toContain("migrateRobotMemoryEntries");
  });
});

describe("Robot sanitize checker vòng 2 — hồi quy", () => {
  it("ẩn tiền cách nhóm sau máy/model/iphone, giữ model+dung lượng thật", () => {
    for (const raw of [
      "giá máy 550 000",
      "bán máy 1 150 000",
      "giá iPhone 550 000",
      "bán iPhone 1 150 000 cho khách",
      "model 550 000",
      "máy 550 000 còn nợ 650 000",
      "giá máy 550 000đ",
      "iphone 11 500 000",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/\d{1,3}(?: \d{3})+/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    }
    // Model + dung lượng thật không phải tiền
    expect(sanitizeRobotMemory("iPhone 13 128GB")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("iPhone 13 256")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("Pixel 8 128")).toContain("Google Pixel 8");
    // Model rồi tới giá cách nhóm: giữ model, ẩn giá
    const mixed = sanitizeRobotMemory("iPhone 13 550 000");
    expect(mixed).toContain("iPhone 13");
    expect(mixed).not.toContain("550");
    const mixed2 = sanitizeRobotMemory("bán iPhone 13 256 giá 550 000");
    expect(mixed2).toContain("iPhone 13");
    expect(mixed2).not.toContain("550 000");
  });

  it("ẩn pin 4-6 số passcode, không nhầm pin linh kiện/dung lượng", () => {
    for (const raw of [
      "pin 1234",
      "pin: 123456",
      "mã pin 0000 của khách",
      "pin máy 1234",
      "passcode 12345",
      "mật khẩu 1234",
      "khách để pin 9876 thay màn",
      "pin là 4321",
      "ma pin 1357",
      "pin mở máy 1357",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/\d{4,6}/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    }
    // Pin linh kiện: model/dung lượng/sức khỏe pin giữ nguyên
    expect(sanitizeRobotMemory("thay pin iPhone 13")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("pin 13 Pro Max")).toContain("13 Pro Max");
    expect(sanitizeRobotMemory("dung lượng pin 3279 mAh")).not.toContain("3279");
    expect(sanitizeRobotMemory("pin 5000mAh")).not.toContain("5000");
    expect(sanitizeRobotMemory("pin còn 85% chai nhẹ")).not.toContain("85%");
    // Thay pin kèm giá: giữ việc, ẩn giá
    const part = sanitizeRobotMemory("thay pin giá 550 000");
    expect(part).toContain("pin");
    expect(part).not.toContain("550");
  });

  it("ẩn tiền 4 số trong ngữ cảnh giá/thu/chi, giữ năm/số lượng/model", () => {
    for (const raw of [
      "giá 8500",
      "giá bán 8500",
      "giá gốc 4000 giá khách 8500",
      "thu 5000",
      "thu thêm 5000 tiền mặt",
      "đã thu 5000 còn nợ 3500",
      "chi 2000",
      "chi phí 2000",
      "chi tiền điện 2000",
      "bán máy 8500",
      "trả trước 5000 cọc 1000",
      "tổng 8500 giảm giá 1000",
      "tiền công 3000 vốn 4000 lời 1500",
      "gia ban 8500 thu 5000 chi 2000",
      "giá: 8500đ",
      "8500 đồng",
      "còn lại 3500",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/\b\d{4}\b/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    }
    expect(sanitizeRobotMemory("iPhone 13 BH 3 tháng năm 2026")).not.toContain("2026");
    expect(sanitizeRobotMemory("thu hồi máy năm 2026")).not.toContain("2026");
    expect(sanitizeRobotMemory("số lượng 1000 cái")).not.toContain("1000");
    expect(sanitizeRobotMemory("nhắc BH iPhone 13 đến 30/12/2026")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("pin\u200b1234")).toBe("ghi nhanh");
    // Sửa tận gốc vòng 4: số trần 4 chữ số không ngữ cảnh an toàn cũng ẩn
    expect(sanitizeRobotMemory("mã ghi 1234")).not.toContain("1234");
  });
});

describe("Robot sanitize checker vòng 3 — hồi quy", () => {
  it("ẩn passcode có chữ chen giữa nhãn và mã, giữ pin linh kiện/model/dung lượng", () => {
    for (const raw of [
      "pin của khách 1234",
      "pin khách 1234",
      "pin điện thoại 1234",
      "pin khóa màn hình 1234",
      "mật khẩu máy 1234",
      "passcode là 1234",
      "mã mở máy là 1234",
      "pin cua khach 1357",
      "pin khach 1357",
      "pin dien thoai 1357",
      "pin khoa man hinh 1357",
      "mat khau may 1357",
      "passcode la 1357",
      "ma mo may la 1357",
      "mật khẩu của khách là 2468",
      "mật khẩu khóa màn hình 2468",
      "mã pin của khách 2468",
      "pin của máy là 2468",
      "pin của khách hàng là 123456",
      "mật khẩu điện thoại của khách 1234",
      "passcode: là 1234",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/\d{4,6}/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    }
    // Pin linh kiện / model / dung lượng / sức khỏe pin vẫn giữ nguyên
    expect(sanitizeRobotMemory("thay pin iPhone 13")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("pin 13 Pro Max")).toContain("13 Pro Max");
    expect(sanitizeRobotMemory("pin của iPhone 13 chai nhẹ")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("dung lượng pin 3279 mAh")).not.toContain("3279");
    expect(sanitizeRobotMemory("pin điện thoại 5000mAh")).not.toContain("5000");
    expect(sanitizeRobotMemory("pin máy 3279 mAh")).not.toContain("3279");
    expect(sanitizeRobotMemory("pin còn 85% chai nhẹ")).not.toContain("85%");
  });

  it("ẩn tiền cách nhóm 2 khoảng trắng/NBSP/thin space, giữ model+dung lượng", () => {
    for (const raw of [
      "giá máy 550  000",
      "bán máy 1  150  000",
      "giá máy 550\u00A0000",
      "bán máy 1\u00A0150\u00A0000 cho khách",
      "giá máy 550\u2009000",
      "bán máy 1\u2009150\u2009000 cho khách",
      "tổng 550 \u00A0 000đ",
      "iPhone 13  550  000",
      "iPhone 13\u00A0550\u00A0000",
      "giá máy 550\u202F000",
      "giá máy 550\u2007000",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, JSON.stringify(raw)).not.toContain("550");
      expect(clean, JSON.stringify(raw)).not.toContain("150");
      expect(clean, JSON.stringify(raw)).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    }
    expect(sanitizeRobotMemory("iPhone 13  256")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("iPhone 13\u00A0256")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("Pixel 8\u2009128")).toContain("Google Pixel 8");
    const mixed = sanitizeRobotMemory("bán iPhone 13\u00A0256 giá 550\u00A0000");
    expect(mixed).toContain("iPhone 13");
    expect(mixed).not.toContain("550");
  });

  it("ẩn tiền 4 số có chữ chen dài, giữ năm/số lượng/dung lượng", () => {
    for (const raw of [
      "giá bán cho khách quen hôm nay là 8500",
      "thu tiền của khách trả đợt này là 5000",
      "chi tiền điện nước tháng này hết 2000",
      "tổng tiền sửa máy cho khách hôm nay là 8500",
      "giá thay màn hình cho anh Hùng hôm nay là 8500",
      "bán máy cho khách quen trả trước đợt đầu 5000",
      "gia ban cho khach quen hom nay la 8500",
      "giá thay màn hình zin cho máy của anh Hùng khách quen hôm nay là 8500",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/\b\d{4}\b/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    }
    expect(sanitizeRobotMemory("thu hồi máy của khách trong năm 2026")).not.toContain("2026");
    expect(sanitizeRobotMemory("bán máy bảo hành đến năm 2027")).not.toContain("2027");
    expect(sanitizeRobotMemory("tổng số lượng máy trong kho 1000 cái")).not.toContain("1000");
    expect(sanitizeRobotMemory("giá pin dung lượng 3279 mAh")).not.toContain("3279");
    expect(sanitizeRobotMemory("iPhone 13 BH 3 tháng năm 2026")).not.toContain("2026");
  });
});

describe("Robot sanitize checker vòng 4 — sửa tận gốc cấu trúc", () => {
  const Z = "\u200b"; // ZWSP
  const B = "\uFEFF"; // BOM
  const stripInvis = (s: string) => s.replace(/[\u200b-\u200d\uFEFF\u2060\u00ad]/g, "");

  it("bộ nhớ lệnh chỉ lưu intent + thực thể cấu trúc, không nguyên văn/tên/SĐT/IMEI/passcode/tiền/ghi chú", () => {
    const cmd = "tạo phiếu cho anh Hùng, SĐT: 0984847573, Imei: 948483838448584, máy vivo x43, thay màn hình gốc 250.000 khách 550.000 passcode 1234 ghi chú bí mật xyz";
    const entry = buildRobotMemoryEntry(parse(cmd), cmd);
    expect(entry.intent).toBe("ticket");
    expect(entry.text).toBe("tạo phiếu Vivo X43 thay màn hình");
    expect(entry.entities).toContain("Vivo X43");
    for (const secret of ["Hùng", "0984847573", "948483838448584", "1234", "250", "550", "bí mật", "xyz"]) {
      expect(entry.text, secret).not.toContain(secret);
      expect(JSON.stringify({ ...entry, at: 0 }), secret).not.toContain(secret);
    }
    // Gợi ý dùng lại được: bấm lịch sử nạp mẫu cấu trúc, parser nhận lại đúng intent/model
    const reuse = parse(entry.text);
    expect(reuse.intent).toBe("ticket");
    if (reuse.draft?.type !== "ticket") throw new Error("mẫu gợi ý không ra nháp phiếu");
    expect(reuse.draft.ticket.model).toBe("Vivo X43");
  });

  it("bộ nhớ bán/thu-chi/hỏi/unknown đều cấu trúc, nhật ký không chứa đáp án tiền/tên", () => {
    const saleCmd = "bán dây sạc cho anh Hùng sdt 0984847573 giá 150k";
    const sale = buildRobotMemoryEntry(parse(saleCmd), saleCmd);
    expect(sale.intent).toBe("sale-accessory");
    expect(sale.text).toContain("Dây sạc Type-C");
    expect(JSON.stringify(sale)).not.toContain("Hùng");
    expect(JSON.stringify(sale)).not.toContain("0984847573");
    expect(parse(sale.text).intent).toBe("sale-accessory");

    const phoneCmd = "bán điện thoại iPhone 13 cho anh Hùng sdt 0984847573 trả trước 5tr còn nợ 6500000";
    const phone = buildRobotMemoryEntry(parse(phoneCmd), phoneCmd);
    expect(phone.text).toBe("bán điện thoại iPhone 13");
    expect(JSON.stringify(phone)).not.toMatch(/Hùng|0984847573|6500000|5tr/);

    const cashCmd = "chi điện nước 200k tiền mặt ghi chú bí mật";
    const cash = buildRobotMemoryEntry(parse(cashCmd), cashCmd);
    expect(cash.intent).toBe("cash-draft");
    expect(cash.text).not.toMatch(/200|bí mật/);
    expect(parse(cash.text).intent).toBe("cash-draft");

    const debtCmd = "công nợ của anh Hùng sdt 0984847573";
    const debt = buildRobotMemoryEntry(parse(debtCmd), debtCmd);
    expect(debt.text).toBe("công nợ");
    const log = buildRobotLogLine(parse(debtCmd), debtCmd);
    expect(log).not.toMatch(/Hùng|0984847573|\d{4,}/);

    const unknownCmd = `hôm nay trời đẹp passcode${Z}1234 khách 550${Z}000 bí mật xyz`;
    const unknown = buildRobotMemoryEntry(parse(unknownCmd), unknownCmd);
    expect(JSON.stringify(unknown)).not.toMatch(/1234|550|bí mật|xyz|trời đẹp/);
  });

  it("lệnh chen ZWSP/BOM vẫn nhận diện + bộ nhớ sạch; bộ nhớ cũ nguyên văn được migrate sang cấu trúc", () => {
    const cmd = `tạo phiếu iPhone 13 thay pin pin${Z}1234 khách 550${Z}000 sdt 0984${Z}847573`;
    const r = parse(cmd);
    expect(r.intent).toBe("ticket");
    const entry = buildRobotMemoryEntry(r, cmd);
    expect(stripInvis(JSON.stringify(entry))).not.toMatch(/1234|550|0984/);
    expect(entry.text).toContain("iPhone 13");

    const old = Array.from({ length: 100 }, (_, i) => ({
      text: i === 0
        ? `thay màn hình khách 550000 còn nợ 6500000 pin${Z}1234 sdt 0984847573 ghi chú bí mật`
        : `lệnh số ${i} bán cường lực khách 550${Z}000`,
      at: i,
    }));
    const migrated = migrateRobotMemoryEntries(old);
    expect(migrated).toHaveLength(100); // không giới hạn, không cắt khi migrate
    expect(stripInvis(JSON.stringify(migrated))).not.toMatch(/550|6500000|1234|0984847573|bí mật/);
    expect(migrated[0].text).toContain("màn hình");
    expect(migrated[1].text).toContain("cường lực");
  });

  it("bộ nhớ cấu trúc + ghi nhanh không giới hạn số lượng (501 mục)", () => {
    let list = appendRobotMemoryEntry([], buildRobotMemoryEntry(parse("bán cường lực"), "bán cường lực"));
    for (let i = 0; i < 500; i++) {
      list = appendRobotMemoryEntry(list, buildRobotMemoryEntry(parse("bán cường lực iPhone 13"), "bán cường lực iPhone 13"));
    }
    expect(list).toHaveLength(501);
    let notes = appendRobotQuickNote([], "nhắc khách mai lấy máy");
    for (let i = 0; i < 500; i++) notes = appendRobotQuickNote(notes, `ghi nhanh số ${i}`);
    expect(notes).toHaveLength(501);
  });

  it("ghi nhanh sanitize mạnh: ZWSP/BOM/vnđ/₫/fullwidth/cách từng chữ/chen dài đều không lọt", () => {
    const longChen = "của vị khách thân quen hay ghé tiệm mỗi tuần để kiểm tra máy và xem thêm đồ kèm theo trong hôm nay nữa rồi mới chốt lại cuối cùng là";
    for (const raw of [
      `pin${Z}1234`, `p${Z}in 1234`, `${B}pin 1234`, `pin${B}1234`, `pin 1${Z}234`,
      `giá${Z}8500`, `gi${Z}á 8500`, `giá 85${Z}00`,
      "8500vnđ", "8500 vnđ", `8500${Z}vnđ`, "8500vnd", "8500₫", "8500 ₫", "8 500 vnđ",
      "chi 2000vnđ", "thu 5000 vnđ", "còn nợ 6500vnđ", "giá 850vnđ",
      `5${Z}50000`, `550${Z}000`, `0${Z}984847573`, `0984${Z}847573`, `94848${Z}3838448584`,
      `mật khẩu${Z}của khách là 1234`, `passcode${Z}123456`,
      "khách 5 5 0 0 0 0", "sdt 0 9 8 4 8 4 7 5 7 3", "giá ８５００", "tiền ５５００００",
      `pin ${longChen} 1234`, `giá ${longChen} 8500`, `mật khẩu ${longChen} 1234`,
      `mật khẩu ${longChen} Abc123xyz`,
      "sdt 0984.847.573", "sdt 0984-847-573", "imei 94848 38384 48584",
      "giá 1tr5", "khách năm trăm nghìn", "thu tám triệu đồng",
      "khách 550_000", "khách 550'000", "khách 550/000", "pin 1.2.3.4", "pin Abc123",
      "mật khẩu là Abc@123", "giá 850", "thu 500",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(stripInvis(clean), JSON.stringify(raw)).not.toMatch(/\d{4,}/);
      expect(stripInvis(clean), JSON.stringify(raw)).not.toMatch(/1234|8500|550|0984|Abc123/);
      const note = appendRobotQuickNote([], raw);
      expect(stripInvis(note[0].text), JSON.stringify(raw)).not.toMatch(/\d{4,}/);
    }
    // Ghi nhanh vẫn giữ việc/model/năm/dung lượng không nhạy cảm
    expect(sanitizeRobotMemory("nhắc khách mai lấy máy iPhone 13")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("BH đến năm 2026")).not.toContain("2026");
    expect(sanitizeRobotMemory("pin 5000mAh")).not.toContain("5000");
    expect(sanitizeRobotMemory("số lượng 1000 cái")).not.toContain("1000");
    expect(sanitizeRobotMemory("nhắc BH iPhone 13 đến 30/12/2026")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("pin\u200b1234")).toBe("ghi nhanh");
  });

  it("UI: lịch sử/nhật ký dùng cấu trúc, ghi nhanh sanitize mạnh, nạp cũ migrate (không sanitize nguyên văn lịch sử)", () => {
    const ui = read("components/robot-internal.tsx");
    expect(ui).toContain("buildRobotMemoryEntry");
    expect(ui).toContain("appendRobotMemoryEntry");
    expect(ui).toContain("buildRobotLogLine");
    expect(ui).toContain("migrateRobotMemoryEntries");
    expect(ui).toContain("appendRobotQuickNote");
    expect(ui).not.toContain("appendRobotMemory(history");
    expect(ui).not.toMatch(/sanitizeRobotMemory\(`\$\{command\}/);
    expect(ui).not.toContain("appendRobotMemory(");
    expect(ui).toMatch(/migrateRobotMemoryEntries\(oldMem, dataset\)/);
  });
});

describe("Robot checker cuối 28/12 — hồi quy FULL", () => {
  it("(1) model chỉ whitelist hãng+model, không text tự do sau model:, entity bỏ cụm số", () => {
    expect(detectModel("model: khách Nguyễn Văn Bí Mật passcode abc123")).toBe("");
    expect(detectModel("model: 550 000")).toBe("");
    expect(detectModel("model: Vivo X43 khách Nguyễn thay màn hình")).toBe("Vivo X43");
    expect(detectModel("Vivo khách Nguyễn Văn A")).toBe("");
    expect(detectModel("model: Galaxy S23 Ultra khách Nguyễn")).toBe("Samsung Galaxy S23 Ultra");
    expect(detectModel("Oppo Find X7 thay màn hình")).toBe("Oppo Find X7");
    expect(detectModel("Huawei Mate 50 Pro")).toBe("Huawei Mate 50 Pro");
    expect(detectModel("model: UnknownBrand X1 khách Nguyễn")).toBe("");
    expect(detectModel("Xiaomi Redmi Note 13 Pro")).toBe("Redmi Note 13 Pro");
    expect(detectModel("Asus Zenfone 10")).toBe("Asus Zenfone 10");
    expect(detectModel("Samsung Z Fold 5")).toBe("Samsung Galaxy Z Fold 5");
    const r = parse("tạo phiếu model: khách Nguyễn Văn Bí Mật passcode abc123 thay màn hình khách 550k");
    if (r.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(r.draft.ticket.model).toBe("");
    expect(r.ok).toBe(false);
    expect(r.draft.ticket.parts[0].name).toBe("Màn hình");
    expect(JSON.stringify({ ...buildRobotMemoryEntry(r, "model: 550 000"), at: 0 })).not.toContain("550");
    const r2 = parse("tạo phiếu model: 550 000 thay màn hình khách 550k");
    if (r2.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(r2.draft.ticket.model).toBe("");
    // at: cố định để không phụ thuộc timestamp (Date.now có thể chứa "000"/"550").
    expect(JSON.stringify({ ...buildRobotMemoryEntry(r2, ""), at: 0 })).not.toMatch(/550|000/);
  });

  it("(1) migrate/append dựng lại template, không tin intent/text/entities cũ", () => {
    const poison = {
      text: "khách Nguyễn passcode abc123 giá 550 000 bí mật xyz",
      at: 7, intent: "ticket" as const, entities: ["550 000", "Nguyễn Văn Bí", "abc123"],
    };
    for (const entry of [migrateRobotMemoryEntries([poison])[0], appendRobotMemoryEntry([], poison)[0]]) {
      expect(JSON.stringify(entry)).not.toMatch(/Nguyễn|abc123|550|bí mật|xyz/);
      expect(entry.intent).not.toBe("ticket");
    }
    // Template hợp lệ vẫn dựng lại đúng intent/model/món từ nội dung
    const good = appendRobotMemoryEntry([], {
      text: "tạo phiếu Vivo X43 thay màn hình", at: 8, intent: "unknown" as const, entities: ["550 000"],
    })[0];
    expect(good).toMatchObject({ intent: "ticket", text: "tạo phiếu Vivo X43 thay màn hình" });
    expect(good.entities).toContain("Vivo X43");
    expect(JSON.stringify(good)).not.toContain("550");
    const cash = migrateRobotMemoryEntries([{ text: "ghi chi chi phí vận hành", at: 9, intent: "ticket" as const }])[0];
    expect(cash.intent).toBe("cash-draft");
    expect(cash.text).toContain("chi phí vận hành");
    const nav = appendRobotMemoryEntry([], { text: "mở Sổ quỹ", at: 10, intent: "ticket" as const })[0];
    expect(nav).toMatchObject({ intent: "navigate", text: "mở Sổ quỹ" });
  });

  it("(2) ghi nhanh sanitize passcode cách cặp/từng chữ, tiền nghìn/chữ/nhóm 2/dấu : – |, số Ả Rập", () => {
    for (const raw of [
      "pin 12 34", "pin 1 2 3 4", "mật khẩu 12 34 56", "passcode ab cd 12",
      "pin a b c 1 2 3", "pin 12-34", "pin 12.34", "mật khẩu Ab1 Cd2", "pin 12:34",
      "giá 550 nghìn", "550 nghìn", "giá năm trăm năm mươi nghìn",
      "năm trăm năm mươi nghìn đồng", "thu hai triệu năm trăm nghìn",
      "ba trăm ngàn", "hai mươi nghìn", "mười lăm nghìn", "hai mươi lăm nghìn",
      "một triệu năm trăm", "năm trăm rưỡi", "giá 550 ngàn đồng",
      "giá 55 00 00", "giá 5 50 000", "giá 550 00", "giá 55 0000",
      "giá 550:000", "giá 550–000", "giá 550|000", "giá 550 : 000",
      "thu 200:000", "chi 200–000", "nợ 65|00|000",
      "giá ٥٥٠٠٠٠", "pin ١٢٣٤", "sdt ٠٩٨٤٨٤٧٥٧٣", "giá ٥٥٠k", "thu ٥٠٠ nghìn",
      "pin ۱۲۳۴", "giá ۵۵۰۰۰۰",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/12 34|34 56|ab cd|a b c|Ab1|Cd2|550|năm trăm|ba trăm|hai mươi|mười lăm|một triệu|55 00|5 50|200|65\|00|٥|١|٩|۱۲|۵۵۰/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]/);
      const note = appendRobotQuickNote([], raw);
      expect(note[0].text, raw).toBe(clean);
    }
    // Không phá việc/model/dung lượng/năm hợp lệ
    expect(sanitizeRobotMemory("thay pin iPhone 13")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("pin 13 Pro Max")).toContain("13 Pro Max");
    expect(sanitizeRobotMemory("pin 5000mAh BH năm 2026")).not.toContain("5000");
    expect(sanitizeRobotMemory("pin 5000mAh BH năm 2026")).not.toContain("2026");
    expect(sanitizeRobotMemory("hẹn 12:30 lấy máy")).toContain("12:30");
    expect(sanitizeRobotMemory("pin 12 34 giá năm trăm nghìn")).toBe("ghi nhanh");
  });

  it("(3) qty xN không lấy từ model Vivo X43/Oppo Find X7 không dấu phẩy, tổng phiếu/giỏ đúng", () => {
    const vivo = parse("tạo phiếu Vivo X43 thay màn hình khách 550k");
    if (vivo.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(vivo.draft.ticket.parts[0].qty).toBe(1);
    expect(vivo.draft.total).toBe(550000);
    const oppo = parse("tạo phiếu Oppo Find X7 thay màn hình khách 550k");
    if (oppo.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(oppo.draft.ticket.parts[0].qty).toBe(1);
    expect(oppo.draft.total).toBe(550000);
    const cartVivo = parse("bán cường lực Vivo X43");
    if (cartVivo.draft?.type !== "sale-accessory") throw new Error("không phải nháp bán");
    expect(cartVivo.draft.items[0].qty).toBe(1);
    expect(cartVivo.draft.total).toBe(90000);
    const cartOppo = parse("bán cường lực Oppo Find X7");
    if (cartOppo.draft?.type !== "sale-accessory") throw new Error("không phải nháp bán");
    expect(cartOppo.draft.items[0].qty).toBe(1);
    expect(cartOppo.draft.total).toBe(90000);
    // xN thật vẫn đúng, kể cả đứng sau model
    const cart2 = parse("bán cường lực Vivo X43 x2");
    if (cart2.draft?.type !== "sale-accessory") throw new Error("không phải nháp bán");
    expect(cart2.draft.items[0].qty).toBe(2);
    expect(cart2.draft.total).toBe(180000);
    const pin2 = parse("tạo phiếu iPhone 13 Pro thay pin x2 khách 850k");
    if (pin2.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(pin2.draft.ticket.parts[0].qty).toBe(2);
    expect(pin2.draft.total).toBe(1700000);
    const cartLead = parse("bán 2 dây sạc");
    if (cartLead.draft?.type !== "sale-accessory") throw new Error("không phải nháp bán");
    expect(cartLead.draft.items[0].qty).toBe(2);
    expect(cartLead.draft.total).toBe(300000);
    const multi = parse("tạo phiếu Vivo X43 thay màn hình khách 550k, thay loa khách 200k");
    if (multi.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(multi.draft.ticket.parts).toHaveLength(2);
    expect(multi.draft.ticket.parts.every((x) => x.where === "chờ khớp mã kho")).toBe(true);
    expect(multi.draft.total).toBe(750000);
  });

  it("(3) form phiếu giữ qty part + nhiều linh kiện chờ khớp điền đủ, chặn lưu tới khi xác nhận", () => {
    const repairs = read("app/(tabs)/repairs.tsx");
    expect(repairs).not.toContain("pendingParts[0]");
    expect(repairs).toContain("cho_khop");
    expect(repairs).toMatch(/flatMap\([\s\S]{0,200}qty/);
    expect(repairs).toContain("confirmPendingPart");
    expect(read("components/repairs-form-web.tsx")).toContain("CHỜ KHỚP MÃ KHO");
    expect(read("components/repairs-form-web.tsx")).toContain("Xác nhận ngoài kho");
    expect(read("components/repairs-form-native.tsx")).toContain("Chờ khớp mã kho");
    expect(read("components/repairs-form-native.tsx")).toContain("Xác nhận ngoài kho");
    const blocked = validateTicketDraft({
      customerName: "anh Hùng",
      machines: [{
        model: "Vivo X43", intakeDate: "2026-12-28", slipDate: "2026-12-28",
        parts: [
          { src: "cho_khop", name: "Màn hình Vivo X43", cost: 250000, sale: 550000 },
          { src: "cho_khop", name: "Loa Vivo X43", cost: 0, sale: 200000 },
        ],
      }],
    }, "2026-12-28");
    expect(blocked).toContain("Chờ khớp mã kho");
  });

  it("(4) nhập kho SKU CAP-01 không bị chặn giá âm, giá âm thật vẫn chặn", () => {
    const r = parse("nhập phụ kiện dây sạc mã CAP-01 số lượng 5 vốn 60k giá bán 150k");
    expect(r.intent).toBe("import");
    expect(r.ok).toBe(true);
    if (r.draft?.type !== "import") throw new Error("không phải nháp nhập kho");
    expect(r.draft).toMatchObject({ sku: "CAP-01", qty: 5, cost: 60000, price: 150000 });
    expect(parse("nhập phụ kiện dây sạc mã CAP-01 vốn -60k").ok).toBe(false);
    expect(parse("nhập phụ kiện dây sạc mã CAP-01 vốn 60k giá bán -150k").ok).toBe(false);
    expect(parse("bán dây sạc giá -50k").ok).toBe(false);
  });

  it("(5) ghi chú thu/chi sanitize trước modal Sổ quỹ", () => {
    const chi = parse("chi điện nước 200k tiền mặt ghi chú passcode 12 34 sdt 0984847573 giá 550:000");
    if (chi.draft?.type !== "cash") throw new Error("không phải nháp chi");
    expect(chi.draft.note).not.toMatch(/12 34|0984847573|550/);
    expect(chi.draft.note).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    const thu = parse("ghi thu 500k chuyển khoản ghi chú khách nợ 6500000 pin ١٢٣٤");
    if (thu.draft?.type !== "cash") throw new Error("không phải nháp thu");
    expect(thu.draft.note).not.toMatch(/6500000|١٢٣٤/);
    // Lớp phòng thủ ở modal: cashbook tự sanitize lại trước khi điền
    expect(read("app/(tabs)/cashbook.tsx")).toContain("buildRobotCashNote(d.kind, d.category, d.note, dataset)");
  });
});

describe("Robot sanitize pin dấu _/' + SĐT dấu _ — hồi quy", () => {
  it("ghi nhanh ẩn pin/passcode cách nhóm bằng _ và '", () => {
    for (const raw of [
      "pin 12_34", "pin 12'34", "pin 1_2_3_4", "pin 1'2'3'4",
      "mã pin 12_34", "pin mở máy 12'34", "pin ab_12_cd", "pin ab'12'cd",
      "pin 1234_56", "pin 12'3456", "mật khẩu 12_34_56", "passcode ab_12",
      "pin 12_34 giá 550k",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/12_34|12'34|1_2|1'2|ab_12|ab'12|1234|3456|_34|'34|_56/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
      expect(appendRobotQuickNote([], raw)[0].text, raw).toBe(clean);
    }
  });

  it("ghi nhanh ẩn SĐT cách nhóm bằng _ (kể cả +84_ và 0_)", () => {
    for (const raw of [
      "0901_234_567", "sdt 0901_234_567", "liên hệ 0901_234_567 mai lấy máy",
      "+84_901_234_567", "0_901_234_567",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/0901|901_234|_234|_567|567/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
      expect(appendRobotQuickNote([], raw)[0].text, raw).toBe(clean);
    }
    expect(sanitizeRobotMemory("liên hệ 0901_234_567 mai lấy máy")).toContain("hẹn ngày mai");
    // SĐT thiếu 1 số cách nhóm _ cũng ẩn cả cụm, không lọt đuôi _56
    expect(sanitizeRobotMemory("sdt 0901_234_56")).not.toMatch(/0901|_234|_56/);
    // Nhãn + chữ chen + pin _: ẩn gọn 1 lần, không nhân đôi placeholder
    expect(sanitizeRobotMemory("mã pin của khách là 12_34")).toBe("ghi nhanh");
    expect(sanitizeRobotMemory("mật khẩu của khách là 12'34")).toBe("ghi nhanh");
  });

  it("không phá pin linh kiện/model/dung lượng/giờ/SKU hợp lệ", () => {
    expect(sanitizeRobotMemory("thay pin iPhone 13")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("pin 13 Pro Max")).toContain("13 Pro Max");
    expect(sanitizeRobotMemory("pin 5000mAh BH năm 2026")).not.toContain("5000");
    expect(sanitizeRobotMemory("hẹn 12:30 lấy máy")).toContain("12:30");
    expect(sanitizeRobotMemory("SKU CAP_01 còn hàng", dataset)).toContain("CAP-01");
  });

  it("ghi chú thu/chi ẩn pin _/' + SĐT _ trước modal Sổ quỹ", () => {
    const chi = parse("chi điện nước 200k tiền mặt ghi chú pin 12_34 sdt 0901_234_567");
    if (chi.draft?.type !== "cash") throw new Error("không phải nháp chi");
    expect(chi.draft.note).not.toMatch(/12_34|0901|_234|_567|567/);
    expect(chi.draft.note).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    const thu = parse("ghi thu 500k chuyển khoản ghi chú pin 12'34 sdt 0901_234_567");
    if (thu.draft?.type !== "cash") throw new Error("không phải nháp thu");
    expect(thu.draft.note).not.toMatch(/12'34|0901|_234|_567|567/);
    expect(thu.draft.note).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
  });
});

describe("Robot sanitize pin alphanumeric ít số + SĐT khoảng trắng quanh _/' — hồi quy", () => {
  it("ghi nhanh ẩn token chữ+số >=4 ký tự sau nhãn pin, kể cả ít số/nối _/'/khoảng trắng quanh dấu", () => {
    for (const raw of [
      "pin ab_1", "pin ab'1", "pin a_1b", "pin abc_1", "pin ab_c1", "pin a1_b",
      "pin ab_12", "pin x9_y8", "pin của khách ab_1", "pin khách là abc1",
      "pin của khách abc1", "pin ab _ 1", "pin ab ' 1", "pin ab_1 giá 550k",
      "mã pin ab_1", "pin mở máy ab'1",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/ab_1|ab'1|a_1b|abc_1|ab_c1|a1_b|ab_12|x9_y8|abc1|ab _ 1|ab ' 1/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
      expect(appendRobotQuickNote([], raw)[0].text, raw).toBe(clean);
    }
  });

  it("ghi nhanh ẩn SĐT khoảng trắng quanh _/' (kể cả +84 và 0 tách nhóm)", () => {
    for (const raw of [
      "0901 _ 234 _ 567", "sdt 0901 _ 234 _ 567", "0901 ' 234 ' 567",
      "0901_ 234_ 567", "0901 _234 _567", "+84 _ 901 _ 234 _ 567",
      "0 _ 901 _ 234 _ 567", "liên hệ 0901 _ 234 _ 567 mai lấy máy",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/0901|901|234|567/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
      expect(appendRobotQuickNote([], raw)[0].text, raw).toBe(clean);
    }
    expect(sanitizeRobotMemory("liên hệ 0901 _ 234 _ 567 mai lấy máy")).toContain("hẹn ngày mai");
    // SĐT thiếu 1 số, khoảng trắng quanh _: ẩn cả cụm, không lọt đuôi
    expect(sanitizeRobotMemory("sdt 0901 _ 234 _ 56")).not.toMatch(/0901|234|_ 56/);
  });

  it("không phá SKU hoa CAP_01/model/pin linh kiện, SKU đứng trước không chặn pin thật", () => {
    expect(sanitizeRobotMemory("SKU CAP_01 còn hàng", dataset)).toContain("CAP-01");
    expect(sanitizeRobotMemory("pin CAP_01 còn hàng", dataset)).toContain("CAP-01");
    const skuPin = sanitizeRobotMemory("pin CAP_01 là 12_34", dataset);
    expect(skuPin).toContain("CAP-01");
    expect(skuPin).not.toContain("12_34");
    const skuThenPin = sanitizeRobotMemory("pin CAP_01 ab_1", dataset);
    expect(skuThenPin).toContain("CAP-01");
    expect(skuThenPin).not.toContain("ab_1");
    expect(sanitizeRobotMemory("thay pin iPhone 13")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("pin iPhone13")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("pin iPhone_13")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("pin 13_Pro_Max")).toContain("13 Pro Max");
    expect(sanitizeRobotMemory("pin 13 Pro Max")).toContain("13 Pro Max");
    expect(sanitizeRobotMemory("pin 5000mAh BH năm 2026")).not.toContain("5000");
    expect(sanitizeRobotMemory("pin 5000_mAh")).not.toContain("5000");
    expect(sanitizeRobotMemory("hẹn 12:30 lấy máy")).toContain("12:30");
  });

  it("ghi chú thu/chi ẩn pin alphanumeric ít số + SĐT khoảng trắng quanh _/'", () => {
    const chi = parse("chi điện nước 200k tiền mặt ghi chú pin ab_1 sdt 0901 _ 234 _ 567");
    if (chi.draft?.type !== "cash") throw new Error("không phải nháp chi");
    expect(chi.draft.note).not.toMatch(/ab_1|0901|234|567/);
    expect(chi.draft.note).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    const thu = parse("ghi thu 500k chuyển khoản ghi chú pin abc'1 sdt 0901 ' 234 ' 567");
    if (thu.draft?.type !== "cash") throw new Error("không phải nháp thu");
    expect(thu.draft.note).not.toMatch(/abc'1|0901|234|567/);
    expect(thu.draft.note).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
  });
});

describe("Robot sanitize whitelist — token lạ/SĐT 11 số/SKU (checker mới)", () => {
  it("sau nhãn pin/passcode ẩn mọi token/cụm chữ+số mọi dấu/khoảng trắng/độ dài", () => {
    for (const raw of [
      "pin a1", "pin 1a", "pin ab1", "pin a12", "pin ab-1", "pin ab.1",
      "pin ab/1", "pin ab:1", "pin ab|1", "pin ab#1", "pin ab@1",
      "pin ab+1", "pin ab~1", "pin ab=1", "pin a-1-b2", "pin ab - 1",
      "pin ab . 1", "pin ab / 1", "pin ab : 1", "pin ab | 1",
      "pin ab 1", "pin 1 a", "pin 12 ab", "pin ab 12", "pin a1 b2",
      "pin abc 1", "pin 1 abc", "pin abc", "pin ab cd",
      "passcode a1", "mật khẩu ab-1", "mã pin a.1", "pin của khách a1",
      "pin khách là ab/1", "pin: a1", "pin=a1", "pin-a1", "pin#a1",
      "pin AB12", "pin ABC123", "pin ab 1 giá 550k",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/a1|1a|ab1|a12|ab[-.\/:|#@+~=]1|ab [-.\/:|] 1|ab 1|1 a|12 ab|ab 12|b2|abc|ab cd|AB12|ABC123/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
      expect(appendRobotQuickNote([], raw)[0].text, raw).toBe(clean);
    }
    // Cụm sau nhãn không ăn chữ hợp lệ phía sau
    expect(sanitizeRobotMemory("pin ab 1 mai lấy máy")).toContain("hẹn ngày mai");
    expect(sanitizeRobotMemory("pin a1 giá 550k")).not.toContain("550");
  });

  it("token chữ+số lạ trong ghi nhanh ẩn, trừ SKU/model whitelist", () => {
    for (const raw of [
      "ghi chú abc1 mai lấy", "mã abc1", "khách abc123", "abc1", "a1",
      "ab-1", "ab.1", "ab/1", "ab:1", "ab|1", "ab#1", "ab@1",
      "ab - 1", "ab . 1", "token x9y8", "ghi x9-y8 mai lấy",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/abc1|abc123|a1|ab[-.\/:|#@]1|ab [-.] 1|x9y8|x9-y8/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
      expect(appendRobotQuickNote([], raw)[0].text, raw).toBe(clean);
    }
    expect(sanitizeRobotMemory("ghi chú abc1 mai lấy")).toContain("hẹn ngày mai");
  });

  it("SĐT 11 số ẩn cả cụm mọi cách nhóm", () => {
    for (const raw of [
      "09012345678", "sdt 09012345678", "0901 234 5678", "0901 234 567 8",
      "090-1234-5678", "0901.234.5678", "0901_234_5678", "84901234567",
      "+84 901 234 5678", "08490123456", "liên hệ 0901 234 5678 mai lấy máy",
      "0901 / 234 / 5678", "0901 | 234 | 5678",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/0901|09012345678|84901234567|08490123456|234|5678|567 8/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
      expect(appendRobotQuickNote([], raw)[0].text, raw).toBe(clean);
    }
    expect(sanitizeRobotMemory("liên hệ 0901 234 5678 mai lấy máy")).toContain("hẹn ngày mai");
  });

  it("giữ SKU/model/pin linh kiện hợp lệ (whitelist)", () => {
    expect(sanitizeRobotMemory("SKU PIN-IP13P còn hàng", dataset)).toContain("PIN-IP13P");
    expect(sanitizeRobotMemory("pin PIN-IP13P còn hàng", dataset)).toContain("PIN-IP13P");
    expect(sanitizeRobotMemory("PIN-IP13P", dataset)).toContain("PIN-IP13P");
    expect(sanitizeRobotMemory("SKU CAP-01 còn hàng", dataset)).toContain("CAP-01");
    expect(sanitizeRobotMemory("pin CAP-01 còn hàng", dataset)).toContain("CAP-01");
    expect(sanitizeRobotMemory("SKU CAP_01 còn hàng", dataset)).toContain("CAP-01");
    expect(sanitizeRobotMemory("thay pin iPhone 13")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("pin Vivo X43")).toContain("Vivo X43");
    expect(sanitizeRobotMemory("pin Oppo Find X7")).toContain("Oppo Find X7");
    expect(sanitizeRobotMemory("pin Samsung Galaxy S23 Ultra")).toContain("S23");
    expect(sanitizeRobotMemory("Vivo X43 thay màn")).toContain("Vivo X43");
    expect(sanitizeRobotMemory("pin 13 Pro Max")).toContain("13 Pro Max");
    expect(sanitizeRobotMemory("pin iPhone13")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("pin 5000mAh BH năm 2026")).not.toContain("5000");
    expect(sanitizeRobotMemory("pin còn 85% chai nhẹ")).not.toContain("85%");
    expect(sanitizeRobotMemory("pin chai nhẹ")).toContain("pin");
    expect(sanitizeRobotMemory("iPhone 13 128GB")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("hẹn 12:30 lấy máy")).toContain("12:30");
    expect(sanitizeRobotMemory("dây sạc Type-C")).toContain("dây sạc");
    expect(sanitizeRobotMemory("SIM 4G")).toContain("SIM");
    // SKU whitelist đứng trước không chặn pin thật phía sau
    const skuPin = sanitizeRobotMemory("pin PIN-IP13P là a1", dataset);
    expect(skuPin).toContain("PIN-IP13P");
    expect(skuPin).not.toContain("a1");
  });

  it("ghi chú thu/chi ẩn token lạ + SĐT 11 số, giữ SKU/model", () => {
    const chi = parse("chi điện nước 200k tiền mặt ghi chú pin a1 mã abc1 sdt 0901 234 5678 SKU PIN-IP13P");
    if (chi.draft?.type !== "cash") throw new Error("không phải nháp chi");
    expect(chi.draft.note).not.toMatch(/a1|abc1|0901|234|5678/);
    expect(chi.draft.note).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    expect(chi.draft.note).toContain("PIN-IP13P");
    const thu = parse("ghi thu 500k chuyển khoản ghi chú ab-1 sdt 09012345678 máy iPhone 13");
    if (thu.draft?.type !== "cash") throw new Error("không phải nháp thu");
    expect(thu.draft.note).not.toMatch(/ab-1|09012345678/);
    expect(thu.draft.note).toContain("iPhone 13");
  });
});

describe("Robot sanitize whitelist — probe biên", () => {
  it("cụm sau nhãn cách phẩy/chấm phẩy + cụm chữ lạ dài + giá sau pin", () => {
    expect(sanitizeRobotMemory("pin ab,1")).not.toMatch(/ab|,1/);
    expect(sanitizeRobotMemory("pin ab; cd")).not.toMatch(/ab|cd/);
    expect(sanitizeRobotMemory("abc 12 def")).toBe("ghi nhanh");
    expect(sanitizeRobotMemory("token 12 qwerty")).not.toContain("qwerty");
    expect(sanitizeRobotMemory("thay pin giá 550k")).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    expect(sanitizeRobotMemory("thay pin giá 550 000")).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    expect(sanitizeRobotMemory("pin a1, mai lấy máy")).toContain("hẹn ngày mai");
  });
});

describe("Robot sanitize tokenize tận gốc — mọi dấu nối/số chữ/chữ đơn/token dấu+số (checker)", () => {
  it("mọi ký tự không chữ/số/khoảng trắng là dấu nối cụm pin/token lạ/SĐT", () => {
    const seps = ["*", "^", "%", "$", "&", "!", "?", ";", ",", "<", ">", "[", "]", "{", "}", "(", ")", "\\", '"', "`", "~", "•", "·", "«", "»", "§", "©", "®", "°", "±", "×", "÷", "→", "★", "🔑", "€", "–", "—", "¨", "¯", "´", "¸", "˘", "˙", "˚", "˛", "\u0001", "\u0007", "_", "-", ".", "/", ":", "|", "#", "@", "+", "=", "'", "’"];
    for (const sep of seps) {
      for (const raw of [`pin ab${sep}1`, `pin ab ${sep} 1`, `mật khẩu ab${sep}1`, `ab${sep}1`, `mã ab${sep}1`]) {
        const clean = sanitizeRobotMemory(raw);
        expect(clean, raw).not.toContain("ab");
        expect(clean, raw).not.toMatch(/(^|\D)1($|\D)/);
        expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
        expect(appendRobotQuickNote([], raw)[0].text, raw).toBe(clean);
      }
      for (const raw of [`sdt 0901${sep}234${sep}567`, `0901${sep}234${sep}5678`, `0901 ${sep} 234 ${sep} 567`]) {
        const clean = sanitizeRobotMemory(raw);
        expect(clean, raw).not.toMatch(/0901|234|567/);
        expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
      }
    }
    for (const raw of ["pin ab**1", "pin ab(*1)", "pin a*b*c*1", "ab**1", "(0901)234567", "(+84)901234567", "+84*901*234*567", "0901*234*567*89", "0901 234 567 89"]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/ab|0901|901|234|567|89/);
      expect(clean, raw).not.toMatch(/\[(đã ẩn|SĐT đã ẩn)\]/);
    }
    expect(sanitizeRobotMemory("imei 35*123456*789012*3")).not.toMatch(/123456|789012/);
    expect(sanitizeRobotMemory("giá 550*000")).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    expect(sanitizeRobotMemory("giá 550*000")).not.toContain("000");
    expect(sanitizeRobotMemory("pin ab*1 mai lấy máy")).toContain("hẹn ngày mai");
  });

  it("số viết chữ + dãy chữ đơn sau nhãn pin/passcode ẩn cả dãy", () => {
    for (const raw of [
      "pin một hai ba bốn", "pin mot hai ba bon", "mật khẩu một hai ba bốn",
      "passcode một hai ba", "pin là một", "mã pin một", "mật khẩu một",
      "pin của khách một hai ba bốn", "pin một-hai-ba-bốn", "pin một*hai*ba*bốn",
      "pin 1 hai 3 bốn", "pin một 2 ba 4", "pin không một hai ba",
      "pin chín tám bảy sáu", "pin một hai", "mã*pin một hai ba", "mật-khẩu một hai ba",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/một|hai|ba|bốn|mot|bon|không|chín|tám|bảy|sáu/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    }
    for (const raw of [
      "pin a b c d", "pin c d e", "pin a*b*c*d", "pin á b c 1",
      "mật khẩu a b c d", "pin x y z", "pin a b c", "pin ă â ê ô",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).toBe("ghi nhanh");
    }
    expect(sanitizeRobotMemory("pin một hai mai lấy máy")).toContain("hẹn ngày mai");
    expect(sanitizeRobotMemory("pin a b c d mai lấy máy")).toContain("hẹn ngày mai");
    // Giữ ngữ cảnh hợp lệ: số lượng/năm/pin linh kiện/Type-C
    expect(sanitizeRobotMemory("pin một máy")).not.toContain("một");
    expect(sanitizeRobotMemory("pin ba tháng")).not.toContain("ba tháng");
    expect(sanitizeRobotMemory("pin năm 2026")).not.toContain("2026");
    expect(sanitizeRobotMemory("pin còn một nửa")).not.toContain("một");
    expect(sanitizeRobotMemory("thay pin một lần")).not.toContain("một");
    expect(sanitizeRobotMemory("pin type c")).not.toContain("type");
    expect(sanitizeRobotMemory("dây sạc type c")).not.toContain("type");
    expect(sanitizeRobotMemory("một hai ba")).not.toContain("một");
  });

  it("token dấu tiếng Việt + số ẩn mọi cách nối/khoảng trắng", () => {
    for (const raw of [
      "á1", "á 1", "1 á", "á * 1", "á*b1", "abc á 1", "ghi á 12 mai",
      "token 12 á", "á-1", "á_1", "ờ2", "ữ3x", "pin á 1", "mật khẩu á 1",
      "một 2", "mã một 2",
    ]) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).not.toMatch(/á|ờ|ữ|một|(^|\D)1($|\D)|(^|\D)2($|\D)|12/);
      expect(clean, raw).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    }
    expect(sanitizeRobotMemory("ghi á 12 mai")).toBe("ghi nhanh");
  });

  it("giữ SKU/model/pin linh kiện kể cả dấu nối lạ, SKU không chặn pin thật", () => {
    expect(sanitizeRobotMemory("SKU PIN-IP13P còn hàng", dataset)).toContain("PIN-IP13P");
    expect(sanitizeRobotMemory("SKU PIN*IP13P còn hàng", dataset)).toContain("PIN-IP13P");
    expect(sanitizeRobotMemory("SKU CAP*01 còn hàng", dataset)).toContain("CAP-01");
    expect(sanitizeRobotMemory("pin iPhone*13")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("pin Vivo*X43")).toContain("Vivo X43");
    expect(sanitizeRobotMemory("pin 13*Pro*Max")).toContain("13 Pro Max");
    expect(sanitizeRobotMemory("dây sạc Type*C")).toContain("dây sạc");
    expect(sanitizeRobotMemory("pin 5000*mAh")).not.toContain("5000");
    const skuPin = sanitizeRobotMemory("pin PIN*IP13P là a1", dataset);
    expect(skuPin).toContain("PIN-IP13P");
    expect(skuPin).not.toContain("a1");
    expect(sanitizeRobotMemory("thay pin iPhone 13")).toContain("iPhone 13");
    expect(sanitizeRobotMemory("pin chai nhẹ")).toContain("pin");
    expect(sanitizeRobotMemory("pin còn 85% chai nhẹ")).not.toContain("85%");
    expect(sanitizeRobotMemory("hẹn 12:30 lấy máy")).toContain("12:30");
    expect(sanitizeRobotMemory("ngày 30/12/2026")).not.toContain("30/12/2026");
    expect(sanitizeRobotMemory("lấy máy! Mai hẹn")).toContain("hẹn ngày mai");
    const once = sanitizeRobotMemory("pin ab*1 một hai sdt 0901*234*567 á 1 SKU PIN-IP13P hẹn 12:30", dataset);
    expect(sanitizeRobotMemory(once, dataset)).toBe(once);
  });

  it("ghi chú thu/chi ẩn mọi họ tokenize, giữ SKU/model", () => {
    const chi = parse("chi điện nước 200k tiền mặt ghi chú pin ab*1 một hai ba bốn sdt 0901*234*567 á 1 SKU PIN-IP13P");
    if (chi.draft?.type !== "cash") throw new Error("không phải nháp chi");
    expect(chi.draft.note).not.toMatch(/ab|một|hai|ba|bốn|0901|234|567|á/);
    expect(chi.draft.note).not.toMatch(/\[đã ẩn\]|\[tiền đã ẩn\]|\[SĐT đã ẩn\]|\[IMEI đã ẩn\]/);
    expect(chi.draft.note).toContain("PIN-IP13P");
    const thu = parse("ghi thu 500k chuyển khoản ghi chú pin a b c d token x^9 sdt 0901^234^5678 máy iPhone 13");
    if (thu.draft?.type !== "cash") throw new Error("không phải nháp thu");
    expect(thu.draft.note).not.toMatch(/a b c d|x\^9|0901|234|5678/);
    expect(thu.draft.note).toContain("iPhone 13");
  });
});

describe("Robot ghi nhanh + ghi chú thu/chi CHỈ cấu trúc whitelist (sửa tận gốc cuối)", () => {
  it("ghi nhanh không lưu nguyên văn tự do: chỉ intent/danh mục/model/SKU/linh kiện/ngày hẹn", () => {
    const raw = "nhắc khách Nguyễn Văn A pin ab*1 một hai ba bốn sdt 0901*234*5678 á 1 token x^9 giá 550*000 năm trăm nghìn chữ lạ Привет こんにちは thay pin iPhone 13 SKU PIN*IP13P hẹn 30/12/2026 12:30 mai lấy máy";
    const note = appendRobotQuickNote([], raw, 1, dataset)[0];
    expect(note.text).toBe("tạo phiếu · iPhone 13 · PIN-IP13P · pin · hẹn 30/12/2026 12:30");
    expect(note.text).not.toMatch(/Nguyễn|ab|một|hai|0901|234|5678|á|x\^9|550|năm trăm|Привет|こんにちは|mai lấy|\[đã ẩn\]|\[tiền/);
    expect(note.entities).toEqual(["iPhone 13", "PIN-IP13P", "pin", "hẹn 30/12/2026 12:30"]);
    expect(sanitizeRobotMemory(raw, dataset)).toBe(note.text);
    expect(buildRobotStructuredNote(raw, { dataset }).text).toBe(note.text);
    // Idempotent: cấu trúc nạp lại vẫn nguyên cấu trúc.
    expect(sanitizeRobotMemory(note.text, dataset)).toBe(note.text);
    expect(appendRobotQuickNote([], note.text, 1, dataset)[0].text).toBe(note.text);
  });

  it("mọi họ tokenize checker đều bị bỏ token, không còn chữ tự do/placeholder", () => {
    const families = [
      "pin a1", "pin ab-1", "pin ab . 1", "pin ab 1", "pin abc", "pin 12_34", "pin 12'34",
      "pin ab*1", "pin ab^1", "pin một hai ba bốn", "mật khẩu một hai ba bốn", "pin a b c d",
      "á 1", "1 á", "á*b1", "abc1", "x9y8", "sdt 0901*234*567", "sdt 0901 234 5678",
      "imei 35*123456*789012*3", "giá 550*000", "năm trăm năm mươi nghìn", "550 nghìn",
      "55 00 00", "550:000", "200–000", "65|00|000", "٠٩٠١٢٣٤٥٦٧", "pin\u200b1234",
      "khách bí mật ghi chú riêng tư", "Привет мир", "秘密メモ", "token lạ qwerty",
    ];
    for (const raw of families) {
      const clean = sanitizeRobotMemory(raw);
      expect(clean, raw).toBe("ghi nhanh");
      expect(appendRobotQuickNote([], raw)[0].text, raw).toBe("ghi nhanh");
    }
  });

  it("whitelist giữ đúng: loại thu/chi + danh mục, model mọi dấu nối, SKU chuẩn hoá, linh kiện, ngày hẹn", () => {
    expect(sanitizeRobotMemory("chi điện nước pin ab*1 sdt 0901*234*567")).toBe("ghi chi · chi phí vận hành");
    expect(sanitizeRobotMemory("ghi thu khác token abc1")).toBe("ghi thu · khác");
    expect(sanitizeRobotMemory("nhập kho CAP*01 vốn 60k", dataset)).toBe("nhập kho · CAP-01");
    expect(sanitizeRobotMemory("pin Vivo*X43 thay màn hình")).toBe("tạo phiếu · Vivo X43 · pin · màn hình");
    expect(sanitizeRobotMemory("bán dây sạc Type*C SKU CAP_01", dataset)).toBe("bán phụ kiện · CAP-01 · dây sạc");
    expect(sanitizeRobotMemory("hẹn ngày mai lấy máy iPhone 13")).toBe("ghi nhanh · iPhone 13 · hẹn ngày mai");
    expect(sanitizeRobotMemory("pin 12:34")).toBe("ghi nhanh");
    expect(sanitizeRobotMemory("BH iPhone 13 đến 30/12/2026")).toBe("ghi nhanh · iPhone 13");
    expect(sanitizeRobotMemory("ghi chi nhập hàng CAP-01", dataset)).toBe("ghi chi · nhập hàng · CAP-01");
    expect(sanitizeRobotMemory("hẹn 31/02/2026 lấy máy")).toBe("ghi nhanh");
  });

  it("ghi chú thu/chi Robot chỉ cấu trúc, cashbook dựng lại 2 lớp vẫn nguyên", () => {
    const chi = parse("chi điện nước 200k tiền mặt ghi chú pin ab*1 một hai ba bốn sdt 0901*234*567 á 1 SKU PIN-IP13P máy iPhone 13");
    if (chi.draft?.type !== "cash") throw new Error("không phải nháp chi");
    expect(chi.draft.note).toBe("ghi chi · chi phí vận hành · iPhone 13 · PIN-IP13P");
    expect(buildRobotCashNote(chi.draft.kind, chi.draft.category, chi.draft.note, dataset)).toBe(chi.draft.note);
    const thu = parse("ghi thu 500k chuyển khoản ghi chú pin a b c d token x^9 sdt 0901^234^5678");
    if (thu.draft?.type !== "cash") throw new Error("không phải nháp thu");
    expect(thu.draft.note).toBe("ghi thu · khác");
    expect(buildRobotCashNote(thu.draft.kind, thu.draft.category, thu.draft.note, dataset)).toBe(thu.draft.note);
    const cashbook = read("app/(tabs)/cashbook.tsx");
    expect(cashbook).toContain("buildRobotCashNote(d.kind, d.category, d.note, dataset)");
    expect(cashbook).not.toContain("sanitizeRobotMemory(d.note)");
  });

  it("migrate ghi nhanh cũ sang cấu trúc, giữ đủ số mục, không tin intent/entities cũ", () => {
    const old = Array.from({ length: 100 }, (_, i) => ({
      text: i % 2 ? "pin ab*1 khách Nguyễn sdt 0901*234*567 thay pin iPhone 13 hẹn 12:30" : "chi điện nước 200k pin một hai",
      at: i, intent: "ticket" as const, entities: ["550 000", "abc123"],
    }));
    const migrated = migrateRobotQuickNotes(old);
    expect(migrated).toHaveLength(100);
    expect(migrated[1].text).toBe("tạo phiếu · iPhone 13 · pin · hẹn 12:30");
    expect(migrated[0].text).toBe("ghi chi · chi phí vận hành");
    expect(JSON.stringify(migrated)).not.toMatch(/Nguyễn|ab\*1|0901|550 000|abc123|một hai/);
    let notes = appendRobotQuickNote([], "thay pin iPhone 13");
    for (let i = 0; i < 500; i++) notes = appendRobotQuickNote(notes, "bán dây sạc");
    expect(notes).toHaveLength(501);
  });

  it("UI ghi nhanh chọn/gợi ý cấu trúc + xem trước sẽ lưu + lịch sử mẫu dùng lại", () => {
    const ui = read("components/robot-internal.tsx");
    expect(ui).toContain("migrateRobotQuickNotes");
    expect(ui).toContain("robot-quick-note-preview");
    expect(ui).toContain("buildRobotStructuredNote");
    expect(ui).toContain("Dùng lại ghi nhanh");
    expect(ui).not.toContain("sanitizeRobotMemory(quickNote)");
    expect(ui).not.toContain("sanitizeRobotMemory(e.text)");
  });
});

describe("Robot whitelist checker — 4 NO-GO + fingerprint (hồi quy)", () => {
  it("(1) SKU chỉ lưu khi khớp SKU thật dataset mọi đường structured/skuIn/safeEntity/migrate/cash/memory", () => {
    const fake = "SECRET-1234";
    // structured / ghi nhanh / sanitize: SKU giả bị bỏ, SKU thật giữ canonical
    expect(sanitizeRobotMemory(`ghi nhanh mã ${fake} pin ab*1`, dataset)).not.toContain(fake);
    expect(sanitizeRobotMemory("ghi nhanh mã CAP-TEST", dataset)).toContain("CAP-TEST");
    expect(sanitizeRobotMemory("ghi nhanh mã cap_test", dataset)).toContain("CAP-TEST");
    expect(buildRobotStructuredNote(`nhập kho ${fake}`, { dataset }).sku).toBe("");
    expect(buildRobotStructuredNote("nhập kho CAP*TEST", { dataset }).sku).toBe("CAP-TEST");
    expect(appendRobotQuickNote([], `mã ${fake}`, 1, dataset)[0].text).not.toContain(fake);
    expect(migrateRobotQuickNotes([{ text: `mã ${fake}`, at: 1 }], dataset)[0].text).not.toContain(fake);
    // Không có dataset thì không tin SKU nào (fail-safe)
    expect(sanitizeRobotMemory("ghi nhanh mã CAP-TEST")).not.toContain("CAP-TEST");
    // migrate/append bộ nhớ lệnh: template nhập kho SKU giả bị bỏ, thật giữ
    const migFake = migrateRobotMemoryEntries([{ text: `nhập kho mã ${fake}`, at: 1 }], dataset)[0];
    expect(JSON.stringify(migFake)).not.toContain(fake);
    const migReal = migrateRobotMemoryEntries([{ text: "nhập kho mã CAP-TEST", at: 1 }], dataset)[0];
    expect(migReal.text).toContain("CAP-TEST");
    const appFake = appendRobotMemoryEntry([], { text: `nhập kho mã ${fake}`, at: 1 }, dataset)[0];
    expect(JSON.stringify(appFake)).not.toContain(fake);
    // memory từ kết quả parse: nhập SKU mới (form Kho) không vào bộ nhớ, nhập thêm SKU thật thì giữ
    const impNew = parse("nhập phụ kiện dây sạc mã CAP-99 số lượng 5 vốn 60k giá bán 150k");
    expect(JSON.stringify(buildRobotMemoryEntry(impNew, "nhập CAP-99", 1, dataset))).not.toContain("CAP-99");
    const impReal = parse("nhập phụ kiện dây sạc mã CAP-TEST số lượng 5 vốn 60k");
    expect(buildRobotMemoryEntry(impReal, "nhập CAP-TEST", 1, dataset).text).toContain("CAP-TEST");
    expect(buildRobotLogLine(impNew, "nhập CAP-99", dataset)).not.toContain("CAP-99");
    // cash note: SKU giả bỏ, thật giữ; dựng lại lớp 2 ở cashbook cùng dataset
    const chiFake = parse(`chi điện nước 200k tiền mặt ghi chú mã ${fake}`);
    if (chiFake.draft?.type !== "cash") throw new Error("không phải nháp chi");
    expect(chiFake.draft.note).not.toContain(fake);
    const chiReal = parse("chi điện nước 200k tiền mặt ghi chú mã CAP-TEST");
    if (chiReal.draft?.type !== "cash") throw new Error("không phải nháp chi");
    expect(chiReal.draft.note).toContain("CAP-TEST");
    expect(buildRobotCashNote(chiReal.draft.kind, chiReal.draft.category, chiReal.draft.note, dataset)).toBe(chiReal.draft.note);
    expect(buildRobotCashNote("chi", "operating", `ghi chi mã ${fake}`, dataset)).not.toContain(fake);
    // bán theo SKU giả không nạp giỏ món lạ; SKU thật bán được
    expect(parse(`bán mã ${fake}`).ok).toBe(false);
    const saleReal = parse("bán mã CAP-TEST");
    expect(saleReal.ok).toBe(true);
    if (saleReal.draft?.type !== "sale-accessory") throw new Error("không phải nháp bán");
    expect(saleReal.draft.items[0].sku).toBe("CAP-TEST");
    // UI + cashbook truyền dataset thật vào mọi đường lưu
    const ui = read("components/robot-internal.tsx");
    expect(ui).toContain("migrateRobotMemoryEntries(oldMem, dataset)");
    expect(ui).toContain("migrateRobotQuickNotes(oldNotes, dataset)");
    expect(ui).toContain("buildRobotStructuredNote(quickNote, { dataset })");
    expect(read("app/(tabs)/cashbook.tsx")).toContain("buildRobotCashNote(d.kind, d.category, d.note, dataset)");
  });

  it("(2) moneyIn biên hậu tố tr/k/đ + số nhóm nghìn không nhân + nhãn khách/trả sau", () => {
    // Hậu tố dính chữ/số lạ không được nuốt thành tiền hợp lệ
    for (const cmd of [
      "nhập phụ kiện dây sạc mã CAP-01 vốn 60kxyz",
      "nhập phụ kiện dây sạc mã CAP-01 vốn 60kk",
      "nhập phụ kiện dây sạc mã CAP-01 vốn 1tr5x",
      "nhập phụ kiện dây sạc mã CAP-01 vốn 60000d5",
      "bán điện thoại iPhone 13 cho anh Hùng sdt 0984847573 giá 11500k5 trả trước 5tr",
    ]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(false);
    }
    // Hậu tố hợp lệ tr/k/đ/đồng vẫn đúng
    expect(parse("nhập phụ kiện dây sạc mã CAP-01 vốn 60k giá bán 150k").ok).toBe(true);
    expect(parse("nhập phụ kiện dây sạc mã CAP-01 vốn 1tr5").draft?.type).toBe("import");
    const impDong = parse("nhập phụ kiện dây sạc mã CAP-01 vốn 60000đ giá bán 150000 đồng");
    if (impDong.draft?.type !== "import") throw new Error("không phải nháp nhập");
    expect(impDong.draft.cost).toBe(60000);
    expect(impDong.draft.price).toBe(150000);
    // Số nhóm nghìn là số thật, không nhân shorthand: khách 1.500 = 1.500đ, khách 550.000 = 550.000đ
    const grouped = parse("tạo phiếu Vivo X43 thay màn hình khách 1.500");
    if (grouped.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(grouped.draft.ticket.parts[0].sale).toBe(1500);
    const grouped2 = parse("tạo phiếu Vivo X43 thay màn hình gốc 250.000 khách 550.000");
    if (grouped2.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(grouped2.draft.total).toBe(550000);
    // Shorthand số trần ngắn vẫn nhân nghìn: khách 550 = 550.000đ
    const short = parse("tạo phiếu Vivo X43 thay màn hình khách 550");
    if (short.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(short.draft.ticket.parts[0].sale).toBe(550000);
    // Nhóm nghìn + hậu tố k: 1.500k = 1.500.000đ (không phải 1.500đ)
    const groupedK = parse("tạo phiếu Vivo X43 thay màn hình khách 1.500k");
    if (groupedK.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(groupedK.draft.ticket.parts[0].sale).toBe(1500000);
    // Nhãn chữ khách/trả sau: tiền trả sau/nợ không thành giá khách
    const payLater = parse("tạo phiếu Vivo X43 thay màn hình khách trả sau 550k");
    if (payLater.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(payLater.draft.ticket.parts[0].sale).not.toBe(550000);
    const debtLabel = parse("tạo phiếu Vivo X43 thay màn hình khách nợ 550k");
    if (debtLabel.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(debtLabel.draft.ticket.parts[0].sale).not.toBe(550000);
    const svcLater = parse("bán vệ sinh máy khách trả sau 100k");
    // Dịch vụ có giá kho: vào giỏ thu đủ, tiền trả sau không thành nợ/giá riêng
    expect(svcLater.warnings.join(" ")).toContain("không ghi nợ");
    if (svcLater.draft?.type !== "sale-accessory") throw new Error("không phải nháp bán");
    expect(svcLater.draft.total).toBe(100000);
    // Giá gốc không thành giá bán khi chỉ ghi giá gốc
    const costOnly = parse("bán điện thoại iPhone 13 cho anh Hùng sdt 0984847573 giá gốc 9tr trả trước 5tr");
    if (costOnly.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(costOnly.draft.total).toBe(11500000);
  });

  it("(3) customerIn cắt từ nghiệp vụ, ghi nợ không tên thật/SĐT bị chặn", () => {
    for (const cmd of [
      "bán điện thoại iPhone 13 khách trả sau trả trước 5tr",
      "bán điện thoại iPhone 13 khách nợ trả trước 5tr",
      "bán điện thoại iPhone 13 khách quen trả trước 5tr",
      "bán điện thoại iPhone 13 khách lẻ trả trước 5tr",
      "bán điện thoại iPhone 13 cho khách trả trước 5tr hẹn 30/12",
      "bán điện thoại iPhone 13 tên máy iPhone trả trước 5tr",
      "bán điện thoại iPhone 13 khách 0123456789 trả trước 5tr",
    ]) {
      const r = parse(cmd);
      expect(r.intent, cmd).toBe("sale-phone");
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toContain("bắt buộc tên hoặc SĐT");
      if (r.draft?.type === "sale-phone") {
        expect(r.draft.customerName, cmd).not.toMatch(/Trả|Nợ|Quen|Lẻ|Máy/i);
      }
    }
    // Tên thật cắt đúng trước từ nghiệp vụ, vẫn ghi nợ được
    const real = parse("bán điện thoại iPhone 13 cho khách Hùng trả trước 5tr hẹn 30/12");
    expect(real.ok).toBe(true);
    if (real.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(real.draft.customerName).toContain("Hùng");
    expect(real.draft.customerName).not.toMatch(/Trả|Trước/i);
    const real2 = parse("tạo phiếu khách Nguyễn Văn A thay màn hình Vivo X43 khách 550k");
    if (real2.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(real2.draft.ticket.customerName).toBe("Nguyễn Văn A");
    expect(parse("bán điện thoại iPhone 13 anh Hùng giá 11.500k trả trước 5tr").ok).toBe(true);
    // SĐT thật một mình vẫn ghi nợ được
    expect(parse("bán điện thoại iPhone 13 sdt 0984847573 trả trước 5tr").ok).toBe(true);
  });

  it("(4) ghi thu/chi nhập hàng route cash thắng import, nhập kho thật vẫn import", () => {
    for (const cmd of [
      "ghi chi nhập hàng 5tr tiền mặt",
      "ghi thu nhập hàng 5tr chuyển khoản",
      "chi nhập hàng 5tr tiền mặt",
      "chi tiền nhập hàng 5tr",
      "ghi chi mua hàng 5tr tiền mặt",
    ]) {
      const r = parse(cmd);
      expect(r.intent, cmd).toBe("cash-draft");
      if (r.draft?.type !== "cash") throw new Error("không phải nháp thu/chi");
      expect(r.draft.amount, cmd).toBe(5000000);
      expect(r.draft.category, cmd).toBe("inventory_purchase");
    }
    expect(parse("ghi chi nhập hàng 5tr tiền mặt", sales).intent).toBe("cash-draft");
    expect(parse("ghi chi nhập hàng 5tr tiền mặt", sales).ok).toBe(false);
    // Nhập kho thật không bị cướp route
    expect(parse("nhập phụ kiện dây sạc mã CAP-01 số lượng 5 vốn 60k giá bán 150k").intent).toBe("import");
    expect(parse("nhập điện thoại iPhone 13 imei 353456789012388 vốn 9tr giá bán 11tr5").intent).toBe("import");
    // Ghi nhanh cấu trúc cũng cash thắng import
    expect(sanitizeRobotMemory("chi nhập hàng CAP-TEST", dataset)).toContain("ghi chi");
    expect(sanitizeRobotMemory("chi nhập hàng CAP-TEST", dataset)).toContain("nhập hàng");
  });

  it("fingerprint chống trùng reset hợp lý: phiên mới/bán lại cùng lệnh được, bấm đúp vẫn chặn", () => {
    const ui = read("components/robot-internal.tsx");
    expect(ui).toContain("shouldBlockRobotDuplicate");
    expect(ui).toMatch(/lastExecutedRef\.current = null/);
    // Mở lại panel = phiên mới, sửa lệnh = lệnh mới: cả hai reset fingerprint
    expect(ui).toContain("resetDuplicateGuard");
    const fp = "ban day sac|AUTO";
    expect(shouldBlockRobotDuplicate({ fingerprint: fp, at: 1000 }, fp, 2000)).toBe(true);
    expect(shouldBlockRobotDuplicate({ fingerprint: fp, at: 1000 }, fp, 1000 + 10_001)).toBe(false);
    expect(shouldBlockRobotDuplicate(null, fp, 2000)).toBe(false);
    expect(shouldBlockRobotDuplicate({ fingerprint: fp, at: 1000 }, "ban cuong luc|AUTO", 2000)).toBe(false);
  });
});

describe("Robot nội bộ — sửa 2 NO-GO checker (trả đủ bán máy + nhập hàng chi/thu)", () => {
  it("(1) bán điện thoại trả đủ/thu đủ/thanh toán đủ/trả hết/không nợ: paid=total, debt 0, không bắt tên/SĐT", () => {
    for (const cmd of [
      "bán điện thoại iPhone 13 trả đủ",
      "bán điện thoại iPhone 13 thu đủ",
      "bán điện thoại iPhone 13 thanh toán đủ",
      "bán điện thoại iPhone 13 trả hết",
      "bán điện thoại iPhone 13 không nợ",
      "ban dien thoai iphone 13 tra du",
      "ban dien thoai iphone 13 thu du",
      "ban dien thoai iphone 13 thanh toan du",
      "ban dien thoai iphone 13 tra het",
      "ban dien thoai iphone 13 khong no",
      "bán điện thoại iPhone 13 đã trả đủ tiền mặt",
      "bán điện thoại iPhone 13 khách trả đủ chuyển khoản",
      "bán điện thoại iPhone 13 không còn nợ",
      "thu đủ bán điện thoại iPhone 13",
    ]) {
      const r = parse(cmd);
      expect(r.intent, cmd).toBe("sale-phone");
      expect(r.ok, cmd).toBe(true);
      expect(r.warnings.join(" "), cmd).not.toContain("bắt buộc tên hoặc SĐT");
      if (r.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
      expect(r.draft.total, cmd).toBe(11500000);
      expect(r.draft.paid, cmd).toBe(11500000);
      expect(r.draft.debt, cmd).toBe(0);
      expect(r.draft.customerName, cmd).toBe("");
      expect(r.draft.customerPhone, cmd).toBe("");
    }
    // SALES bán trả đủ cũng không bắt tên/SĐT
    expect(parse("bán điện thoại iPhone 13 trả đủ", sales).ok).toBe(true);
    // Giảm giá + trả đủ: paid = số phải thu sau giảm, nợ 0
    const disc = parse("bán điện thoại iPhone 13 giảm 500k trả đủ");
    if (disc.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(disc.ok).toBe(true);
    expect(disc.draft.paid).toBe(11000000);
    expect(disc.draft.debt).toBe(0);
    // Phủ định không thành trả đủ
    for (const cmd of [
      "bán điện thoại iPhone 13 chưa trả đủ",
      "bán điện thoại iPhone 13 chưa thanh toán đủ trả trước 5tr",
      "bán điện thoại iPhone 13 chưa trả hết trả trước 5tr",
    ]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(false);
      if (r.draft?.type === "sale-phone") expect(r.draft.debt, cmd).toBeGreaterThan(0);
    }
    // Số tiền cụ thể nhỏ hơn tổng thắng chữ "đủ": còn nợ, ghi nợ bắt tên/SĐT
    const partial = parse("bán điện thoại iPhone 13 trả đủ 5tr");
    expect(partial.ok).toBe(false);
    if (partial.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(partial.draft.paid).toBe(5000000);
    expect(partial.draft.debt).toBe(6500000);
  });

  it("(1b) bán điện thoại trả/thu/thanh toán số tiền: paid đúng số, đủ tổng thì nợ 0 không bắt tên/SĐT", () => {
    for (const cmd of [
      "bán điện thoại iPhone 13 trả 11tr5",
      "bán điện thoại iPhone 13 khách trả 11.500.000",
      "bán điện thoại iPhone 13 thanh toán 11tr5",
      "bán điện thoại iPhone 13 thu 11tr5",
      "bán điện thoại iPhone 13 đã trả 11tr5",
      "ban dien thoai iphone 13 tra 11tr5",
    ]) {
      const r = parse(cmd);
      expect(r.intent, cmd).toBe("sale-phone");
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
      expect(r.draft.paid, cmd).toBe(11500000);
      expect(r.draft.debt, cmd).toBe(0);
    }
    // Trả một phần: paid đúng số, còn nợ bắt tên/SĐT như cũ
    const part = parse("bán điện thoại iPhone 13 trả 5tr");
    expect(part.ok).toBe(false);
    expect(part.warnings.join(" ")).toContain("bắt buộc tên hoặc SĐT");
    if (part.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(part.draft.paid).toBe(5000000);
    expect(part.draft.debt).toBe(6500000);
    expect(parse("bán điện thoại iPhone 13 cho anh Hùng trả 5tr hẹn 30/12").ok).toBe(true);
    // Hẹn trả ngày không thành tiền trả; trả sau không thành đã trả
    const due = parse("bán điện thoại iPhone 13 cho anh Hùng trả trước 5tr hẹn trả 30/12");
    if (due.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(due.draft.paid).toBe(5000000);
    const later = parse("bán điện thoại iPhone 13 cho anh Hùng khách trả sau");
    if (later.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(later.draft.paid).toBe(0);
    expect(later.draft.debt).toBe(11500000);
    // Tiền trả hậu tố hỏng bị chặn, không đoán
    expect(parse("bán điện thoại iPhone 13 trả 11500k5").ok).toBe(false);
    // "khách thanh toán" không thành tên khách; trả đủ + còn nợ ghi rõ là mâu thuẫn, chặn
    const named = parse("bán điện thoại iPhone 13 khách thanh toán 11tr5 chuyển khoản");
    if (named.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(named.draft.customerName).toBe("");
    const conflict = parse("bán điện thoại iPhone 13 trả đủ còn nợ 2tr");
    expect(conflict.ok).toBe(false);
    expect(conflict.warnings.join(" ")).toContain("mâu thuẫn");
    if (conflict.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(conflict.draft.debt).toBe(2000000);
  });

  it("(2) nhập hàng chi/thu + chi tiền hàng: cash danh mục nhập hàng, không import", () => {
    for (const [cmd, kind] of [
      ["nhập hàng chi 5tr tiền mặt", "chi"],
      ["nhập hàng thu 5tr chuyển khoản", "thu"],
      ["nhập hàng chi tiền 5tr", "chi"],
      ["nhập hàng, chi 5tr tiền mặt", "chi"],
      ["mua hàng chi 5tr tiền mặt", "chi"],
      ["chi tiền hàng 5tr tiền mặt", "chi"],
      ["nhap hang chi 5tr tien mat", "chi"],
      ["nhap hang thu 5tr", "thu"],
      ["chi tien hang 5tr", "chi"],
      ["nhập kho chi 5tr tiền mặt", "chi"],
      ["chi tiền nhập kho 5tr", "chi"],
    ] as const) {
      const r = parse(cmd);
      expect(r.intent, cmd).toBe("cash-draft");
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "cash") throw new Error("không phải nháp thu/chi");
      expect(r.draft.kind, cmd).toBe(kind);
      expect(r.draft.amount, cmd).toBe(5000000);
      expect(r.draft.category, cmd).toBe("inventory_purchase");
      expect(r.draft.note, cmd).toContain(`ghi ${kind} · nhập hàng`);
    }
    // Vòng 2 checker: "thu tiền hàng" là tiền bán hàng -> guide giỏ/đơn,
    // không quỹ tay; chi tiền hàng ở trên vẫn quỹ nhập hàng.
    expect(parse("thu tiền hàng 5tr chuyển khoản").intent).toBe("guide");
    // SALES: vẫn route cash (bị chặn ghi quỹ), không rơi import
    const s = parse("nhập hàng chi 5tr tiền mặt", sales);
    expect(s.intent).toBe("cash-draft");
    expect(s.ok).toBe(false);
    expect(parse("chi tiền hàng 5tr", sales).intent).toBe("cash-draft");
    // Ghi nhanh/bộ nhớ cấu trúc cùng route cash nhập hàng
    expect(sanitizeRobotMemory("nhập hàng chi CAP-TEST", dataset)).toBe("ghi chi · nhập hàng · CAP-TEST");
    expect(sanitizeRobotMemory("nhập hàng thu", dataset)).toBe("ghi thu · nhập hàng");
    expect(sanitizeRobotMemory("chi tiền hàng", dataset)).toBe("ghi chi · nhập hàng");
    expect(migrateRobotMemoryEntries([{ text: "nhập hàng chi 5tr", at: 1 }], dataset)[0].text).toBe("ghi chi nhập hàng");
    expect(migrateRobotQuickNotes([{ text: "chi tiền hàng 5tr", at: 1 }], dataset)[0].text).toBe("ghi chi · nhập hàng");
    // Nhập kho thật (món/SKU/số lượng/vốn) vẫn import, không bị cash cướp
    expect(parse("nhập hàng dây sạc mã CAP-01 số lượng 5 vốn 60k giá bán 150k").intent).toBe("import");
    expect(parse("nhập hàng mã CAP-01 số lượng 5 vốn 60k chi 300k").intent).toBe("import");
    expect(parse("nhập phụ kiện dây sạc mã CAP-01 số lượng 5 vốn 60k giá bán 150k").intent).toBe("import");
  });
});

describe("Robot nội bộ — sửa NO-GO động từ đưa/gửi/nhận/chuyển khoản/ck + giá khách/số trần", () => {
  it("(1) đưa/gửi/nhận/chuyển khoản/ck + đủ/hết: paid=total, debt 0, cắt khỏi tên, không bắt tên/SĐT", () => {
    for (const cmd of [
      "bán điện thoại iPhone 13 khách chuyển khoản đủ",
      "bán điện thoại iPhone 13 khách ck đủ",
      "bán điện thoại iPhone 13 khách đưa đủ",
      "bán điện thoại iPhone 13 khách gửi đủ",
      "bán điện thoại iPhone 13 khách nhận đủ",
      "bán điện thoại iPhone 13 đưa tiền đủ",
      "bán điện thoại iPhone 13 đã chuyển khoản đủ",
      "bán điện thoại iPhone 13 ck hết",
      "bán điện thoại iPhone 13 chuyển khoản hết",
      "ban dien thoai iphone 13 khach chuyen khoan du",
      "ban dien thoai iphone 13 khach dua du",
      "ban dien thoai iphone 13 ck du",
      "bán điện thoại iPhone 13 khách Hùng chuyển khoản đủ",
    ]) {
      const r = parse(cmd);
      expect(r.intent, cmd).toBe("sale-phone");
      expect(r.ok, cmd).toBe(true);
      expect(r.warnings.join(" "), cmd).not.toContain("bắt buộc tên hoặc SĐT");
      if (r.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
      expect(r.draft.paid, cmd).toBe(11500000);
      expect(r.draft.debt, cmd).toBe(0);
      expect(r.draft.customerName, cmd).not.toMatch(/Đưa|Gửi|Nhận|Chuyển|Khoản|Ck/i);
    }
    expect(parse("bán điện thoại iPhone 13 khách chuyển khoản đủ", sales).ok).toBe(true);
    const named = parse("bán điện thoại iPhone 13 khách Hùng chuyển khoản đủ");
    if (named.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(named.draft.customerName).toContain("Hùng");
    // Phủ định không thành đủ; số tiền cụ thể thắng chữ đủ; đủ + còn nợ là mâu thuẫn
    for (const cmd of [
      "bán điện thoại iPhone 13 chưa chuyển khoản đủ",
      "bán điện thoại iPhone 13 không ck đủ",
      "bán điện thoại iPhone 13 chưa đưa đủ trả trước 5tr",
    ]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(false);
      if (r.draft?.type === "sale-phone") {
        expect(r.draft.debt, cmd).toBeGreaterThan(0);
        expect(r.draft.customerName, cmd).toBe("");
      }
    }
    const partial = parse("bán điện thoại iPhone 13 ck đủ 5tr");
    expect(partial.ok).toBe(false);
    if (partial.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(partial.draft.paid).toBe(5000000);
    expect(partial.draft.debt).toBe(6500000);
    const conflict = parse("bán điện thoại iPhone 13 chuyển khoản đủ còn nợ 2tr");
    expect(conflict.ok).toBe(false);
    expect(conflict.warnings.join(" ")).toContain("mâu thuẫn");
  });

  it("(2) đưa/gửi/nhận/chuyển khoản/ck + trước/số tiền: paid đúng số, nợ không tên thật bị chặn", () => {
    for (const cmd of [
      "bán điện thoại iPhone 13 khách đưa 5tr",
      "bán điện thoại iPhone 13 khách đưa trước 5tr",
      "bán điện thoại iPhone 13 khách gửi 5tr",
      "bán điện thoại iPhone 13 khách gửi trước 5tr",
      "bán điện thoại iPhone 13 khách nhận 5tr",
      "bán điện thoại iPhone 13 khách nhận trước 5tr",
      "bán điện thoại iPhone 13 khách chuyển khoản 5tr",
      "bán điện thoại iPhone 13 khách chuyển khoản trước 5tr",
      "bán điện thoại iPhone 13 khách ck 5tr",
      "bán điện thoại iPhone 13 khách ck trước 5tr",
      "bán điện thoại iPhone 13 đưa tiền 5tr",
      "bán điện thoại iPhone 13 đã đưa 5tr",
      "ban dien thoai iphone 13 khach gui truoc 5tr",
    ]) {
      const r = parse(cmd);
      expect(r.intent, cmd).toBe("sale-phone");
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toContain("bắt buộc tên hoặc SĐT");
      if (r.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
      expect(r.draft.paid, cmd).toBe(5000000);
      expect(r.draft.debt, cmd).toBe(6500000);
      expect(r.draft.customerName, cmd).toBe("");
    }
    // Đủ tổng bằng số tiền: nợ 0, không bắt tên
    for (const cmd of [
      "bán điện thoại iPhone 13 khách đưa 11tr5",
      "bán điện thoại iPhone 13 ck 11.500.000",
      "bán điện thoại iPhone 13 khách nhận 11500k",
    ]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
      expect(r.draft.paid, cmd).toBe(11500000);
      expect(r.draft.debt, cmd).toBe(0);
      expect(r.draft.customerName, cmd).toBe("");
    }
    // Tên thật/SĐT thật + động từ mới vẫn ghi nợ được, tên cắt đúng
    const real = parse("bán điện thoại iPhone 13 khách Hùng đưa 5tr hẹn 30/12");
    expect(real.ok).toBe(true);
    if (real.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(real.draft.customerName).toContain("Hùng");
    expect(real.draft.customerName).not.toMatch(/Đưa/i);
    expect(parse("bán điện thoại iPhone 13 sdt 0984847573 ck 5tr").ok).toBe(true);
    // Chưa/hẹn đưa không thành đã thu; đưa trước thiếu số tiền bị chặn, không thành tên
    const notYet = parse("bán điện thoại iPhone 13 khách chưa đưa 5tr");
    if (notYet.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(notYet.draft.paid).toBe(0);
    expect(notYet.ok).toBe(false);
    const promised = parse("bán điện thoại iPhone 13 khách hẹn đưa 5tr");
    if (promised.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(promised.draft.paid).toBe(0);
    const noAmount = parse("bán điện thoại iPhone 13 khách đưa trước");
    expect(noAmount.ok).toBe(false);
    expect(noAmount.warnings.join(" ")).toMatch(/thiếu số tiền/i);
    if (noAmount.draft?.type === "sale-phone") expect(noAmount.draft.customerName).toBe("");
    // Tiền đưa/ck hậu tố hỏng bị chặn
    for (const cmd of [
      "bán điện thoại iPhone 13 khách đưa 11500k5",
      "bán điện thoại iPhone 13 ck 5tr5x",
      "bán điện thoại iPhone 13 chuyển khoản 11500k5",
      "bán điện thoại iPhone 13 gửi trước 5trxyz",
    ]) {
      expect(parse(cmd).ok, cmd).toBe(false);
    }
    // Phiếu: đưa/ck trước là trả trước, không thành giá khách/tên khách
    const ticket = parse("tạo phiếu iPhone 13 thay màn hình khách 550k khách đưa trước 200k");
    if (ticket.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(ticket.draft.ticket.paidBefore).toBe(200000);
    expect(ticket.draft.total).toBe(550000);
    expect(ticket.draft.remaining).toBe(350000);
    expect(ticket.draft.ticket.customerName).toBe("");
    const ticket2 = parse("tạo phiếu iPhone 13 thay màn hình khách 550k ck trước 200k");
    if (ticket2.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(ticket2.draft.ticket.paidBefore).toBe(200000);
  });

  it("(3) giá khách/số trần bán máy: cảnh báo khác giá kho, giỏ dùng giá kho, tiền hỏng chặn", () => {
    for (const cmd of [
      "bán điện thoại iPhone 13 khách 11tr trả đủ",
      "bán điện thoại iPhone 13 giá khách 11tr trả đủ",
      "bán điện thoại iPhone 13 khách 11000k trả đủ",
      "bán điện thoại iPhone 13 khách 11.000.000 trả đủ",
      "bán điện thoại iPhone 13 11tr trả đủ",
      "bán điện thoại iPhone 13 11000000 trả đủ",
      "bán điện thoại iPhone 13 11.000.000 trả đủ",
    ]) {
      const r = parse(cmd);
      expect(r.intent, cmd).toBe("sale-phone");
      expect(r.ok, cmd).toBe(true);
      expect(r.warnings.join(" "), cmd).toContain("khác giá kho 11.500.000");
      if (r.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
      expect(r.draft.total, cmd).toBe(11500000);
      expect(r.draft.paid, cmd).toBe(11500000);
      expect(r.draft.debt, cmd).toBe(0);
    }
    // Bằng giá kho / dung lượng / giảm giá / tiền đưa không cảnh báo giá
    for (const cmd of [
      "bán điện thoại iPhone 13 khách 11tr5 trả đủ",
      "bán điện thoại iPhone 13 11tr5 trả đủ",
      "bán điện thoại iPhone 13 128gb trả đủ",
      "bán điện thoại iPhone 13 giảm 500k trả đủ",
      "bán điện thoại iPhone 13 khách đưa 11tr5",
    ]) {
      expect(parse(cmd).warnings.join(" "), cmd).not.toContain("khác giá kho");
    }
    // Giá khách/số trần hậu tố hỏng bị chặn, không rơi về giá kho lặng lẽ
    for (const cmd of [
      "bán điện thoại iPhone 13 khách 11500k5 trả đủ",
      "bán điện thoại iPhone 13 giá khách 11500k5 trả đủ",
      "bán điện thoại iPhone 13 11500k5 trả đủ",
      "bán điện thoại iPhone 13 khách 11tr5x trả đủ",
    ]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toMatch(/hậu tố|ghi sai/i);
    }
  });

  it("(4) giá khách/số trần phụ kiện: cảnh báo khác giá kho, tiền hỏng chặn, đưa thiếu chặn thu đủ", () => {
    for (const cmd of [
      "bán dây sạc khách 100k",
      "bán dây sạc giá khách 100k",
      "bán dây sạc khách 100",
      "bán dây sạc 100k",
      "bán dây sạc 100000",
      "bán dây sạc 100",
    ]) {
      const r = parse(cmd);
      expect(r.intent, cmd).toBe("sale-accessory");
      expect(r.ok, cmd).toBe(true);
      expect(r.warnings.join(" "), cmd).toContain("khác giá kho 150.000");
      if (r.draft?.type !== "sale-accessory") throw new Error("không phải nháp bán phụ kiện");
      expect(r.draft.total, cmd).toBe(150000);
      expect(r.draft.customerName, cmd).toBe("");
    }
    for (const cmd of [
      "bán dây sạc khách 150k",
      "bán dây sạc 150k",
      "bán dây sạc giảm 50k",
      "bán dây sạc khách đưa 150k",
      "bán dây sạc khách ck đủ",
      "bán cường lực iPhone 13",
      "bán 2 dây sạc",
    ]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(true);
      expect(r.warnings.join(" "), cmd).not.toContain("khác giá kho");
    }
    for (const cmd of [
      "bán dây sạc khách 100kxyz",
      "bán dây sạc giá khách 100k5",
      "bán dây sạc 100kxyz",
      "bán dây sạc khách đưa 100k5",
    ]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toMatch(/hậu tố|ghi sai/i);
    }
    // Phụ kiện đưa một phần: thu đủ 100%, còn thiếu thì chặn, tên không nuốt động từ
    const partial = parse("bán dây sạc khách đưa 100k");
    expect(partial.ok).toBe(false);
    expect(partial.warnings.join(" ")).toContain("thu đủ 100%");
    if (partial.draft?.type === "sale-accessory") expect(partial.draft.customerName).toBe("");
  });

  it("(5) probe biên: ck: số tiền, tiền mặt đủ, giá tổng nhiều món, type-c, tên Nhân/Trà", () => {
    const colon = parse("bán điện thoại iPhone 13 khách Hùng ck:5tr");
    expect(colon.ok).toBe(true);
    if (colon.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(colon.draft.paid).toBe(5000000);
    expect(parse("bán điện thoại iPhone 13 nhận tiền mặt đủ").ok).toBe(true);
    expect(parse("bán điện thoại iPhone 13 khách gửi tiền mặt đủ").ok).toBe(true);
    // Giá ghi bằng tổng giỏ nhiều món / tổng theo số lượng: không cảnh báo oan
    expect(parse("bán dây sạc và cường lực iPhone 13 khách 240k").warnings.join(" ")).not.toContain("khác giá kho");
    expect(parse("bán 2 dây sạc khách 300k").warnings.join(" ")).not.toContain("khác giá kho");
    // Giá sau type-c vẫn cảnh báo khác kho; tiền hỏng sau type-c vẫn chặn
    expect(parse("bán dây sạc type-c 100k").warnings.join(" ")).toContain("khác giá kho 150.000");
    expect(parse("bán dây sạc type-c 100kxyz").ok).toBe(false);
    // Tên thật Nhân/Trà không bị động từ nhận/trả nuốt
    for (const cmd of ["bán điện thoại iPhone 13 khách Nhân đưa 5tr", "bán điện thoại iPhone 13 khách Trà ck 5tr"]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type === "sale-phone") expect(r.draft.customerName, cmd).toMatch(/Nhân|Trà/);
    }
    // Phương thức trần / nhận máy / đưa vào giỏ không thành paid/tên
    const methodOnly = parse("bán điện thoại iPhone 13 khách chuyển khoản");
    expect(methodOnly.ok).toBe(false);
    if (methodOnly.draft?.type === "sale-phone") {
      expect(methodOnly.draft.paid).toBe(0);
      expect(methodOnly.draft.customerName).toBe("");
    }
    expect(parse("bán dây sạc đưa vào giỏ").ok).toBe(true);
  });
});

describe("Robot nội bộ — sửa NO-GO số trần sau model + nhãn ck:/chuyển khoản:/đưa: đủ", () => {
  it("(1) số trần nguyên chữ số ngay sau model: cảnh báo khác giá kho mọi dạng trả/ck/đưa", () => {
    // Không có chữ "điện thoại/máy" chen giữa "bán" và số trần:
    // "bán iPhone 13 11000000" — số trần là giá ghi, khác giá kho
    // 11.500.000 thì cảnh báo, giỏ/tổng vẫn giá kho, ok vẫn qua.
    for (const cmd of [
      "bán iPhone 13 11000000 trả đủ",
      "bán iPhone 13 11000000 ck đủ",
      "bán iPhone 13 11000000 đưa đủ",
      "bán iPhone 13 11000000 chuyển khoản đủ",
      "bán iPhone 13 11000000 gửi đủ",
      "bán iPhone 13 11000000 nhận đủ",
      "bán iPhone 13 11000000 khách Hùng trả 5tr",
      "bán iPhone 13 11000000 khách Hùng ck 5tr",
      "bán iPhone 13 11000000 khách Hùng đưa 5tr",
      "bán iPhone 13 11000000 khách Hùng trả trước 5tr",
      "bán iPhone 13 11000000 khách Hùng ck:5tr",
      "bán iPhone 13 11000000 khách Hùng đưa: 5tr",
      "ban iphone 13 11000000 tra du",
      "ban iphone 13 11000000 ck du",
      "bán iPhone 13 11.000.000 trả đủ",
      "bán iPhone 13 11.000.000 ck đủ",
      "bán iPhone 13 11000000 giảm 500k trả đủ",
      "bán iPhone 13 128gb 11000000 trả đủ",
    ]) {
      const r = parse(cmd);
      expect(r.intent, cmd).toBe("sale-phone");
      expect(r.warnings.join(" "), cmd).toContain("khác giá kho 11.500.000");
      if (r.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
      expect(r.draft.total, cmd).toBe(11500000);
    }
    // Trả đủ các dạng: paid = giá kho, nợ 0, không bắt tên/SĐT
    for (const cmd of [
      "bán iPhone 13 11000000 trả đủ",
      "bán iPhone 13 11000000 ck đủ",
      "bán iPhone 13 11000000 đưa đủ",
    ]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
      expect(r.draft.paid, cmd).toBe(11500000);
      expect(r.draft.debt, cmd).toBe(0);
    }
    // Trả một phần có tên thật: paid đúng số, còn nợ theo giá kho
    const partial = parse("bán iPhone 13 11000000 khách Hùng đưa 5tr");
    expect(partial.ok).toBe(true);
    if (partial.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(partial.draft.paid).toBe(5000000);
    expect(partial.draft.debt).toBe(6500000);
    expect(partial.draft.customerName).toContain("Hùng");
    // Bằng giá kho thì không cảnh báo oan; số lượng bán vẫn là số lượng
    expect(parse("bán iPhone 13 11500000 trả đủ").warnings.join(" ")).not.toContain("khác giá kho");
    expect(parse("bán 2 dây sạc").ok).toBe(true);
    expect(parse("bán 2 dây sạc").warnings.join(" ")).not.toContain("khác giá kho");
    // Số trần dính chữ lạ sau model: chặn hậu tố hỏng, không lặng lẽ giá kho
    const malformed = parse("bán iPhone 13 11000000x trả đủ");
    expect(malformed.ok).toBe(false);
    expect(malformed.warnings.join(" ")).toMatch(/hậu tố|ghi sai/i);
  });

  it("(2) ck:/chuyển khoản:/đưa: đủ (kể cả trả:/gửi:/nhận:) -> paid đủ, nợ 0, không bắt tên/SĐT", () => {
    for (const cmd of [
      "bán iPhone 13 ck: đủ",
      "bán iPhone 13 chuyển khoản: đủ",
      "bán iPhone 13 đưa: đủ",
      "bán iPhone 13 trả: đủ",
      "bán iPhone 13 gửi: đủ",
      "bán iPhone 13 nhận: đủ",
      "bán iPhone 13 thu: đủ",
      "bán iPhone 13 thanh toán: đủ",
      "bán iPhone 13 ck:đủ",
      "bán iPhone 13 ck : đủ",
      "bán iPhone 13 chuyển khoản : đủ",
      "bán iPhone 13 ck: hết",
      "bán iPhone 13 đưa: toàn bộ",
      "bán iPhone 13 khách Hùng ck: đủ",
      "ban iphone 13 ck: du",
      "ban iphone 13 chuyen khoan: du",
      "ban iphone 13 dua: du",
      "bán iPhone 13 11000000 ck: đủ",
      "bán iPhone 13 11000000 đưa: đủ",
      "bán iPhone 13 11000000 chuyển khoản: đủ",
    ]) {
      const r = parse(cmd);
      expect(r.intent, cmd).toBe("sale-phone");
      expect(r.ok, cmd).toBe(true);
      expect(r.warnings.join(" "), cmd).not.toContain("bắt buộc tên hoặc SĐT");
      if (r.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
      expect(r.draft.paid, cmd).toBe(11500000);
      expect(r.draft.debt, cmd).toBe(0);
      expect(r.draft.customerName, cmd).not.toMatch(/Đưa|Gửi|Nhận|Chuyển|Khoản|Ck/i);
    }
    expect(parse("bán iPhone 13 ck: đủ", sales).ok).toBe(true);
    const named = parse("bán iPhone 13 khách Hùng ck: đủ");
    if (named.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(named.draft.customerName).toContain("Hùng");
    // Số trần + nhãn đủ: vẫn cảnh báo khác giá kho, paid theo giá kho
    expect(parse("bán iPhone 13 11000000 ck: đủ").warnings.join(" ")).toContain("khác giá kho 11.500.000");
    // Phủ định không thành đủ; đủ + còn nợ là mâu thuẫn; số tiền cụ thể thắng chữ đủ
    for (const cmd of ["bán iPhone 13 chưa ck: đủ", "bán iPhone 13 không đưa: đủ"]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(false);
      if (r.draft?.type === "sale-phone") expect(r.draft.paid, cmd).toBe(0);
    }
    const conflict = parse("bán iPhone 13 ck: đủ còn nợ 2tr");
    expect(conflict.ok).toBe(false);
    expect(conflict.warnings.join(" ")).toContain("mâu thuẫn");
    const partial = parse("bán iPhone 13 khách Hùng ck: đủ 5tr");
    if (partial.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(partial.draft.paid).toBe(5000000);
    expect(partial.draft.debt).toBe(6500000);
    // Nhãn + số tiền vẫn paid đúng số (đã có ck:5tr, giữ hồi quy)
    const amount = parse("bán iPhone 13 khách Hùng đưa: 5tr");
    expect(amount.ok).toBe(true);
    if (amount.draft?.type !== "sale-phone") throw new Error("không phải nháp bán máy");
    expect(amount.draft.paid).toBe(5000000);
    // Phụ kiện nhãn đủ: qua, không cảnh báo nợ
    expect(parse("bán dây sạc ck: đủ").ok).toBe(true);
    expect(parse("bán dây sạc đưa: đủ").ok).toBe(true);
  });
});

describe("Robot BẢN1834 — đóng/mở lại không giữ tab/kết quả cũ (hồi quy anh báo)", () => {
  it("mọi đường đóng/mở đi qua reset phiên: tab Lệnh, lệnh/preview/log/ép loại/tìm phiếu/ghi nhanh trống", () => {
    const ui = read("components/robot-internal.tsx");
    // Một đường reset duy nhất + một đường mở + một đường đóng.
    expect(ui).toContain("const resetRobotSession = () => {");
    expect(ui).toContain("const openRobot = () => {");
    expect(ui).toContain("const closeRobot = () => {");
    const resetBlock = ui.slice(ui.indexOf("const resetRobotSession"), ui.indexOf("const openRobot"));
    for (const frag of [
      'setTab("command")', 'setCommand("")', 'setForce("AUTO")', "setPreview(null)",
      "setLog([])", 'setTicketQuery("")', 'setQuickNote("")', "setMemoryOpen(false)",
      "setHistoryVisible(30)", "setNotesVisible(30)", "executingRef.current = false",
      "resetDuplicateGuard()",
    ]) expect(resetBlock, frag).toContain(frag);
    // Reset phiên KHÔNG xóa bộ nhớ không giới hạn / ghi nhanh đã lưu / bật-tắt / giọng nói.
    for (const frag of ["setHistory(", "setNotes(", "setEnabled(", "setVoiceOn(", "removeItem"])
      expect(resetBlock, frag).not.toContain(frag);
    // Không còn setOpen trần ngoài openRobot/closeRobot (đóng X, onRequestClose,
    // điều hướng, nháp phiếu/bán/nhập/thu-chi, thông báo, bảng phiếu, Lắc đều reset).
    expect(ui.match(/setOpen\(true\)/g)).toHaveLength(1);
    expect(ui.match(/setOpen\(false\)/g)).toHaveLength(1);
    expect(ui).toContain("onRequestClose={closeRobot}");
    expect((ui.match(/closeRobot\(\)/g) ?? []).length).toBeGreaterThanOrEqual(6);
    expect(ui).toContain("openRobot();");
    // Phiên mới remount vùng cuộn (không giữ vị trí cuộn/kết quả cũ).
    expect(ui).toContain("robotSession");
    expect(ui).toMatch(/key=\{`robot-session-\$\{robotSession\}`\}/);
  });

  it("sửa lệnh/ép loại xóa preview cũ ngay, kết quả luôn của lệnh mới", () => {
    const ui = read("components/robot-internal.tsx");
    const updateBlock = ui.slice(ui.indexOf("const updateCommand"), ui.indexOf("const speak"));
    expect(updateBlock).toContain("setPreview(null)");
    expect(updateBlock).toContain('setTab("command")');
    expect(ui).toContain("const changeForce = (f: RobotForceIntent) => {");
    expect(ui).toContain("onPress={() => changeForce(f.key)}");
    // Hỏi/Thực hiện trả lời tại chỗ hiện preview của đúng lệnh vừa chạy.
    expect(ui).toContain("setPreview(result);");
  });

  it("toàn bộ họ câu lệnh nhận diện đúng intent sau reset (không dính lệnh trước)", () => {
    const cases: Array<[string, string]> = [
      ["Mở Kho hàng", "navigate"],
      ["Tạo phiếu thay pin iPhone 13 khách 550k", "ticket"],
      ["Bán dây sạc", "sale-accessory"],
      ["Bán điện thoại iPhone 13 trả đủ", "sale-phone"],
      ["Nhập phụ kiện dây sạc mã CAP-01 số lượng 5 vốn 60k giá bán 150k", "import"],
      ["Chi điện nước 200k tiền mặt", "cash-draft"],
      ["Ghi thu khác 100k tiền mặt", "cash-draft"],
      ["Hỏi tồn pin iPhone 13", "query-stock"],
      ["Công nợ", "query-debt"],
      ["Báo cáo", "query-report"],
    ];
    for (const [cmd, intent] of cases) expect(parse(cmd).intent, cmd).toBe(intent);
  });
});

describe("Robot ma trận lệnh toàn app — lộn xộn/thừa/thiếu (28/12 tối)", () => {
  it("thu nợ/trả nợ/thu tiền phiếu KHÔNG thành ghi quỹ tay (chống nhân đôi tiền)", () => {
    for (const cmd of ["thu nợ anh Hùng 200k", "khách trả nợ 200k", "anh Hùng trả nợ 200k tiền mặt", "thu tiền phiếu anh Hùng 200k", "thu thêm tiền đơn anh Hùng 200k"]) {
      const r = parse(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.intent, cmd).not.toBe("cash-draft");
      expect(r.warnings.join(" ") + r.answer, cmd).toMatch(/không ghi quỹ tay|giỏ|Đơn hàng|Khách & Công nợ/);
      expect(r.navigate?.route, cmd).toBeTruthy();
    }
    // Thu/chi tay thật vẫn cash
    expect(parse("ghi thu khác 100k tiền mặt").intent).toBe("cash-draft");
    expect(parse("góp vốn 10tr tiền mặt").intent).toBe("cash-draft");
    expect(parse("rút vốn 2tr tiền mặt").intent).toBe("cash-draft");
  });

  it("bảo hành/thông báo/việc cần làm/yêu cầu khách/phiếu chờ lấy đúng intent, không rơi tồn kho/phiếu nháp", () => {
    expect(parse("bảo hành sắp hết").intent).toBe("query-warranty");
    expect(parse("phiếu sắp hết bảo hành").intent).toBe("query-warranty");
    expect(parse("tra bảo hành 0984847573").intent).toBe("query-warranty");
    expect(parse("kiểm tra bảo hành 0984847573").draft).toBeNull();
    expect(parse("thông báo").intent).toBe("query-notifications");
    expect(parse("việc cần làm").intent).toBe("query-notifications");
    expect(parse("yêu cầu khách chờ xác nhận").intent).toBe("query-notifications");
    expect(parse("phiếu nào chờ lấy").intent).toBe("query-tickets");
    expect(parse("phiếu chờ lấy máy").answer).toMatch(/chờ|Hùng/);
    // Sắp hết hàng thật vẫn low-stock
    expect(parse("hàng sắp hết").intent).toBe("query-low-stock");
  });

  it("hỏi tiền/nợ/lãi/số dư/hôm nay + tìm phiếu/khách/đơn + máy còn không", () => {
    for (const cmd of ["lãi bao nhiêu", "lợi nhuận kỳ này", "số dư quỹ", "quỹ còn bao nhiêu", "hôm nay thu bao nhiêu"])
      expect(parse(cmd).intent, cmd).toMatch(/query-(report|revenue)/);
    expect(parse("lãi bao nhiêu", sales).ok).toBe(false);
    for (const cmd of ["ai đang nợ", "khách nào nợ", "nợ bao nhiêu"])
      expect(parse(cmd).intent, cmd).toBe("query-debt");
    expect(parse("tìm phiếu anh Hùng").navigate?.route).toBe("/(tabs)/repairs");
    expect(parse("tìm khách anh Hùng").navigate?.route).toBe("/(tabs)/customers");
    expect(parse("tìm đơn anh Hùng").navigate?.route).toBe("/(tabs)/orders");
    expect(parse("iPhone 13 còn máy không").intent).toMatch(/query-(stock|price)/);
    expect(parse("mở đơn").navigate?.route).toBe("/(tabs)/orders");
    expect(parse("xem khách").navigate?.route).toBe("/(tabs)/customers");
    expect(parse("mở tài khoản").navigate?.route).toBe("/(tabs)/accounts");
    expect(parse("mở hệ thống").navigate?.route).toBe("/(tabs)/system");
  });

  it("chức năng Robot không tự làm: chỉ hướng màn đúng, không nháp/không đoán giá", () => {
    const cases: Array<[string, string]> = [
      ["hủy đơn anh Hùng", "/(tabs)/orders"], ["hoàn tiền đơn anh Hùng 200k", "/(tabs)/orders"],
      ["trả hàng dây sạc", "/(tabs)/orders"], ["xóa phiếu anh Hùng", "/(tabs)/repairs"],
      ["sửa giá dây sạc 160k", "/(tabs)/inventory"], ["cập nhật tồn dây sạc 20", "/(tabs)/inventory"],
      ["sao lưu dữ liệu", "/(tabs)/backup"], ["khôi phục dữ liệu", "/(tabs)/backup"],
      ["đăng xuất", "/(tabs)/system"], ["đổi PIN", "/(tabs)/system"],
      ["trả máy phiếu anh Hùng", "/(tabs)/repairs"],
    ];
    for (const [cmd, route] of cases) {
      const r = parse(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.navigate?.route, cmd).toBe(route);
      expect(r.answer + r.warnings.join(" "), cmd).toMatch(/Robot không tự|anh tự|Đã trả máy/);
    }
  });

  it("lộn xộn: số lượng không thành giá, nhiều món không mất món, đưa vào giỏ là bán", () => {
    const a = parse("robot ơi bán cho khách 1 dây sạc đi");
    expect(a.ok).toBe(true); expect(a.warnings.join(" ")).not.toContain("1.000đ");
    const b = parse("bán 2 dây sạc 1 sim");
    if (b.draft?.type !== "sale-accessory") throw new Error("không phải nháp bán");
    expect(b.draft.items.map((x) => x.sku).sort()).toEqual(["CAP-TEST", "SIM-TEST"]);
    expect(b.draft.items.find((x) => x.sku === "CAP-TEST")?.qty).toBe(2);
    expect(parse("đưa dây sạc vào giỏ bán nhanh").intent).toBe("sale-accessory");
    expect(parse("thêm dây sạc vào giỏ").intent).toBe("sale-accessory");
  });

  it("nhập/thêm hàng đúng loại: cường lực/SIM không thành điện thoại, thêm+vốn là nhập", () => {
    const cl = parse("nhập cường lực iPhone 13 vốn 40k giá bán 90k");
    if (cl.draft?.type !== "import") throw new Error("không phải nháp nhập");
    expect(cl.draft.kind).toBe("cuong_luc"); expect(cl.ok).toBe(true);
    const sim = parse("nhập sim số lượng 10 vốn 30k giá bán 80k");
    if (sim.draft?.type !== "import") throw new Error("không phải nháp nhập");
    expect(sim.draft.kind).toBe("sim"); expect(sim.draft.qty).toBe(10);
    expect(parse("thêm hàng dây sạc số lượng 5 vốn 60k").intent).toBe("import");
    expect(parse("thêm cường lực iPhone 13 gốc 40k khách 90k").intent).toBe("import");
    const them = parse("nhập thêm dây sạc số lượng 5 vốn 60k");
    if (them.draft?.type !== "import") throw new Error("không phải nháp nhập");
    expect(them.draft.qty).toBe(5);
    expect(them.draft.name.toLowerCase()).not.toContain("thêm");
  });

  it("đa ý lộn xộn bị chặn tách lệnh, một ý nhiều món vẫn qua; tiếp nhận là phiếu; trợ giúp", () => {
    for (const cmd of ["tạo phiếu iPhone 13 thay pin khách 650k rồi bán dây sạc", "chi điện nước 200k và thu khác 100k", "nhập dây sạc vốn 60k rồi bán dây sạc"]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(false); expect(r.draft, cmd).toBeNull();
      expect(r.warnings.join(" "), cmd).toContain("tách");
    }
    expect(parse("bán dây sạc và cường lực iPhone 13").ok).toBe(true);
    expect(parse("tiếp nhận iPhone 13 pin chai khách 650k").intent).toBe("ticket");
    const help = parse("robot làm được gì");
    expect(help.intent).toBe("help"); expect(help.answer).toContain("tạo phiếu");
    expect(parse("trợ giúp").intent).toBe("help");
  });
});

describe("Robot mẫu phiếu tiếp nhận — tab riêng + linh kiện bật/tắt (28/12 tối)", () => {
  const filled4 = [
    "THÔNG TIN PHIẾU",
    "Khách: Chị Lan Anh",
    "SĐT: 0912345678",
    "IMEI: 353456789012345",
    "Thiết bị: iPhone 13 Pro",
    "Tiền công: 100.000",
    "Giảm giá: 50.000",
    "",
    "Linh kiện 1",
    "Tên linh kiện: Pin iPhone 13 Pro",
    "Yêu cầu thay: Thay pin mới",
    "Nguồn: Trong kho",
    "Mã kho: PIN-IP13P-TEST",
    "Giá gốc: 500.000",
    "Giá khách: 700.000",
    "Trạng thái: Còn hàng",
    "",
    "Linh kiện 2",
    "Tên linh kiện: Màn hình zin",
    "Yêu cầu thay: Thay màn hình",
    "Nguồn: Ngoài kho",
    "Mã kho:",
    "Giá gốc: 1.200.000",
    "Giá khách: 1.800.000",
    "Trạng thái: Đã đặt hàng",
    "",
    "Linh kiện 3",
    "Tên linh kiện: Loa trong",
    "Yêu cầu thay: Thay loa",
    "Nguồn: Trong kho",
    "Mã kho: LOA-KHONG-CO",
    "Giá gốc: 150.000",
    "Giá khách: 350.000",
    "Trạng thái: Chờ kiểm kho",
    "",
    "Linh kiện 4",
    "Tên linh kiện: Mic",
    "Yêu cầu thay: Thay mic",
    "Nguồn: [Trong kho / Ngoài kho]",
    "Mã kho:",
    "Giá gốc: 80.000",
    "Giá khách: 250.000",
    "Trạng thái: Chưa chọn nguồn",
    "",
    "[+ Thêm linh kiện]",
  ].join("\n");

  it("mẫu nguyên văn: THÔNG TIN PHIẾU + Linh kiện 1-4 + [+ Thêm linh kiện], ép Phiếu hay Tự động đều ra phiếu", async () => {
    const mod = await import("../features/ai-bot/robot-intent");
    const tpl = (mod as any).ROBOT_TICKET_TEMPLATE_TEXT as string;
    expect(tpl).toContain("THÔNG TIN PHIẾU\nKhách:\nSĐT:\nIMEI:\nThiết bị:");
    for (const n of [1, 2, 3, 4]) {
      expect(tpl).toContain(`Linh kiện ${n}\nTên linh kiện:\nYêu cầu thay:\nNguồn: [Trong kho / Ngoài kho]\nMã kho:\nGiá gốc:\nGiá khách:\nTrạng thái:`);
    }
    expect(tpl.trimEnd().endsWith("[+ Thêm linh kiện]")).toBe(true);
    expect(parseRobotCommand(filled4, admin, { forceIntent: "ticket" }).intent).toBe("ticket");
    expect(parse(filled4).intent).toBe("ticket");
  });

  it("điền đủ 4 linh kiện: khách/SĐT/IMEI/thiết bị + tên/yêu cầu/nguồn/mã/giá/trạng thái, chờ khớp không xuất kho, tổng = giá khách + công − giảm", () => {
    const r = parse(filled4);
    if (r.draft?.type !== "ticket") throw new Error("không phải nháp phiếu mẫu");
    const t = r.draft.ticket;
    expect(t.customerName).toBe("Chị Lan Anh");
    expect(t.customerPhone).toBe("0912345678");
    expect(t.imei).toBe("353456789012345");
    expect(t.model).toBe("iPhone 13 Pro");
    expect(t.parts).toHaveLength(4);
    // Pin trong kho: giá gốc + giá khách lấy từ kho (luật pin), không giá ghi tay.
    expect(t.parts[0]).toMatchObject({ where: "trong kho", sku: "PIN-IP13P-TEST", cost: 580000, sale: 850000, request: "Thay pin mới", status: "Còn hàng" });
    expect(t.parts[0].productId).toBe("p_pin13p");
    expect(t.parts[1]).toMatchObject({ name: "Màn hình zin", where: "ngoài kho", productId: null, cost: 1200000, sale: 1800000, request: "Thay màn hình", status: "Đã đặt hàng" });
    // Mã kho không khớp / chưa chọn nguồn: Chờ khớp mã kho, không tự xuất kho, không tự thành ngoài kho.
    expect(t.parts[2]).toMatchObject({ where: "chờ khớp mã kho", productId: null, sku: "LOA-KHONG-CO", sale: 350000 });
    expect(t.parts[3]).toMatchObject({ where: "chờ khớp mã kho", productId: null, sale: 250000 });
    expect(r.warnings.join(" ")).toContain("Chờ khớp mã kho");
    expect(t.laborFee).toBe(100000);
    expect(t.discount).toBe(50000);
    // 850k pin kho + 1.800k + 350k + 250k + công 100k − giảm 50k
    expect(r.draft.total).toBe(3300000);
    expect(r.draft.remaining).toBe(3300000);
  });

  it("thêm Linh kiện 5 + xóa/bớt khối trống: khối trống bỏ qua, khối 5 tính tổng", async () => {
    const mod = await import("../features/ai-bot/robot-intent") as any;
    let text = mod.appendRobotTicketTemplatePart(filled4) as string;
    expect(text).toContain("Linh kiện 5");
    text = text.replace(/Linh kiện 5[\s\S]*?Trạng thái:/, [
      "Linh kiện 5",
      "Tên linh kiện: Camera sau",
      "Yêu cầu thay: Thay camera",
      "Nguồn: Ngoài kho",
      "Mã kho:",
      "Giá gốc: 900.000",
      "Giá khách: 1.400.000",
      "Trạng thái:",
    ].join("\n"));
    const r = parse(text);
    if (r.draft?.type !== "ticket") throw new Error("không phải nháp phiếu mẫu");
    expect(r.draft.ticket.parts).toHaveLength(5);
    expect(r.draft.ticket.parts[4]).toMatchObject({ name: "Camera sau", where: "ngoài kho", sale: 1400000 });
    expect(r.draft.total).toBe(4700000);
    // Mẫu trống hoàn toàn: không linh kiện nào lọt vào phiếu.
    const empty = parse(mod.ROBOT_TICKET_TEMPLATE_TEXT);
    if (empty.draft?.type !== "ticket") throw new Error("không phải nháp phiếu mẫu");
    expect(empty.draft.ticket.parts).toHaveLength(0);
    // Bớt khối trống: giữ khối đã điền, bỏ khối trống, đánh số lại.
    const trimmed = mod.removeEmptyRobotTicketTemplateParts(filled4.replace("Linh kiện 4", "Linh kiện 4")) as string;
    expect(trimmed).toContain("Linh kiện 4");
    const onlyTwo = [
      "THÔNG TIN PHIẾU", "Khách: A", "SĐT:", "IMEI:", "Thiết bị: iPhone 13", "",
      "Linh kiện 1", "Tên linh kiện: Loa", "Yêu cầu thay:", "Nguồn: Ngoài kho", "Mã kho:", "Giá gốc:", "Giá khách: 200.000", "Trạng thái:", "",
      "Linh kiện 2", "Tên linh kiện:", "Yêu cầu thay:", "Nguồn: [Trong kho / Ngoài kho]", "Mã kho:", "Giá gốc:", "Giá khách:", "Trạng thái:", "",
      "[+ Thêm linh kiện]",
    ].join("\n");
    const cut = mod.removeEmptyRobotTicketTemplateParts(onlyTwo) as string;
    expect(cut).toContain("Linh kiện 1");
    expect(cut).not.toContain("Linh kiện 2");
    const rr = parse(cut);
    if (rr.draft?.type !== "ticket") throw new Error("không phải nháp phiếu mẫu");
    expect(rr.draft.ticket.parts).toHaveLength(1);
    expect(rr.draft.total).toBe(200000);
  });

  it("bật/tắt từng linh kiện: khối tắt bị bỏ qua không tính tổng/không gửi, mở lại giữ nguyên nội dung + tổng đúng", async () => {
    const mod = await import("../features/ai-bot/robot-intent") as any;
    const off = mod.toggleRobotTicketTemplatePart(filled4, 2) as string;
    expect(off).toContain("Màn hình zin"); // nội dung vẫn giữ trong mẫu
    const rOff = parse(off);
    if (rOff.draft?.type !== "ticket") throw new Error("không phải nháp phiếu mẫu");
    expect(rOff.draft.ticket.parts.map((x: any) => x.name)).not.toContain("Màn hình zin");
    expect(rOff.draft.ticket.parts).toHaveLength(3);
    expect(rOff.draft.total).toBe(3300000 - 1800000);
    const backOn = mod.toggleRobotTicketTemplatePart(off, 2) as string;
    const rOn = parse(backOn);
    if (rOn.draft?.type !== "ticket") throw new Error("không phải nháp phiếu mẫu");
    expect(rOn.draft.ticket.parts).toHaveLength(4);
    expect(rOn.draft.ticket.parts[1]).toMatchObject({ name: "Màn hình zin", cost: 1200000, sale: 1800000, status: "Đã đặt hàng" });
    expect(rOn.draft.total).toBe(3300000);
    // Serializer + tổng UI: khối tắt không tính, bật lại giữ nguyên.
    const parts = [
      { enabled: true, name: "Loa", request: "Thay loa", source: "ngoài kho", sku: "", cost: "100.000", sale: "300.000", status: "" },
      { enabled: false, name: "Mic", request: "Thay mic", source: "ngoài kho", sku: "", cost: "50.000", sale: "200.000", status: "Chờ" },
    ];
    expect(mod.robotTicketTemplateTotal(parts, "100.000", "50.000")).toBe(350000);
    const text = mod.buildRobotTicketTemplateText(
      { customer: "Anh B", phone: "", imei: "", device: "iPhone 13" }, parts, "100.000", "50.000") as string;
    const r = parse(text);
    if (r.draft?.type !== "ticket") throw new Error("không phải nháp phiếu mẫu");
    expect(r.draft.ticket.parts).toHaveLength(1);
    expect(r.draft.total).toBe(350000);
    parts[1].enabled = true;
    expect(mod.robotTicketTemplateTotal(parts, "100.000", "50.000")).toBe(550000);
  });

  it("giá gốc chỉ ADMIN: SALES điền giá gốc bị bỏ qua + cảnh báo, ADMIN giữ; nguồn ngoài kho có mã vẫn ngoài kho không xuất", () => {
    const rSales = parse(filled4, sales);
    if (rSales.draft?.type !== "ticket") throw new Error("không phải nháp phiếu mẫu");
    expect(rSales.draft.ticket.parts[1].cost).toBeNull();
    expect(rSales.draft.ticket.parts[2].cost).toBeNull();
    expect(rSales.warnings.join(" ")).toContain("Giá gốc chỉ ADMIN");
    expect(rSales.warnings.join(" ")).not.toContain("1.200.000");
    const outsideWithSku = parse(filled4.replace("Nguồn: Ngoài kho\nMã kho:", "Nguồn: Ngoài kho\nMã kho: PIN-IP13P-TEST"));
    if (outsideWithSku.draft?.type !== "ticket") throw new Error("không phải nháp phiếu mẫu");
    expect(outsideWithSku.draft.ticket.parts[1].where).toBe("ngoài kho");
    expect(outsideWithSku.draft.ticket.parts[1].productId).toBeNull();
  });

  it("UI tab Phiếu tiếp nhận riêng: không trộn tab Lệnh, bật/tắt ẩn khối, đóng mở reset về Lệnh trống", () => {
    const ui = read("components/robot-internal.tsx");
    expect(ui).toContain('["ticket", "Phiếu tiếp nhận"]');
    expect(ui).toContain('testID="robot-tpl-run"');
    expect(ui).toContain("Kiểm tra &amp; xác nhận tạo phiếu chính");
    expect(ui).toContain("[+ Thêm linh kiện]");
    expect(ui).toContain("robot-tpl-part-${i + 1}-toggle");
    // Mẫu chỉ render trong tab ticket, không nằm trong tab Lệnh.
    const cmdStart = ui.indexOf('{tab === "command" ? (');
    const tplStart = ui.indexOf('{tab === "ticket" ? (');
    expect(cmdStart).toBeGreaterThan(-1);
    expect(tplStart).toBeGreaterThan(cmdStart);
    expect(ui.slice(cmdStart, tplStart)).not.toContain("robot-tpl-");
    // Tắt = ẩn field (render có điều kiện theo enabled), mở lại state giữ nguyên.
    expect(ui).toContain("part.enabled ? (");
    expect(ui).toContain("Đã tắt — không tính tổng, không gửi phiếu");
    // Reset phiên: về tab Lệnh + xóa mẫu phiếu dở dang.
    const reset = ui.slice(ui.indexOf("const resetRobotSession"), ui.indexOf("const openRobot"));
    expect(reset).toContain('setTab("command")');
    expect(reset).toContain("setTplParts(defaultTplParts())");
    expect(reset).toContain('setTplCustomer("")');
    // Giá gốc trong mẫu chỉ ADMIN thấy ô nhập.
    expect(ui).toContain('...(showCost ? [["cost", "Giá gốc"');
    // Form phiếu nhận yêu cầu/trạng thái từng linh kiện vào ghi chú phiếu.
    const repairs = read("app/(tabs)/repairs.tsx");
    expect(repairs).toContain("Yêu cầu thay:");
    expect(repairs).toContain("Trạng thái:");
  });
});

describe("Robot khớp pin kho mọi biến thể model/tên/SKU — ca iPhone 8 Plus (28/12 tối)", () => {
  const pinDataset: StoreDataset = {
    ...dataset,
    products: [
      ...dataset.products,
      // Kho thật hay đặt tên/mã lệch chuẩn: model trống, tên đảo chữ, SKU viết tắt.
      product({ id: "p_pin8plus", sku: "PIN-IP8P", name: "Pin 8 Plus zin", kind: "pin", model: "", cost: 220000, price: 450000, qty: 3 }),
      product({ id: "p_pin8", sku: "PIN-IP8", name: "Pin iPhone 8", kind: "pin", model: "iPhone 8", cost: 180000, price: 380000, qty: 2 }),
      product({ id: "p_pin12pm", sku: "PIN-12PROMAX", name: "Pin Pro Max iPhone 12", kind: "pin", model: "", cost: 650000, price: 990000, qty: 1 }),
      product({ id: "p_pin_a54", sku: "PIN-A54", name: "Pin A54 Samsung", kind: "pin", model: "", cost: 300000, price: 550000, qty: 4 }),
      product({ id: "p_pin11_noprice", sku: "PIN-IP11", name: "Pin iPhone 11", kind: "pin", model: "iPhone 11", cost: 350000, price: 0, qty: 2 }),
      product({ id: "p_man8plus", sku: "MH-8PLUS", name: "Màn hình 8+", kind: "linh_kien", model: "", cost: 700000, price: 1200000, qty: 2 }),
    ],
  };
  const pinAdmin: RobotContext = { dataset: pinDataset, isAdmin: true, period };
  const parsePin = (cmd: string) => parseRobotCommand(cmd, pinAdmin);

  it("lệnh thường: Tạo phiếu thay pin iPhone 8 plus khớp pin kho, giá khách/vốn thật, không chờ khớp/chưa giá", () => {
    for (const cmd of [
      "Tạo phiếu thay pin iPhone 8 plus",
      "tạo phiếu thay pin iphone 8plus",
      "tạo phiếu thay pin iPhone 8+",
      "tao phieu thay pin ip8 plus",
      "tạo phiếu iPhone 8 Plus thay pin khách 600k",
    ]) {
      const r = parsePin(cmd);
      if (r.draft?.type !== "ticket") throw new Error(`không phải nháp phiếu: ${cmd}`);
      expect(r.draft.ticket.model, cmd).toBe("iPhone 8 Plus");
      expect(r.draft.ticket.parts[0], cmd).toMatchObject({
        where: "trong kho", sku: "PIN-IP8P", productId: "p_pin8plus", cost: 220000, sale: 450000,
      });
      expect(r.draft.total, cmd).toBe(450000);
      expect(r.warnings.join(" "), cmd).not.toContain("Chờ khớp");
      expect(r.warnings.join(" "), cmd).not.toContain("chưa có giá");
    }
    // iPhone 8 thường không lấy pin 8 Plus, và ngược lại.
    const plain8 = parsePin("tạo phiếu thay pin iPhone 8");
    if (plain8.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(plain8.draft.ticket.parts[0].sku).toBe("PIN-IP8");
  });

  it("họ model pin khác: đảo thứ tự chữ, không dấu, SKU viết tắt, Samsung; màn hình 8+ cũng khớp", () => {
    const pm = parsePin("tạo phiếu thay pin iPhone 12 Pro Max");
    if (pm.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(pm.draft.ticket.parts[0]).toMatchObject({ where: "trong kho", sku: "PIN-12PROMAX", sale: 990000, cost: 650000 });
    const a54 = parsePin("tao phieu thay pin samsung galaxy a54");
    if (a54.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(a54.draft.ticket.parts[0]).toMatchObject({ where: "trong kho", sku: "PIN-A54", sale: 550000 });
    const man = parsePin("tạo phiếu iPhone 8 Plus thay màn hình");
    if (man.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(man.draft.ticket.parts[0]).toMatchObject({ where: "trong kho", sku: "MH-8PLUS", sale: 1200000 });
    // Hỏi giá/tồn pin 8 Plus cũng ra đúng món kho.
    const q = parsePin("hỏi giá pin iPhone 8 plus");
    expect(q.answer).toContain("450.000đ");
    expect(q.answer).toContain("còn 3");
  });

  it("pin chưa giá bán vẫn chặn: không lấy vốn/giá ghi tay thay giá khách", () => {
    const r = parsePin("tạo phiếu thay pin iPhone 11 khách 700k");
    if (r.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(r.draft.ticket.parts[0]).toMatchObject({ where: "trong kho", sku: "PIN-IP11", sale: 0, cost: 350000 });
    expect(r.ok).toBe(false);
    expect(r.warnings.join(" ")).toContain("chưa có giá bán");
    expect(r.draft.total).toBe(0);
  });

  it("tab Phiếu mẫu: nguồn Trong kho, mã kho trống vẫn khớp pin theo tên/thiết bị; mã viết thường cũng khớp", () => {
    const tpl = (sku: string, source = "Trong kho") => [
      "THÔNG TIN PHIẾU", "Khách: Anh Tám", "SĐT: 0912345678", "IMEI:", "Thiết bị: iPhone 8 plus", "",
      "Linh kiện 1", "Tên linh kiện: Pin iPhone 8 Plus", "Yêu cầu thay: Thay pin",
      `Nguồn: ${source}`, `Mã kho: ${sku}`, "Giá gốc:", "Giá khách:", "Trạng thái: Còn hàng", "",
      "[+ Thêm linh kiện]",
    ].join("\n");
    for (const text of [tpl(""), tpl("pin-ip8p"), tpl("", "[Trong kho / Ngoài kho]")]) {
      const r = parsePin(text);
      if (r.draft?.type !== "ticket") throw new Error("không phải nháp phiếu mẫu");
      expect(r.draft.ticket.parts[0]).toMatchObject({
        where: "trong kho", sku: "PIN-IP8P", cost: 220000, sale: 450000, request: "Thay pin", status: "Còn hàng",
      });
      expect(r.draft.total).toBe(450000);
      expect(r.warnings.join(" ")).not.toContain("Chờ khớp");
    }
    // Nguồn Ngoài kho rõ ràng: không tự gắn pin kho dù tên khớp.
    const out = parsePin(tpl("", "Ngoài kho"));
    if (out.draft?.type !== "ticket") throw new Error("không phải nháp phiếu mẫu");
    expect(out.draft.ticket.parts[0].where).toBe("ngoài kho");
    expect(out.draft.ticket.parts[0].productId).toBeNull();
  });
});

describe("Robot tab Phiếu tự nhận diện kho — ca Pin iPhone XS BẢN1956", () => {
  const xsDataset: StoreDataset = {
    ...dataset,
    products: [
      ...dataset.products,
      product({ id: "p_pin_xs", sku: "PIN-IPXS", name: "Pin iPhone XS", kind: "pin", model: "iPhone XS", cost: 200000, price: 400000, qty: 3 }),
      product({ id: "p_pin_xsm", sku: "PIN-IPXSM", name: "Pin iPhone XS Max", kind: "pin", model: "iPhone XS Max", cost: 260000, price: 500000, qty: 2 }),
      product({ id: "p_pin_x", sku: "PIN-IPX", name: "Pin iPhone X", kind: "pin", model: "iPhone X", cost: 180000, price: 350000, qty: 2 }),
      product({ id: "p_pin_xr", sku: "PIN-IPXR", name: "Pin iPhone XR", kind: "pin", model: "iPhone XR", cost: 190000, price: 380000, qty: 0 }),
    ],
  };
  const xsAdmin: RobotContext = { dataset: xsDataset, isAdmin: true, period };
  const xsSales: RobotContext = { dataset: xsDataset, isAdmin: false, period };
  const tplXs = (device: string, name: string, sku: string, source = "Trong kho") => [
    "THÔNG TIN PHIẾU", "Khách: Anh X", "SĐT: 0912345678", "IMEI:", `Thiết bị: ${device}`, "",
    "Linh kiện 1", `Tên linh kiện: ${name}`, "Yêu cầu thay: Thay pin",
    `Nguồn: ${source}`, `Mã kho: ${sku}`, "Giá gốc:", "Giá khách:", "Trạng thái:", "",
    "[+ Thêm linh kiện]",
  ].join("\n");

  it("ảnh lỗi: Mã kho ghi 'linh kiện pin' + thiết bị iPhone XS vẫn khớp PIN-IPXS, đủ giá gốc/khách/trạng thái", () => {
    for (const text of [
      tplXs("iPhone XS", "Pin iPhone XS", "linh kiện pin"),
      tplXs("iPhone XS", "linh kiện pin", ""),
      tplXs("XS", "Pin", ""),
      tplXs("A1920", "linh kiện pin", "linh kiện pin"),
      tplXs("ipxs", "Pin XS", ""),
      tplXs("", "Pin iPhone X S", ""),
      tplXs("iPhone XS", "PIN-IPXS", ""),
    ]) {
      const r = parseRobotCommand(text, xsAdmin);
      if (r.draft?.type !== "ticket") throw new Error("không phải nháp phiếu mẫu XS");
      expect(r.draft.ticket.model).toBe("iPhone XS");
      expect(r.draft.ticket.parts[0]).toMatchObject({
        where: "trong kho", sku: "PIN-IPXS", productId: "p_pin_xs",
        cost: 200000, sale: 400000, status: "Còn hàng · tồn 3",
      });
      expect(r.draft.total).toBe(400000);
      expect(r.warnings.join(" ")).not.toContain("Chờ khớp");
    }
    // Mã giống SKU mà sai: giữ Chờ khớp, không tự sửa thành PIN-IPXS.
    const wrong = parseRobotCommand(tplXs("iPhone XS", "Pin iPhone XS", "PIN-SAI-999"), xsAdmin);
    if (wrong.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(wrong.draft.ticket.parts[0].where).toBe("chờ khớp mã kho");
    expect(wrong.draft.ticket.parts[0].productId).toBeNull();
  });

  it("XS không lấy XS Max/X, XR hết tồn báo Hết hàng không gắn phiếu; SALES không lộ giá gốc", async () => {
    const mod = await import("../features/ai-bot/robot-intent") as any;
    expect(mod.detectModel("A1921")).toBe("iPhone XS Max");
    expect(mod.detectModel("iphone x s")).toBe("iPhone XS");
    expect(mod.detectModel("ip13prm")).toBe("iPhone 13 Pro Max");
    const xsm = parseRobotCommand(tplXs("iPhone XS Max", "linh kiện pin", ""), xsAdmin);
    if (xsm.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(xsm.draft.ticket.parts[0].sku).toBe("PIN-IPXSM");
    const xr = parseRobotCommand(tplXs("iPhone XR", "linh kiện pin", ""), xsAdmin);
    if (xr.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(xr.draft.ticket.parts[0].where).toBe("chờ khớp mã kho");
    expect(xr.draft.ticket.parts[0].productId).toBeNull();
    expect(xr.warnings.join(" ")).toContain("Hết hàng");
    expect(xr.warnings.join(" ")).toContain("PIN-IPXR");
    const sales = parseRobotCommand(tplXs("iPhone XS", "linh kiện pin", "linh kiện pin"), xsSales);
    if (sales.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(sales.draft.ticket.parts[0].sale).toBe(400000);
    expect(sales.answer + sales.warnings.join(" ")).not.toContain("200.000");
    // Resolver SALES/UI: trạng thái + giá khách, giá gốc do UI gate ADMIN.
    const res = mod.resolveRobotTicketTemplatePart(xsDataset, {
      device: "XS", name: "linh kiện pin", request: "Thay pin", source: "trong kho", sku: "linh kiện pin",
    });
    expect(res.product.sku).toBe("PIN-IPXS");
    expect(res.statusText).toBe("Còn hàng · tồn 3");
    expect(res.inStock).toBe(true);
  });

  it("toàn catalog clone + mọi loại linh kiện: resolver khớp đúng SKU/giá/trạng thái từng món", async () => {
    const mod = await import("../features/ai-bot/robot-intent") as any;
    const kinds: Array<[string, string, string]> = [
      ["pin", "Pin", "linh kiện pin"], ["man", "Màn hình", "màn hình"],
      ["face", "Face ID", "face id"], ["camtruoc", "Camera trước", "camera trước"],
      ["camsau", "Camera sau", "camera sau"], ["camera", "Camera", "camera"],
      ["loatrong", "Loa trong", "loa trong"], ["loangoai", "Loa ngoài", "loa ngoài"],
      ["loa", "Loa", "loa"], ["mic", "Mic", "mic"], ["chansac", "Chân sạc", "chân sạc"],
      ["ron", "Ron khung viền", "ron"], ["lung", "Kính lưng", "kính lưng"],
      ["vo", "Vỏ máy", "vỏ máy"], ["rung", "Rung", "rung"],
      ["nutnguon", "Nút nguồn", "nút nguồn"], ["nutam", "Nút âm lượng", "nút âm lượng"],
      ["khaysim", "Khay SIM", "khay sim"], ["wifi", "Wifi", "wifi"],
      ["cambien", "Cảm biến", "cảm biến"], ["main", "Main", "main"],
    ];
    const catalog = kinds.map(([key, label], idx) => product({
      id: `p_cat_${key}`, sku: `LK-${key.toUpperCase()}-XS`,
      name: `${label} iPhone XS`, kind: key === "pin" ? "pin" : "linh_kien",
      model: "iPhone XS", cost: 100000 + idx * 10000, price: 200000 + idx * 10000, qty: 2,
    }));
    const catDataset: StoreDataset = { ...dataset, products: [...dataset.products, ...catalog] };
    for (const [idx, [, , generic]] of kinds.entries()) {
      const res = mod.resolveRobotTicketTemplatePart(catDataset, {
        device: "iPhone XS", name: generic, request: `Thay ${generic}`, source: "trong kho", sku: "",
      });
      expect(res?.product.sku, generic).toBe(catalog[idx].sku);
      expect(res?.product.price, generic).toBe(catalog[idx].price);
      expect(res?.statusText, generic).toBe("Còn hàng · tồn 2");
    }
    // Catalog clone sẵn có: từng pin/linh kiện khớp bằng tên chung + thiết bị.
    for (const prod of dataset.products.filter((x: any) => (x.kind === "pin" || x.kind === "linh_kien") && x.qty > 0)) {
      const res = mod.resolveRobotTicketTemplatePart(dataset, {
        device: prod.model || prod.name, name: prod.kind === "pin" ? "linh kiện pin" : "màn hình",
        request: "", source: "trong kho", sku: "",
      });
      expect(res?.product.sku, prod.sku).toBe(prod.sku);
    }
  });

  it("UI tab Phiếu: nhãn ô rõ, placeholder chỉ VD, tự điền mã/giá/trạng thái, SALES không giá gốc", () => {
    const ui = read("components/robot-internal.tsx");
    for (const label of ["Khách hàng", "SĐT khách", "IMEI máy", "Thiết bị / mã máy",
      "Tên linh kiện", "Yêu cầu thay", "Nguồn linh kiện", "Mã kho (SKU)",
      "Trạng thái", "Giá gốc", "Giá khách", "Tiền công (nếu có)", "Giảm giá (nếu có)"]) {
      expect(ui, label).toContain(label);
    }
    // Placeholder không còn là nhãn lẫn giá trị ("Mã kho:"/"Giá gốc:"...).
    for (const ph of ['placeholder="Mã kho:"', 'placeholder="Giá gốc:"', 'placeholder="Giá khách:"',
      'placeholder="Khách:"', 'placeholder="Thiết bị:"', 'placeholder="Tên linh kiện:"']) {
      expect(ui, ph).not.toContain(ph);
    }
    expect(ui).toContain("VD: PIN-IPXS — trống Robot tự khớp");
    expect(ui).toContain("resolveRobotTicketTemplatePart(dataset");
    expect(ui).toContain("Robot nhận diện model:");
    expect(ui).toContain("Khớp kho");
    // Autofill giá gốc chỉ ADMIN, SALES xóa cost khỏi state.
    expect(ui).toContain('if (showCost) apply("cost"');
    expect(ui).toContain("else if (out.cost)");
    // Autofill useEffect phải nằm TRƯỚC early return dataset (React #310).
    expect(ui.indexOf("Tab Phiếu tự nhận diện NGAY KHI GÕ"))
      .toBeLessThan(ui.indexOf("if (!dataset || !roleLoaded) return null;"));
  });
});

describe("Manus hướng 2 — dừng đối kháng đồng nghĩa, chỉ sửa chặn oan + 3 trạng thái/phiếu grid/2 nút", () => {
  it("10 câu bắt buộc hướng 2", async () => {
    const mod = await import("../features/ai-bot/robot-intent");
    // 1 Bán máy trả đủ rõ slot.
    let r: any = parse("bán iPhone 13 trả đủ");
    expect(r.ok, "1").toBe(true); expect(r.draft?.paid).toBe(11500000); expect(r.draft?.debt).toBe(0);
    expect(mod.robotResultState(r).key).toBe("sure");
    // 2 Giảm có khoản kèm khung mô tả mới: không chặn oan, không nuốt giảm.
    r = parse("bán iPhone 13 giảm 400k phủ nỉ trả đủ");
    expect(r.ok, "2").toBe(true); expect(r.draft?.discount).toBe(400000); expect(r.draft?.paid).toBe(11100000);
    // 3 Nợ thật + khách/SĐT kèm khung chứng từ mới: không chặn oan.
    r = parse("bán iPhone 13 trả trước 2tr còn nợ nhập treo cho chị Hằng 0901234567");
    expect(r.ok, "3").toBe(true); expect(r.draft?.debt).toBe(9500000);
    // 4 Khung mô tả đứng một mình không slot giảm: vẫn fail-safe chặn hỏi rõ.
    r = parse("bán iPhone 13 phủ nỉ trả đủ");
    expect(r.draft, "4").toBeNull(); expect(mod.robotResultState(r).key).toBe("blocked");
    // 5 Phiếu thay pin khớp kho.
    r = parse("tạo phiếu thay pin iPhone 13 Pro");
    expect(r.draft?.type, "5").toBe("ticket");
    // 6 Hỏi tồn trả lời, không nháp.
    r = parse("hỏi tồn pin iPhone 13 Pro");
    expect(r.ok, "6").toBe(true); expect(r.draft).toBeNull();
    // 7 Bán phụ kiện thu đủ.
    r = parse("bán dây sạc Type-C trả đủ");
    expect(r.ok, "7").toBe(true); expect(r.draft?.type).toBe("sale-accessory");
    // 8 Nhập kho viền aramid đúng thuộc tính giữ.
    r = parse("nhập kho 2 ốp lưng viền aramid đen vốn 125k giá bán 285k");
    expect(r.ok, "8").toBe(true); expect(r.draft?.type).toBe("import");
    // 9 Ghi chi quỹ rõ tiền/phương thức.
    r = parse("ghi chi tiền điện 500k tiền mặt");
    expect(r.ok, "9").toBe(true); expect(r.draft?.type).toBe("cash"); expect(r.draft?.amount).toBe(500000);
    // 10 Giảm kèm điều kiện: vẫn chặn, không nuốt điều kiện thành giảm chắc chắn.
    r = parse("bán iPhone 13 giảm 400k nếu khách quay lại trả đủ");
    expect(r.draft, "10").toBeNull(); expect(mod.robotResultState(r).key).toBe("blocked");
  });

  it("3 trạng thái + tính tiền thiếu giá không bịa + phiếu trống 4 dòng", async () => {
    const mod = await import("../features/ai-bot/robot-intent");
    const sure: any = parse("bán iPhone 13 trả đủ");
    expect(mod.robotResultState(sure).label).toBe("Đã nhận diện"); // nhãn prompt 30/12
    const check: any = parse("ghi chi tiền điện 500k");
    expect(check.draft?.type).toBe("cash");
    expect(mod.robotResultState(check).key).toBe("check");
    const blocked: any = parse("bán iPhone 13 phủ nỉ trả đủ");
    expect(mod.robotResultState(blocked).label).toContain("Chưa rõ");
    // Phiếu trống mặc định đúng 4 dòng linh kiện.
    const tpl = mod.ROBOT_TICKET_TEMPLATE_TEXT;
    expect((tpl.match(/^Linh kiện \d+$/gm) || []).length).toBe(4);
    // Thiếu giá/nguồn: tổng chỉ tạm tính phần có giá, complete=false.
    const parts = [1, 2, 3, 4].map(() => mod.emptyRobotTicketTemplatePart());
    parts[0] = { ...parts[0], name: "Pin iPhone 13 Pro", source: "trong kho", sale: "850.000" };
    parts[1] = { ...parts[1], name: "Màn hình", source: "", sale: "" };
    const pricing = mod.robotTicketTemplatePricing(parts, "100.000", "50.000");
    expect(pricing.total).toBe(900000);
    expect(pricing.complete).toBe(false);
    expect(pricing.missingPriceParts).toEqual([2]);
    expect(pricing.missingSourceParts).toEqual([2]);
    parts[1] = { ...parts[1], source: "ngoài kho", sale: "550.000" };
    expect(mod.robotTicketTemplatePricing(parts, "100.000", "50.000"))
      .toEqual({ total: 1450000, complete: true, missingPriceParts: [], missingSourceParts: [] });
  });

  it("UI hướng 2: badge 3 trạng thái, grid phiếu, nguồn rõ, tách Lưu bản nháp / xác nhận phiếu chính", () => {
    const ui = read("components/robot-internal.tsx");
    for (const s of ["robot-state", "robotResultState(preview)",
      "robot-tpl-grid", "Nguồn: Trong kho", "Nguồn: Ngoài kho", "Nguồn: Chưa chọn",
      "Lưu bản nháp", "Mở bản nháp đã lưu", "Kiểm tra &amp; xác nhận tạo phiếu chính",
      "robot-tpl-save-draft", "robot-tpl-load-draft", "Robot không tự bịa giá",
      "Tạm tính phần đã có giá", "defaultTplParts"]) {
      expect(ui, s).toContain(s);
    }
    // Nút cũ một nút nhận diện điền phiếu đã tách hẳn.
    expect(ui).not.toContain("🤖 Robot nhận diện điền phiếu");
  });
});
