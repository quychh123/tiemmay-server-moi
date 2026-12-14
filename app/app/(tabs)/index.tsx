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

  // Web Windows áp nguyên demo tổng hợp mới 14/12; Android giữ DashboardAndroid.
  if (Platform.OS === "web") {
    return (
      <AdminOnlyGate>
        <DashboardWeb dash={dash} loading={loading} />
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
