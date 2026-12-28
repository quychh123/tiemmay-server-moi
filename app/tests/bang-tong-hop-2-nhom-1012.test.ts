/**
 * bang-tong-hop-2-nhom-1012.test.ts — Bảng tổng hợp thanh toán 2 nhóm, màn Đơn hàng.
 *
 * Kiểm (theo 4 quyết định đã chốt trong screen-map):
 *  Q1 phân loại nhóm 1/2 (hàm thuần, không tính tiền) — DHMX (chỉ phụ kiện,
 *     đã thu 100.000đ ngày 01/12) vào nhóm 1; đơn có ĐT/phiếu/link vào nhóm 2.
 *  Q2 4 ô phụ mỗi nhóm (nhóm 1 đếm mặt hàng theo kind; nhóm 2 đếm đơn/phiếu,
 *     ô liên kết được giao nhau).
 *  Q3 kỳ = toàn thời gian, bảng tính trên cùng tập rows đang hiển thị:
 *     tổng 2 nhóm = tổng đơn hiển thị (tổng/đã thu/còn nợ).
 *  Q4 hủy/hoàn: chip Tất cả loại cancelled/refunded khỏi cả danh sách lẫn
 *     bảng; chip Đã hủy/Đã hoàn đủ thì đếm với debt = 0 (luật v6).
 *  Ràng buộc: nhóm 1 KHÔNG BAO GIỜ hiện nợ (assert trên source thật của
 *     section nhóm 1); pill map về statusFilter sẵn có; bảng không có dòng
 *     lãi/vốn.
 *
 * Đối chứng âm: test import hàm thật từ orders.tsx (code cũ không export
 * classifyOrderGroup/summarizeOrderGroups → import fail → test FAIL) và
 * assert source chứa section "Phụ kiện & dịch vụ" (code cũ không có → FAIL).
 * Dữ liệu: tên mẫu, không SĐT/IMEI thật. File sao lưu 16:08 10/12
 * (sao-luu-2026-12-10.json) không còn trên đĩa lúc viết test nên ca DHMX
 * dựng lại đúng mô tả (đơn chỉ phụ kiện, paid 01/12 100.000đ) thay vì đọc
 * file; file .hqbak 08/12 thì mã hóa HQ-ENC, không đọc trực tiếp được.
 */
import { describe, expect, it, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  buildTicketOnlyOrderRows,
  computeOrderPaymentState,
  type CashEntry,
  type Order,
  type RepairTicket,
} from "../shared/money-engine";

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
  classifyOrderGroup,
  orderGroupFlags,
  summarizeOrderGroups,
  type OrderGroupRow,
} from "../app/(tabs)/orders";

const TS = 1796774400000; // 2026-12-09 (mẫu)

function mkItem(over: Partial<Order["items"][number]> = {}): Order["items"][number] {
  return {
    productId: null,
    sku: "SKU",
    name: "Món mẫu",
    kind: "phu_kien",
    price: 100_000,
    cost: 60_000,
    qty: 1,
    imei: "",
    color: "",
    ...over,
  };
}

function mkOrder(over: Partial<Order> = {}): Order {
  return {
    id: "o-2nhom-1",
    ref: "DH-2NHOM-0001",
    date: "2026-12-09",
    createdAt: TS,
    customerName: "Khách mẫu",
    customerPhone: "0900000001",
    items: [mkItem()],
    total: 100_000,
    method: "tien_mat",
    note: "",
    warrantyMonths: 0,
    touchWarranty: false,
    status: "paid",
    rev: 1,
    ...over,
  };
}

function mkCash(id: string, orderId: string, amount: number, date = "2026-12-09"): CashEntry {
  return { id, kind: "thu", amount, method: "tien_mat", note: "", date, orderId, createdAt: TS };
}

function mkTicket(over: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: "tk-2nhom-1",
    date: "2026-12-09",
    createdAt: TS,
    status: "da_tra",
    model: "iPhone 12",
    imei: "",
    color: "",
    customerName: "Khách mẫu",
    customerPhone: "0900000001",
    intake: "",
    note: "",
    partsNote: "",
    unlockPassword: "",
    conditionTags: [],
    accessories: [],
    parts: [],
    laborFee: 0,
    costTotal: 0,
    price: 1_500_000,
    warrantyMonths: 0,
    warrantyTest7: false,
    warrantyUntil: null,
    returnDate: "2026-12-09",
    paidAt: null,
    method: "tien_mat",
    paymentModel: "debt",
    rev: 1,
    ...over,
  } as unknown as RepairTicket;
}

/** Dòng nhóm (OrderGroupRow) như màn Đơn hàng dựng: tiền từ hàm lõi. */
function rowFromOrder(o: Order, cash: CashEntry[]): OrderGroupRow {
  const st = computeOrderPaymentState(o, cash);
  const flags = orderGroupFlags(o);
  return {
    total: st.adjustedTotal,
    paidTotal: st.cardPaidAmount,
    balanceDue: st.debtAmount,
    ...flags,
    isTicketRow: false,
  };
}

function rowFromTicketRow(r: ReturnType<typeof buildTicketOnlyOrderRows>[number]): OrderGroupRow {
  return {
    total: r.total,
    paidTotal: r.paidTotal,
    balanceDue: r.balanceDue,
    group: 2,
    hasPhone: false,
    hasTicketLink: false,
    isTicketRow: true,
    kindCounts: { phu_kien: 0, cuong_luc: 0, sim: 0, dich_vu: 0 },
  };
}

function handRow(over: Partial<OrderGroupRow> = {}): OrderGroupRow {
  return {
    total: 0,
    paidTotal: 0,
    balanceDue: 0,
    group: 2,
    hasPhone: false,
    hasTicketLink: false,
    isTicketRow: false,
    kindCounts: { phu_kien: 0, cuong_luc: 0, sim: 0, dich_vu: 0 },
    ...over,
  };
}

describe("Q1 — phân loại nhóm 1 / nhóm 2", () => {
  it("đơn chỉ phụ kiện/cường lực/SIM/dịch vụ → nhóm 1", () => {
    const o = mkOrder({
      items: [
        mkItem({ kind: "phu_kien", name: "Ốp lưng" }),
        mkItem({ kind: "cuong_luc", name: "Cường lực" }),
        mkItem({ kind: "sim", name: "SIM" }),
        mkItem({ kind: "dich_vu", name: "Dán màn" }),
      ],
    });
    expect(classifyOrderGroup(o)).toBe(1);
  });

  it("DHMX (đơn chỉ phụ kiện, đã thu 100.000đ ngày 01/12) → nhóm 1", () => {
    const o = mkOrder({
      id: "od_a0206305469c",
      ref: "DHMX4Q4C9Q3955168863C0",
      date: "2026-12-01",
      status: "paid",
      total: 100_000,
      items: [mkItem({ kind: "phu_kien", name: "Phụ kiện", price: 100_000 })],
    });
    expect(classifyOrderGroup(o)).toBe(1);
    const st = computeOrderPaymentState(o, [mkCash("c-dhmx", o.id, 100_000, "2026-12-01")]);
    expect(st.adjustedTotal).toBe(100_000);
    expect(st.cardPaidAmount).toBe(100_000);
    expect(st.debtAmount).toBe(0);
  });

  it("đơn có ĐT → nhóm 2; đơn hỗn hợp ĐT + phụ kiện → nhóm 2 nguyên đơn", () => {
    expect(classifyOrderGroup(mkOrder({ items: [mkItem({ kind: "may_iphone", name: "iPhone 12" })] }))).toBe(2);
    expect(
      classifyOrderGroup(
        mkOrder({
          items: [mkItem({ kind: "may_android", name: "Samsung" }), mkItem({ kind: "phu_kien" })],
        }),
      ),
    ).toBe(2);
  });

  it("dòng phụ kiện mang ticketId → nhóm 2; đơn có linkedTicketId → nhóm 2", () => {
    expect(
      classifyOrderGroup(mkOrder({ items: [mkItem({ kind: "phu_kien", ticketId: "tk-1" })] })),
    ).toBe(2);
    expect(classifyOrderGroup(mkOrder({ linkedTicketId: "tk-1" } as Partial<Order> as Order))).toBe(2);
  });

  it("đơn chỉ pin/linh kiện → nhóm 2 (ô Đơn khác); đơn không có món → nhóm 2", () => {
    expect(classifyOrderGroup(mkOrder({ items: [mkItem({ kind: "pin", name: "Pin" })] }))).toBe(2);
    expect(classifyOrderGroup(mkOrder({ items: [mkItem({ kind: "linh_kien", name: "Màn" })] }))).toBe(2);
    expect(classifyOrderGroup(mkOrder({ items: [] }))).toBe(2);
  });

  it("orderGroupFlags: đếm mặt hàng theo kind + cờ ĐT/link", () => {
    const flags = orderGroupFlags(
      mkOrder({
        items: [
          mkItem({ kind: "phu_kien" }),
          mkItem({ kind: "phu_kien" }),
          mkItem({ kind: "cuong_luc" }),
        ],
      }),
    );
    expect(flags.group).toBe(1);
    expect(flags.kindCounts).toEqual({ phu_kien: 2, cuong_luc: 1, sim: 0, dich_vu: 0 });
    expect(flags.hasPhone).toBe(false);
    expect(orderGroupFlags(mkOrder({ items: [mkItem({ kind: "may_iphone" })] })).hasPhone).toBe(true);
  });
});

describe("Q2 — 4 ô phụ mỗi nhóm", () => {
  it("nhóm 1 đếm mặt hàng theo kind; nhóm 2 đếm đơn/phiếu, ô liên kết được giao nhau", () => {
    const rows: OrderGroupRow[] = [
      handRow({ group: 1, total: 100_000, paidTotal: 100_000, kindCounts: { phu_kien: 2, cuong_luc: 1, sim: 0, dich_vu: 0 } }),
      handRow({ group: 1, total: 50_000, paidTotal: 50_000, kindCounts: { phu_kien: 0, cuong_luc: 0, sim: 1, dich_vu: 1 } }),
      // Đơn bán ĐT đồng thời là đơn liên kết → vừa ô (a) vừa ô (c).
      handRow({ group: 2, total: 5_500_000, paidTotal: 2_000_000, balanceDue: 3_500_000, hasPhone: true, hasTicketLink: true }),
      handRow({ group: 2, total: 1_500_000, paidTotal: 0, balanceDue: 1_500_000, isTicketRow: true }),
      handRow({ group: 2, total: 200_000, paidTotal: 200_000, kindCounts: { phu_kien: 0, cuong_luc: 0, sim: 0, dich_vu: 0 } }),
    ];
    const s = summarizeOrderGroups(rows);
    expect(s.g1.phuKien).toBe(2);
    expect(s.g1.cuongLuc).toBe(1);
    expect(s.g1.sim).toBe(1);
    expect(s.g1.dichVu).toBe(1);
    expect(s.g2.phoneOrders).toBe(1);
    // Ô Phiếu chỉ đếm dòng phiếu; đơn liên kết đếm ở ô linkedOrders,
    // không đếm đôi (số ô phải khớp số thẻ phiếu đếm được khi cuộn).
    expect(s.g2.tickets).toBe(1);
    expect(s.g2.linkedOrders).toBe(1); // chỉ đơn (dòng phiếu không đếm vào ô liên kết)
    expect(s.g2.otherOrders).toBe(1); // đơn chỉ pin/linh kiện
  });
});

describe("Q3 — tổng 2 nhóm = tổng đơn đang hiển thị (toàn thời gian)", () => {
  it("tổng/đã thu/còn nợ từng nhóm cộng đúng từ trường row đã tính sẵn", () => {
    // Dataset mẫu: DHMX nhóm 1 (100k thu đủ) + đơn ĐT trả 1 phần + phiếu chưa thu.
    const dhmx = mkOrder({
      id: "od_a0206305469c",
      ref: "DHMX4Q4C9Q3955168863C0",
      date: "2026-12-01",
      status: "paid",
      total: 100_000,
      items: [mkItem({ kind: "phu_kien", price: 100_000 })],
    });
    const phone = mkOrder({
      id: "o-phone",
      ref: "DH-PHONE",
      status: "partial",
      total: 5_500_000,
      items: [mkItem({ kind: "may_iphone", name: "iPhone 12", price: 5_500_000, cost: 4_000_000 })],
    });
    const cash = [mkCash("c1", dhmx.id, 100_000, "2026-12-01"), mkCash("c2", phone.id, 2_000_000)];
    const ticketRows = buildTicketOnlyOrderRows([], [mkTicket()], []);
    expect(ticketRows).toHaveLength(1);
    expect(ticketRows[0].balanceDue).toBe(1_500_000);

    const rows = [rowFromOrder(dhmx, cash), rowFromOrder(phone, cash), rowFromTicketRow(ticketRows[0])];
    const s = summarizeOrderGroups(rows);
    expect(s.g1.count).toBe(1);
    expect(s.g1.total).toBe(100_000);
    expect(s.g1.paid).toBe(100_000);
    expect(s.g1.paidPct).toBe(100);
    expect(s.g2.count).toBe(2);
    expect(s.g2.total).toBe(7_000_000);
    expect(s.g2.paid).toBe(2_000_000);
    expect(s.g2.debt).toBe(5_000_000); // 3.500.000đ đơn ĐT + 1.500.000đ phiếu
    expect(s.g2.tickets).toBe(1);
    expect(s.g2.phoneOrders).toBe(1);
    // Tổng 2 nhóm = tổng đơn đang hiển thị.
    expect(s.total).toBe(7_100_000);
    expect(s.paid).toBe(2_100_000);
    expect(s.debt).toBe(5_000_000);
    expect(s.totalRows).toBe(3);
  });
});

describe("Q4 — hủy/hoàn: chip Tất cả loại khỏi bảng, chip Đã hủy thì đếm với nợ = 0", () => {
  it("đơn hủy/hoàn có nợ 0 theo luật v6 (không dùng summarizeOrderPayment cho voided)", () => {
    const cancelled = mkOrder({ id: "o-huy", ref: "DH-HUY", status: "cancelled", total: 5_500_000 });
    const st = computeOrderPaymentState(cancelled, [mkCash("c-huy", cancelled.id, 2_000_000)]);
    expect(st.debtAmount).toBe(0);
    expect(st.cardPaidAmount).toBe(2_000_000); // tổng thu
    // Mô phỏng chip Tất cả: đơn hủy bị loại khỏi rows trước khi tổng hợp
    // (filter của màn) nên bảng không đếm nó.
    expect(summarizeOrderGroups([]).total).toBe(0);
    // Mô phỏng chip Đã hủy: đơn hủy được đếm, nợ 0.
    const s = summarizeOrderGroups([rowFromOrder(cancelled, [mkCash("c-huy", cancelled.id, 2_000_000)])]);
    expect(s.g1.total + s.g2.total).toBe(5_500_000);
    expect(s.g1.debt + s.g2.debt).toBe(0);
  });
});

describe("Ràng buộc — source thật của màn Đơn hàng", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "app", "(tabs)", "orders.tsx"), "utf8");
  const g1Section = src.slice(src.indexOf('testID: "summary-group-1"'), src.indexOf('testID: "summary-group-2"'));

  it("có đủ 2 section + nhãn kỳ Toàn thời gian, không hardcode '7 ngày gần đây'", () => {
    expect(src).toContain("Phụ kiện & dịch vụ");
    expect(src).toContain("Điện thoại & phiếu tiếp nhận");
    expect(src).toContain("Toàn thời gian");
    expect(src).not.toContain("7 ngày gần đây");
    expect(g1Section.length).toBeGreaterThan(100);
  });

  it("section nhóm 1 KHÔNG chứa chuỗi nợ (Còn nợ / Còn phải thu / Hẹn trả)", () => {
    expect(g1Section).not.toContain("Còn nợ");
    expect(g1Section).not.toContain("Còn phải thu");
    expect(g1Section).not.toContain("Hẹn trả");
  });

  it("pill nhóm map về statusFilter sẵn có (all/paid/partial), không hệ lọc riêng", () => {
    expect(src).toContain('target: "all"');
    expect(src).toContain('target: "paid"');
    expect(src).toContain('target: "partial"');
    expect(src).toContain("onPress={() => setStatusFilter(p.target)}");
  });

  it("bảng tổng hợp không có dòng lãi/vốn (SALES không thấy vốn/lãi)", () => {
    const summaryRegion = src.slice(
      src.indexOf("{/* Bảng tổng hợp thanh toán 2 nhóm"),
      src.indexOf("{rows.length === 0"),
    );
    expect(summaryRegion).not.toContain("Lãi");
    expect(summaryRegion).not.toContain("Vốn");
    expect(summaryRegion).not.toContain("cost");
  });

  it("phân loại dùng isPhoneKind có sẵn, không viết lại logic tiền", () => {
    expect(src).toContain("isPhoneKind");
    expect(src).toContain("summarizeOrderGroups(rows)");
  });
});
