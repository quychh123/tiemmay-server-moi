import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import {
  normalizeRenderUrl,
  renderCallJson,
  renderFetchState,
  renderLogin,
  type RenderServerConfig,
} from "@/lib/render-client";
import {
  todayYmd,
  type CashCategory,
  type CashbookMonthMode,
  type DiscountMode,
  type PaymentMethod,
  type PeriodFilter,
  type ProductKind,
  type StoreDataset,
  type TicketPart,
  type TicketPaymentIntent,
  type TicketStatus,
} from "@/shared/money-engine";

const RENDER_CFG_KEY = "tiemmay.render.config.v1";

const DEFAULT_RENDER_CFG: RenderServerConfig = {
  enabled: false,
  serverName: "Tiệm Máy Server Mới",
  baseUrl: "",
  username: "",
  token: null,
};

interface ToastMessage {
  id: number;
  type: "success" | "error" | "info";
  text: string;
}

interface StoreContextValue {
  dataset: StoreDataset | null;
  loading: boolean;
  syncing: boolean;
  error: string | null;
  period: PeriodFilter;
  setPeriod: (p: PeriodFilter) => void;
  cashbookMode: CashbookMonthMode;
  setCashbookMode: (m: CashbookMonthMode) => void;
  renderConfig: RenderServerConfig;
  isRenderMode: boolean;
  toast: ToastMessage | null;
  notify: (type: ToastMessage["type"], text: string) => void;
  clearToast: () => void;
  refreshState: () => Promise<void>;
  connectRenderServer: (baseUrl: string, username: string, password: string, serverName?: string) => Promise<{ username: string; displayName: string; role: "ADMIN" | "SALES" }>;
  disconnectRenderServer: () => Promise<void>;

  // Nghiệp vụ cửa hàng
  checkout: (input: {
    items: Array<{
      productId?: string | null;
      ticketId?: string | null;
      name?: string;
      price?: number;
      cost?: number;
      qty: number;
      warrantyId?: string;
    }>;
    customerName?: string;
    customerPhone?: string;
    method: PaymentMethod;
    note?: string;
    date?: string;
    discountMode?: DiscountMode;
    discountInput?: number;
    paidAmount?: number;
    dueDate?: string | null;
  }) => Promise<void>;
  addOrderPayment: (input: {
    orderId: string;
    amount: number;
    method: PaymentMethod;
    date?: string;
    note?: string;
  }) => Promise<void>;
  cancelOrder: (input: { orderId: string; reason?: string }) => Promise<void>;
  refundOrder: (input: {
    orderId: string;
    amount: number;
    method: PaymentMethod;
    date?: string;
    note?: string;
  }) => Promise<void>;
  unrefundOrder: (input: { orderId: string; expectedRev?: number }) => Promise<void>;
  cancelTicket: (input: {
    ticketId: string;
    refundAmount?: number;
    method?: PaymentMethod;
    reason: string;
    date?: string;
  }) => Promise<void>;
  deleteTicket: (input: { ticketId: string }) => Promise<void>;

  createTicket: (input: {
    model: string;
    imei?: string;
    color?: string;
    customerName?: string;
    customerPhone?: string;
    intake?: string;
    note?: string;
    unlockPassword?: string;
    conditionTags?: string[];
    accessories?: string[];
    repairDirection?: string;
    parts?: TicketPart[];
    laborFee?: number;
    price?: number;
    warrantyMonths?: number;
    warrantyTest7?: boolean;
    expectedReturnDate?: string | null;
    date?: string;
  }) => Promise<void>;
  updateTicket: (input: {
    ticketId: string;
    model?: string;
    imei?: string;
    color?: string;
    customerName?: string;
    customerPhone?: string;
    intake?: string;
    note?: string;
    unlockPassword?: string;
    parts?: TicketPart[];
    laborFee?: number;
    price?: number;
    warrantyMonths?: number;
    warrantyTest7?: boolean;
  }) => Promise<void>;
  updateTicketStatus: (input: {
    ticketId: string;
    status: Exclude<TicketStatus, "cancelled">;
    paymentIntent?: TicketPaymentIntent;
    paidAmount?: number;
    dueDate?: string | null;
    warrantyMonths?: number;
    warrantyTest7?: boolean;
    returnDate?: string;
  }) => Promise<void>;
  addTicketPayment: (input: {
    ticketId: string;
    amount: number;
    method: PaymentMethod;
    date?: string;
    note?: string;
  }) => Promise<void>;

  upsertProduct: (input: {
    id?: string;
    name: string;
    kind: ProductKind;
    sku?: string;
    model?: string;
    brand?: string;
    color?: string;
    imei?: string;
    cost: number;
    price: number;
    qty: number;
    note?: string;
  }) => Promise<void>;

  addManualCash: (input: {
    kind: "thu" | "chi";
    amount: number;
    method: PaymentMethod;
    category: CashCategory;
    note: string;
    date?: string;
  }) => Promise<void>;
  deleteManualCash: (cashId: string) => Promise<void>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const nowYmd = todayYmd();
  const [period, setPeriod] = useState<PeriodFilter>({
    year: Number(nowYmd.slice(0, 4)),
    month: Number(nowYmd.slice(5, 7)),
  });
  const [cashbookMode, setCashbookMode] = useState<CashbookMonthMode>("collect");
  const [renderConfig, setRenderConfig] = useState<RenderServerConfig>(DEFAULT_RENDER_CFG);
  const [renderDataset, setRenderDataset] = useState<StoreDataset | null>(null);
  const [renderLoading, setRenderLoading] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((type: ToastMessage["type"], text: string) => {
    setToast({ id: Date.now(), type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  // Khôi phục cấu hình kết nối Server Render đã lưu (nếu có)
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(RENDER_CFG_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw) as Partial<RenderServerConfig>;
        if (parsed.enabled && parsed.baseUrl && parsed.token) {
          setRenderConfig({
            enabled: true,
            serverName: parsed.serverName || "Tiệm Máy Server Mới",
            baseUrl: normalizeRenderUrl(parsed.baseUrl),
            username: parsed.username || "",
            token: parsed.token,
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const isRenderMode = Boolean(renderConfig.enabled && renderConfig.baseUrl && renderConfig.token);

  const stateQuery = trpc.tiemmay.getState.useQuery(undefined, {
    // Render cũ chỉ có REST; không gọi tRPC trước khi người dùng đăng nhập.
    // Dữ liệu Render được nạp sau login bằng GET /api/state.
    enabled: false,
    refetchOnWindowFocus: false,
  });

  const utils = trpc.useUtils();
  const checkoutMut = trpc.tiemmay.checkout.useMutation();
  const addOrderPayMut = trpc.tiemmay.addOrderPayment.useMutation();
  const cancelOrderMut = trpc.tiemmay.cancelOrder.useMutation();
  const refundOrderMut = trpc.tiemmay.refundOrder.useMutation();
  const unrefundOrderMut = trpc.tiemmay.unrefundOrder.useMutation();
  const createTicketMut = trpc.tiemmay.createTicket.useMutation();
  const updateTicketMut = trpc.tiemmay.updateTicket.useMutation();
  const updateTicketStatusMut = trpc.tiemmay.updateTicketStatus.useMutation();
  const addTicketPayMut = trpc.tiemmay.addTicketPayment.useMutation();
  const cancelTicketMut = trpc.tiemmay.cancelTicket.useMutation();
  const deleteTicketMut = trpc.tiemmay.deleteTicket.useMutation();
  const upsertProductMut = trpc.tiemmay.upsertProduct.useMutation();
  const addManualCashMut = trpc.tiemmay.addManualCash.useMutation();
  const deleteManualCashMut = trpc.tiemmay.deleteManualCash.useMutation();

  const refreshState = useCallback(async () => {
    setSyncing(true);
    setRenderError(null);
    try {
      if (isRenderMode && renderConfig.token) {
        setRenderLoading(true);
        const ds = await renderFetchState(renderConfig.baseUrl, renderConfig.token);
        setRenderDataset(ds);
      } else {
        await utils.tiemmay.getState.invalidate();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể đồng bộ dữ liệu.";
      setRenderError(msg);
      notify("error", msg);
    } finally {
      setRenderLoading(false);
      setSyncing(false);
    }
  }, [isRenderMode, notify, renderConfig.baseUrl, renderConfig.token, utils.tiemmay.getState]);

  useEffect(() => {
    if (isRenderMode) {
      void refreshState();
    }
  }, [isRenderMode, refreshState]);

  const connectRenderServer = useCallback(
    async (baseUrl: string, username: string, password: string, serverName?: string) => {
      setSyncing(true);
      setRenderError(null);
      try {
        const cleanUrl = normalizeRenderUrl(baseUrl);
        const cleanName = String(serverName || "").trim() || "Tiệm Máy Server Mới";
        const { token, user } = await renderLogin(cleanUrl, username, password);
        const ds = await renderFetchState(cleanUrl, token);
        const cfg: RenderServerConfig = {
          enabled: true,
          serverName: cleanName,
          baseUrl: cleanUrl,
          username: user.username,
          token,
        };
        setRenderConfig(cfg);
        setRenderDataset(ds);
        await AsyncStorage.setItem(RENDER_CFG_KEY, JSON.stringify(cfg));
        notify("success", `Đã kết nối ${cleanName} (${cleanUrl}) · ${ds.orders.length} đơn hàng.`);
        const isAdmin = user.roles.some((role) => ["admin", "kho", "ADMIN"].includes(String(role).toLowerCase()));
        return {
          token,
          username: user.username,
          displayName: user.username,
          role: isAdmin ? ("ADMIN" as const) : ("SALES" as const),
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Không thể kết nối máy chủ Render.";
        setRenderError(msg);
        notify("error", msg);
        throw err;
      } finally {
        setSyncing(false);
      }
    },
    [notify],
  );

  const disconnectRenderServer = useCallback(async () => {
    setRenderConfig(DEFAULT_RENDER_CFG);
    setRenderDataset(null);
    setRenderError(null);
    await AsyncStorage.removeItem(RENDER_CFG_KEY);
    await utils.tiemmay.getState.invalidate();
    notify("info", "Đã chuyển về Kho dữ liệu nội bộ (MySQL) của ứng dụng.");
  }, [notify, utils.tiemmay.getState]);

  // Helper bọc mutation cho cả 2 chế độ (Built-in tRPC & Render REST)
  const runAction = useCallback(
    async (fn: () => Promise<void>, okMsg?: string) => {
      setSyncing(true);
      try {
        await fn();
        if (okMsg) notify("success", okMsg);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Thao tác thất bại.";
        notify("error", msg);
        throw err;
      } finally {
        setSyncing(false);
      }
    },
    [notify],
  );

  const checkout: StoreContextValue["checkout"] = useCallback(
    (input) =>
      runAction(async () => {
        if (isRenderMode && renderConfig.token) {
          await renderCallJson(renderConfig.baseUrl, renderConfig.token, "/api/checkout", "POST", input);
          await refreshState();
        } else {
          const res = await checkoutMut.mutateAsync(input);
          utils.tiemmay.getState.setData(undefined, res.state);
        }
      }, "Đã tạo đơn hàng thành công."),
    [checkoutMut, isRenderMode, refreshState, renderConfig.baseUrl, renderConfig.token, runAction, utils.tiemmay.getState],
  );

  const addOrderPayment: StoreContextValue["addOrderPayment"] = useCallback(
    (input) =>
      runAction(async () => {
        if (isRenderMode && renderConfig.token) {
          await renderCallJson(
            renderConfig.baseUrl,
            renderConfig.token,
            `/api/orders/${encodeURIComponent(input.orderId)}/payments`,
            "POST",
            input,
          );
          await refreshState();
        } else {
          const res = await addOrderPayMut.mutateAsync(input);
          utils.tiemmay.getState.setData(undefined, res.state);
        }
      }, "Đã ghi nhận đợt thu tiền cho đơn."),
    [addOrderPayMut, isRenderMode, refreshState, renderConfig.baseUrl, renderConfig.token, runAction, utils.tiemmay.getState],
  );

  const cancelOrder: StoreContextValue["cancelOrder"] = useCallback(
    (input) =>
      runAction(async () => {
        if (isRenderMode && renderConfig.token) {
          await renderCallJson(
            renderConfig.baseUrl,
            renderConfig.token,
            `/api/orders/${encodeURIComponent(input.orderId)}/cancel`,
            "POST",
            { reason: input.reason },
          );
          await refreshState();
        } else {
          const res = await cancelOrderMut.mutateAsync(input);
          utils.tiemmay.getState.setData(undefined, res.state);
        }
      }, "Đã hủy đơn hàng và hoàn lại tồn kho."),
    [cancelOrderMut, isRenderMode, refreshState, renderConfig.baseUrl, renderConfig.token, runAction, utils.tiemmay.getState],
  );

  const refundOrder: StoreContextValue["refundOrder"] = useCallback(
    (input) =>
      runAction(async () => {
        if (isRenderMode && renderConfig.token) {
          await renderCallJson(
            renderConfig.baseUrl,
            renderConfig.token,
            `/api/orders/${encodeURIComponent(input.orderId)}/refund`,
            "POST",
            input,
          );
          await refreshState();
        } else {
          const res = await refundOrderMut.mutateAsync(input);
          utils.tiemmay.getState.setData(undefined, res.state);
        }
      }, "Đã ghi nhận hoàn tiền vào sổ quỹ."),
    [isRenderMode, refreshState, refundOrderMut, renderConfig.baseUrl, renderConfig.token, runAction, utils.tiemmay.getState],
  );

  const unrefundOrder: StoreContextValue["unrefundOrder"] = useCallback(
    (input) =>
      runAction(async () => {
        if (isRenderMode && renderConfig.token) {
          await renderCallJson(
            renderConfig.baseUrl,
            renderConfig.token,
            `/api/orders/${encodeURIComponent(input.orderId)}/unrefund`,
            "POST",
            { expectedRev: input.expectedRev },
          );
          await refreshState();
        } else {
          const res = await unrefundOrderMut.mutateAsync(input);
          utils.tiemmay.getState.setData(undefined, res.state);
        }
      }, "Đã khôi phục đơn hoàn tiền, trừ lại tồn kho & xóa dòng chi hoàn."),
    [isRenderMode, refreshState, renderConfig.baseUrl, renderConfig.token, runAction, unrefundOrderMut, utils.tiemmay.getState],
  );

  const createTicket: StoreContextValue["createTicket"] = useCallback(
    (input) =>
      runAction(async () => {
        if (isRenderMode && renderConfig.token) {
          await renderCallJson(renderConfig.baseUrl, renderConfig.token, "/api/tickets", "POST", input);
          await refreshState();
        } else {
          const res = await createTicketMut.mutateAsync(input);
          utils.tiemmay.getState.setData(undefined, res.state);
        }
      }, "Đã tiếp nhận phiếu sửa chữa mới."),
    [createTicketMut, isRenderMode, refreshState, renderConfig.baseUrl, renderConfig.token, runAction, utils.tiemmay.getState],
  );

  const updateTicket: StoreContextValue["updateTicket"] = useCallback(
    (input) =>
      runAction(async () => {
        if (isRenderMode && renderConfig.token) {
          await renderCallJson(
            renderConfig.baseUrl,
            renderConfig.token,
            `/api/tickets/${encodeURIComponent(input.ticketId)}`,
            "PUT",
            input,
          );
          await refreshState();
        } else {
          const res = await updateTicketMut.mutateAsync(input);
          utils.tiemmay.getState.setData(undefined, res.state);
        }
      }, "Đã cập nhật phiếu sửa chữa & linh kiện."),
    [isRenderMode, refreshState, renderConfig.baseUrl, renderConfig.token, runAction, updateTicketMut, utils.tiemmay.getState],
  );

  const updateTicketStatus: StoreContextValue["updateTicketStatus"] = useCallback(
    (input) =>
      runAction(async () => {
        if (isRenderMode && renderConfig.token) {
          await renderCallJson(
            renderConfig.baseUrl,
            renderConfig.token,
            `/api/tickets/${encodeURIComponent(input.ticketId)}/status`,
            "POST",
            input,
          );
          await refreshState();
        } else {
          const res = await updateTicketStatusMut.mutateAsync(input);
          utils.tiemmay.getState.setData(undefined, res.state);
        }
      }, "Đã cập nhật trạng thái phiếu sửa."),
    [isRenderMode, refreshState, renderConfig.baseUrl, renderConfig.token, runAction, updateTicketStatusMut, utils.tiemmay.getState],
  );

  const addTicketPayment: StoreContextValue["addTicketPayment"] = useCallback(
    (input) =>
      runAction(async () => {
        if (isRenderMode && renderConfig.token) {
          await renderCallJson(
            renderConfig.baseUrl,
            renderConfig.token,
            `/api/tickets/${encodeURIComponent(input.ticketId)}/payments`,
            "POST",
            input,
          );
          await refreshState();
        } else {
          const res = await addTicketPayMut.mutateAsync(input);
          utils.tiemmay.getState.setData(undefined, res.state);
        }
      }, "Đã ghi nhận thu tiền phiếu sửa."),
    [addTicketPayMut, isRenderMode, refreshState, renderConfig.baseUrl, renderConfig.token, runAction, utils.tiemmay.getState],
  );

  const cancelTicket: StoreContextValue["cancelTicket"] = useCallback(
    (input) =>
      runAction(async () => {
        if (isRenderMode) {
          throw new Error("API Render hiện tại chưa có chức năng Hủy phiếu. Hãy triển khai server mới trước khi dùng chức năng này.");
        }
        const res = await cancelTicketMut.mutateAsync(input);
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã hủy phiếu, ghi nhận hoàn tiền và hoàn kho."),
    [cancelTicketMut, isRenderMode, runAction, utils.tiemmay.getState],
  );

  const deleteTicket: StoreContextValue["deleteTicket"] = useCallback(
    (input) =>
      runAction(async () => {
        if (isRenderMode) {
          await renderCallJson(
            renderConfig.baseUrl,
            renderConfig.token!,
            `/api/tickets/${encodeURIComponent(input.ticketId)}`,
            "DELETE",
            {},
          );
          await refreshState();
          return;
        }
        const res = await deleteTicketMut.mutateAsync(input);
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã xóa phiếu và chuyển giao dịch liên đới sang trạng thái hủy để giữ audit."),
    [deleteTicketMut, isRenderMode, refreshState, renderConfig.baseUrl, renderConfig.token, runAction, utils.tiemmay.getState],
  );

  const upsertProduct: StoreContextValue["upsertProduct"] = useCallback(
    (input) =>
      runAction(async () => {
        if (isRenderMode && renderConfig.token) {
          const path = input.id ? `/api/products/${encodeURIComponent(input.id)}` : "/api/products";
          await renderCallJson(renderConfig.baseUrl, renderConfig.token, path, input.id ? "PUT" : "POST", input);
          await refreshState();
        } else {
          const res = await upsertProductMut.mutateAsync(input);
          utils.tiemmay.getState.setData(undefined, res.state);
        }
      }, input.id ? "Đã cập nhật sản phẩm." : "Đã thêm sản phẩm vào kho."),
    [isRenderMode, refreshState, renderConfig.baseUrl, renderConfig.token, runAction, upsertProductMut, utils.tiemmay.getState],
  );

  const addManualCash: StoreContextValue["addManualCash"] = useCallback(
    (input) =>
      runAction(async () => {
        if (isRenderMode && renderConfig.token) {
          await renderCallJson(renderConfig.baseUrl, renderConfig.token, "/api/cash", "POST", input);
          await refreshState();
        } else {
          const res = await addManualCashMut.mutateAsync(input);
          utils.tiemmay.getState.setData(undefined, res.state);
        }
      }, "Đã ghi dòng sổ quỹ mới."),
    [addManualCashMut, isRenderMode, refreshState, renderConfig.baseUrl, renderConfig.token, runAction, utils.tiemmay.getState],
  );

  const deleteManualCash: StoreContextValue["deleteManualCash"] = useCallback(
    (cashId) =>
      runAction(async () => {
        if (isRenderMode && renderConfig.token) {
          await renderCallJson(
            renderConfig.baseUrl,
            renderConfig.token,
            `/api/cash/${encodeURIComponent(cashId)}`,
            "DELETE",
          );
          await refreshState();
        } else {
          const nextState = await deleteManualCashMut.mutateAsync({ cashId });
          utils.tiemmay.getState.setData(undefined, nextState);
        }
      }, "Đã xóa dòng sổ quỹ thủ công."),
    [deleteManualCashMut, isRenderMode, refreshState, renderConfig.baseUrl, renderConfig.token, runAction, utils.tiemmay.getState],
  );

  const dataset = isRenderMode ? renderDataset : (stateQuery.data ?? null);
  const loading = isRenderMode ? renderLoading && !renderDataset : stateQuery.isLoading;
  const error = isRenderMode ? renderError : stateQuery.error?.message ?? null;

  const value = useMemo<StoreContextValue>(
    () => ({
      dataset,
      loading,
      syncing,
      error,
      period,
      setPeriod,
      cashbookMode,
      setCashbookMode,
      renderConfig,
      isRenderMode,
      toast,
      notify,
      clearToast: () => setToast(null),
      refreshState,
      connectRenderServer,
      disconnectRenderServer,
      checkout,
      addOrderPayment,
      cancelOrder,
      refundOrder,
      unrefundOrder,
      cancelTicket,
      deleteTicket,
      createTicket,
      updateTicket,
      updateTicketStatus,
      addTicketPayment,
      upsertProduct,
      addManualCash,
      deleteManualCash,
    }),
    [
      addManualCash,
      addOrderPayment,
      addTicketPayment,
      cancelTicket,
      deleteTicket,
      cancelOrder,
      cashbookMode,
      checkout,
      connectRenderServer,
      createTicket,
      dataset,
      deleteManualCash,
      disconnectRenderServer,
      error,
      isRenderMode,
      loading,
      notify,
      period,
      refreshState,
      refundOrder,
      renderConfig,
      syncing,
      toast,
      unrefundOrder,
      updateTicket,
      updateTicketStatus,
      upsertProduct,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
