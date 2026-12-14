import { useRouter } from "expo-router";
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { CounterModeToggle } from "@/components/counter-mode-toggle";
import { MoneyInput } from "@/components/money-input";
import { ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { VietQrModal } from "@/components/vietqr-modal";
import { useBankPaymentQr } from "@/hooks/use-bank-payment-qr";
import { useColors } from "@/hooks/use-colors";
import { SchemeColors } from "@/constants/theme";
import { useShowCost } from "@/lib/counter-mode";
import { newIdemKey, useStore } from "@/lib/store-provider";
import { useIsAdmin } from "@/hooks/use-is-admin";
import {
  amountFromPercent,
  buildTransferContent,
  calcCartDiscount,
  formatVnd,
  isConfiguredStoreBank,
  isPhoneKind,
  isProductSellable,
  isYmd,
  isWarrantyEligible,
  cuongLucTypeLabel,
  matchesSearch,
  maxCartQty,
  percentFromAmount,
  PRODUCT_KIND_LABELS,
  sortAccessoriesInPlace,
  WARRANTY_CHIPS,
  type DiscountMode,
  type PaymentMethod,
  type Product,
} from "@/shared/money-engine";

interface CartLine {
  key: string;
  product: Product | null; // null = Dịch vụ nhanh / món ngoài kho
  name: string;
  kind: string;
  price: number;
  cost: number;
  qty: number;
  warrantyId: string;
}

// Trạng thái UI của khối Giảm giá trong giỏ.
export interface CartDiscountUiState {
  noDiscount: boolean;
  discountMode: DiscountMode;
  discountMoney: number;
  discountPercentText: string;
}

// Trạng thái giảm giá của giỏ mới — "Không giảm", số giảm = 0.
// Dùng cho khởi tạo và cho "Xóa giỏ" (O1, 11/12): giỏ mới không mang
// giảm giá của giỏ cũ.
export const INITIAL_CART_DISCOUNT_UI_STATE: CartDiscountUiState = {
  noDiscount: true,
  discountMode: "money",
  discountMoney: 0,
  discountPercentText: "",
};

// Suy ra discount từ trạng thái UI giảm giá (dùng chung cho render + test O1).
export function resolveCartDiscount(ui: CartDiscountUiState, discountBase: number) {
  if (ui.noDiscount) return undefined;
  const input =
    ui.discountMode === "percent"
      ? Number(ui.discountPercentText) || 0
      : ui.discountMoney;
  return calcCartDiscount(ui.discountMode, input, discountBase);
}

const SERVICE_PRESETS = [
  "Thay màn hình",
  "Dán cường lực",
  "Ép kính",
  "Cài phần mềm / Backup",
  "Nạp SIM / Gói cước",
  "Vệ sinh máy",
];

export default function SalesScreen() {
  const colors = useColors();
  const router = useRouter();
  // SALES không thấy giá vốn/lời (luật cũ): ẩn "Gốc", "Vốn · Lời dự kiến",
  // ô "Giá gốc (vốn)" ở form dịch vụ nhanh. Checkout hàng kho server tự
  // tính vốn từ DB nên ẩn hiển thị không làm sai đơn; dịch vụ nhanh do
  // SALES thêm thì ghi vốn 0 (ADMIN thêm mới nhập được vốn).
  // Đợt v2.0 (chế độ quầy): gate vốn/lãi bằng showCost = ADMIN và không ở
  // chế độ quầy — ADMIN bấm nút "Nhân viên quầy" thì các dòng này ẩn đi.
  const showCost = useShowCost();
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const { dataset, checkout, upsertProduct, syncing, notify, refreshState } = useStore();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const params = useLocalSearchParams<{ customerName?: string; customerPhone?: string }>();
  // Đợt 3 tab Windows 14/12: "+ Thêm khách" ở màn Khách dẫn tới đây kèm
  // tên/SĐT điền sẵn (khách được tạo qua đơn thật, không bịa dữ liệu khách).
  const customerParamRef = useRef("");
  useEffect(() => {
    const sig = `${params.customerName ?? ""}|${params.customerPhone ?? ""}`;
    if (sig !== "|" && sig !== customerParamRef.current) {
      customerParamRef.current = sig;
      if (params.customerName) setCustomerName(String(params.customerName));
      if (params.customerPhone) setCustomerPhone(String(params.customerPhone));
      setCustomerOpen(true);
    }
  }, [params.customerName, params.customerPhone]);
  // IdemKey ổn định cho MỘT lần chốt (lỗi Nặng giỏ nhân đôi): giữ nguyên key
  // khi bấm lại/retry cùng giỏ, giỏ/trạng thái đổi thì sinh key mới.
  const checkoutKeyRef = useRef<{ sig: string; key: string } | null>(null);
  const [priceEditError, setPriceEditError] = useState("");

  // Trên điện thoại dọc (Android), tách gọn 2 bước: Chọn hàng | Giỏ thanh toán
  const [mobileStep, setMobileStep] = useState<"catalog" | "cart">("catalog");

  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [cart, setCart] = useState<CartLine[]>([]);

  // Form thêm nhanh Dịch vụ / món ngoài kho (khớp các đơn dich_vu trong sao lưu)
  const [serviceOpen, setServiceOpen] = useState(false);
  const [svcName, setSvcName] = useState("");
  const [svcCost, setSvcCost] = useState(0);
  const [svcPrice, setSvcPrice] = useState(0);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("tien_mat");
  const [discountMode, setDiscountMode] = useState<DiscountMode>(
    INITIAL_CART_DISCOUNT_UI_STATE.discountMode,
  );
  const [discountMoney, setDiscountMoney] = useState(
    INITIAL_CART_DISCOUNT_UI_STATE.discountMoney,
  );
  const [discountPercentText, setDiscountPercentText] = useState(
    INITIAL_CART_DISCOUNT_UI_STATE.discountPercentText,
  );
  // "Không giảm" là trạng thái UI (không lưu discount), không phải giá trị DiscountMode.
  const [noDiscount, setNoDiscount] = useState(
    INITIAL_CART_DISCOUNT_UI_STATE.noDiscount,
  );
  const [partialMode, setPartialMode] = useState(false);
  const [paidNow, setPaidNow] = useState(0);
  const [dueDate, setDueDate] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  // Đợt v2.0 (Bán nhanh theo demo): khối khách thu gọn, tiền khách đưa +
  // tiền thối, modal hoàn tất sau checkout.
  const [customerOpen, setCustomerOpen] = useState(false);
  const [cashInput, setCashInput] = useState(0);
  const [cashEdited, setCashEdited] = useState(false);
  const [doneOrder, setDoneOrder] = useState<{ ref: string; change: number } | null>(null);

  // Sửa giá món "Chưa có giá" ngay trên màn Bán hàng — luật cũ M-8
  // (PATCH /api/products/:id, server.js:3265-3291): scope ban chỉ được
  // sửa GIÁ KHÁCH; server lược mọi trường khác (upsertProduct theo
  // actorRole) nên client gửi đủ field cũng chỉ đổi giá.
  const [priceEditTarget, setPriceEditTarget] = useState<Product | null>(null);
  const [priceEditValue, setPriceEditValue] = useState(0);

  // Bank Open API — mã VietQR động theo giỏ + kiểm tra tiền về (chỉ tạo mã
  // QR và kiểm tra, KHÔNG tự ghi sổ; ghi sổ vẫn do handleCheckout làm).
  const bankQr = useBankPaymentQr();
  // Mã tham chiếu tạm cho giỏ (chưa có đơn): ổn định trong lúc giỏ không
  // đổi để bấm tạo lại không sinh yêu cầu trùng (Idempotency-Key phía server).
  const draftRef = useMemo(() => {
    const sig = cart.map((l) => `${l.key}x${l.qty}`).join("|");
    let h = 0;
    for (let i = 0; i < sig.length; i++) h = (h * 31 + sig.charCodeAt(i)) >>> 0;
    return `BAN-${h.toString(36).toUpperCase()}`;
  }, [cart]);

  const sellableProducts = useMemo(() => {
    const sellable = (dataset?.products ?? [])
      // Món "Chưa có giá" (price 0) vẫn hiện để sửa giá ngay tại đây
      // (luật cũ M-8) thay vì ẩn hẳn — trừ pin (không bán lẻ qua giỏ).
      .filter(
        (p) =>
          isProductSellable(p) ||
          (p.price <= 0 && p.kind !== "pin" && p.status === "trong_kho" && p.qty > 0),
      )
      .filter((p) => (kindFilter === "all" ? true : p.kind === kindFilter))
      .filter((p) =>
        matchesSearch(`${p.name} ${p.sku} ${p.imei} ${p.model} ${p.color} ${PRODUCT_KIND_LABELS[p.kind]}`, query),
      )
      .slice()
      .sort((a, b) => {
        if (a.kind === "cuong_luc" && b.kind === "cuong_luc") {
          return (
            a.model.localeCompare(b.model, "vi", { numeric: true }) ||
            a.name.localeCompare(b.name, "vi") ||
            a.sku.localeCompare(b.sku, "vi")
          );
        }
        return 0;
      });
    // Việc 2 (08/12, sửa 09/12): phụ kiện xếp theo nhóm tên (dây -> bộ -> tai
    // nghe -> sạc dự phòng -> khác) bằng sort giữ vị trí (xem
    // sortAccessoriesInPlace) — comparator cặp-đôi cũ trả 0 cho cặp khác
    // loại nên không phải thứ tự toàn phần, kết quả tùy engine sort.
    // Bước sort cường lực ở trên giữ nguyên y hệt (chỉ đổi thứ tự trong
    // nhóm cường lực), bước này chỉ sắp lại dãy con phụ kiện tại chỗ.
    return sortAccessoriesInPlace(sellable);
  }, [dataset?.products, kindFilter, query]);

  const kindCounts = useMemo(() => {
    const all = (dataset?.products ?? []).filter(isProductSellable);
    const map: Record<string, number> = { all: all.length };
    for (const p of all) {
      map[p.kind] = (map[p.kind] ?? 0) + 1;
    }
    return map;
  }, [dataset?.products]);

  const phoneSubtotal = useMemo(
    () =>
      cart
        .filter((l) => isPhoneKind(l.kind))
        .reduce((s, l) => s + l.price * l.qty, 0),
    [cart],
  );

  const otherSubtotal = useMemo(
    () =>
      cart
        .filter((l) => !isPhoneKind(l.kind))
        .reduce((s, l) => s + l.price * l.qty, 0),
    [cart],
  );

  const totalCost = useMemo(
    () => cart.reduce((s, l) => s + l.cost * l.qty, 0),
    [cart],
  );

  // Cơ sở tính giảm: giỏ có máy → chỉ phần máy (giữ chính sách cũ);
  // giỏ không máy → toàn giỏ phụ kiện/dịch vụ. Giỏ bán hàng không có
  // dòng phiếu (CartLine không có ticketId) nên "chỉ PK/DV" = không máy.
  const discountBase = phoneSubtotal > 0 ? phoneSubtotal : otherSubtotal;
  const cartSubtotal = phoneSubtotal + otherSubtotal;
  const isAccessoryOnly = phoneSubtotal === 0;

  const discount = useMemo(
    () =>
      resolveCartDiscount(
        { noDiscount, discountMode, discountMoney, discountPercentText },
        discountBase,
      ),
    [noDiscount, discountMode, discountMoney, discountPercentText, discountBase],
  );

  const grandTotal = Math.max(0, cartSubtotal - (discount?.amount ?? 0));
  const effectivePaid = partialMode ? Math.min(grandTotal, paidNow) : grandTotal;
  const remainingDebt = Math.max(0, grandTotal - effectivePaid);
  // Đợt v2.0 (Bán nhanh): tiền khách đưa — chưa sửa thì mặc định đúng tiền
  // (grandTotal); chỉ tính tiền thối khi trả tiền mặt đủ, không trả một phần.
  const cashGiven = cashEdited ? cashInput : grandTotal;
  const cashChange = method === "tien_mat" && !partialMode ? Math.max(0, cashGiven - grandTotal) : 0;

  // Giỏ chỉ phụ kiện/dịch vụ không được ghi nợ: nếu giỏ đổi thành loại này
  // trong lúc trả một phần đang bật thì tắt trả một phần (trả đủ grandTotal).
  useEffect(() => {
    if (isAccessoryOnly && partialMode) setPartialMode(false);
  }, [isAccessoryOnly, partialMode]);
  const cartQtyCount = useMemo(() => cart.reduce((s, l) => s + l.qty, 0), [cart]);

  function addProductToCart(product: Product) {
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.product?.id === product.id);
      const limit = maxCartQty(product);
      if (idx >= 0) {
        const cur = prev[idx];
        if (cur.qty >= limit) {
          notify("info", `Đã đạt giới hạn tồn kho (${limit}) cho ${product.name}.`);
          return prev;
        }
        const next = [...prev];
        next[idx] = { ...cur, qty: cur.qty + 1 };
        return next;
      }
      return [
        ...prev,
        {
          key: `prod_${product.id}`,
          product,
          name: product.name,
          kind: product.kind,
          price: product.price,
          cost: product.cost,
          qty: 1,
          warrantyId: "none",
        },
      ];
    });
  }

  function addQuickServiceToCart() {
    const cleanName = svcName.trim();
    if (!cleanName) {
      notify("error", "Vui lòng nhập tên dịch vụ nhanh.");
      return;
    }
    if (svcPrice <= 0) {
      notify("error", "Giá bán dịch vụ phải lớn hơn 0.");
      return;
    }
    setCart((prev) => [
      ...prev,
      {
        key: `svc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        product: null,
        name: cleanName,
        kind: "dich_vu",
        price: svcPrice,
        cost: svcCost,
        qty: 1,
        warrantyId: "none",
      },
    ]);
    setSvcName("");
    setSvcCost(0);
    setSvcPrice(0);
    setServiceOpen(false);
    notify("success", `Đã thêm dịch vụ "${cleanName}" vào giỏ.`);
  }

  // Đợt v2.0 (Bán nhanh): đọc giỏ từ closure (không notify trong updater
  // của setState — updater phải thuần); chạm trần tồn thì báo, không tăng lén.
  function updateQty(key: string, delta: number) {
    const line = cart.find((l) => l.key === key);
    if (!line) return;
    if (delta > 0 && line.product) {
      const limit = maxCartQty(line.product);
      if (line.qty >= limit) {
        notify("info", `Đã đạt giới hạn tồn kho (${limit}) cho ${line.name}.`);
        return;
      }
    }
    const next = cart.map((l) => (l.key === key ? { ...l, qty: l.qty + delta } : l)).filter((l) => l.qty > 0);
    setCart(next);
    // Xóa hết giỏ bằng − cũng reset trạng thái phụ như "Xóa giỏ" (Medium v2.0).
    if (next.length === 0) resetCartExtras();
  }

  // Đợt v2.0 (Bán nhanh): nút ✕ xóa từng món trong giỏ.
  function removeLine(key: string) {
    const next = cart.filter((l) => l.key !== key);
    setCart(next);
    if (next.length === 0) resetCartExtras();
  }

  // Đợt v2.0 (Bán nhanh): reset đủ mọi trạng thái phụ của giỏ — dùng chung
  // cho "Xoá giỏ" và sau khi checkout xong (giỏ mới sạch hoàn toàn).
  function resetCartExtras() {
    setNoDiscount(INITIAL_CART_DISCOUNT_UI_STATE.noDiscount);
    setDiscountMode(INITIAL_CART_DISCOUNT_UI_STATE.discountMode);
    setDiscountMoney(INITIAL_CART_DISCOUNT_UI_STATE.discountMoney);
    setDiscountPercentText(INITIAL_CART_DISCOUNT_UI_STATE.discountPercentText);
    setCustomerName("");
    setCustomerPhone("");
    setNote("");
    setMethod("tien_mat");
    setPartialMode(false);
    setPaidNow(0);
    setDueDate("");
    setCashInput(0);
    setCashEdited(false);
  }

  function updateWarranty(key: string, warrantyId: string) {
    setCart((prev) => prev.map((l) => (l.key === key ? { ...l, warrantyId } : l)));
  }

  function handleChangeDiscountMoney(val: number) {
    setNoDiscount(false);
    setDiscountMode("money");
    const clamped = Math.min(discountBase, Math.max(0, val));
    setDiscountMoney(clamped);
    setDiscountPercentText(discountBase > 0 ? String(percentFromAmount(clamped, discountBase)) : "");
  }

  function handleChangeDiscountPercent(txt: string) {
    setNoDiscount(false);
    setDiscountMode("percent");
    setDiscountPercentText(txt);
    const pct = Math.min(100, Math.max(0, Number(txt.replace(",", ".")) || 0));
    setDiscountMoney(amountFromPercent(pct, discountBase));
  }

  // O1 (11/12) — "Xóa giỏ" reset giảm giá về "Không giảm": giỏ mới không
  // mang giảm giá của giỏ cũ (số giảm về 0).
  // Đợt v2.0 (Bán nhanh): reset ĐỦ — giỏ + giảm giá + tên/SĐT/ghi chú +
  // phương thức + trả một phần + đã thu + ngày hẹn + tiền khách đưa.
  function handleClearCart() {
    setCart([]);
    resetCartExtras();
  }

  async function handleCheckout() {
    if (!cart.length) {
      notify("error", "Giỏ hàng đang trống.");
      return;
    }
    // Đợt v2.0 (Bán nhanh): tiền mặt đưa chưa đủ tổng phải thu thì chặn,
    // không ghi đơn.
    if (method === "tien_mat" && !partialMode && cashGiven < grandTotal) {
      notify("error", `Tiền khách đưa chưa đủ — còn thiếu ${formatVnd(grandTotal - cashGiven)}.`);
      return;
    }
    if (partialMode && dueDate.trim() && !isYmd(dueDate.trim())) {
      notify("error", "Hạn trả nợ không đúng định dạng YYYY-MM-DD (VD: 2026-12-20). Hãy sửa lại hoặc để trống.");
      return;
    }
    const change = cashChange;
    const sig = JSON.stringify({
      cart: cart.map((l) => [l.key, l.qty, l.price, l.warrantyId]),
      customerName, customerPhone, note, method,
      discount: discount ? [discount.mode, discount.input] : null,
      paid: partialMode ? effectivePaid : grandTotal,
      dueDate: partialMode ? dueDate.trim() : "",
    });
    if (!checkoutKeyRef.current || checkoutKeyRef.current.sig !== sig) {
      checkoutKeyRef.current = { sig, key: newIdemKey() };
    }
    let result: { ref: string; id: string };
    try {
      result = await checkout({
      items: cart.map((l) =>
        l.product
          ? {
              productId: l.product.id,
              qty: l.qty,
              warrantyId: l.warrantyId,
            }
          : {
              productId: null,
              name: l.name,
              price: l.price,
              cost: l.cost,
              qty: l.qty,
            },
      ),
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      method,
      note: note.trim(),
      discountMode: discount?.mode,
      discountInput: discount?.input,
        paidAmount: partialMode ? effectivePaid : grandTotal,
        dueDate: partialMode && dueDate.trim() ? dueDate.trim() : null,
        idempotencyKey: checkoutKeyRef.current.key,
      });
    } catch {
      // Lỗi đã hiện toast tiếng Việt (provider) — toast nay nổi trên nội
      // dung; giỏ giữ nguyên, key giữ nguyên để bấm lại không nhân đôi đơn.
      return;
    }
    checkoutKeyRef.current = null;
    setCart([]);
    resetCartExtras();
    bankQr.reset();
    setQrOpen(false);
    setMobileStep("catalog");
    // Đợt v2.0 (Bán nhanh): modal hoàn tất — mã đơn + tiền thối (nếu có).
    setDoneOrder({ ref: result.ref, change });
  }

  const transferContent = buildTransferContent(
    cart.map((l) => ({ kind: l.kind, name: l.name })),
    "TIEMMAY",
  );

  // Sắp xếp nhóm theo đúng tần suất bán thực tế trong sao lưu: Phụ kiện · Cường lực · SIM · Máy · Linh kiện
  const kindChips = [
    { key: "all", label: "Tất cả" },
    { key: "phu_kien", label: "Phụ kiện" },
    { key: "cuong_luc", label: "Cường lực" },
    { key: "sim", label: "SIM" },
    { key: "may_iphone", label: "iPhone" },
    { key: "may_android", label: "Android" },
    { key: "dich_vu", label: "Dịch vụ" },
    { key: "linh_kien", label: "Linh kiện" },
  ];

  const catalogBlock = (
    <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border, flex: 1.25 }]}>
      <View style={styles.rowBetween}>
        <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Chọn hàng & Dịch vụ</Text>
        <Pressable
          onPress={() => setServiceOpen((v) => !v)}
          style={[
            styles.svcToggleBtn,
            {
              backgroundColor: serviceOpen ? colors.selectedBg : colors.primarySoft,
              borderColor: colors.primary,
            },
          ]}
        >
          <IconSymbol name={serviceOpen ? "xmark" : "plus"} size={13} color={colors.primary} />
          <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "800" }}>
            Dịch vụ nhanh
          </Text>
        </Pressable>
      </View>

      {/* Khối thêm nhanh Dịch vụ (Giá gốc + Giá bán) */}
      {serviceOpen ? (
        <View style={[styles.serviceBox, { backgroundColor: colors.background, borderColor: colors.primary }]}>
          <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "800" }}>
            Thêm Dịch vụ / Món ngoài kho vào giỏ
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {SERVICE_PRESETS.map((preset) => (
              <Pressable
                key={preset}
                onPress={() => setSvcName(preset)}
                style={[styles.presetChip, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Text style={{ color: colors.foreground, fontSize: 11, fontWeight: "600" }}>{preset}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <TextInput
            value={svcName}
            onChangeText={setSvcName}
            placeholder="Tên dịch vụ (VD: Màn hình JK FHD, Nạp gói SIM...)"
            placeholderTextColor={colors.muted}
            style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
          />
          <View style={styles.twoCol}>
            {showCost ? (
              <View style={{ flex: 1 }}>
                <MoneyInput label="Giá gốc (vốn)" value={svcCost} onChangeValue={setSvcCost} />
              </View>
            ) : null}
            <View style={{ flex: 1 }}>
              <MoneyInput label="Giá bán khách" value={svcPrice} onChangeValue={setSvcPrice} />
            </View>
          </View>
          <View style={styles.rowBetween}>
            {showCost ? (
              <Text style={{ color: svcPrice - svcCost >= 0 ? colors.success : colors.error, fontSize: 12, fontWeight: "700" }}>
                Lời dự kiến: {formatVnd(svcPrice - svcCost)}
              </Text>
            ) : (
              <Text style={{ color: colors.muted, fontSize: 12 }}>Giá bán khách là giá tính cho khách.</Text>
            )}
            <Pressable onPress={addQuickServiceToCart} style={[styles.smallBtn, { backgroundColor: colors.primary }]}>
              <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "800" }}>+ Thêm vào giỏ</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={[styles.searchBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
        <IconSymbol name="magnifyingglass" size={17} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Tìm phụ kiện, cường lực, SIM, máy, IMEI..."
          placeholderTextColor={colors.muted}
          style={[styles.searchInput, { color: colors.foreground }]}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {kindChips.map((c) => {
          const active = kindFilter === c.key;
          const cnt = kindCounts[c.key] ?? 0;
          return (
            <Pressable
              key={c.key}
              onPress={() => setKindFilter(c.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.selectedBg : colors.background,
                  borderColor: active ? colors.selectedBorder : colors.border,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: active ? colors.primary : colors.foreground }]}>
                {c.label} ({cnt})
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.productList}>
        {sellableProducts.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Không có sản phẩm nào trong nhóm này. Bạn có thể bấm "+ Dịch vụ nhanh" ở trên.
          </Text>
        ) : (
          sellableProducts.map((p) => {
            const inCartQty = cart.find((l) => l.product?.id === p.id)?.qty ?? 0;
            return (
              <Pressable
                key={p.id}
                onPress={() => {
                  // Món chưa có giá thì bấm để sửa giá, không thêm vào giỏ.
                  if (p.price <= 0) {
                    setPriceEditTarget(p);
                    setPriceEditValue(0);
                    setPriceEditError("");
                    return;
                  }
                  addProductToCart(p);
                }}
                style={({ pressed }) => [
                  styles.productRow,
                  {
                    backgroundColor: inCartQty > 0 ? colors.primary + "0E" : colors.background,
                    borderColor: inCartQty > 0 ? colors.primary : colors.border,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={[styles.prodName, { color: colors.foreground }]} numberOfLines={1}>
                      {p.name}
                    </Text>
                    {inCartQty > 0 ? (
                      <View style={[styles.inCartPill, { backgroundColor: colors.primary }]}>
                        <Text style={{ color: "#FFFFFF", fontSize: 10, fontWeight: "800" }}>×{inCartQty}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[styles.prodMeta, { color: colors.muted }]}>
                    {PRODUCT_KIND_LABELS[p.kind]}
                    {/* Việc 1 (08/12): thẻ cường lực hiện model + loại
                        (thường/chống nhìn trộm) để phân biệt món cùng tên;
                        chỉ hiện khi có giá trị, không thừa dấu "·". */}
                    {p.kind === "cuong_luc" && p.model ? ` · ${p.model}` : ""}
                    {p.kind === "cuong_luc" && cuongLucTypeLabel(p.type)
                      ? ` · ${cuongLucTypeLabel(p.type)}`
                      : ""}
                    {p.imei ? ` · IMEI ${p.imei.slice(-6)}` : ""}
                    {p.kind !== "cuong_luc" && p.kind !== "sim" ? ` · Tồn ${p.qty}` : ""}
                    {showCost ? (
                      <>
                        {" · Gốc "}
                        {formatVnd(p.cost)}
                      </>
                    ) : null}
                  </Text>
                </View>
                <View style={styles.prodRight}>
                  <Text style={[styles.prodPrice, { color: colors.primary }]}>
                    {p.price > 0 ? formatVnd(p.price) : "Chưa có giá"}
                  </Text>
                  {p.price > 0 ? (
                    <View style={[styles.addTag, { backgroundColor: colors.primary }]}>
                      <Text style={styles.addTagText}>+ Thêm</Text>
                    </View>
                  ) : (
                    <View style={[styles.addTag, { backgroundColor: colors.warning }]}>
                      <Text style={styles.addTagText}>Sửa giá</Text>
                    </View>
                  )}
                </View>
              </Pressable>
            );
          })
        )}
      </View>
    </View>
  );

  const cartBlock = (
    <View
      style={[
        styles.panel,
        { backgroundColor: colors.surface, borderColor: colors.border, flex: 1 },
        // Giỏ sticky ở màn rộng (Windows): cuộn catalog dài vẫn thấy giỏ +
        // nút Thanh toán. Chỉ web (position sticky), Android giữ nguyên.
        isWide ? ({ position: "sticky", top: 12 } as never) : null,
      ]}
    >
      <View style={styles.rowBetween}>
        <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
          Giỏ thanh toán ({cartQtyCount} món)
        </Text>
        {cart.length > 0 ? (
          <Pressable onPress={handleClearCart}>
            <Text style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>Xóa giỏ</Text>
          </Pressable>
        ) : null}
      </View>

      {cart.length === 0 ? (
        <Text style={[styles.emptyText, { color: colors.muted }]}>
          Chạm vào phụ kiện, cường lực, SIM, máy hoặc bấm "+ Dịch vụ nhanh" để thêm vào đơn.
        </Text>
      ) : (
        <View style={{ gap: 10 }}>
          {cart.map((line) => {
            const eligibleWarranty = line.product ? isWarrantyEligible(line.kind, line.price) : false;
            return (
              <View
                key={line.key}
                style={[styles.cartCard, { backgroundColor: colors.background, borderColor: colors.border }]}
              >
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      {!line.product ? (
                        <View style={[styles.svcBadge, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
                          <Text style={{ color: colors.primary, fontSize: 9, fontWeight: "800" }}>DỊCH VỤ</Text>
                        </View>
                      ) : null}
                      <Text style={[styles.prodName, { color: colors.foreground, flex: 1 }]} numberOfLines={1}>
                        {line.name}
                      </Text>
                    </View>
                    <Text style={[styles.prodMeta, { color: colors.muted }]}>
                      {formatVnd(line.price)} × {line.qty} ={" "}
                      <Text style={{ color: colors.foreground, fontWeight: "700" }}>
                        {formatVnd(line.price * line.qty)}
                      </Text>
                      {showCost ? (
                        <>
                          {" · Gốc "}
                          {formatVnd(line.cost * line.qty)}
                        </>
                      ) : null}
                    </Text>
                  </View>
                  <View style={styles.qtyBox}>
                    <Pressable onPress={() => updateQty(line.key, -1)} style={[styles.qtyBtn, { borderColor: colors.border }]}>
                      <Text style={{ color: colors.foreground, fontWeight: "800" }}>−</Text>
                    </Pressable>
                    <Text style={[styles.qtyVal, { color: colors.foreground }]}>{line.qty}</Text>
                    <Pressable onPress={() => updateQty(line.key, 1)} style={[styles.qtyBtn, { borderColor: colors.border }]}>
                      <Text style={{ color: colors.foreground, fontWeight: "800" }}>+</Text>
                    </Pressable>
                    {/* Đợt v2.0 (Bán nhanh): nút ✕ xóa từng món. */}
                    <Pressable
                      onPress={() => removeLine(line.key)}
                      style={[styles.qtyBtn, { borderColor: colors.border }]}
                      accessibilityLabel={`Xóa ${line.name} khỏi giỏ`}
                    >
                      <Text style={{ color: colors.error, fontWeight: "800" }}>✕</Text>
                    </Pressable>
                  </View>
                </View>

                {eligibleWarranty ? (
                  <View style={styles.warrantyWrap}>
                    <Text style={[styles.miniLabel, { color: colors.muted }]}>Bảo hành (≥150k):</Text>
                    <View style={styles.warrantyRow}>
                      {WARRANTY_CHIPS.map((w) => {
                        const active = line.warrantyId === w.id;
                        return (
                          <Pressable
                            key={w.id}
                            onPress={() => updateWarranty(line.key, w.id)}
                            style={[
                              styles.wChip,
                              {
                                backgroundColor: active ? colors.selectedBg : colors.surface,
                                borderColor: active ? colors.selectedBorder : colors.border,
                              },
                            ]}
                          >
                            <Text style={[styles.wChipText, { color: active ? colors.primary : colors.foreground }]}>
                              {w.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}

          {cart.length > 0 ? (
            <View style={[styles.subBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Text style={[styles.miniLabel, { color: colors.foreground }]}>
                Giảm giá (
                {phoneSubtotal > 0
                  ? `chỉ tính trên phần máy, Tổng máy: ${formatVnd(phoneSubtotal)}`
                  : `tính trên toàn giỏ, Tổng giỏ: ${formatVnd(otherSubtotal)}`}
                )
              </Text>
              <View style={styles.twoCol}>
                {(
                  [
                    { key: "none", label: "Không giảm" },
                    { key: "money", label: "Theo số tiền" },
                    { key: "percent", label: "Theo %" },
                  ] as const
                ).map((opt) => {
                  const active =
                    opt.key === "none" ? noDiscount : !noDiscount && discountMode === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => {
                        if (opt.key === "none") {
                          setNoDiscount(true);
                        } else {
                          setNoDiscount(false);
                          setDiscountMode(opt.key);
                        }
                      }}
                      style={[
                        styles.methodBtn,
                        {
                          backgroundColor: active ? colors.selectedBg : colors.background,
                          borderColor: active ? colors.selectedBorder : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={{ color: active ? colors.primary : colors.foreground, fontWeight: "700", fontSize: 13 }}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {!noDiscount && discountMode === "money" ? (
                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <MoneyInput label="Giảm tiền (VNĐ)" value={discountMoney} onChangeValue={handleChangeDiscountMoney} />
                  </View>
                  <View style={{ width: 92, gap: 4 }}>
                    <Text style={[styles.miniLabel, { color: colors.muted }]}>Giảm (%)</Text>
                    <TextInput
                      value={discountPercentText}
                      onChangeText={handleChangeDiscountPercent}
                      keyboardType="numeric"
                      placeholder="0"
                      placeholderTextColor={colors.muted}
                      style={[
                        styles.smallInput,
                        { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface },
                      ]}
                    />
                  </View>
                </View>
              ) : null}
              {!noDiscount && discountMode === "percent" ? (
                <View style={{ width: 120, gap: 4 }}>
                  <Text style={[styles.miniLabel, { color: colors.muted }]}>Giảm (%)</Text>
                  <TextInput
                    value={discountPercentText}
                    onChangeText={handleChangeDiscountPercent}
                    keyboardType="numeric"
                    placeholder="0"
                    placeholderTextColor={colors.muted}
                    style={[
                      styles.smallInput,
                      { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface },
                    ]}
                  />
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Đợt v2.0 (Bán nhanh): khối khách thu gọn dạng accordion (như demo
              POS v1) — mặc định đóng, chỉ hiện tóm tắt tên/SĐT đã nhập. */}
          <Pressable
            onPress={() => setCustomerOpen((v) => !v)}
            style={[styles.toggleRow, { borderColor: colors.border, backgroundColor: colors.background }]}
          >
            <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>
              Khách hàng
              {customerName || customerPhone
                ? ` · ${customerName}${customerName && customerPhone ? " · " : ""}${customerPhone}`
                : " (tùy chọn)"}
            </Text>
            <Text style={{ color: colors.muted, fontWeight: "800" }}>{customerOpen ? "▲" : "▼"}</Text>
          </Pressable>
          {customerOpen ? (
            <View style={{ gap: 8 }}>
              <View style={styles.twoCol}>
                <TextInput
                  value={customerName}
                  onChangeText={setCustomerName}
                  placeholder="Tên khách (tùy chọn)"
                  placeholderTextColor={colors.muted}
                  style={[
                    styles.textInput,
                    { flex: 1, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background },
                  ]}
                />
                <TextInput
                  value={customerPhone}
                  onChangeText={setCustomerPhone}
                  keyboardType="phone-pad"
                  placeholder="SĐT khách"
                  placeholderTextColor={colors.muted}
                  style={[
                    styles.textInput,
                    { flex: 1, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background },
                  ]}
                />
              </View>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Ghi chú đơn hàng..."
                placeholderTextColor={colors.muted}
                style={[
                  styles.textInput,
                  { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background },
                ]}
              />
            </View>
          ) : null}

          <View style={styles.twoCol}>
            {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => {
              const active = method === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => setMethod(m)}
                  style={[
                    styles.methodBtn,
                    {
                      backgroundColor: active ? colors.selectedBg : colors.background,
                      borderColor: active ? colors.selectedBorder : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? colors.primary : colors.foreground, fontWeight: "700", fontSize: 13 }}>
                    {m === "tien_mat" ? "Tiền mặt" : "Chuyển khoản"}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {method === "tien_mat" && !partialMode ? (
            <View style={[styles.subBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <MoneyInput
                label="Tiền khách đưa"
                value={cashInput}
                onChangeValue={(v) => {
                  setCashInput(v);
                  setCashEdited(true);
                }}
                helperText={
                  cashGiven >= grandTotal
                    ? `Tiền thối: ${formatVnd(cashGiven - grandTotal)}`
                    : `Còn thiếu: ${formatVnd(grandTotal - cashGiven)}`
                }
              />
              <View style={styles.cashQuickRow}>
                {(
                  [
                    { key: "exact", label: "Đúng tiền", value: grandTotal },
                    { key: "150k", label: "150k", value: 150000 },
                    { key: "200k", label: "200k", value: 200000 },
                    { key: "500k", label: "500k", value: 500000 },
                  ] as const
                ).map((q) => (
                  <Pressable
                    key={q.key}
                    onPress={() => {
                      setCashInput(q.value);
                      setCashEdited(true);
                    }}
                    style={[
                      styles.cashQuickChip,
                      {
                        backgroundColor: cashEdited && cashInput === q.value ? colors.selectedBg : colors.surface,
                        borderColor: cashEdited && cashInput === q.value ? colors.selectedBorder : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: cashEdited && cashInput === q.value ? colors.primary : colors.foreground,
                        fontSize: 12,
                        fontWeight: "700",
                      }}
                    >
                      {q.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text
                style={{
                  color: cashGiven >= grandTotal ? colors.success : colors.error,
                  fontSize: 13,
                  fontWeight: "800",
                }}
              >
                {cashGiven >= grandTotal
                  ? `Tiền thối: ${formatVnd(cashGiven - grandTotal)}`
                  : `Còn thiếu: ${formatVnd(grandTotal - cashGiven)}`}
              </Text>
            </View>
          ) : null}

          {!isAccessoryOnly ? (
            <Pressable
              onPress={() => {
                setPartialMode((v) => !v);
                if (!partialMode) setPaidNow(Math.round(grandTotal / 2));
              }}
              style={[
                styles.toggleRow,
                {
                  borderColor: partialMode ? colors.warning : colors.border,
                  backgroundColor: partialMode ? colors.warning + "18" : colors.background,
                },
              ]}
            >
              <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>
                {partialMode ? "✓ Đang bật: Khách trả một phần (ghi nợ)" : "+ Khách trả một phần / ghi nợ"}
              </Text>
            </Pressable>
          ) : null}

          {partialMode ? (
            <View style={{ gap: 8 }}>
              <MoneyInput
                label="Số tiền khách trả hôm nay"
                value={paidNow}
                onChangeValue={setPaidNow}
                helperText={`Còn nợ ghi sổ: ${formatVnd(remainingDebt)}`}
              />
              <TextInput
                value={dueDate}
                onChangeText={setDueDate}
                placeholder="Hạn trả nợ (YYYY-MM-DD, tùy chọn)"
                placeholderTextColor={colors.muted}
                style={[
                  styles.textInput,
                  { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background },
                ]}
              />
            </View>
          ) : null}

          <View style={[styles.summaryBox, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>Tạm tính</Text>
              <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>{formatVnd(cartSubtotal)}</Text>
            </View>
            {discount ? (
              <View style={styles.rowBetween}>
                <Text style={{ color: colors.muted, fontSize: 12 }}>Giảm giá</Text>
                <Text style={{ color: colors.warning, fontWeight: "700", fontSize: 13 }}>−{formatVnd(discount.amount)}</Text>
              </View>
            ) : null}
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "600" }}>Tổng phải thu</Text>
              <Text style={styles.summaryTotal}>{formatVnd(grandTotal)}</Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>Đã thu lần này</Text>
              <Text style={{ color: colors.success, fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
                {formatVnd(effectivePaid)}
              </Text>
            </View>
            {!isAccessoryOnly ? (
              <View style={styles.rowBetween}>
                <Text style={{ color: colors.muted, fontSize: 12 }}>Còn phải thu</Text>
                <Text style={{ color: colors.warning, fontWeight: "700", fontSize: 13 }}>{formatVnd(remainingDebt)}</Text>
              </View>
            ) : null}
            {showCost ? (
              <View style={styles.rowBetween}>
                <Text style={{ color: colors.muted, fontSize: 11 }}>
                  Vốn {formatVnd(totalCost)} · Lời dự kiến {formatVnd(grandTotal - totalCost)}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.twoCol}>
            {/* Đợt v2.0 (Bán nhanh): nút VietQR LUÔN hiện (không giấu sau khi
                chọn Chuyển khoản) — bấm là chuyển phương thức sang chuyển
                khoản rồi mở mã. 14/12 chặn QR số mẫu: bank chưa cấu hình
                thật thì SALES không thấy nút, ADMIN bấm vào thấy dòng nhắc
                cài STK trong modal (không có QR/chép STK số mẫu). */}
            {effectivePaid > 0 && (isConfiguredStoreBank(dataset?.bank) || isAdmin) ? (
              <Pressable
                onPress={() => {
                  setMethod("chuyen_khoan");
                  setQrOpen(true);
                }}
                style={[styles.qrBtn, { borderColor: colors.primary, backgroundColor: colors.primary + "16" }]}
              >
                <IconSymbol name="qrcode" size={18} color={colors.primary} />
                <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 13 }}>VietQR</Text>
              </Pressable>
            ) : null}
            {effectivePaid > 0 && bankQr.configured ? (
              <Pressable
                disabled={bankQr.creating}
                onPress={async () => {
                  setMethod("chuyen_khoan");
                  const result = await bankQr.createQr({
                    amount: effectivePaid,
                    ref: draftRef,
                    kind: "order",
                    description: `Thanh toán ${transferContent}`,
                  });
                  if (result) setQrOpen(true);
                }}
                style={[styles.qrBtn, { borderColor: colors.primary, backgroundColor: colors.primary, opacity: bankQr.creating ? 0.6 : 1 }]}
              >
                <IconSymbol name="qrcode" size={18} color="#FFFFFF" />
                <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>
                  {bankQr.creating ? "Đang tạo..." : "Tạo mã QR"}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              disabled={syncing}
              onPress={handleCheckout}
              style={({ pressed }) => [
                styles.checkoutBtn,
                { flex: 1, backgroundColor: colors.primary, opacity: pressed || syncing ? 0.75 : 1 },
              ]}
            >
              <Text style={styles.checkoutBtnText}>
                {syncing ? "Đang lưu..." : `Thanh toán ${formatVnd(effectivePaid)}`}
              </Text>
            </Pressable>
          </View>
          {bankQr.createError ? (
            <Text style={{ color: "#DC2626", fontSize: 12 }}>{bankQr.createError}</Text>
          ) : null}
        </View>
      )}
    </View>
  );

  return (
    <ScreenContainer edges={["left", "right"]}>
      <ToastBanner />
      <ScrollView
        contentContainerStyle={[
          styles.container,
          isWide && styles.containerWide,
          !isWide && cartQtyCount > 0 && { paddingBottom: 100 },
        ]}
      >
        {/* Dọn sót cũ Android 14/12: điện thoại theo demo POS (segment
            1. Chọn hàng / 2. Giỏ ngay đầu màn) — bỏ tiêu đề cũ + nút
            Cập nhật/Sao lưu/Nhân viên quầy rải ở đây, đã gom vào Hệ
            thống. Windows màn rộng giữ hàng cũ. */}
        {isWide ? (
        <View style={styles.rowBetween}>
          <Text style={[styles.pageTitle, { color: colors.foreground, flex: 1 }]}>Bán hàng nhanh</Text>
          <RefreshLatestButton
            color={colors.foreground}
            borderColor={colors.border}
            backgroundColor={colors.surface}
            syncing={syncing}
            onNativeRefresh={refreshState}
          />
          {/* Đường vào màn Sao lưu cho cả SALES (xem trước) lẫn ADMIN
              (08/12, V-1 đợt preview-sales: đường vào duy nhất trước đây
              nằm trong Dashboard bị AdminOnlyGate chặn nên SALES không
              tới được /backup). Dùng lại icon + route sẵn có. */}
          <Pressable
            onPress={() => router.push("/backup")}
            style={[
              styles.jumpCartBtn,
              {
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
              },
            ]}
          >
            <IconSymbol name="externaldrive.fill" size={15} color={colors.foreground} />
            <Text style={{ color: colors.foreground, fontSize: 12, fontWeight: "800" }}>Sao lưu</Text>
          </Pressable>
          <CounterModeToggle />
        </View>
        ) : null}

        {/* Thanh chuyển 2 bước gọn gàng trên màn hình dọc Android */}
        {!isWide ? (
          <View style={[styles.stepSwitch, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Pressable
              onPress={() => setMobileStep("catalog")}
              style={[
                styles.stepBtn,
                mobileStep === "catalog" && { backgroundColor: colors.selectedBg, borderWidth: 1, borderColor: colors.selectedBorder },
              ]}
            >
              <Text
                style={{
                  color: mobileStep === "catalog" ? colors.primary : colors.foreground,
                  fontSize: 12,
                  fontWeight: "800",
                }}
              >
                1. Chọn hàng
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setMobileStep("cart")}
              style={[
                styles.stepBtn,
                mobileStep === "cart" && { backgroundColor: colors.selectedBg, borderWidth: 1, borderColor: colors.selectedBorder },
              ]}
            >
              <Text
                style={{
                  color: mobileStep === "cart" ? colors.primary : colors.foreground,
                  fontSize: 12,
                  fontWeight: "800",
                }}
              >
                2. Giỏ ({cartQtyCount})
              </Text>
            </Pressable>
          </View>
        ) : null}

        {isWide ? (
          <View style={[styles.split, styles.splitWide]}>
            {catalogBlock}
            {cartBlock}
          </View>
        ) : mobileStep === "catalog" ? (
          catalogBlock
        ) : (
          cartBlock
        )}
      </ScrollView>

      {/* Đợt v2.0 (Bán nhanh): thanh tóm tắt giỏ CỐ ĐỊNH phía dưới (theo demo)
          — thay pill nổi "Giỏ (n) · Xđ" trùng lặp đã bỏ ở header. */}
      {!isWide && cartQtyCount > 0 ? (
        <Pressable
          onPress={() => setMobileStep(mobileStep === "catalog" ? "cart" : "catalog")}
          style={[styles.bottomBar, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <View>
            <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "800" }}>
              Giỏ ({cartQtyCount} món)
            </Text>
            <Text style={{ color: colors.primary, fontSize: 15, fontWeight: "800" }}>{formatVnd(grandTotal)}</Text>
          </View>
          <Text style={{ color: colors.primary, fontSize: 13, fontWeight: "800" }}>
            {mobileStep === "catalog" ? "Xem giỏ →" : "← Chọn hàng"}
          </Text>
        </Pressable>
      ) : null}

      <VietQrModal
        visible={qrOpen}
        bank={dataset?.bank}
        amount={effectivePaid}
        content={transferContent}
        boaQrImageDataUrl={bankQr.boaQr?.qrImageDataUrl ?? null}
        boaCode={bankQr.boaQr?.code ?? null}
        boaHostedUrl={bankQr.boaQr?.hostedUrl ?? null}
        onCheckPayment={bankQr.boaQr ? () => void bankQr.check() : undefined}
        checking={bankQr.checking}
        checkMessage={bankQr.checkMessage}
        checkPaid={bankQr.checkPaid}
        onConfirmReceived={() => {
          setQrOpen(false);
          void handleCheckout();
        }}
        onClose={() => {
          setQrOpen(false);
          bankQr.reset();
        }}
      />

      {/* Đợt v2.0 (Bán nhanh): modal hoàn tất sau checkout — mã đơn + tiền
          thối (nếu có) + đường đi tiếp. */}
      <Modal visible={doneOrder !== null} transparent animationType="fade" onRequestClose={() => setDoneOrder(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Đã tạo đơn {doneOrder?.ref}</Text>
            {doneOrder && doneOrder.change > 0 ? (
              <Text style={{ color: colors.success, fontSize: 15, fontWeight: "800" }}>
                Tiền thối: {formatVnd(doneOrder.change)}
              </Text>
            ) : null}
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              Đơn đã ghi vào Sổ quỹ và Đơn hàng. Giỏ đã được làm sạch để bán đơn tiếp theo.
            </Text>
            <View style={styles.modalActions}>
              {roleLoaded && isAdmin ? (
              <Pressable
                onPress={() => {
                  setDoneOrder(null);
                  router.push("/cashbook");
                }}
                style={[styles.mBtn, { borderColor: colors.border }]}
              >
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Xem Sổ quỹ</Text>
              </Pressable>
              ) : null}
              <Pressable
                onPress={() => setDoneOrder(null)}
                style={[styles.mBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>+ Tạo đơn mới</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal sửa giá món "Chưa có giá" (luật cũ M-8): chỉ đổi giá bán
          khách; server lược mọi trường khác với SALES. */}
      <Modal visible={Boolean(priceEditTarget)} transparent animationType="fade" onRequestClose={() => setPriceEditTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Sửa giá · {priceEditTarget?.name}</Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              Món chưa có giá bán nên chưa thêm vào giỏ được. Nhập giá bán khách rồi lưu.
            </Text>
            <MoneyInput label="Giá bán khách" value={priceEditValue} onChangeValue={setPriceEditValue} />
            {priceEditError ? (
              <Text testID="price-edit-error" style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>
                {priceEditError}
              </Text>
            ) : null}
            <View style={styles.modalActions}>
              <Pressable onPress={() => setPriceEditTarget(null)} style={[styles.mBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
              <Pressable
                disabled={syncing || priceEditValue <= 0}
                onPress={async () => {
                  if (!priceEditTarget || priceEditValue <= 0) return;
                  const p = priceEditTarget;
                  setPriceEditError("");
                  try {
                  await upsertProduct({
                    id: p.id,
                    name: p.name,
                    kind: p.kind,
                    sku: p.sku,
                    model: p.model,
                    brand: p.brand,
                    color: p.color,
                    imei: p.imei,
                    cost: p.cost,
                    price: priceEditValue,
                    qty: p.qty,
                    note: p.note,
                  });
                  } catch (e) {
                    setPriceEditError(e instanceof Error ? e.message : "Lưu giá thất bại, hãy thử lại.");
                    return;
                  }
                  setPriceEditTarget(null);
                }}
                style={[styles.mBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Lưu giá</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 32, gap: 12 },
  containerWide: { maxWidth: 1240, width: "100%", alignSelf: "center", paddingHorizontal: 28 },
  pageTitle: { fontSize: 21, fontWeight: "800" },
  jumpCartBtn: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999 },
  stepSwitch: { flexDirection: "row", borderWidth: 1, borderRadius: 12, padding: 4, gap: 4 },
  stepBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: "center" },
  split: { gap: 14 },
  splitWide: { flexDirection: "row", alignItems: "flex-start" },
  panel: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  svcToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  serviceBox: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  presetChip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, borderWidth: 1 },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 40,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14 },
  chipRow: { gap: 6, paddingVertical: 2 },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: "600" },
  productList: { gap: 8 },
  productRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    padding: 11,
    gap: 10,
  },
  inCartPill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 },
  prodName: { fontSize: 14, fontWeight: "700" },
  prodMeta: { fontSize: 11, marginTop: 2 },
  prodRight: { alignItems: "flex-end", gap: 4 },
  prodPrice: { fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] },
  addTag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  addTagText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  emptyText: { fontSize: 13, paddingVertical: 14 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  cartCard: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  svcBadge: { paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, borderWidth: 1 },
  qtyBox: { flexDirection: "row", alignItems: "center", gap: 8 },
  qtyBtn: { width: 28, height: 28, borderRadius: 8, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  qtyVal: { fontSize: 14, fontWeight: "700", minWidth: 18, textAlign: "center" },
  warrantyWrap: { gap: 4 },
  miniLabel: { fontSize: 11, fontWeight: "600" },
  warrantyRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  wChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1 },
  wChipText: { fontSize: 11, fontWeight: "600" },
  subBox: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 8 },
  twoCol: { flexDirection: "row", gap: 8, alignItems: "center" },
  smallInput: { borderWidth: 1, borderRadius: 10, height: 44, paddingHorizontal: 10, fontSize: 14, fontWeight: "700" },
  textInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 14 },
  methodBtn: { flex: 1, height: 42, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  toggleRow: { borderWidth: 1, borderRadius: 10, padding: 11 },
  summaryBox: { borderRadius: 12, padding: 14, gap: 6 },
  // N1 (checker NO-GO pha 1): summaryTotal trắng trên thẻ trắng tàng hình —
  // summaryBox đã sang surface trắng, số tổng phải dùng token primary (số chính,
  // nổi bật như số hero dashboard) thay vì trắng thời nền tối.
  summaryTotal: { color: SchemeColors.light.primary, fontSize: 20, fontWeight: "800", fontVariant: ["tabular-nums"] },
  qrBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  checkoutBtn: { height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  checkoutBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.65)", justifyContent: "center", padding: 14 },
  modalCard: { width: "100%", maxWidth: 480, borderWidth: 1, borderRadius: 16, padding: 18, gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 6 },
  mBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
  // Đợt v2.0 (Bán nhanh): gợi ý nhanh tiền khách đưa + thanh giỏ cố định.
  cashQuickRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  cashQuickChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  bottomBar: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    shadowColor: "#0F172A",
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
});
