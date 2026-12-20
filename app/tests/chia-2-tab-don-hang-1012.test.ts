/**
 * chia-2-tab-don-hang-1012.test.ts — Chia danh sách Đơn hàng thành 2 tab theo nhóm.
 *
 * Bối cảnh: màn Đơn hàng đã có bảng tổng hợp 2 nhóm (VC33) nhưng danh sách
 * bên dưới vẫn là 1 danh sách chung trộn cả 2 nhóm — video 19:23 10/12:
 * ngay dưới section nhóm 2 là thẻ DH0121 Dây X89 (nhóm 1), rồi phiếu
 * Bé Nhung xen cường lực IP 6-XR, USB-C, Sim Viettel... Anh chốt chia 2 tab.
 *
 * Kiểm:
 *  T1 tab 1 chỉ chứa dòng nhóm 1 (có DH0121 Dây X89; KHÔNG phiếu Bé Nhung,
 *     KHÔNG 5 đơn liên kết).
 *  T2 tab 2 chỉ chứa dòng nhóm 2 (có phiếu Bé Nhung; KHÔNG DH0121 / IP 6-XR /
 *     USB-C / Sim Viettel).
 *  T3 đếm chip theo tab: tab 1 Tất cả = 16, tab 2 Tất cả = 12 (GT live rev 42).
 *  T4 hồi quy: ô "Phiếu tiếp nhận" vẫn = 7 (không revert sửa 12 → 7).
 *  T5 source thật: có 2 tab testID group-tab-1/2, chỉ render section của tab
 *     đang chọn, text trống theo nhóm, không có tab thứ 3, đổi tab không
 *     reset statusFilter/tìm kiếm.
 *
 * Đối chứng âm: test import hàm thật từ orders.tsx (code cũ không export
 * filterRowsByGroup/countRowsByGroup → import fail → test FAIL) và assert
 * source chứa testID group-tab-1 (code cũ không có → FAIL).
 * Dữ liệu: dựng lại đúng GT live rev 42 (backup 16:08 + DHMX unrefund +
 * DH0121): 28 dòng sống — nhóm 1: 16 đơn (11 phụ kiện / 4 cường lực / 1 SIM),
 * nhóm 2: 12 dòng (7 dòng phiếu + 5 đơn liên kết). Tên/ref mẫu theo video,
 * không SĐT/IMEI thật.
 */
import { describe, expect, it, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import type { OrderStatus } from "../shared/money-engine";

// orders.tsx là màn React Native — mock mọi import UI/hook, chỉ giữ
// money-engine thật (hàm thuần cần kiểm nằm cùng file màn).
// Đợt v2.0: orders.tsx/cashbook.tsx chép mã bằng expo-clipboard — không mock thì chuỗi expo kéo __DEV__ vào test.
vi.mock("expo-clipboard", () => ({
  setStringAsync: vi.fn(async () => undefined),
  getStringAsync: vi.fn(async () => ""),
}));
vi.mock("react-native", () => ({
  Modal: () => null,
  Pressable: () => null,
  ScrollView: () => null,
  StyleSheet: { create: (s: unknown) => s },
  Text: () => null,
  TextInput: () => null,
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  View: () => null,
}));
vi.mock("@/components/confirm-modal", () => ({ ConfirmModal: () => null }));
vi.mock("@/components/money-input", () => ({ MoneyInput: () => null }));
vi.mock("@/components/period-bar", () => ({ ToastBanner: () => null }));
vi.mock("@/components/refresh-latest-button", () => ({ RefreshLatestButton: () => null }));
vi.mock("@/components/screen-container", () => ({ ScreenContainer: () => null }));
vi.mock("@/components/ui/icon-symbol", () => ({ IconSymbol: () => null }));
vi.mock("@/components/squircle-icon", () => ({ SquircleIcon: () => null }));
vi.mock("@/components/vietqr-modal", () => ({ VietQrModal: () => null }));
vi.mock("@/hooks/use-bank-payment-qr", () => ({ useBankPaymentQr: () => ({}) }));
vi.mock("@/hooks/use-colors", () => ({ useColors: () => ({}) }));
vi.mock("@/hooks/use-is-admin", () => ({ useIsAdmin: () => ({ isAdmin: true }) }));
vi.mock("@/lib/store-provider", () => ({ useStore: () => ({}) }));

import {
  countRowsByGroup,
  filterRowsByGroup,
  summarizeOrderGroups,
  type OrderGroupRow,
} from "../app/(tabs)/orders";

/** Một dòng hiển thị: đủ trường cho cả 3 helper thuần + ref/tên để nhận diện. */
type TestRow = OrderGroupRow & {
  ref: string;
  name: string;
  status: OrderStatus;
  isPartialRefund: boolean;
};

function mkRow(over: Partial<TestRow> & { ref: string }): TestRow {
  return {
    total: 0,
    paidTotal: 0,
    balanceDue: 0,
    group: 2,
    hasPhone: false,
    hasTicketLink: false,
    isTicketRow: false,
    kindCounts: { phu_kien: 0, cuong_luc: 0, sim: 0, dich_vu: 0 },
    name: "",
    status: "paid",
    isPartialRefund: false,
    ...over,
  };
}

/** Dataset live rev 42 (GT độc lập): 28 dòng sống, nhóm 1 = 16, nhóm 2 = 12. */
function liveRows(): TestRow[] {
  // Nhóm 1 — 16 đơn phụ kiện/cường lực/SIM/dịch vụ, tất cả đã thu đủ,
  // tổng 1.570.000đ; 11 phụ kiện / 4 cường lực / 1 SIM / 0 dịch vụ.
  // 6 ref gọi tên theo video 19:23 (DH0121, IP 6-XR, USB-C, Sim Viettel,
  // KX-02, Dây SX-27); 10 đơn còn lại là phụ kiện mẫu cho đủ số đếm.
  const g1: TestRow[] = [
    mkRow({ ref: "DH0121", name: "Dây X89", group: 1, total: 120_000, paidTotal: 120_000, kindCounts: { phu_kien: 1, cuong_luc: 0, sim: 0, dich_vu: 0 } }),
    mkRow({ ref: "DH-CL-01", name: "IP 6 - XR", group: 1, total: 80_000, paidTotal: 80_000, kindCounts: { phu_kien: 0, cuong_luc: 1, sim: 0, dich_vu: 0 } }),
    mkRow({ ref: "DH-USBC", name: "USB-C lightning", group: 1, total: 100_000, paidTotal: 100_000, kindCounts: { phu_kien: 1, cuong_luc: 0, sim: 0, dich_vu: 0 } }),
    mkRow({ ref: "DH-SIM-VT", name: "Sim Viettel", group: 1, total: 50_000, paidTotal: 50_000, kindCounts: { phu_kien: 0, cuong_luc: 0, sim: 1, dich_vu: 0 } }),
    mkRow({ ref: "DH-KX02", name: "KX-02", group: 1, total: 120_000, paidTotal: 120_000, kindCounts: { phu_kien: 1, cuong_luc: 0, sim: 0, dich_vu: 0 } }),
    mkRow({ ref: "DH-SX27", name: "Dây SX-27", group: 1, total: 100_000, paidTotal: 100_000, kindCounts: { phu_kien: 1, cuong_luc: 0, sim: 0, dich_vu: 0 } }),
    ...Array.from({ length: 10 }, (_, i) =>
      mkRow({
        ref: `DH-G1-${String(i + 1).padStart(2, "0")}`,
        name: "Phụ kiện mẫu",
        group: 1,
        total: 100_000,
        paidTotal: 100_000,
        kindCounts: {
          phu_kien: i < 7 ? 1 : 0,
          cuong_luc: i >= 7 ? 1 : 0,
          sim: 0,
          dich_vu: 0,
        },
      }),
    ),
  ];
  // Nhóm 2 — 7 dòng phiếu + 5 đơn liên kết, tổng 13.230.000đ,
  // đã thu 11.530.000đ, nợ 1.700.000đ (Ron 1.500.000đ + Bé Nhung 200.000đ).
  const ticketTotals = [1_500_000, 1_600_000, 750_000, 550_000, 1_300_000, 1_500_000, 1_700_000];
  const ticketPaids = [1_500_000, 1_600_000, 750_000, 550_000, 1_300_000, 0, 1_500_000];
  const ticketNames = ["Chị Trang 13 Pro Max", "Anh Bắc 11 Pro Max", "Bé Hà 12 Pro Max", "Cu 12 Pro Max", "Phiếu mẫu", "Ron 12 Pro Max", "Bé Nhung iPhone 12"];
  const ticketRefs = ["PH-QX3B", "PH-X7ND", "PH-M0AG", "PH-VMGC", "PH-9445", "PH-RON", "PH-NHUNG"];
  const g2tickets: TestRow[] = ticketTotals.map((total, i) =>
    mkRow({
      ref: ticketRefs[i],
      name: ticketNames[i],
      group: 2,
      total,
      paidTotal: ticketPaids[i],
      balanceDue: total - ticketPaids[i],
      isTicketRow: true,
      status: ticketPaids[i] >= total ? "paid" : "partial",
    }),
  );
  const linkedTotals = [330_000, 550_000, 1_650_000, 650_000, 1_150_000];
  const linkedNames = ["Pin Samsung A04", "Màn hình 550k", "Màn Hình 1.650k", "Màn hình JK 650k", "Màn hình GX 1.150k"];
  const g2linked: TestRow[] = linkedTotals.map((total, i) =>
    mkRow({
      ref: `DH-LK-${i + 1}`,
      name: linkedNames[i],
      group: 2,
      total,
      paidTotal: total,
      hasTicketLink: true,
      status: "paid",
    }),
  );
  return [...g1, ...g2tickets, ...g2linked];
}

describe("T1 — tab 1 chỉ chứa dòng nhóm 1", () => {
  it("16 dòng nhóm 1: có DH0121 Dây X89; KHÔNG phiếu Bé Nhung, KHÔNG 5 đơn liên kết", () => {
    const rows = liveRows();
    const tab1 = filterRowsByGroup(rows, 1);
    expect(tab1).toHaveLength(16);
    expect(tab1.every((r) => r.group === 1)).toBe(true);
    expect(tab1.map((r) => r.ref)).toContain("DH0121");
    expect(tab1.map((r) => r.name)).toContain("Dây X89");
    // Ca live video 19:23: phiếu Bé Nhung + 5 đơn liên kết (DH-LK-1..5)
    // KHÔNG được lọt sang tab 1.
    expect(tab1.map((r) => r.ref)).not.toContain("PH-NHUNG");
    expect(tab1.filter((r) => r.isTicketRow)).toHaveLength(0);
    expect(tab1.filter((r) => r.hasTicketLink)).toHaveLength(0);
    expect(tab1.map((r) => r.ref).filter((ref) => ref.startsWith("DH-LK-"))).toHaveLength(0);
  });
});

describe("T2 — tab 2 chỉ chứa dòng nhóm 2", () => {
  it("12 dòng nhóm 2: có phiếu Bé Nhung; KHÔNG DH0121 / IP 6-XR / USB-C / Sim Viettel", () => {
    const rows = liveRows();
    const tab2 = filterRowsByGroup(rows, 2);
    expect(tab2).toHaveLength(12);
    expect(tab2.every((r) => r.group === 2)).toBe(true);
    expect(tab2.map((r) => r.ref)).toContain("PH-NHUNG");
    expect(tab2.filter((r) => r.isTicketRow)).toHaveLength(7);
    expect(tab2.filter((r) => r.hasTicketLink)).toHaveLength(5);
    // Ca live video 19:23: 6 thẻ nhóm 1 xen dưới section nhóm 2 phải biến mất.
    for (const ref of ["DH0121", "DH-CL-01", "DH-USBC", "DH-SIM-VT", "DH-KX02", "DH-SX27"]) {
      expect(tab2.map((r) => r.ref)).not.toContain(ref);
    }
    expect(tab2.map((r) => r.name)).not.toContain("IP 6 - XR");
    expect(tab2.map((r) => r.name)).not.toContain("Sim Viettel");
  });
});

describe("T3 — đếm chip theo tab đang chọn", () => {
  it("tab 1 Tất cả = 16 / Đã thu đủ = 16; tab 2 Tất cả = 12 / Đã thu đủ = 10 / Còn nợ = 2", () => {
    const rows = liveRows();
    const c1 = countRowsByGroup(rows, 1);
    expect(c1).toEqual({ all: 16, paid: 16, partial: 0, partialRefund: 0, cancelled: 0, refunded: 0 });
    const c2 = countRowsByGroup(rows, 2);
    expect(c2).toEqual({ all: 12, paid: 10, partial: 2, partialRefund: 0, cancelled: 0, refunded: 0 });
    // Cộng 2 tab = đếm toàn cục cũ (28 / 26 / 2).
    expect(c1.all + c2.all).toBe(28);
    expect(c1.paid + c2.paid).toBe(26);
    expect(c1.partial + c2.partial).toBe(2);
  });

  it("chip Hoàn/Hủy cũng đếm theo tab (hủy/hoàn đủ/hoàn 1 phần)", () => {
    const rows: TestRow[] = [
      mkRow({ ref: "DH-HUY-1", group: 1, status: "cancelled" }),
      mkRow({ ref: "DH-HOAN-1", group: 1, status: "refunded" }),
      mkRow({ ref: "DH-HP-1", group: 2, status: "paid", isPartialRefund: true }),
      mkRow({ ref: "DH-HUY-2", group: 2, status: "cancelled" }),
    ];
    expect(countRowsByGroup(rows, 1)).toEqual({ all: 0, paid: 0, partial: 0, partialRefund: 0, cancelled: 1, refunded: 1 });
    expect(countRowsByGroup(rows, 2)).toEqual({ all: 1, paid: 1, partial: 0, partialRefund: 1, cancelled: 1, refunded: 0 });
  });
});

describe("T4 — hồi quy ô phiếu 12 → 7 (không revert sửa video 19:23)", () => {
  it("7 dòng phiếu + 5 đơn liên kết → ô phiếu = 7, liên kết = 5", () => {
    const rows = liveRows();
    const s = summarizeOrderGroups(rows);
    expect(s.g2.count).toBe(12);
    expect(s.g2.total).toBe(13_230_000);
    expect(s.g2.paid).toBe(11_530_000);
    expect(s.g2.debt).toBe(1_700_000);
    expect(s.g2.tickets).toBe(7);
    expect(s.g2.linkedOrders).toBe(5);
    // Tổng 2 nhóm vẫn = tổng đơn đang hiển thị.
    expect(s.g1.count).toBe(16);
    expect(s.g1.total).toBe(1_570_000);
    expect(s.totalRows).toBe(28);
    expect(s.total).toBe(14_800_000);
  });

  it("tổng hợp trên đúng tập tab đang chọn vẫn cho ô phiếu = 7", () => {
    const tab2 = filterRowsByGroup(liveRows(), 2);
    const s = summarizeOrderGroups(tab2);
    expect(s.g2.tickets).toBe(7);
    expect(s.g2.linkedOrders).toBe(5);
    expect(s.g1.count).toBe(0);
  });
});

describe("T5 — source thật của màn Đơn hàng", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "app", "(tabs)", "orders.tsx"), "utf8");
  const tabRegion = src.slice(src.indexOf("groupTabRow"), src.indexOf("groupTab === 1 ? renderGroupSummary"));

  it("có đúng 2 tab testID group-tab-1/2 với nhãn + số Tất cả từng nhóm, không tab thứ 3", () => {
    expect(src).toContain('testID={`group-tab-${g}`}');
    expect(src).toContain("Phụ kiện & dịch vụ (${n})");
    expect(src).toContain("Điện thoại & phiếu (${n})");
    expect(src).toContain("groupPillCounts.g1All");
    expect(src).toContain("groupPillCounts.g2All");
    expect(src).not.toContain("group-tab-3");
    expect(tabRegion).not.toContain("Tất cả");
  });

  it("chỉ render section của tab đang chọn (ternary groupTab === 1)", () => {
    expect(src).toContain("groupTab === 1 ? renderGroupSummary");
    // Không còn 2 lần render section nối tiếp không điều kiện như cũ.
    expect(src).not.toMatch(/\}\)\}\n\n        \{renderGroupSummary\(\{/);
  });

  it("danh sách lọc theo tab (row.group === groupTab) sau statusFilter + tìm kiếm", () => {
    expect(src).toContain(".filter((row) => row.group === groupTab)");
    // Đợt v2.0 (lọc Tháng/Tuần): số đếm chip tính trên tập dòng trong kỳ
    // đang chọn, không còn all-time như trước. 20/12 (tìm qua mọi kỳ):
    // phạm vi đó là scopeRows — query trống = trong kỳ, có query = kết
    // quả tìm kiếm mọi kỳ (orderSearchScopeRows).
    expect(src).toContain("countRowsByGroup(scopeRows, groupTab)");
    expect(src).toContain("orderSearchScopeRows(allRowVms, period, query)");
  });

  it("đổi tab không reset statusFilter / tìm kiếm (onPress chỉ setGroupTab)", () => {
    expect(tabRegion).toContain("onPress={() => setGroupTab(g)}");
    expect(tabRegion).not.toContain("setStatusFilter");
    expect(tabRegion).not.toContain("setQuery");
  });

  it("trạng thái trống theo nhóm, mặc định tab 1", () => {
    expect(src).toContain("Không có đơn hàng nào trong nhóm này khớp bộ lọc.");
    expect(src).toContain("useState<1 | 2>(1)");
  });
});
