/**
 * ap-mau2-phieu-win-1312.test.ts — Áp mẫu phiếu tiếp nhận tối (mẫu 2) vào
 * app thật, CHỈ BẢN WINDOWS (đường web), Android giữ nguyên.
 *
 * Phạm vi: source-level (như android-dashboard-mau2-1212.test.ts — repo
 * không có @testing-library/react-native). Hành vi render + số thật được
 * kiểm bằng probe Chrome trên dist mới (xem BAO-CAO-BUILDER-...).
 *
 * Đối chứng âm: mọi assert về file web mới + cổng web FAIL trên code cũ
 * (chưa có repairs-form-web.tsx, repairs.tsx chưa có cổng web); các
 * assert "native còn nguyên" FAIL nếu nhánh native bị đụng.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const APP_DIR = path.resolve(__dirname, "..");
const REPAIRS_SRC = fs.readFileSync(path.join(APP_DIR, "app/(tabs)/repairs.tsx"), "utf8");
const WEB_PATH = path.join(APP_DIR, "components/repairs-form-web.tsx");
const WEB_SRC = fs.existsSync(WEB_PATH) ? fs.readFileSync(WEB_PATH, "utf8") : "";

describe("Áp mẫu 2 tối — cổng web (Windows) trong repairs.tsx", () => {
  it("repairs.tsx: import Platform + RepairsFormWeb, cổng web cho form", () => {
    expect(REPAIRS_SRC).toContain("  Platform,");
    expect(REPAIRS_SRC).toContain('from "react-native"');
    expect(REPAIRS_SRC).toContain("RepairsFormWeb");
    expect(REPAIRS_SRC).toContain('from "@/components/repairs-form-web"');
    expect(REPAIRS_SRC).toContain('Platform.OS === "web"');
    // Modal form mở rộng trên web (demo max-w-6xl), native giữ 620.
    expect(REPAIRS_SRC).toContain("1120");
  });

  // CẬP NHẬT 13/12 (ap-mau2-phieu-android-1312): nhánh native đã thay bằng
  // RepairsFormNative theo demo Android, BỎ toggle thanh toán theo lệnh
  // anh (09:44 + 11:59 13/12) — khối assert cũ (payTab + partSourceTab)
  // đã lỗi thời, sửa theo thay đổi đã chốt chứ không phải sửa test cho qua.
  it("repairs.tsx: nhánh native mới (RepairsFormNative, không toggle thanh toán)", () => {
    expect(REPAIRS_SRC).toContain("RepairsFormNative");
    expect(REPAIRS_SRC).toContain('from "@/components/repairs-form-native"');
    // Không còn toggle trạng thái thanh toán / tab kho-ngoài kho kiểu cũ.
    expect(REPAIRS_SRC).not.toContain("4. THANH TOÁN");
    expect(REPAIRS_SRC).not.toContain("setPayTab");
    expect(REPAIRS_SRC).not.toContain("payTab === k");
    expect(REPAIRS_SRC).not.toContain("partSourceTab");
    // Đường lưu native không đổi.
    expect(REPAIRS_SRC).toContain("handleSaveTicket");
    expect(REPAIRS_SRC).toContain("handleSaveAndAddAnother");
    // Cổng web vẫn RepairsFormWeb.
    expect(REPAIRS_SRC).toContain("RepairsFormWeb");
  });
});

describe("Áp mẫu 2 tối — form web (components/repairs-form-web.tsx)", () => {
  it("tồn tại và có đủ 4 mục theo demo", () => {
    expect(fs.existsSync(WEB_PATH)).toBe(true);
    expect(WEB_SRC).toContain("Khách hàng");
    expect(WEB_SRC).toContain("Máy & tình trạng tiếp nhận");
    expect(WEB_SRC).toContain("Tổng hợp toàn phiếu");
    expect(WEB_SRC).toContain("Tổng giá trị phiếu");
    expect(WEB_SRC).toContain("Lời linh kiện");
  });

  it("thẻ máy: pill 'Chi tiết công' đúng chữ demo", () => {
    expect(WEB_SRC).toContain("Chi tiết công");
    expect(WEB_SRC).toContain("Xóa máy");
  });

  it("linh kiện: 2 cột trong kho + ngoài kho, chữ trừ tồn đúng luật live", () => {
    expect(WEB_SRC).toContain("Linh kiện trong kho");
    expect(WEB_SRC).toContain("Linh kiện ngoài kho");
    // Luật live: trừ tồn khi TRẢ máy — chữ demo "khi tạo máy" là SAI.
    expect(WEB_SRC).not.toContain('sub="Tự trừ tồn kho khi trả máy"');
    expect(WEB_SRC).not.toContain("Tự trừ tồn kho khi tạo máy");
    expect(WEB_SRC).toContain("Linh kiện ngoài kho");
    expect(WEB_SRC).toContain("Không trừ tồn kho");
  });

  it("KHÔNG có nút trạng thái thanh toán lúc tạo phiếu (anh chốt bỏ)", () => {
    expect(WEB_SRC).not.toContain("Thanh toán đủ");
    expect(WEB_SRC).not.toContain("Chưa thanh toán");
    expect(WEB_SRC).not.toContain("payTab");
    expect(WEB_SRC).not.toContain("setPayTab");
    expect(WEB_SRC).not.toContain("Trạng thái thanh toán");
  });

  it("nút thao tác đủ 3: Hủy / Lưu phiếu / Lưu & + phiếu khác", () => {
    expect(WEB_SRC).toContain("Hủy");
    expect(WEB_SRC).toContain("Lưu phiếu");
    expect(WEB_SRC).toContain("Lưu & + phiếu khác");
  });

  it("tông xanh chủ đạo app, KHÔNG dùng indigo demo #6366F1", () => {
    expect(WEB_SRC).not.toContain("#6366F1");
    expect(WEB_SRC).not.toContain("#6366f1");
    // Nhấn chính dùng colors.primary (xanh chủ đạo #1D4ED8 của app).
    expect(WEB_SRC).toContain("colors.primary");
  });

  it("1 ô ngày/máy (map 2 ô demo về 1 ô live), có hint ghi bù", () => {
    // Không có ô ngày thứ 2 của demo.
    expect(WEB_SRC).not.toContain("ticketDate");
    expect(WEB_SRC).not.toContain("Ngày tiếp nhận trên phiếu");
    // 1 ô ngày tiếp nhận + hint ngày ghi trên phiếu / ghi bù.
    expect(WEB_SRC).toContain("Ngày tiếp nhận");
    expect(WEB_SRC).not.toContain("Ngày ghi trên phiếu"); // vong 3: xoa chu phu
    expect(WEB_SRC).toContain("ghi bù");
  });

  it("KHÔNG hardcode số mẫu / linh kiện mẫu của demo", () => {
    // Số mẫu trong INVENTORY_ITEMS của demo — tuyệt đối không vào code thật.
    // (Placeholder "Màn OLED 13PM, IC nguồn" là chữ live có sẵn, không cấm.)
    for (const marker of ["265000", "320000", "750000", "900000"]) {
      expect(WEB_SRC).not.toContain(marker);
    }
    // Linh kiện lấy từ dataset thật qua hàm của parent.
    expect(WEB_SRC).toContain("warehousePartsFor");
  });

  it("dùng lại helper tổng tiền shared, không tự tính số mới", () => {
    expect(WEB_SRC).toContain("ticketMachineTotals");
    expect(WEB_SRC).toContain("ticketMachinesGrandTotals");
  });

  it("bảo hành đủ 6 mức, dùng preset của parent qua props (không tự bịa)", () => {
    expect(WEB_SRC).toContain("warrantyPresets");
    // Nhãn mức BH KHÔNG hardcode trong file web — lấy từ props của parent.
    for (const label of ["Không BH", "Test 7 ngày", "1 tháng", "3 tháng", "6 tháng", "12 tháng"]) {
      expect(WEB_SRC).not.toContain(`"${label}"`);
    }
  });
});
