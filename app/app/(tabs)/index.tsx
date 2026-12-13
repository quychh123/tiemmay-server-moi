import { useMemo } from "react";
import { Platform } from "react-native";
import { AdminOnlyGate } from "@/components/admin-only-gate";
import { DashboardAndroid } from "@/components/dashboard-android";
import { DashboardWeb } from "@/components/dashboard-web";
import { useStore } from "@/lib/store-provider";
import { computeOperatingFlowSummary, lowStockItems } from "@/shared/money-engine";

export default function DashboardScreen() {
  const { dataset, loading, syncing, period, error, refreshState } = useStore();

  // 10/12 (cong-thuc-van-hanh): 1 lần gọi computeOperatingFlowSummary thay
  // cho 2 lần gọi computeDashboardSummary + computeCashbookSummary riêng —
  // hàm mới chỉ đọc 2 hàm cũ nên số không đổi, chỉ khỏi tính 2 lần.
  const flow = useMemo(() => {
    if (!dataset) return null;
    return computeOperatingFlowSummary(dataset.products, dataset.orders, dataset.tickets, dataset.cash, period);
  }, [dataset, period]);

  const dash = flow?.dashboard ?? null;
  const cashbookCheck = flow?.cashbook ?? null;

  // Đợt v2.0: danh sách món sắp hết cho thẻ "Món sắp hết" (cả 2 dashboard).
  const lowStockList = useMemo(
    () => (dataset ? lowStockItems(dataset.products) : []),
    [dataset],
  );

  // Chart Dashboard web (Finance 5.0, mẫu HTML 12/12): LUÔN 12 cột tháng
  // của năm đang chọn — dùng đúng nguồn số tháng của kỳ "Cả năm" (cùng hàm
  // computeOperatingFlowSummary, period month "all"), không dùng cột ngày
  // khi chọn tháng cụ thể. Chỉ Dashboard web dùng (prop yearChart); nhánh
  // native không đụng (không đọc yearChart).
  const yearFlow = useMemo(() => {
    if (!dataset) return null;
    return computeOperatingFlowSummary(dataset.products, dataset.orders, dataset.tickets, dataset.cash, {
      ...period,
      month: "all",
    });
  }, [dataset, period]);
  const yearChart = yearFlow?.dashboard?.chart ?? [];

  // Web (Windows, Finance 5.0 — mẫu anh gửi 12/12): Dashboard mới có
  // sidebar + hero + KPI + flow + chart + activity, số thật từ store.
  // Đặt SAU mọi hook/memo để không đổi thứ tự hook; Android đi tiếp
  // layout cũ bên dưới, không đụng.
  if (Platform.OS === "web") {
    return (
      <AdminOnlyGate>
        <DashboardWeb
          dash={dash}
          yearChart={yearChart}
          reconciled={cashbookCheck?.reconciled ?? false}
          lowStockCount={flow?.totals.lowStockCount ?? 0}
          lowStockItems={lowStockList}
          refundedTotal={flow?.totals.refundedTotal ?? 0}
          storeName={dataset?.storeName || "Tiệm Máy"}
          loading={loading}
          syncing={syncing}
          refreshState={refreshState}
        />
      </AdminOnlyGate>
    );
  }

  // Dashboard chứa lời/két/nợ/vốn kho nên chỉ ADMIN (AdminOnlyGate chặn
  // cả đường URL trực tiếp; tab Tổng quan cũng ẩn với SALES ở _layout).
  // Android (native): layout mẫu 2 Retail Flow (anh chốt 12/12) — component
  // riêng app/components/dashboard-android.tsx; nhánh web ở trên giữ nguyên.
  return (
    <AdminOnlyGate>
      <DashboardAndroid
        dash={dash}
        cashbook={cashbookCheck}
        totals={flow?.totals ?? null}
        lowStockItems={lowStockList}
        storeName={dataset?.storeName || "Tiệm Máy"}
        loading={loading}
        syncing={syncing}
        hasData={!!dataset}
        error={error}
        refreshState={refreshState}
      />
    </AdminOnlyGate>
  );
}
