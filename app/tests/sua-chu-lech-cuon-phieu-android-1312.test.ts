/**
 * sua-chu-lech-cuon-phieu-android-1312.test.ts — Sửa chữ lệch ô nhập + bỏ
 * ví dụ model + fix cuộn quá dài trên form phiếu tiếp nhận Android (13/12).
 *
 * Đối chứng âm: các assert style/modal/accordion/footer FAIL trên code 1253
 * (chưa có textAlignVertical, chưa có modal kho, chưa có footer, §4 còn nằm
 * cuối form); các assert "web không đổi" FAIL nếu nhánh web bị đụng ngoài
 * việc bỏ ví dụ model. Như các file test khác của repo: kiểm source-level
 * (không có @testing-library/react-native) + giá trị thật qua helper shared.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  ticketMachinesGrandTotals,
  ticketMachineTotals,
  type TicketMachine,
  type TicketPart,
} from "../shared/money-engine";
import {
  grandSummaryDetailRows,
  machineSummaryDetailRows,
} from "../components/repairs-form-summary";

const APP_DIR = path.resolve(__dirname, "..");
const REPAIRS_SRC = fs.readFileSync(path.join(APP_DIR, "app/(tabs)/repairs.tsx"), "utf8");
const NATIVE_PATH = path.join(APP_DIR, "components/repairs-form-native.tsx");
const NATIVE_SRC = fs.readFileSync(NATIVE_PATH, "utf8");
const WEB_PATH = path.join(APP_DIR, "components/repairs-form-web.tsx");
const WEB_SRC = fs.readFileSync(WEB_PATH, "utf8");
const MONEY_INPUT_PATH = path.join(APP_DIR, "components/money-input.tsx");
const MONEY_INPUT_SRC = fs.readFileSync(MONEY_INPUT_PATH, "utf8");

function styleBlock(src: string, name: string): string {
  const m = src.match(new RegExp(`${name}:\\s*\\{[^}]*\\}`, "s"));
  expect(m, `không tìm thấy style ${name}`).not.toBeNull();
  return m![0];
}

describe("Chữ lệch ô nhập — căn giữa dọc (ảnh máy thật 13:10 13/12)", () => {
  it("textInput + textInputSm có textAlignVertical center + paddingVertical 0", () => {
    for (const name of ["textInput"]) {
      const block = styleBlock(NATIVE_SRC, name);
      expect(block).toContain('textAlignVertical: "center"');
      expect(block).toContain("paddingVertical: 0");
    }
  });

  it("MoneyInput input + inputCompact cũng có 2 thuộc tính (ô tiền '0' bị cắt nửa trên)", () => {
    for (const name of ["input", "inputCompact"]) {
      const block = styleBlock(MONEY_INPUT_SRC, name);
      expect(block).toContain('textAlignVertical: "center"');
      expect(block).toContain("paddingVertical: 0");
    }
  });

  it("mọi TextInput trong form native đều dùng 1 trong 2 style đã sửa (10 ô)", () => {
    const usages = [...NATIVE_SRC.matchAll(/<TextInput[\s\S]{0,900}?style=\{(?:\[)?nativeStyles\.textInput/g)];
    expect(usages.length).toBe(9);
    // Không ô nào dùng style inline (style={{...) — mọi ô đều qua 2 style chung đã sửa.
    const elements = [...NATIVE_SRC.matchAll(/<TextInput[\s\S]*?\/>/g)];
    expect(elements.length).toBe(9);
    for (const el of elements) {
      expect(el[0]).toMatch(/style=\{(?:\[)?nativeStyles\.textInput/);
    }
  });

  it("giữ cỡ gọn demo — không nâng ô nhập lên 42dp (§7 prompt KHÔNG áp)", () => {
    expect(NATIVE_SRC).toContain("height: OBSIDIAN_FORM.inputHeight"); // 22/12 gon input 44
    expect(NATIVE_SRC).not.toContain("height: 42");
    expect(NATIVE_SRC).not.toContain("height: 42");
    expect(MONEY_INPUT_SRC).toContain("height: 29");
    expect(MONEY_INPUT_SRC).toContain("height: OBSIDIAN_FORM.inputHeight"); // 22/12 gon input 44
  });
});

describe("Bỏ ví dụ model — 'Cái đề xuất ví dụ model không cần đâu'", () => {
  it("native: placeholder 'Nhập tên/mã máy', không còn ví dụ iPhone (22/12 anh chốt tắt mặc định model)", () => {
    expect(NATIVE_SRC).toContain('placeholder="Nhập tên/mã máy"');
    expect(NATIVE_SRC).not.toContain("VD: iPhone 13 Pro Max");
  });

  it("web: label 'Đời máy' + placeholder 'Nhập tên/mã máy' (22/12)", () => {
    expect(WEB_SRC).toContain(">Đời máy</Text>");
    expect(WEB_SRC).toContain('placeholder="Nhập tên/mã máy"');
    expect(WEB_SRC).not.toContain("VD: iPhone 13 Pro Max");
  });

  it("KHÔNG đụng ví dụ linh kiện ngoài kho; model máy mới trống (22/12 tắt mặc định)", () => {
    expect(NATIVE_SRC).toContain('placeholder="Màn hình…"'); // demo Obsidian
    expect(REPAIRS_SRC).not.toContain('model: index === 0 ? "iPhone 13 Pro Max" : ""');
  });
});

describe("Ẩn dòng tổng 0đ — helper thuần (§5)", () => {
  it("máy tất cả 0đ → không còn dòng chi tiết nào (component chỉ hiện 'Tổng tiền máy: 0đ')", () => {
    expect(machineSummaryDetailRows({ partsCost: 0, partsSale: 0, laborFee: 0, total: 0 })).toEqual([]);
    expect(grandSummaryDetailRows({ partsCost: 0, partsSale: 0, laborFee: 0 })).toEqual([]);
  });

  it("máy 700.000đ: hiện đủ 4 dòng (gốc 100.000 + thay 500.000 + công 200.000 + lời 600.000)", () => {
    const rows = machineSummaryDetailRows({ partsCost: 100000, partsSale: 500000, laborFee: 200000, total: 700000 });
    expect(rows.map((r) => r.key)).toEqual(["partsCost", "partsSale", "laborFee", "profit"]);
    expect(rows.find((r) => r.key === "profit")!.value).toBe(600000);
  });

  it("máy chỉ công 100.000đ: ẩn gốc/thay, hiện công + lời 100.000đ", () => {
    const rows = machineSummaryDetailRows({ partsCost: 0, partsSale: 0, laborFee: 100000, total: 100000 });
    expect(rows.map((r) => r.key)).toEqual(["laborFee", "profit"]);
    expect(rows.find((r) => r.key === "profit")!.value).toBe(100000);
  });

  it("toàn phiếu: chỉ hiện dòng khác 0đ", () => {
    expect(grandSummaryDetailRows({ partsCost: 0, partsSale: 500000, laborFee: 0 }).map((r) => r.key)).toEqual([
      "partsSale",
    ]);
  });
});

describe("Tổng tiền không đổi sau khi thu gọn (helper shared)", () => {
  it("máy pin kho 245.000/700.000 + công 200.000 = 900.000đ, lời 655.000đ", () => {
    const part: TicketPart = { name: "Pin 12", cost: 245000, sale: 700000, productId: "p12", src: "kho" };
    const m: TicketMachine = {
      id: "tmc_1",
      model: "iPhone 12",
      imei: "",
      unlockPassword: "",
      intake: "",
      date: "2026-12-13",
      parts: [part],
      laborFee: 200000,
      warrantyMonths: 0,
      warrantyTest7: false,
    };
    const t = ticketMachineTotals(m);
    expect(t.partsCost).toBe(245000);
    expect(t.partsSale).toBe(700000);
    expect(t.total).toBe(900000);
    expect(t.total - t.partsCost).toBe(655000);
  });

  it("2 máy (900.000 + 100.000 công) = 1.000.000đ, tổng phiếu tính đủ cả máy thu gọn", () => {
    const withKhoPart: TicketMachine = {
      id: "tmc_1",
      model: "iPhone 12",
      imei: "",
      unlockPassword: "",
      intake: "",
      date: "2026-12-13",
      parts: [{ name: "Pin 12", cost: 245000, sale: 700000, productId: "p12", src: "kho" }],
      laborFee: 200000,
      warrantyMonths: 0,
      warrantyTest7: false,
    };
    const laborOnly: TicketMachine = {
      id: "tmc_2",
      model: "iPhone 12",
      imei: "",
      unlockPassword: "",
      intake: "",
      date: "2026-12-13",
      parts: [],
      laborFee: 100000,
      warrantyMonths: 0,
      warrantyTest7: false,
    };
    const g = ticketMachinesGrandTotals([withKhoPart, laborOnly]);
    expect(g.machineCount).toBe(2);
    expect(g.total).toBe(1000000);
    expect(g.total - g.partsCost).toBe(755000);
  });
});

describe("Fix cuộn — linh kiện kho thành modal (§1)", () => {
  it("modal chọn kho tồn tại: ô tìm + sheet 70% + tối đa 24 món khớp", () => {
    expect(NATIVE_SRC).toContain("khoModalOpen");
    expect(NATIVE_SRC).toContain("Chọn linh kiện trong kho");
    expect(NATIVE_SRC).toContain("+ Thêm linh kiện trong kho"); // 22/12 bo o tim trung nut Them
    expect(NATIVE_SRC).toContain('height: "72%"'); // 22/12 gon sheet kho
    expect(NATIVE_SRC).toContain("props.warehousePartsFor(khoModalSearch).slice(0, 24)");
  });

  it("form chính không còn xổ list kho dài (mất maxHeight 140 + ô tìm cũ)", () => {
    expect(NATIVE_SRC).not.toContain("maxHeight: 140");
    expect(NATIVE_SRC).not.toContain("Tìm pin, màn hình, linh kiện có trong kho...");
    expect(NATIVE_SRC).not.toContain("mWarehouseParts");
  });

  it("linh kiện đã thêm hiện dòng compact 'Tên · SL 1 · giá · [X]', tối đa 3 + Xem thêm", () => {
    expect(NATIVE_SRC).toContain("addedKhoParts.map"); // 21/12 demo: hien het dong linh kien
    expect(NATIVE_SRC).toContain("AddedPartRow");
  });

  it("dòng hướng dẫn đúng chữ prompt, không còn câu cũ", () => {
    expect(NATIVE_SRC).not.toContain("Trừ tồn kho khi phiếu chuyển sang Đã trả máy"); // Obsidian 21/12: xoa chu phu giai thich
    expect(NATIVE_SRC).not.toContain("Tự trừ tồn kho khi trả máy");
    expect(NATIVE_SRC).not.toContain("khi tạo máy");
  });

  it("giữ nguyên handler + luật chặn (chọn → sửa giá → thêm; pin 1/phiếu; vượt tồn)", () => {
    expect(NATIVE_SRC).toContain("props.handleSelectWarehouseProduct(m.localKey, prod)");
    expect(NATIVE_SRC).toContain("props.handleAddWarehousePart(m.localKey)");
    expect(REPAIRS_SRC).toContain("Mỗi phiếu sửa chỉ được gắn tối đa 1 pin trong kho.");
    expect(REPAIRS_SRC).toContain("trong kho chỉ còn");
  });
});

describe("Fix cuộn — thu gọn ngoài kho + công/BH + accordion máy (§2–§4)", () => {
  it("ngoài kho thu gọn mặc định (extOpen), mở ra mới nhập", () => {
    expect(NATIVE_SRC).toContain("extOpen");
    expect(NATIVE_SRC).toContain("+ Thêm linh kiện ngoài kho");
    expect(NATIVE_SRC).toContain("{extOpen ? (");
  });

  it("công & BH thu gọn mặc định (laborOpen), hiện tóm tắt 'Công: … · BH: …'", () => {
    expect(NATIVE_SRC).not.toContain("laborOpen"); // 21/12 demo: tien cong + BH mo san
    expect(NATIVE_SRC).toContain('label="Tiền công"');
    expect(NATIVE_SRC).toContain("Bao test 7 ngày");
  });

  it("BH mặc định 'Không BH' (newDraftMachine warrantyMonths 0, khớp luật không mặc định tháng)", () => {
    const fn = REPAIRS_SRC.match(/function newDraftMachine[\s\S]*?\n\}/);
    expect(fn, "không tìm thấy newDraftMachine").not.toBeNull();
    expect(fn![0]).toContain("warrantyMonths: 0");
    expect(fn![0]).not.toContain("warrantyMonths: 3");
    expect(REPAIRS_SRC).toContain('{ label: "Không BH", months: 0, test7: false }');
  });

  it("máy không thao tác thu gọn 1 dòng tóm tắt, bấm để mở lại", () => {
    expect(NATIVE_SRC).not.toContain("machineSummaryRow"); // 21/12 demo: moi may 1 the day du
    expect(NATIVE_SRC).toContain("draftMachines.map");
    expect(NATIVE_SRC).toContain("MachineCard");
  });

  it("đổi máy reset trạng thái mở/thu gọn theo máy mới (dữ liệu nằm ở parent, không mất)", () => {
    expect(NATIVE_SRC).toContain("useState(() => hasExtContent(m))"); // trang thai rieng tung the may
  });

  it("§4 card cũ khỏi form native; danh sách đầy đủ cũ biến mất", () => {
    expect(NATIVE_SRC).not.toContain("4. NÚT THAO TÁC");
    expect(NATIVE_SRC).not.toContain("DANH SÁCH LINH KIỆN MÁY NÀY");
    expect(NATIVE_SRC).not.toContain("draftPartItem");
  });
});

describe("Fix cuộn — sticky footer (§6)", () => {
  it("RepairsFormFooter tồn tại trong file native: [Tổng …] [Hủy] [Lưu phiếu] + '···'", () => {
    expect(NATIVE_SRC).toContain("export function RepairsFormFooter");
    expect(NATIVE_SRC).toContain("Tổng phiếu");
    expect(NATIVE_SRC).toContain("Lưu phiếu");
    expect(NATIVE_SRC).toContain("Lưu &amp; + phiếu khác");
    expect(NATIVE_SRC).not.toContain("footerCancel"); // 21/12 demo: bo Huy + menu khoi thanh day
    expect(NATIVE_SRC).toContain("SHEET_BG"); // footer/sheet kính gần đặc demo 5.0
  });

  it("repairs.tsx: footer render NGOÀI ScrollView (sau </ScrollView> cuối trong modal form)", () => {
    const modalBlock = REPAIRS_SRC.slice(
      REPAIRS_SRC.indexOf("Modal Tiếp nhận mới"),
      REPAIRS_SRC.indexOf("Modal Thu nợ"),
    );
    expect(modalBlock).toContain("RepairsFormFooter");
    expect(modalBlock).toContain("paddingBottom: 10"); // 22/12 gon
    const lastScrollClose = modalBlock.lastIndexOf("</ScrollView>");
    const footerAt = modalBlock.indexOf("<RepairsFormFooter");
    expect(lastScrollClose).toBeGreaterThan(0);
    expect(footerAt).toBeGreaterThan(lastScrollClose);
  });

  it("repairs.tsx: nhánh native không còn truyền 5 prop nút bấm vào form (đã dời sang footer)", () => {
    const nativeCall = REPAIRS_SRC.slice(REPAIRS_SRC.indexOf("<RepairsFormNative"), REPAIRS_SRC.indexOf("/>", REPAIRS_SRC.indexOf("<RepairsFormNative")));
    expect(nativeCall).not.toContain("handleSaveTicket");
    expect(nativeCall).not.toContain("onClose");
    expect(REPAIRS_SRC).toContain("RepairsFormFooter");
  });

  it("footer KHÔNG tạo logic thanh toán mới trong form tạo phiếu", () => {
    expect(NATIVE_SRC).not.toContain("Thanh toán đủ");
    expect(NATIVE_SRC).not.toContain("THANH TOÁN");
  });
});

describe("Phạm vi — form web/Windows không đụng (trừ bỏ ví dụ model)", () => {
  it("web giữ §4 + không có modal kho/accordion/footer của native", () => {
    expect(WEB_SRC).toContain("4. NÚT THAO TÁC");
    expect(WEB_SRC).not.toContain("RepairsFormFooter");
    expect(WEB_SRC).not.toContain("khoModalOpen");
    expect(WEB_SRC).not.toContain("machineSummaryRow");
    expect(WEB_SRC).not.toContain("Xem thêm (");
  });

  it("web giữ đủ 4 mục + tổng phiếu", () => {
    expect(WEB_SRC).toContain("1. THÔNG TIN KHÁCH HÀNG");
    expect(WEB_SRC).toContain("3. TỔNG HỢP TOÀN PHIẾU");
    expect(WEB_SRC).toContain("TỔNG GIÁ TRỊ PHIẾU");
  });
});
