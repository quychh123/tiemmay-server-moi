import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Platform, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import {
  QuickCard,
  shortMoney,
  RevenueChart,
  VITREA,
  WinBar,
  WinCount,
  WinRise,
  type QuickItem,
} from "@/components/dashboard-web";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { APP_CODE_VERSION } from "@/lib/app-updates";
import { useStore } from "@/lib/store-provider";
import { useThemeContextOptional } from "@/lib/theme-context";
import {
  PRODUCT_KIND_LABELS,
  TICKET_STATUS_LABELS,
  computeOperatingFlowSummary,
  formatVnd,
  isStockCounted,
  summarizeOrderPayment,
  type PeriodFilter,
  type ProductKind,
  type StoreDataset,
} from "@/shared/money-engine";

export type WindowsHeroTab = "giaodich" | "kho" | "khach" | "suachua" | "saoluu" | "taikhoan";

interface HeroKpi { icon: IconSymbolName; raw: number; format: (n: number) => string; badge: string; badgeBg: string; badgeColor: string; label: string }
interface HeroBar { label: string; value: number; display: string; color: string }
export interface WindowsHeroSpec {
  title: string; sub: string; kpis: HeroKpi[];
  chartTitle: string; big: number; bigFormat: (n: number) => string; bigSub: string;
  chart: Array<{ label: string; revenue: number }>; legend: string;
  sideTitle: string; sideBig: string; sideSub: string; bars: HeroBar[]; foot: string;
  quickTitle: string; cards: QuickItem[];
}

const money = (v: number) => formatVnd(v);
const num = (suffix: string) => (v: number) => `${Math.round(v).toLocaleString("vi-VN")}${suffix}`;
const COLORS = ["#33506E|#22384F", "#2E5C46|#1F4433", "#6E5633|#4F3D22", "#6E3A3A|#4F2828", "#2C5C4A|#1E4436", "#4B5563|#333A44"];
const up = { badgeBg: "rgba(74,222,128,0.85)", badgeColor: "#052E16" };
const down = { badgeBg: "rgba(251,113,133,0.8)", badgeColor: "#FFFFFF" };

function monthly(year: number, dates: string[]): Array<{ label: string; revenue: number }> {
  return Array.from({ length: 12 }, (_, i) => {
    const key = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { label: `T${i + 1}`, revenue: dates.filter((d) => d.slice(0, 7) === key).length };
  });
}

function padCards(cards: QuickItem[], fallback: QuickItem[]): QuickItem[] {
  const out = [...cards];
  for (const f of fallback) {
    if (out.length >= 6) break;
    if (!out.some((c) => c.label === f.label)) out.push(f);
  }
  return out.slice(0, 6).map((c, i) => ({ ...c, bg: COLORS[i] }));
}

/**
 * Hero demo Vitrea cho 6 tab ngoài Dashboard (#34): head 2 dòng + 3 KPI
 * + chart card + side card + 6 thẻ màu, SỐ THẬT từ dataset/kỳ hiện tại
 * (không chép số mẫu demo), đặt trên bảng/form chức năng hiện tại.
 * Hàm thuần để test giá trị thật.
 */
export function buildWindowsHero(tab: WindowsHeroTab, dataset: StoreDataset, period: PeriodFilter): WindowsHeroSpec {
  const flow = computeOperatingFlowSummary(dataset.products, dataset.orders, dataset.tickets, dataset.cash, period);
  const dash = flow.dashboard;
  const periodLabel = period.month === "all" ? `Cả năm ${period.year}` : `Tháng ${period.month} / ${period.year}`;
  const navFallback: QuickItem[] = [
    { label: "Bán nhanh", sub: "Phụ kiện · cường lực · SIM", route: "/(tabs)/sales", icon: "cart.fill", bg: COLORS[0], tag: `${dash.orderCount} đơn`, value: money(dash.revenueBreakdown.accessory + dash.revenueBreakdown.device), valueSub: "Doanh thu bán hàng kỳ" },
    { label: "Sửa chữa", sub: "Phiếu tiếp nhận · trả máy", route: "/(tabs)/repairs", icon: "wrench.and.screwdriver.fill", bg: COLORS[1], tag: `${dash.repairCount} phiếu`, value: money(dash.revenueBreakdown.repair), valueSub: "Doanh thu sửa chữa kỳ" },
    { label: "Kho hàng", sub: "Phụ kiện · dịch vụ · linh kiện", route: "/inventory", icon: "shippingbox.fill", bg: COLORS[2], tag: `${dash.itemCount} món`, value: money(dash.stockValue), valueSub: "Vốn tồn kho" },
    { label: "Khách & Công nợ", sub: "Lịch sử mua · thu nợ", route: "/customers", icon: "person.2.fill", bg: COLORS[3], tag: dash.debtTotal > 0 ? "còn nợ" : "đã thu đủ", value: money(dash.debtTotal), valueSub: "Còn phải thu" },
    { label: "Giao dịch", sub: "Đơn hàng & sổ quỹ", route: "/(tabs)/transactions", icon: "doc.text.fill", bg: COLORS[4], tag: `${dash.orderCount} đơn`, value: money(dash.cashBalance), valueSub: "Số dư quỹ hiện tại" },
    { label: "Sao lưu", sub: "Xuất file · khôi phục", route: "/backup", icon: "externaldrive.fill", bg: COLORS[5], tag: ".hqbak", value: "Xuất file", valueSub: "Khôi phục khi cần" },
  ];

  if (tab === "giaodich") {
    const net = dash.cashCollectedNet - dash.expenses;
    return {
      title: "Giao dịch\nĐơn & Quỹ", sub: `${periodLabel} · số thật từ máy chủ cửa hàng`,
      kpis: [
        { icon: "banknote.fill", raw: dash.cashCollectedNet, format: money, badge: "đã thu", ...up, label: "Tổng thu trong kỳ" },
        { icon: "chart.bar.fill", raw: dash.expenses, format: money, badge: "chi", ...down, label: "Tổng chi trong kỳ" },
        { icon: "creditcard.fill", raw: dash.cashBalance, format: money, badge: "quỹ", ...up, label: "Số dư quỹ hiện tại" },
      ],
      chartTitle: "Doanh thu thực hiện", big: dash.realizedRevenue, bigFormat: money,
      bigSub: `${periodLabel} · ${dash.orderCount} đơn · ${dash.repairCount} phiếu`,
      chart: dash.chart, legend: "Doanh thu",
      sideTitle: "Cơ cấu giao dịch", sideBig: `${dash.orderCount} đơn`, sideSub: periodLabel.toLowerCase(),
      bars: [
        { label: "Bán hàng", value: dash.revenueBreakdown.accessory + dash.revenueBreakdown.device, display: shortMoney(dash.revenueBreakdown.accessory + dash.revenueBreakdown.device), color: VITREA.blue },
        { label: "Sửa chữa", value: dash.revenueBreakdown.repair, display: shortMoney(dash.revenueBreakdown.repair), color: VITREA.green },
        { label: "Còn nợ", value: dash.debtTotal, display: shortMoney(dash.debtTotal), color: VITREA.red },
        { label: "Số dư quỹ", value: Math.max(0, dash.cashBalance), display: shortMoney(dash.cashBalance), color: VITREA.yellow },
      ],
      foot: `Thu ròng kỳ ${money(net)} · đã thu ${money(dash.cashCollectedNet)} · chi ${money(dash.expenses)}`,
      quickTitle: "Đơn gần đây",
      cards: padCards(dash.recentTransactions.slice(0, 6).map((t) => ({
        label: t.title || "Giao dịch", sub: `${t.person || "Khách lẻ"} · ${t.dateYmd}`, route: "/(tabs)/transactions",
        icon: t.kind === "repair" ? "wrench.and.screwdriver.fill" : "cart.fill", bg: COLORS[0],
        tag: t.statusLabel, value: money(t.amount), valueSub: t.dateYmd,
      })), navFallback),
    };
  }

  if (tab === "kho") {
    const kinds = (Object.keys(PRODUCT_KIND_LABELS) as ProductKind[]).map((kind) => {
      const items = dataset.products.filter((p) => p.kind === kind);
      const counted = items.filter(isStockCounted);
      return {
        kind, label: PRODUCT_KIND_LABELS[kind], count: items.length,
        stock: counted.reduce((s, p) => s + p.cost * Math.max(0, p.qty), 0),
        potential: counted.reduce((s, p) => s + p.price * Math.max(0, p.qty), 0),
      };
    }).filter((k) => k.count > 0).sort((a, b) => b.stock - a.stock);
    return {
      title: "Kho hàng\ntồn & vốn", sub: `${dash.itemCount} món · phụ kiện / dịch vụ / linh kiện`,
      kpis: [
        { icon: "shippingbox.fill", raw: dash.stockValue, format: money, badge: `${dash.itemCount} món`, ...up, label: "Vốn tồn kho" },
        { icon: "chart.bar.fill", raw: dash.potentialValue, format: money, badge: "dự kiến", ...up, label: "Giá trị bán dự kiến" },
        { icon: "creditcard.fill", raw: dash.outOfStockCount, format: num(" món"), badge: dash.outOfStockCount > 0 ? "cần xem" : "đủ hàng", ...(dash.outOfStockCount > 0 ? down : up), label: "Tồn thấp / sắp hết" },
      ],
      chartTitle: "Vốn tồn theo nhóm", big: dash.stockValue, bigFormat: money,
      bigSub: kinds[0] ? `${kinds[0].label} chiếm phần lớn vốn` : "Chưa có hàng trong kho",
      chart: kinds.map((k) => ({ label: k.label, revenue: k.stock })), legend: "Vốn tồn",
      sideTitle: "Tồn theo nhóm", sideBig: `${dash.itemCount} món`, sideSub: "đang quản lý tồn",
      bars: kinds.slice(0, 4).map((k, i) => ({ label: k.label, value: k.stock, display: `${k.count} món`, color: [VITREA.blue, VITREA.green, VITREA.yellow, VITREA.red][i] })),
      foot: kinds.slice(0, 3).map((k) => `${k.label} ${k.count}`).join(" · ") || "Kho trống",
      quickTitle: "Nhóm hàng",
      cards: padCards(kinds.slice(0, 6).map((k) => ({
        label: k.label, sub: `${k.count} món trong kho`, route: "/inventory", icon: "shippingbox.fill" as IconSymbolName,
        bg: COLORS[0], tag: `${k.count} món`, value: money(k.stock), valueSub: `Giá trị dự kiến ${money(k.potential)}`,
      })), navFallback),
    };
  }

  if (tab === "khach") {
    const byCustomer = new Map<string, { name: string; paid: number; balance: number; count: number }>();
    for (const o of dataset.orders) {
      if (o.status === "cancelled") continue;
      const name = (o.customerName || "").trim() || "Khách lẻ";
      const sum = summarizeOrderPayment(o, dataset.cash);
      const cur = byCustomer.get(name) ?? { name, paid: 0, balance: 0, count: 0 };
      cur.paid += sum.paidTotal; cur.balance += sum.balanceDue; cur.count += 1;
      byCustomer.set(name, cur);
    }
    const customers = [...byCustomer.values()].sort((a, b) => b.balance - a.balance || b.paid - a.paid);
    const debtors = customers.filter((c) => c.balance > 0);
    const totalPaid = customers.reduce((s, c) => s + c.paid, 0);
    return {
      title: "Khách hàng\n& Công nợ", sub: "Nợ chỉ tính khi đã xác nhận bán nợ",
      kpis: [
        { icon: "creditcard.fill", raw: dash.debtTotal, format: money, badge: `${debtors.length} khách`, ...(dash.debtTotal > 0 ? down : up), label: "Tổng công nợ" },
        { icon: "banknote.fill", raw: totalPaid, format: money, badge: "đã trả", ...up, label: "Tổng khách đã trả thật" },
        { icon: "person.2.fill", raw: customers.length, format: num(" khách"), badge: "khách", ...up, label: "Khách có giao dịch" },
      ],
      chartTitle: "Doanh thu thực hiện", big: dash.realizedRevenue, bigFormat: money,
      bigSub: `${periodLabel} · tiền khách đã trả thật ${money(dash.cashCollectedNet)}`,
      chart: dash.chart, legend: "Doanh thu",
      sideTitle: "Công nợ", sideBig: money(dash.debtTotal), sideSub: `${debtors.length} khách còn nợ`,
      bars: [
        { label: "Còn phải thu", value: dash.debtTotal, display: shortMoney(dash.debtTotal), color: VITREA.red },
        { label: "Đã thu kỳ", value: dash.cashCollectedNet, display: shortMoney(dash.cashCollectedNet), color: VITREA.green },
        { label: "Khách nợ", value: debtors.length, display: `${debtors.length} người`, color: VITREA.yellow },
        { label: "Tổng khách", value: customers.length, display: `${customers.length} người`, color: VITREA.blue },
      ],
      foot: debtors[0] ? `Nợ nhiều nhất: ${debtors[0].name} ${money(debtors[0].balance)}` : "Không khách nào còn nợ",
      quickTitle: "Khách nổi bật",
      cards: padCards(customers.slice(0, 6).map((c) => ({
        label: c.name, sub: `${c.count} đơn · đã trả ${money(c.paid)}`, route: "/customers", icon: "person.2.fill" as IconSymbolName,
        bg: COLORS[0], tag: c.balance > 0 ? "còn nợ" : "đã trả đủ",
        value: c.balance > 0 ? money(c.balance) : money(c.paid),
        valueSub: c.balance > 0 ? "Còn phải thu" : "Tổng đã trả",
      })), navFallback),
    };
  }

  if (tab === "suachua") {
    const tickets = dataset.tickets.filter((t) => t.status !== "cancelled");
    const open = tickets.filter((t) => t.status !== "da_tra");
    const waiting = tickets.filter((t) => t.status === "sua_xong");
    const byStatus = (Object.keys(TICKET_STATUS_LABELS) as Array<keyof typeof TICKET_STATUS_LABELS>)
      .map((st) => ({ st, label: TICKET_STATUS_LABELS[st], count: tickets.filter((t) => t.status === st).length }))
      .filter((x) => x.count > 0);
    return {
      title: "Sửa chữa\n& Phiếu", sub: `${periodLabel} · phiếu tiếp nhận / trả máy`,
      kpis: [
        { icon: "wrench.and.screwdriver.fill", raw: open.length, format: num(" phiếu"), badge: "đang mở", ...up, label: "Phiếu đang xử lý" },
        { icon: "creditcard.fill", raw: waiting.length, format: num(" máy"), badge: "chờ lấy", ...(waiting.length > 0 ? down : up), label: "Sửa xong chờ khách" },
        { icon: "chart.bar.fill", raw: dash.revenueBreakdown.repair, format: money, badge: "kỳ này", ...up, label: "Doanh thu sửa chữa" },
      ],
      chartTitle: "Phiếu theo tháng", big: tickets.length, bigFormat: num(" phiếu"),
      bigSub: `tổng phiếu năm ${period.year} · kỳ này ${dash.repairCount} phiếu`,
      chart: monthly(period.year, tickets.map((t) => t.date)), legend: "Phiếu nhận",
      sideTitle: "Trạng thái phiếu", sideBig: `${open.length} phiếu`, sideSub: "đang mở",
      bars: byStatus.slice(0, 4).map((x, i) => ({ label: x.label, value: x.count, display: `${x.count} phiếu`, color: [VITREA.blue, VITREA.yellow, VITREA.green, VITREA.red][i] })),
      foot: `Chờ khách lấy máy ${waiting.length} · tổng phiếu ${tickets.length}`,
      quickTitle: "Phiếu gần đây",
      cards: padCards([...tickets].sort((a, b) => b.createdAt - a.createdAt).slice(0, 6).map((t) => ({
        label: t.model || "Phiếu sửa", sub: `${t.customerName || "Khách lẻ"} · ${t.date}`, route: "/(tabs)/repairs",
        icon: "wrench.and.screwdriver.fill" as IconSymbolName, bg: COLORS[0],
        tag: TICKET_STATUS_LABELS[t.status] ?? t.status, value: money(t.price), valueSub: t.expectedReturnDate ? `Hẹn trả ${t.expectedReturnDate}` : t.date,
      })), navFallback),
    };
  }

  if (tab === "saoluu") {
    return {
      title: "Sao lưu\n& Khôi phục", sub: "File .hqbak có mã bảo vệ · số thật hiện tại",
      kpis: [
        { icon: "shippingbox.fill", raw: dataset.products.length, format: num(" món"), badge: "kho", ...up, label: "Món trong bản sao" },
        { icon: "doc.text.fill", raw: dataset.orders.length, format: num(" đơn"), badge: "đơn", ...up, label: "Đơn hàng đã lưu" },
        { icon: "wrench.and.screwdriver.fill", raw: dataset.tickets.length, format: num(" phiếu"), badge: "phiếu", ...up, label: "Phiếu sửa đã lưu" },
      ],
      chartTitle: "Đơn + phiếu theo tháng", big: dataset.orders.length + dataset.tickets.length, bigFormat: num(" bản ghi"),
      bigSub: `năm ${period.year} · ${dataset.cash.length} dòng sổ quỹ`,
      chart: monthly(period.year, [...dataset.orders.map((o) => o.date), ...dataset.tickets.map((t) => t.date)]), legend: "Bản ghi",
      sideTitle: "Phạm vi dữ liệu", sideBig: `${dataset.products.length + dataset.orders.length + dataset.tickets.length}`, sideSub: "bản ghi chính",
      bars: [
        { label: "Kho hàng", value: dataset.products.length, display: `${dataset.products.length} món`, color: VITREA.blue },
        { label: "Đơn hàng", value: dataset.orders.length, display: `${dataset.orders.length} đơn`, color: VITREA.green },
        { label: "Phiếu sửa", value: dataset.tickets.length, display: `${dataset.tickets.length} phiếu`, color: VITREA.yellow },
        { label: "Sổ quỹ", value: dataset.cash.length, display: `${dataset.cash.length} dòng`, color: VITREA.red },
      ],
      foot: "Khôi phục cần mã bảo vệ · xem trước trước khi ghi đè",
      quickTitle: "Thao tác sao lưu",
      cards: padCards([
        { label: "Xuất .hqbak", sub: "Toàn bộ dữ liệu tiệm", route: "/backup", icon: "externaldrive.fill", bg: COLORS[0], tag: "Xuất", value: `${dataset.products.length + dataset.orders.length + dataset.tickets.length} bản ghi`, valueSub: "Kho + đơn + phiếu" },
        { label: "Khôi phục", sub: "Gộp hoặc ghi đè có xem trước", route: "/backup", icon: "arrow.counterclockwise", bg: COLORS[1], tag: "Mã bảo vệ", value: "Xem trước", valueSub: "Không đè khi chưa chốt" },
        { label: "Kho hàng", sub: "Món · SKU · tồn", route: "/inventory", icon: "shippingbox.fill", bg: COLORS[2], tag: `${dataset.products.length} món`, value: money(dash.stockValue), valueSub: "Vốn tồn kho" },
        { label: "Sổ quỹ", sub: "Đơn · phiếu · dòng tiền", route: "/(tabs)/transactions", icon: "banknote.fill", bg: COLORS[3], tag: `${dataset.cash.length} dòng`, value: money(dash.cashBalance), valueSub: "Số dư quỹ hiện tại" },
        { label: "Tài khoản", sub: "Chỉ ADMIN khôi phục", route: "/accounts", icon: "gearshape.fill", bg: COLORS[4], tag: "ADMIN", value: "Phân quyền", valueSub: "SALES không khôi phục" },
        { label: "Hệ thống", sub: "Cập nhật · phiên bản", route: "/system", icon: "arrow.clockwise", bg: COLORS[5], tag: "BẢN", value: APP_CODE_VERSION, valueSub: "Bản đang chạy" },
      ], navFallback),
    };
  }

  const bank = dataset.bank;
  const masked = bank?.account ? `••••${bank.account.slice(-4)}` : "Chưa cài STK";
  return {
    title: "Tài khoản\n& Phân quyền", sub: "ADMIN / nhân viên quầy · số thật của tiệm",
    kpis: [
      { icon: "person.2.fill", raw: 2, format: num(" vai"), badge: "ADMIN+SALES", ...up, label: "Vai trò đang dùng" },
      { icon: "doc.text.fill", raw: dash.orderCount, format: num(" đơn"), badge: "kỳ này", ...up, label: "Đơn trong kỳ" },
      { icon: "banknote.fill", raw: dash.cashBalance, format: money, badge: "quỹ", ...up, label: "Số dư quỹ hiện tại" },
    ],
    chartTitle: "Đơn theo tháng", big: dataset.orders.length, bigFormat: num(" đơn"),
    bigSub: `tổng đơn năm ${period.year} · kỳ này ${dash.orderCount} đơn`,
    chart: monthly(period.year, dataset.orders.map((o) => o.date)), legend: "Đơn hàng",
    sideTitle: "Phân quyền", sideBig: "2 vai", sideSub: "ADMIN + SALES",
    bars: [
      { label: "ADMIN vốn/lời", value: 100, display: "có", color: VITREA.green },
      { label: "SALES vốn/lời", value: 8, display: "khóa", color: VITREA.red },
      { label: "SALES bán/thu", value: 86, display: "có", color: VITREA.blue },
      { label: "SALES khôi phục", value: 8, display: "khóa", color: VITREA.yellow },
    ],
    foot: `STK VietQR ${masked} · QR tĩnh · tự kiểm tiền vào`,
    quickTitle: "Cài đặt tài khoản",
    cards: padCards([
      { label: "Chủ tiệm", sub: "Toàn quyền · vốn/lời", route: "/accounts", icon: "gearshape.fill", bg: COLORS[0], tag: "ADMIN", value: "Đang đăng nhập", valueSub: dataset.storeName || "Tiệm Máy" },
      { label: "Nhân viên quầy", sub: "Bán nhanh · phiếu · giao dịch", route: "/accounts", icon: "cart.fill", bg: COLORS[1], tag: "SALES", value: "3 tab", valueSub: "Không xem lời" },
      { label: "STK nhận tiền", sub: "QR tĩnh theo STK", route: "/accounts", icon: "banknote.fill", bg: COLORS[2], tag: "VietQR", value: masked, valueSub: bank?.name || "Chưa cài STK thật" },
      { label: "Cập nhật", sub: "Kiểm tra bản mới Windows/Android", route: "/system", icon: "arrow.clockwise", bg: COLORS[3], tag: "BẢN", value: APP_CODE_VERSION, valueSub: "Bản đang chạy" },
      { label: "Sao lưu", sub: "Xuất file · khôi phục", route: "/backup", icon: "externaldrive.fill", bg: COLORS[4], tag: ".hqbak", value: "Xuất file", valueSub: "Chỉ ADMIN" },
      { label: "Giao dịch", sub: "Đơn hàng & sổ quỹ", route: "/(tabs)/transactions", icon: "doc.text.fill", bg: COLORS[5], tag: `${dash.orderCount} đơn`, value: money(dash.cashBalance), valueSub: "Số dư quỹ hiện tại" },
    ], navFallback),
  };
}

/** Hero Windows Vitrea trên đầu 6 tab — chỉ web rộng + ADMIN như shell. */
export function WindowsHero({ tab }: { tab: WindowsHeroTab }) {
  const router = useRouter();
  const { width, height: winH } = useWindowDimensions();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const { dataset, period } = useStore();
  const theme = useThemeContextOptional();
  const compact = width <= 1500;
  const chartH = winH <= 960 ? 118 : 208;
  const spec = useMemo(
    () => (dataset ? buildWindowsHero(tab, dataset, period) : null),
    [tab, dataset, period],
  );
  if (Platform.OS !== "web" || width < 700 || !roleLoaded || !isAdmin || !spec) return null;
  const reduced = !!theme?.reducedMotion;
  const barMax = Math.max(1, ...spec.bars.map((b) => b.value));
  return (
    <View testID={`windows-hero-${tab}`} style={styles.root}>
      <WinRise delay={0} reducedMotion={reduced} style={styles.headerRow}>
        <View testID="windows-hero-title">
          <Text style={[styles.title, compact && { fontSize: 34, lineHeight: 36 }]}>{spec.title}</Text>
          <Text style={styles.sub}>{spec.sub}</Text>
        </View>
        <View testID="windows-hero-kpis" style={[styles.kpiRow, compact && { gap: 24 }]}>
          {spec.kpis.map((k) => (
            <View key={k.label} style={styles.kpi}>
              <View style={styles.kpiIcon}><IconSymbol name={k.icon} size={16} color={VITREA.muted} /></View>
              <View>
                <View style={styles.kpiValueRow}>
                  <WinCount value={k.raw} format={k.format} reducedMotion={reduced} style={[styles.kpiTop, compact && { fontSize: 18 }]} />
                  <Text style={[styles.badge, { backgroundColor: k.badgeBg, color: k.badgeColor }]}>{k.badge}</Text>
                </View>
                <Text style={styles.kpiLabel}>{k.label}</Text>
              </View>
            </View>
          ))}
        </View>
      </WinRise>
      <WinRise delay={70} reducedMotion={reduced} style={styles.gridMain}>
        <View {...({ className: "vitrea-card" } as any)} style={[styles.card, styles.chartCard]}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>{spec.chartTitle}</Text>
            <View style={styles.seg}>
              <View style={[styles.segBtn, styles.segBtnActive]}><Text style={[styles.segText, { color: "#FFFFFF" }]}>Tháng</Text></View>
              <View style={styles.segBtn}><Text style={styles.segText}>Tuần</Text></View>
            </View>
          </View>
          <View style={styles.bigMoneyRow}>
            <WinCount value={spec.big} format={spec.bigFormat} reducedMotion={reduced} style={styles.bigMoney} />
            <Text style={styles.bigMoneySub}>{spec.bigSub}</Text>
          </View>
          <View style={styles.legendRow}>
            <View style={styles.legend}><View style={[styles.legendDot, { backgroundColor: VITREA.blue }]} /><Text style={styles.legendText}>{spec.legend}</Text></View>
            <View style={styles.legend}><View style={[styles.legendDot, { backgroundColor: "rgba(255,255,255,0.45)" }]} /><Text style={styles.legendText}>Trung bình kỳ</Text></View>
          </View>
          {spec.chart.length === 0 ? (
            <Text style={styles.empty}>Chưa có dữ liệu biểu đồ trong kỳ.</Text>
          ) : (
            <RevenueChart chart={spec.chart} reducedMotion={reduced} height={chartH} />
          )}
        </View>
        <View {...({ className: "vitrea-card" } as any)} style={[styles.card, styles.sideCard]}>
          <Text style={styles.cardTitle}>{spec.sideTitle}</Text>
          <View style={styles.bigMoneyRow}>
            <Text style={styles.sideBig}>{spec.sideBig}</Text>
            <Text style={styles.bigMoneySub}>{spec.sideSub}</Text>
          </View>
          <View style={styles.bars}>
            {spec.bars.map((b) => (
              <View key={b.label} style={styles.barRow}>
                <Text numberOfLines={1} style={styles.barLabel}>{b.label}</Text>
                <View style={styles.barTrack}><WinBar ratio={Math.min(1, b.value / barMax)} color={b.color} reducedMotion={reduced} /></View>
                <Text numberOfLines={1} style={styles.barValue}>{b.display}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.sideFoot}>{spec.foot}</Text>
        </View>
      </WinRise>
      <WinRise delay={140} reducedMotion={reduced} style={[styles.card, styles.quickCard]} {...({ className: "vitrea-card" } as any)}>
        <View style={styles.cardHead}>
          <Text style={styles.cardTitle}>{spec.quickTitle}</Text>
          <Text style={{ fontSize: 12, color: VITREA.muted, marginLeft: "auto" }}>Số thật trong kỳ</Text>
        </View>
        <View style={styles.quickRow}>
          {spec.cards.map((q, qi) => (
            <WinRise key={`${q.label}-${qi}`} card delay={180 + qi * 55} reducedMotion={reduced} style={{ flex: 1, minWidth: 168 }}>
              <QuickCard q={q} chart={spec.chart} minHeight={compact ? 126 : 138} onPress={() => router.push(q.route as never)} />
            </WinRise>
          ))}
        </View>
      </WinRise>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 16, marginBottom: 4 },
  headerRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: 34, paddingHorizontal: 4, paddingTop: 2 },
  title: { fontSize: 40, lineHeight: 42, fontWeight: "750", letterSpacing: -0.5, color: VITREA.ink } as never,
  sub: { fontSize: 13, marginTop: 7, color: VITREA.muted, fontWeight: "600" },
  kpiRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 38, marginLeft: "auto", paddingBottom: 4 },
  kpi: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  kpiIcon: { width: 36, height: 36, borderRadius: 999, borderWidth: 1, borderColor: VITREA.glassBorder, backgroundColor: "rgba(255,255,255,0.055)", alignItems: "center", justifyContent: "center" },
  kpiValueRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  kpiTop: { fontSize: 21, fontWeight: "750", letterSpacing: -0.2, color: VITREA.ink, fontVariant: ["tabular-nums"] } as never,
  badge: { fontSize: 11, fontWeight: "700", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  kpiLabel: { fontSize: 12, marginTop: 3, color: VITREA.muted },
  gridMain: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  card: {
    borderWidth: 1, borderColor: VITREA.glassBorder, borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.05)",
    backgroundImage: "linear-gradient(160deg, rgba(255,255,255,0.075), rgba(255,255,255,0.028) 55%)",
    backdropFilter: "blur(18px)", paddingHorizontal: 22, paddingVertical: 20,
    shadowColor: "#000000", shadowOffset: { width: 0, height: 22 }, shadowOpacity: 0.38, shadowRadius: 48,
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.12), 0 22px 48px rgba(0,0,0,0.38)",
  } as never,
  chartCard: { flex: 2.15, minWidth: 460, paddingBottom: 14 },
  sideCard: { flex: 1, minWidth: 300 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  cardTitle: { fontSize: 13, fontWeight: "650", color: VITREA.muted } as never,
  seg: { marginLeft: "auto", flexDirection: "row", padding: 3, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  segBtn: { paddingHorizontal: 13, paddingVertical: 5, borderRadius: 999 },
  segBtnActive: { backgroundColor: "rgba(255,255,255,0.16)" },
  segText: { fontSize: 12, fontWeight: "650", color: VITREA.muted } as never,
  bigMoneyRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: 12, marginTop: 12 },
  bigMoney: { fontSize: 34, fontWeight: "780", letterSpacing: -0.4, color: VITREA.ink, fontVariant: ["tabular-nums"] } as never,
  sideBig: { fontSize: 32, fontWeight: "780", color: VITREA.ink, fontVariant: ["tabular-nums"] } as never,
  bigMoneySub: { fontSize: 12.5, fontWeight: "600", color: VITREA.muted },
  legendRow: { flexDirection: "row", gap: 18, marginTop: 8 },
  legend: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 999 },
  legendText: { fontSize: 12, color: VITREA.muted },
  empty: { fontSize: 12.5, paddingVertical: 60, color: VITREA.muted },
  bars: { marginTop: 18, gap: 13 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  barLabel: { width: 86, fontSize: 12.5, color: VITREA.muted },
  barTrack: { flex: 1, height: 5, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.1)", overflow: "hidden" },
  barValue: { width: 58, textAlign: "right", fontSize: 12.5, fontWeight: "650", color: VITREA.ink, fontVariant: ["tabular-nums"] } as never,
  sideFoot: { marginTop: "auto", paddingTop: 16, fontSize: 12.5, color: VITREA.muted, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.07)" },
  quickCard: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 18 },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 14, marginTop: 14 },
});
