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
  it("Vivo X43: catalog không có màn → Ngoài kho chờ mua (luật mới 01/01/2027 + demo ROOTFIX), tổng 550k", () => {
    const r = parse("tạo phiếu cho anh Hùng, SĐT: 0984847573, Imei: 948483838448584, máy vivo x43, thay màn hình gốc 250.000 khách 550.000");
    expect(r.intent).toBe("ticket");
    expect(r.draft?.type).toBe("ticket");
    if (r.draft?.type !== "ticket") return;
    expect(r.draft.ticket.customerName).toContain("Hùng");
    expect(r.draft.ticket.customerPhone).toBe("0984847573");
    expect(r.draft.ticket.model).toBe("Vivo X43");
    expect(r.draft.ticket.imei).toBe("948483838448584");
    expect(r.draft.ticket.parts[0].where).toBe("ngoài kho");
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
    expect(r.draft.ticket.parts[0].where).toBe("ngoài kho");
  });

  it("pin iPhone 13 Pro khớp kho thật, giá khách từ kho", () => {
    const r = parse("tạo phiếu anh Ron iPhone 13 Pro thay pin khách 700k công 100k");
    if (r.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(r.draft.ticket.parts[0].where).toBe("trong kho");
    expect(r.draft.ticket.parts[0].sku).toBe("PIN-IP13P-TEST");
    expect(r.draft.ticket.parts[0].sale).toBe(850000);
    expect(r.draft.total).toBe(950000);
  });

  it("pin iPhone 13 catalog không có = Ngoài kho chờ mua (luật mới 01/01/2027), ghi rõ ngoài kho cũng ngoài kho", () => {
    const pending = parse("tạo phiếu iPhone 13 thay pin khách 650k");
    if (pending.draft?.type !== "ticket") throw new Error("không phải nháp phiếu");
    expect(pending.draft.ticket.parts[0].where).toBe("ngoài kho");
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

// THAY THẾ HTML 02/01/2027: đã XÓA các describe sanitize
// whitelist/tokenize + đồng nghĩa NO-GO tích lũy vòng checker
// 28/12 (logic parser cũ anh lệnh xóa, không có trong HTML
// ROOTFIX-OUTSIDE). Luật live còn giữ: bộ nhớ cấu trúc không lưu
// passcode/SĐT/IMEI/tiền (describe bộ nhớ ở trên + test
// thay-the-html-0201), fail-safe câu chưa rõ chặn hỏi, trả đủ/
// nợ/thu-chi nhập hàng ở test thay-the-html-0201.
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
    // Mã kho sai + nguồn Trong kho rõ: Chưa chọn nguồn, không tự xuất kho/ngoài kho.
    expect(t.parts[2]).toMatchObject({ where: "chờ khớp mã kho", productId: null, sku: "LOA-KHONG-CO", sale: 350000 });
    // Luật mới 01/01/2027 (ca màn hình Vivo X43): chưa chọn nguồn +
    // catalog không có Mic iPhone 13 Pro → Ngoài kho — chờ mua,
    // giá tay, không kẹt Chờ khớp mã kho.
    expect(t.parts[3]).toMatchObject({ where: "ngoài kho", productId: null, sku: "", sale: 250000 });
    expect(r.warnings.join(" ")).toContain("Chưa chọn nguồn");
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
