/**
 * ap-mau2-phieu-android-1312.test.ts — Áp demo phiếu tiếp nhận Android
 * (light compact v2) vào app thật, CHỈ BẢN ANDROID (native), đổi tông tối
 * mẫu 2. Web/Windows giữ nguyên form 1028.
 *
 * Phạm vi: giá trị thật qua helper shared + source-level (repo không có
 * @testing-library/react-native). Hành vi render native + số thật được
 * kiểm bằng probe Chrome (chỉ phần web không đổi) + máy thật của anh sau
 * khi đăng (ghi trong báo cáo builder).
 *
 * Đối chứng âm: mọi assert về file native mới + cổng native FAIL trên code
 * cũ (chưa có repairs-form-native.tsx, repairs.tsx còn form cũ + toggle
 * thanh toán); các assert "web còn nguyên" FAIL nếu nhánh web bị đụng.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  normalizeTicketMachine,
  ticketMachinesGrandTotals,
  ticketMachineTotals,
  validateIntakeDate,
  type TicketMachine,
  type TicketPart,
} from "../shared/money-engine";

const APP_DIR = path.resolve(__dirname, "..");
const REPAIRS_SRC = fs.readFileSync(path.join(APP_DIR, "app/(tabs)/repairs.tsx"), "utf8");
const NATIVE_PATH = path.join(APP_DIR, "components/repairs-form-native.tsx");
const NATIVE_SRC = fs.existsSync(NATIVE_PATH) ? fs.readFileSync(NATIVE_PATH, "utf8") : "";
const WEB_PATH = path.join(APP_DIR, "components/repairs-form-web.tsx");
const WEB_SRC = fs.readFileSync(WEB_PATH, "utf8");
const ROUTERS_SRC = fs.readFileSync(path.join(APP_DIR, "server/routers.ts"), "utf8");
const SHARED_ENGINE_SRC = fs.readFileSync(path.join(APP_DIR, "shared/money-engine.ts"), "utf8");
const SERVER_ENGINE_SRC = fs.readFileSync(path.join(APP_DIR, "server/money-engine.ts"), "utf8");
const MONEY_INPUT_SRC = fs.readFileSync(path.join(APP_DIR, "components/money-input.tsx"), "utf8");

// Kịch bản như probe Windows (đã kiểm số thật 700.000/100.000/800.000):
// máy 1 = linh kiện ngoài kho gốc 100.000/thay 500.000 + công 200.000;
// máy 2 = iPhone 12, chỉ công 100.000.
function machine1(): TicketMachine {
  const part: TicketPart = { name: "Màn test", cost: 100000, sale: 500000, productId: null, src: "ngoai" };
  return {
    id: "tmc_1",
    model: "iPhone 13 Pro Max",
    imei: "",
    unlockPassword: "",
    intake: "Vỡ màn",
    date: "2026-12-13",
    parts: [part],
    laborFee: 200000,
    warrantyMonths: 3,
    warrantyTest7: false,
  };
}

function machine2(): TicketMachine {
  return {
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
}

describe("Tổng tiền phiếu nhiều máy — giá trị thật (helper shared)", () => {
  it("máy 1 = 700.000đ (ngoài kho 500.000 + công 200.000), lời 600.000đ", () => {
    const t = ticketMachineTotals(machine1());
    expect(t.partsCost).toBe(100000);
    expect(t.partsSale).toBe(500000);
    expect(t.laborFee).toBe(200000);
    expect(t.total).toBe(700000);
    expect(t.total - t.partsCost).toBe(600000);
  });

  it("máy 2 = 100.000đ (chỉ tiền công)", () => {
    const t = ticketMachineTotals(machine2());
    expect(t.partsCost).toBe(0);
    expect(t.partsSale).toBe(0);
    expect(t.total).toBe(100000);
  });

  it("toàn phiếu = 800.000đ, lời dự kiến 700.000đ, 2 máy", () => {
    const g = ticketMachinesGrandTotals([machine1(), machine2()]);
    expect(g.machineCount).toBe(2);
    expect(g.partsCost).toBe(100000);
    expect(g.partsSale).toBe(500000);
    expect(g.laborFee).toBe(300000);
    expect(g.total).toBe(800000);
    expect(g.total - g.partsCost).toBe(700000);
  });
});

describe("Ngày tiếp nhận trên phiếu (slipDate) — lưu theo từng máy", () => {
  it("normalizeTicketMachine giữ slipDate hợp lệ, giữ nguyên ngày tiếp nhận", () => {
    const m = normalizeTicketMachine(
      {
        model: "iPhone 13",
        date: "2026-12-12",
        slipDate: "2026-12-10",
        parts: [],
        laborFee: 0,
        warrantyMonths: 0,
        warrantyTest7: false,
      },
      "tmc_x",
    );
    expect(m).not.toBeNull();
    expect(m!.date).toBe("2026-12-12");
    expect(m!.slipDate).toBe("2026-12-10");
  });

  it("slipDate sai định dạng thì bỏ (không crash, không lưu rác)", () => {
    const m = normalizeTicketMachine(
      { model: "iPhone 13", date: "2026-12-12", slipDate: "10/12/2026", parts: [] },
      "tmc_x",
    );
    expect(m).not.toBeNull();
    expect(m!.slipDate).toBeUndefined();
    expect(m!.date).toBe("2026-12-12");
  });

  it("thiếu slipDate (phiếu cũ) → undefined, dữ liệu cũ không vỡ", () => {
    const m = normalizeTicketMachine(
      { model: "iPhone 13", date: "2026-12-12", parts: [] },
      "tmc_x",
    );
    expect(m).not.toBeNull();
    expect(m!.slipDate).toBeUndefined();
  });

  it("slipDate tương lai bị chặn (cùng luật ngày tiếp nhận)", () => {
    expect(validateIntakeDate("2026-12-14", "2026-12-13")).toContain("tương lai");
    expect(validateIntakeDate("2026-12-10", "2026-12-13")).toBeNull();
  });
});

describe("Áp mẫu 2 tối — form native mới (components/repairs-form-native.tsx)", () => {
  it("tồn tại và có đủ 3 mục + footer (13/12: §4 dời ra footer cố định đáy màn hình)", () => {
    expect(fs.existsSync(NATIVE_PATH)).toBe(true);
    expect(NATIVE_SRC).toContain("1. KHÁCH HÀNG");
    expect(NATIVE_SRC).toContain("THÔNG TIN MÁY & TÌNH TRẠNG TIẾP NHẬN");
    expect(NATIVE_SRC).toContain("Tổng dự kiến ("); // dọn sót cũ 14/12: mục 3 gọn như demo
    expect(NATIVE_SRC).toContain("Tổng dự kiến:");
    expect(NATIVE_SRC).toContain("Lời dự kiến:"); // dọn sót cũ 14/12
    // §4 không còn nằm cuối form — nút Hủy/Lưu ở RepairsFormFooter (ngoài ScrollView).
    expect(NATIVE_SRC).not.toContain("4. NÚT THAO TÁC");
    expect(NATIVE_SRC).toContain("RepairsFormFooter");
    expect(NATIVE_SRC).toContain("Lưu phiếu");
  });

  it("ô 'Ngày tiếp nhận trên phiếu' có mặt + pill 'Chi tiết công'", () => {
    expect(NATIVE_SRC).toContain("Ngày trên phiếu"); // dọn sót cũ 14/12: nhãn rút gọn
    expect(NATIVE_SRC).toContain("slipDate");
    expect(NATIVE_SRC).toContain("TIỀN CÔNG & BẢO HÀNH");
    expect(NATIVE_SRC).toContain("Xóa");
  });

  it("KHÔNG còn nút trạng thái thanh toán trong form (anh chốt 09:44 + 11:59 13/12)", () => {
    expect(NATIVE_SRC).not.toContain("Thanh toán đủ");
    expect(NATIVE_SRC).not.toContain("Chưa thanh toán");
    expect(NATIVE_SRC).not.toContain("payTab");
    expect(NATIVE_SRC).not.toContain("THANH TOÁN");
  });

  it("tông tối mẫu 2: không còn xanh/indigo demo, kích thước gọn như demo", () => {
    expect(NATIVE_SRC).not.toContain("#2563eb");
    expect(NATIVE_SRC).not.toContain("#4f46e5");
    expect(NATIVE_SRC).not.toContain("#6366f1");
    expect(NATIVE_SRC).not.toContain("#6366F1");
    // Input gọn 29px như demo (không phải 42px của form cũ).
    expect(NATIVE_SRC).toContain("height: 48"); // input demo 5.0
    // Không hardcode số mẫu demo.
    expect(NATIVE_SRC).not.toContain("STOCK_ITEMS");
  });

  it("linh kiện kho + ngoài kho hiện cùng lúc, trừ tồn khi trả máy (13/12: kho thành modal)", () => {
    expect(NATIVE_SRC).toContain("Linh kiện trong kho"); // dọn sót cũ 14/12: bỏ trùng Máy #n
    expect(NATIVE_SRC).toContain("Linh kiện ngoài kho");
    expect(NATIVE_SRC).not.toContain("Trừ tồn kho khi phiếu chuyển sang Đã trả máy"); // Obsidian 21/12: xoa chu phu giai thich
    expect(NATIVE_SRC).toContain("warehousePartsFor");
    // 2 nút thêm máy như demo (không phải 1 nút như form web).
    expect(NATIVE_SRC).toContain("+ Thêm máy khác");
    expect(NATIVE_SRC).toContain("Máy #");
    // Tab chuyển máy.
    expect(NATIVE_SRC).toContain("activeMachineIdx");
  });

  it("tổng từng máy + toàn phiếu tính bằng helper shared, không tự tính", () => {
    expect(NATIVE_SRC).toContain("ticketMachineTotals");
    expect(NATIVE_SRC).toContain("ticketMachinesGrandTotals");
    expect(NATIVE_SRC).toContain("TỔNG TIỀN MÁY NÀY");
  });
});

describe("Áp mẫu 2 tối — cổng native trong repairs.tsx", () => {
  it("repairs.tsx: import + render RepairsFormNative ở nhánh native, web vẫn RepairsFormWeb", () => {
    expect(REPAIRS_SRC).toContain("RepairsFormNative");
    expect(REPAIRS_SRC).toContain('from "@/components/repairs-form-native"');
    expect(REPAIRS_SRC).toContain("RepairsFormWeb");
    expect(REPAIRS_SRC).toContain('Platform.OS === "web"');
    // 13/12 fix cuộn §6: nhánh native tách khỏi web để footer ngoài ScrollView.
    expect(REPAIRS_SRC).toContain("maxWidth: 1120");
    expect(REPAIRS_SRC).toContain("maxWidth: 620");
    expect(REPAIRS_SRC).toContain("RepairsFormFooter");
  });

  it("repairs.tsx: đã xóa hẳn toggle thanh toán + code chết của form cũ", () => {
    expect(REPAIRS_SRC).not.toContain("payTab");
    expect(REPAIRS_SRC).not.toContain("4. THANH TOÁN");
    expect(REPAIRS_SRC).not.toContain("draftSummary");
    expect(REPAIRS_SRC).not.toContain("partSourceTab");
    // formScrollRef GIỮ LẠI: cuộn tới máy mới của form web (stacked cards).
    expect(REPAIRS_SRC).not.toContain("inferTicketPaymentTab");
  });

  it("repairs.tsx: DraftMachine có slipDate, lưu gửi slipDate theo máy", () => {
    expect(REPAIRS_SRC).toContain("slipDate");
    expect(REPAIRS_SRC).toContain("slipDate:");
  });

  it("web không đổi: RepairsFormWeb vẫn đủ 4 mục + không nút thanh toán", () => {
    expect(WEB_SRC).toContain("1. THÔNG TIN KHÁCH HÀNG");
    expect(WEB_SRC).toContain("4. NÚT THAO TÁC");
    expect(WEB_SRC).not.toContain("Thanh toán đủ");
    expect(WEB_SRC).not.toContain("Chưa thanh toán");
  });
});

describe("slipDate đi qua server + MoneyInput compact", () => {
  it("server ticketMachineSchema nhận slipDate (không thì zod strip mất)", () => {
    expect(ROUTERS_SRC).toContain("slipDate");
  });

  it("2 bản money-engine (shared + server) giống hệt nhau sau khi sửa", () => {
    expect(SHARED_ENGINE_SRC).toBe(SERVER_ENGINE_SRC);
  });

  it("MoneyInput có prop compact cho form gọn (mặc định không đổi)", () => {
    expect(MONEY_INPUT_SRC).toContain("compact");
  });
});
