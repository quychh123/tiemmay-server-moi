// CHECKER ĐỘC LẬP VÒNG 57 — probe ĐỐI KHÁNG MỚI ngoài builder 57.
// PHƯƠNG ÁN A vòng 59 (anh chốt, không phương án B/whitelist):
// 14 ca cột giá thượng/hạ nguồn lạ + 9 ca lệnh chủ thể lạ dưới đây
// sửa KỲ VỌNG theo luật 6 PROMPT.md — cột/cụm lạ unknown hỏi ánh
// xạ thủ công, chặn nhập planned=0, nút xác nhận vô hiệu, lệnh chủ
// thể lạ ok:false yêu cầu ghi rõ "nhà cung cấp <tên>", không tạo
// nháp. Đây là sửa tiêu chí nghiệm thu theo luật anh chốt, không
// hạ chuẩn giấu lỗi: kỳ vọng cũ (phân phía theo chủ thể/địa danh)
// trái luật 6 nên FAIL trên cây mapping core, kỳ vọng mới PASS +
// đối chứng ánh xạ thủ công/recognized vẫn plan đúng không đảo.
// Catalog A200/Reno 140/V200; SE2132 không trần giữ nguyên.
import { describe, expect, it } from "vitest";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { validateImportRow } from "../lib/import-validator";
import { sortLinhKienInPlace, linhKienModelRank } from "../lib/linh-kien-sort";
import { todayYmd, type Product, type StoreDataset } from "../shared/money-engine";

const P = (o: Partial<Product>): Product => ({
  id: "x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 2, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const pin = (id: string, sku: string, name: string, cost = 150000, price = 0, qty = 0) =>
  P({ id, sku, name, kind: "pin", cost, price, qty });
const products: Product[] = [
  pin("pxs", "PIN-IPXS", "XS", 200000),
  pin("pa200", "PIN-SSA200", "A200", 800000, 1250000, 1),
  pin("preno140", "PIN-OPRENO140", "Reno 140", 750000, 0, 0),
  pin("pv200", "PIN-VVV200", "V200", 720000, 1150000, 2),
  P({ id: "dayx100", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true, d: StoreDataset = ds) =>
  parseRobotCommand(cmd, { dataset: d, isAdmin: admin, period: { year: Number(todayYmd().slice(0, 4)), month: Number(todayYmd().slice(5, 7)) } }) as any;
const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

describe("checker v57: catalog series mới + SALES", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A200, vốn 800k", "PIN-SSA200"],
    ["Nhập kho 2 pin Oppo Reno 140, vốn 750k", "PIN-OPRENO140"],
    ["Nhập kho 2 pin Vivo V200, vốn 720k", "PIN-VVV200"],
  ])("%s -> %s không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset không lặng; SALES không vốn/không nhập", () => {
    const r = run("Nhập kho 2 pin Samsung Galaxy A20, vốn 800k");
    expect(r.draft?.existingProductId ? r.draft.sku : "").not.toBe("PIN-SSA200");
    const s = run("Giá pin Samsung Galaxy A200 bao nhiêu", false);
    expect(s.answer).toContain("PIN-SSA200");
    expect(s.answer).not.toContain("800.000");
    expect(run("Nhập kho 2 pin Oppo Reno 140, vốn 750k", false).ok).toBe(false);
  });
});

describe("checker v57: Excel placeholder chủ thể lân cận ngoài họ builder 57", () => {
  it.each([
    "chợ ven rạch chưa báo giá",
    "chợ bờ rạch chờ báo giá",
    "chợ đầu rạch chưa báo giá",
    "chợ xóm rạch chờ báo giá",
    "chợ ven mương chưa báo giá",
    "chợ bờ mương chờ báo giá",
    "chợ bờ ao chưa báo giá",
    "chợ xóm ao chờ báo giá",
    "riverbank market pending price",
    "creekbank store awaiting price",
    "channel market pending quotation",
    "tributary store awaiting quotation",
    "backwater market pending price",
    "oxbow store awaiting price",
    "slough market pending quotation",
    "ditch store awaiting quotation",
    "bãi phân loại chờ báo giá",
    "kho điều vận chưa báo giá",
    "bãi điều vận chờ báo giá",
    "trung tâm điều vận chưa báo giá",
    "điểm điều vận chờ báo giá",
    "trạm điều vận chưa báo giá",
    "kho luân tải chờ báo giá",
    "bãi luân tải chưa báo giá",
    "dispatch terminal pending price",
    "dispatch depot awaiting price",
    "transload terminal pending quotation",
    "transload depot awaiting quotation",
    "breakbulk terminal pending price",
    "forwarding terminal awaiting price",
    "haulage terminal pending quotation",
    "crossdock depot awaiting quotation",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ giữ giá; rác kèm số/chữ lạ đỏ plan rỗng", () => {
    const pv = buildExcelPreview([head, ["A200", "Pin", "PIN-SSA200", 2, 800000, "chợ ven rạch chưa báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(1250000);
    for (const missing of ["chợ ven rạch chưa báo giá 0901234567", "riverbank market pending price đẹp", "dispatch terminal pending 450k"]) {
      const bad = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(bad.rows[0].status, `${missing} :: ${bad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(bad, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v57: Excel cột NCC chủ thể lân cận không bỏ lặng", () => {
  it.each([
    "Chợ ven rạch",
    "Chợ bờ rạch",
    "Chợ đầu rạch",
    "Chợ xóm rạch",
    "Chợ ven mương",
    "Chợ bờ mương",
    "Chợ bờ ao",
    "Chợ xóm ao",
    "Riverbank market",
    "Creekbank store",
    "Channel market",
    "Tributary store",
    "Backwater market",
    "Oxbow store",
    "Slough market",
    "Ditch store",
    "Bãi phân loại",
    "Kho điều vận",
    "Bãi điều vận",
    "Trung tâm điều vận",
    "Điểm điều vận",
    "Trạm điều vận",
    "Kho luân tải",
    "Bãi luân tải",
    "Dispatch terminal",
    "Dispatch depot",
    "Transload terminal",
    "Transload depot",
    "Breakbulk terminal",
    "Forwarding terminal",
    "Haulage terminal",
    "Crossdock depot",
  ])("cột NCC %s mapping đối chiếu chưa lưu", (nccCol) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], products);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
});

describe("checker v57 phương án A: Excel cột giá chủ thể lạ unknown hỏi ánh xạ (luật 6)", () => {
  it.each([
    ["Dispatch terminal price", "Riverbank market price"],
    ["Transload terminal price", "Creekbank store price"],
    ["Breakbulk terminal price", "Channel market price"],
    ["Forwarding terminal price", "Tributary store price"],
    ["Haulage terminal price", "Backwater market price"],
    ["Crossdock depot price", "Oxbow store price"],
    ["Giá bãi phân loại", "Giá chợ ven rạch"],
    ["Giá kho điều vận", "Giá chợ bờ rạch"],
    ["Giá bãi điều vận", "Giá chợ đầu rạch"],
    ["Giá trung tâm điều vận", "Giá chợ xóm rạch"],
    ["Giá điểm điều vận", "Giá chợ ven mương"],
    ["Giá trạm điều vận", "Giá chợ bờ mương"],
    ["Giá kho luân tải", "Giá chợ bờ ao"],
    ["Giá bãi luân tải", "Giá chợ xóm ao"],
  ])("cột giá lạ %s / %s unknown hỏi ánh xạ, chặn planned=0, dòng đỏ không lấy giá cũ (phương án A luật 6)", (costCol, priceCol) => {
    const grid57 = [["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]];
    const pv = buildExcelPreview(grid57, products);
    expect(pv.mappingCore.state, `${costCol}/${priceCol}`).toBe("unknown");
    expect(pv.mappingCore.blocking).toBe(true);
    expect(pv.mappingCore.questions.map((q) => q.question).join(" "))
      .toMatch(/ánh xạ thủ công|trường nào/);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
    expect(pv.rows[0].checkStatus).toBe("red");
    expect(pv.rows[0].cost).toBeNull();
    expect(pv.rows[0].price).toBeNull();
    expect(pv.rows[0].errors.join(" ")).toContain("cột giá chưa nhận diện — anh ánh xạ thủ công");
    expect(pv.rows[0].info.join(" ")).not.toContain("file thiếu giá gốc");
    expect(pv.rows[0].info.join(" ")).not.toContain("file thiếu giá khách");
    expect(planExcelImport(pv, products, { updatePrice: true })).toEqual([]);
    // Đối chứng: anh ánh xạ thủ công đúng phía mới plan, không đảo.
    const after = buildExcelPreview(grid57, products, { 4: "cost", 5: "price" });
    expect(after.mappingCore.blocking).toBe(false);
    expect(planExcelImport(after, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
  });
});

describe("checker v57 phương án A: lệnh chủ thể lạ unknown + nợ/SALES chặn (luật 6)", () => {
  it.each([
    "Nhập kho 10 dây X100, lấy từ chợ ven rạch Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của chợ bờ rạch Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do chợ đầu rạch Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ riverbank market Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của creekbank store Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ dispatch terminal Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của transload terminal Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do kho điều vận Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, mua từ bãi phân loại Tuấn Anh, đầu vào 42k, bán ra 82k",
  ])("%s -> chủ thể lạ ok:false, yêu cầu nhà cung cấp <tên>, không tạo nháp (phương án A luật 6)", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(false);
    expect(r.draft).toBeNull();
    expect(r.answer + r.warnings.join(" ")).toMatch(/ánh xạ thủ công|nhà cung cấp <tên>/);
    // Đối chứng: ghi rõ nhà cung cấp + tên riêng thì recognized,
    // nháp đúng SKU/SL — không hạ chuẩn giấu lỗi.
    const ok = run("Nhập kho 10 dây X100, hàng của Tuấn Anh, đầu vào 42k, bán ra 82k");
    expect(ok.ok, ok.answer).toBe(true);
    expect(ok.draft?.sku).toBe("PK-X100");
    expect(ok.draft?.qty ?? ok.draft?.preview?.importQty).toBe(10);
  });
  it("nợ chủ thể lân cận + SALES + ý hai chặn", () => {
    expect(run("Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền chợ ven rạch Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X100, lấy từ chợ ven rạch Tuấn Anh, đầu vào 42k, bán ra 82k", false).ok).toBe(false);
    expect(run("Nhập kho 10 dây X100, lấy từ chợ ven rạch Tuấn Anh, đầu vào 42k, bán ra 82k rồi bán 1 dây X100").ok).toBe(false);
  });
});

describe("checker v57: chặn duy nhất + 3 đường cùng SKU + sort SE năm xa", () => {
  it("chặn duy nhất B; 3 đường Reno 140", () => {
    for (const row of [
      ["", "Pin", "PIN-IPXS", 2, 210000, 450000],
      ["XS", "Pin", "", 2, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", 0, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", -2, 210000, 450000],
      ["Pin 16", "Pin", "PIN-IP16", 2, "", 450000],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, row.join("/")).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 140, vốn 750k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO140", importQty: 2, cost: 750000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Chợ ven rạch"],
       ["Oppo Reno 140", "Pin", "PIN-OPRENO140", 2, 750000, "chợ ven rạch chưa báo giá", "Tuấn Anh"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 140", kind: "pin", sku: "PIN-OPRENO140", existingId: "preno140", importQty: 2, cost: 750000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO140", importQty: 2, cost: 750000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SE2132 sau 123 Pro Max trước 124; SE2112 sau 103 Pro Max trước 104", () => {
    const items = [pin("a", "PIN-IP124", "124"), pin("b", "PIN-IPSE2132", "SE 2132"), pin("c", "PIN-IP123PRM", "123 Pro Max")];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual(["PIN-IP123PRM", "PIN-IPSE2132", "PIN-IP124"]);
    const items2 = [pin("d", "PIN-IP104", "104"), pin("e", "PIN-IPSE2112", "SE 2112"), pin("f", "PIN-IP103PRM", "103 Pro Max")];
    expect(sortLinhKienInPlace(items2.slice()).map((p) => p.sku)).toEqual(["PIN-IP103PRM", "PIN-IPSE2112", "PIN-IP104"]);
    expect(linhKienModelRank(pin("g", "PIN-IPSE2132", "SE 2132"))).not.toBe(900);
  });
});
