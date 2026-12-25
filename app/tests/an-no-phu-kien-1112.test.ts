/**
 * an-no-phu-kien-1112.test.ts — Ẩn "Còn nợ" trên đơn Phụ kiện / Dịch vụ (Nhóm 1).
 *
 * Luật anh chốt 17:29 10/12 (live VC33/VC34): phụ kiện + dịch vụ KHÔNG bán nợ;
 * chỉ bán điện thoại + phiếu tiếp nhận mới bán nợ. Bổ sung 14:39 11/12: đơn
 * CHỈ gồm phụ kiện/dịch vụ (Nhóm 1) KHÔNG CÓ khái niệm nợ — ẩn TOÀN BỘ mọi
 * yếu tố nợ theo NHÓM, bất kể số nợ là bao nhiêu. Đơn Nhóm 2 giữ nguyên.
 *
 * Đối chứng âm: test này phải FAIL trên code cũ (VC35 chưa sửa) vì code cũ
 * render "Còn nợ" vô điều kiện trên thẻ + chip "Còn nợ" ở cả 2 tab.
 * Dữ liệu thật: file sao lưu 10/12 09:08
 * (browser-download-20261210T090853.868986839Z-1-sao-luu-2026-12-10.json):
 * 20 đơn / 13 phiếu / 26 dòng quỹ — 15 đơn Nhóm 1, TẤT CẢ debt = 0;
 * nợ Nhóm 2 nằm ở dòng phiếu: Ron 1.500.000đ, Nhung 200.000đ.
 * DH0121 không có trong file này (tạo sau 09:08) nên dựng lại đúng mô tả
 * anh gửi (Dây X89, 120.000đ, đã thu đủ 10/12).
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

import { classifyOrderGroup } from "../app/(tabs)/orders";

const ORDERS_SRC = fs.readFileSync(
  path.resolve(__dirname, "../app/(tabs)/orders.tsx"),
  "utf-8",
);

const BACKUP = JSON.parse(
  fs.readFileSync(
    "/home/hatch/workspace/browser_downloads/sess-3257758403/browser-download-20261210T090853.868986839Z-1-sao-luu-2026-12-10.json",
    "utf-8",
  ),
).data as { orders: Order[]; tickets: RepairTicket[]; cash: CashEntry[] };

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
    id: "o1",
    ref: "DH-TEST",
    customerName: "Khách mẫu",
    customerPhone: "",
    items: [mkItem()],
    status: "paid",
    total: 100_000,
    createdAt: TS,
    updatedAt: TS,
    ...over,
  } as Order;
}

/** Khối JSX thẻ đơn: từ comment "v6: thẻ đơn theo ảnh mẫu" tới hết phần badge
 *  "Chưa thu đủ" / "Đã hoàn" (trước "Chi tiết dòng hàng"). */
function cardBlock(): string {
  const start = ORDERS_SRC.indexOf("v6: thẻ đơn theo ảnh mẫu");
  expect(start).toBeGreaterThan(-1);
  const end = ORDERS_SRC.indexOf("Chi tiết dòng hàng", start);
  expect(end).toBeGreaterThan(start);
  return stripComments(ORDERS_SRC.slice(start, end));
}

/** Khối chip thanh toán: từ "paymentChips" tới "refundChips". */
function chipsBlock(): string {
  const start = ORDERS_SRC.indexOf("const paymentChips");
  expect(start).toBeGreaterThan(-1);
  const end = ORDERS_SRC.indexOf("const refundChips", start);
  expect(end).toBeGreaterThan(start);
  return stripComments(ORDERS_SRC.slice(start, end));
}

/** Bỏ comment khỏi source trước khi assert — assert kiểm code render thật,
 *  không kiểm chữ trong comment giải thích. */
function stripComments(s: string): string {
  return s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\n)\s*\/\/[^\n]*/g, "$1");
}

describe("T1 — thẻ đơn Nhóm 1 ẩn nợ (DH0121 / DH0120)", () => {
  it("DH0121 (Dây X89, 120.000đ, đã thu đủ) và DH0120 (40.000đ) đều là Nhóm 1, nợ 0", () => {
    const dh0121 = mkOrder({
      ref: "DH0121",
      items: [mkItem({ name: "Dây X89", price: 120_000 })],
      total: 120_000,
    });
    const dh0120 = mkOrder({
      ref: "DH0120",
      items: [mkItem({ name: "IP 6 - XR", price: 40_000 })],
      total: 40_000,
    });
    expect(classifyOrderGroup(dh0121)).toBe(1);
    expect(classifyOrderGroup(dh0120)).toBe(1);
    const paidCash: CashEntry[] = [
      { id: "c1", kind: "thu", amount: 120_000, orderId: "o1", createdAt: TS } as CashEntry,
    ];
    // DH0121: thu đủ 120.000đ qua PaymentEvent -> nợ 0.
    expect(computeOrderPaymentState(dh0121, paidCash).debtAmount).toBe(0);
    // Dữ liệu thật trong file sao lưu: DH0120 Nhóm 1, nợ 0.
    const real = BACKUP.orders.find((o) => o.ref === "DH0120");
    expect(real).toBeDefined();
    expect(classifyOrderGroup(real!)).toBe(1);
    expect(computeOrderPaymentState(real!, BACKUP.cash).debtAmount).toBe(0);
  });

  it("dòng % trên thẻ: 'Còn nợ X%' chỉ render khi row.group === 2", () => {
    const card = cardBlock();
    // Vế phải dòng % phải nằm trong nhánh group 2 — không render vô điều kiện.
    expect(card).toMatch(/row\.group === 2[\s\S]{0,200}Còn nợ/);
    // Và KHÔNG còn dạng render vô điều kiện "Còn nợ {row.debtPercent}%" ngoài nhánh.
    const unguarded = card.replace(/row\.group === 2 \? \([\s\S]*?\) : null/g, "");
    expect(unguarded).not.toContain("Còn nợ");
  });

  it("ô tiền trên thẻ: ô 'Còn nợ' chỉ render khi row.group === 2; ô 'Đã thu' giữ nguyên", () => {
    const card = cardBlock();
    expect(card).toContain("Đã thu");
    expect(card).toMatch(/row\.group === 2[\s\S]{0,400}Còn nợ/);
    // Sau khi gỡ mọi nhánh render nợ có guard group 2, không còn "Còn nợ" nào.
    const unguarded = card.replace(/row\.group === 2 \? \([\s\S]*?\) : null/g, "");
    expect(unguarded).not.toContain("Còn nợ");
  });

  it("badge 'Chưa thu đủ' + dòng 'Hẹn trả' không hiện cho Nhóm 1", () => {
    const card = cardBlock();
    expect(card).toContain("Chưa thu đủ");
    expect(card).toContain("Hẹn trả:");
    // Cả 2 đều chỉ render cho Nhóm 2.
    expect(card).toMatch(/row\.group === 2[\s\S]{0,600}Chưa thu đủ/);
    expect(card).toMatch(/row\.group === 2[\s\S]{0,500}Hẹn trả:/);
  });
});

describe("T2 — chip lọc 'Còn nợ' không hiện ở tab Nhóm 1", () => {
  it("chip partial: phone chi tab 2, Windows luon hien + bam sang nhom 2 (vong 3)", () => {
    const chips = chipsBlock();
    expect(chips).toContain("Còn nợ");
    // Chip partial phải nằm trong nhánh chỉ bật ở tab 2.
    expect(chips).toMatch(/groupTab === 2 \|\| windowsDebtChip[\s\S]{0,200}key: "partial"/);
    // Không còn dòng chip partial vô điều kiện ngoài nhánh tab 2.
    const unguarded = chips.replace(/groupTab === 2 \|\| windowsDebtChip\s*\? \[[\s\S]*?\]\s*:\s*\[\]/g, "");
    expect(unguarded).not.toContain('key: "partial"');
  });

  it("tab 1 vẫn giữ chip Tất cả / Đã thu đủ", () => {
    const chips = chipsBlock();
    expect(chips).toContain("Tất cả");
    expect(chips).toContain("Đã thu đủ");
  });
});

describe("T3 — đối chứng DƯƠNG: Nhóm 2 giữ nguyên nợ (phiếu Ron 1.500.000đ)", () => {
  it("dữ liệu thật: phiếu Ron còn nợ 1.500.000đ, Nhung còn 200.000đ (dòng phiếu Nhóm 2)", () => {
    const rows = buildTicketOnlyOrderRows(BACKUP.orders, BACKUP.tickets, BACKUP.cash);
    // 3 phiếu cùng tên "12 pro max" — chọn đúng phiếu Ron theo ticketId.
    const ron = rows.find((r) => (r as unknown as { ticketId: string }).ticketId === "tk_031852ec481b");
    expect(ron).toBeDefined();
    // Dòng phiếu không có field group — group: 2 được gán ở VM trong
    // orders.tsx (ticketRows.map). Assert số nợ + trạng thái ở đây.
    expect(ron!.balanceDue).toBe(1_500_000);
    expect(ron!.status).toBe("partial");
    const nhung = rows.find((r) => r.ref.includes("Iphone 12"));
    expect(nhung).toBeDefined();
    expect(nhung!.balanceDue).toBe(200_000);
    // Đơn Nhóm 1 trong file thật: 15 đơn, TẤT CẢ nợ 0.
    const g1 = BACKUP.orders.filter((o) => classifyOrderGroup(o) === 1);
    expect(g1.length).toBe(15);
    for (const o of g1) {
      expect(computeOrderPaymentState(o, BACKUP.cash).debtAmount).toBe(0);
    }
  });

  it("nhánh Nhóm 2 trên thẻ vẫn render 'Còn nợ' + đúng số (debtPercent / balanceDue)", () => {
    const card = cardBlock();
    expect(card).toContain("{row.debtPercent}%");
    expect(card).toContain("formatVnd(row.balanceDue)");
    // Tile Nhóm 2 vẫn có pill Còn nợ + metric "Còn phải thu".
    const g2Start = ORDERS_SRC.indexOf('testID: "summary-group-2"');
    expect(g2Start).toBeGreaterThan(-1);
    const g2 = ORDERS_SRC.slice(g2Start, g2Start + 2500);
    expect(g2).toContain("Còn nợ");
    expect(g2).toContain("Còn phải thu");
  });
});

describe("T5 — ẩn theo NHÓM, bất kể số nợ (đơn Nhóm 1 partial giả lập)", () => {
  it("đơn chỉ phụ kiện thu 60.000đ/100.000đ (nợ 40.000đ) vẫn là Nhóm 1 và thẻ vẫn ẩn nợ", () => {
    const o = mkOrder({ ref: "DH-G1-NO", total: 100_000 });
    expect(classifyOrderGroup(o)).toBe(1);
    const partialCash: CashEntry[] = [
      { id: "c1", kind: "thu", amount: 60_000, orderId: "o1", createdAt: TS } as CashEntry,
    ];
    const st = computeOrderPaymentState(o, partialCash);
    expect(st.debtAmount).toBe(40_000);
    // Luật ẩn chỉ chốt theo group, KHÔNG chốt theo balanceDue: nhánh render
    // nợ trên thẻ chỉ kiểm row.group === 2, không kèm điều kiện nợ > 0.
    const card = cardBlock();
    expect(card).not.toMatch(/row\.group === 2 && row\.balanceDue > 0[\s\S]{0,120}Còn nợ/);
    expect(card).not.toMatch(/row\.balanceDue > 0 && row\.group === 2[\s\S]{0,120}Còn nợ/);
  });
});

describe("T7 — foot line 'Còn nợ' ẩn ở tab Nhóm 1, modal Thu thêm không lộ nợ Nhóm 1", () => {
  it("dòng giải thích 'Còn nợ = ...' chỉ hiện khi groupTab === 2", () => {
    const start = ORDERS_SRC.indexOf("Còn nợ = ");
    expect(start).toBeGreaterThan(-1);
    const around = ORDERS_SRC.slice(Math.max(0, start - 300), start + 200);
    expect(around).toMatch(/groupTab === 2/);
  });

  it("modal Thu thêm: dòng 'Còn nợ' không hiện khi đơn là Nhóm 1", () => {
    const start = ORDERS_SRC.indexOf("Thu thêm cho");
    expect(start).toBeGreaterThan(-1);
    const modal = ORDERS_SRC.slice(start, start + 2500);
    expect(modal).toContain("Còn nợ");
    // Dòng "Còn nợ" trong modal phải nằm trong nhánh chỉ render cho đơn Nhóm 2.
    expect(modal).toMatch(/classifyOrderGroup\(payOrder\) === 2[\s\S]{0,300}Còn nợ/);
  });
});
