import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import * as Auth from "@/lib/_core/auth";
import { getSelectedServerId } from "@/lib/server-select";
import {
  datasetCacheStorage,
  loadDatasetCache,
  saveDatasetCache,
} from "@/lib/dataset-cache";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import {
  todayYmd,
  type CashCategory,
  type CashbookMonthMode,
  type DiscountMode,
  type PaymentMethod,
  type PeriodFilter,
  type ProductKind,
  type StoreDataset,
  type TicketMachine,
  type TicketPart,
  type TicketPaymentIntent,
  type TicketStatus,
} from "@/shared/money-engine";

// L1 vòng 2 (10/12): sinh khóa chống trùng mới cho mỗi lần bấm/submit —
// 1 key cho 1 lần bấm; retry cùng request dùng lại key đó (caller giữ key).
// 13/12 (thanh toán phiếu): modal Trả máy / Thu tiền phiếu sinh key lúc mở
// modal và giữ key đó cho mọi lần bấm Xác nhận trong cùng modal.
export const newIdemKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// Khóa cấu hình máy chủ cũ đã lưu trước đây (nếu có). Không còn code nào
// đọc khóa này nữa — chỉ xóa cho sạch để nó không bao giờ kích hoạt lại.
const RENDER_CFG_KEY = "tiemmay.render.config.v1";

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
  toast: ToastMessage | null;
  notify: (type: ToastMessage["type"], text: string) => void;
  clearToast: () => void;
  refreshState: () => Promise<void>;
  /** Rà unslop 18/12: xóa cache dataset khi đổi/đăng nhập/đăng xuất tài
   * khoản — dataset ADMIN (đầy vốn) không được ở lại cho SALES nếu
   * refreshState lỗi/chưa xong. */
  clearState: () => void;
  /** Mở app nhanh 18/12: hiện dataset cache của đúng tài khoản này
   * (nếu có) trước khi refreshState làm mới nền. Trả true nếu có cache. */
  showCachedDataset: (username: string, role: unknown) => Promise<boolean>;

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
    /** L1 (13/12, N1): khóa chống checkout trùng — provider tự sinh mỗi lần bấm nếu không có. */
    idempotencyKey?: string;
    botDraftId?: string;
  }) => Promise<{ ref: string; id: string }>;
  addOrderPayment: (input: {
    orderId: string;
    amount: number;
    method: PaymentMethod;
    date?: string;
    note?: string;
    // v6: ghi chú điều chỉnh riêng — bắt buộc khi thu vượt nợ (chỉ ADMIN).
    adjustmentNote?: string;
    /** L1 (09/12): khóa chống thu trùng — provider tự sinh UUID mỗi lần bấm nếu không có. */
    idempotencyKey?: string;
  }) => Promise<void>;
  cancelOrder: (input: { orderId: string; reason?: string }) => Promise<void>;
  // LK3 (07/12) — xóa hẳn đơn ghi nhầm (đơn + dòng tiền của đơn biến mất).
  deleteOrder: (input: { orderId: string }) => Promise<void>;
  // Xóa hẳn món hàng (08/12): chỉ ADMIN, theo luật cũ DELETE /api/products/:id.
  deleteProduct: (input: { productId: string }) => Promise<void>;
  refundOrder: (input: {
    orderId: string;
    amount: number;
    method: PaymentMethod;
    date?: string;
    note?: string;
    // v6: loại hoàn — "cash" (không trả hàng) hoặc "return" (gắn hàng trả).
    kind?: "cash" | "return";
    linkedReturnedItemId?: string | null;
    reason?: string;
    /** L1 vòng 2 (10/12): khóa chống hoàn trùng — provider tự sinh UUID mỗi lần bấm nếu không có. */
    idempotencyKey?: string;
  }) => Promise<void>;
  // v6: trả hàng 1 phần (ADMIN) — giảm tổng phải thu + hoàn kho + RefundEvent kind="return".
  returnOrderItems: (input: {
    orderId: string;
    returnedAmount: number;
    refundAmount?: number;
    method?: PaymentMethod;
    reason?: string;
    items?: Array<{ productId: string; qty: number }>;
    /** L1 vòng 2 (10/12): khóa chống hoàn trùng (phần hoàn kèm) — provider tự sinh mỗi lần bấm nếu không có. */
    idempotencyKey?: string;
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
    model?: string;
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
    discount?: number;
    warrantyMonths?: number;
    warrantyTest7?: boolean;
    expectedReturnDate?: string | null;
    date?: string;
    /** 12/12 phiếu nhiều máy: có machines thì model legacy không bắt buộc. */
    machines?: Array<Omit<TicketMachine, "id"> & { id?: string }>;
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
    date?: string;
    parts?: TicketPart[];
    laborFee?: number;
    price?: number;
    discount?: number;
    warrantyMonths?: number;
    warrantyTest7?: boolean;
    /** 12/12 phiếu nhiều máy. */
    machines?: Array<Omit<TicketMachine, "id"> & { id?: string }>;
    expectedRev?: number;
  }) => Promise<void>;
  updateTicketStatus: (input: {
    ticketId: string;
    status: Exclude<TicketStatus, "cancelled">;
    idempotencyKey?: string;
  }) => Promise<void>;
  addTicketPayment: (input: {
    ticketId: string;
    amount: number;
    method: PaymentMethod;
    date?: string;
    note?: string;
    /** L1 (13/12, N2): khóa chống thu trùng — modal sinh lúc mở, giữ cho mọi lần bấm trong cùng modal. */
    idempotencyKey?: string;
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
    // Đợt 20/12: loại cường lực ("thuong"/"cnt") — router/server đã nhận
    // từ 08/12, provider thiếu trường nên form Bán nhanh không gửi được.
    type?: string;
    cost: number;
    price: number;
    qty: number;
    note?: string;
    expectedRev?: number;
  }) => Promise<void>;

  /** Yêu cầu khách app riêng: xác nhận phiếu nháp / bỏ qua nháp / ảnh ADMIN. */
  confirmBotTicketDraft: (draftId: string) => Promise<void>;
  cancelBotDraft: (draftId: string, kind: "order" | "ticket") => Promise<void>;
  setProductImage: (input: {
    productId: string;
    image: { mimeType: "image/jpeg" | "image/png" | "image/webp"; dataBase64: string } | null;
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
  /** Đợt 3 tab 14/12: nút "+ Thu / Chi sổ quỹ" ở Giao dịch đặt cờ này,
   * Sổ quỹ mở modal ghi tay khi thấy cờ rồi tự xóa. */
  manualCashAddRequested: boolean;
  setManualCashAddRequested: (v: boolean) => void;
}

// Fix lag ky 18/12: tach context ky khoi context du lieu. Truoc day doi
// Thang/Tuan/Ca nam lam value doi -> MOI man mount san (ke ca Ban nhanh
// 3.2k dong, Kho, Khach no khong dung ky) rerender + tinh lai summary
// man an, khoa JS thread 325-516ms (probe throttle 4x, data clone nho)
// nen lens dung im ~0,5s moi truot. Man khong dung ky dung useStoreData()
// thi khong rerender khi doi ky; useStore() giu nguyen API cu (gop 2 ctx).
type StoreDataValue = Omit<StoreContextValue, "period" | "setPeriod" | "cashbookMode" | "setCashbookMode">;
type PeriodValue = Pick<StoreContextValue, "period" | "setPeriod" | "cashbookMode" | "setCashbookMode">;
const StoreContext = createContext<StoreDataValue | null>(null);
const PeriodContext = createContext<PeriodValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const nowYmd = todayYmd();
  const [period, setPeriodState] = useState<PeriodFilter>({
    year: Number(nowYmd.slice(0, 4)),
    month: Number(nowYmd.slice(5, 7)),
  });
  // Fix lag kỳ 18/12: đổi kỳ là render nặng (summary + list các màn dùng
  // kỳ). startTransition cắt lát render để lens/chạm phản hồi trước,
  // không khóa JS thread 1 frame dài; số vẫn cập nhật ngay khi xong.
  const setPeriod = useCallback((next: PeriodFilter) => {
    startTransition(() => setPeriodState(next));
  }, []);
  const [cashbookMode, setCashbookMode] = useState<CashbookMonthMode>("collect");
  const [manualCashAddRequested, setManualCashAddRequested] = useState(false);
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

  // Đường kết nối máy chủ cũ (legacy Render REST) đã cắt hẳn (07/12).
  // Xóa cấu hình legacy đã lưu trước đây (nếu có) để nó không bao giờ
  // tự kích hoạt lại chế độ Render và fetch thẳng máy chủ cũ từ trình duyệt.
  useEffect(() => {
    AsyncStorage.removeItem(RENDER_CFG_KEY).catch(() => {});
  }, []);

  const stateQuery = trpc.tiemmay.getState.useQuery(undefined, {
    // Không gọi tRPC trước khi người dùng đăng nhập.
    enabled: false,
    refetchOnWindowFocus: false,
  });

  const utils = trpc.useUtils();
  const checkoutMut = trpc.tiemmay.checkout.useMutation();
  const addOrderPayMut = trpc.tiemmay.addOrderPayment.useMutation();
  const cancelOrderMut = trpc.tiemmay.cancelOrder.useMutation();
  const deleteOrderMut = trpc.tiemmay.deleteOrder.useMutation();
  const refundOrderMut = trpc.tiemmay.refundOrder.useMutation();
  const returnOrderItemsMut = trpc.tiemmay.returnOrderItems.useMutation();
  const unrefundOrderMut = trpc.tiemmay.unrefundOrder.useMutation();
  const createTicketMut = trpc.tiemmay.createTicket.useMutation();
  const updateTicketMut = trpc.tiemmay.updateTicket.useMutation();
  const updateTicketStatusMut = trpc.tiemmay.updateTicketStatus.useMutation();
  const addTicketPayMut = trpc.tiemmay.addTicketPayment.useMutation();
  const cancelTicketMut = trpc.tiemmay.cancelTicket.useMutation();
  const deleteTicketMut = trpc.tiemmay.deleteTicket.useMutation();
  const upsertProductMut = trpc.tiemmay.upsertProduct.useMutation();
  const deleteProductMut = trpc.tiemmay.deleteProduct.useMutation();
  const addManualCashMut = trpc.tiemmay.addManualCash.useMutation();
  const deleteManualCashMut = trpc.tiemmay.deleteManualCash.useMutation();
  const confirmBotTicketMut = trpc.tiemmay.confirmBotTicketDraft.useMutation();
  const cancelBotDraftMut = trpc.tiemmay.cancelBotDraft.useMutation();
  const setProductImageMut = trpc.tiemmay.setProductImage.useMutation();

  const refreshState = useCallback(async () => {
    setSyncing(true);
    try {
      // getState chạy với enabled:false (không gọi trước khi đăng nhập),
      // nên invalidate() KHÔNG nạp được dữ liệu: TanStack chỉ refetch
      // query đang active, còn query disabled thì invalidate là no-op
      // im lặng (đã kiểm chứng với @tanstack/react-query 5.90.12).
      // refetch() thì fetch thật kể cả khi query đang disabled — đây là
      // đường nạp dữ liệu duy nhất sau đăng nhập nội bộ (và cho kéo làm
      // mới ở các tab). Giữ enabled:false để app mở lên chưa đăng nhập
      // thì không bắn request 401 vô ích.
      await stateQuery.refetch();
    } catch (err) {
      const msg = toVietnameseErrorMessage(err, "Không thể đồng bộ dữ liệu.");
      notify("error", msg);
    } finally {
      setSyncing(false);
    }
  }, [notify, stateQuery.refetch]);

  const clearState = useCallback(() => {
    // Checker NO-GO 18/12: setData(undefined, undefined) là NO-OP trong
    // React Query (dataset ADMIN đầy vốn còn nguyên cho SALES nếu refresh
    // chậm/lỗi). reset() đưa query getState về trạng thái đầu (data
    // undefined) đồng bộ; query enabled:false nên reset không tự refetch —
    // refreshState() ngay sau nạp dataset của tài khoản mới bằng token mới.
    void utils.tiemmay.getState.reset(undefined);
  }, [utils.tiemmay.getState]);

  // Dataset lấy từ cache: không lưu lại (tránh gia hạn savedAt cho số cũ
  // mỗi lần mở app khi refresh nền lỗi).
  const cachedDatasetRef = useRef<StoreDataset | null>(null);
  const showCachedDataset = useCallback(
    async (username: string, role: unknown): Promise<boolean> => {
      // Key gắn role (19/12): SALES cùng username không đọc cache ADMIN.
      const cached = await loadDatasetCache(datasetCacheStorage, getSelectedServerId(), username, role);
      if (!cached) return false;
      // Chỉ hiện cache khi chưa có dataset tươi của phiên này; refresh
      // nền ngay sau sẽ ghi đè bằng số mới nhất từ server.
      if (!utils.tiemmay.getState.getData(undefined)) {
        cachedDatasetRef.current = cached;
        utils.tiemmay.getState.setData(undefined, cached);
      }
      return true;
    },
    [utils.tiemmay.getState],
  );

  // Lưu cache mỗi khi dataset tươi về (getState/mutation đều setData vào
  // cùng query), key theo tài khoản đang đăng nhập trên máy chủ đang chọn.
  // SALES lưu dataset đã lược vốn của chính SALES; đổi tài khoản gate đã
  // purge cache tài khoản khác trước khi hiện cache.
  useEffect(() => {
    const data = stateQuery.data;
    if (!data || data === cachedDatasetRef.current) return;
    let alive = true;
    void (async () => {
      const user = await Auth.getLocalUserInfo();
      if (!alive || !user) return;
      await saveDatasetCache(datasetCacheStorage, getSelectedServerId(), user.username, user.role, data);
    })();
    return () => { alive = false; };
  }, [stateQuery.data]);

  // Helper bọc mutation (chỉ còn chế độ tRPC máy chủ mới)
  // Đợt v2.0 (Bán nhanh): generic — trả về kết quả của fn để màn hình dùng
  // được (vd checkout trả { ref, id } cho modal hoàn tất); lỗi vẫn notify
  // + throw như cũ, các action cũ (fn void) không đổi hành vi.
  const runAction = useCallback(
    async <T,>(fn: () => Promise<T>, okMsg?: string): Promise<T> => {
      setSyncing(true);
      try {
        const result = await fn();
        if (okMsg) notify("success", okMsg);
        return result;
      } catch (err) {
        const msg = toVietnameseErrorMessage(err, "Thao tác thất bại.");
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
        // L1 (13/12, N1): sinh key mới mỗi lần bấm để server chặn checkout
        // trùng phiếu; modal giữ key khi retry.
        const res = await checkoutMut.mutateAsync({
          ...input,
          idempotencyKey: input.idempotencyKey ?? newIdemKey(),
        });
        utils.tiemmay.getState.setData(undefined, res.state);
        return { ref: res.order.ref, id: res.order.id };
      }, "Đã tạo đơn hàng thành công."),
    [checkoutMut, runAction, utils.tiemmay.getState],
  );

  const addOrderPayment: StoreContextValue["addOrderPayment"] = useCallback(
    (input) =>
      runAction(async () => {
        // L1 (09/12): sinh UUID mỗi lần bấm để server chặn thu trùng khi
        // bấm 2 lần / retry mạng; không có key thì server dùng key duy nhất theo lần gọi.
        const res = await addOrderPayMut.mutateAsync({
          ...input,
          idempotencyKey: input.idempotencyKey ?? newIdemKey(),
        });
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã ghi nhận đợt thu tiền cho đơn."),
    [addOrderPayMut, runAction, utils.tiemmay.getState],
  );

  const cancelOrder: StoreContextValue["cancelOrder"] = useCallback(
    (input) =>
      runAction(async () => {
        const res = await cancelOrderMut.mutateAsync(input);
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã hủy đơn hàng và hoàn lại tồn kho."),
    [cancelOrderMut, runAction, utils.tiemmay.getState],
  );

  const deleteOrder: StoreContextValue["deleteOrder"] = useCallback(
    (input) =>
      runAction(async () => {
        const res = await deleteOrderMut.mutateAsync(input);
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã xóa hẳn đơn và các dòng sổ quỹ của đơn."),
    [deleteOrderMut, runAction, utils.tiemmay.getState],
  );

  const refundOrder: StoreContextValue["refundOrder"] = useCallback(
    (input) =>
      runAction(async () => {
        // L1 vòng 2 (10/12): sinh key mới mỗi lần bấm như đường thu —
        // đường hoàn trước đây không có key ở tầng nào nên mọi lần hoàn đều
        // rơi vào key nội dung auto và lần hoàn thứ 2 cùng số tiền bị nuốt (B1).
        const res = await refundOrderMut.mutateAsync({
          ...input,
          idempotencyKey: input.idempotencyKey ?? newIdemKey(),
        });
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã ghi nhận hoàn tiền vào sổ quỹ."),
    [refundOrderMut, runAction, utils.tiemmay.getState],
  );

  const returnOrderItems: StoreContextValue["returnOrderItems"] = useCallback(
    (input) =>
      runAction(async () => {
        // L1 vòng 2 (10/12): key cho phần hoàn kèm trả hàng (cùng luật refundOrder).
        const res = await returnOrderItemsMut.mutateAsync({
          ...input,
          idempotencyKey: input.idempotencyKey ?? newIdemKey(),
        });
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã ghi nhận trả hàng và cập nhật tổng đơn."),
    [returnOrderItemsMut, runAction, utils.tiemmay.getState],
  );

  const unrefundOrder: StoreContextValue["unrefundOrder"] = useCallback(
    (input) =>
      runAction(async () => {
        const res = await unrefundOrderMut.mutateAsync(input);
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã khôi phục đơn hoàn tiền, trừ lại tồn kho & xóa dòng chi hoàn."),
    [runAction, unrefundOrderMut, utils.tiemmay.getState],
  );

  const createTicket: StoreContextValue["createTicket"] = useCallback(
    (input) =>
      runAction(async () => {
        const res = await createTicketMut.mutateAsync(input);
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã tiếp nhận phiếu sửa chữa mới."),
    [createTicketMut, runAction, utils.tiemmay.getState],
  );

  const updateTicket: StoreContextValue["updateTicket"] = useCallback(
    (input) =>
      runAction(async () => {
        const res = await updateTicketMut.mutateAsync(input);
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã cập nhật phiếu sửa chữa & linh kiện."),
    [runAction, updateTicketMut, utils.tiemmay.getState],
  );

  const updateTicketStatus: StoreContextValue["updateTicketStatus"] = useCallback(
    (input) =>
      runAction(async () => {
        // 22/12: tra may/thanh toan phieu di qua GIO Ban nhanh (checkout san
        // co duy nhat) — ham nay chi con doi trang thai xu ly thuong
        // (nhan may/dang sua/sua xong), khong con nhanh checkout ngam cua
        // modal Tra may rieng da xoa.
        const res = await updateTicketStatusMut.mutateAsync({
          ...input,
          idempotencyKey: input.idempotencyKey ?? newIdemKey(),
        });
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã cập nhật trạng thái phiếu sửa."),
    [runAction, updateTicketStatusMut, utils.tiemmay.getState],
  );

  const addTicketPayment: StoreContextValue["addTicketPayment"] = useCallback(
    (input) =>
      runAction(async () => {
        // L1 (13/12, N2): sinh key mới mỗi lần bấm để server chặn thu trùng;
        // modal giữ key khi retry.
        const res = await addTicketPayMut.mutateAsync({
          ...input,
          idempotencyKey: input.idempotencyKey ?? newIdemKey(),
        });
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã ghi nhận thu tiền phiếu sửa."),
    [addTicketPayMut, runAction, utils.tiemmay.getState],
  );

  const cancelTicket: StoreContextValue["cancelTicket"] = useCallback(
    (input) =>
      runAction(async () => {
        const res = await cancelTicketMut.mutateAsync(input);
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã hủy phiếu, ghi nhận hoàn tiền và hoàn kho."),
    [cancelTicketMut, runAction, utils.tiemmay.getState],
  );

  const deleteTicket: StoreContextValue["deleteTicket"] = useCallback(
    (input) =>
      runAction(async () => {
        const res = await deleteTicketMut.mutateAsync(input);
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã xóa hẳn phiếu, đơn liên kết và các dòng sổ quỹ liên đới."),
    [deleteTicketMut, runAction, utils.tiemmay.getState],
  );

  const upsertProduct: StoreContextValue["upsertProduct"] = useCallback(
    (input) =>
      runAction(async () => {
        const res = await upsertProductMut.mutateAsync(input);
        utils.tiemmay.getState.setData(undefined, res.state);
      }, input.id ? "Đã cập nhật sản phẩm." : "Đã thêm sản phẩm vào kho."),
    [runAction, upsertProductMut, utils.tiemmay.getState],
  );

  const deleteProduct: StoreContextValue["deleteProduct"] = useCallback(
    (input) =>
      runAction(async () => {
        const res = await deleteProductMut.mutateAsync(input);
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã xóa hẳn món hàng."),
    [deleteProductMut, runAction, utils.tiemmay.getState],
  );

  const addManualCash: StoreContextValue["addManualCash"] = useCallback(
    (input) =>
      runAction(async () => {
        const res = await addManualCashMut.mutateAsync(input);
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã ghi dòng sổ quỹ mới."),
    [addManualCashMut, runAction, utils.tiemmay.getState],
  );

  const deleteManualCash: StoreContextValue["deleteManualCash"] = useCallback(
    (cashId) =>
      runAction(async () => {
        const nextState = await deleteManualCashMut.mutateAsync({ cashId });
        utils.tiemmay.getState.setData(undefined, nextState);
      }, "Đã xóa dòng sổ quỹ thủ công."),
    [deleteManualCashMut, runAction, utils.tiemmay.getState],
  );

  const confirmBotTicketDraft: StoreContextValue["confirmBotTicketDraft"] = useCallback(
    (draftId) =>
      runAction(async () => {
        const res = await confirmBotTicketMut.mutateAsync({ draftId });
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã lưu phiếu sửa từ yêu cầu khách."),
    [confirmBotTicketMut, runAction, utils.tiemmay.getState],
  );

  const cancelBotDraft: StoreContextValue["cancelBotDraft"] = useCallback(
    (draftId, kind) =>
      runAction(async () => {
        const res = await cancelBotDraftMut.mutateAsync({ draftId, kind });
        utils.tiemmay.getState.setData(undefined, res.state);
      }, "Đã bỏ qua yêu cầu khách."),
    [cancelBotDraftMut, runAction, utils.tiemmay.getState],
  );

  const setProductImage: StoreContextValue["setProductImage"] = useCallback(
    (input) =>
      runAction(async () => {
        const res = await setProductImageMut.mutateAsync(input);
        utils.tiemmay.getState.setData(undefined, res.state);
      }, input.image ? "Đã lưu ảnh sản phẩm." : "Đã xóa ảnh sản phẩm."),
    [runAction, setProductImageMut, utils.tiemmay.getState],
  );

  const dataset = stateQuery.data ?? null;
  const loading = stateQuery.isLoading;
  const error = stateQuery.error?.message ?? null;

  const value = useMemo<StoreDataValue>(
    () => ({
      dataset,
      loading,
      syncing,
      error,
      toast,
      notify,
      clearToast: () => setToast(null),
      refreshState,
      clearState,
      showCachedDataset,
      checkout,
      addOrderPayment,
      cancelOrder,
      deleteOrder,
      refundOrder,
      returnOrderItems,
      unrefundOrder,
      cancelTicket,
      deleteTicket,
      createTicket,
      updateTicket,
      updateTicketStatus,
      addTicketPayment,
      upsertProduct,
      deleteProduct,
      confirmBotTicketDraft,
      cancelBotDraft,
      setProductImage,
      addManualCash,
      deleteManualCash,
      manualCashAddRequested,
      setManualCashAddRequested,
    }),
    [
      addManualCash,
      addOrderPayment,
      addTicketPayment,
      cancelTicket,
      deleteTicket,
      cancelOrder,
      deleteOrder,
      cashbookMode,
      checkout,
      confirmBotTicketDraft,
      cancelBotDraft,
      setProductImage,
      createTicket,
      dataset,
      deleteManualCash,
      deleteProduct,
      error,
      loading,
      manualCashAddRequested,
      notify,
      refreshState,
      clearState,
      showCachedDataset,
      refundOrder,
      returnOrderItems,
      syncing,
      toast,
      unrefundOrder,
      updateTicket,
      updateTicketStatus,
      upsertProduct,
    ],
  );

  const periodValue = useMemo<PeriodValue>(
    () => ({ period, setPeriod, cashbookMode, setCashbookMode }),
    [period, cashbookMode],
  );

  return (
    <StoreContext.Provider value={value}>
      <PeriodContext.Provider value={periodValue}>{children}</PeriodContext.Provider>
    </StoreContext.Provider>
  );
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  const periodCtx = useContext(PeriodContext);
  if (!ctx || !periodCtx) throw new Error("useStore must be used inside StoreProvider");
  return { ...ctx, ...periodCtx };
}

/** Man khong dung ky: khong rerender khi doi Thang/Tuan/Ca nam (fix lag 18/12). */
export function useStoreData(): StoreDataValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStoreData must be used inside StoreProvider");
  return ctx;
}
