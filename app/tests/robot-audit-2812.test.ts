// Hồi quy audit Robot 28/12 (BẢN 2026.12.28.2024): sửa TOÀN BỘ họ lỗi
// lệnh/catalog/UI — thu nợ nhân đôi tiền, bán máy substring, bán nhanh
// sai món cùng họ, counterMode lộ vốn/lời, nhập kho qty/loại, giỏ trộn,
// catalog ngoài SALE_RULES, phiếu đa linh kiện, qty/giảm/hẹn phụ kiện,
// Robot TẮT, tab Phiếu Ngoài kho, SALES cost null.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildRobotQuickReport, buildRobotTicketBoard, buildRobotTicketTemplateText,
  parseRobotCommand, type RobotContext,
} from "../features/ai-bot/robot-intent";
import { todayYmd, type Product, type StoreDataset } from "../shared/money-engine";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const P = (over: Partial<Product>): Product => ({
  id: "x", sku: "X-1", name: "Món", kind: "phu_kien", model: "", brand: "",
  color: "", imei: "", cost: 10000, price: 20000, qty: 5, status: "trong_kho",
  rev: 1, createdAt: 1, ...over,
});
const dataset: StoreDataset = {
  rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" },
  products: [
    P({ id: "ph13p", sku: "M-IP13P", name: "iPhone 13 Pro 128GB", kind: "may_iphone", model: "iPhone 13 Pro", imei: "359102881234562", cost: 10400000, price: 12200000, qty: 1 }),
    P({ id: "ph13", sku: "M-IP13", name: "iPhone 13 128GB", kind: "may_iphone", model: "iPhone 13", imei: "359102881234564", cost: 8200000, price: 9900000, qty: 1 }),
    P({ id: "ph13b", sku: "M-IP13B", name: "iPhone 13 256GB", kind: "may_iphone", model: "iPhone 13", imei: "359102881234565", cost: 9000000, price: 10900000, qty: 1 }),
    P({ id: "phs23u", sku: "M-S23U", name: "Samsung Galaxy S23 Ultra", kind: "may_android", model: "S23 Ultra", brand: "Samsung", imei: "354901779876543", cost: 12800000, price: 14900000, qty: 1 }),
    P({ id: "phs23", sku: "M-S23", name: "Samsung Galaxy S23", kind: "may_android", model: "S23", brand: "Samsung", imei: "354901779876544", cost: 8900000, price: 10500000, qty: 1 }),
    P({ id: "pin13", sku: "PIN-IP13", name: "Pin Pisen iPhone 13", kind: "pin", model: "iPhone 13", brand: "Pisen", cost: 290000, price: 550000, qty: 6 }),
    P({ id: "man13", sku: "LK-MAN13", name: "Màn hình OLED iPhone 13", kind: "linh_kien", model: "iPhone 13", cost: 1850000, price: 2650000, qty: 3 }),
    P({ id: "dayc", sku: "PK-DAYC", name: "Dây sạc Type-C 1m", cost: 60000, price: 150000, qty: 9 }),
    P({ id: "dayl", sku: "PK-DAYL", name: "Dây sạc Lightning 1m", cost: 90000, price: 220000, qty: 7 }),
    P({ id: "cu20", sku: "PK-SAC20W", name: "Củ sạc nhanh Apple 20W PD", cost: 180000, price: 350000, qty: 12 }),
    P({ id: "cu35", sku: "PK-SAC35W", name: "Củ sạc nhanh Apple 35W PD", cost: 320000, price: 590000, qty: 5 }),
    P({ id: "taiBT", sku: "PK-TAIBT", name: "Tai nghe bluetooth Pro", cost: 200000, price: 390000, qty: 4 }),
    P({ id: "taiDay", sku: "PK-TAIDay", name: "Tai nghe có dây Type-C", cost: 70000, price: 180000, qty: 8 }),
    P({ id: "sdp20", sku: "PK-SDP20K", name: "Sạc dự phòng 20000mAh", cost: 380000, price: 650000, qty: 3 }),
    P({ id: "sdp10", sku: "PK-SDP10K", name: "Sạc dự phòng 10000mAh", cost: 250000, price: 450000, qty: 6 }),
    P({ id: "op13", sku: "PK-OP13", name: "Ốp lưng iPhone 13 trong suốt", model: "iPhone 13", cost: 30000, price: 120000, qty: 15 }),
    P({ id: "loaBT", sku: "PK-LOABT", name: "Loa bluetooth mini", cost: 280000, price: 520000, qty: 4 }),
    P({ id: "thenho", sku: "PK-TN64", name: "Thẻ nhớ 64GB", cost: 110000, price: 220000, qty: 6 }),
    P({ id: "pkhet", sku: "PK-HET", name: "Dây sạc Micro USB", cost: 30000, price: 90000, qty: 0 }),
    P({ id: "cl13", sku: "PK-CL13", name: "Kính cường lực KingKong iPhone 13", kind: "cuong_luc", model: "iPhone 13", cost: 15000, price: 80000, qty: 1 }),
    P({ id: "cl13cnt", sku: "PK-CL13CNT", name: "Kính cường lực chống nhìn trộm iPhone 13", kind: "cuong_luc", model: "iPhone 13", cost: 35000, price: 150000, qty: 1 }),
    P({ id: "cl1415", sku: "PK-CL1415", name: "Kính cường lực KingKong iPhone 14/15", kind: "cuong_luc", model: "iPhone 14/15", cost: 15000, price: 80000, qty: 1 }),
    P({ id: "simvt", sku: "SIM-VT", name: "SIM 4G Viettel", kind: "sim", cost: 30000, price: 80000, qty: 0 }),
    P({ id: "simmb", sku: "SIM-MB", name: "SIM 4G Mobifone", kind: "sim", cost: 35000, price: 90000, qty: 0 }),
    P({ id: "dvvs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 0 }),
  ],
  orders: [],
  tickets: [{
    id: "t1", date: "2026-12-20", createdAt: 1, status: "da_tra", model: "iPhone 12", imei: "",
    color: "", customerName: "anh Hùng", customerPhone: "0984847573", intake: "Pin chai", note: "",
    partsNote: "", unlockPassword: "", conditionTags: [], accessories: [], parts: [], laborFee: 0,
    costTotal: 0, price: 550000, warrantyMonths: 6, warrantyTest7: false, warrantyUntil: "2027-06-26",
    returnDate: "2026-12-26", paidAt: "2026-12-26", method: "tien_mat", rev: 1,
  }],
  cash: [], botDrafts: [], botTicketDrafts: [],
};
const period = { year: 2026, month: 12 };
// Vòng 51 động hóa fixture ngày: kỳ tương đối theo hôm nay
// (Sài Gòn) tính từ ngày thật; kỳ theo ctx period giữ nguyên.
const TODAY51 = todayYmd();
const Y51 = Number(TODAY51.slice(0, 4)), M51 = Number(TODAY51.slice(5, 7));
const mmYyyy51 = (y: number, m: number) => `${String(m).padStart(2, "0")}/${y}`;
const prevHalfEnd51 = M51 <= 6 ? mmYyyy51(Y51 - 1, 12) : mmYyyy51(Y51, 6);
const admin: RobotContext = { dataset, isAdmin: true, period };
const sales: RobotContext = { dataset, isAdmin: false, period };
const counter: RobotContext = { dataset, isAdmin: true, period, showCost: false };
const parse = (cmd: string, ctx: RobotContext = admin) => parseRobotCommand(cmd, ctx);

describe("Họ 1 — thu nợ/bán hàng không thành quỹ tay", () => {
  it.each([
    "thu tiền nợ 200k", "khách trả tiền nợ 200k", "khách trả 200k tiền nợ",
    "thu tiền bán củ sạc 350k", "gạch nợ khách 200k", "xóa nợ khách",
    "thu tiền phiếu sửa 650k", "thu tiền đơn hàng 350k", "hoàn tiền đơn 200k",
    "ghi thu tiền nợ 200k",
  ])("%s -> guide, không draft quỹ", (cmd) => {
    const r = parse(cmd);
    expect(r.intent).toBe("guide");
    expect(r.draft).toBeNull();
  });
  it("ghi thu khác vẫn nháp quỹ; thu tiền hàng là tiền bán hàng -> guide (vòng 2)", () => {
    expect(parse("ghi thu khác 100k chuyển khoản").draft?.type).toBe("cash");
    // Vòng 2 checker: mọi biến thể thu liên quan hàng đều qua giỏ/đơn,
    // không quỹ tay (nhân đôi PaymentEvent). Chi tiền hàng/nhập hàng
    // (trả nhà cung cấp) vẫn là quỹ danh mục nhập hàng.
    expect(parse("thu tiền hàng 5tr chuyển khoản").intent).toBe("guide");
    expect(parse("chi tiền hàng 5tr tiền mặt").draft?.type).toBe("cash");
  });
});

describe("Họ 2 — bán máy khớp chính xác IMEI/model", () => {
  it("iPhone 13 không lấy 13 Pro; nhiều máy cùng model mơ hồ thì chặn", () => {
    const r = parse("bán iPhone 13 trả đủ");
    expect(r.ok).toBe(false); // 2 máy iPhone 13, chưa rõ IMEI
    expect(r.warnings.join(" ")).toMatch(/IMEI/);
    const exact = parse("bán iPhone 13 imei 359102881234564 trả đủ");
    expect(exact.ok).toBe(true);
    if (exact.draft?.type !== "sale-phone") throw new Error("sale-phone");
    expect(exact.draft.productId).toBe("ph13");
  });
  it("IMEI đúng thắng thứ tự kho, IMEI lệch model chặn", () => {
    const r = parse("bán điện thoại iPhone 13 Pro imei 359102881234564 trả đủ");
    expect(r.ok).toBe(false);
    expect(r.warnings.join(" ")).toMatch(/lệch IMEI\/model/);
    const wrong = parse("bán điện thoại iPhone 13 imei 359102881234599 trả đủ");
    expect(wrong.ok).toBe(false);
    expect(wrong.draft?.type === "sale-phone" && wrong.draft.productId).toBeNull();
  });
  it("S23 không lấy Ultra, model trần bán được, bán 2 máy cảnh báo", () => {
    const s23 = parse("bán Samsung S23 trả đủ");
    if (s23.draft?.type !== "sale-phone") throw new Error("sale-phone");
    expect(s23.draft.productId).toBe("phs23");
    const bare = parse("bán điện thoại S23 Ultra trả đủ");
    if (bare.draft?.type !== "sale-phone") throw new Error("sale-phone");
    expect(bare.draft.productId).toBe("phs23u");
    const two = parse("bán 2 điện thoại iPhone 13 Pro trả đủ");
    expect(two.ok).toBe(false);
    expect(two.warnings.join(" ")).toMatch(/2 điện thoại/);
  });
});

describe("Họ 3+7 — bán nhanh/hỏi đúng thuộc tính, catalog mở rộng", () => {
  it.each([
    ["bán dây sạc Lightning", "PK-DAYL"], ["bán củ sạc 35W", "PK-SAC35W"],
    ["bán tai nghe có dây", "PK-TAIDay"], ["bán sạc dự phòng 20000", "PK-SDP20K"],
    ["bán cường lực chống nhìn trộm iPhone 13", "PK-CL13CNT"],
    ["bán SIM Mobifone", "SIM-MB"], ["bán ốp lưng iPhone 13", "PK-OP13"],
    ["bán loa bluetooth", "PK-LOABT"], ["bán thẻ nhớ 64GB", "PK-TN64"],
    ["bán cường lực iPhone 15", "PK-CL1415"], ["bán PK-TAIDay", "PK-TAIDay"],
    ["bán pk-taiday", "PK-TAIDay"],
  ])("%s -> %s", (cmd, sku) => {
    const r = parse(cmd);
    expect(r.ok, cmd).toBe(true);
    if (r.draft?.type !== "sale-accessory") throw new Error("sale-accessory");
    expect(r.draft.items[0]?.sku).toBe(sku);
  });
  it("hết tồn báo hết không thay món; pin/linh kiện chặn khỏi bán nhanh", () => {
    const het = parse("bán dây sạc Micro USB");
    expect(het.ok).toBe(false);
    expect(het.warnings.join(" ")).toMatch(/hết tồn/);
    expect(parse("bán LK-MAN13").warnings.join(" ")).toMatch(/linh kiện/);
    expect(parse("bán pin iPhone 13").warnings.join(" ")).toMatch(/pin/);
  });
  it("hỏi giá/tồn SKU máy+pin, dịch vụ, hết tồn đúng món", () => {
    expect(parse("hỏi giá M-IP13").answer).toContain("9.900.000");
    expect(parse("hỏi giá PIN-IP13").answer).toContain("550.000");
    expect(parse("hỏi giá vệ sinh máy").answer).toContain("100.000");
    expect(parse("hỏi tồn dây sạc Micro USB").answer).toContain("còn 0");
    expect(parse("hỏi giá ốp lưng iPhone 13").answer).toContain("120.000");
  });
});

describe("Họ 4+12 — counterMode/SALES không lộ vốn/lời, cost null", () => {
  it("hỏi giá gốc/lãi/báo cáo ở quầy và SALES không lộ số vốn", () => {
    for (const ctx of [counter, sales]) {
      expect(parse("hỏi giá gốc củ sạc 20W", ctx).answer).not.toContain("180.000");
      expect(parse("lãi củ sạc 20W", ctx).answer).not.toContain("170.000");
      expect(buildRobotQuickReport(ctx)).not.toMatch(/lời ròng/);
    }
    expect(parse("hỏi giá củ sạc 20W", counter).answer).toContain("350.000");
    expect(parse("hỏi giá củ sạc 20W", counter).answer).not.toContain("180.000");
    expect(parse("hỏi giá củ sạc 20W", admin).answer).toContain("180.000");
  });
  it("phiếu tự do + mẫu SALES cost null", () => {
    const r = parse("tạo phiếu thay pin iPhone 13", sales);
    if (r.draft?.type !== "ticket") throw new Error("ticket");
    expect(r.draft.ticket.parts[0].cost).toBeNull();
    const tpl = parse(buildRobotTicketTemplateText(
      { customer: "A", phone: "", imei: "", device: "iPhone 13" },
      [{ enabled: true, name: "Pin iPhone 13", request: "Thay pin", source: "trong kho", sku: "PIN-IP13", cost: "290.000", sale: "", status: "" }],
    ), sales);
    if (tpl.draft?.type !== "ticket") throw new Error("ticket tpl");
    expect(tpl.draft.ticket.parts[0].cost).toBeNull();
  });
  it("UI Robot dùng useShowCost, không isAdmin thô cho vốn/lời", () => {
    const ui = read("components/robot-internal.tsx");
    expect(ui).toContain("useShowCost");
    expect(ui).toContain("showCost");
    expect(ui).not.toMatch(/isAdmin \? \[\["cost"/);
    expect(ui).not.toMatch(/isAdmin && resolved\.product\.cost/);
  });
});

describe("Họ 5 — nhập kho qty/loại/tên/món đã có", () => {
  it("giá bán 15 triệu không thành qty 15; nhập kho 20 dây sạc qty 20 tên sạch", () => {
    const r = parse("nhập điện thoại iPhone 13 imei 359102881234599 vốn 8tr giá bán 15 triệu");
    if (r.draft?.type !== "import") throw new Error("import");
    expect(r.draft.qty).toBe(1);
    expect(r.draft.price).toBe(15000000);
    const r2 = parse("nhập kho 20 dây sạc Type-C vốn 60k giá bán 150k");
    if (r2.draft?.type !== "import") throw new Error("import");
    expect(r2.draft.qty).toBe(20);
    expect(r2.draft.existingProductId).toBe("dayc");
  });
  it("ốp lưng/loa/thẻ nhớ đúng phụ kiện, món đã có không tạo trùng", () => {
    const op = parse("nhập kho 10 ốp lưng iPhone 13 vốn 30k giá bán 120k");
    if (op.draft?.type !== "import") throw new Error("import");
    expect(op.draft.kind).toBe("phu_kien");
    expect(op.draft.qty).toBe(10);
    expect(op.draft.existingProductId).toBe("op13");
    expect(parse("nhập loa bluetooth số lượng 4 vốn 280k giá bán 520k").draft?.type === "import"
      && (parse("nhập loa bluetooth số lượng 4 vốn 280k giá bán 520k").draft as { kind: string }).kind).toBe("phu_kien");
    const pin = parse("nhập pin iPhone 13 số lượng 10 vốn 290k giá bán 550k");
    if (pin.draft?.type !== "import") throw new Error("import");
    expect(pin.draft.existingProductId).toBe("pin13");
    expect(parse("nhập dây sạc vốn 150k giá bán 100k").warnings.join(" ")).toMatch(/thấp hơn/);
  });
});

describe("Họ 6 — giỏ trộn + đa ý không nuốt ý", () => {
  it("máy + phụ kiện nạp cả hai; lặp bán/đa ý chặn tách lệnh", () => {
    const mix = parse("bán iPhone 13 Pro và ốp lưng iPhone 13 trả đủ");
    expect(mix.ok).toBe(true);
    if (mix.draft?.type !== "sale-phone") throw new Error("sale-phone");
    expect(mix.draft.items?.[0]?.sku).toBe("PK-OP13");
    for (const cmd of [
      "tạo phiếu thay pin iPhone 13 và nhập pin iPhone 13 số lượng 5 vốn 290k",
      "tạo phiếu thay pin iPhone 13 rồi ghi chi điện nước 200k",
      "bán điện thoại iPhone 13 Pro trả đủ và bán củ sạc",
      "tạo phiếu thay pin iPhone 13 rồi thu nợ khách 200k",
    ]) {
      const r = parse(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
  });
});

describe("Họ 8 — phiếu đa linh kiện/tiền/tên/sửa đơn", () => {
  it("thay pin và màn hình đủ 2 dòng; giảm vượt/trả trước âm cảnh báo", () => {
    const r = parse("tạo phiếu thay pin và màn hình iPhone 13");
    if (r.draft?.type !== "ticket") throw new Error("ticket");
    expect(r.draft.ticket.parts).toHaveLength(2);
    expect(r.draft.total).toBe(550000 + 2650000);
    expect(parse("tạo phiếu thay pin iPhone 13 giảm 150%").warnings.join(" ")).toMatch(/giảm/i);
    expect(parse("tạo phiếu thay pin iPhone 13 trả trước -100k").ok).toBe(false);
    expect(parse("tạo phiếu thay 2 pin iPhone 13").ok).toBe(false);
  });
  it("tên khách thường không dấu; sửa đơn/phiếu guide không nháp mới", () => {
    const r = parse("tạo phiếu anh hung thay pin iPhone 13");
    if (r.draft?.type !== "ticket") throw new Error("ticket");
    expect(r.draft.ticket.customerName).toMatch(/hung/i);
    for (const cmd of ["sửa đơn DH0101", "sửa phiếu iPhone 13", "xóa khách Hùng", "xóa sản phẩm PIN-IP13"]) {
      const g = parse(cmd);
      expect(g.intent, cmd).toBe("guide");
      expect(g.draft, cmd).toBeNull();
    }
  });
});

describe("Họ 9 — bán nhanh qty/giảm/hẹn/đưa thừa + giỏ kẹp tồn", () => {
  it("qty vượt tồn chặn kẹp, giảm vượt/âm chặn, hẹn trả cảnh báo, đưa thừa báo", () => {
    const qty = parse("bán 99 củ sạc nhanh Apple 20W PD");
    expect(qty.ok).toBe(false);
    if (qty.draft?.type !== "sale-accessory") throw new Error("sale-accessory");
    expect(qty.draft.items[0].qty).toBe(12);
    expect(parse("bán củ sạc giảm 500k").ok).toBe(false);
    expect(parse("bán củ sạc giảm -50k").ok).toBe(false);
    expect(parse("bán củ sạc hẹn trả 30/12").warnings.join(" ")).toMatch(/thu đủ/);
    expect(parse("bán củ sạc khách đưa 500k").warnings.join(" ")).toMatch(/thừa/);
  });
  it("sales.tsx addProductToCart kẹp tồn cả nhánh thêm mới + giỏ trộn", () => {
    const salesSrc = read("app/(tabs)/sales.tsx");
    expect(salesSrc).toContain("clampedQty");
    expect(salesSrc).toContain("draft.items ?? []");
  });
});

describe("Họ 10+11 + nhẹ — UI Robot TẮT/Ngoài kho/vùng chạm/chip", () => {
  const ui = read("components/robot-internal.tsx");
  it("Robot TẮT: preview/Hỏi/báo cáo/thông báo/bảng phiếu tắt hẳn + nhãn rõ", () => {
    expect(ui).toContain("robot-off-banner");
    expect(ui).toContain("if (!enabled || !open || !ctx");
    expect(ui).toContain('tab === "report" && enabled');
    expect(ui).toContain('tab === "notifications" && enabled');
    expect(ui).toContain("Bot AI đang tắt");
  });
  it("Ngoài kho xóa SKU/vốn/trạng thái, serialize không mang SKU kho", () => {
    expect(ui).toContain('patch.source === "ngoài kho"');
    expect(ui).toContain('sku: "", status: "", cost: ""');
    const text = buildRobotTicketTemplateText(
      { customer: "A", phone: "", imei: "", device: "iPhone 13" },
      [{ enabled: true, name: "Pin", request: "Thay pin", source: "ngoài kho", sku: "PIN-IP13", cost: "290.000", sale: "550.000", status: "Còn hàng" }],
    );
    expect(text).not.toContain("PIN-IP13");
    expect(text).not.toContain("290.000");
    expect(text).toContain("550.000");
  });
  it("xóa khối splice auto-ref, giọng native nhãn rõ, chạm gần 48, chip catalog", () => {
    expect(ui).toContain("tplAutoRef.current.splice(i, 1)");
    expect(ui).toContain("chỉ bản Windows/web");
    expect(ui).toContain("minHeight: 44");
    expect(ui).toContain("chips = useMemo");
    expect(ui).toContain("enabledLoaded");
  });
  it("mở Khách & Công nợ đúng màn, BH theo tên, bảng phiếu nhãn số dư", () => {
    const nav = parse("mở Khách & Công nợ");
    expect(nav.intent).toBe("navigate");
    expect(nav.navigate?.route).toBe("/(tabs)/customers");
    expect(parse("bảo hành khách Hùng").answer).toContain("Hùng");
    const board = buildRobotTicketBoard(admin);
    expect(board[0].remainingLabel).not.toBe("Còn nợ");
    expect(parse("doanh thu tháng trước").answer).toMatch(/Tháng trước \(11\/2026\)/);
    expect(parse("hôm nay thu bao nhiêu").answer).toMatch(/Hôm nay/);
  });
});

describe("Vòng 2 checker NO-GO audit 28/12 — hồi quy", () => {
  it("NẶNG1: mọi hook trước early return dataset/roleLoaded (React #310)", () => {
    const ui = read("components/robot-internal.tsx");
    const earlyReturn = ui.indexOf("if (!dataset || !roleLoaded) return null;");
    expect(earlyReturn).toBeGreaterThan(0);
    const after = ui.slice(earlyReturn);
    // Không hook nào sau early return (useNativeDriver không phải hook).
    expect(after).not.toMatch(/\buse(State|Effect|Memo|Ref|Callback|Router|Pathname|WindowDimensions|SafeAreaInsets|IsAdmin|ShowCost|Store)\s*\(/);
    expect(ui.indexOf("const chips = useMemo")).toBeLessThan(earlyReturn);
    expect(ui).toContain("if (!dataset) return CHIPS;");
  });
  it.each([
    "thu nốt tiền máy iPhone 13 2tr", "thu nốt 2tr tiền máy",
    "thu tiền khách nợ máy 2tr", "ghi thu tiền máy khách nợ 2tr",
    "thu tiền sửa máy 650k", "thu tiền công sửa máy 200k",
    "thu tiền thay pin 550k", "thu cọc phiếu sửa 300k",
    "nhận tiền cọc máy iPhone 13 1tr", "thu tiền khách mua củ sạc 350k",
    "khách trả tiền thay pin 550k", "nhận cọc sửa máy 300k",
    "khách thanh toán phần còn lại phiếu sửa 700k",
    "trả lại khách tiền thừa 200k", "anh Hùng trả nợ 200k tiền mặt",
    "đặt cọc iPhone 13 1tr", "khách đưa tiền sửa máy 650k",
  ])("NẶNG2: %s -> guide, không cash/ticket draft", (cmd) => {
    const r = parse(cmd);
    expect(r.intent).toBe("guide");
    expect(r.draft).toBeNull();
    expect(r.navigate?.route).toBeTruthy();
  });
  it("quỹ vận hành thuần/thu khác ve chai vẫn nháp quỹ; bán/tạo phiếu trả trước không bị guide cướp", () => {
    expect(parse("chi tiền thuê mặt bằng 5tr").draft?.type).toBe("cash");
    expect(parse("ghi chi mua nước uống 150k").draft?.type).toBe("cash");
    expect(parse("ghi thu khác 200k tiền bán ve chai").draft?.type).toBe("cash");
    expect(parse("bán iPhone 13 imei 359102881234564 khách Hùng trả trước 5tr nợ").draft?.type).toBe("sale-phone");
    expect(parse("tạo phiếu thay pin iPhone 13 khách An trả trước 200k").draft?.type).toBe("ticket");
    expect(parse("nhận máy iPhone 13 thay pin khách An").draft?.type).toBe("ticket");
  });
  it("giỏ trộn món kèm lỗi báo/chặn, kèm 99 củ qty đúng kẹp tồn", () => {
    for (const cmd of [
      "bán iPhone 13 imei 359102881234564 kèm giá đỡ điện thoại trả đủ",
      "bán iPhone 13 imei 359102881234564 kèm pin iPhone 13 trả đủ",
      "bán iPhone 13 imei 359102881234564 kèm màn hình iPhone 13 trả đủ",
      "bán iPhone 13 imei 359102881234564 kèm dây sạc Micro USB trả đủ",
    ]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    const q = parse("bán iPhone 13 imei 359102881234564 kèm 99 củ sạc nhanh Apple 20W PD trả đủ");
    expect(q.ok).toBe(false);
    expect(q.warnings.join(" ")).toMatch(/99.*vượt tồn 12/);
    if (q.draft?.type !== "sale-phone") throw new Error("không phải sale-phone");
    expect(q.draft.items?.[0]?.qty).toBe(12);
    const good = parse("bán iPhone 13 imei 359102881234564 kèm ốp lưng iPhone 13 và cường lực iPhone 13 trả đủ");
    expect(good.ok).toBe(true);
    if (good.draft?.type !== "sale-phone") throw new Error("không phải sale-phone");
    expect(good.draft.items?.length).toBe(2);
  });
  it("nhập kho SL0 chặn qty0; sạc không dây không khớp dây sạc; đa ý nhập+ghi chi chặn", () => {
    const zero = parse("nhập kho 0 củ sạc nhanh Apple 20W PD vốn 180k giá bán 350k");
    expect(zero.ok).toBe(false);
    if (zero.draft?.type !== "import") throw new Error("không phải import");
    expect(zero.draft.qty).toBe(0);
    expect(zero.warnings.join(" ")).toMatch(/Số lượng 0/);
    const wireless = parse("nhập kho sạc không dây số lượng 3 vốn 200k");
    if (wireless.draft?.type !== "import") throw new Error("không phải import");
    expect(wireless.draft.existingProductId).toBeNull();
    expect(wireless.draft.name).toMatch(/không dây/i);
    const multi = parse("nhập kho 10 dây sạc và ghi chi tiền vận chuyển 100k");
    expect(multi.ok).toBe(false);
    expect(multi.draft).toBeNull();
    expect(multi.warnings.join(" ")).toMatch(/nhiều ý/);
  });
  it("hỏi giá máy trần không trả pin; bán máy dung lượng phân biệt biến thể", () => {
    const pinOnly: RobotContext = {
      ...admin,
      dataset: { ...dataset, products: dataset.products.filter((x) => x.kind === "pin") },
    };
    const q = parse("hỏi giá iPhone 13", pinOnly);
    expect(q.ok).toBe(false);
    expect(q.answer + q.warnings.join(" ")).not.toContain("Pin Pisen");
    expect(q.warnings.join(" ")).toMatch(/không có điện thoại iPhone 13/);
    expect(parse("hỏi giá pin iPhone 13", pinOnly).answer).toContain("550.000");
    const sale = parse("bán iPhone 13 256GB trả đủ");
    expect(sale.ok).toBe(true);
    if (sale.draft?.type !== "sale-phone") throw new Error("không phải sale-phone");
    expect(sale.draft.productId).toBe("ph13b");
  });
  it("doanh thu tháng/năm/quý cụ thể đúng kỳ; giảm phiếu vượt ok=false", () => {
    expect(parse("doanh thu tháng 11").answer).toContain("Tháng 11/2026");
    expect(parse("doanh thu tháng 11/2025").answer).toContain("Tháng 11/2025");
    expect(parse("doanh thu năm ngoái").answer).toContain(String(Y51 - 1));
    expect(parse("doanh thu quý 4").answer).toMatch(/Quý 4\/2026.*tháng làm việc.*tiền vào két/);
    const disc = parse("tạo phiếu thay pin iPhone 13 giảm 900k khách Bình");
    expect(disc.ok).toBe(false);
    expect(disc.warnings.join(" ")).toMatch(/vượt tổng dự kiến.*chặn/);
    const discPct = parse("tạo phiếu thay pin iPhone 13 giảm 150% khách Bình");
    expect(discPct.ok).toBe(false);
  });
});

describe("Vòng 3 — bù/nộp/đóng, thuộc tính số, SL âm/lẻ, kỳ + đa ý mở màn (checker V2)", () => {
  it.each([
    "bù nốt tiền thay màn hình 900k", "bù tiền sửa máy 500k", "khách bù tiền thay pin 300k",
    "bù thêm tiền sửa máy 200k", "khách bù thêm 300k", "thanh toán nốt tiền sửa 650k",
    "gửi nốt tiền phiếu 400k", "chuyển nốt tiền máy 2tr", "đưa nốt phần thiếu 350k",
    "nộp tiền sửa máy 500k", "nộp nốt tiền phiếu 300k", "đóng tiền sửa máy 600k",
    "đóng nốt tiền đơn máy 1tr5", "khách đóng tiền thay màn 900k", "tất toán tiền phiếu sửa 900k",
    "thanh toán hóa đơn sửa chữa 650k", "cấn trừ nợ tiền sửa 300k", "khách ứng trước tiền thay màn 500k",
    "bu not tien thay man hinh 900k", "dong tien phieu 400k",
  ])("tiền phiếu/đơn cũ guide, không nháp phiếu/quỹ: %s", (cmd) => {
    const r = parse(cmd);
    expect(r.intent, cmd).toBe("guide");
    expect(r.draft, cmd).toBeNull();
  });
  it("thu khác phế liệu/thùng giấy + vận hành đóng/nộp vẫn nháp quỹ", () => {
    for (const cmd of [
      "ghi thu khác 150k tiền bán thùng giấy", "ghi thu khác 200k bán hộp giấy cũ",
      "ghi thu tiền bán giấy vụn 120k", "ghi chi đóng tiền điện 850k",
      "ghi chi nộp tiền internet 300k", "ghi chi thanh toán tiền thuê mặt bằng 5tr",
    ]) {
      const r = parse(cmd);
      expect(r.draft?.type, cmd).toBe("cash");
      expect(r.ok, cmd).toBe(true);
    }
  });
  it("thuộc tính số khớp chính xác: không có đúng số thì chặn/báo, không thay món gần", () => {
    for (const cmd of [
      "bán sạc dự phòng 5000mAh", "bán sạc dự phòng 5000", "bán sạc dự phòng 15.000mAh",
      "bán củ sạc nhanh Apple 25W", "bán dây sạc Lightning 1.5m", "bán dây sạc Lightning 2m",
      "bán thẻ nhớ 128GB", "bán thẻ nhớ 1024GB",
      "bán iPhone 13 imei 359102881234564 kèm sạc dự phòng 5000mAh trả đủ",
    ]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    const ask = parse("sạc dự phòng 5000mAh giá bao nhiêu");
    expect(ask.answer).not.toContain("450.000");
    expect(ask.answer).not.toContain("650.000");
    const imp = parse("nhập kho sạc dự phòng 5000mAh số lượng 5 vốn 130k giá bán 269k");
    if (imp.draft?.type !== "import") throw new Error("không phải import");
    expect(imp.draft.existingProductId).toBeNull();
    const exact = parse("bán sạc dự phòng 20.000mAh");
    expect(exact.ok).toBe(true);
    if (exact.draft?.type !== "sale-accessory") throw new Error("không phải sale-accessory");
    expect(exact.draft.items[0]?.sku).toBe("PK-SDP20K");
  });
  it.each([
    "nhập kho -5 dây sạc Lightning 1m vốn 60k", "nhập kho 3.5 củ sạc nhanh Apple 20W PD vốn 180k",
    "nhập kho 3,5 củ sạc nhanh Apple 20W PD vốn 180k", "nhập kho củ sạc nhanh Apple 20W PD số lượng -5 vốn 180k",
    "bán -2 củ sạc nhanh Apple 20W PD", "bán 2.5 củ sạc nhanh Apple 20W PD",
    "bán củ sạc nhanh Apple 20W PD x-2", "bán -1 vệ sinh máy", "bán 0 iPhone 13 trả đủ",
    "bán iPhone 13 imei 359102881234564 kèm -2 củ sạc nhanh Apple 20W PD trả đủ",
    "tạo phiếu thay pin iPhone 13 số lượng -1", "tạo phiếu thay pin iPhone 13 số lượng 1.5",
    "tạo phiếu thay -1 pin iPhone 13", "tạo phiếu thay pin iPhone 13 x0",
  ])("SL âm/lẻ/0 chặn ok=false, không nháp bẩn: %s", (cmd) => {
    const r = parse(cmd);
    expect(r.ok, cmd).toBe(false);
    expect(r.warnings.length, cmd).toBeGreaterThan(0);
    expect(JSON.stringify(r.draft ?? ""), cmd).not.toContain("3.5 củ");
  });
  it("doanh thu tháng+năm ngoái / MM/YYYY đúng kỳ; mở màn + nghiệp vụ chặn tách", () => {
    expect(parse("doanh thu tháng 12 năm ngoái").answer).toContain(`Tháng 12/${Y51 - 1}`);
    expect(parse("doanh thu tháng 1 năm ngoái").answer).toContain(`Tháng 01/${Y51 - 1}`);
    expect(parse("doanh thu 11/2026").answer).toContain("Tháng 11/2026");
    expect(parse("doanh thu 11-2026").answer).toContain("Tháng 11/2026");
    expect(parse("doanh thu 13/2026").warnings.join(" ")).toMatch(/không hợp lệ/);
    for (const cmd of [
      "mở Kho và bán củ sạc nhanh Apple 20W PD",
      "mở Sửa chữa và tạo phiếu thay pin iPhone 13",
      "mở Sổ quỹ và ghi chi tiền điện 500k",
    ]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.draft, cmd).toBeNull();
      expect(r.warnings.join(" "), cmd).toMatch(/nhiều ý/);
    }
    expect(parse("mở Kho").intent).toBe("navigate");
    expect(parse("mở Bán nhanh").intent).toBe("navigate");
  });
});

describe("Vòng 4 — họ checker V3 (giỏ kèm/thuộc tính/SL chữ/dứt nợ/kỳ khoảng)", () => {
  it("giỏ kèm lệch model cảnh báo, máy chính không bị cướp", () => {
    const r = parse("bán iPhone 13 Pro kèm ốp lưng iPhone 13 trả đủ");
    expect(r.draft?.type).toBe("sale-phone");
    if (r.draft?.type === "sale-phone") expect(r.draft.productId).toBe("ph13p");
    expect(r.warnings.join(" ")).toMatch(/lệch model/);
    const r2 = parse("bán iPhone 13 imei 359102881234564 kèm kính cường lực iPhone 14/15 trả đủ");
    if (r2.draft?.type === "sale-phone") expect(r2.draft.productId).toBe("ph13");
    expect(r2.warnings.join(" ")).toMatch(/lệch model/);
  });
  it("thuộc tính hãng/đơn vị sai không thay món; đúng tên nạp đúng", () => {
    expect(parse("bán SIM Vinaphone").ok).toBe(false);
    expect(parse("bán SIM 4G Viettel").ok).toBe(true);
    expect(parse("bán củ sạc nhanh Apple 65W PD").ok).toBe(false);
    expect(parse("thẻ nhớ 128GB giá bao nhiêu").answer).not.toContain("220.000");
    expect(parse("bán cường lực mờ iPhone 13").ok).toBe(false);
  });
  it("SL mọi cách ghi: âm/lẻ chữ chặn, SL chữ đúng số", () => {
    for (const cmd of [
      "bán củ sạc nhanh Apple 20W PD x(-2)", "bán củ sạc nhanh Apple 20W PD qty -2",
      "bán củ sạc nhanh Apple 20W PD số lượng = -2", "bán –2 củ sạc nhanh Apple 20W PD",
      "nhập kho - 3 củ sạc nhanh Apple 20W PD vốn 180k",
      "bán hai phẩy năm củ sạc nhanh Apple 20W PD", "bán 2 cái rưỡi củ sạc nhanh Apple 20W PD",
      "tạo phiếu thay pin iPhone 13 x(-1)", "tạo phiếu thay pin iPhone 13 số lượng hai phẩy năm",
    ]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    const ba = parse("bán ba củ sạc nhanh Apple 20W PD");
    expect(ba.ok).toBe(true);
    if (ba.draft?.type !== "sale-accessory") throw new Error("sale-accessory");
    expect(ba.draft.items[0]?.qty).toBe(3);
    const nam = parse("nhập kho củ sạc nhanh Apple 20W PD số lượng năm vốn 180k giá bán 350k");
    if (nam.draft?.type !== "import") throw new Error("import");
    expect(nam.draft.qty).toBe(5);
  });
  it("dứt nợ/đặt tiền trước/ứng tiền guide; giấy in hóa đơn là chi vận hành", () => {
    for (const cmd of [
      "khách dứt nợ tiền sửa 700k", "khách đặt tiền trước thay màn 500k",
      "trả dứt tiền máy 1tr", "khách ứng tiền sửa 300k", "dứt điểm nợ chị Lan 500k",
    ]) {
      const r = parse(cmd);
      expect(r.draft?.type, cmd).not.toBe("ticket");
      expect(r.draft?.type, cmd).not.toBe("cash");
    }
    expect(parseRobotCommand("khách dứt nợ tiền sửa 700k", admin, { forceIntent: "cash" }).draft).toBeNull();
    const giay = parse("ghi chi mua giấy in hóa đơn 180k");
    expect(giay.draft?.type).toBe("cash");
    expect(giay.ok).toBe(true);
    // Đối chứng dương: tạo phiếu đặt tiền trước vẫn nháp phiếu.
    expect(parse("tạo phiếu thay pin iPhone 13 khách đặt tiền trước 200k").draft?.type).toBe("ticket");
  });
  it("kỳ khoảng/tháng chữ/YYYY-MM đúng nhãn; đa ý chi+chi, mở+hỏi chặn tách", () => {
    expect(parse("doanh thu tháng mười một").answer).toContain("Tháng 11/2026");
    expect(parse("doanh thu từ tháng 10 đến tháng 11").answer).toContain("Từ tháng 10/2026 đến tháng 11/2026");
    expect(parse("doanh thu 6 tháng đầu năm 2026").answer).toContain("6 tháng đầu năm 2026");
    expect(parse("doanh thu 2026/11").answer).toContain("Tháng 11/2026");
    for (const cmd of ["ghi chi tiền điện 500k, ghi chi tiền nước 200k", "mở Kho xem tồn củ sạc nhanh Apple 20W PD"]) {
      const r = parse(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toMatch(/nhiều ý/);
    }
  });
  it("counter preview nhập kho không hiện vốn tự gõ", () => {
    const r = parse("nhập kho 5 củ sạc nhanh Apple 20W PD vốn 180k giá bán 350k", counter);
    expect(r.answer).not.toContain("180.000");
    expect(parse("nhập kho 5 củ sạc nhanh Apple 20W PD vốn 180k giá bán 350k").answer).toContain("180.000");
  });
});

describe("Vòng 5 — họ checker V4 (2 máy/giỏ sạc/model con/SL khoảng/cà thẻ/kỳ/đa ý)", () => {
  const ds5: StoreDataset = {
    ...dataset,
    products: [
      ...dataset.products,
      P({ id: "op13p", sku: "PK-OP13P", name: "Ốp lưng iPhone 13 Pro silicon đen", model: "iPhone 13 Pro", cost: 80000, price: 200000, qty: 4 }),
      P({ id: "cam4k", sku: "PK-CAM4K", name: "Camera hành trình 4K 60FPS", cost: 1200000, price: 1790000, qty: 2 }),
      P({ id: "banchai", sku: "PK-BANCHAI", name: "Bàn chải điện sóng âm", cost: 500000, price: 790000, qty: 2 }),
    ],
  };
  const parse5 = (cmd: string, ctx: RobotContext = { dataset: ds5, isAdmin: true, period }) =>
    parseRobotCommand(cmd, ctx);
  it("bán/kèm 2 máy chặn tách IMEI, không thay máy kèm bằng ốp/CL", () => {
    for (const cmd of [
      "bán iPhone 13 và iPhone 13 Pro trả đủ", "bán iPhone 13 + iPhone 13 Pro trả đủ",
      "bán iPhone 13 kèm iPhone 13 Pro trả đủ", "bán iPhone 13 kèm iPhone 13 trả đủ",
      "bán iPhone 13 với iPhone 13 Pro trả đủ",
    ]) {
      const r = parse5(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toMatch(/2 điện thoại|tách từng máy/);
      if (r.draft?.type === "sale-phone") expect(r.draft.items, cmd).toHaveLength(0);
    }
  });
  it("giỏ củ sạc + dây sạc mỗi món đúng SL/tổng, không nhân đôi", () => {
    for (const cmd of [
      "bán củ sạc nhanh Apple 20W PD và dây sạc Type-C 1m",
      "bán dây sạc Type-C 1m và củ sạc nhanh Apple 20W PD",
      "bán 1 củ sạc nhanh Apple 20W PD và 1 dây sạc Type-C 1m",
    ]) {
      const r = parse5(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(r.draft.items.every((i) => i.qty === 1), cmd).toBe(true);
      expect(r.draft.total, cmd).toBe(500000);
    }
    const single = parse5("bán dây sạc Type-C 1m");
    if (single.draft?.type !== "sale-accessory") throw new Error("single");
    expect(single.draft.items).toHaveLength(1);
    expect(single.draft.total).toBe(150000);
  });
  it("model con/chất liệu/token 2K khớp chính xác; preview chặn trống; hỏi giá bàn chải không thành nháp bán", () => {
    for (const cmd of [
      "bán ốp lưng iPhone 13 silicon đen", "bán ốp lưng iPhone 13 đen",
      "bán camera hành trình 2K", "bán camera hành trình 2K 60FPS",
      "bán dây sạc Type-C 2m",
    ]) {
      const r = parse5(cmd);
      expect(r.ok, cmd).toBe(false);
      if (r.draft?.type === "sale-accessory") expect(r.draft.items, cmd).toHaveLength(0);
    }
    expect(parse5("camera hành trình 2K giá bao nhiêu").answer).not.toContain("1.790.000");
    expect(parse5("ốp lưng iPhone 13 silicon đen giá bao nhiêu").answer).not.toContain("200.000");
    const ask = parse5("bàn chải điện sóng âm giá bao nhiêu");
    expect(ask.answer).toContain("790.000");
    expect(ask.draft).toBeNull();
    const imp = parse5("nhập kho ốp lưng iPhone 13 silicon đen số lượng 5 vốn 80k giá bán 200k");
    if (imp.draft?.type !== "import") throw new Error("import");
    expect(imp.draft.existingProductId).toBeNull();
  });
  it("SL khoảng/ước lượng chặn mọi lệnh, nhập không tạo món rác", () => {
    for (const cmd of [
      "bán 2-3 củ sạc nhanh Apple 20W PD", "bán 2~3 củ sạc nhanh Apple 20W PD",
      "bán 2–3 củ sạc nhanh Apple 20W PD", "bán tầm 2 củ sạc nhanh Apple 20W PD",
      "bán khoảng 2 củ sạc nhanh Apple 20W PD", "bán 2+ củ sạc nhanh Apple 20W PD",
      "nhập kho 2-3 củ sạc nhanh Apple 20W PD vốn 180k",
      "nhập kho 2~3 củ sạc nhanh Apple 20W PD vốn 180k",
      "tạo phiếu thay pin iPhone 13 số lượng 2-3",
    ]) {
      const r = parse5(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
      if (r.draft?.type === "import") expect(r.draft.name, cmd).not.toMatch(/\d[-~+]\d/);
    }
  });
  it("cà thẻ/quẹt pos/khất/gia hạn/ghi nợ/chốt sổ guide, tên khách không bẩn", () => {
    for (const cmd of [
      "khách cà thẻ tiền sửa 600k", "khách quẹt pos tiền sửa 600k",
      "khách xin khất nợ tiền sửa 500k", "khách gia hạn nợ tiền sửa 500k",
      "khách xin nợ tiền sửa 500k", "ghi nợ khách sửa máy 500k",
      "khách chốt sổ tiền sửa 700k", "khách trả góp tiền sửa 500k",
    ]) {
      const r = parse5(cmd);
      expect(r.draft?.type, cmd).not.toBe("ticket");
      expect(r.draft?.type, cmd).not.toBe("cash");
      expect(r.answer, cmd).not.toMatch(/Nháp phiếu (Cà Thẻ|Quẹt Pos|Xin Khất)/);
    }
    expect(parseRobotCommand("khách cà thẻ tiền sửa 600k", admin, { forceIntent: "ticket" }).draft).toBeNull();
    expect(parse5("ghi chi quẹt pos mua giấy in bill 120k").draft?.type).toBe("cash");
  });
  it("kỳ quý la mã/khoảng ngày/tháng sau/đầu năm đúng hoặc báo rõ; đa ý mở+mở, chi+và chặn tách", () => {
    for (const cmd of [
      "doanh thu quý IV/2026", "doanh thu từ 01/11/2026 đến 30/11/2026",
      "doanh thu ngày 15/11/2026", "doanh thu tháng tới", "doanh thu 2 tháng gần đây",
      "doanh thu năm 26", "doanh thu 2026-11",
    ]) {
      const r = parse5(cmd);
      expect(r.answer, cmd).not.toContain("Kỳ đang chọn");
      expect(r.answer, cmd).not.toContain("Tháng 06/2026");
    }
    expect(parse5("doanh thu tháng sáu năm 2026").answer).toContain("Tháng 06/2026");
    expect(parse5("doanh thu từ đầu năm đến nay", { dataset: ds5, isAdmin: true, period: { year: Y51, month: M51 } }).answer).toContain(`01/${Y51}`);
    for (const cmd of [
      "mở Kho và mở Sổ quỹ", "mở Kho rồi mở Đơn hàng",
      "ghi chi tiền điện 500k và tiền nước 200k",
      "ghi thu khác bán sắt vụn 200k và tiền thanh lý tủ 1tr",
    ]) {
      const r = parse5(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toMatch(/nhiều ý/);
    }
  });
});

describe("Vòng 6 — họ checker V5 (tặng/biếu máy, ốp/CL kèm máy trần, SL mấy/vài/ít, kg/lít, quý này/MM-YY)", () => {
  const ds6: StoreDataset = {
    ...dataset,
    products: [
      ...dataset.products,
      P({ id: "px9", sku: "M-PX9", name: "Google Pixel 9 128GB", kind: "may_android", model: "Google Pixel 9", brand: "Google", imei: "860000000000203", cost: 10000000, price: 13990000, qty: 1 }),
      P({ id: "can5", sku: "PK-CAN5", name: "Cân điện tử 5kg", cost: 200000, price: 350000, qty: 3 }),
      P({ id: "binh15", sku: "PK-BINH15", name: "Bình nước 1.5 lít", cost: 40000, price: 90000, qty: 3 }),
    ],
  };
  const parse6 = (cmd: string, ctx: RobotContext = { dataset: ds6, isAdmin: true, period }) =>
    parseRobotCommand(cmd, ctx);
  it("tặng/biếu máy thứ hai + ốp/CL kèm máy trần chặn tách, không nuốt máy", () => {
    for (const cmd of [
      "bán iPhone 13 tặng iPhone 13 Pro trả đủ",
      "bán iPhone 13 biếu iPhone 13 Pro trả đủ",
      "bán iPhone 13 quà tặng Google Pixel 9 trả đủ",
      "ban iphone 13 tang iphone 13 pro tra du",
      "bán ốp lưng iPhone 13 trong suốt kèm iPhone 13 trả đủ",
      "bán kính cường lực KingKong iPhone 13 kèm iPhone 13 trả đủ",
      "bán ốp lưng iPhone 13 trong suốt kèm máy trả đủ",
    ]) {
      const r = parse6(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    const gift = parse6("bán Google Pixel 9 tặng củ sạc nhanh Apple 20W PD trả đủ");
    expect(gift.ok).toBe(true);
    if (gift.draft?.type !== "sale-phone") throw new Error("gift");
    expect(gift.draft.items?.some((i) => i.sku === "PK-SAC20W")).toBe(true);
  });
  it("SL mấy/vài/ít/một ít/4-5/khoảng trước tên máy chặn mọi lệnh, nhập không món rác", () => {
    for (const cmd of [
      "bán mấy củ sạc nhanh Apple 20W PD", "bán vài iPhone 13 trả đủ",
      "bán một ít iPhone 13 trả đủ", "bán 1-2 Google Pixel 9 trả đủ",
      "bán 4-5 củ sạc nhanh Apple 20W PD", "bán khoảng mấy củ sạc nhanh Apple 20W PD",
      "tạo phiếu thay mấy pin iPhone 13",
      "nhập kho vài củ sạc nhanh Apple 20W PD vốn 180k",
      "nhập kho 4/5 củ sạc nhanh Apple 20W PD vốn 180k",
      "nhập kho mấy iPhone 13 vốn 9tr",
    ]) {
      const r = parse6(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
      if (cmd.startsWith("nhập")) expect(r.draft, cmd).toBeNull();
    }
    expect(parse6("bán một củ sạc nhanh Apple 20W PD").ok).toBe(true);
  });
  it("token kg/lít thuộc tính không tiền; sai thuộc tính chặn, tiền hỏng vẫn chặn", () => {
    const can = parse6("bán cân điện tử 5kg");
    expect(can.ok).toBe(true);
    if (can.draft?.type !== "sale-accessory") throw new Error("can");
    expect(can.draft.items[0]?.sku).toBe("PK-CAN5");
    expect(parse6("bán bình nước 1,5 lít").ok).toBe(true);
    for (const cmd of ["bán cân điện tử 3kg", "bán bình nước 2 lít", "bán củ sạc nhanh Apple 20W PD 100kxyz"]) {
      const r = parse6(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
  });
  it("quý này/trước tính đúng kỳ, MM/YY đúng kỳ, không lặng Kỳ đang chọn", () => {
    // Vòng 47: quý này/trước tính đúng 3 tháng làm việc nhãn F;
    // tháng không hợp lệ vẫn báo rõ, không lặng Kỳ đang chọn.
    for (const cmd of ["doanh thu quý này", "doanh thu quý trước"]) {
      const r = parse6(cmd);
      expect(r.answer, cmd).not.toContain("Kỳ đang chọn");
      expect(r.answer, cmd).toMatch(new RegExp(`Quý \\d/(${Y51}|${Y51 - 1}).*tháng làm việc.*tiền vào két`));
    }
    for (const cmd of ["doanh thu 13/26", "doanh thu 12/11"]) {
      const r = parse6(cmd);
      expect(r.answer, cmd).not.toContain("Kỳ đang chọn");
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    expect(parse6("doanh thu 11/26").answer).toContain("Tháng 11/2026");
    expect(parse6("doanh thu tháng 11-25").answer).toContain("Tháng 11/2025");
    expect(parse6("số dư quỹ").ok).toBe(true);
  });
});

describe("Vòng 7 — họ checker V6 (khuyến mãi/cho/thưởng thêm máy, đa ý đồng thời, kỳ vừa rồi/quý kế, bank/ting, giỏ cùng)", () => {
  const ds7: StoreDataset = {
    ...dataset,
    products: [
      ...dataset.products,
      P({ id: "px9", sku: "M-PX9", name: "Google Pixel 9 128GB", kind: "may_android", model: "Google Pixel 9", brand: "Google", imei: "860000000000203", cost: 10000000, price: 13990000, qty: 1 }),
    ],
  };
  const parse7 = (cmd: string, ctx: RobotContext = { dataset: ds7, isAdmin: true, period }) =>
    parseRobotCommand(cmd, ctx);
  it("khuyến mãi/cho/thưởng + thêm/kèm/luôn máy thứ hai chặn tách, tên khách sạch", () => {
    for (const cmd of [
      "bán iPhone 13 khuyến mãi thêm iPhone 13 Pro trả đủ",
      "bán iPhone 13 khuyến mãi iPhone 13 Pro trả đủ",
      "bán iPhone 13 cho thêm iPhone 13 Pro trả đủ",
      "bán iPhone 13 cho luôn Google Pixel 9 trả đủ",
      "bán iPhone 13 thưởng thêm iPhone 13 Pro trả đủ",
      "ban iphone 13 khuyen mai them iphone 13 pro tra du",
    ]) {
      const r = parse7(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
      expect(JSON.stringify(r.draft), cmd).not.toContain("Thêm");
    }
    const gift = parse7("bán Google Pixel 9 cho thêm củ sạc nhanh Apple 20W PD trả đủ cho anh Tuấn");
    expect(gift.ok).toBe(true);
    if (gift.draft?.type !== "sale-phone") throw new Error("gift7");
    expect(gift.draft.items?.some((i) => i.sku === "PK-SAC20W")).toBe(true);
    expect(gift.draft.customerName).toContain("Tuấn");
  });
  it("đa ý đồng thời/cùng lúc/song song chặn tách, giỏ nối đồng thời nạp đúng", () => {
    for (const cmd of [
      "mở Kho đồng thời Sổ quỹ", "mở Kho cùng lúc Đơn hàng",
      "ghi chi tiền điện 500k đồng thời tiền nước 200k",
      "ghi chi tiền điện 500k song song ghi chi tiền nước 200k",
    ]) {
      const r = parse7(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toMatch(/nhiều ý/);
    }
    const cart = parse7("bán củ sạc nhanh Apple 20W PD đồng thời dây sạc Lightning 1m");
    expect(cart.ok).toBe(true);
    if (cart.draft?.type !== "sale-accessory") throw new Error("cart7");
    expect(cart.draft.items.length).toBe(2);
  });
  it("kỳ tháng/năm vừa rồi/rồi đúng kỳ, quý sắp tới/kế/đầu-cuối + tuần báo rõ", () => {
    expect(parse7("doanh thu tháng vừa rồi").answer).toContain("11/2026");
    expect(parse7("doanh thu tháng rồi").answer).toContain("11/2026");
    expect(parse7("doanh thu năm vừa rồi").answer).toContain(String(Y51 - 1));
    // Vòng 47: quý sắp tới/kế + tuần rồi/vừa rồi tính đúng kỳ
    // (quý cộng 3 tháng làm việc, tuần mode tuần Dashboard/Sổ
    // quỹ) ra nhãn F; đầu/cuối quý chưa rõ quý nào vẫn báo rõ.
    for (const cmd of [
      "doanh thu quý sắp tới", "doanh thu quý kế",
      "doanh thu tuần rồi", "doanh thu tuần vừa rồi",
    ]) {
      const r = parse7(cmd);
      expect(r.answer, cmd).not.toContain("Kỳ đang chọn");
      expect(r.answer, cmd).toMatch(/tháng làm việc|tiền vào két/);
    }
    for (const cmd of ["doanh thu đầu quý", "doanh thu cuối quý"]) {
      const r = parse7(cmd);
      expect(r.answer, cmd).not.toContain("Kỳ đang chọn");
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
  });
  it("bank nốt/ting ting/momo guide không nháp phiếu tên bẩn, phí bank vẫn quỹ", () => {
    for (const cmd of [
      "khách bank nốt tiền sửa 600k", "khách ting ting tiền sửa 600k",
      "khách momo tiền sửa 600k", "khách zalopay nốt tiền sửa 600k",
    ]) {
      const r = parse7(cmd);
      expect(r.draft?.type, cmd).not.toBe("ticket");
      expect(JSON.stringify(r.draft), cmd).not.toMatch(/Bank Nốt|Ting Ting/);
    }
    expect(parse7("ghi chi phí bank 50k").draft?.type).toBe("cash");
  });
  it("giỏ nối cùng nạp đúng 2 món như cùng với, cùng khách không chặn oan", () => {
    const cart = parse7("bán củ sạc nhanh Apple 20W PD cùng dây sạc Lightning 1m");
    expect(cart.ok).toBe(true);
    if (cart.draft?.type !== "sale-accessory") throw new Error("cung7");
    expect(cart.draft.items.length).toBe(2);
    expect(parse7("bán củ sạc nhanh Apple 20W PD cùng với anh Tuấn").ok).toBe(true);
  });
});

describe("Vòng 8 — họ checker V7 (máy trần Oppo/Honor mọi hãng, cho không, kỳ nữa/năm ngoái, đa ý ngoài ra, SL/tiền hỏng, guide lóng, giỏ với cả)", () => {
  const ds8: StoreDataset = {
    ...dataset,
    products: [
      ...dataset.products,
      P({ id: "mg6p", sku: "M-MG6P", name: "Honor Magic6 Pro 512GB", kind: "may_android", model: "Honor Magic6 Pro", brand: "Honor", imei: "860000000000401", cost: 15000000, price: 19990000, qty: 1 }),
      P({ id: "mg6", sku: "M-MG6", name: "Honor Magic6 256GB", kind: "may_android", model: "Honor Magic6", brand: "Honor", imei: "860000000000402", cost: 10000000, price: 13990000, qty: 1 }),
      P({ id: "opmg6p", sku: "PK-OPMG6P", name: "Ốp lưng Honor Magic6 Pro silicon xanh", model: "Honor Magic6 Pro", cost: 120000, price: 290000, qty: 4 }),
      P({ id: "pinmg6p", sku: "PIN-MG6P", name: "Pin Honor Magic6 Pro", kind: "pin", model: "Honor Magic6 Pro", cost: 600000, price: 990000, qty: 3 }),
      P({ id: "reno12", sku: "M-RENO12", name: "Oppo Reno12 256GB", kind: "may_android", model: "Oppo Reno12", brand: "Oppo", imei: "860000000000405", cost: 7000000, price: 9990000, qty: 1 }),
      P({ id: "opreno12", sku: "PK-OPRENO12", name: "Ốp lưng Oppo Reno12 silicon hồng", model: "Oppo Reno12", cost: 80000, price: 200000, qty: 4 }),
      P({ id: "pinreno12", sku: "PIN-RENO12", name: "Pin Oppo Reno12", kind: "pin", model: "Oppo Reno12", cost: 400000, price: 750000, qty: 3 }),
    ],
  };
  const parse8 = (cmd: string, ctx: RobotContext = { dataset: ds8, isAdmin: true, period }) =>
    parseRobotCommand(cmd, ctx);
  it("máy trần Honor/Oppo ra sale-phone đúng IMEI, ốp cùng model không cướp, phiếu pin khớp kho", () => {
    const r = parse8("bán Honor Magic6 Pro trả đủ");
    expect(r.ok).toBe(true);
    if (r.draft?.type !== "sale-phone") throw new Error("honor8");
    expect(r.draft.productId).toBe("mg6p");
    expect(r.draft.sku).toBe("M-MG6P");
    const r2 = parse8("bán Oppo Reno12 trả đủ");
    if (r2.draft?.type !== "sale-phone") throw new Error("oppo8");
    expect(r2.draft.productId).toBe("reno12");
    const t = parse8("tạo phiếu thay pin Honor Magic6 Pro");
    if (t.draft?.type !== "ticket") throw new Error("ticket8");
    expect(t.draft.ticket.parts[0]?.sale).toBe(990000);
    const t2 = parse8("tạo phiếu thay pin Oppo Reno12");
    if (t2.draft?.type !== "ticket") throw new Error("ticket8b");
    expect(t2.draft.ticket.parts[0]?.sale).toBe(750000);
  });
  it("cho không/miễn phí máy thứ hai chặn tách, cho không ốp đúng nạp trộn", () => {
    for (const cmd of [
      "bán Honor Magic6 Pro cho không Honor Magic6 trả đủ",
      "bán Honor Magic6 Pro tặng miễn phí Honor Magic6 trả đủ",
      "ban Honor Magic6 Pro cho khong Honor Magic6 tra du",
    ]) {
      const r = parse8(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    const gift = parse8("bán Honor Magic6 Pro cho không ốp lưng Honor Magic6 Pro silicon xanh trả đủ");
    expect(gift.ok).toBe(true);
    if (gift.draft?.type !== "sale-phone") throw new Error("gift8");
    expect(gift.draft.items?.some((i) => i.sku === "PK-OPMG6P")).toBe(true);
  });
  it("kỳ tháng trước/sau nữa, tháng này/cùng kỳ năm ngoái, đầu-cuối năm, ngày mai đúng kỳ", () => {
    expect(parse8("doanh thu tháng trước nữa").answer).toContain("10/2026");
    expect(parse8("doanh thu tháng sau nữa").answer).toContain("02/2027");
    expect(parse8("doanh thu tháng này năm ngoái").answer).toContain(mmYyyy51(Y51 - 1, M51));
    expect(parse8("doanh thu cùng kỳ năm ngoái").answer).toContain(mmYyyy51(Y51 - 1, 12)); // tháng đang chọn (12) của năm ngoái
    expect(parse8("doanh thu tháng đầu năm").answer).toContain("01/2026");
    expect(parse8("doanh thu tháng cuối năm").answer).toContain("12/2026");
    expect(parse8("doanh thu năm trước nữa").answer).toContain(String(Y51 - 2));
    expect(parse8("doanh thu ngày mai").answer).not.toContain("Kỳ đang chọn");
  });
  it("đa ý ngoài ra chi+chi chặn tách; SL 5 6/gần chục nhập + giảm 50kxyz chặn rõ", () => {
    const multi = parse8("ghi chi tiền điện 500k ngoài ra tiền nước 200k");
    expect(multi.ok).toBe(false);
    expect(multi.warnings.join(" ")).toMatch(/nhiều ý/);
    for (const cmd of [
      "bán 5 6 củ sạc nhanh Apple 20W PD",
      "nhập kho gần chục củ sạc nhanh Apple 20W PD vốn 180k",
      "bán củ sạc nhanh Apple 20W PD giảm 50kxyz",
      "bán củ sạc nhanh Apple 20W PD bớt 50kxyz",
    ]) {
      const r = parse8(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
  });
  it("chạm/tap thẻ, nạp ví, ting rồi, tiền về, bắn tiền guide tên sạch kể cả ép intent; giỏ với cả nạp đúng", () => {
    for (const cmd of [
      "khách chạm thẻ tiền sửa 600k", "khách tap thẻ tiền sửa 600k",
      "khách nạp ví tiền sửa 600k", "khách ting rồi tiền sửa 600k",
      "tiền sửa về rồi 600k", "khách bắn tiền sửa 600k",
    ]) {
      const r = parse8(cmd);
      expect(r.draft?.type, cmd).not.toBe("ticket");
      expect(JSON.stringify(r.draft), cmd).not.toMatch(/Chạm Thẻ|Tap Thẻ|Nạp Ví/);
      const forced = parseRobotCommand(cmd, { dataset: ds8, isAdmin: true, period }, { forceIntent: "cash" });
      expect(forced.draft?.type, cmd).not.toBe("cash");
    }
    const cart = parse8("bán củ sạc nhanh Apple 20W PD với cả dây sạc Lightning 1m");
    expect(cart.ok).toBe(true);
    if (cart.draft?.type !== "sale-accessory") throw new Error("cart8");
    expect(cart.draft.items.length).toBe(2);
  });
});

describe("Robot builder vòng 9 — sửa NO-GO checker V8 theo cấu trúc", () => {
  const ds9: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "lava", sku: "M-LAVA", name: "Lava Agni 3 256GB", kind: "may_android", model: "Lava Agni 3", imei: "860000000000700", cost: 5490000, price: 6490000, qty: 1 }),
      P({ id: "oplava", sku: "PK-OPLAVA", name: "Ốp lưng Lava Agni 3 silicon đen", model: "Lava Agni 3", cost: 50000, price: 150000, qty: 4 }),
      P({ id: "pinlava", sku: "PIN-LAVA", name: "Pin Lava Agni 3", kind: "pin", model: "Lava Agni 3", cost: 390000, price: 590000, qty: 3 }),
      P({ id: "tcl", sku: "M-TCL", name: "TCL 50 SE 256GB", kind: "may_android", model: "TCL 50 SE", imei: "860000000000701", cost: 3000000, price: 4490000, qty: 1 }),
      P({ id: "optcl", sku: "PK-OPTCL", name: "Ốp lưng TCL 50 SE silicon xám", model: "TCL 50 SE", cost: 50000, price: 130000, qty: 4 }),
      P({ id: "fair", sku: "M-FAIR", name: "Fairphone 5 256GB", kind: "may_android", model: "Fairphone 5", imei: "860000000000702", cost: 10990000, price: 12990000, qty: 1 }),
      P({ id: "cu65", sku: "PK-CU65", name: "Củ sạc GaN 65W trắng", cost: 300000, price: 550000, qty: 9 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse9 = (cmd: string) => parseRobotCommand(cmd, { dataset: ds9, isAdmin: true, period: { year: 2026, month: 12 } });
  it("máy trần hãng lạ ra máy đúng IMEI, ốp không cướp, phiếu pin khớp kho", () => {
    const r = parse9("bán Lava Agni 3 trả đủ");
    expect(r.ok).toBe(true);
    if (r.draft?.type !== "sale-phone") throw new Error("lava");
    expect(r.draft.productId).toBe("lava");
    const debt = parse9("bán TCL 50 SE trả trước 1tr còn nợ hẹn 15/01 cho chị Lan 0912345678");
    if (debt.draft?.type !== "sale-phone") throw new Error("tcl");
    expect(debt.draft.paid).toBe(1000000);
    const ticket = parse9("tạo phiếu thay pin Lava Agni 3");
    if (ticket.draft?.type !== "ticket") throw new Error("pin lava");
    expect(ticket.draft.ticket.model).toBe("Lava Agni 3");
    expect(ticket.draft.ticket.parts[0]?.sale).toBe(590000);
    expect(parse9("bán ốp lưng Lava Agni 3 silicon đen kèm theo Lava Agni 3 trả đủ").ok).toBe(false);
  });
  it("không/miễn thu máy hai chặn tách; đa ý chưa kể/thêm vào nữa chặn", () => {
    for (const cmd of [
      "bán Lava Agni 3 không thu tiền Fairphone 5 trả đủ",
      "bán Lava Agni 3 miễn thu Fairphone 5 trả đủ",
      "ghi chi tiền điện 500k chưa kể tiền nước 200k",
      "ghi chi tiền điện 500k thêm vào nữa tiền nước 200k",
    ]) {
      const r = parse9(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
  });
  it("kỳ N tháng/tiếp theo/liền/năm kia/hôm sau/cùng tháng/nửa năm đúng kỳ", () => {
    for (const [cmd, expectText] of [
      ["doanh thu 2 tháng trước", "10/2026"], ["doanh thu ba tháng sau", "03/2027"],
      ["doanh thu tháng tiếp theo", "01/2027"], ["doanh thu tháng liền trước", "11/2026"],
      ["doanh thu năm kia", String(Y51 - 2)], ["doanh thu cùng tháng năm ngoái", mmYyyy51(Y51 - 1, 12)],
      ["doanh thu tháng sau nữa nữa", "03/2027"], ["doanh thu nửa năm trước", prevHalfEnd51],
    ] as const) {
      expect(parse9(cmd).answer, cmd).toContain(expectText);
    }
    expect(parse9("doanh thu hôm sau").answer).not.toContain("Kỳ đang chọn");
  });
  it("giảm giá/bớt giá/chiết khấu/% áp đúng tổng sau giảm, không giá ghi", () => {
    for (const [cmd, total] of [
      ["bán củ sạc GaN 65W trắng giảm giá 50k", 500000],
      ["bán củ sạc GaN 65W trắng bớt giá 50k", 500000],
      ["bán củ sạc GaN 65W trắng chiết khấu 50k", 500000],
      ["bán củ sạc GaN 65W trắng giảm 10%", 495000],
    ] as const) {
      const r = parse9(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(r.draft.total, cmd).toBe(total);
      expect(r.warnings.join(" "), cmd).not.toContain("giá ghi");
    }
  });
  it("guide họ thanh toán xong/rồi/thành công, không nháp phiếu tên bẩn", () => {
    for (const cmd of [
      "chuyển khoản xong sửa 600k", "ck xong sửa 600k", "đã thanh toán sửa 600k",
      "giao dịch thành công sửa 600k", "khách pos rồi sửa 600k",
      "khách Apple Pay rồi sửa 600k", "khách ví điện tử rồi sửa 600k",
    ]) {
      const r = parse9(cmd);
      expect(r.intent, cmd).toBe("guide");
      expect(r.draft, cmd).toBeNull();
    }
  });
});

describe("Robot builder vòng 10 — sửa NO-GO checker V9 theo cấu trúc", () => {
  const ds10: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "ipse", sku: "M-IPSE", name: "iPhone SE 128GB", kind: "may_iphone", model: "iPhone SE", imei: "860000000000798", cost: 7000000, price: 9990000, qty: 1 }),
      P({ id: "opipse", sku: "PK-OPIPSE", name: "Ốp lưng iPhone SE silicon đen", model: "iPhone SE", cost: 50000, price: 140000, qty: 4 }),
      P({ id: "pinipse", sku: "PIN-IPSE", name: "Pin iPhone SE", kind: "pin", model: "iPhone SE", cost: 300000, price: 590000, qty: 3 }),
      P({ id: "pxfold", sku: "M-PXFOLD", name: "Google Pixel Fold 256GB", kind: "may_android", model: "Google Pixel Fold", imei: "860000000000797", cost: 20000000, price: 26990000, qty: 1 }),
      P({ id: "oppix", sku: "PK-OPPX", name: "Ốp lưng Google Pixel Fold da đen", model: "Google Pixel Fold", cost: 120000, price: 320000, qty: 4 }),
      P({ id: "pinpix", sku: "PIN-PX", name: "Pin Google Pixel Fold", kind: "pin", model: "Google Pixel Fold", cost: 800000, price: 1390000, qty: 3 }),
      P({ id: "pine", sku: "M-PINE", name: "PinePhone Pro 256GB", kind: "may_android", model: "PinePhone Pro", imei: "860000000000800", cost: 7000000, price: 8990000, qty: 1 }),
      P({ id: "cu65b", sku: "PK-CU65B", name: "Củ sạc nhanh 65W trắng", model: "Sạc Nhanh", cost: 260000, price: 490000, qty: 6 }),
      P({ id: "captc", sku: "PK-CAPTC", name: "Cáp sạc Type C 1m đen", model: "Type C", cost: 60000, price: 150000, qty: 8 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse10 = (cmd: string) => parseRobotCommand(cmd, { dataset: ds10, isAdmin: true, period: { year: 2026, month: 12 } });
  it("model không số máy trần/phiếu pin đúng, ốp không cướp, ốp riêng không chặn oan", () => {
    for (const [cmd, id] of [["bán iPhone SE trả đủ", "ipse"], ["bán Google Pixel Fold trả đủ", "pxfold"], ["bán PinePhone Pro trả đủ", "pine"]] as const) {
      const r = parse10(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error(cmd);
      expect(r.draft.productId, cmd).toBe(id);
    }
    const ticket = parse10("tạo phiếu thay pin iPhone SE");
    if (ticket.draft?.type !== "ticket") throw new Error("pin se");
    expect(ticket.draft.ticket.model).toBe("iPhone SE");
    expect(ticket.draft.ticket.parts[0]?.sale).toBe(590000);
    const op = parse10("bán ốp lưng iPhone SE silicon đen");
    expect(op.ok).toBe(true);
    if (op.draft?.type !== "sale-accessory") throw new Error("op se");
    expect(op.draft.items[0]?.sku).toBe("PK-OPIPSE");
    // Model phụ kiện từ thường không thành máy: cáp Type C đúng cáp.
    const cap = parse10("bán cáp sạc Type C 1m đen");
    expect(cap.ok).toBe(true);
    if (cap.draft?.type !== "sale-accessory") throw new Error("cap");
    expect(cap.draft.items[0]?.sku).toBe("PK-CAPTC");
  });
  it("biên khỏi/chẳng/đừng/miễn/không + đòi/nhận/lấy/tính/thu đối xứng, máy đầu không bị nuốt", () => {
    for (const cmd of [
      "bán iPhone SE khỏi đòi tiền Google Pixel Fold trả đủ",
      "bán iPhone SE chẳng nhận tiền Google Pixel Fold trả đủ",
      "bán iPhone SE đừng đòi tiền Google Pixel Fold trả đủ",
      "bán iPhone SE miễn đòi tiền Google Pixel Fold trả đủ",
      "ban iPhone SE khoi doi tien Google Pixel Fold tra du",
    ]) {
      const r = parse10(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
      if (r.draft?.type === "sale-phone") expect(r.draft.productId, cmd).not.toBe("pxfold");
    }
  });
  it("đa ý không kể/thêm một khoản nữa/ngoài khoản đó chặn; giỏ không kể nạp 2 món", () => {
    for (const cmd of [
      "ghi chi tiền điện 500k không kể tiền nước 200k",
      "ghi chi tiền điện 500k thêm một khoản nữa tiền nước 200k",
      "ghi chi tiền điện 500k ngoài khoản đó tiền nước 200k",
      "mở Kho không kể mở Sổ quỹ",
    ]) {
      const r = parse10(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    const cart = parse10("bán củ sạc nhanh 65W trắng không kể cáp sạc Type C 1m đen");
    expect(cart.ok).toBe(true);
    if (cart.draft?.type !== "sale-accessory") throw new Error("cart10");
    expect(cart.draft.items.length).toBe(2);
    expect(cart.draft.total).toBe(640000);
  });
  it("preview bán máy giảm nêu giảm + còn thu", () => {
    const r = parse10("bán PinePhone Pro giảm giá 1tr trả đủ");
    expect(r.ok).toBe(true);
    if (r.draft?.type !== "sale-phone") throw new Error("giam may");
    expect(r.draft.discount).toBe(1000000);
    expect(r.draft.paid).toBe(7990000);
    expect(r.answer).toContain("giảm 1.000.000");
    expect(r.answer).toContain("còn thu 7.990.000");
  });
});

describe("Robot builder vòng 11 — sửa NO-GO checker V10 theo cấu trúc", () => {
  const ds11: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "mud11", sku: "M-MUD11", name: "Mudita Pure 256GB", kind: "may_android", model: "Mudita Pure", imei: "860000000000810", cost: 6000000, price: 7990000, qty: 1 }),
      P({ id: "sol11", sku: "M-SOL11", name: "Solana Saga 256GB", kind: "may_android", model: "Solana Saga", imei: "860000000000811", cost: 11000000, price: 14990000, qty: 1 }),
      P({ id: "cu11", sku: "PK-CU11", name: "Củ sạc nhanh 65W trắng", cost: 260000, price: 490000, qty: 6 }),
      P({ id: "cap11", sku: "PK-CAP11", name: "Cáp sạc Type C 3m đen", cost: 90000, price: 190000, qty: 8 }),
      P({ id: "capbr11", sku: "PK-CAPBR11", name: "Cáp Braided Nylon đen", model: "Braided Nylon", cost: 70000, price: 150000, qty: 8 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse11 = (cmd: string) => parseRobotCommand(cmd, { dataset: ds11, isAdmin: true, period: { year: 2026, month: 12 } });
  it("biên negator tổ hợp trợ từ bất kỳ + động từ tiền: máy hai chặn, máy đầu giữ", () => {
    for (const cmd of [
      "bán Mudita Pure không cần phải lấy tiền Solana Saga trả đủ",
      "bán Mudita Pure không có cần phải lấy tiền Solana Saga trả đủ",
      "bán Mudita Pure miễn có cần phải đòi tiền Solana Saga trả đủ",
      "bán Mudita Pure khỏi cần thiết phải thu tiền Solana Saga trả đủ",
      "bán Mudita Pure chẳng hề cần phải tính tiền Solana Saga trả đủ",
      "bán Mudita Pure không cần phải thanh toán Solana Saga trả đủ",
      "ban Mudita Pure khong co can phai lay tien Solana Saga tra du",
    ]) {
      const r = parse11(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
      if (r.draft?.type === "sale-phone") expect(r.draft.productId, cmd).not.toBe("sol11");
    }
  });
  it("một họ nối đa ý dùng chung: cộng thêm/chưa nhắc đến/kèm theo đó/một ý nữa chặn; giỏ nạp", () => {
    for (const cmd of [
      "ghi chi tiền điện 500k cộng thêm tiền nước 200k",
      "ghi chi tiền điện 500k chưa nhắc đến tiền nước 200k",
      "ghi chi tiền điện 500k không tính đến tiền nước 200k",
      "ghi chi tiền điện 500k kèm theo đó tiền nước 200k",
      "ghi chi tiền điện 500k một ý nữa tiền nước 200k",
      "ghi chi tien dien 500k cong them tien nuoc 200k",
      "tạo phiếu thay pin Mudita Pure cộng thêm ghi chi tiền điện 500k",
      "mở kho một ý nữa ghi chi tiền điện 500k",
    ]) {
      const r = parse11(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    for (const cmd of [
      "bán củ sạc nhanh 65W trắng cộng thêm cáp sạc Type C 3m đen",
      "bán củ sạc nhanh 65W trắng kèm theo đó cáp sạc Type C 3m đen",
      "bán củ sạc nhanh 65W trắng một ý nữa cáp sạc Type C 3m đen",
    ]) {
      const cart = parse11(cmd);
      expect(cart.ok, cmd).toBe(true);
      if (cart.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(cart.draft.items.length, cmd).toBe(2);
      expect(cart.draft.total, cmd).toBe(680000);
    }
  });
  it("danh từ phụ kiện trước model phân biệt giả bán đúng phụ kiện, không thành máy", () => {
    const r = parse11("bán cáp Braided Nylon đen");
    expect(r.ok).toBe(true);
    if (r.draft?.type !== "sale-accessory") throw new Error("cap braided");
    expect(r.draft.items[0]?.sku).toBe("PK-CAPBR11");
    const kem = parse11("bán Mudita Pure tặng kèm cáp Braided Nylon đen trả đủ");
    expect(kem.ok).toBe(true);
    if (kem.draft?.type !== "sale-phone") throw new Error("kem cap");
    expect(kem.draft.productId).toBe("mud11");
    expect(kem.draft.items?.some((i) => i.sku === "PK-CAPBR11")).toBe(true);
  });
  it("giảm thêm/bớt thêm áp giảm như giảm giá (tiền + % + máy)", () => {
    for (const [cmd, total] of [
      ["bán củ sạc nhanh 65W trắng giảm thêm 90k", 400000],
      ["bán củ sạc nhanh 65W trắng bớt thêm 90k", 400000],
      ["bán củ sạc nhanh 65W trắng giảm thêm 10%", 441000],
    ] as const) {
      const r = parse11(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(r.draft.total, cmd).toBe(total);
      expect(r.warnings.join(" "), cmd).not.toContain("giá ghi");
    }
    const phone = parse11("bán Mudita Pure giảm thêm 500k trả đủ");
    expect(phone.ok).toBe(true);
    if (phone.draft?.type !== "sale-phone") throw new Error("may giam them");
    expect(phone.draft.discount).toBe(500000);
    expect(phone.draft.paid).toBe(7490000);
    expect(phone.answer).toContain("giảm 500.000");
  });
});

describe("Robot builder vòng 12 — sửa NO-GO checker V11 theo cấu trúc", () => {
  const ds12: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "jel12", sku: "M-JEL12", name: "Unihertz Jelly 128GB", kind: "may_android", model: "Unihertz Jelly", imei: "860000000000820", cost: 4000000, price: 4990000, qty: 1 }),
      P({ id: "jelstar12", sku: "M-JELSTAR12", name: "Unihertz Jelly Star 128GB", kind: "may_android", model: "Unihertz Jelly Star", imei: "860000000000821", cost: 5200000, price: 6490000, qty: 1 }),
      P({ id: "mur12", sku: "M-MUR12", name: "Murena One 128GB", kind: "may_android", model: "Murena One", imei: "860000000000822", cost: 7200000, price: 8990000, qty: 1 }),
      P({ id: "dor12", sku: "M-DOR12", name: "Doro Aurora 128GB", kind: "may_android", model: "Doro Aurora", imei: "860000000000823", cost: 3600000, price: 4490000, qty: 1 }),
      P({ id: "pinjel12", sku: "PIN-JEL12", name: "Pin Unihertz Jelly", kind: "pin", model: "Unihertz Jelly", cost: 234000, price: 390000, qty: 3 }),
      P({ id: "pinjelstar12", sku: "PIN-JELSTAR12", name: "Pin Unihertz Jelly Star", kind: "pin", model: "Unihertz Jelly Star", cost: 294000, price: 490000, qty: 3 }),
      P({ id: "cu12", sku: "PK-CU12", name: "Củ sạc nhanh 65W trắng", cost: 260000, price: 490000, qty: 6 }),
      P({ id: "cap12", sku: "PK-CAP12", name: "Cáp sạc Type C 3m đen", cost: 90000, price: 190000, qty: 8 }),
      P({ id: "md12", sku: "PK-MD12", name: "Miếng dán Nano Shield", model: "Nano Shield", cost: 40000, price: 110000, qty: 9 }),
      P({ id: "tui12", sku: "PK-TUI12", name: "Túi Velvet Pouch", model: "Velvet Pouch", cost: 30000, price: 85000, qty: 9 }),
      P({ id: "den12", sku: "PK-DEN12", name: "Đèn Aurora Glow", model: "Aurora Glow", cost: 90000, price: 210000, qty: 5 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse12 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: ds12, isAdmin: admin, period: { year: 2026, month: 12 } });
  it("một họ nối đa ý dùng chung: nói/bao gồm/phần/cộng luôn/kèm vào đó/bổ sung chặn quỹ; giỏ nạp", () => {
    for (const cmd of [
      "ghi chi tiền điện 500k chưa nói đến tiền nước 200k",
      "ghi chi tiền điện 500k không bao gồm tiền nước 200k",
      "ghi chi tiền điện 500k một phần nữa tiền nước 200k",
      "ghi chi tiền điện 500k cộng luôn tiền nước 200k",
      "ghi chi tiền điện 500k cộng vào tiền nước 200k",
      "ghi chi tiền điện 500k kèm vào đó tiền nước 200k",
      "ghi chi tiền điện 500k bổ sung thêm tiền nước 200k",
      "ghi chi tien dien 500k chua noi den tien nuoc 200k",
      "bán Doro Aurora trả đủ cộng luôn ghi chi tiền điện 500k",
    ]) {
      const r = parse12(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toContain("nhiều ý");
    }
    const sales = parse12("ghi chi tiền điện 500k chưa nói đến tiền nước 200k", false);
    expect(sales.ok).toBe(false);
    expect(sales.warnings.join(" ")).toContain("nhiều ý");
    for (const cmd of [
      "bán củ sạc nhanh 65W trắng cộng luôn cáp sạc Type C 3m đen",
      "bán củ sạc nhanh 65W trắng kèm vào đó cáp sạc Type C 3m đen",
      "bán củ sạc nhanh 65W trắng một phần nữa cáp sạc Type C 3m đen",
    ]) {
      const cart = parse12(cmd);
      expect(cart.ok, cmd).toBe(true);
      if (cart.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(cart.draft.items.length, cmd).toBe(2);
    }
  });
  it("biên negator chả/đâu + nhất thiết/bắt buộc/việc gì tổ hợp: máy hai chặn, tên sạch", () => {
    for (const cmd of [
      "bán Murena One không nhất thiết phải lấy tiền Doro Aurora trả đủ",
      "bán Murena One chẳng việc gì phải thu tiền Doro Aurora trả đủ",
      "bán Murena One đâu cần phải lấy tiền Doro Aurora trả đủ",
      "bán Murena One chả cần phải thu tiền Doro Aurora trả đủ",
      "bán Murena One không bắt buộc phải lấy tiền Doro Aurora trả đủ",
      "bán Murena One khỏi cần thiết gì phải lấy tiền Doro Aurora trả đủ",
      "ban Murena One khong nhat thiet phai lay tien Doro Aurora tra du",
    ]) {
      const r = parse12(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
      if (r.draft?.type === "sale-phone") expect(r.draft.productId, cmd).not.toBe("dor12");
    }
    const single = parse12("bán Murena One chưa nhất thiết phải thu tiền");
    if (single.draft?.type === "sale-phone") {
      expect(single.draft.customerName).not.toContain("Nhất");
    }
  });
  it("model exact-token thắng hậu tố chữ bất kỳ: Jelly ≠ Jelly Star mọi đường", () => {
    const jelly = parse12("bán Unihertz Jelly trả đủ");
    expect(jelly.ok).toBe(true);
    if (jelly.draft?.type !== "sale-phone") throw new Error("jelly");
    expect(jelly.draft.productId).toBe("jel12");
    const star = parse12("bán Unihertz Jelly Star trả đủ");
    expect(star.ok).toBe(true);
    if (star.draft?.type !== "sale-phone") throw new Error("jelly star");
    expect(star.draft.productId).toBe("jelstar12");
    const pin = parse12("tạo phiếu thay pin Unihertz Jelly");
    if (pin.draft?.type !== "ticket") throw new Error("pin jelly");
    expect(pin.draft.ticket.parts[0]?.sale).toBe(390000);
    const sales = parse12("bán Unihertz Jelly trả đủ", false);
    expect(sales.ok).toBe(true);
    if (sales.draft?.type !== "sale-phone") throw new Error("jelly sales");
    expect(sales.draft.productId).toBe("jel12");
  });
  it("miếng dán/túi/đèn là phụ kiện; giảm sâu/luôn/thêm nữa/bớt sâu áp giảm", () => {
    for (const [cmd, sku] of [
      ["bán miếng dán Nano Shield", "PK-MD12"],
      ["bán túi Velvet Pouch", "PK-TUI12"],
      ["bán đèn Aurora Glow", "PK-DEN12"],
    ] as const) {
      const r = parse12(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(r.draft.items[0]?.sku, cmd).toBe(sku);
    }
    for (const cmd of [
      "bán củ sạc nhanh 65W trắng giảm sâu 90k",
      "bán củ sạc nhanh 65W trắng giảm luôn 90k",
      "bán củ sạc nhanh 65W trắng giảm thêm nữa 90k",
      "bán củ sạc nhanh 65W trắng giảm tiếp nữa 90k",
      "bán củ sạc nhanh 65W trắng bớt sâu 90k",
    ]) {
      const r = parse12(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(r.draft.discount, cmd).toBe(90000);
      expect(r.draft.total, cmd).toBe(400000);
    }
    const phone = parse12("bán Murena One giảm sâu 500k trả đủ");
    expect(phone.ok).toBe(true);
    if (phone.draft?.type !== "sale-phone") throw new Error("may giam sau");
    expect(phone.draft.discount).toBe(500000);
    expect(phone.answer).toContain("giảm 500.000");
    expect(phone.answer).toContain("còn thu");
  });
});

describe("Robot builder vòng 13 — sửa NO-GO checker V12 theo cấu trúc", () => {
  const ds13: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "arlo13", sku: "M-ARLO13", name: "Selwick Arlo 256GB trắng", kind: "may_android", model: "Selwick Arlo", color: "trắng", imei: "860000000001130", cost: 4900000, price: 6190000, qty: 1 }),
      P({ id: "arlox13", sku: "M-ARLOX13", name: "Selwick Arlo X9 256GB đen", kind: "may_android", model: "Selwick Arlo X9", color: "đen", imei: "860000000001131", cost: 6600000, price: 8290000, qty: 1 }),
      P({ id: "oparlo13", sku: "PK-OPARLO13", name: "Ốp lưng Selwick Arlo chống sốc đen", model: "Selwick Arlo", cost: 60000, price: 180000, qty: 6 }),
      P({ id: "oparlox13", sku: "PK-OPARLOX13", name: "Ốp lưng Selwick Arlo X9 chống sốc đen", model: "Selwick Arlo X9", cost: 60000, price: 180000, qty: 6 }),
      P({ id: "cu13", sku: "PK-CU13", name: "Củ sạc nhanh 45W trắng", cost: 220000, price: 420000, qty: 6 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse13 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: ds13, isAdmin: admin, period: { year: 2026, month: 12 } });
  it("token chữ-số X9 không tách SL: ốp riêng/kèm/kèm trần đúng biến thể, SL x2 thật giữ", () => {
    const alone = parse13("bán ốp lưng Selwick Arlo X9 chống sốc đen");
    expect(alone.ok).toBe(true);
    if (alone.draft?.type !== "sale-accessory") throw new Error("op x9");
    expect(alone.draft.items[0]).toMatchObject({ sku: "PK-OPARLOX13", qty: 1 });
    const kem = parse13("bán Selwick Arlo X9 tặng kèm ốp lưng Selwick Arlo X9 chống sốc đen trả đủ");
    expect(kem.ok).toBe(true);
    if (kem.draft?.type !== "sale-phone") throw new Error("kem x9");
    expect(kem.draft.items?.[0]).toMatchObject({ sku: "PK-OPARLOX13", qty: 1 });
    const tran = parse13("bán Selwick Arlo X9 kèm ốp trả đủ");
    expect(tran.ok).toBe(true);
    if (tran.draft?.type !== "sale-phone") throw new Error("kem tran x9");
    expect(tran.draft.items?.[0]?.sku).toBe("PK-OPARLOX13");
    const qty = parse13("bán ốp lưng Selwick Arlo X9 chống sốc đen x2");
    expect(qty.ok).toBe(true);
    if (qty.draft?.type !== "sale-accessory") throw new Error("op x9 x2");
    expect(qty.draft.items[0]).toMatchObject({ sku: "PK-OPARLOX13", qty: 2 });
    const cu = parse13("bán củ sạc nhanh 45W trắng x3");
    if (cu.draft?.type !== "sale-accessory") throw new Error("cu x3");
    expect(cu.draft.items[0]).toMatchObject({ sku: "PK-CU13", qty: 3 });
  });
  it("guide cách/làm sao/hướng dẫn mọi họ không nháp; lệnh thật giữ nguyên", () => {
    for (const cmd of [
      "cách tạo phiếu thay pin Selwick Arlo", "làm sao ghi chi tiền điện 500k",
      "hướng dẫn bán máy Selwick Arlo", "chỉ cách nhập kho củ sạc nhanh 45W trắng",
      "làm thế nào để bán Selwick Arlo", "tạo phiếu thay pin Selwick Arlo như thế nào",
      "cach tao phieu thay pin Selwick Arlo", "huong dan ghi chi tien dien 500k",
    ]) {
      const r = parse13(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.intent, cmd).toBe("guide");
    }
    expect(parse13("bán Selwick Arlo trả đủ").draft?.type).toBe("sale-phone");
    expect(parse13("ghi chi tiền điện 500k").draft?.type).toBe("cash");
  });
  it("màu máy sai chặn như dung lượng, màu đúng bán, bản màu không đa ý oan, chị Hồng không oan", () => {
    const wrong = parse13("bán Selwick Arlo màu hồng trả đủ");
    expect(wrong.ok).toBe(false);
    expect(wrong.warnings.join(" ")).toContain("màu hồng");
    const right = parse13("bán Selwick Arlo màu trắng trả đủ");
    expect(right.ok).toBe(true);
    const banMau = parse13("bán Selwick Arlo bản màu tím trả đủ");
    expect(banMau.ok).toBe(false);
    expect(banMau.warnings.join(" ")).not.toContain("nhiều ý");
    const customer = parse13("bán Selwick Arlo cho chị Hồng trả đủ");
    expect(customer.ok).toBe(true);
    const sales = parse13("ban Selwick Arlo mau den tra du", false);
    expect(sales.ok).toBe(false);
  });
  it("kỳ mơ hồ dạo này/gần đây/lúc này/hiện nay/bây giờ báo rõ; kỳ cụ thể giữ", () => {
    for (const cmd of ["doanh thu dạo này", "doanh thu gần đây", "lãi lúc này", "doanh thu hiện nay", "doanh thu bây giờ"]) {
      const r = parse13(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toContain("chưa xác định");
      expect(r.answer, cmd).not.toContain("Kỳ đang chọn");
    }
    expect(parse13("doanh thu 3 tháng gần đây").ok).toBe(true);
    expect(parse13("doanh thu tháng này").ok).toBe(true);
  });
});

describe("Robot builder vòng 14 — sửa NO-GO checker V13 theo cấu trúc", () => {
  const ds14: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "vane14", sku: "M-VANE14", name: "Ostrel Vane 256GB đen", kind: "may_android", model: "Ostrel Vane", color: "đen", imei: "860000000003401", cost: 4800000, price: 6090000, qty: 1 }),
      P({ id: "juno14", sku: "M-JUNO14", name: "Kestrel Juno 128GB xanh dương", kind: "may_android", model: "Kestrel Juno", color: "xanh dương", imei: "860000000003402", cost: 3100000, price: 3990000, qty: 1 }),
      P({ id: "opvane14", sku: "PK-OPVANE14", name: "Ốp lưng Ostrel Vane chống sốc đen", model: "Ostrel Vane", cost: 55000, price: 165000, qty: 8 }),
      P({ id: "pinvane14", sku: "PIN-VANE14", name: "Pin Ostrel Vane", kind: "pin", model: "Ostrel Vane", cost: 260000, price: 440000, qty: 3 }),
      P({ id: "cu14", sku: "PK-CU14", name: "Củ sạc nhanh 65W trắng", cost: 240000, price: 470000, qty: 8 }),
      P({ id: "capcn14", sku: "PK-CAPCN14", name: "Cáp cách nhiệt bọc dù đen", cost: 50000, price: 125000, qty: 8 }),
      P({ id: "vi14", sku: "PK-VI14", name: "Ví da Harbor Mint", model: "Harbor Mint", cost: 90000, price: 210000, qty: 7 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse14 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: ds14, isAdmin: admin, period: { year: 2026, month: 12 } });
  it("negator tu từ cần gì/mắc gì/tội gì/việc gì + máy hai chặn tách", () => {
    for (const cmd of [
      "bán Ostrel Vane cần gì phải lấy tiền Kestrel Juno trả đủ",
      "bán Ostrel Vane mắc gì phải thu tiền Kestrel Juno trả đủ",
      "bán Ostrel Vane tội gì phải lấy tiền Kestrel Juno trả đủ",
      "bán Ostrel Vane việc gì phải lấy tiền Kestrel Juno trả đủ",
      "ban Ostrel Vane can gi phai lay tien Kestrel Juno tra du",
    ]) {
      const r = parse14(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
      if (r.draft?.type === "sale-phone") expect(r.draft.productId, cmd).not.toBe("juno14");
    }
  });
  it("guide mọi phrasing hỏi cách không nháp; cáp cách nhiệt/chị Cách giữ", () => {
    for (const cmd of [
      "có cách nào để tạo phiếu thay pin Ostrel Vane không",
      "các bước tạo phiếu thay pin Ostrel Vane",
      "tạo phiếu thay pin Ostrel Vane kiểu gì",
      "ghi chi tiền điện 500k ra sao",
      "cho mình hỏi cách ghi chi tiền điện 500k",
      "robot ơi cách bán máy Ostrel Vane",
      "làm ơn chỉ giúp cách tạo phiếu sửa chữa",
      "phương pháp ghi chi tiền điện 500k",
      "làm như nào để bán máy Ostrel Vane",
      "sao để tạo phiếu thay pin Ostrel Vane",
      "hỏi chút cách bán máy Ostrel Vane",
      "bán máy Ostrel Vane như nào",
      "ghi chi tiền điện 500k kiểu nào",
      "nhập kho củ sạc nhanh 65W trắng bằng cách gì",
    ]) {
      const r = parse14(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.intent, cmd).toBe("guide");
    }
    expect(parse14("có cách nào để tạo phiếu thay pin Ostrel Vane không", false).draft).toBeNull();
    const cap = parse14("bán cáp cách nhiệt bọc dù đen");
    expect(cap.ok).toBe(true);
    const chiCach = parse14("bán Ostrel Vane cho chị Cách trả đủ");
    expect(chiCach.ok).toBe(true);
  });
  it("kèm/tặng SL trần giữ SL; SL đầu/cuối segment; giá nhập không đa ý; ví da phụ kiện", () => {
    for (const [cmd, qty] of [
      ["bán Ostrel Vane kèm 2 ốp trả đủ", 2],
      ["bán Ostrel Vane tặng hai ốp trả đủ", 2],
      ["bán Ostrel Vane kèm x3 ốp trả đủ", 3],
    ] as const) {
      const r = parse14(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error(cmd);
      expect(r.draft.items?.[0], cmd).toMatchObject({ sku: "PK-OPVANE14", qty });
    }
    // Kèm món kho không có: chặn rõ, không bán lặng máy chính.
    const noStock = parse14("bán Ostrel Vane kèm 2 balo trả đủ");
    expect(noStock.ok).toBe(false);
    expect(noStock.warnings.join(" ")).toContain("Không tìm thấy món kèm");
    for (const [cmd, sku, qty] of [
      ["bán x2 ốp lưng Ostrel Vane chống sốc đen", "PK-OPVANE14", 2],
      ["bán 3 cái ốp lưng Ostrel Vane chống sốc đen", "PK-OPVANE14", 3],
      ["bán ốp lưng Ostrel Vane chống sốc đen 2 cái", "PK-OPVANE14", 2],
      ["bán củ sạc nhanh 65W trắng 2 cái", "PK-CU14", 2],
      ["bán ví da Harbor Mint", "PK-VI14", 1],
      ["bán 2 ví da Harbor Mint", "PK-VI14", 2],
    ] as const) {
      const r = parse14(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(r.draft.items[0], cmd).toMatchObject({ sku, qty });
    }
    const nhap = parse14("nhập kho 5 củ sạc nhanh 65W trắng giá nhập 240k");
    expect(nhap.ok).toBe(true);
    expect(nhap.draft?.type).toBe("import");
  });
  it("giảm bổ ngữ bất kỳ áp giảm máy + phụ kiện, preview nêu giảm + còn thu", () => {
    for (const cmd of [
      "bán Ostrel Vane giảm kịch sàn 500k trả đủ",
      "bán Ostrel Vane giảm sập sàn 500k trả đủ",
      "bán Ostrel Vane bớt chút đỉnh 500k trả đủ",
      "bán Ostrel Vane giảm hết cỡ 500k trả đủ",
    ]) {
      const r = parse14(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error(cmd);
      expect(r.draft.discount, cmd).toBe(500000);
      expect(r.answer, cmd).toContain("giảm 500.000");
      expect(r.answer, cmd).toContain("còn thu");
    }
    const pk = parse14("bán củ sạc nhanh 65W trắng sale sập sàn 90k");
    expect(pk.ok).toBe(true);
    if (pk.draft?.type !== "sale-accessory") throw new Error("pk giam");
    expect(pk.draft.discount).toBe(90000);
  });
  it("kỳ mơ hồ mọi phrasing báo rõ; kỳ cụ thể giữ", () => {
    for (const cmd of [
      "doanh thu mới đây", "doanh thu vừa rồi", "doanh thu bữa giờ",
      "doanh thu đợt này", "doanh thu kỳ này", "lãi lâu nay bao nhiêu",
      "doanh thu từ trước tới nay", "doanh thu hôm rày",
      "doanh thu mấy bữa nay", "doanh thu thời gian qua",
      "doanh thu mấy hôm nay",
    ]) {
      const r = parse14(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toContain("chưa xác định");
      expect(r.answer, cmd).not.toContain("Kỳ đang chọn");
      expect(r.answer, cmd).not.toContain("Hôm nay");
    }
    expect(parse14("doanh thu tháng vừa rồi").ok).toBe(true);
    expect(parse14("doanh thu tháng này").ok).toBe(true);
    expect(parse14("doanh thu hôm nay").ok).toBe(true);
  });
});

describe("Robot builder vòng 15 — sửa NO-GO checker V14 theo cấu trúc", () => {
  const ds15: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "wrenq715", sku: "M-WRENQ715", name: "Caspian Wren Q7 512GB xanh", kind: "may_android", model: "Caspian Wren Q7", color: "xanh", imei: "860000000004402", cost: 7800000, price: 9790000, qty: 1 }),
      P({ id: "fen15", sku: "M-FEN15", name: "Borealis Fen 128GB trắng", kind: "may_android", model: "Borealis Fen", color: "trắng", imei: "860000000004403", cost: 3400000, price: 4390000, qty: 1 }),
      P({ id: "opfen15", sku: "PK-OPFEN15", name: "Ốp lưng Borealis Fen chống sốc đen", model: "Borealis Fen", cost: 50000, price: 145000, qty: 6 }),
      P({ id: "pinfen15", sku: "PIN-FEN15", name: "Pin Borealis Fen", kind: "pin", model: "Borealis Fen", cost: 220000, price: 390000, qty: 3 }),
      P({ id: "cu15", sku: "PK-CU15", name: "Củ sạc nhanh 45W đen", cost: 180000, price: 340000, qty: 6 }),
      P({ id: "baoda15", sku: "PK-BAODA15", name: "Bao da Lumen Trail", model: "Lumen Trail", cost: 95000, price: 230000, qty: 5 }),
      P({ id: "de15", sku: "PK-DE15", name: "Đế sạc Lumen Trail", model: "Lumen Trail", cost: 120000, price: 260000, qty: 5 }),
      P({ id: "hop15", sku: "PK-HOP15", name: "Hộp đựng Lumen Trail", model: "Lumen Trail", cost: 40000, price: 110000, qty: 5 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse15 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: ds15, isAdmin: admin, period: { year: 2026, month: 12 } });
  it("negator mắc công gì/hà tất/quái gì/hà cớ/ích gì + máy hai chặn tách", () => {
    for (const neg of ["mắc công gì phải", "hà tất phải", "cần quái gì phải", "tội quái gì phải", "hà cớ phải", "ích gì phải", "mất công gì phải"]) {
      const cmd = `bán Caspian Wren Q7 ${neg} lấy tiền Borealis Fen trả đủ`;
      const r = parse15(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    expect(parse15("ban Caspian Wren Q7 mac cong gi phai lay tien Borealis Fen tra du").ok).toBe(false);
    expect(parse15("bán Borealis Fen trả đủ").ok).toBe(true);
  });
  it("guide muốn hỏi về việc/thắc mắc việc không nháp; lệnh thật/hỏi giá giữ", () => {
    for (const cmd of [
      "muốn hỏi về việc tạo phiếu thay pin Borealis Fen",
      "muốn hỏi về việc ghi chi tiền điện 500k",
      "thắc mắc việc ghi chi tiền điện 500k",
      "cho hỏi về việc tạo phiếu thay pin Borealis Fen",
      "muốn thắc mắc về việc bán máy Borealis Fen",
      "hỏi về việc nhập kho củ sạc nhanh 45W đen",
    ]) {
      const r = parse15(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.intent, cmd).toBe("guide");
    }
    expect(parse15("muốn hỏi về việc tạo phiếu thay pin Borealis Fen", false).draft).toBeNull();
    expect(parse15("tạo phiếu thay pin Borealis Fen").draft?.type).toBe("ticket");
    expect(parse15("hỏi giá củ sạc nhanh 45W đen").intent).not.toBe("guide");
  });
  it("kèm bao da/đế/hộp đựng trần đúng món ×N, không nạp ốp thay, không mất SL/trả đủ", () => {
    for (const [cmd, sku, qty] of [
      ["bán Borealis Fen kèm 2 bao da trả đủ", "PK-BAODA15", 2],
      ["bán Borealis Fen kèm 2 đế trả đủ", "PK-DE15", 2],
      ["bán Borealis Fen kèm 2 hộp đựng trả đủ", "PK-HOP15", 2],
    ] as const) {
      const r = parse15(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error(cmd);
      expect(r.draft.items?.[0], cmd).toMatchObject({ sku, qty });
      expect(r.draft.debt, cmd).toBe(0);
    }
  });
  it("SL xN cuối lead mới đúng món/SL; nhập đơn giá (nhập)/giá vốn nhập khớp existing", () => {
    for (const [cmd, sku, qty] of [
      ["bán bao da Lumen Trail x2", "PK-BAODA15", 2],
      ["bán đế sạc Lumen Trail x2", "PK-DE15", 2],
      ["bán hộp đựng Lumen Trail x3", "PK-HOP15", 3],
    ] as const) {
      const r = parse15(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(r.draft.items[0], cmd).toMatchObject({ sku, qty });
    }
    for (const lbl of ["đơn giá nhập", "đơn giá", "giá vốn nhập", "chi phí nhập", "vốn nhập"]) {
      const cmd = `nhập kho 5 củ sạc nhanh 45W đen ${lbl} 180k`;
      const r = parse15(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "import") throw new Error(cmd);
      expect(r.draft.existingProductId, cmd).toBe("cu15");
      expect(r.draft.cost, cmd).toBe(180000);
      expect(r.draft.name, cmd).toBe("Củ sạc nhanh 45W đen");
    }
  });
  it("kỳ giai đoạn/mùa/hồi/vài-ít hôm nay báo rõ; kỳ rõ giữ", () => {
    for (const cmd of ["doanh thu giai đoạn này", "doanh thu mùa này", "lãi mùa này", "doanh thu hồi nãy", "doanh thu hồi sớm", "doanh thu mấy mùa nay", "doanh thu vài hôm nay", "doanh thu ít hôm nay"]) {
      const r = parse15(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.answer, cmd).not.toContain("Kỳ đang chọn");
      expect(r.answer, cmd).not.toContain("Hôm nay");
    }
    expect(parse15("doanh thu tháng này").ok).toBe(true);
    expect(parse15("doanh thu hôm nay").ok).toBe(true);
  });
});

describe("Robot builder vòng 16 — sửa NO-GO checker V15 theo cấu trúc", () => {
  const ds16: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "sarr16", sku: "M-SARR16", name: "Tobin Sarr 512GB xanh", kind: "may_android", model: "Tobin Sarr", color: "xanh", imei: "860000000006604", cost: 7800000, price: 9790000, qty: 1 }),
      P({ id: "quill16", sku: "M-QUILL16", name: "Maren Quill 128GB xám", kind: "may_android", model: "Maren Quill", color: "xám", imei: "860000000006603", cost: 3400000, price: 4390000, qty: 1 }),
      P({ id: "pinquill16", sku: "PIN-QUILL16", name: "Pin Maren Quill", kind: "pin", model: "Maren Quill", cost: 220000, price: 380000, qty: 3 }),
      P({ id: "cu16", sku: "PK-CU16", name: "Củ sạc nhanh 65W trắng", cost: 210000, price: 390000, qty: 6 }),
      P({ id: "baoda16", sku: "PK-BAODA16", name: "Bao da Lio Fenwick", model: "Lio Fenwick", cost: 98000, price: 230000, qty: 5 }),
      P({ id: "giado16", sku: "PK-GIADO16", name: "Giá đỡ Lio Fenwick", model: "Lio Fenwick", cost: 62000, price: 150000, qty: 5 }),
      P({ id: "de16", sku: "PK-DE16", name: "Đế sạc Lio Fenwick", model: "Lio Fenwick", cost: 118000, price: 260000, qty: 5 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse16 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: ds16, isAdmin: admin, period: { year: 2026, month: 12 } });
  it("negator lo/sợ/ngại/tiếc/uổng/phí-mất-tốn sức/hao công/chuyện/khỉ/quái quỷ/thế gì + máy hai chặn tách", () => {
    for (const neg of ["lo gì phải", "sợ gì phải", "ngại gì phải", "tiếc gì phải", "uổng gì phải", "phí sức gì phải", "mất sức gì phải", "tốn sức chi phải", "hao công gì phải", "chuyện gì phải", "khỉ gì phải", "quái quỷ gì phải", "thế gì phải", "buồn gì phải", "mệt chi phải"]) {
      const cmd = `bán Tobin Sarr ${neg} lấy tiền Maren Quill trả đủ`;
      const r = parse16(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    expect(parse16("ban Tobin Sarr lo gi phai lay tien Maren Quill tra du").ok).toBe(false);
    expect(parse16("bán Tobin Sarr lo gì phải lấy tiền Maren Quill trả đủ", false).ok).toBe(false);
    expect(parse16("bán Maren Quill trả đủ").ok).toBe(true);
  });
  it("guide tìm hiểu/hỏi han/hỏi chút-xíu-thêm-kỹ/tư vấn việc không nháp; lệnh thật/hỏi giá giữ", () => {
    for (const cmd of [
      "muốn tìm hiểu việc tạo phiếu thay pin Maren Quill",
      "hỏi han việc tạo phiếu thay pin Maren Quill",
      "hỏi chút về việc tạo phiếu thay pin Maren Quill",
      "hỏi xíu về việc bán máy Maren Quill",
      "muốn hỏi thêm về việc nhập kho củ sạc nhanh 65W trắng",
      "hỏi kỹ về việc tạo phiếu thay pin Maren Quill",
      "tư vấn về việc tạo phiếu thay pin Maren Quill",
      "tư vấn việc ghi chi tiền điện 500k",
      "tham khảo việc tạo phiếu thay pin Maren Quill",
    ]) {
      const r = parse16(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.intent, cmd).toBe("guide");
    }
    expect(parse16("tư vấn việc tạo phiếu thay pin Maren Quill", false).draft).toBeNull();
    expect(parse16("tạo phiếu thay pin Maren Quill").draft?.type).toBe("ticket");
    expect(parse16("hỏi giá bao da Lio Fenwick").answer).toContain("230.000");
    expect(parse16("ghi chi tiền điện 500k").draft?.type).toBe("cash");
  });
  it("kèm sẵn đúng món, kèm giá đỡ không đa ý oan, nhập giá thành nhập, giảm xả hàng áp thật", () => {
    for (const [cmd, sku, qty] of [
      ["bán Maren Quill kèm sẵn 2 bao da trả đủ", "PK-BAODA16", 2],
      ["bán Maren Quill kèm 2 giá đỡ trả đủ", "PK-GIADO16", 2],
      ["bán Maren Quill kèm sẵn luôn 2 giá đỡ trả đủ", "PK-GIADO16", 2],
      ["bán Maren Quill tặng kèm sẵn 2 đế trả đủ", "PK-DE16", 2],
    ] as const) {
      const r = parse16(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error(cmd);
      expect(r.draft.items?.[0], cmd).toMatchObject({ sku, qty });
    }
    for (const lbl of ["giá thành nhập", "giá thành", "giá mua sỉ"]) {
      const cmd = `nhập kho 5 củ sạc nhanh 65W trắng ${lbl} 210k`;
      const r = parse16(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "import") throw new Error(cmd);
      expect(r.draft.existingProductId, cmd).toBe("cu16");
      expect(r.draft.cost, cmd).toBe(210000);
      expect(r.draft.name, cmd).toBe("Củ sạc nhanh 65W trắng");
    }
    for (const mod of ["giảm xả hàng", "xả hàng", "bớt thanh lý"]) {
      const cmd = `bán Maren Quill ${mod} 400k trả đủ`;
      const r = parse16(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error(cmd);
      expect(r.draft.discount, cmd).toBe(400000);
      expect(r.draft.paid, cmd).toBe(3990000);
    }
  });
  it("kỳ vừa nãy/sắp tới báo rõ, phụ kiện hẹn trả chặn thu đủ; kỳ rõ giữ", () => {
    for (const cmd of ["doanh thu vừa nãy", "doanh thu sắp tới", "doanh thu vừa xong", "lãi sắp đến"]) {
      const r = parse16(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.answer, cmd).not.toContain("Kỳ đang chọn");
    }
    expect(parse16("doanh thu tháng sắp tới").ok).toBe(true);
    for (const cmd of ["bán đế sạc Lio Fenwick hẹn trả sau", "bán bao da Lio Fenwick trả sau", "bán đế sạc Lio Fenwick hẹn trả 30/12"]) {
      const r = parse16(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toMatch(/thu đủ/);
    }
    expect(parse16("bán đế sạc Lio Fenwick hẹn trả sau", false).ok).toBe(false);
  });
});

describe("Robot builder vòng 17 — sửa NO-GO checker V16 theo cấu trúc", () => {
  const ds17: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "vahl17", sku: "M-VAHL17", name: "Soren Vahl 128GB đen", kind: "may_android", model: "Soren Vahl", color: "đen", imei: "860000000008801", cost: 4000000, price: 5290000, qty: 1 }),
      P({ id: "cast17", sku: "M-CAST17", name: "Mira Castellan 256GB trắng", kind: "may_android", model: "Mira Castellan", color: "trắng", imei: "860000000008802", cost: 6000000, price: 7490000, qty: 1 }),
      P({ id: "pinvahl17", sku: "PIN-VAHL17", name: "Pin Soren Vahl", kind: "pin", model: "Soren Vahl", cost: 200000, price: 350000, qty: 3 }),
      P({ id: "cu17", sku: "PK-CU17", name: "Củ sạc nhanh 65W trắng", cost: 180000, price: 340000, qty: 6 }),
      P({ id: "khay17", sku: "PK-KHAY17", name: "Khay đựng Tavish Rune", model: "Tavish Rune", cost: 40000, price: 110000, qty: 5 }),
      P({ id: "kep17", sku: "PK-KEP17", name: "Kẹp Tavish Rune", model: "Tavish Rune", cost: 35000, price: 90000, qty: 5 }),
      P({ id: "chande17", sku: "PK-CHANDE17", name: "Chân đế Tavish Rune", model: "Tavish Rune", cost: 70000, price: 160000, qty: 5 }),
      P({ id: "gay17", sku: "PK-GAY17", name: "Gậy Tavish Rune", model: "Tavish Rune", cost: 80000, price: 180000, qty: 5 }),
      P({ id: "baoda17", sku: "PK-BAODA17", name: "Bao da Tavish Rune", model: "Tavish Rune", cost: 100000, price: 240000, qty: 5 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse17 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: ds17, isAdmin: admin, period: { year: 2026, month: 12 } });
  it("negator filler chứ/thế/vậy + giữ/xin/vay/mượn/chi tiền + máy hai chặn tách", () => {
    for (const cmd of [
      "bán Soren Vahl lo gì chứ phải lấy tiền Mira Castellan trả đủ",
      "bán Soren Vahl lo gì chứ phải giữ tiền Mira Castellan trả đủ",
      "bán Soren Vahl sợ gì thế phải xin tiền Mira Castellan trả đủ",
      "bán Soren Vahl ngại gì vậy phải vay tiền Mira Castellan trả đủ",
      "bán Soren Vahl lo gì nữa phải mượn tiền Mira Castellan trả đủ",
      "ban Soren Vahl lo gi chu phai giu tien Mira Castellan tra du",
    ]) {
      const r = parse17(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    expect(parse17("bán Soren Vahl lo gì chứ phải xin tiền Mira Castellan trả đủ", false).ok).toBe(false);
    expect(parse17("bán Soren Vahl trả đủ").ok).toBe(true);
  });
  it("guide chỉ giáo/chỉ dẫn/nghiên cứu/xem xét/trao đổi/xin lời khuyên/hỏi ý kiến/giải thích/nói chuyện/đọc việc không nháp", () => {
    for (const cmd of [
      "xin chỉ giáo việc tạo phiếu thay pin Soren Vahl",
      "nhờ chỉ dẫn việc ghi chi tiền điện 500k",
      "nghiên cứu việc tạo phiếu thay pin Soren Vahl",
      "xem xét việc ghi chi tiền điện 500k",
      "trao đổi về việc tạo phiếu thay pin Soren Vahl",
      "xin lời khuyên việc nhập kho củ sạc nhanh 65W trắng",
      "hỏi ý kiến việc tạo phiếu thay pin Soren Vahl",
      "giải thích việc tạo phiếu thay pin Soren Vahl",
      "nói chuyện về việc bán máy Soren Vahl",
      "doc ve viec tao phieu thay pin Soren Vahl",
    ]) {
      const r = parse17(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.intent, cmd).toBe("guide");
    }
    expect(parse17("nghiên cứu việc tạo phiếu thay pin Soren Vahl", false).draft).toBeNull();
    expect(parse17("tạo phiếu thay pin Soren Vahl").draft?.type).toBe("ticket");
    expect(parse17("hỏi giá bao da Tavish Rune").answer).toContain("240.000");
  });
  it("kèm/bán lẻ khay đựng/kẹp/chân đế/gậy đúng món ×N, nhập tiền nhập kho, giảm thu hồi vốn áp thật", () => {
    for (const [cmd, sku, qty] of [
      ["bán Soren Vahl kèm 2 khay đựng trả đủ", "PK-KHAY17", 2],
      ["bán Soren Vahl kèm 3 kẹp trả đủ", "PK-KEP17", 3],
      ["bán Soren Vahl kèm 2 chân đế trả đủ", "PK-CHANDE17", 2],
      ["bán Soren Vahl kèm hai gậy trả đủ", "PK-GAY17", 2],
    ] as const) {
      const r = parse17(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error(cmd);
      expect(r.draft.items?.[0], cmd).toMatchObject({ sku, qty });
    }
    for (const [cmd, sku, qty] of [
      ["bán khay đựng Tavish Rune x2", "PK-KHAY17", 2],
      ["bán kẹp Tavish Rune 3 cái", "PK-KEP17", 3],
      ["bán x2 chân đế Tavish Rune", "PK-CHANDE17", 2],
      ["bán gậy x2", "PK-GAY17", 2],
    ] as const) {
      const r = parse17(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(r.draft.items, cmd).toHaveLength(1);
      expect(r.draft.items[0], cmd).toMatchObject({ sku, qty });
    }
    for (const lbl of ["tiền nhập kho", "tiền mua vào", "tiền vốn"]) {
      const cmd = `nhập kho 5 củ sạc nhanh 65W trắng ${lbl} 180k`;
      const r = parse17(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "import") throw new Error(cmd);
      expect(r.draft.existingProductId, cmd).toBe("cu17");
      expect(r.draft.cost, cmd).toBe(180000);
      expect(r.draft.name, cmd).toBe("Củ sạc nhanh 65W trắng");
    }
    for (const mod of ["giảm thu hồi vốn", "bớt thu hồi vốn", "sale thu hồi vốn", "giảm nhanh thu hồi vốn"]) {
      const cmd = `bán Soren Vahl ${mod} 300k trả đủ`;
      const r = parse17(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error(cmd);
      expect(r.draft.discount, cmd).toBe(300000);
      expect(r.draft.paid, cmd).toBe(4990000);
    }
  });
  it("kỳ mới rồi/vừa mới/sắp sửa tới/chuẩn bị tới báo rõ; kỳ rõ giữ", () => {
    for (const cmd of ["doanh thu mới rồi", "doanh thu vừa mới", "doanh thu sắp sửa tới", "doanh thu chuẩn bị tới", "lãi mới rồi"]) {
      const r = parse17(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.answer, cmd).not.toContain("Kỳ đang chọn");
    }
    expect(parse17("doanh thu tháng này").ok).toBe(true);
  });
});

describe("Robot builder vòng 18 — fail-safe cấu trúc sửa NO-GO checker V17", () => {
  const ds18: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "vant18", sku: "M-VANT18", name: "Sorrel Vantico 256GB trắng", kind: "may_android", model: "Sorrel Vantico", color: "trắng", imei: "860000000008801", cost: 5200000, price: 6790000, qty: 1 }),
      P({ id: "quis18", sku: "M-QUIS18", name: "Lumeno Quistal 128GB xám", kind: "may_android", model: "Lumeno Quistal", color: "xám", imei: "860000000008803", cost: 3300000, price: 4290000, qty: 1 }),
      P({ id: "pinquis18", sku: "PIN-QUIS18", name: "Pin Lumeno Quistal", kind: "pin", model: "Lumeno Quistal", cost: 210000, price: 370000, qty: 3 }),
      P({ id: "but18", sku: "PK-BUT18", name: "Bút cảm ứng Brevano", model: "Brevano", cost: 95000, price: 230000, qty: 5 }),
      P({ id: "sotay18", sku: "PK-SOTAY18", name: "Sổ tay Brevano", model: "Brevano", cost: 35000, price: 95000, qty: 5 }),
      P({ id: "baoda18", sku: "PK-BAODA18", name: "Bao da Brevano", model: "Brevano", cost: 105000, price: 250000, qty: 5 }),
      P({ id: "sim18", sku: "DV-SIM18", name: "SIM Brevano", kind: "dich_vu", model: "Brevano", cost: 52000, price: 155000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse18 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: ds18, isAdmin: admin, period: { year: 2026, month: 12 } });
  it("negator filler kia + hốt/vét/túm/nắm/bắt/quơ/cào/rinh tiền + máy hai chặn tách (fail-safe bất kể connector)", () => {
    for (const cmd of [
      "bán Sorrel Vantico màu trắng lo gì kia phải lấy tiền Lumeno Quistal trả đủ",
      "bán Sorrel Vantico màu trắng lo gì phải hốt tiền Lumeno Quistal trả đủ",
      "bán Sorrel Vantico màu trắng lo gì phải vét tiền Lumeno Quistal trả đủ",
      "bán Sorrel Vantico màu trắng sợ gì phải túm tiền Lumeno Quistal trả đủ",
      "bán Sorrel Vantico màu trắng lo gì phải nắm tiền Lumeno Quistal trả đủ",
      "bán Sorrel Vantico màu trắng lo gì phải bắt tiền Lumeno Quistal trả đủ",
      "bán Sorrel Vantico màu trắng lo gì phải quơ tiền Lumeno Quistal trả đủ",
      "bán Sorrel Vantico màu trắng lo gì phải cào tiền Lumeno Quistal trả đủ",
      "bán Sorrel Vantico màu trắng xyzabc Lumeno Quistal trả đủ",
      "ban Sorrel Vantico mau trang lo gi kia phai hot tien Lumeno Quistal tra du",
    ]) {
      const r = parse18(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    expect(parse18("bán Sorrel Vantico màu trắng lo gì phải hốt tiền Lumeno Quistal trả đủ", false).ok).toBe(false);
    expect(parse18("bán Lumeno Quistal trả đủ").ok).toBe(true);
  });
  it("guide phổ biến/truyền đạt/giảng/diễn giải/thuyết minh/phân tích/mổ xẻ/tham vấn/kinh nghiệm/kể/tâm sự/khai sáng/ngâm cứu + khung lạ việc/chuyện không nháp", () => {
    for (const cmd of [
      "phổ biến kiến thức về việc tạo phiếu thay pin Lumeno Quistal",
      "truyền đạt việc tạo phiếu thay pin Lumeno Quistal",
      "giảng giải việc tạo phiếu thay pin Lumeno Quistal",
      "diễn giải việc tạo phiếu thay pin Lumeno Quistal",
      "thuyết minh việc tạo phiếu thay pin Lumeno Quistal",
      "phân tích việc tạo phiếu thay pin Lumeno Quistal",
      "mổ xẻ việc tạo phiếu thay pin Lumeno Quistal",
      "tham vấn việc ghi chi 500k tiền điện",
      "xin kinh nghiệm việc ghi chi 500k tiền điện",
      "chia sẻ kinh nghiệm về việc ghi chi 500k tiền điện",
      "kể nghe việc bán máy Lumeno Quistal",
      "tâm sự việc bán máy Lumeno Quistal",
      "khai sáng việc nhập kho 5 bút cảm ứng Brevano giá vốn 95k",
      "ngâm cứu việc nhập kho 5 bút cảm ứng Brevano giá vốn 95k",
      "tọa đàm việc tạo phiếu thay pin Lumeno Quistal",
      "pho bien kien thuc ve viec tao phieu thay pin Lumeno Quistal",
    ]) {
      const r = parse18(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.intent, cmd).toBe("guide");
    }
    expect(parse18("phổ biến kiến thức về việc tạo phiếu thay pin Lumeno Quistal", false).draft).toBeNull();
    expect(parse18("tạo phiếu thay pin Lumeno Quistal").draft?.type).toBe("ticket");
  });
  it("kèm/bán lẻ bút cảm ứng/sổ tay đúng SL; giảm cho mau hết/cho nhanh trôi áp thật; phụ kiện trả dần chặn", () => {
    for (const [cmd, sku, qty] of [
      ["bán Lumeno Quistal kèm 2 bút cảm ứng trả đủ", "PK-BUT18", 2],
      ["bán Lumeno Quistal kèm ba sổ tay trả đủ", "PK-SOTAY18", 3],
    ] as const) {
      const r = parse18(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error(cmd);
      expect(r.draft.items?.[0], cmd).toMatchObject({ sku, qty });
    }
    for (const [cmd, sku, qty] of [
      ["bán bút cảm ứng Brevano x2 trả đủ", "PK-BUT18", 2],
      ["bán hai sổ tay Brevano trả đủ", "PK-SOTAY18", 2],
    ] as const) {
      const r = parse18(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(r.draft.items[0], cmd).toMatchObject({ sku, qty });
    }
    for (const cmd of [
      "bán Lumeno Quistal bớt cho mau hết 400k trả đủ",
      "bán Lumeno Quistal hạ giá cho nhanh trôi 400k trả đủ",
    ]) {
      const r = parse18(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error(cmd);
      expect(r.draft.discount, cmd).toBe(400000);
    }
    for (const cmd of ["bán bao da Brevano trả dần", "bán SIM Brevano trả dần", "bán bao da Brevano góp dần"]) {
      const r = parse18(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
  });
  it("kỳ ban/khi nãy/tức thì/chốc-lát-tí nữa/mai mốt báo rõ; kỳ rõ giữ", () => {
    for (const cmd of [
      "doanh thu ban nãy", "doanh thu khi nãy", "doanh thu mới tức thì",
      "doanh thu tức thì", "doanh thu chốc nữa", "doanh thu lát nữa",
      "doanh thu tí nữa", "doanh thu mai mốt", "doanh thu hồi nãy",
    ]) {
      const r = parse18(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.answer + r.warnings.join(" "), cmd).toMatch(/chưa xác định|chưa rõ/);
      expect(r.answer, cmd).not.toContain("Kỳ đang chọn (12/2026): doanh thu");
    }
    expect(parse18("doanh thu tháng này").ok).toBe(true);
  });
});

describe("Robot builder vòng 19 — fail-safe cấu trúc sửa NO-GO checker V18", () => {
  const ds19: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "kel19", sku: "M-KEL19", name: "Zorvane Kelthara 256GB trắng", kind: "may_android", model: "Zorvane Kelthara", color: "trắng", imei: "860000000009901", cost: 6500000, price: 8290000, qty: 1 }),
      P({ id: "sov19", sku: "M-SOV19", name: "Mirandel Sovani 128GB xám", kind: "may_android", model: "Mirandel Sovani", color: "xám", imei: "860000000009903", cost: 4300000, price: 5490000, qty: 1 }),
      P({ id: "pinsov19", sku: "PIN-SOV19", name: "Pin Mirandel Sovani", kind: "pin", model: "Mirandel Sovani", cost: 270000, price: 450000, qty: 3 }),
      P({ id: "cu19", sku: "PK-CU19", name: "Củ sạc nhanh 88W đen", cost: 300000, price: 520000, qty: 6 }),
      P({ id: "den19", sku: "PK-DEN19", name: "Đèn pin Quistrel", model: "Quistrel", cost: 80000, price: 210000, qty: 9 }),
      P({ id: "tui19", sku: "PK-TUI19", name: "Túi chống nước Quistrel", model: "Quistrel", cost: 45000, price: 130000, qty: 9 }),
      P({ id: "bao19", sku: "PK-BAO19", name: "Bao da Quistrel", model: "Quistrel", cost: 120000, price: 270000, qty: 9 }),
      P({ id: "sim19", sku: "DV-SIM19", name: "SIM Quistrel", kind: "dich_vu", model: "Quistrel", cost: 60000, price: 180000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse19 = (cmd: string, admin = true) =>
    parseRobotCommand(cmd, { dataset: ds19, isAdmin: admin, period: { year: 2026, month: 12 } });
  it("phủ định không/đừng/chớ/chưa/không cần + động từ nghiệp vụ không nháp; lệnh thật giữ", () => {
    for (const cmd of [
      "không tạo phiếu thay pin Mirandel Sovani",
      "đừng ghi chi 500k tiền điện",
      "không nhập kho 5 củ sạc nhanh 88W đen giá vốn 300k",
      "không bán bao da Quistrel trả đủ",
      "đừng bán Mirandel Sovani trả đủ",
      "không ghi thu 500k tiền mặt",
      "không cần tạo phiếu thay pin Mirandel Sovani",
      "chớ ghi chi 500k tiền điện",
      "thôi đừng tạo phiếu thay pin Mirandel Sovani",
      "khong tao phieu thay pin Mirandel Sovani",
      "chưa bán Mirandel Sovani",
      "tuyệt đối không ghi chi 500k tiền điện",
    ]) {
      const r = parse19(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse19("không tạo phiếu thay pin Mirandel Sovani", false).draft).toBeNull();
    expect(parse19("tạo phiếu thay pin Mirandel Sovani").draft?.type).toBe("ticket");
    expect(parse19("bán Mirandel Sovani trả đủ không nợ").ok).toBe(true);
  });
  it("giả sử/nếu/ví dụ/có nên + guide seminar/workshop/huấn luyện/đào tạo/diễn đàn/họp/chia sẻ không nháp", () => {
    for (const cmd of [
      "buổi chia sẻ tạo phiếu thay pin Mirandel Sovani",
      "seminar tạo phiếu thay pin Mirandel Sovani",
      "workshop ghi chi 500k tiền điện",
      "huấn luyện tạo phiếu thay pin Mirandel Sovani",
      "đào tạo ghi chi 500k tiền điện",
      "tập huấn bán Mirandel Sovani trả đủ",
      "diễn đàn tạo phiếu thay pin Mirandel Sovani",
      "buổi họp tạo phiếu thay pin Mirandel Sovani",
      "cuộc họp ghi chi 500k tiền điện",
      "giả sử tạo phiếu thay pin Mirandel Sovani thì sao",
      "nếu như bán Mirandel Sovani trả đủ thì sao",
      "ví dụ tạo phiếu thay pin Mirandel Sovani",
      "tạo phiếu thay pin Mirandel Sovani làm ví dụ",
      "tạo phiếu thay pin Mirandel Sovani, giải thích cho tôi nghe",
      "có nên bán Mirandel Sovani không",
      "nên ghi chi 500k tiền điện không",
      "hội nghị tạo phiếu thay pin Mirandel Sovani",
    ]) {
      const r = parse19(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.intent, cmd).toBe("guide");
    }
    expect(parse19("hỏi giá Mirandel Sovani").answer).toContain("5.490.000");
  });
  it("máy hai một phần model + SL hai/x2 máy generic chặn tách; giảm phần trăm chữ đúng tiền; cọc phụ kiện chặn", () => {
    for (const cmd of [
      "bán Zorvane Kelthara màu trắng Sovani trả đủ",
      "bán Zorvane Kelthara màu trắng Mirandel trả đủ",
      "bán hai Mirandel Sovani trả đủ",
      "bán Mirandel Sovani x2 trả đủ",
      "bán một cặp Mirandel Sovani trả đủ",
    ]) {
      const r = parse19(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    expect(parse19("bán Zorvane Kelthara màu trắng Sovani trả đủ", false).ok).toBe(false);
    for (const [cmd, disc] of [
      ["bán Mirandel Sovani giảm 10 phần trăm trả đủ", 549000],
      ["bán Mirandel Sovani giảm mười phần trăm trả đủ", 549000],
      ["bán bao da Quistrel giảm hai mươi phần trăm trả đủ", 54000],
    ] as const) {
      const r = parse19(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone" && r.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(r.draft.discount, cmd).toBe(disc);
    }
    for (const cmd of [
      "bán bao da Quistrel cọc trước 100k",
      "bán SIM Quistrel cọc trước 50k",
      "bán bao da Quistrel ứng trước 50k",
    ]) {
      const r = parse19(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
  });
  it("kỳ nửa năm này/ngoái tính đúng nửa chứa tháng hiện tại, nửa tháng báo rõ; nhập lấy về/chi ra khớp món sạch; kèm cặp/đôi/số lượng N đúng; tiền sót chặn", () => {
    // Vòng 48: nửa năm này = nửa năm chứa tháng hiện tại, nửa
    // năm ngoái = cùng nửa năm ngoái, cộng 6 tháng làm việc
    // nhãn F (trước báo chưa rõ nửa đầu/cuối); nửa tháng vẫn
    // báo rõ, không trả cả tháng thay.
    for (const cmd of ["doanh thu nửa năm nay", "doanh thu nửa năm ngoái"]) {
      const r = parse19(cmd);
      expect(r.ok, cmd).toBe(true);
      expect(r.answer, cmd).toMatch(/Nửa năm (này|ngoái)/);
      expect(r.answer, cmd).toMatch(/tháng làm việc|tiền vào két/);
    }
    const rHalfMonth = parse19("doanh thu nửa tháng này");
    expect(rHalfMonth.ok).toBe(false);
    expect(rHalfMonth.warnings.join(" ")).toMatch(/nửa/);
    for (const cmd of [
      "nhập kho 5 củ sạc nhanh 88W đen lấy về 300k",
      "nhập kho 5 củ sạc nhanh 88W đen chi ra 300k",
      "nhập kho 5 đèn pin Quistrel lấy về 80k",
    ]) {
      const r = parse19(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "import") throw new Error(cmd);
      expect(r.draft.existingProductId, cmd).toBeTruthy();
      expect(r.draft.kind, cmd).toBe("phu_kien");
      expect(r.draft.name, cmd).not.toMatch(/lấy về|chi ra|300k|80k/);
    }
    for (const [cmd, sku, qty] of [
      ["bán Mirandel Sovani kèm một cặp đèn pin trả đủ", "PK-DEN19", 2],
      ["bán Mirandel Sovani kèm một đôi túi chống nước trả đủ", "PK-TUI19", 2],
      ["bán Mirandel Sovani kèm bao da số lượng 2 trả đủ", "PK-BAO19", 2],
    ] as const) {
      const r = parse19(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone") throw new Error(cmd);
      expect(r.draft.items?.[0], cmd).toMatchObject({ sku, qty });
    }
    const sot = parse19("bán Mirandel Sovani trả đủ thêm 500k");
    expect(sot.ok).toBe(false);
    expect(sot.warnings.join(" ")).toMatch(/tiền sót|chưa rõ ý/);
    expect(parse19("bán Mirandel Sovani giảm thêm 500k trả đủ").ok).toBe(true);
  });
});

describe("Robot builder vòng 20 — fail-safe khung chưa nhận diện sửa NO-GO checker V19", () => {
  const ds20: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "bravik20", sku: "M-BRAVIK20", name: "Nerathis Bravik 128GB xám", kind: "may_android", model: "Nerathis Bravik", color: "xám", imei: "860000000007701", cost: 4200000, price: 6000000, qty: 1 }),
      P({ id: "pinbravik20", sku: "PIN-BRAVIK20", name: "Pin Nerathis Bravik", kind: "pin", model: "Nerathis Bravik", cost: 260000, price: 450000, qty: 3 }),
      P({ id: "den20", sku: "PK-DEN20", name: "Đèn pin Quivana", model: "Quivana", cost: 85000, price: 220000, qty: 99 }),
      P({ id: "tui20", sku: "PK-TUI20", name: "Túi chống nước Quivana", model: "Quivana", cost: 55000, price: 130000, qty: 99 }),
      P({ id: "bao20", sku: "PK-BAO20", name: "Bao da Quivana", model: "Quivana", cost: 130000, price: 280000, qty: 99 }),
      P({ id: "op20", sku: "PK-OP20", name: "Ốp lưng Quivana", model: "Quivana", cost: 75000, price: 190000, qty: 99 }),
      P({ id: "sim20", sku: "DV-SIM20", name: "SIM Quivana", kind: "dich_vu", model: "Quivana", cost: 65000, price: 160000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse20 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds20, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung lạ đầu/giữa/đuôi + đuôi hỏi ý + ép loại không nháp; lệnh trực tiếp giữ", () => {
    for (const cmd of [
      "tạm ngưng bán Nerathis Bravik trả đủ",
      "chờ đã tạo phiếu thay pin Nerathis Bravik",
      "thử nghiệm ghi chi 500k tiền điện",
      "mô phỏng thay pin Nerathis Bravik",
      "bán Nerathis Bravik trả đủ khoan",
      "ghi chi 500k tiền điện demo",
      "tạo phiếu thay pin Nerathis Bravik mô phỏng",
      "bán Nerathis Bravik trả đủ được chứ",
      "giả như bán Nerathis Bravik trả đủ thì sao",
    ]) {
      const r = parse20(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    expect(parse20("khoan tiền điện 500k", true, "cash").draft).toBeNull();
    expect(parse20("tạm ngưng Nerathis Bravik trả đủ", true, "order").draft).toBeNull();
    expect(parse20("khoan 5 đèn pin Quivana vốn 85k", true, "inventory").draft).toBeNull();
    expect(parse20("tạm ngưng bán Nerathis Bravik trả đủ", false).draft).toBeNull();
    expect(parse20("robot ơi bán Nerathis Bravik trả đủ").ok).toBe(true);
    expect(parse20("khách An tạo phiếu thay pin Nerathis Bravik").draft?.type).toBe("ticket");
    expect(parse20("tiền điện 500k", true, "cash").draft?.type).toBe("cash");
  });
  it("SL máy mọi vị trí chặn tách IMEI; SL phụ kiện kèm giữ đúng món", () => {
    for (const cmd of [
      "bán ba con Nerathis Bravik trả đủ",
      "bán một đôi Nerathis Bravik trả đủ",
      "bán Nerathis Bravik (3) trả đủ",
      "bán Nerathis Bravik ×3 trả đủ",
      "bán đôi điện thoại trả đủ",
      "nhập kho 2 Nerathis Bravik vốn 4200k",
    ]) {
      const r = parse20(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    const kem = parse20("bán Nerathis Bravik kèm hai bộ ốp lưng trả đủ");
    expect(kem.ok).toBe(true);
    if (kem.draft?.type !== "sale-phone") throw new Error("kem op");
    expect(kem.draft.items?.[0]).toMatchObject({ sku: "PK-OP20", qty: 2 });
    const nuaTa = parse20("bán Nerathis Bravik kèm nửa tá túi chống nước trả đủ");
    if (nuaTa.draft?.type !== "sale-phone") throw new Error("nua ta");
    expect(nuaTa.draft.items?.[0]).toMatchObject({ sku: "PK-TUI20", qty: 6 });
  });
  it("giảm phân số/nửa/thập phân chữ đúng tiền máy/phụ kiện/phiếu; mơ hồ chặn", () => {
    for (const [cmd, disc] of [
      ["bán Nerathis Bravik giảm một phần mười trả đủ", 600000],
      ["bán Nerathis Bravik bớt 1/4 giá trả đủ", 1500000],
      ["bán bao da Quivana giảm nửa giá trả đủ", 140000],
      ["bán Nerathis Bravik giảm bảy phẩy năm phần trăm trả đủ", 450000],
    ] as const) {
      const r = parse20(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone" && r.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(r.draft.discount, cmd).toBe(disc);
    }
    const phieu = parse20("tạo phiếu thay pin Nerathis Bravik giảm một phần mười");
    if (phieu.draft?.type !== "ticket") throw new Error("phieu giam");
    expect(phieu.draft.ticket.discount).toBe(45000);
    expect(phieu.draft.total).toBe(405000);
    expect(parse20("bán Nerathis Bravik giảm vài phần mười trả đủ").ok).toBe(false);
  });
  it("phụ kiện đặt trước/giữ chỗ chặn; máy đặt trước nợ có tên giữ; nhập nhãn lạ khớp món sạch", () => {
    for (const cmd of [
      "bán túi chống nước Quivana đặt trước 40k",
      "bán SIM Quivana giữ trước 50k",
      "bán bao da Quivana chốt trước 50k mai lấy",
    ]) {
      const r = parse20(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    const may = parse20("bán Nerathis Bravik đặt trước 1tr còn lại hẹn mai cho khách An");
    if (may.draft?.type !== "sale-phone") throw new Error("may dat truoc");
    expect(may.draft.paid).toBe(1000000);
    expect(may.draft.debt).toBe(5000000);
    for (const cmd of [
      "nhập kho 5 đèn pin Quivana xuất tiền 85k",
      "nhập kho 5 ốp lưng Quivana thanh toán nhà bán 75k",
      "nhập kho 5 bao da Quivana chi trả cho xưởng 130k",
    ]) {
      const r = parse20(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "import") throw new Error(cmd);
      expect(r.draft.existingProductId, cmd).toBeTruthy();
      expect(r.draft.kind, cmd).toBe("phu_kien");
      expect(r.draft.name, cmd).not.toMatch(/xuất|thanh toán|xưởng|85k|75k|130k/);
    }
    const bienThe = parse20("nhập kho 5 ốp lưng Quivana bản giới hạn vốn 80k");
    if (bienThe.draft?.type !== "import") throw new Error("bien the");
    expect(bienThe.draft.existingProductId).toBeFalsy();
    expect(bienThe.draft.name).toMatch(/giới hạn/);
  });
  it("kèm/bán lẻ tá/lố/chục/bộ đúng món ×N", () => {
    for (const [cmd, sku, qty] of [
      ["bán Nerathis Bravik kèm một tá đèn pin trả đủ", "PK-DEN20", 12],
      ["bán Nerathis Bravik kèm một chục đèn pin trả đủ", "PK-DEN20", 10],
      ["bán một lố túi chống nước Quivana trả đủ", "PK-TUI20", 12],
      ["bán nửa tá bao da Quivana trả đủ", "PK-BAO20", 6],
    ] as const) {
      const r = parse20(cmd);
      expect(r.ok, cmd).toBe(true);
      const items = r.draft && "items" in r.draft ? (r.draft.items ?? []) : [];
      expect(items.find((x) => x.sku === sku)?.qty, cmd).toBe(qty);
    }
  });
});

describe("Robot builder vòng 21 — fail-safe TOÀN CÂU sửa NO-GO checker V20", () => {
  const ds21: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "bravik21", sku: "M-BRAVIK21", name: "Nerathis Bravik 128GB đen", kind: "may_android", model: "Nerathis Bravik", color: "đen", imei: "860000000007801", cost: 4200000, price: 6000000, qty: 1 }),
      P({ id: "bravik21t", sku: "M-BRAVIK21T", name: "Nerathis Bravik 256GB trắng", kind: "may_android", model: "Nerathis Bravik", color: "trắng", imei: "860000000007802", cost: 4700000, price: 6600000, qty: 1 }),
      P({ id: "pinbravik21", sku: "PIN-BRAVIK21", name: "Pin Nerathis Bravik", kind: "pin", model: "Nerathis Bravik", cost: 260000, price: 450000, qty: 3 }),
      P({ id: "den21", sku: "PK-DEN21", name: "Đèn pin Quivana", model: "Quivana", cost: 85000, price: 220000, qty: 99 }),
      P({ id: "bao21", sku: "PK-BAO21", name: "Bao da Quivana", model: "Quivana", cost: 130000, price: 280000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse21 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds21, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("điều kiện/lựa chọn/ý muốn-thử/phủ định đầu-giữa-đuôi mọi flow+ép loại+SALES không nháp; lệnh thật giữ", () => {
    for (const cmd of [
      "bán Nerathis Bravik đen trả đủ nếu khách đồng ý",
      "ghi chi tiền điện 500k khi nào có tiền",
      "tạo phiếu thay pin Nerathis Bravik hay thôi",
      "nhập kho 5 đèn pin Quivana vốn 85k tùy khách",
      "bán Nerathis Bravik đen hoặc trắng trả đủ",
      "muốn ghi chi tiền điện 500k",
      "ghi chi thử tiền điện 500k",
      "tạo phiếu thử thay pin Nerathis Bravik",
      "bán bao da Quivana thử trả đủ",
      "bán Nerathis Bravik đen không phải màu trắng trả đủ",
      "bán Nerathis Bravik đen trả đủ chưa vậy",
      "ghi chi tiền điện 500k nhé đừng",
      "ban Nerathis Bravik den tra du neu khach dong y",
    ]) {
      const r = parse21(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.length, cmd).toBeGreaterThan(0);
    }
    expect(parse21("bán Nerathis Bravik đen trả đủ nếu khách đồng ý", false).draft).toBeNull();
    expect(parse21("tiền điện 500k nếu mai", true, "cash").draft).toBeNull();
    expect(parse21("thay pin Nerathis Bravik hay thôi", true, "ticket").draft).toBeNull();
    expect(parse21("bao da Quivana thử trả đủ", true, "accessory").draft).toBeNull();
    expect(parse21("bán Nerathis Bravik đen kèm bao da Quivana trả đủ").ok).toBe(true);
    expect(parse21("bán Nerathis Bravik đen trả đủ ghi chú khách hay ghé tiệm").ok).toBe(true);
  });
  it("SL Nx/qty/quantity/thành cặp máy-phiếu-nhập chặn tách; phụ kiện đúng ×N", () => {
    for (const cmd of [
      "bán Nerathis Bravik đen 2x trả đủ",
      "bán Nerathis Bravik đen qty=2 trả đủ",
      "bán Nerathis Bravik đen quantity 2 trả đủ",
      "bán Nerathis Bravik đen thành cặp trả đủ",
      "tạo phiếu thay pin Nerathis Bravik 2x",
      "nhập kho Nerathis Bravik 2x vốn 4200k",
    ]) {
      const r = parse21(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    const pk = parse21("bán bao da Quivana 2x trả đủ");
    expect(pk.ok).toBe(true);
    if (pk.draft?.type !== "sale-accessory") throw new Error("bao da 2x");
    expect(pk.draft.items[0].qty).toBe(2);
    const pk2 = parse21("bán bao da Quivana quantity=3 trả đủ");
    if (pk2.draft?.type !== "sale-accessory") throw new Error("bao da quantity");
    expect(pk2.draft.items[0].qty).toBe(3);
  });
  it("giảm 0,5 giá + giảm đôi cộng đúng tiền máy/phụ kiện/phiếu", () => {
    for (const [cmd, disc] of [
      ["bán Nerathis Bravik đen giảm 0,5 giá trả đủ", 3000000],
      ["bán Nerathis Bravik đen trả đủ giảm 10% giảm thêm 200k", 800000],
      ["bán Nerathis Bravik đen giảm 200k giảm 300k trả đủ", 500000],
      ["bán bao da Quivana giảm 10% giảm 20% trả đủ", 84000],
      ["bán bao da Quivana giảm 50k bớt 20k trả đủ", 70000],
    ] as const) {
      const r = parse21(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "sale-phone" && r.draft?.type !== "sale-accessory") throw new Error(cmd);
      expect(r.draft.discount, cmd).toBe(disc);
    }
    const phieu = parse21("tạo phiếu thay pin Nerathis Bravik giảm 10% giảm 50k");
    if (phieu.draft?.type !== "ticket") throw new Error("phieu giam doi");
    expect(phieu.draft.ticket.discount).toBe(95000);
  });
  it("thu-chi 2 khoản/thu-chi mơ hồ chặn tách; nhập nhãn lạ khớp sạch, nợ NCC cảnh báo", () => {
    for (const cmd of [
      "ghi chi tiền điện 500k tiền nước 200k",
      "ghi chi tiền điện 500k 200k",
      "ghi thu chi tiền điện 500k",
    ]) {
      const r = parse21(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    for (const cmd of [
      "nhập kho 5 đèn pin Quivana thanh toán qua ví 85k",
      "nhập kho 5 đèn pin Quivana quẹt thẻ 85k",
      "nhập kho 5 đèn pin Quivana chưa trả tiền 85k",
    ]) {
      const r = parse21(cmd);
      expect(r.ok, cmd).toBe(true);
      if (r.draft?.type !== "import") throw new Error(cmd);
      expect(r.draft.existingProductId, cmd).toBe("den21");
      expect(r.draft.name, cmd).not.toMatch(/ví|quẹt|chưa trả|85k/);
    }
    const no = parse21("nhập kho 5 đèn pin Quivana nợ nhà cung cấp 85k");
    expect(no.warnings.join(" ")).toMatch(/nợ|chưa trả/i);
  });
  it("BH trọn đời/vĩnh viễn + hẹn ngày phiếu không bỏ lặng", () => {
    for (const cmd of [
      "tạo phiếu thay pin Nerathis Bravik bảo hành trọn đời",
      "tạo phiếu thay pin Nerathis Bravik bảo hành vĩnh viễn",
    ]) {
      const r = parse21(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toMatch(/bảo hành/i);
    }
    const bh99 = parse21("tạo phiếu thay pin Nerathis Bravik bảo hành 99 tháng");
    if (bh99.draft?.type !== "ticket") throw new Error("bh99");
    expect(bh99.draft.ticket.warrantyMonths).toBe(99);
    const hen = parse21("tạo phiếu thay pin Nerathis Bravik hẹn 3 ngày");
    if (hen.draft?.type !== "ticket") throw new Error("hen 3 ngay");
    expect(hen.draft.ticket.expectedReturnDate).toBeTruthy();
  });
});

describe("Robot builder vòng 22 — residual-token whitelist grammar sửa NO-GO checker V21", () => {
  const ds22: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "bravik22", sku: "M-BRAVIK22", name: "Nerathis Bravik 128GB đen", kind: "may_android", model: "Nerathis Bravik", color: "đen", imei: "860000000007901", cost: 4200000, price: 6000000, qty: 1 }),
      P({ id: "bravik22t", sku: "M-BRAVIK22T", name: "Nerathis Bravik 256GB trắng", kind: "may_android", model: "Nerathis Bravik", color: "trắng", imei: "860000000007902", cost: 4700000, price: 6600000, qty: 1 }),
      P({ id: "pinbravik22", sku: "PIN-BRAVIK22", name: "Pin Nerathis Bravik", kind: "pin", model: "Nerathis Bravik", cost: 260000, price: 450000, qty: 3 }),
      P({ id: "den22", sku: "PK-DEN22", name: "Đèn pin Quivana", model: "Quivana", cost: 85000, price: 220000, qty: 99 }),
      P({ id: "bao22", sku: "PK-BAO22", name: "Bao da Quivana", model: "Quivana", cost: 130000, price: 280000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse22 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds22, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("token ngoài slot grammar còn dư chặn hỏi rõ không nháp mọi flow/ép loại/SALES; lệnh thật giữ", () => {
    for (const cmd of [
      "bán Nerathis Bravik đen trả đủ khách đồng ý thì",
      "bán Nerathis Bravik đen trả đủ ngày mai",
      "bán Nerathis Bravik đen/trắng trả đủ",
      "bán Nerathis Bravik đen, trắng trả đủ",
      "bán chơi Nerathis Bravik đen trả đủ",
      "ghi chi tiền điện 500k tuần sau",
      "tạo phiếu thay pin Nerathis Bravik khách gật gù",
      "tạo phiếu thay pin Nerathis Bravik hai máy",
      "nhập kho 5 đèn pin Quivana vốn 85k giá mềm",
      "nhập kho 5 đèn pin Quivana ký gửi 85k",
      "bán Nerathis Bravik đen amount 2 trả đủ",
      "bán Nerathis Bravik đen ghi chú nếu khách đồng ý trả đủ",
      "ban Nerathis Bravik den tra du khach ung bung",
    ]) {
      const r = parse22(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
      expect(r.warnings.join(" "), cmd).toMatch(/chưa nhận diện|chặn/);
    }
    expect(parse22("bán Nerathis Bravik đen, trắng trả đủ", false).draft).toBeNull();
    expect(parse22("tiền điện 500k sếp duyệt", true, "cash").draft).toBeNull();
    expect(parse22("thay pin Nerathis Bravik hai máy", true, "ticket").draft).toBeNull();
    expect(parse22("Nerathis Bravik đen/trắng trả đủ", true, "order").draft).toBeNull();
    expect(parse22("5 đèn pin Quivana vốn 85k giá mềm", true, "inventory").draft).toBeNull();
    expect(parse22("bán Nerathis Bravik đen kèm bao da Quivana trả đủ").ok).toBe(true);
    expect(parse22("bán Nerathis Bravik đen giảm xả hàng 400k trả đủ").ok).toBe(true);
    expect(parse22("tạo phiếu thay pin Nerathis Bravik bảo hành 6 tháng hẹn tuần sau").ok).toBe(true);
    expect(parse22("ghi chi mua giấy in hóa đơn 180k tiền mặt").ok).toBe(true);
  });
  it("giảm khoản hai nối cộng/và/kèm không bỏ lặng; tiền thứ hai thu-chi chặn tách", () => {
    for (const cmd of [
      "bán Nerathis Bravik đen giảm 10% cộng 200k trả đủ",
      "bán Nerathis Bravik đen giảm 200k và 300k trả đủ",
      "bán bao da Quivana bớt 50k thêm 30k trả đủ",
      "chi tiền điện 500k tiền nước 200k",
      "thu tiền khác 500k chi tiền điện 200k",
    ]) {
      const r = parse22(cmd);
      const disc = (r.draft as any)?.discount;
      expect(r.draft === null || disc === 800000 || disc === 500000 || disc === 80000, cmd).toBe(true);
      if (r.draft) expect(r.ok, cmd).toBe(true);
    }
  });
});

describe("Robot builder vòng 23 — whitelist vai trò+vị trí slot sửa NO-GO checker V22", () => {
  const ds23: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "vor23", sku: "M-VOR23", name: "Vornathis Quelmaris 128GB đen", kind: "may_android", model: "Vornathis Quelmaris", color: "đen", imei: "860000000008801", cost: 3800000, price: 5800000, qty: 1 }),
      P({ id: "vor23t", sku: "M-VOR23T", name: "Vornathis Quelmaris 256GB trắng", kind: "may_android", model: "Vornathis Quelmaris", color: "trắng", imei: "860000000008802", cost: 4300000, price: 6500000, qty: 1 }),
      P({ id: "pinvor23", sku: "PIN-VOR23", name: "Pin Vornathis Quelmaris", kind: "pin", model: "Vornathis Quelmaris", cost: 250000, price: 490000, qty: 3 }),
      P({ id: "den23", sku: "PK-DEN23", name: "Đèn pin Quelmaris", model: "Quelmaris", cost: 80000, price: 210000, qty: 99 }),
      P({ id: "bao23", sku: "PK-BAO23", name: "Bao da Quelmaris", model: "Quelmaris", cost: 110000, price: 280000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse23 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds23, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("đồng âm không dấu/mệnh đề whitelist/slot nuốt/SL mã/đôi chặn không nháp; lệnh thật giữ", () => {
    for (const cmd of [
      "ban Vornathis Quelmaris den choi tra du",
      "ban Vornathis Quelmaris den hoan tra du",
      "bán Vornathis Quelmaris đen khách sẽ qua lấy trả đủ",
      "bán Vornathis Quelmaris đen hẹn tuần sau trả đủ",
      "ghi chi tiền điện 450k miễn phí",
      "bán Vornathis Quelmaris đen giảm khách ưng bụng 200k trả đủ",
      "ghi chi tiền điện khách ưng bụng 450k",
      "ghi chi tiền điện 450k ghi chú khách ưng bụng",
      "nhập kho 2 camera hành trình khách ưng bụng vốn 900k giá bán 1tr4",
      "bán Vornathis Quelmaris đen 2+ trả đủ",
      "bán Vornathis Quelmaris đen abc123 trả đủ",
      "bán Vornathis Quelmaris đen, trắng kèm bao da Quelmaris trả đủ",
      "tạo phiếu thay pin Vornathis Quelmaris bảo hành 6 tháng bảo hành 12 tháng",
      "bán Vornathis Quelmaris đen 0901234567 0912345678 trả đủ",
      "bán Vornathis Quelmaris đen giảm 200k tiền 300k trả đủ",
      "bán Vornathis Quelmaris đen giảm 200k 10% trả đủ",
    ]) {
      const r = parse23(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse23("ban Vornathis Quelmaris den choi tra du", false).draft).toBeNull();
    expect(parse23("tiền điện khách ưng bụng 450k", true, "cash").draft).toBeNull();
    expect(parse23("thay pin Vornathis Quelmaris khách sẽ qua lấy", true, "ticket").draft).toBeNull();
    expect(parse23("bán Vornathis Quelmaris đen trả đủ").ok).toBe(true);
    expect(parse23("ghi chi tien dien 450k tien mat").ok).toBe(true);
    expect(parse23("tạo phiếu thay pin Vornathis Quelmaris bảo hành 6 tháng hẹn tuần sau").ok).toBe(true);
    expect(parse23("bán Vornathis Quelmaris đen giảm xả hàng 400k trả đủ").ok).toBe(true);
    expect(parse23("bán Vornathis Quelmaris đen giảm 10% giảm thêm 100k trả đủ").draft).toMatchObject({ discount: 680000 });
  });
});

describe("Robot builder vòng 24 — khung định/giữ/báo giá + slot đúng vai + slot đôi, sửa NO-GO checker V23", () => {
  const ds24: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "kav24", sku: "M-KAV24", name: "Kavornis Deltaris 128GB đen", kind: "may_android", model: "Kavornis Deltaris", color: "đen", imei: "860000000008801", cost: 4100000, price: 6100000, qty: 1 }),
      P({ id: "pinkav24", sku: "PIN-KAV24", name: "Pin Kavornis Deltaris", kind: "pin", model: "Kavornis Deltaris", cost: 280000, price: 530000, qty: 3 }),
      P({ id: "den24", sku: "PK-DEN24", name: "Đèn pin Deltaris", model: "Deltaris", cost: 90000, price: 230000, qty: 99 }),
      P({ id: "bao24", sku: "PK-BAO24", name: "Bao da Deltaris", model: "Deltaris", cost: 120000, price: 300000, qty: 99 }),
      P({ id: "binh24", sku: "PK-BINH24", name: "Bình giữ nhiệt Deltaris", model: "Deltaris", cost: 110000, price: 260000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse24 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds24, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung ý định/giữ/báo giá, slot sai vai, slot đôi, vốn/góp chặn không nháp mọi flow; lệnh thật giữ", () => {
    for (const cmd of [
      "bán Kavornis Deltaris đen khách định mua trả đủ",
      "bán Kavornis Deltaris đen khách tính mua trả đủ",
      "bán Kavornis Deltaris đen giữ máy cho khách trả đủ",
      "bán Kavornis Deltaris đen báo giá khách trả đủ",
      "bán Kavornis Deltaris đen tư vấn khách trả đủ",
      "tạo phiếu thay pin Kavornis Deltaris khách định sửa",
      "ghi chi tiền điện 500k khách định trả",
      "nhập kho 5 đèn pin Deltaris giữ hàng vốn 90k",
      "bán Kavornis Deltaris đen giảm bao da 200k trả đủ",
      "ghi chi tiền điện khách nợ 500k",
      "ghi chi điện thoại khách quen 500k",
      "nhập kho 2 bao da khách nợ vốn 120k",
      "tạo phiếu thay pin Kavornis Deltaris công khách nợ 100k",
      "bán bao da Deltaris hai cái ba cái trả đủ",
      "bán 2 bao da Deltaris 3 bao da Deltaris trả đủ",
      "tạo phiếu thay pin Kavornis Deltaris BH 6 tháng BH 12 tháng",
      "bán Kavornis Deltaris đen giá 6tr1 giá 6tr9 trả đủ",
      "bán Kavornis Deltaris đen trả trước 2tr trả trước 3tr còn nợ cho anh Tuấn",
      "bán Kavornis Deltaris đen vốn 4tr1 trả đủ",
      "bán Kavornis Deltaris đen trả góp 6 tháng trả đủ",
    ]) {
      const r = parse24(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse24("bán Kavornis Deltaris đen vốn 4tr1 trả đủ", false).draft).toBeNull();
    expect(parse24("tiền điện khách nợ 500k", true, "cash").draft).toBeNull();
    expect(parse24("Kavornis Deltaris đen giữ máy cho khách trả đủ", true, "order").draft).toBeNull();
    expect(parse24("bán Kavornis Deltaris đen cho anh Định 0901234567 trả đủ").ok).toBe(true);
    expect(parse24("bán bình giữ nhiệt Deltaris trả đủ").ok).toBe(true);
    expect(parse24("bán bao da Deltaris giảm bao da 30k trả đủ").draft).toMatchObject({ discount: 30000 });
    expect(parse24("ghi chi mua nước uống cho khách 90k").ok).toBe(true);
    expect(parse24("tạo phiếu thay pin Kavornis Deltaris BH 6 tháng").draft).toBeTruthy();
  });
});

describe("Robot builder vòng 25 — khung dò/so giá + slot khách sỉ/lẻ + bảo hành đuôi nhập + tiền hai đồng nghĩa, sửa NO-GO checker V24", () => {
  const ds25: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "zyn25", sku: "M-ZYN25", name: "Zynthor Velmora 128GB đen", kind: "may_android", model: "Zynthor Velmora", color: "đen", imei: "860000000008901", cost: 4600000, price: 6800000, qty: 1 }),
      P({ id: "pinzyn25", sku: "PIN-ZYN25", name: "Pin Zynthor Velmora", kind: "pin", model: "Zynthor Velmora", cost: 320000, price: 590000, qty: 3 }),
      P({ id: "den25", sku: "PK-DEN25", name: "Đèn pin Velmora", model: "Velmora", cost: 105000, price: 260000, qty: 99 }),
      P({ id: "bao25", sku: "PK-BAO25", name: "Bao da Velmora", model: "Velmora", cost: 140000, price: 340000, qty: 99 }),
      P({ id: "binh25", sku: "PK-BINH25", name: "Bình giữ nhiệt Velmora", model: "Velmora", cost: 125000, price: 290000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse25 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds25, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("dò/so giá, giảm/giá khách sỉ-lẻ, nhập bảo hành, giá nhập/trả dần/phí chặn không nháp mọi flow; lệnh thật giữ", () => {
    for (const cmd of [
      "bán Zynthor Velmora đen khách dò giá trả đủ",
      "bán Zynthor Velmora đen khách so giá trả đủ",
      "bán Zynthor Velmora đen khách thăm giá trả đủ",
      "tạo phiếu thay pin Zynthor Velmora khách dò giá sửa",
      "ghi chi tiền điện 500k khách dò giá",
      "bán Zynthor Velmora đen giảm khách sỉ 200k trả đủ",
      "bán Zynthor Velmora đen giảm khách lẻ 200k trả đủ",
      "bán Zynthor Velmora đen giá khách sỉ 6tr8 trả đủ",
      "nhập kho 2 ốp lưng bảo hành vốn 85k",
      "nhập kho 3 đèn pin Velmora bảo hành vốn 105k",
      "nhập kho 2 bao da bảo hành vốn 140k",
      "bán Zynthor Velmora đen giá nhập 4tr6 trả đủ",
      "bán bao da Velmora giá nhập 140k trả đủ",
      "tạo phiếu thay pin Zynthor Velmora giá nhập 320k",
      "bán Zynthor Velmora đen trả dần trả đủ",
      "tạo phiếu thay pin Zynthor Velmora trả dần",
      "ghi chi tiền điện 500k trả dần",
      "bán Zynthor Velmora đen trả đủ phí quẹt thẻ 50k",
    ]) {
      const r = parse25(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse25("bán Zynthor Velmora đen khách dò giá trả đủ", false).draft).toBeNull();
    expect(parse25("bán Zynthor Velmora đen giá nhập 4tr6 trả đủ", false).draft).toBeNull();
    expect(parse25("Zynthor Velmora đen khách dò giá trả đủ", true, "order").draft).toBeNull();
    expect(parse25("2 ốp lưng bảo hành vốn 85k", true, "inventory").draft).toBeNull();
    expect(parse25("bán Zynthor Velmora đen giá sỉ 6tr5 trả đủ").ok).toBe(true);
    expect(parse25("bán Zynthor Velmora đen giảm cho khách quen 200k trả đủ").ok).toBe(true);
    expect(parse25("bán Zynthor Velmora đen cho khách sỉ trả đủ").ok).toBe(true);
    expect(parse25("bán bình giữ nhiệt Velmora trả đủ").ok).toBe(true);
    expect(parse25("ghi chi mua tem bảo hành 150k").ok).toBe(true);
    expect(parse25("nhập kho 5 đèn pin Velmora giá nhập 105k giá bán 260k").ok).toBe(true);
    expect(parse25("tạo phiếu thay màn hình Zynthor Velmora ngoài kho giá gốc 900k giá khách 1tr4").draft).toBeTruthy();
  });
});

describe("Robot builder vòng 26 — slot phân loại khách VIP + từ nghiệp vụ đuôi nhập/công + khung góp đồng nghĩa, sửa NO-GO checker V25", () => {
  const ds26: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "xal26", sku: "M-XAL26", name: "Xaldrion Velmune 128GB đen", kind: "may_android", model: "Xaldrion Velmune", color: "đen", imei: "860000000007801", cost: 4600000, price: 6800000, qty: 1 }),
      P({ id: "pinxal26", sku: "PIN-XAL26", name: "Pin Xaldrion Velmune", kind: "pin", model: "Xaldrion Velmune", cost: 320000, price: 590000, qty: 3 }),
      P({ id: "den26", sku: "PK-DEN26", name: "Đèn pin Velmune", model: "Velmune", cost: 105000, price: 260000, qty: 99 }),
      P({ id: "bao26", sku: "PK-BAO26", name: "Bao da Velmune", model: "Velmune", cost: 140000, price: 340000, qty: 99 }),
      P({ id: "op26", sku: "PK-OP26", name: "Ốp lưng Velmune", model: "Velmune", cost: 85000, price: 200000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse26 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds26, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("giảm/giá khách VIP, nhập/công bảo trì-chiết khấu-ưu đãi, thanh toán chậm/trả làm hai lần/nhập mua góp chặn không nháp mọi flow; giảm cho khách VIP giữ", () => {
    for (const cmd of [
      "bán Xaldrion Velmune đen giảm khách VIP 200k trả đủ",
      "bán Xaldrion Velmune đen giảm khách VVIP 200k trả đủ",
      "bán Xaldrion Velmune đen giảm khách thân thiết 200k trả đủ",
      "bán Xaldrion Velmune đen giá khách VIP 6tr8 trả đủ",
      "tạo phiếu thay pin Xaldrion Velmune công khách VIP 120k",
      "nhập kho 2 ốp lưng bảo trì vốn 85k",
      "nhập kho 2 ốp lưng chiết khấu vốn 85k",
      "nhập kho 2 ốp lưng ưu đãi vốn 85k",
      "nhập kho 3 đèn pin Velmune bảo trì vốn 105k",
      "tạo phiếu thay pin Xaldrion Velmune công bảo trì 120k",
      "ghi chi tiền điện 500k bảo trì",
      "bán Xaldrion Velmune đen thanh toán chậm trả đủ",
      "bán Xaldrion Velmune đen trả làm hai lần trả đủ",
      "bán Xaldrion Velmune đen trả theo tháng trả đủ",
      "tạo phiếu thay pin Xaldrion Velmune thanh toán chậm",
      "ghi chi tiền điện 500k mua góp",
      "nhập kho 5 đèn pin Velmune mua góp vốn 105k",
      "nhập kho 5 đèn pin Velmune góp vốn 105k",
    ]) {
      const r = parse26(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse26("bán Xaldrion Velmune đen giảm khách VIP 200k trả đủ", false).draft).toBeNull();
    expect(parse26("bán Xaldrion Velmune đen thanh toán chậm trả đủ", false).draft).toBeNull();
    expect(parse26("Xaldrion Velmune đen trả làm hai lần trả đủ", true, "order").draft).toBeNull();
    expect(parse26("2 ốp lưng bảo trì vốn 85k", true, "inventory").draft).toBeNull();
    expect(parse26("5 đèn pin Velmune mua góp vốn 105k", true, "inventory").draft).toBeNull();
    expect(parse26("bán Xaldrion Velmune đen giảm cho khách VIP 200k trả đủ").ok).toBe(true);
    expect(parse26("bán Xaldrion Velmune đen cho khách VIP trả đủ").ok).toBe(true);
    expect(parse26("bán Xaldrion Velmune đen cho khách thân thiết trả đủ").ok).toBe(true);
    expect(parse26("bán bao da Velmune chiết khấu 40k trả đủ").ok).toBe(true);
    expect(parse26("ghi chi bảo trì máy 500k").ok).toBe(true);
    expect(parse26("nhập kho 100 tem bảo hành vốn 2k").ok).toBe(true);
    expect(parse26("góp vốn 5tr tiền mặt").ok).toBe(true);
  });
});

describe("Robot builder vòng 27 — từ nghiệp vụ đuôi nhập đồng nghĩa + khung góp trong N tháng/mua trước trả sau, sửa NO-GO checker V26", () => {
  const ds27: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "tha27", sku: "M-THA27", name: "Thalvorn Qezune 128GB đen", kind: "may_android", model: "Thalvorn Qezune", color: "đen", imei: "860000000010101", cost: 4900000, price: 7100000, qty: 1 }),
      P({ id: "pintha27", sku: "PIN-THA27", name: "Pin Thalvorn Qezune", kind: "pin", model: "Thalvorn Qezune", cost: 340000, price: 620000, qty: 3 }),
      P({ id: "den27", sku: "PK-DEN27", name: "Đèn pin Qezune", model: "Qezune", cost: 110000, price: 270000, qty: 99 }),
      P({ id: "bao27", sku: "PK-BAO27", name: "Bao da Qezune", model: "Qezune", cost: 145000, price: 350000, qty: 99 }),
      P({ id: "op27", sku: "PK-OP27", name: "Ốp lưng Qezune", model: "Qezune", cost: 90000, price: 210000, qty: 99 }),
      P({ id: "sac27", sku: "PK-SAC27", name: "Củ sạc Qezune", model: "Qezune", cost: 98000, price: 240000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse27 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds27, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("nhập bảo dưỡng/trợ giá/đổi mới/thu cũ/miễn ship, công/đuôi quỹ/bán cùng họ, trả trong N tháng + mua trước trả sau chặn không nháp mọi flow; ghi chi bảo dưỡng máy giữ", () => {
    for (const cmd of [
      "nhập kho 2 ốp lưng bảo dưỡng vốn 90k",
      "nhập kho 2 bao da bảo dưỡng vốn 145k",
      "nhập kho 2 ốp lưng trợ giá vốn 90k",
      "nhập kho 2 ốp lưng hỗ trợ giá vốn 90k",
      "nhập kho 2 ốp lưng đổi mới vốn 90k",
      "nhập kho 2 ốp lưng thu cũ vốn 90k",
      "nhập kho 2 củ sạc Qezune thu cũ vốn 98k",
      "nhập kho 2 ốp lưng miễn ship vốn 90k",
      "nhập kho 2 ốp lưng free ship vốn 90k",
      "nhap kho 2 op lung bao duong von 90k",
      "tạo phiếu thay pin Thalvorn Qezune công bảo dưỡng 120k",
      "ghi chi tiền điện 500k bảo dưỡng",
      "ghi chi tiền điện 500k miễn ship",
      "bán Thalvorn Qezune đen bảo dưỡng trả đủ",
      "bán Thalvorn Qezune đen thu cũ trả đủ",
      "bán Thalvorn Qezune đen miễn ship trả đủ",
      "bán Thalvorn Qezune đen trả trong 6 tháng trả đủ",
      "bán Thalvorn Qezune đen thanh toán trong 3 tháng trả đủ",
      "bán Thalvorn Qezune đen trả trong vòng 6 tháng trả đủ",
      "bán Thalvorn Qezune đen trả 6 tháng trả đủ",
      "bán Thalvorn Qezune đen mua trước trả sau trả đủ",
      "bán Thalvorn Qezune đen dùng trước trả sau trả đủ",
      "bán bao da Qezune trả trong 3 tháng trả đủ",
      "tạo phiếu thay pin Thalvorn Qezune mua trước trả sau",
      "ghi chi tiền điện 500k trả trong 3 tháng",
      "nhập kho 5 đèn pin Qezune trả trong 6 tháng vốn 110k",
      "nhập kho 5 đèn pin Qezune mua trước trả sau vốn 110k",
    ]) {
      const r = parse27(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse27("bán Thalvorn Qezune đen trả trong 6 tháng trả đủ", false).draft).toBeNull();
    expect(parse27("bán Thalvorn Qezune đen mua trước trả sau trả đủ", false).draft).toBeNull();
    expect(parse27("Thalvorn Qezune đen trả trong 6 tháng trả đủ", true, "order").draft).toBeNull();
    expect(parse27("2 ốp lưng bảo dưỡng vốn 90k", true, "inventory").draft).toBeNull();
    expect(parse27("tiền điện 500k mua trước trả sau", true, "cash").draft).toBeNull();
    expect(parse27("ghi chi bảo dưỡng máy 500k").ok).toBe(true);
    expect(parse27("ghi chi tiền bảo dưỡng máy 500k").ok).toBe(true);
    expect(parse27("ghi chi bảo trì máy 500k").ok).toBe(true);
    expect(parse27("bán Thalvorn Qezune đen giảm cho khách VIP 200k trả đủ").ok).toBe(true);
    expect(parse27("bán bao da Qezune chiết khấu 40k trả đủ").ok).toBe(true);
    expect(parse27("nhập kho 100 tem bảo hành vốn 2k").ok).toBe(true);
    expect(parse27("nhập kho 10 mũ bảo hiểm vốn 80k giá bán 150k").ok).toBe(true);
    expect(parse27("bán Thalvorn Qezune đen trả trước 2tr5 còn nợ hẹn tuần sau cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse27("góp vốn 5tr tiền mặt").ok).toBe(true);
  });
});

describe("Robot builder vòng 28 — grammar slot chặt bổ ngữ đuôi + khung góp/nợ đồng nghĩa, sửa NO-GO checker V27", () => {
  const ds28: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "nal28", sku: "M-NAL28", name: "Nalviro Qilune 128GB đen", kind: "may_android", model: "Nalviro Qilune", color: "đen", imei: "860000000012201", cost: 5200000, price: 7600000, qty: 1 }),
      P({ id: "pinnal28", sku: "PIN-NAL28", name: "Pin Nalviro Qilune", kind: "pin", model: "Nalviro Qilune", cost: 360000, price: 650000, qty: 3 }),
      P({ id: "den28", sku: "PK-DEN28", name: "Đèn pin Qilune", model: "Qilune", cost: 110000, price: 270000, qty: 99 }),
      P({ id: "bao28", sku: "PK-BAO28", name: "Bao da Qilune", model: "Qilune", cost: 145000, price: 350000, qty: 99 }),
      P({ id: "op28", sku: "PK-OP28", name: "Ốp lưng Qilune", model: "Qilune", cost: 90000, price: 210000, qty: 99 }),
      P({ id: "sac28", sku: "PK-SAC28", name: "Củ sạc Qilune", model: "Qilune", cost: 98000, price: 240000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse28 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds28, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("bổ ngữ đuôi giảm sâu/ship tận nhà/đổi máy mới + khung góp nửa năm/theo ngày/trả sau/ghi sổ nợ chặn không nháp mọi flow; ghi chi tiền ship giữ", () => {
    for (const cmd of [
      "nhập kho 2 ốp lưng giảm sâu vốn 90k",
      "nhập kho 2 ốp lưng giảm mạnh vốn 90k",
      "nhập kho 2 ốp lưng deal sốc vốn 90k",
      "nhập kho 2 ốp lưng ship 0 đồng vốn 90k",
      "nhập kho 2 ốp lưng ship tận nhà vốn 90k",
      "nhập kho 2 ốp lưng giao tận nơi vốn 90k",
      "nhập kho 2 ốp lưng đổi máy mới vốn 90k",
      "nhập kho 2 ốp lưng nâng đời vốn 90k",
      "nhập kho 2 ốp lưng tân trang vốn 90k",
      "nhập kho 2 ốp lưng chẩn đoán vốn 90k",
      "nhập kho 2 ốp lưng refund vốn 90k",
      "nhập kho 2 ốp lưng giảm hết cỡ vốn 90k",
      "nhập kho 2 ốp lưng ship hỏa tốc vốn 90k",
      "nhap kho 2 op lung giam sau von 90k",
      "nhap kho 2 op lung ship tan nha von 90k",
      "bán Nalviro Qilune đen giảm sâu trả đủ",
      "bán Nalviro Qilune đen xả kho trả đủ",
      "bán bao da Qilune giảm sâu trả đủ",
      "tạo phiếu thay pin Nalviro Qilune công giảm sâu 120k",
      "bán Nalviro Qilune đen trả trong nửa năm trả đủ",
      "bán Nalviro Qilune đen đóng theo ngày trả đủ",
      "bán Nalviro Qilune đen trả theo ngày trả đủ",
      "bán Nalviro Qilune đen 2 tuần trả một lần trả đủ",
      "bán Nalviro Qilune đen tháng nào cũng trả trả đủ",
      "bán Nalviro Qilune đen trả sau 6 tháng trả đủ",
      "bán Nalviro Qilune đen 6 tháng nữa trả trả đủ",
      "bán Nalviro Qilune đen trả sau trả đủ",
      "bán Nalviro Qilune đen không cần trả trước trả đủ",
      "bán Nalviro Qilune đen ghi sổ nợ trả đủ",
      "bán Nalviro Qilune đen treo nợ trả đủ",
      "bán Nalviro Qilune đen trả theo tuần trả đủ",
      "bán bao da Qilune đóng theo tuần trả đủ",
      "tạo phiếu thay pin Nalviro Qilune trả theo tháng",
      "ghi chi tiền điện 500k đóng theo tháng",
      "nhập kho 5 đèn pin Qilune ghi sổ nợ vốn 110k",
    ]) {
      const r = parse28(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse28("bán Nalviro Qilune đen giảm sâu trả đủ", false).draft).toBeNull();
    expect(parse28("bán Nalviro Qilune đen ghi sổ nợ trả đủ", false).draft).toBeNull();
    expect(parse28("Nalviro Qilune đen trả theo tuần trả đủ", true, "order").draft).toBeNull();
    expect(parse28("bao da Qilune giảm sâu trả đủ", true, "accessory").draft).toBeNull();
    expect(parse28("thay pin Nalviro Qilune công giảm sâu 120k", true, "ticket").draft).toBeNull();
    expect(parse28("2 ốp lưng giảm sâu vốn 90k", true, "inventory").draft).toBeNull();
    expect(parse28("2 ốp lưng ship tận nhà vốn 90k", true, "inventory").draft).toBeNull();
    expect(parse28("tiền điện 500k đóng theo tháng", true, "cash").draft).toBeNull();
    expect(parse28("ghi chi tiền ship 50k").ok).toBe(true);
    expect(parse28("tiền ship 50k", true, "cash").ok).toBe(true);
    expect(parse28("ghi chi phí vận chuyển 120k").ok).toBe(true);
    expect(parse28("ghi chi bảo dưỡng máy 500k").ok).toBe(true);
    expect(parse28("ghi chi vệ sinh máy 200k").ok).toBe(true);
    expect(parse28("bán Nalviro Qilune đen giảm sâu 200k trả đủ").ok).toBe(true);
    expect(parse28("bán Nalviro Qilune đen BH 12 tháng trả đủ").ok).toBe(true);
    expect(parse28("nhập kho 100 tem bảo hành vốn 2k").ok).toBe(true);
    expect(parse28("nhập kho 10 mũ bảo hiểm vốn 80k giá bán 150k").ok).toBe(true);
    expect(parse28("bán Nalviro Qilune đen trả trước 2tr5 còn nợ hẹn tuần sau cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse28("góp vốn 5tr tiền mặt").ok).toBe(true);
  });
});

describe("Robot builder vòng 29 — bổ ngữ đuôi họ mới + giá đáy/mua hai tính một + khung giấy nợ/ghi tên vào sổ/cam kết/cuối tháng/qua ngân hàng, sửa NO-GO checker V28", () => {
  const ds29: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "ker29", sku: "M-KER29", name: "Kervano Thilune 128GB đen", kind: "may_android", model: "Kervano Thilune", color: "đen", imei: "860000000014401", cost: 5100000, price: 7700000, qty: 1 }),
      P({ id: "pinker29", sku: "PIN-KER29", name: "Pin Kervano Thilune", kind: "pin", model: "Kervano Thilune", cost: 350000, price: 630000, qty: 3 }),
      P({ id: "den29", sku: "PK-DEN29", name: "Đèn pin Thilune", model: "Thilune", cost: 108000, price: 265000, qty: 99 }),
      P({ id: "bao29", sku: "PK-BAO29", name: "Bao da Thilune", model: "Thilune", cost: 142000, price: 345000, qty: 99 }),
      P({ id: "op29", sku: "PK-OP29", name: "Ốp lưng Thilune", model: "Thilune", cost: 89000, price: 208000, qty: 99 }),
      P({ id: "sac29", sku: "PK-SAC29", name: "Củ sạc Thilune", model: "Thilune", cost: 97000, price: 238000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse29 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds29, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("bổ ngữ đuôi rẻ như cho/cashback/quà khủng/mang tận nhà/BH vàng/giá đáy/mua hai tính một + khung giấy nợ chặn không nháp mọi flow; ghi chi cước vận chuyển/giao hàng giữ", () => {
    for (const cmd of [
      "nhập kho 2 ốp lưng rẻ như cho vốn 88k",
      "nhập kho 2 ốp lưng hạ nhiệt vốn 88k",
      "nhập kho 2 ốp lưng cashback vốn 88k",
      "nhập kho 2 ốp lưng hoàn xu vốn 88k",
      "nhập kho 2 ốp lưng tích điểm vốn 88k",
      "nhập kho 2 ốp lưng quà khủng vốn 88k",
      "nhập kho 2 ốp lưng bonus gift vốn 88k",
      "nhập kho 2 ốp lưng free delivery vốn 88k",
      "nhập kho 2 ốp lưng home delivery vốn 88k",
      "nhập kho 2 ốp lưng mang tận nhà vốn 88k",
      "nhập kho 2 ốp lưng chở tận nơi vốn 88k",
      "nhập kho 2 ốp lưng đưa tận tay vốn 88k",
      "nhập kho 2 ốp lưng lắp tại nhà vốn 88k",
      "nhập kho 2 ốp lưng BH vàng vốn 88k",
      "nhập kho 2 ốp lưng dán cường lực free vốn 88k",
      "nhập kho 2 ốp lưng best price vốn 88k",
      "nhập kho 2 ốp lưng clearance vốn 88k",
      "nhập kho 2 ốp lưng giá sàn vốn 88k",
      "nhập kho 2 ốp lưng mang về nhà vốn 88k",
      "nhap kho 2 op lung mang tan nha von 88k",
      "bán Kervano Thilune đen giá đáy trả đủ",
      "bán Kervano Thilune đen mua hai tính tiền một trả đủ",
      "bán Kervano Thilune đen giá sàn trả đủ",
      "bán Kervano Thilune đen mua ba tặng một trả đủ",
      "bán bao da Thilune giá đáy trả đủ",
      "tạo phiếu thay pin Kervano Thilune công giá đáy 120k",
      "ghi chi tiền điện 500k giá đáy",
      "bán Kervano Thilune đen làm giấy nợ trả đủ",
      "bán Kervano Thilune đen ghi tên vào sổ trả đủ",
      "bán Kervano Thilune đen cam kết trả trả đủ",
      "bán Kervano Thilune đen cuối tháng trả trả đủ",
      "bán Kervano Thilune đen qua ngân hàng trả đủ",
      "bán Kervano Thilune đen ký giấy nợ trả đủ",
      "bán Kervano Thilune đen đầu tháng trả trả đủ",
      "bán bao da Thilune làm giấy nợ trả đủ",
      "tạo phiếu thay pin Kervano Thilune cam kết trả",
      "ghi chi tiền điện 500k cuối tháng trả",
      "nhập kho 5 đèn pin Thilune làm giấy nợ vốn 108k",
    ]) {
      const r = parse29(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse29("bán Kervano Thilune đen giá đáy trả đủ", false).draft).toBeNull();
    expect(parse29("bán Kervano Thilune đen làm giấy nợ trả đủ", false).draft).toBeNull();
    expect(parse29("Kervano Thilune đen làm giấy nợ trả đủ", true, "order").draft).toBeNull();
    expect(parse29("bao da Thilune giá đáy trả đủ", true, "accessory").draft).toBeNull();
    expect(parse29("thay pin Kervano Thilune công giá đáy 120k", true, "ticket").draft).toBeNull();
    expect(parse29("2 ốp lưng mang tận nhà vốn 88k", true, "inventory").draft).toBeNull();
    expect(parse29("tiền điện 500k giá đáy", true, "cash").draft).toBeNull();
    expect(parse29("ghi chi cước vận chuyển 80k").ok).toBe(true);
    expect(parse29("ghi chi cước giao hàng 80k").ok).toBe(true);
    expect(parse29("cước vận chuyển 80k", true, "cash").ok).toBe(true);
    expect(parse29("ghi chi tiền ship 50k").ok).toBe(true);
    expect(parse29("bán Kervano Thilune đen trả đủ chuyển khoản qua ngân hàng").ok).toBe(true);
    expect(parse29("bán Kervano Thilune đen giảm sâu 200k trả đủ").ok).toBe(true);
    expect(parse29("bán Kervano Thilune đen BH 12 tháng trả đủ").ok).toBe(true);
    expect(parse29("nhập kho 2 ốp lưng da nâu vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse29("nhập kho 100 tem bảo hành vốn 2k").ok).toBe(true);
    expect(parse29("bán Kervano Thilune đen trả trước 2tr5 còn nợ hẹn tuần sau cho chị Hằng 0901234567").ok).toBe(true);
  });
});

describe("Robot builder vòng 30 — xả lỗ/lỗ vốn/hoàn hàng-máy trong tuần + biên nhận nợ/nợ miệng, giữ nhập viền kim loại, sửa NO-GO checker V29", () => {
  const ds30: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "zel30", sku: "M-ZEL30", name: "Zelvanto Mirune 128GB đen", kind: "may_android", model: "Zelvanto Mirune", color: "đen", imei: "860000000016601", cost: 5250000, price: 7900000, qty: 1 }),
      P({ id: "pinzel30", sku: "PIN-ZEL30", name: "Pin Zelvanto Mirune", kind: "pin", model: "Zelvanto Mirune", cost: 360000, price: 650000, qty: 3 }),
      P({ id: "bao30", sku: "PK-BAO30", name: "Bao da Mirune", model: "Mirune", cost: 142000, price: 348000, qty: 99 }),
      P({ id: "op30", sku: "PK-OP30", name: "Ốp lưng Mirune", model: "Mirune", cost: 91000, price: 212000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse30 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds30, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung lỗ/hoàn-trả/chứng từ nợ/nợ miệng chặn không nháp mọi flow/ép loại/ADMIN-SALES/không dấu; giảm xả lỗ có khoản + nhập viền kim loại giữ", () => {
    for (const cmd of [
      "bán Zelvanto Mirune đen xả lỗ trả đủ",
      "bán Zelvanto Mirune đen lỗ vốn trả đủ",
      "bán Zelvanto Mirune đen dưới vốn trả đủ",
      "bán Zelvanto Mirune đen hòa vốn trả đủ",
      "bán Zelvanto Mirune đen không lời trả đủ",
      "bán Zelvanto Mirune đen phá giá trả đủ",
      "bán Zelvanto Mirune đen thu hồi vốn trả đủ",
      "bán Zelvanto Mirune đen hoàn hàng trong tuần trả đủ",
      "bán Zelvanto Mirune đen hoàn máy trong tuần trả đủ",
      "bán Zelvanto Mirune đen trả lại hàng trong tuần trả đủ",
      "bán Zelvanto Mirune đen trải nghiệm 7 ngày trả đủ",
      "bán Zelvanto Mirune đen biên nhận nợ trả đủ",
      "bán Zelvanto Mirune đen lập biên nhận nợ trả đủ",
      "bán Zelvanto Mirune đen giấy biên nhận trả đủ",
      "bán Zelvanto Mirune đen phiếu nợ trả đủ",
      "bán Zelvanto Mirune đen thỏa thuận miệng trả đủ",
      "bán Zelvanto Mirune đen nợ miệng trả đủ",
      "bán Zelvanto Mirune đen nợ ghi tay trả đủ",
      "ban Zelvanto Mirune den xa lo tra du",
      "ban Zelvanto Mirune den no mieng tra du",
      "ban Zelvanto Mirune den bien nhan no tra du",
      "bán bao da Mirune xả lỗ trả đủ",
      "bán bao da Mirune biên nhận nợ trả đủ",
      "tạo phiếu thay pin Zelvanto Mirune biên nhận nợ",
      "tạo phiếu thay pin Zelvanto Mirune nợ miệng",
      "nhập kho 2 ốp lưng xả lỗ vốn 88k",
      "nhập kho 2 ốp lưng nợ miệng vốn 88k",
      "ghi chi tiền điện 500k xả lỗ",
      "ghi chi tiền điện 500k nợ miệng",
    ]) {
      const r = parse30(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse30("ghi chi tiền điện 500k biên nhận nợ").draft).toBeNull();
    expect(parse30("bán Zelvanto Mirune đen xả lỗ trả đủ", false).draft).toBeNull();
    expect(parse30("bán Zelvanto Mirune đen biên nhận nợ trả đủ", false).draft).toBeNull();
    expect(parse30("bán Zelvanto Mirune đen nợ miệng trả đủ", false).draft).toBeNull();
    expect(parse30("Zelvanto Mirune đen xả lỗ trả đủ", true, "order").draft).toBeNull();
    expect(parse30("Zelvanto Mirune đen nợ miệng trả đủ", true, "order").draft).toBeNull();
    expect(parse30("bao da Mirune biên nhận nợ trả đủ", true, "accessory").draft).toBeNull();
    expect(parse30("thay pin Zelvanto Mirune biên nhận nợ", true, "ticket").draft).toBeNull();
    expect(parse30("2 ốp lưng nợ miệng vốn 88k", true, "inventory").draft).toBeNull();
    expect(parse30("tiền điện 500k nợ miệng", true, "cash").draft).toBeNull();
    expect(parse30("bán Zelvanto Mirune đen giảm xả lỗ 400k trả đủ").ok).toBe(true);
    expect(parse30("nhập kho 2 ốp lưng viền kim loại đen vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse30("nhập kho 2 ốp lưng viền nhôm bạc vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse30("nhập kho 2 ốp lưng khung kim loại đen vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse30("nhập kho 5 pin lô vốn 90k giá bán 190k").ok).toBe(true);
    expect(parse30("ghi chi cước vận chuyển 80k").ok).toBe(true);
    expect(parse30("bán Zelvanto Mirune đen trả trước 2tr5 còn nợ hẹn cuối tháng cho chị Hằng 0901234567").ok).toBe(true);
  });
});

describe("Robot builder vòng 31 — khung lỗ âm/mất/hao vốn, không (có) lời, đẩy hàng tồn, sập sàn trần + giấy/phiếu nhận/ghi nợ, giữ nhập viền kim loại, sửa NO-GO checker V30", () => {
  const ds31: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "jor31", sku: "M-JOR31", name: "Jorvane Kelmune 128GB đen", kind: "may_android", model: "Jorvane Kelmune", color: "đen", imei: "860000000018801", cost: 5050000, price: 7700000, qty: 1 }),
      P({ id: "pinjor31", sku: "PIN-JOR31", name: "Pin Jorvane Kelmune", kind: "pin", model: "Jorvane Kelmune", cost: 340000, price: 620000, qty: 3 }),
      P({ id: "bao31", sku: "PK-BAO31", name: "Bao da Kelmune", model: "Kelmune", cost: 135000, price: 330000, qty: 99 }),
      P({ id: "op31", sku: "PK-OP31", name: "Ốp lưng Kelmune viền kim loại đen", model: "Kelmune", cost: 90000, price: 210000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse31 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds31, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung lỗ đồng nghĩa + chứng từ nợ nhận/ghi chặn không nháp mọi flow/ép loại/ADMIN-SALES/không dấu; viền kim loại + lỗi phiếu + giảm có khoản giữ", () => {
    for (const cmd of [
      "bán Jorvane Kelmune đen âm vốn trả đủ",
      "bán Jorvane Kelmune đen âm tiền trả đủ",
      "bán Jorvane Kelmune đen âm lãi trả đủ",
      "bán Jorvane Kelmune đen mất vốn trả đủ",
      "bán Jorvane Kelmune đen hao vốn trả đủ",
      "bán Jorvane Kelmune đen hụt vốn trả đủ",
      "bán Jorvane Kelmune đen thất thoát vốn trả đủ",
      "bán Jorvane Kelmune đen vốn âm trả đủ",
      "bán Jorvane Kelmune đen không có lời trả đủ",
      "bán Jorvane Kelmune đen chẳng có lời trả đủ",
      "bán Jorvane Kelmune đen không sinh lời trả đủ",
      "bán Jorvane Kelmune đen đẩy hàng tồn trả đủ",
      "bán Jorvane Kelmune đen đẩy tồn trả đủ",
      "bán Jorvane Kelmune đen thanh lý hàng tồn trả đủ",
      "bán Jorvane Kelmune đen hàng tồn trả đủ",
      "bán Jorvane Kelmune đen sập sàn trả đủ",
      "bán Jorvane Kelmune đen chạm sàn trả đủ",
      "bán Jorvane Kelmune đen giá sàn trả đủ",
      "bán Jorvane Kelmune đen giấy nhận nợ trả đủ",
      "bán Jorvane Kelmune đen phiếu ghi nợ trả đủ",
      "bán Jorvane Kelmune đen sổ nhận nợ trả đủ",
      "bán Jorvane Kelmune đen giấy xác nhận nợ trả đủ",
      "bán Jorvane Kelmune đen nợ có giấy trả đủ",
      "ban Jorvane Kelmune den am von tra du",
      "ban Jorvane Kelmune den sap san tra du",
      "ban Jorvane Kelmune den giay nhan no tra du",
      "bán bao da Kelmune hao vốn trả đủ",
      "bán bao da Kelmune giấy nhận nợ trả đủ",
      "tạo phiếu thay pin Jorvane Kelmune giấy nhận nợ",
      "tạo phiếu thay pin Jorvane Kelmune công hao vốn 120k",
      "nhập kho 2 ốp lưng hao vốn vốn 88k",
      "nhập kho 2 ốp lưng giấy nhận nợ vốn 88k",
      "ghi chi tiền điện 500k âm vốn",
      "ghi chi âm vốn 500k",
    ]) {
      const r = parse31(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse31("bán Jorvane Kelmune đen âm vốn trả đủ", false).draft).toBeNull();
    expect(parse31("bán Jorvane Kelmune đen giấy nhận nợ trả đủ", false).draft).toBeNull();
    expect(parse31("Jorvane Kelmune đen âm vốn trả đủ", true, "order").draft).toBeNull();
    expect(parse31("Jorvane Kelmune đen giấy nhận nợ trả đủ", true, "order").draft).toBeNull();
    expect(parse31("bao da Kelmune đẩy hàng tồn trả đủ", true, "accessory").draft).toBeNull();
    expect(parse31("thay pin Jorvane Kelmune giấy nhận nợ", true, "ticket").draft).toBeNull();
    expect(parse31("2 ốp lưng giấy nhận nợ vốn 88k", true, "inventory").draft).toBeNull();
    expect(parse31("tiền điện 500k âm vốn", true, "cash").draft).toBeNull();
    expect(parse31("giấy nhận nợ 500k", true, "cash").draft).toBeNull();
    expect(parse31("ghi chi giấy nhận nợ 500k").draft).toBeNull();
    expect(parse31("bán Jorvane Kelmune đen hạ giá cho nhanh trôi hàng tồn 400k trả đủ").ok).toBe(true);
    expect(parse31("bán ốp lưng Kelmune viền kim loại đen trả đủ").ok).toBe(true);
    expect(parse31("nhập kho 2 ốp lưng viền kim loại đen vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse31("nhập kho 2 ốp lưng viền titan xám vốn 95k giá bán 220k").ok).toBe(true);
    expect(parse31("nhập kho 2 ốp lưng khung nhôm đen vốn 90k giá bán 210k").ok).toBe(true);
    expect(parse31("tạo phiếu thay pin Jorvane Kelmune hao pin công sửa 120k").ok).toBe(true);
    expect(parse31("tạo phiếu Jorvane Kelmune mất nguồn công sửa 150k").ok).toBe(true);
    expect(parse31("bán Jorvane Kelmune đen không có lỗi trả đủ").ok).toBe(true);
    expect(parse31("ghi chi thuê mặt tiền 5tr").ok).toBe(true);
    expect(parse31("bán Jorvane Kelmune đen trả trước 2tr5 còn nợ hẹn cuối tháng giấy nhận nợ cho chị Hằng 0901234567").ok).toBe(true);
  });
});

describe("Robot builder vòng 32 — khung lỗ/tồn sát nút/đọng/kẹt vốn, hàng nằm kho lâu, âm sổ + chứng từ nợ biên lai/chứng nhận/hóa đơn nợ, nhận nợ trần, thề/cầm cố, giữ nhập viền kim loại, sửa NO-GO checker V31", () => {
  const ds32: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "xal32", sku: "M-XAL32", name: "Xalvune Pelune 128GB đen", kind: "may_android", model: "Xalvune Pelune", color: "đen", imei: "860000000021101", cost: 4950000, price: 7500000, qty: 1 }),
      P({ id: "pinxal32", sku: "PIN-XAL32", name: "Pin Xalvune Pelune", kind: "pin", model: "Xalvune Pelune", cost: 330000, price: 600000, qty: 3 }),
      P({ id: "bao32", sku: "PK-BAO32", name: "Bao da Pelune", model: "Pelune", cost: 125000, price: 320000, qty: 99 }),
      P({ id: "op32", sku: "PK-OP32", name: "Ốp lưng Pelune viền kim loại đen", model: "Pelune", cost: 88000, price: 205000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse32 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds32, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung lỗ/tồn + chứng từ nợ đồng nghĩa chặn không nháp mọi flow/ép loại/ADMIN-SALES/không dấu; viền kim loại + giảm có khoản + nợ thật kèm khách giữ", () => {
    for (const cmd of [
      "bán Xalvune Pelune đen sát nút vốn trả đủ",
      "bán Xalvune Pelune đen đọng vốn trả đủ",
      "bán Xalvune Pelune đen kẹt vốn trả đủ",
      "bán Xalvune Pelune đen ngâm vốn trả đủ",
      "bán Xalvune Pelune đen hàng nằm kho lâu trả đủ",
      "bán Xalvune Pelune đen máy tồn lâu năm trả đủ",
      "bán Xalvune Pelune đen thu không đủ bù vốn trả đủ",
      "bán Xalvune Pelune đen không có lợi nhuận trả đủ",
      "bán Xalvune Pelune đen âm sổ trả đủ",
      "bán Xalvune Pelune đen âm quỹ trả đủ",
      "bán Xalvune Pelune đen biên lai nợ trả đủ",
      "bán Xalvune Pelune đen biên lai nhận tiền trả đủ",
      "bán Xalvune Pelune đen lập biên lai nợ trả đủ",
      "bán Xalvune Pelune đen chứng nhận nợ trả đủ",
      "bán Xalvune Pelune đen hóa đơn nợ trả đủ",
      "bán Xalvune Pelune đen ghi nhận nợ trả đủ",
      "bán Xalvune Pelune đen nhận nợ trả đủ",
      "bán Xalvune Pelune đen thề trả tiền trả đủ",
      "bán Xalvune Pelune đen cầm cố máy cũ trả đủ",
      "bán Xalvune Pelune đen bản cam kết trả tiền trả đủ",
      "ban Xalvune Pelune den hang nam kho lau tra du",
      "ban Xalvune Pelune den bien lai no tra du",
      "ban Xalvune Pelune den nhan no tra du",
      "bán bao da Pelune kẹt vốn trả đủ",
      "bán bao da Pelune biên lai nợ trả đủ",
      "tạo phiếu thay pin Xalvune Pelune biên lai nợ",
      "tạo phiếu thay pin Xalvune Pelune chứng nhận nợ",
      "nhập kho 2 ốp lưng kẹt vốn vốn 88k",
      "nhập kho 2 ốp lưng biên lai nợ vốn 88k",
      "ghi chi tiền điện 500k biên lai nợ",
      "ghi chi tiền điện 500k âm sổ",
      "ghi chi biên lai nợ tiền điện 500k",
    ]) {
      const r = parse32(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse32("bán Xalvune Pelune đen biên lai nợ trả đủ", false).draft).toBeNull();
    expect(parse32("bán Xalvune Pelune đen kẹt vốn trả đủ", false).draft).toBeNull();
    expect(parse32("Xalvune Pelune đen biên lai nợ trả đủ", true, "order").draft).toBeNull();
    expect(parse32("bao da Pelune hàng nằm kho lâu trả đủ", true, "accessory").draft).toBeNull();
    expect(parse32("thay pin Xalvune Pelune biên lai nợ", true, "ticket").draft).toBeNull();
    expect(parse32("2 ốp lưng biên lai nợ vốn 88k", true, "inventory").draft).toBeNull();
    expect(parse32("tiền điện 500k biên lai nợ", true, "cash").draft).toBeNull();
    expect(parse32("biên lai nợ 500k", true, "cash").draft).toBeNull();
    expect(parse32("bán Xalvune Pelune đen trả đủ tiền mặt").ok).toBe(true);
    expect(parse32("bán Xalvune Pelune đen giảm 400k kẹt vốn trả đủ").ok).toBe(true);
    expect(parse32("bán ốp lưng Pelune viền kim loại đen trả đủ").ok).toBe(true);
    expect(parse32("nhập kho 2 ốp lưng viền kim loại đen vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse32("nhập kho 2 ốp lưng viền titan xám vốn 95k giá bán 220k").ok).toBe(true);
    expect(parse32("nhập kho 2 ốp lưng khung nhôm đen vốn 90k giá bán 210k").ok).toBe(true);
    expect(parse32("nhập kho 2 hóa đơn vốn 40k giá bán 90k").ok).toBe(true);
    expect(parse32("ghi chi mua giấy in hóa đơn 180k").ok).toBe(true);
    expect(parse32("tạo phiếu Xalvune Pelune dùng lâu năm hao pin công sửa 120k").ok).toBe(true);
    expect(parse32("bán Xalvune Pelune đen trả trước 2tr5 còn nợ hẹn cuối tháng biên lai nợ cho chị Hằng 0901234567").ok).toBe(true);
  });
});

describe("Robot builder vòng 33 — khung lỗ/tồn không bù nổi vốn, ế dài, chậm bán + chứng từ/nợ sổ theo dõi nợ, ứng tiền, nợ cũ/tồn/dư nợ, giữ nhập viền kim loại, sửa NO-GO checker V32", () => {
  const ds33: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "nor33", sku: "M-NOR33", name: "Norvane Qelmune 128GB đen", kind: "may_android", model: "Norvane Qelmune", color: "đen", imei: "860000000023301", cost: 5300000, price: 7900000, qty: 1 }),
      P({ id: "pinnor33", sku: "PIN-NOR33", name: "Pin Norvane Qelmune", kind: "pin", model: "Norvane Qelmune", cost: 350000, price: 640000, qty: 3 }),
      P({ id: "bao33", sku: "PK-BAO33", name: "Bao da Qelmune", model: "Qelmune", cost: 140000, price: 340000, qty: 99 }),
      P({ id: "op33", sku: "PK-OP33", name: "Ốp lưng Qelmune viền kim loại đen", model: "Qelmune", cost: 92000, price: 215000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse33 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds33, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung lỗ/tồn + chứng từ/nợ đồng nghĩa chặn không nháp mọi flow/ép loại/ADMIN-SALES/không dấu; viền kim loại + giảm có khoản + nợ thật kèm khách giữ", () => {
    for (const cmd of [
      "bán Norvane Qelmune đen không bù nổi vốn trả đủ",
      "bán Norvane Qelmune đen thu không bù nổi vốn trả đủ",
      "bán Norvane Qelmune đen không bù hết vốn trả đủ",
      "bán Norvane Qelmune đen chưa hồi vốn trả đủ",
      "bán Norvane Qelmune đen ế dài cổ trả đủ",
      "bán Norvane Qelmune đen ế cả năm trả đủ",
      "bán Norvane Qelmune đen ế mãi trả đủ",
      "bán Norvane Qelmune đen hàng chậm bán trả đủ",
      "bán Norvane Qelmune đen bán chậm trả đủ",
      "bán Norvane Qelmune đen tồn chậm trả đủ",
      "bán Norvane Qelmune đen khó bán trả đủ",
      "bán Norvane Qelmune đen không ai mua trả đủ",
      "bán Norvane Qelmune đen sổ theo dõi nợ trả đủ",
      "bán Norvane Qelmune đen bảng theo dõi nợ trả đủ",
      "bán Norvane Qelmune đen bảng nợ trả đủ",
      "bán Norvane Qelmune đen danh sách nợ trả đủ",
      "bán Norvane Qelmune đen ứng tiền trước trả đủ",
      "bán Norvane Qelmune đen ứng tiền mặt trả đủ",
      "bán Norvane Qelmune đen nợ cũ chưa trả trả đủ",
      "bán Norvane Qelmune đen nợ tồn trả đủ",
      "bán Norvane Qelmune đen tồn nợ trả đủ",
      "bán Norvane Qelmune đen nợ đọng trả đủ",
      "bán Norvane Qelmune đen nợ lâu ngày trả đủ",
      "bán Norvane Qelmune đen nợ tiền mặt trả đủ",
      "bán Norvane Qelmune đen dư nợ trả đủ",
      "bán Norvane Qelmune đen số dư nợ trả đủ",
      "bán Norvane Qelmune đen nợ xấu trả đủ",
      "bán Norvane Qelmune đen công nợ trả đủ",
      "ban Norvane Qelmune den e dai co tra du",
      "ban Norvane Qelmune den so theo doi no tra du",
      "ban Norvane Qelmune den no cu chua tra tra du",
      "bán bao da Qelmune ế dài cổ trả đủ",
      "bán bao da Qelmune sổ theo dõi nợ trả đủ",
      "tạo phiếu thay pin Norvane Qelmune sổ theo dõi nợ",
      "tạo phiếu thay pin Norvane Qelmune nợ cũ chưa trả",
      "tạo phiếu thay pin Norvane Qelmune ế dài cổ",
      "nhập kho 2 ốp lưng ế dài cổ vốn 88k",
      "nhập kho 2 ốp lưng sổ theo dõi nợ vốn 88k",
      "ghi chi tiền điện 500k ế dài cổ",
      "ghi chi tiền điện 500k sổ theo dõi nợ",
      "ghi chi sổ theo dõi nợ tiền điện 500k",
    ]) {
      const r = parse33(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse33("bán Norvane Qelmune đen sổ theo dõi nợ trả đủ", false).draft).toBeNull();
    expect(parse33("bán Norvane Qelmune đen ế dài cổ trả đủ", false).draft).toBeNull();
    expect(parse33("Norvane Qelmune đen sổ theo dõi nợ trả đủ", true, "order").draft).toBeNull();
    expect(parse33("bao da Qelmune ế dài cổ trả đủ", true, "accessory").draft).toBeNull();
    expect(parse33("thay pin Norvane Qelmune nợ cũ chưa trả", true, "ticket").draft).toBeNull();
    expect(parse33("2 ốp lưng sổ theo dõi nợ vốn 88k", true, "inventory").draft).toBeNull();
    expect(parse33("tiền điện 500k nợ cũ chưa trả", true, "cash").draft).toBeNull();
    expect(parse33("bán Norvane Qelmune đen trả đủ tiền mặt").ok).toBe(true);
    expect(parse33("bán Norvane Qelmune đen giảm 400k ế dài cổ trả đủ").ok).toBe(true);
    expect(parse33("bán Norvane Qelmune đen giảm 400k hàng chậm bán trả đủ").ok).toBe(true);
    expect(parse33("bán ốp lưng Qelmune viền kim loại đen trả đủ").ok).toBe(true);
    expect(parse33("nhập kho 2 ốp lưng viền kim loại đen vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse33("nhập kho 2 ốp lưng viền titan xám vốn 95k giá bán 220k").ok).toBe(true);
    expect(parse33("nhập kho 2 ốp lưng khung nhôm đen vốn 90k giá bán 210k").ok).toBe(true);
    expect(parse33("nhập kho 2 ốp lưng cạnh viền vàng vốn 92k giá bán 215k").ok).toBe(true);
    expect(parse33("ghi chi tạm ứng lương nhân viên 2tr tiền mặt").ok).toBe(true);
    expect(parse33("tạo phiếu Norvane Qelmune máy chậm hao pin công sửa 120k").ok).toBe(true);
    expect(parse33("bán Norvane Qelmune đen trả trước 2tr còn nợ sổ theo dõi nợ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse33("bán Norvane Qelmune đen trả trước 2tr còn nợ cũ cho chị Hằng 0901234567").ok).toBe(true);
  });
});

describe("Robot builder vòng 34 — khung lỗ/tồn tống/đẩy hàng, nằm/trưng kệ lâu + chứng từ/nợ để lại nợ, mua thiếu, thiếu nợ, cầm máy, sổ tổng hợp nợ, ứng hàng, giữ nhập viền kim loại, sửa NO-GO checker V33", () => {
  const ds34: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "tha34", sku: "M-THA34", name: "Thalvane Qorune 128GB đen", kind: "may_android", model: "Thalvane Qorune", color: "đen", imei: "860000000034401", cost: 5100000, price: 7700000, qty: 1 }),
      P({ id: "pintha34", sku: "PIN-THA34", name: "Pin Thalvane Qorune", kind: "pin", model: "Thalvane Qorune", cost: 340000, price: 620000, qty: 3 }),
      P({ id: "bao34", sku: "PK-BAO34", name: "Bao da Qorune", model: "Qorune", cost: 135000, price: 330000, qty: 99 }),
      P({ id: "op34", sku: "PK-OP34", name: "Ốp lưng Qorune viền kim loại đen", model: "Qorune", cost: 90000, price: 210000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse34 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds34, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung tống/đẩy/nằm-trưng kệ + để-lại-nợ/mua-thiếu/thiếu-nợ/cầm-máy/sổ-tổng-hợp-nợ/ứng-hàng chặn không nháp mọi flow/ép loại/ADMIN-SALES/không dấu; viền kim loại + giảm có khoản + nợ thật kèm khách giữ", () => {
    for (const cmd of [
      "bán Thalvane Qorune đen tống hàng trả đủ",
      "bán Thalvane Qorune đen đẩy nhanh hàng trả đủ",
      "bán Thalvane Qorune đen nằm kệ lâu trả đủ",
      "bán Thalvane Qorune đen trên kệ lâu trả đủ",
      "bán Thalvane Qorune đen trưng lâu trả đủ",
      "bán Thalvane Qorune đen trưng bày lâu trả đủ",
      "bán Thalvane Qorune đen bày lâu trả đủ",
      "bán Thalvane Qorune đen nằm trưng trả đủ",
      "bán Thalvane Qorune đen để lại nợ trả đủ",
      "bán Thalvane Qorune đen nợ để lại trả đủ",
      "bán Thalvane Qorune đen treo lại nợ trả đủ",
      "bán Thalvane Qorune đen mua thiếu trả đủ",
      "bán Thalvane Qorune đen thiếu nợ trả đủ",
      "bán Thalvane Qorune đen còn thiếu nợ trả đủ",
      "bán Thalvane Qorune đen đang thiếu nợ trả đủ",
      "bán Thalvane Qorune đen cầm máy trả đủ",
      "bán Thalvane Qorune đen cầm đồ trả đủ",
      "bán Thalvane Qorune đen đặt cầm trả đủ",
      "bán Thalvane Qorune đen thế máy trả đủ",
      "bán Thalvane Qorune đen sổ tổng hợp nợ trả đủ",
      "bán Thalvane Qorune đen bảng tổng hợp nợ trả đủ",
      "bán Thalvane Qorune đen ứng hàng trả đủ",
      "bán Thalvane Qorune đen ứng máy trả đủ",
      "bán Thalvane Qorune đen ứng phụ kiện trả đủ",
      "ban Thalvane Qorune den tong hang tra du",
      "ban Thalvane Qorune den nam ke lau tra du",
      "ban Thalvane Qorune den de lai no tra du",
      "ban Thalvane Qorune den mua thieu tra du",
      "ban Thalvane Qorune den thieu no tra du",
      "ban Thalvane Qorune den cam may tra du",
      "ban Thalvane Qorune den so tong hop no tra du",
      "ban Thalvane Qorune den ung hang tra du",
      "bán bao da Qorune tống hàng trả đủ",
      "bán bao da Qorune để lại nợ trả đủ",
      "bán bao da Qorune ứng hàng trả đủ",
      "tạo phiếu thay pin Thalvane Qorune tống hàng",
      "tạo phiếu thay pin Thalvane Qorune để lại nợ",
      "tạo phiếu thay pin Thalvane Qorune mua thiếu",
      "nhập kho 2 ốp lưng ứng hàng vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng sổ tổng hợp nợ vốn 88k giá bán 205k",
      "ghi chi tiền điện 500k tống hàng",
      "ghi chi tiền điện 500k ứng hàng",
      "ghi chi tống hàng tiền điện 500k",
      "ghi chi sổ tổng hợp nợ tiền điện 500k",
    ]) {
      const r = parse34(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse34("bán Thalvane Qorune đen tống hàng trả đủ", false).draft).toBeNull();
    expect(parse34("bán Thalvane Qorune đen để lại nợ trả đủ", false).draft).toBeNull();
    expect(parse34("bán Thalvane Qorune đen ứng hàng trả đủ", false).draft).toBeNull();
    expect(parse34("Thalvane Qorune đen tống hàng trả đủ", true, "order").draft).toBeNull();
    expect(parse34("Thalvane Qorune đen sổ tổng hợp nợ trả đủ", true, "order").draft).toBeNull();
    expect(parse34("bao da Qorune cầm máy trả đủ", true, "accessory").draft).toBeNull();
    expect(parse34("thay pin Thalvane Qorune mua thiếu", true, "ticket").draft).toBeNull();
    expect(parse34("2 ốp lưng ứng hàng vốn 88k", true, "inventory").draft).toBeNull();
    expect(parse34("tiền điện 500k để lại nợ", true, "cash").draft).toBeNull();
    expect(parse34("bán Thalvane Qorune đen trả đủ tiền mặt").ok).toBe(true);
    expect(parse34("bán Thalvane Qorune đen giảm 400k tống hàng trả đủ").ok).toBe(true);
    expect(parse34("bán Thalvane Qorune đen giảm 400k nằm kệ lâu trả đủ").ok).toBe(true);
    expect(parse34("bán ốp lưng Qorune viền kim loại đen trả đủ").ok).toBe(true);
    expect(parse34("nhập kho 2 ốp lưng viền kim loại đen vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse34("nhập kho 2 ốp lưng viền thép đen vốn 95k giá bán 220k").ok).toBe(true);
    expect(parse34("nhập kho 2 ốp lưng khung titan xám vốn 110k giá bán 250k").ok).toBe(true);
    expect(parse34("nhập kho 2 ốp lưng cạnh kim loại vàng vốn 92k giá bán 215k").ok).toBe(true);
    expect(parse34("nhập kho 1 kệ trưng bày vốn 900k giá bán 1tr5").ok).toBe(true);
    expect(parse34("ghi thu khác thanh lý kệ trưng bày 400k").ok).toBe(true);
    expect(parse34("ghi chi tạm ứng lương nhân viên 2tr tiền mặt").ok).toBe(true);
    expect(parse34("tạo phiếu thay pin Thalvane Qorune khách để lại máy công sửa 120k").ok).toBe(true);
    expect(parse34("bán Thalvane Qorune đen trả trước 2tr còn nợ để lại nợ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse34("bán Thalvane Qorune đen trả trước 2tr còn nợ sổ tổng hợp nợ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse34("bán Thalvane Qorune đen trả trước 2tr còn nợ ứng hàng cho chị Hằng 0901234567").ok).toBe(true);
  });
});

describe("Robot builder vòng 35 — khung lỗ/tồn thải/quăng hàng, trống kho, trong/góc kho lâu, kệ cả năm + chứng từ/nợ nợ dời lại, chồng nợ, trả/thanh toán/đưa/thu thiếu, đặt cọc/cọc máy, gửi máy lại, cầm hộ máy, ứng danh từ món, sổ cái nợ, giữ nhập viền kim loại, sửa NO-GO checker V34", () => {
  const ds35: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "velm35", sku: "M-VELM35", name: "Velmaris Qondune 128GB đen", kind: "may_android", model: "Velmaris Qondune", color: "đen", imei: "860000000054401", cost: 5200000, price: 7800000, qty: 1 }),
      P({ id: "pinvelm35", sku: "PIN-VELM35", name: "Pin Velmaris Qondune", kind: "pin", model: "Velmaris Qondune", cost: 350000, price: 630000, qty: 3 }),
      P({ id: "bao35", sku: "PK-BAO35", name: "Bao da Qondune", model: "Qondune", cost: 140000, price: 340000, qty: 99 }),
      P({ id: "op35", sku: "PK-OP35", name: "Ốp lưng Qondune viền kim loại đen", model: "Qondune", cost: 91000, price: 212000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse35 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds35, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung thải/quăng/trống-kho/trong-góc-kho-lâu/kệ-cả-năm + nợ-dời-lại/chồng-nợ/trả-thanh-toán-đưa-thu-thiếu/đặt-cọc-cọc-máy/gửi-máy-lại/cầm-hộ-máy/ứng-món/sổ-cái-nợ chặn không nháp mọi flow/ép loại/ADMIN-SALES/không dấu; viền kim loại + giảm có khoản + nợ thật kèm khách giữ", () => {
    for (const cmd of [
      "bán Velmaris Qondune đen thải hàng trả đủ",
      "bán Velmaris Qondune đen quăng hàng trả đủ",
      "bán Velmaris Qondune đen trống kho trả đủ",
      "bán Velmaris Qondune đen trong kho lâu trả đủ",
      "bán Velmaris Qondune đen góc kho lâu trả đủ",
      "bán Velmaris Qondune đen kệ cả năm trả đủ",
      "bán Velmaris Qondune đen nợ dời lại trả đủ",
      "bán Velmaris Qondune đen chồng nợ trả đủ",
      "bán Velmaris Qondune đen trả thiếu trả đủ",
      "bán Velmaris Qondune đen thanh toán thiếu trả đủ",
      "bán Velmaris Qondune đen đưa thiếu trả đủ",
      "bán Velmaris Qondune đen thu thiếu trả đủ",
      "bán Velmaris Qondune đen đặt cọc máy trả đủ",
      "bán Velmaris Qondune đen cọc máy trả đủ",
      "bán Velmaris Qondune đen gửi máy lại trả đủ",
      "bán Velmaris Qondune đen cầm hộ máy trả đủ",
      "bán Velmaris Qondune đen ứng pin trả đủ",
      "bán Velmaris Qondune đen ứng ốp trả đủ",
      "bán Velmaris Qondune đen ứng bao da trả đủ",
      "bán Velmaris Qondune đen ứng cường lực trả đủ",
      "bán Velmaris Qondune đen ứng sim trả đủ",
      "bán Velmaris Qondune đen ứng sạc trả đủ",
      "bán Velmaris Qondune đen ứng tai nghe trả đủ",
      "bán Velmaris Qondune đen ứng kho trả đủ",
      "bán Velmaris Qondune đen ứng tồn trả đủ",
      "bán Velmaris Qondune đen sổ cái nợ trả đủ",
      "ban Velmaris Qondune den thai hang tra du",
      "ban Velmaris Qondune den trong kho lau tra du",
      "ban Velmaris Qondune den ke ca nam tra du",
      "ban Velmaris Qondune den tra thieu tra du",
      "ban Velmaris Qondune den dat coc may tra du",
      "ban Velmaris Qondune den ung pin tra du",
      "ban Velmaris Qondune den so cai no tra du",
      "bán bao da Qondune thải hàng trả đủ",
      "bán bao da Qondune ứng pin trả đủ",
      "tạo phiếu thay pin Velmaris Qondune thải hàng",
      "tạo phiếu thay pin Velmaris Qondune ứng pin",
      "nhập kho 2 ốp lưng ứng pin vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng thải hàng vốn 88k giá bán 205k",
      "ghi chi tiền điện 500k ứng pin",
      "ghi chi ứng pin tiền điện 500k",
      "ghi chi sổ cái nợ tiền điện 500k",
    ]) {
      const r = parse35(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse35("bán Velmaris Qondune đen ứng pin trả đủ", false).draft).toBeNull();
    expect(parse35("bán Velmaris Qondune đen đặt cọc máy trả đủ", false).draft).toBeNull();
    expect(parse35("Velmaris Qondune đen thải hàng trả đủ", true, "order").draft).toBeNull();
    expect(parse35("Velmaris Qondune đen sổ cái nợ trả đủ", true, "order").draft).toBeNull();
    expect(parse35("bao da Qondune đặt cọc máy trả đủ", true, "accessory").draft).toBeNull();
    expect(parse35("thay pin Velmaris Qondune ứng pin", true, "ticket").draft).toBeNull();
    expect(parse35("2 ốp lưng ứng pin vốn 88k", true, "inventory").draft).toBeNull();
    expect(parse35("tiền điện 500k ứng pin", true, "cash").draft).toBeNull();
    expect(parse35("bán Velmaris Qondune đen trả đủ tiền mặt").ok).toBe(true);
    expect(parse35("bán Velmaris Qondune đen giảm 400k thải hàng trả đủ").ok).toBe(true);
    expect(parse35("bán Velmaris Qondune đen giảm 400k kệ cả năm trả đủ").ok).toBe(true);
    expect(parse35("bán ốp lưng Qondune viền kim loại đen trả đủ").ok).toBe(true);
    expect(parse35("nhập kho 2 ốp lưng viền kim loại đen vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse35("nhập kho 2 ốp lưng viền thép đen vốn 95k giá bán 220k").ok).toBe(true);
    expect(parse35("nhập kho 2 ốp lưng khung titan xám vốn 110k giá bán 250k").ok).toBe(true);
    expect(parse35("nhập kho 2 ốp lưng cạnh kim loại vàng vốn 92k giá bán 215k").ok).toBe(true);
    expect(parse35("nhập kho 1 kệ trưng bày vốn 900k giá bán 1tr5").ok).toBe(true);
    expect(parse35("ghi thu khác thanh lý kệ trưng bày 400k").ok).toBe(true);
    expect(parse35("ghi chi tạm ứng lương nhân viên 2tr tiền mặt").ok).toBe(true);
    expect(parse35("tạo phiếu thay pin Velmaris Qondune khách để lại máy công sửa 120k").ok).toBe(true);
    expect(parse35("bán Velmaris Qondune đen trả trước 2tr còn nợ nợ dời lại cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse35("bán Velmaris Qondune đen trả trước 2tr còn nợ ứng pin cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse35("bán Velmaris Qondune đen trả trước 2tr còn nợ sổ cái nợ cho chị Hằng 0901234567").ok).toBe(true);
  });
});

describe("Robot builder vòng 36 — khung lỗ/tồn phế/đổ hàng, cạn/hết/kẹt kho, đắp chiếu, hàng/tồn mốc, lâu ngày không bán + chứng từ/nợ nợ lần/trả lần/còn lại chưa trả/thiếu một khoản/đặt hàng trước/trông hộ máy/sổ tay nợ, giữ nhập viền carbon+kim loại, sửa NO-GO checker V35", () => {
  const ds36: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "xalv36", sku: "M-XALV36", name: "Xalveth Morune 128GB đen", kind: "may_android", model: "Xalveth Morune", color: "đen", imei: "860000000074401", cost: 5100000, price: 7700000, qty: 1 }),
      P({ id: "pinxalv36", sku: "PIN-XALV36", name: "Pin Xalveth Morune", kind: "pin", model: "Xalveth Morune", cost: 340000, price: 620000, qty: 3 }),
      P({ id: "bao36", sku: "PK-BAO36", name: "Bao da Morune", model: "Morune", cost: 135000, price: 335000, qty: 99 }),
      P({ id: "op36", sku: "PK-OP36", name: "Ốp lưng Morune viền kim loại đen", model: "Morune", cost: 90000, price: 210000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse36 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds36, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung phế/đổ-hàng/cạn-hết-kẹt-kho/đắp-chiếu/hàng-tồn-mốc/lâu-ngày-không-bán + nợ-lần/trả-lần/còn-lại-chưa-trả/thiếu-một-khoản/đặt-hàng-trước/trông-hộ-máy/sổ-tay-nợ chặn không nháp mọi flow/ép loại/ADMIN-SALES/không dấu; viền carbon/kim loại + giảm có khoản + nợ thật kèm khách giữ", () => {
    for (const cmd of [
      "bán Xalveth Morune đen phế hàng trả đủ",
      "bán Xalveth Morune đen hàng phế trả đủ",
      "bán Xalveth Morune đen đổ hàng trả đủ",
      "bán Xalveth Morune đen cạn kho trả đủ",
      "bán Xalveth Morune đen kho cạn trả đủ",
      "bán Xalveth Morune đen hết kho trả đủ",
      "bán Xalveth Morune đen kẹt kho trả đủ",
      "bán Xalveth Morune đen đắp chiếu trả đủ",
      "bán Xalveth Morune đen hàng đắp chiếu trả đủ",
      "bán Xalveth Morune đen hàng mốc trả đủ",
      "bán Xalveth Morune đen tồn mốc trả đủ",
      "bán Xalveth Morune đen lâu ngày không bán trả đủ",
      "bán Xalveth Morune đen nợ lần trả đủ",
      "bán Xalveth Morune đen trả lần trả đủ",
      "bán Xalveth Morune đen còn lại chưa trả trả đủ",
      "bán Xalveth Morune đen phần còn lại chưa trả trả đủ",
      "bán Xalveth Morune đen thiếu một khoản trả đủ",
      "bán Xalveth Morune đen đặt hàng trước trả đủ",
      "bán Xalveth Morune đen trông hộ máy trả đủ",
      "bán Xalveth Morune đen sổ tay nợ trả đủ",
      "ban Xalveth Morune den phe hang tra du",
      "ban Xalveth Morune den dap chieu tra du",
      "ban Xalveth Morune den can kho tra du",
      "ban Xalveth Morune den no lan tra du",
      "ban Xalveth Morune den trong ho may tra du",
      "ban Xalveth Morune den so tay no tra du",
      "bán bao da Morune phế hàng trả đủ",
      "bán bao da Morune sổ tay nợ trả đủ",
      "tạo phiếu thay pin Xalveth Morune phế hàng",
      "tạo phiếu thay pin Xalveth Morune nợ lần",
      "nhập kho 2 ốp lưng phế hàng vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng sổ tay nợ vốn 88k giá bán 205k",
      "ghi chi tiền điện 500k phế hàng",
      "ghi chi phế hàng tiền điện 500k",
      "ghi chi sổ tay nợ tiền điện 500k",
    ]) {
      const r = parse36(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse36("bán Xalveth Morune đen phế hàng trả đủ", false).draft).toBeNull();
    expect(parse36("bán Xalveth Morune đen sổ tay nợ trả đủ", false).draft).toBeNull();
    expect(parse36("Xalveth Morune đen phế hàng trả đủ", true, "order").draft).toBeNull();
    expect(parse36("Xalveth Morune đen sổ tay nợ trả đủ", true, "order").draft).toBeNull();
    expect(parse36("bao da Morune sổ tay nợ trả đủ", true, "accessory").draft).toBeNull();
    expect(parse36("thay pin Xalveth Morune phế hàng", true, "ticket").draft).toBeNull();
    expect(parse36("2 ốp lưng phế hàng vốn 88k", true, "inventory").draft).toBeNull();
    expect(parse36("tiền điện 500k phế hàng", true, "cash").draft).toBeNull();
    expect(parse36("bán Xalveth Morune đen trả đủ tiền mặt").ok).toBe(true);
    expect(parse36("bán Xalveth Morune đen giảm 400k phế hàng trả đủ").ok).toBe(true);
    expect(parse36("bán Xalveth Morune đen giảm 400k cạn kho trả đủ").ok).toBe(true);
    expect(parse36("bán Xalveth Morune đen giảm 400k đắp chiếu trả đủ").ok).toBe(true);
    expect(parse36("bán ốp lưng Morune viền kim loại đen trả đủ").ok).toBe(true);
    expect(parse36("nhập kho 2 ốp lưng viền carbon đen vốn 105k giá bán 245k").ok).toBe(true);
    expect(parse36("nhập kho 2 ốp lưng viền kim loại đen vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse36("nhập kho 2 ốp lưng khung carbon xám vốn 112k giá bán 255k").ok).toBe(true);
    expect(parse36("nhập kho 5 sổ tay vốn 30k giá bán 80k").ok).toBe(true);
    expect(parse36("ghi thu khác bán phế liệu 300k").ok).toBe(true);
    expect(parse36("ghi chi tạm ứng lương nhân viên 2tr tiền mặt").ok).toBe(true);
    expect(parse36("tạo phiếu thay pin Xalveth Morune khách để lại máy công sửa 120k").ok).toBe(true);
    expect(parse36("bán Xalveth Morune đen trả trước 2tr còn nợ nợ lần cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse36("bán Xalveth Morune đen trả trước 2tr còn nợ sổ tay nợ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse36("bán Xalveth Morune đen trả trước 2tr còn nợ trông hộ máy cho chị Hằng 0901234567").ok).toBe(true);
  });
});

describe("Robot builder vòng 37 — khung lỗ/tồn lên/bị mốc, hết mùa/mẫu/đát, lỗi mốt, phủ/nằm chiếu, phế phẩm + đặt chỗ, nợ dây dưa, giữ nhập viền carbon/kim loại/aramid + giảm có khoản kèm khung lỗ/tồn + nợ thật kèm ghi chịu/cuốn sổ nợ, sửa NO-GO checker V36", () => {
  const ds37: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "qel37", sku: "M-QEL37", name: "Qelixan Brathune 128GB đen", kind: "may_android", model: "Qelixan Brathune", color: "đen", imei: "860000000094401", cost: 5100000, price: 7600000, qty: 1 }),
      P({ id: "pinqel37", sku: "PIN-QEL37", name: "Pin Qelixan Brathune", kind: "pin", model: "Qelixan Brathune", cost: 340000, price: 610000, qty: 3 }),
      P({ id: "bao37", sku: "PK-BAO37", name: "Bao da Brathune", model: "Brathune", cost: 135000, price: 330000, qty: 99 }),
      P({ id: "op37", sku: "PK-OP37", name: "Ốp lưng Brathune viền aramid đen", model: "Brathune", cost: 120000, price: 275000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse37 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds37, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung lên/bị-mốc/hết-mùa-mẫu-đát/lỗi-mốt/phủ-nằm-chiếu/phế-phẩm + đặt-chỗ/nợ-dây-dưa chặn không nháp mọi flow/ép loại/ADMIN-SALES/không dấu; viền carbon/kim loại/aramid + giảm có khoản kèm khung lỗ/tồn + nợ thật kèm ghi chịu/cuốn sổ nợ giữ", () => {
    for (const cmd of [
      "bán Qelixan Brathune đen lên mốc trả đủ",
      "bán Qelixan Brathune đen bị mốc trả đủ",
      "bán Qelixan Brathune đen hết mùa trả đủ",
      "bán Qelixan Brathune đen lỗi mốt trả đủ",
      "bán Qelixan Brathune đen hết mẫu trả đủ",
      "bán Qelixan Brathune đen hết đát trả đủ",
      "bán Qelixan Brathune đen phủ chiếu trả đủ",
      "bán Qelixan Brathune đen nằm chiếu trả đủ",
      "bán Qelixan Brathune đen phế phẩm trả đủ",
      "bán Qelixan Brathune đen hàng phế phẩm trả đủ",
      "bán Qelixan Brathune đen đặt chỗ trả đủ",
      "bán Qelixan Brathune đen đặt chỗ máy trả đủ",
      "bán Qelixan Brathune đen nợ dây dưa trả đủ",
      "bán Qelixan Brathune đen giữ chỗ trả đủ",
      "bán Qelixan Brathune đen nợ dai dẳng trả đủ",
      "ban Qelixan Brathune den len moc tra du",
      "ban Qelixan Brathune den dat cho tra du",
      "ban Qelixan Brathune den no day dua tra du",
      "bán bao da Brathune đặt chỗ trả đủ",
      "bán bao da Brathune phế phẩm trả đủ",
      "tạo phiếu thay pin Qelixan Brathune đặt chỗ",
      "tạo phiếu thay pin Qelixan Brathune lên mốc",
      "nhập kho 2 ốp lưng lên mốc vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng đặt chỗ vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng viền aramid bán tháo vốn 125k giá bán 285k",
      "ghi chi tiền điện 500k đặt chỗ",
      "ghi chi đặt chỗ tiền điện 500k",
      "ghi chi lên mốc tiền điện 500k",
    ]) {
      const r = parse37(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse37("bán Qelixan Brathune đen đặt chỗ trả đủ", false).draft).toBeNull();
    expect(parse37("bán Qelixan Brathune đen lên mốc trả đủ", false).draft).toBeNull();
    expect(parse37("Qelixan Brathune đen lên mốc trả đủ", true, "order").draft).toBeNull();
    expect(parse37("Qelixan Brathune đen đặt chỗ trả đủ", true, "order").draft).toBeNull();
    expect(parse37("bao da Brathune đặt chỗ trả đủ", true, "accessory").draft).toBeNull();
    expect(parse37("thay pin Qelixan Brathune đặt chỗ", true, "ticket").draft).toBeNull();
    expect(parse37("2 ốp lưng đặt chỗ vốn 88k", true, "inventory").draft).toBeNull();
    expect(parse37("tiền điện 500k đặt chỗ", true, "cash").draft).toBeNull();
    expect(parse37("bán Qelixan Brathune đen trả đủ tiền mặt").ok).toBe(true);
    expect(parse37("bán Qelixan Brathune đen giảm 400k lên mốc trả đủ").ok).toBe(true);
    expect(parse37("bán Qelixan Brathune đen giảm 400k hết mùa trả đủ").ok).toBe(true);
    expect(parse37("bán Qelixan Brathune đen giảm 400k phủ chiếu trả đủ").ok).toBe(true);
    expect(parse37("bán Qelixan Brathune đen giảm 400k phế phẩm trả đủ").ok).toBe(true);
    expect(parse37("bán Qelixan Brathune đen giảm 400k bán tháo trả đủ").ok).toBe(true);
    expect(parse37("bán Qelixan Brathune đen giảm 400k tồn chết trả đủ").ok).toBe(true);
    expect(parse37("bán ốp lưng Brathune viền aramid đen trả đủ").ok).toBe(true);
    expect(parse37("nhập kho 2 ốp lưng viền aramid đen vốn 125k giá bán 285k").ok).toBe(true);
    expect(parse37("nhập kho 2 ốp lưng viền carbon đen vốn 105k giá bán 245k").ok).toBe(true);
    expect(parse37("nhập kho 2 ốp lưng viền kim loại đen vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse37("nhập kho 2 ốp lưng khung aramid xám vốn 128k giá bán 290k").ok).toBe(true);
    expect(parse37("ghi thu khác bán phế liệu 300k").ok).toBe(true);
    expect(parse37("tạo phiếu thay pin Qelixan Brathune khách để lại máy công sửa 120k").ok).toBe(true);
    expect(parse37("bán Qelixan Brathune đen trả trước 2tr còn nợ ghi chịu cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse37("bán Qelixan Brathune đen trả trước 2tr còn nợ cuốn sổ nợ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse37("bán Qelixan Brathune đen trả trước 2tr còn nợ đặt chỗ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse37("bán Qelixan Brathune đen trả trước 2tr còn nợ nợ dây dưa cho chị Hằng 0901234567").ok).toBe(true);
  });
});

describe("Robot builder vòng 38 — khung lỡ mùa/hết-lỗi vụ/phủ màn + cấn nợ/gửi nhờ-nhờ trông-lưu kho hộ máy/nợ lê thê phiếu-chi, giữ nhập viền carbon/kim loại/aramid + giảm có khoản kèm trái mùa/nằm xó/đầy bụi/đồng nát + nợ thật kèm xí chỗ/cuốn nợ, sửa NO-GO checker V37", () => {
  const ds38: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "trev38", sku: "M-TREV38", name: "Trevion Nalune 128GB đen", kind: "may_android", model: "Trevion Nalune", color: "đen", imei: "860000000114401", cost: 5400000, price: 8100000, qty: 1 }),
      P({ id: "pintrev38", sku: "PIN-TREV38", name: "Pin Trevion Nalune", kind: "pin", model: "Trevion Nalune", cost: 370000, price: 650000, qty: 3 }),
      P({ id: "bao38", sku: "PK-BAO38", name: "Bao da Nalune", model: "Nalune", cost: 148000, price: 348000, qty: 99 }),
      P({ id: "op38", sku: "PK-OP38", name: "Ốp lưng Nalune viền aramid đen", model: "Nalune", cost: 124000, price: 278000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse38 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds38, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung lỡ-mùa/hết-lỗi-vụ/phủ-màn + cấn-nợ/gửi-nhờ/nhờ-trông/lưu-kho-hộ-máy/nợ-lê-thê chặn không nháp mọi flow/ép loại/ADMIN-SALES/không dấu; viền carbon/kim loại/aramid + giảm có khoản kèm trái mùa/nằm xó/đầy bụi/đồng nát + nợ thật kèm xí chỗ/cuốn nợ giữ", () => {
    for (const cmd of [
      "bán Trevion Nalune đen lỡ mùa trả đủ",
      "bán Trevion Nalune đen hết vụ trả đủ",
      "bán Trevion Nalune đen lỗi vụ trả đủ",
      "bán Trevion Nalune đen phủ màn trả đủ",
      "bán Trevion Nalune đen trái mùa trả đủ",
      "bán Trevion Nalune đen nằm xó trả đủ",
      "bán Trevion Nalune đen đầy bụi trả đủ",
      "bán Trevion Nalune đen đồ đồng nát trả đủ",
      "bán Trevion Nalune đen cấn nợ trả đủ",
      "bán Trevion Nalune đen gửi nhờ máy trả đủ",
      "bán Trevion Nalune đen nhờ trông máy trả đủ",
      "bán Trevion Nalune đen lưu kho hộ máy trả đủ",
      "bán Trevion Nalune đen nợ lê thê trả đủ",
      "bán Trevion Nalune đen xí chỗ trả đủ",
      "bán Trevion Nalune đen cuốn nợ trả đủ",
      "ban Trevion Nalune den lo mua tra du",
      "ban Trevion Nalune den het vu tra du",
      "ban Trevion Nalune den phu man tra du",
      "ban Trevion Nalune den can no tra du",
      "ban Trevion Nalune den gui nho may tra du",
      "ban Trevion Nalune den no le the tra du",
      "bán bao da Nalune lỡ mùa trả đủ",
      "bán bao da Nalune cấn nợ trả đủ",
      "bán bao da Nalune nợ lê thê trả đủ",
      "tạo phiếu thay pin Trevion Nalune lỡ mùa",
      "tạo phiếu thay pin Trevion Nalune phủ màn",
      "tạo phiếu thay pin Trevion Nalune cấn nợ",
      "tạo phiếu thay pin Trevion Nalune gửi nhờ máy",
      "tạo phiếu thay pin Trevion Nalune nợ lê thê",
      "nhập kho 2 ốp lưng lỡ mùa vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng cấn nợ vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng nợ lê thê vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng viền aramid phủ màn vốn 125k giá bán 285k",
      "ghi chi tiền điện 500k lỡ mùa",
      "ghi chi tiền điện 500k cấn nợ",
      "ghi chi tiền điện 500k nợ lê thê",
      "ghi chi lỡ mùa tiền điện 500k",
      "ghi chi nợ lê thê tiền điện 500k",
    ]) {
      const r = parse38(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse38("bán Trevion Nalune đen lỡ mùa trả đủ", false).draft).toBeNull();
    expect(parse38("bán Trevion Nalune đen cấn nợ trả đủ", false).draft).toBeNull();
    expect(parse38("bán Trevion Nalune đen nợ lê thê trả đủ", false).draft).toBeNull();
    expect(parse38("Trevion Nalune đen lỡ mùa trả đủ", true, "order").draft).toBeNull();
    expect(parse38("Trevion Nalune đen cấn nợ trả đủ", true, "order").draft).toBeNull();
    expect(parse38("bao da Nalune gửi nhờ máy trả đủ", true, "accessory").draft).toBeNull();
    expect(parse38("thay pin Trevion Nalune nợ lê thê", true, "ticket").draft).toBeNull();
    expect(parse38("2 ốp lưng cấn nợ vốn 88k", true, "inventory").draft).toBeNull();
    expect(parse38("tiền điện 500k nợ lê thê", true, "cash").draft).toBeNull();
    expect(parse38("bán Trevion Nalune đen trả đủ tiền mặt").ok).toBe(true);
    expect(parse38("bán Trevion Nalune đen giảm 400k trái mùa trả đủ").ok).toBe(true);
    expect(parse38("bán Trevion Nalune đen giảm 400k nằm xó trả đủ").ok).toBe(true);
    expect(parse38("bán Trevion Nalune đen giảm 400k đầy bụi trả đủ").ok).toBe(true);
    expect(parse38("bán Trevion Nalune đen giảm 400k đồ đồng nát trả đủ").ok).toBe(true);
    expect(parse38("bán Trevion Nalune đen giảm 400k lỡ mùa trả đủ").ok).toBe(true);
    expect(parse38("bán Trevion Nalune đen giảm 400k phủ màn trả đủ").ok).toBe(true);
    expect(parse38("bán ốp lưng Nalune viền aramid đen trả đủ").ok).toBe(true);
    expect(parse38("nhập kho 2 ốp lưng viền aramid đen vốn 125k giá bán 285k").ok).toBe(true);
    expect(parse38("nhập kho 2 ốp lưng viền carbon đen vốn 105k giá bán 245k").ok).toBe(true);
    expect(parse38("nhập kho 2 ốp lưng viền kim loại đen vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse38("nhập kho 2 ốp lưng viền nylon đen vốn 52k giá bán 138k").ok).toBe(true);
    expect(parse38("ghi thu khác bán phế liệu 300k").ok).toBe(true);
    expect(parse38("ghi chi tạm ứng lương nhân viên 2tr tiền mặt").ok).toBe(true);
    expect(parse38("tạo phiếu thay pin Trevion Nalune khách để lại máy công sửa 120k").ok).toBe(true);
    expect(parse38("bán Trevion Nalune đen đặt cho chị Hằng trả đủ").ok).toBe(true);
    expect(parse38("bán Trevion Nalune đen trả trước 2tr còn nợ xí chỗ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse38("bán Trevion Nalune đen trả trước 2tr còn nợ cuốn nợ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse38("bán Trevion Nalune đen trả trước 2tr còn nợ cấn nợ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse38("bán Trevion Nalune đen trả trước 2tr còn nợ nợ lê thê cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse38("bán Trevion Nalune đen trả trước 2tr còn nợ ghi chịu cho chị Hằng 0901234567").ok).toBe(true);
  });
});

describe("Robot builder vòng 39 — khung cuối mùa/vụ, đậy màn/phủ vải-bạt-thảm-tấm-bẩn, ve chai/sắt vụn + gửi trông/kho hộ, cắm máy/đồ, cấn/bù lại nợ, khấu tiền, bù sổ, nợ dằng dặc/chậm, dành chỗ, giữ nhập viền carbon/kim loại/aramid + giảm có khoản gồm che màn/lên rêu/giá rớt + nợ thật gồm nợ miên man, sửa NO-GO checker V38", () => {
  const ds39: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "xel39", sku: "M-XEL39", name: "Xelvarin Thornwick 128GB đen", kind: "may_android", model: "Xelvarin Thornwick", color: "đen", imei: "860000000134401", cost: 5800000, price: 8600000, qty: 1 }),
      P({ id: "pinxel39", sku: "PIN-XEL39", name: "Pin Xelvarin Thornwick", kind: "pin", model: "Xelvarin Thornwick", cost: 390000, price: 680000, qty: 3 }),
      P({ id: "bao39", sku: "PK-BAO39", name: "Bao da Thornwick", model: "Thornwick", cost: 155000, price: 360000, qty: 99 }),
      P({ id: "op39", sku: "PK-OP39", name: "Ốp lưng Thornwick viền aramid đen", model: "Thornwick", cost: 128000, price: 288000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse39 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds39, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung cuối-mùa/vụ/đậy-màn/phủ-vải-bạt-thảm-tấm-bẩn/ve-chai/sắt-vụn + gửi-trông/kho-hộ/cắm-máy/cấn-bù-lại/khấu-tiền/bù-sổ/nợ-dằng-dặc-chậm/dành-chỗ chặn không nháp mọi flow/ép loại/ADMIN-SALES/không dấu; viền carbon/kim loại/aramid + giảm có khoản gồm che màn/lên rêu/giá rớt + nợ thật gồm nợ miên man giữ", () => {
    for (const cmd of [
      "bán Xelvarin Thornwick đen cuối mùa trả đủ",
      "bán Xelvarin Thornwick đen cuối vụ trả đủ",
      "bán Xelvarin Thornwick đen đậy màn trả đủ",
      "bán Xelvarin Thornwick đen phủ vải trả đủ",
      "bán Xelvarin Thornwick đen đắp vải trả đủ",
      "bán Xelvarin Thornwick đen phủ bạt trả đủ",
      "bán Xelvarin Thornwick đen nằm bạt trả đủ",
      "bán Xelvarin Thornwick đen phủ thảm trả đủ",
      "bán Xelvarin Thornwick đen nằm thảm trả đủ",
      "bán Xelvarin Thornwick đen phủ tấm trả đủ",
      "bán Xelvarin Thornwick đen phủ bẩn trả đủ",
      "bán Xelvarin Thornwick đen hàng ve chai trả đủ",
      "bán Xelvarin Thornwick đen đồ sắt vụn trả đủ",
      "bán Xelvarin Thornwick đen gửi trông máy trả đủ",
      "bán Xelvarin Thornwick đen gửi kho hộ máy trả đủ",
      "bán Xelvarin Thornwick đen cắm máy trả đủ",
      "bán Xelvarin Thornwick đen cắm đồ trả đủ",
      "bán Xelvarin Thornwick đen cấn lại trả đủ",
      "bán Xelvarin Thornwick đen bù lại nợ trả đủ",
      "bán Xelvarin Thornwick đen khấu tiền trả đủ",
      "bán Xelvarin Thornwick đen bù sổ trả đủ",
      "bán Xelvarin Thornwick đen nợ dằng dặc trả đủ",
      "bán Xelvarin Thornwick đen nợ chậm trả đủ",
      "bán Xelvarin Thornwick đen dành chỗ trả đủ",
      "ban Xelvarin Thornwick den cuoi mua tra du",
      "ban Xelvarin Thornwick den phu bat tra du",
      "ban Xelvarin Thornwick den gui trong may tra du",
      "ban Xelvarin Thornwick den danh cho tra du",
      "bán bao da Thornwick cuối mùa trả đủ",
      "bán bao da Thornwick dành chỗ trả đủ",
      "tạo phiếu thay pin Xelvarin Thornwick cuối mùa",
      "tạo phiếu thay pin Xelvarin Thornwick phủ bạt",
      "tạo phiếu thay pin Xelvarin Thornwick dành chỗ",
      "nhập kho 2 ốp lưng cuối mùa vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng phủ bạt vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng viền aramid dành chỗ vốn 125k giá bán 285k",
      "ghi chi tiền điện 500k cuối mùa",
      "ghi chi tiền điện 500k phủ bạt",
      "ghi chi cuối mùa tiền điện 500k",
      "ghi chi dành chỗ tiền điện 500k",
    ]) {
      const r = parse39(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse39("bán Xelvarin Thornwick đen cuối mùa trả đủ", false).draft).toBeNull();
    expect(parse39("bán Xelvarin Thornwick đen dành chỗ trả đủ", false).draft).toBeNull();
    expect(parse39("Xelvarin Thornwick đen cuối mùa trả đủ", true, "order").draft).toBeNull();
    expect(parse39("bao da Thornwick dành chỗ trả đủ", true, "accessory").draft).toBeNull();
    expect(parse39("thay pin Xelvarin Thornwick dành chỗ", true, "ticket").draft).toBeNull();
    expect(parse39("2 ốp lưng phủ bạt vốn 88k", true, "inventory").draft).toBeNull();
    expect(parse39("tiền điện 500k cuối mùa", true, "cash").draft).toBeNull();
    expect(parse39("bán Xelvarin Thornwick đen trả đủ tiền mặt").ok).toBe(true);
    expect(parse39("bán Xelvarin Thornwick đen giảm 400k che màn trả đủ").ok).toBe(true);
    expect(parse39("bán Xelvarin Thornwick đen giảm 400k lên rêu trả đủ").ok).toBe(true);
    expect(parse39("bán Xelvarin Thornwick đen giảm 400k giá rớt trả đủ").ok).toBe(true);
    expect(parse39("bán Xelvarin Thornwick đen giảm 400k cuối mùa trả đủ").ok).toBe(true);
    expect(parse39("bán Xelvarin Thornwick đen giảm 400k phủ bạt trả đủ").ok).toBe(true);
    expect(parse39("bán Xelvarin Thornwick đen giảm 400k hàng ve chai trả đủ").ok).toBe(true);
    expect(parse39("bán ốp lưng Thornwick viền aramid đen trả đủ").ok).toBe(true);
    expect(parse39("nhập kho 2 ốp lưng viền aramid đen vốn 125k giá bán 285k").ok).toBe(true);
    expect(parse39("nhập kho 2 ốp lưng viền carbon đen vốn 105k giá bán 245k").ok).toBe(true);
    expect(parse39("nhập kho 2 ốp lưng viền kim loại đen vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse39("ghi thu khác bán ve chai 200k").ok).toBe(true);
    expect(parse39("ghi chi tạm ứng lương nhân viên 2tr tiền mặt").ok).toBe(true);
    expect(parse39("tạo phiếu thay pin Xelvarin Thornwick khách để lại máy công sửa 120k").ok).toBe(true);
    expect(parse39("bán Xelvarin Thornwick đen đặt cho chị Hằng trả đủ").ok).toBe(true);
    expect(parse39("bán Xelvarin Thornwick đen trả trước 2tr còn nợ nợ miên man cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse39("bán Xelvarin Thornwick đen trả trước 2tr còn nợ dành chỗ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse39("bán Xelvarin Thornwick đen trả trước 2tr còn nợ cấn nợ cho chị Hằng 0901234567").ok).toBe(true);
  });
});

describe("Robot builder vòng 40 — khung phủ khăn/giấy/bao/túi, hàng rác, nhựa/kim loại/chì vụn, hàng nát, nấm, khách hiếm, mẫu mã/dáng cũ, hết năm + gửi/lưu kho máy, cắm/cầm nợ, cấn/bù/khấu vào nợ, nợ đằng đẵng, lên sổ, giữ nhập viền carbon/kim loại/aramid + giảm/nợ kèm khung mới, sửa NO-GO checker V39", () => {
  const ds40: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "vel40", sku: "M-VEL40", name: "Velmira Qorathen 128GB đen", kind: "may_android", model: "Velmira Qorathen", color: "đen", imei: "860000000140401", cost: 5400000, price: 7900000, qty: 1 }),
      P({ id: "pinvel40", sku: "PIN-VEL40", name: "Pin Velmira Qorathen", kind: "pin", model: "Velmira Qorathen", cost: 350000, price: 620000, qty: 3 }),
      P({ id: "bao40", sku: "PK-BAO40", name: "Bao da Qorathen", model: "Qorathen", cost: 135000, price: 320000, qty: 99 }),
      P({ id: "op40", sku: "PK-OP40", name: "Ốp lưng Qorathen viền aramid đen", model: "Qorathen", cost: 118000, price: 278000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse40 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds40, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung phủ/vụn/nát/mẫu mã + gửi kho/cấn vào nợ/nợ đằng đẵng/lên sổ chặn không nháp mọi flow/ép loại/ADMIN-SALES/không dấu; viền carbon/kim loại/aramid + giảm/nợ kèm khung mới giữ", () => {
    for (const cmd of [
      "bán Velmira Qorathen đen hết năm trả đủ",
      "bán Velmira Qorathen đen phủ khăn trả đủ",
      "bán Velmira Qorathen đen đắp khăn trả đủ",
      "bán Velmira Qorathen đen phủ giấy trả đủ",
      "bán Velmira Qorathen đen phủ bao trả đủ",
      "bán Velmira Qorathen đen phủ túi trả đủ",
      "bán Velmira Qorathen đen hàng rác trả đủ",
      "bán Velmira Qorathen đen đồ rác trả đủ",
      "bán Velmira Qorathen đen nhựa vụn trả đủ",
      "bán Velmira Qorathen đen kim loại vụn trả đủ",
      "bán Velmira Qorathen đen chì vụn trả đủ",
      "bán Velmira Qorathen đen lên nấm trả đủ",
      "bán Velmira Qorathen đen phủ nấm trả đủ",
      "bán Velmira Qorathen đen khách hiếm trả đủ",
      "bán Velmira Qorathen đen hiếm khách trả đủ",
      "bán Velmira Qorathen đen chậm khách trả đủ",
      "bán Velmira Qorathen đen cầu yếu trả đủ",
      "bán Velmira Qorathen đen khó ra hàng trả đủ",
      "bán Velmira Qorathen đen dáng cũ trả đủ",
      "bán Velmira Qorathen đen dòng máy cũ trả đủ",
      "bán Velmira Qorathen đen mẫu mã cũ trả đủ",
      "bán Velmira Qorathen đen gửi kho máy trả đủ",
      "bán Velmira Qorathen đen lưu kho máy trả đủ",
      "bán Velmira Qorathen đen cắm nợ trả đủ",
      "bán Velmira Qorathen đen cầm nợ trả đủ",
      "bán Velmira Qorathen đen cấn vào nợ trả đủ",
      "bán Velmira Qorathen đen bù vào nợ trả đủ",
      "bán Velmira Qorathen đen khấu vào nợ trả đủ",
      "bán Velmira Qorathen đen trả cấn trả đủ",
      "bán Velmira Qorathen đen nợ đằng đẵng trả đủ",
      "bán Velmira Qorathen đen đằng đẵng trả đủ",
      "bán Velmira Qorathen đen nợ không trả trả đủ",
      "bán Velmira Qorathen đen lâu ngày chưa trả trả đủ",
      "bán Velmira Qorathen đen lên sổ trả đủ",
      "ban Velmira Qorathen den phu khan tra du",
      "ban Velmira Qorathen den gui kho may tra du",
      "ban Velmira Qorathen den can vao no tra du",
      "ban Velmira Qorathen den no dang dang tra du",
      "bán bao da Qorathen phủ khăn trả đủ",
      "bán bao da Qorathen gửi kho máy trả đủ",
      "tạo phiếu thay pin Velmira Qorathen phủ khăn",
      "tạo phiếu thay pin Velmira Qorathen mẫu mã cũ",
      "tạo phiếu thay pin Velmira Qorathen gửi kho máy",
      "tạo phiếu thay pin Velmira Qorathen cấn vào nợ",
      "tạo phiếu thay pin Velmira Qorathen nợ đằng đẵng",
      "nhập kho 2 ốp lưng phủ khăn vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng mẫu mã cũ vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng gửi kho máy vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng viền carbon phủ khăn vốn 105k giá bán 245k",
      "ghi chi tiền điện 500k phủ khăn",
      "ghi chi tiền điện 500k mẫu mã cũ",
      "ghi chi tiền điện 500k gửi kho máy",
      "ghi chi tiền điện 500k cấn vào nợ",
      "ghi chi tiền điện 500k nợ đằng đẵng",
      "ghi chi phủ khăn tiền điện 500k",
      "ghi chi mẫu mã cũ tiền điện 500k",
    ]) {
      const r = parse40(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse40("bán Velmira Qorathen đen phủ khăn trả đủ", false).draft).toBeNull();
    expect(parse40("bán Velmira Qorathen đen gửi kho máy trả đủ", false).draft).toBeNull();
    expect(parse40("Velmira Qorathen đen phủ khăn trả đủ", true, "order").draft).toBeNull();
    expect(parse40("bao da Qorathen cấn vào nợ trả đủ", true, "accessory").draft).toBeNull();
    expect(parse40("thay pin Velmira Qorathen nợ đằng đẵng", true, "ticket").draft).toBeNull();
    expect(parse40("2 ốp lưng phủ khăn vốn 88k", true, "inventory").draft).toBeNull();
    expect(parse40("tiền điện 500k phủ khăn", true, "cash").draft).toBeNull();
    expect(parse40("bán Velmira Qorathen đen trả đủ tiền mặt").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen giảm 400k tàn năm trả đủ").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen giảm 400k che khăn trả đủ").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen giảm 400k phủ áo trả đủ").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen giảm 400k hàng nát trả đủ").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen giảm 400k mẫu mã cũ trả đủ").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen giảm 400k phiên bản cũ trả đủ").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen giảm 400k đời đầu trả đủ").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen giảm 400k giá cắm đầu trả đủ").ok).toBe(true);
    expect(parse40("bán ốp lưng Qorathen viền aramid đen trả đủ").ok).toBe(true);
    expect(parse40("nhập kho 2 ốp lưng viền aramid đen vốn 125k giá bán 285k").ok).toBe(true);
    expect(parse40("nhập kho 2 ốp lưng viền carbon đen vốn 105k giá bán 245k").ok).toBe(true);
    expect(parse40("nhập kho 2 ốp lưng viền kim loại đen vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse40("nhập kho 5 khăn lau màn hình vốn 10k giá bán 30k").ok).toBe(true);
    expect(parse40("nhập kho 2 ốp lưng mẫu cũ vốn 55k giá bán 145k").ok).toBe(true);
    expect(parse40("ghi thu khác bán giấy vụn 120k").ok).toBe(true);
    expect(parse40("ghi chi tạm ứng lương nhân viên 2tr tiền mặt").ok).toBe(true);
    expect(parse40("tạo phiếu thay pin Velmira Qorathen khách để lại máy công sửa 120k").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen đặt cho chị Hằng trả đủ").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen trả trước 2tr còn nợ trông coi máy cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen trả trước 2tr còn nợ gửi giữ máy cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen trả trước 2tr còn nợ bù trừ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen trả trước 2tr còn nợ xóa sổ nợ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen trả trước 2tr còn nợ muộn trả cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen trả trước 2tr còn nợ dành riêng máy cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen trả trước 2tr còn nợ giữ booking cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse40("bán Velmira Qorathen đen trả trước 2tr còn nợ nợ đằng đẵng cho chị Hằng 0901234567").ok).toBe(true);
  });
});

describe("Robot builder vòng 41 — khung phủ/vụn/vỡ/hỏng + bù đắp/tính-chuyển vào nợ/ghi danh nợ/lên-đưa nợ/ghi-lên treo, giữ nhập viền carbon/kim loại/aramid + giảm/nợ kèm khung mới gồm dáng/form/thiết kế đầu, sửa NO-GO checker V40", () => {
  const ds41: StoreDataset = {
    ...dataset,
    products: [
      P({ id: "vel41", sku: "M-VEL41", name: "Velthris Qornava 128GB đen", kind: "may_android", model: "Velthris Qornava", color: "đen", imei: "860000000141501", cost: 5600000, price: 8200000, qty: 1 }),
      P({ id: "pinvel41", sku: "PIN-VEL41", name: "Pin Velthris Qornava", kind: "pin", model: "Velthris Qornava", cost: 360000, price: 640000, qty: 3 }),
      P({ id: "bao41", sku: "PK-BAO41", name: "Bao da Qornava", model: "Qornava", cost: 140000, price: 330000, qty: 99 }),
      P({ id: "op41", sku: "PK-OP41", name: "Ốp lưng Qornava viền aramid đen", model: "Qornava", cost: 118000, price: 278000, qty: 99 }),
    ],
    orders: [], tickets: [], cash: [],
  };
  const parse41 = (cmd: string, admin = true, force?: "ticket" | "order" | "accessory" | "inventory" | "cash") =>
    parseRobotCommand(cmd, { dataset: ds41, isAdmin: admin, period: { year: 2026, month: 12 } },
      force ? { forceIntent: force } : undefined);
  it("khung phủ/vụn/vỡ/hỏng + bù đắp/tính-chuyển vào nợ/ghi danh/lên-đưa nợ/ghi-lên treo chặn không nháp mọi flow/ép loại/ADMIN-SALES/không dấu; viền carbon/kim loại/aramid + giảm/nợ kèm khung mới giữ", () => {
    for (const cmd of [
      "bán Velthris Qornava đen phủ len trả đủ",
      "bán Velthris Qornava đen phủ bìa trả đủ",
      "bán Velthris Qornava đen phủ dạ trả đủ",
      "bán Velthris Qornava đen nằm trong thùng trả đủ",
      "bán Velthris Qornava đen nằm trong hộp trả đủ",
      "bán Velthris Qornava đen gốm vụn trả đủ",
      "bán Velthris Qornava đen kính vụn trả đủ",
      "bán Velthris Qornava đen vải vụn trả đủ",
      "bán Velthris Qornava đen đá vụn trả đủ",
      "bán Velthris Qornava đen bạc vụn trả đủ",
      "bán Velthris Qornava đen hợp kim vụn trả đủ",
      "bán Velthris Qornava đen titan vụn trả đủ",
      "bán Velthris Qornava đen silicon vụn trả đủ",
      "bán Velthris Qornava đen da vụn trả đủ",
      "bán Velthris Qornava đen len vụn trả đủ",
      "bán Velthris Qornava đen bông vụn trả đủ",
      "bán Velthris Qornava đen hàng vỡ trả đủ",
      "bán Velthris Qornava đen đồ vỡ trả đủ",
      "bán Velthris Qornava đen máy hỏng trả đủ",
      "bán Velthris Qornava đen hàng hỏng trả đủ",
      "bán Velthris Qornava đen đồ hỏng trả đủ",
      "bán Velthris Qornava đen bù đắp nợ trả đủ",
      "bán Velthris Qornava đen bù đắp trả đủ",
      "bán Velthris Qornava đen tính vào nợ trả đủ",
      "bán Velthris Qornava đen chuyển vào nợ trả đủ",
      "bán Velthris Qornava đen ghi danh nợ trả đủ",
      "bán Velthris Qornava đen lên nợ trả đủ",
      "bán Velthris Qornava đen đưa nợ trả đủ",
      "bán Velthris Qornava đen ghi treo trả đủ",
      "bán Velthris Qornava đen lên treo trả đủ",
      "bán Velthris Qornava đen phủ lanh trả đủ",
      "bán Velthris Qornava đen pha lê vụn trả đủ",
      "bán Velthris Qornava đen máy vỡ trả đủ",
      "bán Velthris Qornava đen gửi tạm máy trả đủ",
      "bán Velthris Qornava đen nợ xấu trả đủ",
      "ban Velthris Qornava den phu len tra du",
      "ban Velthris Qornava den kinh vun tra du",
      "ban Velthris Qornava den hang hong tra du",
      "ban Velthris Qornava den bu dap no tra du",
      "ban Velthris Qornava den len no tra du",
      "bán bao da Qornava kính vụn trả đủ",
      "bán bao da Qornava bù đắp nợ trả đủ",
      "tạo phiếu thay pin Velthris Qornava kính vụn",
      "tạo phiếu thay pin Velthris Qornava phủ len",
      "tạo phiếu thay pin Velthris Qornava hẹn máy",
      "nhập kho 2 ốp lưng kính vụn vốn 88k giá bán 205k",
      "nhập kho 2 ốp lưng viền carbon kính vụn vốn 105k giá bán 245k",
      "ghi chi tiền điện 500k kính vụn",
      "ghi chi kính vụn tiền điện 500k",
      "ghi chi tiền điện 500k phủ len",
      "ghi chi tiền điện 500k lên nợ",
    ]) {
      const r = parse41(cmd);
      expect(r.draft, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
    }
    expect(parse41("bán Velthris Qornava đen kính vụn trả đủ", false).draft).toBeNull();
    expect(parse41("bán Velthris Qornava đen lên nợ trả đủ", false).draft).toBeNull();
    expect(parse41("Velthris Qornava đen phủ len trả đủ", true, "order").draft).toBeNull();
    expect(parse41("bao da Qornava bù đắp nợ trả đủ", true, "accessory").draft).toBeNull();
    expect(parse41("thay pin Velthris Qornava kính vụn", true, "ticket").draft).toBeNull();
    expect(parse41("2 ốp lưng kính vụn vốn 88k", true, "inventory").draft).toBeNull();
    expect(parse41("tiền điện 500k kính vụn", true, "cash").draft).toBeNull();
    expect(parse41("bán Velthris Qornava đen trả đủ tiền mặt").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen giảm 400k phủ gối trả đủ").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen giảm 400k bịt kín trả đủ").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen giảm 400k cất trong thùng trả đủ").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen giảm 400k sứ vụn trả đủ").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen giảm 400k hàng tan nát trả đủ").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen giảm 400k hàng lỗi thời trả đủ").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen giảm 400k thị trường yếu trả đủ").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen giảm 400k giá lao xuống trả đủ").ok).toBe(true);
    const dangDau = parse41("bán Velthris Qornava đen giảm 400k dáng đầu trả đủ");
    expect(dangDau.ok).toBe(true);
    expect(dangDau.draft?.type === "sale-phone" ? dangDau.draft.paid : -1).toBe(7800000);
    expect(parse41("bán Velthris Qornava đen giảm 400k form đầu trả đủ").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen giảm 400k thiết kế đầu trả đủ").ok).toBe(true);
    expect(parse41("bán ốp lưng Qornava viền aramid đen trả đủ").ok).toBe(true);
    expect(parse41("nhập kho 2 ốp lưng viền aramid đen vốn 125k giá bán 285k").ok).toBe(true);
    expect(parse41("nhập kho 2 ốp lưng viền carbon đen vốn 105k giá bán 245k").ok).toBe(true);
    expect(parse41("nhập kho 2 ốp lưng viền kim loại đen vốn 88k giá bán 205k").ok).toBe(true);
    expect(parse41("ghi thu khác bán kính vụn 120k").ok).toBe(true);
    expect(parse41("ghi chi tạm ứng lương nhân viên 2tr tiền mặt").ok).toBe(true);
    expect(parse41("tạo phiếu thay pin Velthris Qornava khách để lại máy công sửa 120k").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen trả trước 2tr còn nợ để tạm máy cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen trả trước 2tr còn nợ gửi gắm máy cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen trả trước 2tr còn nợ gộp vào nợ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen trả trước 2tr còn nợ hoàn trừ nợ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen trả trước 2tr còn nợ nợ chìm cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen trả trước 2tr còn nợ dời trả cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen trả trước 2tr còn nợ nhập vào sổ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen trả trước 2tr còn nợ lên hệ thống nợ cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen trả trước 2tr còn nợ cất slot cho chị Hằng 0901234567").ok).toBe(true);
    expect(parse41("bán Velthris Qornava đen trả trước 2tr còn nợ reserve máy cho chị Hằng 0901234567").ok).toBe(true);
  });
});
