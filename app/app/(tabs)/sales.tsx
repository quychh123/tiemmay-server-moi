import { useFocusEffect, useRouter } from "expo-router";
import { GlassMaterialize, GlassPressable as Pressable, GlassSegmented, StaggerRise } from "@/components/liquid-glass";
import { OBSIDIAN, OBSIDIAN_FORM } from "@/lib/obsidian";
import { useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Dimensions,
  useWindowDimensions,
  View,
} from "react-native";
import { MoneyInput } from "@/components/money-input";
import { ConfirmModal } from "@/components/confirm-modal";
import { ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { ScreenContainer, useBottomInset } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { SquircleIcon } from "@/components/squircle-icon";
import { ProductIsoIcon } from "@/components/product-iso-icon";
import { V45, V45Chip, V45Head, V45Icon, V45_PRIMARY_GRADIENT } from "@/components/v45-ui";
import { VietQrModal } from "@/components/vietqr-modal";
import { CustomerRequests } from "@/components/customer-requests";
import { subscribeRobotPendingAction, takeRobotPendingAction } from "@/features/ai-bot/robot-draft-store";
import {
  buildMobileSalesCatalog,
  MOBILE_SALES_PILLS,
  MOBILE_SALES_TABS,
  mobileSalesBadges,
  resolveMobileSalesFilter,
  type MobileSalesPill,
  type MobileSalesTab,
} from "@/components/sales-mobile-catalog";
import { useBankPaymentQr } from "@/hooks/use-bank-payment-qr";
import { useColors } from "@/hooks/use-colors";
import { SchemeColors } from "@/constants/theme";
import { useShowCost } from "@/lib/counter-mode";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import { cartBarBottomOffset, floatingNavTopOffset } from "@/lib/floating-nav";
import { newIdemKey, useStoreData } from "@/lib/store-provider";
import { useIsAdmin } from "@/hooks/use-is-admin";
import {
  amountFromPercent,
  buildTicketOrderLinks,
  buildTransferContent,
  calcCartDiscount,
  formatVnd,
  isConfiguredStoreBank,
  isPhoneKind,
  isProductSellable,
  isStockTracked,
  lowStockCount,
  isYmd,
  isWarrantyEligible,
  cuongLucTypeLabel,
  debtIdentityError,
  generateUniqueShortSku,
  validateCuongLucInput,
  matchesSearch,
  maxCartQty,
  minimumCheckoutPaidAmount,
  percentFromAmount,
  PRODUCT_KIND_LABELS,
  sortAccessoriesInPlace,
  summarizeTicketPayment,
  ticketMachines,
  ticketMachineTotals,
  ticketPartsCost,
  WARRANTY_CHIPS,
  type DiscountMode,
  type PaymentMethod,
  type Product,
  type RepairTicket,
} from "@/shared/money-engine";

interface CartLine {
  key: string;
  product: Product | null; // null = Dịch vụ nhanh / món ngoài kho / phiếu sửa
  // 22/12: dong phieu sua dua tu nut Tra may & ket so — gia = con phai thu
  // (tong phieu - da thu truoc), qty co dinh 1, checkout gui ticketId.
  ticketId?: string;
  ticketMeta?: string;
  // 22/12 vong 2: phieu da co don song chua tra may — gia dong = con no
  // that cua don cu, tien thu ghi vao don cu (khong tao don moi, khong
  // giam gia gio len no cu). Ref de hien ro tren dong gio.
  ticketLiveOrderRef?: string;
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

const MOBILE_BADGE_COLORS = {
  neutral: { backgroundColor: "#E4EFFD", color: "#5F646E" },
  ok: { backgroundColor: "rgba(74,222,128,0.12)", color: "#14663F" },
  low: { backgroundColor: OBSIDIAN.chip, color: OBSIDIAN.secondary },
  one: { backgroundColor: "rgba(253,164,175,0.12)", color: "#FDA4AF" },
  warn: { backgroundColor: OBSIDIAN.chip, color: OBSIDIAN.secondary },
} as const;

// Demo Android 5.0 (15/12, anh chốt): palette kính tối + vàng cho màn
// hẹp <700. Chỉ áo trình bày; giỏ/checkout/nợ/QR giữ nguyên handler cũ.
const DEMO50 = {
  gold: "#0A7AFF",
  gold2: OBSIDIAN.secondary,
  goldText: "#FFFFFF",
  muted: "#5F646E",
  line: "rgba(110,155,200,0.45)",
  glass: "#FFFFFF",
} as const;

// Windows V45: áo tối demo chỉ cho nhánh rộng
// (>=860, Bán hàng >=900) — nền gần đen, thẻ kính .055-.09 bo 20-24, viền
// .14, lens pill, tiền/badge màu, CTA vàng. Phone/màn hẹp giữ nguyên:


/**
 * Dòng món màn hẹp theo demo 6.67": memo để gõ tìm kiếm/đổi số lượng một món
 * không buộc mọi dòng catalog render lại khi props của chúng không đổi.
 * Handler giỏ/sửa giá vẫn là handler POS cũ ở SalesScreen.
 */
const MobileProductRow = React.memo(function MobileProductRow({
  product,
  index,
  qty,
  showCost,
  demo50,
  cardWidth,
  onPress,
  onDecrement,
  onIncrement,
  onEditCuongLuc,
  canEditCuongLucPrice,
}: {
  product: Product;
  index: number;
  qty: number;
  showCost: boolean;
  demo50?: boolean;
  cardWidth?: number;
  onPress: (product: Product) => void;
  onDecrement: (product: Product) => void;
  onIncrement: (product: Product) => void;
  // Đợt 20/12: ADMIN sửa cường lực cùng form thêm; SALES không được truyền.
  onEditCuongLuc?: (product: Product) => void;
  // Vòng 2 (Nhẹ6): SALES không sửa giá cường lực — thẻ chỉ ghi "Chưa có
  // giá", không ghi "Sửa giá" như món phụ kiện SALES sửa được.
  canEditCuongLucPrice?: boolean;
}) {
  const badges = mobileSalesBadges(product);
  const stockBadge = badges.find((b) => b.tone === "ok" || b.tone === "low" || b.tone === "one");
  const priceLocked = product.price <= 0;
  const stepper = (
    <View style={[styles.mobileStepper, demo50 && styles.mobileStepper50, qty <= 0 && { justifyContent: "flex-end" }]}>
      {qty > 0 ? (
      <>
      <Pressable
        testID={`mobile-minus-${product.id}`}
        accessibilityLabel={`Giảm ${product.name}`}
        disabled={qty <= 0}
        onPress={() => onDecrement(product)}
        style={[
          styles.mobileStepBtn,
          qty <= 0 ? styles.mobileStepBtnDisabled : styles.mobileStepBtnMinus,
          demo50 && styles.mobileStepBtn50,
          demo50 && (qty <= 0 ? styles.mobileStepBtnDisabled50 : styles.mobileStepBtnMinus50),
        ]}
      >
        <Text
          style={[
            styles.mobileStepBtnText,
            qty <= 0 ? styles.mobileStepBtnTextDisabled : styles.mobileStepBtnTextMinus,
            demo50 && (qty <= 0 ? styles.mobileStepBtnTextDisabled50 : styles.mobileStepBtnTextMinus50),
          ]}
        >
          −
        </Text>
      </Pressable>
      <Text
        testID={`mobile-qty-${product.id}`}
        style={[styles.mobileStepQty, demo50 && styles.mobileStepQty50]}
      >
        {qty}
      </Text>
      </>
      ) : null}
      <Pressable
        testID={`mobile-plus-${product.id}`}
        disabled={priceLocked}
        accessibilityLabel={
          product.price > 0 ? `Thêm ${product.name}` : `Sửa giá ${product.name}`
        }
        onPress={() => onIncrement(product)}
        style={[
          styles.mobileStepBtn,
          qty > 0 ? styles.mobileStepBtnPlusSelected : styles.mobileStepBtnPlus,
          demo50 && styles.mobileStepBtn50,
          demo50 && styles.mobileStepBtnPlus50,
          demo50 && qty > 0 && styles.mobileStepBtnPlusSelected50,
          priceLocked && { opacity: 0.35 },
        ]}
      >
        <Text
          style={[
            styles.mobileStepBtnText,
            qty > 0 ? styles.mobileStepBtnTextPlusSelected : styles.mobileStepBtnTextPlus,
            demo50 && styles.mobileStepBtnTextPlus50,
            demo50 && qty > 0 && styles.mobileStepBtnTextPlusSelected50,
          ]}
        >
          +
        </Text>
      </Pressable>
    </View>
  );
  if (demo50) {
    // Đợt gọn 17/12 (anh báo 1806 "như cũ"): thẻ lưới 2 cột kiểu
    // dashboard — icon + chip tồn, tên 2 dòng, meta 2 dòng (SKU riêng
    // 1 dòng, loại/Gốc dòng dưới; bỏ lặp tên nhóm), thanh tồn ở đáy
    // thẻ, giá + stepper hàng cuối. Vòng 2 (checker V1/V2): giá và
    // SKU không bao giờ bị cắt — font tự co theo độ dài + bề ngang
    // thẻ, stepper thu gọn 25. Cường lực chip = model, máy chip =
    // IMEI, SIM/dịch vụ chip "Không quản tồn" (luật cũ). SALES ẩn Gốc.
    // Món chưa giá vẫn hiện tồn trên chip + thanh tồn (N1), dòng meta
    // dưới ghi "Chưa có giá · Sửa giá".
    const noStockKind = product.kind === "sim" || product.kind === "dich_vu";
    const chipBadge = stockBadge ?? badges[0];
    const hasStockChip =
      !!stockBadge ||
      (product.price <= 0 && (product.kind === "phu_kien" || product.kind === "linh_kien"));
    const chipLabel = hasStockChip
      ? product.qty <= 0
        ? "Hết hàng"
        : product.qty <= 5
          ? `Sắp hết · ${product.qty}`
          : `Tồn ${product.qty}`
      : noStockKind
        ? "Không quản tồn"
        : product.price <= 0
          ? "Chưa có giá"
          : (chipBadge?.label ?? "");
    const chipTone = hasStockChip
      ? product.qty <= 5
        ? { backgroundColor: OBSIDIAN.chip, color: OBSIDIAN.negative }
        : { backgroundColor: OBSIDIAN.chip, color: OBSIDIAN.positive }
      : chipBadge?.tone === "warn"
        ? { backgroundColor: OBSIDIAN.chip, color: OBSIDIAN.amber }
        : { backgroundColor: OBSIDIAN.chip, color: OBSIDIAN.secondary };
    const metaExtra =
      product.price <= 0
        ? product.kind === "cuong_luc" && !canEditCuongLucPrice
          ? "Chưa có giá"
          : "Chưa có giá · Sửa giá"
        : badges
            .filter((b) => b !== chipBadge && b.tone !== "warn")
            .map((b) => b.label)
            .join(" · ");
    const stockPct = hasStockChip
      ? Math.max(product.qty > 0 ? 6 : 0, Math.min(100, (product.qty / 20) * 100))
      : 0;
    // Bề ngang chữ trong thẻ = cardWidth - padding 6x2 - viền 1x2.
    const cardInner = (cardWidth ?? 179) - 22; // padding10x2 + vien1x2 (24/12 gon the)
    const priceText = product.price > 0 ? formatVnd(product.price) : "Giá 0đ — chưa bán được";
    // Giá cạnh stepper 25x2 + số 11 + gap 4x2 = 69, gap giá-stepper 5:
    // font co để giá trọn (ước lượng bề ngang chữ ở font 13 ~7,4px/ký tự).
    const priceAvail = cardInner - 54; // nut + 48 + gap 6, gia canh nut (24/12)
    const priceFontSize = Math.max(
      9.5,
      Math.min(13, Math.floor(((13 * priceAvail) / (priceText.length * 7.4)) * 2) / 2),
    );
    // Meta 1 dong tron (vong 2, demo .p-meta 1 dong): SKU · meta · Goc,
    // font co theo do dai de khong cat chu; SALES khong co Goc.
    const gocText = showCost && product.price > 0 ? `Gốc ${formatVnd(product.cost)}` : "";
    // Đợt 20/12: thẻ cường lực ADMIN có nút Sửa chiếm chỗ — bỏ SKU khỏi
    // meta để loại + Gốc hiện đủ không bị cắt (SKU vẫn thấy trong form sửa).
    const metaLineText =
      (onEditCuongLuc && product.kind === "cuong_luc"
        ? [metaExtra, gocText]
        : [product.sku, metaExtra, gocText]
      )
        .filter(Boolean)
        .join(" · ") || " ";
    const metaAvail = cardInner - (onEditCuongLuc && product.kind === "cuong_luc" ? 44 : 0);
    const metaLineFontSize = Math.max(
      7.5,
      Math.min(10.5, Math.floor((metaAvail / (metaLineText.length * 0.58)) * 2) / 2),
    );
    // Tên thẻ tự co font (vòng 3, checker V2 còn sót): ước lượng xuống
    // dòng theo từng từ trên bề ngang trong thẻ (bề ngang ký tự
    // ~0,56×font, thận trọng hơn đo thật) — tên cần >2 dòng ở font 13
    // thì giảm dần 0,5 tới khi vừa 2 dòng (sàn 9). lineHeight/minHeight
    // giữ nguyên nên thẻ vẫn 117px, hết cắt dọc ở 360
    // ("Kính cường lực KingKong iPhone 14/15" cần 3 dòng ở font 13).
    const nameLinesAt = (font: number) => {
      const charW = font * 0.56;
      let lines = 1;
      let cur = 0;
      for (const word of product.name.split(/\s+/).filter(Boolean)) {
        const wordW = word.length * charW;
        if (cur === 0) cur = wordW;
        else if (cur + charW + wordW <= cardInner) cur += charW + wordW;
        else {
          lines += 1;
          cur = wordW;
        }
        while (cur > cardInner) {
          lines += 1;
          cur -= cardInner;
        }
      }
      return lines;
    };
    let nameFontSize = 13;
    while (nameFontSize > 9 && nameLinesAt(nameFontSize) > 2) nameFontSize -= 0.5;
    if (product.kind === "cuong_luc") {
      // 23/12: cuong luc danh sach 1 cot, hien du model tuong thich,
      // khong cat ten; gia co nhan, khong quan ton ghi 1 lan.
      return (
        <Pressable
          testID={`mobile-product-${product.id}`}
          onPress={() => onPress(product)}
          style={({ pressed }) => [
            styles.mobileCuongLucCard,
            qty > 0 && styles.mobileProductRowSelected50,
            pressed && styles.mobilePressed,
          ]}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={styles.mobileCuongLucName}>{product.name}</Text>
            <Text style={styles.mobileCuongLucModel}>
              Tương thích: {product.model || "Chưa ghi model"}
              {cuongLucTypeLabel(product.type) ? ` · ${cuongLucTypeLabel(product.type)}` : ""}
            </Text>
            <Text style={[styles.mobileCuongLucPrice, priceLocked && { color: "#C2493E" }]}>
              {priceLocked
                ? "Giá 0đ — chưa bán được, cần kiểm tra giá"
                : `Giá bán: ${formatVnd(product.price)} · Không quản tồn${showCost ? ` · Gốc: ${formatVnd(product.cost)}` : ""}`}
            </Text>
          </View>
          {onEditCuongLuc ? (
            <Pressable
              testID={`edit-cuong-luc-${product.id}`}
              accessibilityLabel={`Sửa cường lực ${product.name}`}
              onPress={() => onEditCuongLuc(product)}
              style={styles.cuongEditBtn50}
            >
              <Text style={styles.cuongEditText50}>Sửa</Text>
            </Pressable>
          ) : null}
          {stepper}
        </Pressable>
      );
    }
    return (
      <Pressable
        testID={`mobile-product-${product.id}`}
        onPress={() => onPress(product)}
        style={({ pressed }) => [
          styles.mobileProductCard50,
          cardWidth ? { width: cardWidth } : null,
          qty > 0 && styles.mobileProductRowSelected50,
          pressed && styles.mobilePressed,
        ]}
      >
        <View style={styles.mobileCardTop50}>
          <View style={styles.mobileThumb50}>
            <ProductIsoIcon product={product} size={34} />
          </View>
          {chipLabel ? (
            <View style={[styles.mobileStockChip50, { backgroundColor: chipTone.backgroundColor }]}>
              <Text style={[styles.mobileStockChipText50, { color: chipTone.color }]} numberOfLines={1}>
                {chipLabel}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.mobileProductName50, { fontSize: nameFontSize }]} numberOfLines={2}>
          {product.name}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text
            style={[
              styles.mobileMeta50,
              styles.mobileMetaLine50,
              { fontSize: metaLineFontSize, flex: 1, minWidth: 0 },
              product.price <= 0 && { color: "#8A5A00", fontWeight: "700" },
            ]}
            numberOfLines={1}
          >
            {metaLineText}
          </Text>

        </View>
        <View style={[styles.mobileCardBottom50, qty > 0 && { flexDirection: "column", alignItems: "stretch", gap: 6 }]}>
          <Text
            style={[styles.mobileProductPrice50, { fontSize: priceFontSize, flexShrink: 1, minWidth: 0 }]}
            numberOfLines={1}
          >
            {priceText}
          </Text>
          {stepper}
        </View>
        {hasStockChip ? (
          <View style={styles.mobileStockBar50}>
            <View
              style={[
                styles.mobileStockFill50,
                {
                  width: `${stockPct}%`,
                  backgroundColor: OBSIDIAN.blue,
                },
              ]}
            />
          </View>
        ) : null}
      </Pressable>
    );
  }
  return (
    <Pressable
      testID={`mobile-product-${product.id}`}
      onPress={() => onPress(product)}
      style={({ pressed }) => [
        styles.mobileProductRow,
        index > 0 && styles.mobileProductRowDivider,
        qty > 0 && styles.mobileProductRowSelected,
        pressed && styles.mobilePressed,
      ]}
    >
      <Text style={styles.mobileProductIndex}>{index + 1}</Text>
      <View style={styles.mobileProductInfo}>
        <Text style={styles.mobileProductName} numberOfLines={2}>
          {product.name}
        </Text>
        <View style={styles.mobileBadgeRow}>
          {badges.map((badge) => (
            <View
              key={badge.label}
              style={[
                styles.mobileBadge,
                { backgroundColor: MOBILE_BADGE_COLORS[badge.tone].backgroundColor },
              ]}
            >
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[
                  styles.mobileBadgeText,
                  { color: MOBILE_BADGE_COLORS[badge.tone].color },
                ]}
              >
                {badge.label}
              </Text>
            </View>
          ))}
          {showCost && product.price > 0 ? (
            <View style={[styles.mobileBadge, styles.mobileCostBadge]}>
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[styles.mobileBadgeText, styles.mobileCostBadgeText]}
              >
                Gốc {formatVnd(product.cost)}
              </Text>
            </View>
          ) : null}
          {onEditCuongLuc && product.kind === "cuong_luc" ? (
            <Pressable
              testID={`edit-cuong-luc-${product.id}`}
              accessibilityLabel={`Sửa cường lực ${product.name}`}
              onPress={() => onEditCuongLuc(product)}
              style={styles.cuongEditBtn50}
            >
              <Text style={styles.cuongEditText50}>Sửa</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={styles.mobileProductRight}>
        <Text style={styles.mobileProductPrice}>
          {product.price > 0 ? formatVnd(product.price) : "Chưa có giá"}
        </Text>
        {stepper}
      </View>
    </Pressable>
  );
});

export default function SalesScreen() {
  // Stagger demo chạy khi màn active (tab mount ẩn từ đầu).
  const [staggerActive, setStaggerActive] = useState(false);
  useFocusEffect(useCallback(() => {
    // Vong 4 A6 (checker vong 3): Windows web >=700 stagger phai chay
    // that — ban cu early-return nen staggerActive khong bao gio bat,
    // the lech co dinh translateY(10px). Focus bat, blur tat de replay
    // moi lan vao panel nhu demo (StaggerRise motion Windows replay
    // khi active false->true; reduced-motion tu ve dich ngay).
    // Phone giu nguyen: bat 1 lan, khong tat khi blur (fix lag 18/12).
    const isWindowsWeb = Platform.OS === "web" && Dimensions.get("window").width >= 700;
    setStaggerActive(true);
    if (!isWindowsWeb) return;
    return () => setStaggerActive(false);
  }, []));
  const baseColors = useColors();
  const bottomInset = useBottomInset();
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
  const colors = baseColors;
  // Demo Android 5.0 chỉ áp phone/narrow (<700); Windows rộng POS giữ nguyên.
  const isPhoneFrame = useIsPhoneFrame();
  const demo50 = isPhoneFrame && width < 700;
  const { dataset, checkout, upsertProduct, deleteProduct, syncing, notify, refreshState } = useStoreData();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const params = useLocalSearchParams<{ customerName?: string; customerPhone?: string; returnTicketId?: string; returnNonce?: string; phoneProductId?: string; phoneNonce?: string }>();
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

  // Áo Bán nhanh Android demo 6.67" (14/12): catalog nhóm + thanh giỏ đáy +
  // bottom sheet. Chỉ state trình bày màn hẹp; giỏ/checkout dùng chung POS cũ.
  const [mobileTab, setMobileTab] = useState<MobileSalesTab>("all");
  const [mobilePill, setMobilePill] = useState<MobileSalesPill>("all");
  const [cartSheetOpen, setCartSheetOpen] = useState(false);
  // Vong 2 (checker Nang 1): SALES Android ban dien thoai qua man chon
  // may rieng ngoai danh sach Ban nhanh (chi ten/IMEI/gia ban, khong
  // von/loi, khong mo Kho quan tri) -> vao gio/checkout san co.
  const [phonePickerOpen, setPhonePickerOpen] = useState(false);
  const [phoneQuery, setPhoneQuery] = useState("");
  const [clearCartConfirmOpen, setClearCartConfirmOpen] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [serviceError, setServiceError] = useState("");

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
  // 23/12 (prompt Manus) + V45 Windows 25/12: Ban nhanh sang san
  // Tien mat ca Android lan Windows, doi duoc Chuyen khoan.
  const [method, setMethod] = useState<PaymentMethod | null>("tien_mat");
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

  // 22/12 (anh chốt): nút "Trả máy & kết sổ" / "Thu nợ" ở Sửa chữa đưa phiếu
  // vào GIỎ này (returnTicketId + returnNonce mỗi lần bấm). Chưa checkout thì
  // phiếu chưa đổi trạng thái, chưa sinh tiền/nợ; xóa khỏi giỏ cũng vậy.
  const returnParamRef = useRef("");
  const cartRef = useRef<CartLine[]>([]);
  cartRef.current = cart;
  useEffect(() => {
    const ticketId = params.returnTicketId ? String(params.returnTicketId) : "";
    const sig = `${ticketId}|${params.returnNonce ?? ""}`;
    if (!ticketId || !dataset || sig === returnParamRef.current) return;
    returnParamRef.current = sig;
    const ticket = dataset.tickets.find((t) => t.id === ticketId);
    if (!ticket) {
      notify("error", "Không tìm thấy phiếu sửa để đưa vào giỏ. Hãy tải lại dữ liệu rồi thử lại.");
      return;
    }
    if (ticket.status === "cancelled") {
      notify("error", "Phiếu đã hủy, không thể đưa vào giỏ.");
      return;
    }
    const linkMap = buildTicketOrderLinks(dataset.orders, dataset.tickets);
    const sum = summarizeTicketPayment(ticket, dataset.orders, dataset.cash, linkMap);
    if (ticket.status === "da_tra" && sum.balanceDue <= 0) {
      notify("info", "Phiếu này đã trả máy và thanh toán đủ.");
      return;
    }
    if (ticket.status === "da_tra" && linkMap.get(ticket.id)) {
      notify("error", "Phiếu này đã có đơn đang mở. Hãy thu nốt công nợ tại tab Đơn hàng.");
      return;
    }
    if (cartRef.current.some((l) => l.ticketId === ticket.id)) {
      notify("info", "Phiếu sửa đã có trong giỏ hàng.");
      if (!isWide) setCartSheetOpen(true);
      return;
    }
    const ticketLine = buildTicketCartLine(ticket);
    setCart((prev) =>
      prev.some((l) => l.ticketId === ticket.id) ? prev : [...prev, ticketLine],
    );
    if (ticket.customerName) setCustomerName(ticket.customerName);
    if (ticket.customerPhone) setCustomerPhone(ticket.customerPhone);
    setCheckoutError("");
    if (!isWide) setCartSheetOpen(true);
    notify(
      "success",
      ticketLine.ticketLiveOrderRef
        ? `Đã đưa phiếu sửa ${ticket.model} vào giỏ — phiếu đã có đơn ${ticketLine.ticketLiveOrderRef}, tiền thu ghi vào đơn cũ, không tạo đơn mới.`
        : `Đã đưa phiếu sửa ${ticket.model} vào giỏ — thanh toán tại giỏ để trả máy & kết sổ.`,
    );
    // buildTicketCartLine doc dataset hien tai; cart/isWide chi de kiem tra hien thi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.returnTicketId, params.returnNonce, dataset]);

  // 23/12: dien thoai ban tu Kho IMEI (nut Ban may) vao checkout rieng
  // ngoai danh sach Ban nhanh — dung lai gio/checkout san co, giu thu
  // mot phan/no/hen ngay; xoa khoi gio khong doi trang thai may.
  const phoneParamRef = useRef("");
  useEffect(() => {
    const pid = params.phoneProductId ? String(params.phoneProductId) : "";
    const sig = `${pid}|${params.phoneNonce ?? ""}`;
    if (!pid || !dataset || sig === phoneParamRef.current) return;
    phoneParamRef.current = sig;
    const product = dataset.products.find((x) => x.id === pid);
    if (!product || !isPhoneKind(product.kind) || product.status === "da_ban" || product.qty <= 0) {
      notify("error", "Máy này không còn trong kho để bán. Hãy tải lại dữ liệu rồi thử lại.");
      return;
    }
    if (product.price <= 0) {
      notify("error", "Máy chưa có giá bán — hãy nhập giá ở Kho hàng trước khi bán.");
      return;
    }
    if (!cartRef.current.some((l) => l.product?.id === product.id)) {
      setCart((prev) =>
        prev.some((l) => l.product?.id === product.id)
          ? prev
          : [...prev, { key: `prod_${product.id}`, product, name: product.name, kind: product.kind, price: product.price, cost: product.cost, qty: 1, warrantyId: "none" }],
      );
    }
    setCheckoutError("");
    if (!isWide) setCartSheetOpen(true);
    notify("success", `Đã đưa ${product.name} vào checkout điện thoại — thanh toán hoặc ghi nợ tại giỏ.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.phoneProductId, params.phoneNonce, dataset]);

  // Dong phieu trong gio luon theo so lieu moi nhat (tra truoc o may khac thi
  // con phai thu giam theo, khong thu trung); phieu bi huy thi go khoi gio.
  useEffect(() => {
    if (!dataset || !cartRef.current.some((l) => l.ticketId)) return;
    let changed = false;
    const next: CartLine[] = [];
    for (const line of cartRef.current) {
      if (!line.ticketId) { next.push(line); continue; }
      const ticket = dataset.tickets.find((t) => t.id === line.ticketId);
      if (!ticket || ticket.status === "cancelled") { changed = true; continue; }
      const fresh = buildTicketCartLine(ticket);
      if (
        fresh.price !== line.price || fresh.ticketMeta !== line.ticketMeta ||
        fresh.name !== line.name || fresh.ticketLiveOrderRef !== line.ticketLiveOrderRef
      ) {
        changed = true;
        next.push({ ...line, price: fresh.price, cost: fresh.cost, name: fresh.name, ticketMeta: fresh.ticketMeta, ticketLiveOrderRef: fresh.ticketLiveOrderRef });
      } else next.push(line);
    }
    if (changed) setCart(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset]);


  // Sửa giá món "Chưa có giá" ngay trên màn Bán hàng — luật cũ M-8
  // (PATCH /api/products/:id, server.js:3265-3291): scope ban chỉ được
  // sửa GIÁ KHÁCH; server lược mọi trường khác (upsertProduct theo
  // actorRole) nên client gửi đủ field cũng chỉ đổi giá.
  const [priceEditTarget, setPriceEditTarget] = useState<Product | null>(null);
  const [priceEditValue, setPriceEditValue] = useState(0);

  // Đợt 20/12 (+ Thêm cường lực Android + Windows): 1 form dùng chung
  // hẹp/rộng, lưu qua upsertProduct sẵn có (kind cuong_luc, không quản
  // tồn, ẩn Kho theo luật cũ). Chỉ ADMIN và không chế độ quầy (showCost)
  // mới thấy nút/form vì form có giá gốc; SALES chỉ bán món sẵn.
  const canManageCuongLuc = roleLoaded && isAdmin && showCost;
  const [cuongFormOpen, setCuongFormOpen] = useState(false);
  const [cuongEditTarget, setCuongEditTarget] = useState<Product | null>(null);
  const [clName, setClName] = useState("");
  const [clModel, setClModel] = useState("");
  const [clType, setClType] = useState<"thuong" | "cnt" | "">("thuong");
  const [clCost, setClCost] = useState(0);
  const [clPrice, setClPrice] = useState(0);
  const [clError, setClError] = useState("");
  const [clDeleteOpen, setClDeleteOpen] = useState(false);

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

  const posBaseProducts = useMemo(
    () =>
      (dataset?.products ?? []).filter(
        (p) =>
          isProductSellable(p) ||
          // Món "Chưa có giá" (price 0) vẫn hiện để sửa giá ngay tại đây
          // (luật cũ M-8) thay vì ẩn hẳn — trừ pin (không bán lẻ qua giỏ).
          (p.price <= 0 && p.kind !== "pin" && p.status === "trong_kho" && p.qty > 0),
      ),
    [dataset?.products],
  );

  const mobileCatalog = useMemo(
    () =>
      buildMobileSalesCatalog(
        posBaseProducts,
        { tab: mobileTab, pill: mobilePill, query },
        (kind) => PRODUCT_KIND_LABELS[kind],
      ),
    [posBaseProducts, mobileTab, mobilePill, query],
  );

  // May con ton cho man chon may SALES: da ban/ton 0 an han; gia 0 van
  // hien nhung khoa chon (SALES khong sua gia may, ADMIN nhap o Kho).
  const salesPhones = useMemo(
    () =>
      (dataset?.products ?? [])
        .filter((p) => isPhoneKind(p.kind) && p.status === "trong_kho" && p.qty > 0)
        .filter((p) =>
          matchesSearch(`${p.name} ${p.sku} ${p.imei} ${p.model} ${p.color}`, phoneQuery),
        )
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, "vi")),
    [dataset?.products, phoneQuery],
  );

  // Dải tổng quan dashboard (đợt gọn 17/12): số thật của danh sách đang
  // hiện (đổi chip/tìm kiếm là số đổi theo, không trộn phạm vi). Tổng tồn
  // chỉ món quản tồn; sắp hết chỉ phụ kiện/linh kiện (máy 1 chiếc, cường
  // lực/SIM/dịch vụ không quản tồn nên không tính sắp hết).
  const mobileOverview = useMemo(() => {
    const visible = mobileCatalog.visible;
    return {
      items: visible.length,
      stock: visible
        .filter((p) => isStockTracked(p.kind) && p.status !== "da_ban")
        .reduce((s, p) => s + Math.max(0, p.qty), 0),
      low: lowStockCount(visible.filter((p) => p.kind === "phu_kien" || p.kind === "linh_kien")),
    };
  }, [mobileCatalog.visible]);

  const sellableProducts = useMemo(() => {
    const sellable = posBaseProducts
      .filter((p) =>
        kindFilter === "all"
          ? true
          : kindFilter === "may"
            ? isPhoneKind(p.kind)
            : kindFilter === "dich_vu"
              ? ["cuong_luc", "sim", "dich_vu"].includes(p.kind)
              : p.kind === kindFilter,
      )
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
  }, [posBaseProducts, kindFilter, query]);

  const kindCounts = useMemo(() => {
    const all = (dataset?.products ?? []).filter(isProductSellable);
    const map: Record<string, number> = { all: all.length };
    for (const p of all) {
      map[p.kind] = (map[p.kind] ?? 0) + 1;
      if (isPhoneKind(p.kind)) map.may = (map.may ?? 0) + 1;
      if (["cuong_luc", "sim", "dich_vu"].includes(p.kind)) map.dich_vu_nhom = (map.dich_vu_nhom ?? 0) + 1;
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

  const ticketSubtotal = useMemo(
    () =>
      cart
        .filter((l) => l.ticketId)
        .reduce((s, l) => s + l.price * l.qty, 0),
    [cart],
  );

  // 22/12 vong 2: phieu moi (chua don) moi nam trong co so giam gia; no
  // phieu don song da chot tong o don cu, chi thu dung phan con no.
  const ticketNewSubtotal = useMemo(
    () =>
      cart
        .filter((l) => l.ticketId && !l.ticketLiveOrderRef)
        .reduce((s, l) => s + l.price * l.qty, 0),
    [cart],
  );

  const otherSubtotal = useMemo(
    () =>
      cart
        .filter((l) => !isPhoneKind(l.kind) && !l.ticketId)
        .reduce((s, l) => s + l.price * l.qty, 0),
    [cart],
  );

  const totalCost = useMemo(
    () => cart.reduce((s, l) => s + l.cost * l.qty, 0),
    [cart],
  );

  // Cơ sở tính giảm khớp server checkoutOrder: giỏ có máy → chỉ phần máy;
  // giỏ không máy → phụ kiện/dịch vụ + phiếu (chính sách giảm cũ).
  const discountBase = phoneSubtotal > 0 ? phoneSubtotal : otherSubtotal + ticketNewSubtotal;
  const cartSubtotal = phoneSubtotal + otherSubtotal + ticketSubtotal;
  // Chi phu kien/dich vu moi khong duoc no; may + phieu duoc no/hen ngay.
  const isAccessoryOnly = phoneSubtotal === 0 && ticketSubtotal === 0 && !cart.some((l) => l.ticketId);

  const discount = useMemo(
    () =>
      resolveCartDiscount(
        { noDiscount, discountMode, discountMoney, discountPercentText },
        discountBase,
      ),
    [noDiscount, discountMode, discountMoney, discountPercentText, discountBase],
  );

  const grandTotal = Math.max(0, cartSubtotal - (discount?.amount ?? 0));
  // Fix 15/12 (giỏ trộn): phụ kiện/dịch vụ thu đủ 100% ngay cả khi trộn
  // máy — khóa tiền thu tối thiểu bằng helper chung với server (chốt cuối
  // ở checkoutOrder). Dòng phiếu (22/12) được nợ như điện thoại.
  const minimumPaid = minimumCheckoutPaidAmount({
    phoneSubtotal,
    ticketSubtotal,
    accessorySubtotal: otherSubtotal,
    discountAmount: discount?.amount ?? 0,
    discountBaseTicketSubtotal: ticketNewSubtotal,
  });
  const effectivePaid = partialMode
    ? Math.min(grandTotal, Math.max(minimumPaid, paidNow))
    : grandTotal;
  const remainingDebt = Math.max(0, grandTotal - effectivePaid);
  // Vong 2: o tien khach dua hien san dung tong (khong hien 0d kem nut mo); chua sua thi mac dinh dung tien
  // (grandTotal); chỉ tính tiền thối khi trả tiền mặt đủ, không trả một phần.
  const cashGiven = cashEdited ? cashInput : grandTotal;
  const cashChange = method === "tien_mat" && !partialMode ? Math.max(0, cashGiven - grandTotal) : 0;

  // Giỏ chỉ phụ kiện/dịch vụ không được ghi nợ: nếu giỏ đổi thành loại này
  // trong lúc trả một phần đang bật thì tắt trả một phần (trả đủ grandTotal).
  useEffect(() => {
    if (isAccessoryOnly && partialMode) setPartialMode(false);
  }, [isAccessoryOnly, partialMode]);
  const cartQtyCount = useMemo(() => cart.reduce((s, l) => s + l.qty, 0), [cart]);

  // Dong gio phieu sua (22/12): gia = con phai thu (tong - da thu truoc),
  // von con lai theo ty le con thu (chi hien ADMIN), meta tong/da thu/con thu
  // + tong tung may khi nhieu may. Server checkout tu tinh lai tu phieu goc.
  function buildTicketCartLine(ticket: RepairTicket): CartLine {
    const orders = dataset?.orders ?? [];
    const cash = dataset?.cash ?? [];
    const linkMap = buildTicketOrderLinks(orders, dataset?.tickets ?? []);
    const sum = summarizeTicketPayment(ticket, orders, cash, linkMap);
    const liveOrderId = ticket.status !== "da_tra" ? linkMap.get(ticket.id) : undefined;
    const liveOrder = liveOrderId ? orders.find((o) => o.id === liveOrderId) : undefined;
    const machines = ticketMachines(ticket);
    const fullCost = ticketPartsCost(ticket.parts);
    const cost =
      sum.totalDue > 0
        ? Math.max(0, fullCost - Math.min(fullCost, Math.round((fullCost * sum.paidTotal) / sum.totalDue)))
        : fullCost;
    const machineMeta =
      machines.length > 1
        ? ` · ${machines.map((m) => `${m.model || "Máy"} ${formatVnd(ticketMachineTotals(m).total)}`).join(" · ")}`
        : "";
    return {
      key: `ticket_${ticket.id}`,
      product: null,
      ticketId: ticket.id,
      name: `Sửa chữa: ${machines.map((m) => m.model).filter(Boolean).join(" + ") || ticket.model}`,
      kind: "phieu_sua",
      price: sum.balanceDue,
      cost,
      qty: 1,
      warrantyId: "none",
      ticketLiveOrderRef: liveOrder?.ref,
      ticketMeta: liveOrder
        ? sum.balanceDue > 0
          ? `Đã có đơn ${liveOrder.ref} · Tổng phiếu ${formatVnd(sum.totalDue)} · Đã thu ${formatVnd(sum.paidTotal)} · Còn nợ ${formatVnd(sum.balanceDue)} · Tiền thu ghi vào đơn cũ, không tạo đơn mới${machineMeta}`
          : `Đã có đơn ${liveOrder.ref} · Đã thu đủ · Cần thu 0đ — checkout chỉ trả máy & kết sổ${machineMeta}`
        : `Tổng phiếu ${formatVnd(sum.totalDue)} · Đã thu trước ${formatVnd(sum.paidTotal)} · Còn thu ${formatVnd(sum.balanceDue)}${machineMeta}`,
    };
  }

  const addProductToCart = useCallback((product: Product, addQty = 1) => {
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.product?.id === product.id);
      const limit = maxCartQty(product);
      if (idx >= 0) {
        const cur = prev[idx];
        if (cur.qty + addQty > limit) {
          notify("info", `Đã đạt giới hạn tồn kho (${limit}) cho ${product.name}.`);
          return prev;
        }
        const next = [...prev];
        next[idx] = { ...cur, qty: cur.qty + addQty };
        return next;
      }
      // Nhánh thêm mới cũng kẹp tồn như nhánh cộng dồn: qty vượt tồn
      // (Robot/bấm nhanh) không vào giỏ quá tồn thật.
      const clampedQty = Math.min(addQty, limit);
      if (clampedQty < addQty) {
        notify("info", `Đã đạt giới hạn tồn kho (${limit}) cho ${product.name}.`);
      }
      if (clampedQty <= 0) return prev;
      return [
        ...prev,
        {
          key: `prod_${product.id}`,
          product,
          name: product.name,
          kind: product.kind,
          price: product.price,
          cost: product.cost,
          qty: clampedQty,
          warrantyId: "none",
        },
      ];
    });
  }, [notify]);

  // Robot nội bộ 28/12: nháp bán phụ kiện/dịch vụ/điện thoại đưa vào
  // GIỎ sẵn có này; Robot không thanh toán/trừ kho/ghi quỹ. Phụ kiện/
  // cường lực/SIM/dịch vụ thu đủ 100% không nợ (tắt trả một phần khi
  // giỏ không có máy/phiếu); điện thoại giữ thu một phần/nợ/hẹn ngày.
  const robotHandledRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const consume = () => {
      if (!dataset) return;
      const action = takeRobotPendingAction("sale-accessory") ?? takeRobotPendingAction("sale-phone");
      if (!action || robotHandledRef.current.has(action.id)) return;
      robotHandledRef.current.add(action.id);
      const draft = action.draft;
      if (draft.type === "sale-accessory") {
        for (const item of draft.items) {
          const product = dataset.products.find((x) => x.id === item.productId);
          if (product) addProductToCart(product, item.qty);
        }
        if (draft.serviceLines.length) {
          setCart((prev) => [
            ...prev.filter((l) => !l.key.startsWith(`robot_${action.id}_`)),
            ...draft.serviceLines.map((line, i) => ({
              key: `robot_${action.id}_${i}`, product: null, name: line.name, kind: "dich_vu",
              price: line.price, cost: line.cost, qty: line.qty, warrantyId: "none",
            })),
          ]);
        }
        if (draft.customerName) setCustomerName(draft.customerName);
        if (draft.customerPhone) setCustomerPhone(draft.customerPhone);
        if (draft.discount > 0) { setNoDiscount(false); setDiscountMode("money"); setDiscountMoney(draft.discount); }
        if (!cartRef.current.some((l) => l.ticketId || (l.product && isPhoneKind(l.product.kind)))) {
          setPartialMode(false); setPaidNow(0); setDueDate("");
        }
        setCheckoutError("");
        if (!isWide) setCartSheetOpen(true);
        notify("success", "Robot đã đưa món vào giỏ — thu đủ 100%, không công nợ. Anh xác nhận thanh toán tại giỏ.");
      } else if (draft.type === "sale-phone") {
        const product = draft.productId ? dataset.products.find((x) => x.id === draft.productId) : null;
        if (!product) { notify("error", "Máy Robot chọn không còn trong kho — không nạp giỏ."); return; }
        if (!cartRef.current.some((l) => l.product?.id === product.id)) addProductToCart(product, 1);
        // Giỏ trộn máy + phụ kiện/dịch vụ kèm theo: nạp cả hai phía.
        for (const item of draft.items ?? []) {
          const acc = dataset.products.find((x) => x.id === item.productId);
          if (acc) addProductToCart(acc, item.qty);
        }
        if (draft.serviceLines?.length) {
          setCart((prev) => [
            ...prev.filter((l) => !l.key.startsWith(`robot_${action.id}_`)),
            ...draft.serviceLines!.map((line, i) => ({
              key: `robot_${action.id}_${i}`, product: null, name: line.name, kind: "dich_vu",
              price: line.price, cost: line.cost, qty: line.qty, warrantyId: "none",
            })),
          ]);
        }
        if (draft.customerName) setCustomerName(draft.customerName);
        if (draft.customerPhone) setCustomerPhone(draft.customerPhone);
        if (draft.discount > 0) { setNoDiscount(false); setDiscountMode("money"); setDiscountMoney(draft.discount); }
        setPartialMode(draft.debt > 0);
        setPaidNow(draft.paid);
        setDueDate(draft.dueDate ?? "");
        setCheckoutError("");
        if (!isWide) setCartSheetOpen(true);
        notify("success", "Robot đã đưa điện thoại vào giỏ — thanh toán hoặc ghi nợ tại giỏ.");
      }
    };
    consume();
    return subscribeRobotPendingAction(consume);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset, addProductToCart]);

  const openPriceEdit = useCallback((product: Product) => {
    // Vòng 2 (Nhẹ6): cường lực chỉ ADMIN sửa giá — SALES bấm món chưa
    // giá báo rõ ngay, không mở modal rồi mới bị server chặn (ngõ cụt).
    if (product.kind === "cuong_luc" && !(roleLoaded && isAdmin)) {
      notify("error", "Cường lực chưa có giá — Chỉ ADMIN được sửa giá cường lực.");
      return;
    }
    setPriceEditTarget(product);
    setPriceEditValue(0);
    setPriceEditError("");
  }, [roleLoaded, isAdmin, notify]);

  const handleMobileProductPress = useCallback(
    (product: Product) => {
      if (product.price <= 0) {
        openPriceEdit(product);
        return;
      }
      addProductToCart(product);
    },
    [addProductToCart, openPriceEdit],
  );

  function resetMobileFilters() {
    setQuery("");
    setMobileTab("all");
    setMobilePill("all");
  }

  function selectMobileTab(tab: MobileSalesTab) {
    const next = resolveMobileSalesFilter({ tab: mobileTab, pill: mobilePill }, { tab });
    setMobileTab(next.tab);
    setMobilePill(next.pill);
  }

  function selectMobilePill(pill: MobileSalesPill) {
    const next = resolveMobileSalesFilter({ tab: mobileTab, pill: mobilePill }, { pill });
    setMobileTab(next.tab);
    setMobilePill(next.pill);
  }

  // Mở form thêm (không target, giá để trống — không bịa giá, loại chọn
  // sẵn Thường hiện rõ) hoặc sửa (điền đúng món). Vòng 2 (Nhẹ5): món cũ
  // thiếu type giữ TRỐNG, bắt ADMIN chọn rõ trước khi lưu — không tự ghi
  // Thường lặng lẽ cho món có thể là Chống nhìn trộm.
  const openCuongLucForm = useCallback((product?: Product) => {
    setCuongEditTarget(product ?? null);
    setClName(product?.name ?? "");
    setClModel(product?.model ?? "");
    setClType(
      !product ? "thuong" : product.type === "cnt" ? "cnt" : product.type === "thuong" ? "thuong" : "",
    );
    setClCost(product?.cost ?? 0);
    setClPrice(product?.price ?? 0);
    setClError("");
    setCuongFormOpen(true);
  }, []);

  async function saveCuongLuc() {
    if (!clType) {
      setClError("Món cũ chưa ghi loại — hãy chọn Thường hoặc Chống nhìn trộm trước khi lưu.");
      return;
    }
    const input = { name: clName, model: clModel, type: clType, cost: clCost, price: clPrice };
    const err = validateCuongLucInput(input, dataset?.products ?? [], cuongEditTarget?.id);
    if (err) {
      setClError(err);
      return;
    }
    const sku =
      cuongEditTarget?.sku ||
      generateUniqueShortSku(
        { kind: "cuong_luc", name: clName.trim(), model: clModel.trim() },
        (dataset?.products ?? []).map((x) => x.sku).filter(Boolean),
      );
    try {
      await upsertProduct({
        id: cuongEditTarget?.id,
        name: clName.trim(),
        kind: "cuong_luc",
        sku: sku || undefined,
        model: clModel.trim(),
        brand: cuongEditTarget?.brand ?? "",
        color: cuongEditTarget?.color ?? "",
        imei: "",
        type: clType,
        cost: clCost,
        price: clPrice,
        qty: cuongEditTarget?.qty ?? 1,
        note: cuongEditTarget?.note,
        expectedRev: cuongEditTarget?.rev,
      });
    } catch (e) {
      // Lỗi server hiện trong form, giữ nguyên dữ liệu đã nhập để sửa lại.
      setClError(toVietnameseErrorMessage(e, "Lưu cường lực thất bại, hãy thử lại."));
      return;
    }
    const wasEdit = Boolean(cuongEditTarget);
    // Vòng 2: món đang trong giỏ mà sửa tên/giá thì dòng giỏ cập nhật
    // theo giá mới, tổng giỏ không nói dối giá cũ (server vẫn chốt cuối).
    if (cuongEditTarget) {
      const editId = cuongEditTarget.id;
      setCart((prev) =>
        prev.map((l) =>
          l.product?.id === editId
            ? {
                ...l,
                name: clName.trim(),
                price: clPrice,
                cost: clCost,
                product: { ...l.product, name: clName.trim(), model: clModel.trim(), type: clType, price: clPrice, cost: clCost },
              }
            : l,
        ),
      );
    }
    setCuongFormOpen(false);
    setCuongEditTarget(null);
    // Hiện ngay danh sách Cường lực: bỏ tìm kiếm/lọc cũ che món mới.
    setQuery("");
    setMobileTab("cuong_luc");
    setMobilePill("all");
    setKindFilter("dich_vu");
    notify("success", wasEdit ? `Đã sửa cường lực "${clName.trim()}".` : `Đã thêm cường lực "${clName.trim()}".`);
  }

  async function deleteCuongLuc() {
    if (!cuongEditTarget) return;
    const deletedId = cuongEditTarget.id;
    try {
      await deleteProduct({ productId: deletedId });
    } catch (e) {
      setClDeleteOpen(false);
      setClError(toVietnameseErrorMessage(e, "Xóa cường lực thất bại, hãy thử lại."));
      return;
    }
    // Vòng 2 (Vừa2): gỡ dòng giỏ của món vừa xóa — không để dòng ma
    // thanh toán lỗi "Sản phẩm không tồn tại". Giỏ trống thì reset
    // trạng thái phụ như xóa giỏ; modal sửa giá của món đó cũng đóng.
    const wasInCart = cart.some((l) => l.product?.id === deletedId);
    const nextCart = cart.filter((l) => l.product?.id !== deletedId);
    setCart(nextCart);
    if (nextCart.length === 0 && cart.length > 0) resetCartExtras();
    if (priceEditTarget?.id === deletedId) setPriceEditTarget(null);
    setClDeleteOpen(false);
    setCuongFormOpen(false);
    setCuongEditTarget(null);
    notify(
      "success",
      wasInCart
        ? "Đã xóa cường lực và gỡ món khỏi giỏ. Đơn đã bán giữ nguyên lịch sử."
        : "Đã xóa cường lực. Đơn đã bán giữ nguyên lịch sử.",
    );
  }

  function addQuickServiceToCart() {
    const cleanName = svcName.trim();
    if (!cleanName) {
      setServiceError("Vui lòng nhập tên dịch vụ nhanh.");
      notify("error", "Vui lòng nhập tên dịch vụ nhanh.");
      return;
    }
    if (svcPrice <= 0) {
      setServiceError("Giá bán dịch vụ phải lớn hơn 0.");
      notify("error", "Giá bán dịch vụ phải lớn hơn 0.");
      return;
    }
    setServiceError("");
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
    // Dong phieu co dinh 1 phieu: chi xoa khoi gio duoc, khong tang/giam so luong.
    if (line.ticketId) return;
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

  const handleMobileDecrement = useCallback(
    (product: Product) => updateQty(`prod_${product.id}`, -1),
    // updateQty đọc cart hiện tại để chạm trần/reset giỏ đúng luật cũ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cart, notify],
  );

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
    setCheckoutError("");
    resetCartExtras();
  }

  async function handleCheckout() {
    setCheckoutError("");
    if (!cart.length) {
      setCheckoutError("Giỏ hàng đang trống.");
      notify("error", "Giỏ hàng đang trống.");
      return;
    }
    // 22/12: co thu tien thi phai chon ro phuong thuc, khong mac dinh.
    // Thu 0d (no toan bo phieu/may, phieu 0d) khong can phuong thuc.
    if (effectivePaid > 0 && !method) {
      const message = "Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi thanh toán.";
      setCheckoutError(message);
      notify("error", message);
      return;
    }
    // Đợt v2.0 (Bán nhanh): tiền mặt đưa chưa đủ tổng phải thu thì chặn,
    // không ghi đơn.
    if (method === "tien_mat" && !partialMode && cashGiven < grandTotal) {
      const message = `Tiền khách đưa chưa đủ — còn thiếu ${formatVnd(grandTotal - cashGiven)}.`;
      setCheckoutError(message);
      notify("error", message);
      return;
    }
    if (isAccessoryOnly && grandTotal <= 0) {
      const message = "Tổng thu đủ đang bằng 0đ — không tạo đơn rỗng. Hãy kiểm tra giá món trong giỏ.";
      setCheckoutError(message);
      notify("error", message);
      return;
    }
    const debtErr = debtIdentityError(customerName, customerPhone, remainingDebt);
    if (debtErr) {
      setCheckoutError(debtErr);
      setCustomerOpen(true);
      notify("error", debtErr);
      return;
    }
    if (partialMode && paidNow < minimumPaid) {
      const message = `Phụ kiện/dịch vụ phải thanh toán đủ ${formatVnd(minimumPaid)} ngay, chỉ phần điện thoại mới được ghi nợ.`;
      setCheckoutError(message);
      notify("error", message);
      return;
    }
    if (partialMode && dueDate.trim() && !isYmd(dueDate.trim())) {
      const message =
        "Hạn trả nợ không đúng định dạng YYYY-MM-DD (VD: 2026-12-20). Hãy sửa lại hoặc để trống.";
      setCheckoutError(message);
      notify("error", message);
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
        l.ticketId
          ? {
              productId: null,
              ticketId: l.ticketId,
              qty: 1,
            }
          : l.product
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
      // Thu 0d: server van can enum; phuong thuc that ghi khi thu no sau nay.
      method: method ?? "tien_mat",
      note: note.trim(),
      discountMode: discount?.mode,
      discountInput: discount?.input,
        paidAmount: partialMode ? effectivePaid : grandTotal,
        dueDate: partialMode && dueDate.trim() ? dueDate.trim() : null,
        idempotencyKey: checkoutKeyRef.current.key,
      });
    } catch (e) {
      // Toast provider vẫn hiện; sheet cũng giữ câu tiếng Việt tại chỗ để
      // người bán không mất lỗi khi toast tắt. Giỏ/key giữ nguyên để bấm
      // lại không nhân đôi đơn.
      setCheckoutError(
        toVietnameseErrorMessage(e, "Thanh toán thất bại, hãy kiểm tra lại rồi thử lại."),
      );
      return;
    }
    checkoutKeyRef.current = null;
    setCart([]);
    resetCartExtras();
    bankQr.reset();
    setQrOpen(false);
    setCartSheetOpen(false);
    setCheckoutError("");
    // Đợt v2.0 (Bán nhanh): modal hoàn tất — mã đơn + tiền thối (nếu có).
    setDoneOrder({ ref: result.ref, change });
  }

  // 23/12: khoa nut Thanh toan Ban nhanh khi gio trong / tong thu du 0
  // (phu kien) / tien mat dua thieu. Phieu 0d tra may van checkout duoc.
  const checkoutDisabled =
    syncing ||
    cart.length === 0 ||
    (isAccessoryOnly && grandTotal <= 0) ||
    (method === "tien_mat" && !partialMode && cashGiven < grandTotal);

  const transferContent = buildTransferContent(
    cart.map((l) => ({ kind: l.kind, name: l.name })),
    "TIEMMAY",
  );

  // Sắp xếp nhóm theo đúng tần suất bán thực tế trong sao lưu: Phụ kiện · Cường lực · SIM · Máy · Linh kiện
  // Chip demo V45 POS: Tat ca/Phu kien/Dich vu/Dien thoai (+Linh
  // kien giu ban linh kien that; Cuong luc/SIM nam trong Dich vu).
  const kindChips = [
    { key: "all", label: "Tất cả" },
    { key: "phu_kien", label: "Phụ kiện" },
    { key: "dich_vu", label: "Dịch vụ" },
    { key: "linh_kien", label: "Linh kiện" },
    { key: "may", label: "Điện thoại" },
  ];

  // Khối thêm nhanh Dịch vụ (Giá gốc + Giá bán), dùng chung wide/narrow.
  const serviceFormBlock = (
        <View style={[styles.serviceBox, isWide && styles.serviceBoxWide, { backgroundColor: colors.background, borderColor: isWide ? colors.border : colors.primary }]}>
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
            onChangeText={(txt) => { setSvcName(txt); setServiceError(""); }}
            placeholder="Tên dịch vụ (VD: Màn hình JK FHD, Nạp gói SIM...)"
            placeholderTextColor={colors.muted}
            style={[styles.textInput, demo50 && styles.obsidianInputPhone, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
          />
          <View style={styles.twoCol}>
            {showCost ? (
              <View style={{ flex: 1 }}>
                <MoneyInput label="Giá gốc (vốn)" value={svcCost} onChangeValue={setSvcCost} />
              </View>
            ) : null}
            <View style={{ flex: 1 }}>
              <MoneyInput label="Giá bán khách" value={svcPrice} onChangeValue={(v) => { setSvcPrice(v); setServiceError(""); }} />
            </View>
          </View>
          {serviceError ? (
            <Text testID="quick-service-error" style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>
              {serviceError}
            </Text>
          ) : null}
          <View style={styles.rowBetween}>
            {showCost ? (
              <Text style={{ color: svcPrice - svcCost >= 0 ? colors.success : colors.error, fontSize: 12, fontWeight: "700" }}>
                Lời dự kiến: {formatVnd(svcPrice - svcCost)}
              </Text>
            ) : (
              <Text style={{ color: colors.muted, fontSize: 12 }}>Giá bán khách là giá tính cho khách.</Text>
            )}
            <Pressable onPress={addQuickServiceToCart} style={[styles.smallBtn, { backgroundColor: colors.primary }]}>
              <Text style={{ color: isPhoneFrame ? "#FFFFFF" : "#FFFFFF", fontSize: 12, fontWeight: "800" }}>+ Thêm vào giỏ</Text>
            </Pressable>
          </View>
        </View>
  );

  const catalogBlock = (
    <View style={{ flex: 1.6, minWidth: 0, gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <View style={[styles.searchBox, styles.searchBoxWide, { backgroundColor: V45.inputBg, borderColor: V45.line, width: 380, maxWidth: "100%" }]}>
          <V45Icon name="search" size={16} color={V45.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Tìm phụ kiện, cường lực, SIM, dịch vụ..."
            placeholderTextColor={V45.muted2}
            style={[styles.searchInput, { color: V45.text, backgroundColor: "transparent" }]}
          />
        </View>
        <View style={{ backgroundColor: "rgba(46,204,133,0.16)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
          <Text style={{ color: "#6FE3AE", fontSize: 12, fontWeight: "700" }}>Phụ kiện · cường lực · SIM · dịch vụ: thu đủ 100%, không ghi nợ</Text>
        </View>
        <Pressable
          onPress={() => { setServiceError(""); setServiceOpen((v) => !v); }}
          style={[styles.svcToggleBtn, { backgroundColor: "rgba(255,255,255,0.07)", borderColor: "transparent", borderRadius: 999 }]}
        >
          <IconSymbol name={serviceOpen ? "xmark" : "plus"} size={13} color={V45.text} />
          <Text style={{ color: V45.text, fontSize: 12, fontWeight: "700" }}>Dịch vụ nhanh</Text>
        </Pressable>
        {canManageCuongLuc ? (
          <Pressable
            testID="windows-add-cuong-luc"
            accessibilityLabel="Thêm cường lực"
            onPress={() => openCuongLucForm()}
            style={[styles.svcToggleBtn, { backgroundColor: "rgba(255,255,255,0.07)", borderColor: "transparent", borderRadius: 999 }]}
          >
            <IconSymbol name="plus" size={13} color={V45.text} />
            <Text style={{ color: V45.text, fontSize: 12, fontWeight: "700" }}>+ Thêm cường lực</Text>
          </Pressable>
        ) : null}
      </View>

      {serviceOpen ? serviceFormBlock : null}

      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {kindChips.map((c) => (
          <V45Chip key={c.key} label={c.label} active={kindFilter === c.key} onPress={() => setKindFilter(c.key)} />
        ))}
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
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
                  // Món chưa có giá thì bấm để sửa giá, không thêm vào giỏ
                  // (cường lực SALES bị gate trong openPriceEdit).
                  if (p.price <= 0) {
                    openPriceEdit(p);
                    return;
                  }
                  addProductToCart(p);
                }}
                style={({ pressed }) => [
                  {
                    flexGrow: 1,
                    flexBasis: "30%",
                    minWidth: 210,
                    borderWidth: 1,
                    borderRadius: 18,
                    padding: 14,
                    gap: 6,
                    minHeight: 148,
                    backgroundColor: inCartQty > 0 ? colors.primarySoft : colors.surface,
                    borderColor: inCartQty > 0 ? colors.primary : colors.border,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <View style={{ width: 42, height: 42, alignItems: "center", justifyContent: "center" }}>
                  <ProductIsoIcon product={p} size={42} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={[styles.prodName, { color: colors.foreground, flex: 1 }]} numberOfLines={2}>
                      {p.name}
                    </Text>
                    {inCartQty > 0 ? (
                      <View style={[styles.inCartPill, { backgroundColor: colors.primary }]}>
                        <Text style={{ color: isPhoneFrame ? "#FFFFFF" : "#FFFFFF", fontSize: 10, fontWeight: "800" }}>×{inCartQty}</Text>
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
                  </Text>
                  {showCost && p.price > 0 ? (
                    <Text style={[styles.prodMeta, { color: colors.muted }]}>
                      Vốn {formatVnd(p.cost)} · lời {formatVnd(p.price - p.cost)}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.prodRight}>
                  <Text style={[styles.prodPrice, isWide && styles.prodPriceWide, { color: colors.foreground }]}>
                    {p.price > 0 ? formatVnd(p.price) : "Chưa có giá"}
                  </Text>
                  {p.price > 0 ? (
                    isWide ? null : (
                    <View style={[styles.addTag, { backgroundColor: colors.accent2 }]}>
                      <Text style={styles.addTagText}>+ Thêm</Text>
                    </View>
                    )
                  ) : (
                    <View style={[styles.addTag, isWide && styles.addTagWide, { backgroundColor: colors.warning }]}>
                      <Text style={styles.addTagText}>
                        {p.kind === "cuong_luc" && !(roleLoaded && isAdmin) ? "Chưa có giá" : "Sửa giá"}
                      </Text>
                    </View>
                  )}
                  {canManageCuongLuc && p.kind === "cuong_luc" ? (
                    <Pressable
                      testID={`edit-cuong-luc-${p.id}`}
                      accessibilityLabel={`Sửa cường lực ${p.name}`}
                      onPress={() => openCuongLucForm(p)}
                      style={[styles.addTag, isWide && styles.addTagWide, { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }]}
                    >
                      <Text style={[styles.addTagText, { color: colors.primary }]}>Sửa</Text>
                    </Pressable>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        )}
      </View>
    </View>
  );

  const cartLinesBlock = (
    <>
          {cart.map((line) => {
            const eligibleWarranty = line.product ? isWarrantyEligible(line.kind, line.price) : false;
            return (
              <View
                key={line.key}
                style={[styles.cartCard, isWide && styles.cartCardWide, { backgroundColor: colors.background, borderColor: colors.border }]}
              >
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      {line.ticketId ? (
                        <View style={[styles.svcBadge, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
                          <Text style={{ color: colors.primary, fontSize: 9, fontWeight: "800" }}>PHIẾU SỬA</Text>
                        </View>
                      ) : !line.product ? (
                        <View style={[styles.svcBadge, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
                          <Text style={{ color: colors.primary, fontSize: 9, fontWeight: "800" }}>DỊCH VỤ</Text>
                        </View>
                      ) : null}
                      <Text style={[styles.prodName, { color: colors.foreground, flex: 1 }]} numberOfLines={1}>
                        {line.name}
                      </Text>
                    </View>
                    {line.ticketId && line.ticketMeta ? (
                      <Text style={[styles.prodMeta, { color: colors.muted }]}>{line.ticketMeta}</Text>
                    ) : null}
                    <Text style={[styles.prodMeta, { color: colors.muted }]}>
                      {line.ticketId ? "Còn thu " : `${formatVnd(line.price)} × ${line.qty} = `}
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
                    {line.ticketId ? null : (
                    <>
                    <Pressable onPress={() => updateQty(line.key, -1)} style={[styles.qtyBtn, demo50 && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                      <Text style={{ color: colors.foreground, fontWeight: "800" }}>−</Text>
                    </Pressable>
                    <Text style={[styles.qtyVal, { color: colors.foreground }]}>{line.qty}</Text>
                    <Pressable onPress={() => updateQty(line.key, 1)} style={[styles.qtyBtn, demo50 && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                      <Text style={{ color: colors.foreground, fontWeight: "800" }}>+</Text>
                    </Pressable>
                    </>
                    )}
                    {/* Đợt v2.0 (Bán nhanh): nút ✕ xóa từng món. */}
                    <Pressable
                      onPress={() => removeLine(line.key)}
                      style={[styles.qtyBtn, demo50 && styles.obsidianBtnPhone, { borderColor: colors.border }]}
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
    </>
  );

  const discountBlock = (
    <>
          {(cart.length > 0 && discountBase > 0) || isWide ? (
            <View style={[styles.subBox, demo50 ? { backgroundColor: "transparent", borderWidth: 0, borderTopWidth: 1, borderTopColor: OBSIDIAN.divider, borderRadius: 0, paddingHorizontal: 0, paddingTop: 14, gap: 14 } : isWide ? { backgroundColor: "transparent", borderWidth: 0, paddingHorizontal: 0 } : { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Text style={[styles.miniLabel, { color: colors.foreground }]}>Giảm giá</Text>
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
                        styles.methodBtn, demo50 && styles.obsidianMethodPhone,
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
    </>
  );

  const customerBlock = (
    <>
          {/* Đợt v2.0 (Bán nhanh): khối khách thu gọn dạng accordion (như demo
              POS v1) — mặc định đóng, chỉ hiện tóm tắt tên/SĐT đã nhập. */}
          <Pressable
            onPress={() => setCustomerOpen((v) => !v)}
            style={[styles.toggleRow, isWide ? { borderColor: "transparent", backgroundColor: "transparent", paddingHorizontal: 0 } : { borderColor: colors.border, backgroundColor: colors.background }]}
          >
            <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>
              Khách hàng{remainingDebt > 0 ? " (ghi nợ: bắt buộc tên hoặc SĐT)" : ""}
              {customerName || customerPhone
                ? ` · ${customerName}${customerName && customerPhone ? " · " : ""}${customerPhone}`
                : remainingDebt > 0
                  ? ""
                  : " (tùy chọn)"}
            </Text>
            <Text style={{ color: colors.muted, fontWeight: "800" }}>{customerOpen ? "▲" : "▼"}</Text>
          </Pressable>
          {customerOpen || isWide ? (
            <View style={{ gap: 8 }}>
              <View style={styles.twoCol}>
                <TextInput
                  testID="cart-customer-name"
                  value={customerName}
                  onChangeText={setCustomerName}
                  placeholder={remainingDebt > 0 ? "Tên khách (bắt buộc khi ghi nợ)" : "Tên khách (tùy chọn)"}
                  placeholderTextColor={colors.muted}
                  style={[
                    styles.textInput, demo50 && styles.obsidianInputPhone,
                    { flex: 1, minWidth: 0, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background },
                  ]}
                />
                <TextInput
                  testID="cart-customer-phone"
                  value={customerPhone}
                  onChangeText={setCustomerPhone}
                  keyboardType="phone-pad"
                  placeholder={remainingDebt > 0 ? "SĐT khách (bắt buộc nếu thiếu tên)" : "SĐT khách"}
                  placeholderTextColor={colors.muted}
                  style={[
                    styles.textInput, demo50 && styles.obsidianInputPhone,
                    { flex: 1, minWidth: 0, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background },
                  ]}
                />
              </View>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Ghi chú đơn hàng..."
                placeholderTextColor={colors.muted}
                style={[
                  styles.textInput, demo50 && styles.obsidianInputPhone,
                  { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background },
                ]}
              />
            </View>
          ) : null}
    </>
  );

  const methodBlock = (
    <>
          <View style={styles.twoCol}>
            {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => {
              const active = method === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => setMethod(m)}
                  style={[
                    styles.methodBtn, demo50 && styles.obsidianMethodPhone,
                    {
                      backgroundColor: isWide ? (active ? "rgba(46,204,133,0.18)" : "rgba(255,255,255,0.06)") : active ? colors.selectedBg : colors.background,
                      borderColor: isWide ? (active ? "#2ECC85" : "transparent") : active ? colors.selectedBorder : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: isWide ? (active ? "#6FE3AE" : colors.foreground) : active ? colors.primary : colors.foreground, fontWeight: "700", fontSize: 13 }}>
                    {m === "tien_mat" ? "Tiền mặt" : "Chuyển khoản"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
    </>
  );

  const cashBlock = (
    <>
          {method === "tien_mat" && !partialMode ? (
            <View style={[styles.subBox, demo50 ? { backgroundColor: "transparent", borderWidth: 0, borderTopWidth: 1, borderTopColor: OBSIDIAN.divider, borderRadius: 0, paddingHorizontal: 0, paddingTop: 14, gap: 14 } : isWide ? { backgroundColor: "transparent", borderWidth: 0, paddingHorizontal: 0 } : { backgroundColor: colors.background, borderColor: colors.border }]}>
              <MoneyInput
                label="Tiền khách đưa"
                value={cashGiven}
                onChangeValue={(v) => {
                  setCashInput(v);
                  setCashEdited(true);
                }}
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
    </>
  );

  const partialToggleBlock = (
    <>
          {!isAccessoryOnly && grandTotal > 0 ? (
            <Pressable
              onPress={() => {
                setPartialMode((v) => !v);
                if (!partialMode) setPaidNow(minimumPaid);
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
    </>
  );

  const partialBlock = (
    <>
          {partialMode ? (
            <View style={{ gap: 8 }}>
              <MoneyInput
                label="Số tiền khách trả hôm nay"
                value={paidNow}
                onChangeValue={setPaidNow}
                helperText={
                  minimumPaid > 0
                    ? `Thu tối thiểu ${formatVnd(minimumPaid)} (phụ kiện/dịch vụ thu đủ) · Còn nợ ghi sổ: ${formatVnd(remainingDebt)}`
                    : `Còn nợ ghi sổ: ${formatVnd(remainingDebt)}`
                }
              />
              <TextInput
                value={dueDate}
                onChangeText={setDueDate}
                placeholder="Hạn trả nợ (YYYY-MM-DD, tùy chọn)"
                placeholderTextColor={colors.muted}
                style={[
                  styles.textInput, demo50 && styles.obsidianInputPhone,
                  { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background },
                ]}
              />
            </View>
          ) : null}
    </>
  );

  const summaryBlock = (
    <>
          <View style={[styles.summaryBox, isWide && styles.summaryBoxWide, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}>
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
            {isAccessoryOnly ? (
              <View style={styles.rowBetween}>
                <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>Tổng thu đủ</Text>
                <Text style={[styles.summaryTotal, isWide && styles.summaryTotalWide, { color: colors.foreground }]}>{formatVnd(grandTotal)}</Text>
              </View>
            ) : (
              <>
                <View style={styles.rowBetween}>
                  <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "600" }}>Tổng phải thu</Text>
                  <Text style={[styles.summaryTotal, isWide && styles.summaryTotalWide, { color: colors.primary }]}>{formatVnd(grandTotal)}</Text>
                </View>
                <View style={styles.rowBetween}>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>Đã thu lần này</Text>
                  <Text style={{ color: colors.success, fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
                    {formatVnd(effectivePaid)}
                  </Text>
                </View>
                <View style={styles.rowBetween}>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>Còn nợ</Text>
                  <Text style={{ color: remainingDebt > 0 ? "#C2493E" : colors.muted, fontWeight: "800", fontSize: 13 }}>{formatVnd(remainingDebt)}</Text>
                </View>
              </>
            )}
            {showCost ? (
              <View style={styles.rowBetween}>
                <Text style={{ color: colors.muted, fontSize: 11 }}>
                  Vốn {formatVnd(totalCost)} · Lời dự kiến {formatVnd(grandTotal - totalCost)}
                </Text>
              </View>
            ) : null}
          </View>
    </>
  );

  const qrButtonsBlock = (
    <>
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
                {isPhoneFrame ? <SquircleIcon name="qr" size={28} /> : <V45Icon name="qr" size={16} />}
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
                {isPhoneFrame ? <SquircleIcon name="qr" size={28} /> : <V45Icon name="qr" size={16} />}
                <Text style={{ color: isPhoneFrame ? "#FFFFFF" : "#FFFFFF", fontWeight: "700", fontSize: 13 }}>
                  {bankQr.creating ? "Đang tạo..." : "Tạo mã QR"}
                </Text>
              </Pressable>
            ) : null}
    </>
  );

  const checkoutButtonBlock = (
    <>
            <Pressable
              testID="wide-checkout"
              disabled={checkoutDisabled}
              onPress={handleCheckout}
              style={({ pressed }) => [
                styles.checkoutBtn,
                { flex: 1, backgroundColor: isWide ? "#7C3AED" : colors.primary, opacity: checkoutDisabled ? 0.45 : pressed ? 0.75 : 1 },
              ]}
            >
              <Text style={[styles.checkoutBtnText, isWide && { color: colors.onAccent }, isPhoneFrame && { color: "#FFFFFF" }]}>
                {syncing ? "Đang lưu..." : `Thanh toán ${formatVnd(effectivePaid)}`}
              </Text>
            </Pressable>
    </>
  );

  const bankQrErrorBlock = (
    <>
          {bankQr.createError ? (
            <Text style={{ color: "#DC2626", fontSize: 12 }}>{bankQr.createError}</Text>
          ) : null}
    </>
  );

  const paymentBlocks = (
    <>
      {discountBlock}
      {customerBlock}
      {methodBlock}
      {cashBlock}
      {partialToggleBlock}
      {partialBlock}
      {summaryBlock}
    </>
  );

  const cartBlock = (
    <View
      style={[
        styles.panel,
        isWide && styles.panelWide,
        { backgroundColor: colors.surface, borderColor: colors.border, flex: 0.85, minWidth: 320 },
        // Giỏ sticky ở màn rộng (Windows): cuộn catalog dài vẫn thấy giỏ +
        // nút Thanh toán. Chỉ web (position sticky), Android giữ nguyên.
        isWide ? ({ position: "sticky", top: 12 } as never) : null,
      ]}
    >
      <View style={styles.rowBetween}>
        <Text style={[styles.sectionTitle, isWide && styles.sectionTitleWide, { color: colors.foreground }]}>
          Giỏ hàng{cartQtyCount > 0 ? ` (${cartQtyCount} món)` : ""}
        </Text>
        {cart.length > 0 ? (
          <Pressable onPress={handleClearCart}>
            <Text style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>Xóa giỏ</Text>
          </Pressable>
        ) : null}
      </View>

      {cart.length === 0 && !isWide ? (
        <Text style={[styles.emptyText, { color: colors.muted }]}>
          Giỏ trống
        </Text>
      ) : (
        <View style={{ gap: 10 }}>
          {cart.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.muted }]}>Giỏ trống</Text>
          ) : cartLinesBlock}
          {paymentBlocks}
          <View style={styles.twoCol}>
            {qrButtonsBlock}
            {checkoutButtonBlock}
          </View>
          <Pressable
            testID="windows-clear-cart"
            accessibilityRole="button"
            accessibilityLabel="Xóa sạch giỏ"
            disabled={cart.length === 0}
            onPress={() => setClearCartConfirmOpen(true)}
            style={{ minHeight: 38, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.07)", opacity: cart.length === 0 ? 0.45 : 1 }}
          >
            <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>Xóa sạch giỏ</Text>
          </Pressable>
          {bankQrErrorBlock}
          {checkoutError ? (
            <Text testID="checkout-error" style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>
              {checkoutError}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );


  const cartQtyByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of cart) {
      if (line.product) map.set(line.product.id, line.qty);
    }
    return map;
  }, [cart]);

  // Áo demo màn hẹp: header/search/tab/pill cố định trên catalog cuộn.
  const mobileSalesBlock = (
    <View style={styles.mobileRoot}>
      <View style={[styles.mobileHeader, demo50 && styles.mobileHeader50]}>
        <StaggerRise active={staggerActive} index={0} testID="stagger-sales-0">
        <View style={styles.mobileTitleRow}>
          {demo50 ? (
            <>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.mobileH1_50}>Bán nhanh</Text>
                <Text numberOfLines={1} style={{ color: "#5F646E", fontSize: 11, marginTop: 2 }}>
                  Phụ kiện · Cường lực · SIM · Dịch vụ — thu đủ 100%
                </Text>
              </View>
              <Pressable
                testID="mobile-cart-header"
                accessibilityLabel="Mở giỏ hàng"
                onPress={() => { setCheckoutError(""); setCartSheetOpen(true); }}
                style={styles.mobileCartHeaderBtn}
              >
                <Text style={styles.mobileCartHeaderText}>Giỏ hàng{cartQtyCount > 0 ? ` (${cartQtyCount})` : ""}</Text>
              </Pressable>
            </>
          ) : (
            <View style={styles.mobileTitleWrap}>
              <Text style={styles.mobileTitle}>Bán nhanh</Text>
              <View style={styles.mobileDeviceTag}>
                <Text style={styles.mobileDeviceTagText}>{"6.67\" FHD+ · 20:9"}</Text>
              </View>
            </View>
          )}
          {!demo50 ? (
          <Pressable
            testID="mobile-sales-reset"
            onPress={resetMobileFilters}
            style={styles.mobileResetBtn}
          >
            <Text style={styles.mobileResetText}>Đặt lại</Text>
          </Pressable>
          ) : null}
        </View>
        </StaggerRise>
        {!demo50 ? (
          <Text style={styles.mobileStatus}>
            Đang hiện {mobileCatalog.visible.length}/{mobileCatalog.base.length} mục · Chạm dòng
            hoặc + để chọn
          </Text>
        ) : null}
        <StaggerRise active={staggerActive} index={1} testID="stagger-sales-1">
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <View
          testID="mobile-sales-search-box"
          style={[styles.mobileSearchBox, demo50 && styles.mobileSearchBox50, { flex: 1, minWidth: 0 }]}
        >
          <SquircleIcon name="search" size={32} />
          <TextInput
            testID="mobile-sales-search"
            value={query}
            onChangeText={setQuery}
            placeholder={demo50 ? "Tìm tên món, SKU…" : "Tìm đời máy, BAKO, IMEI, dây, sạc, SIM..."}
            placeholderTextColor={demo50 ? "#5F646E" : "#94A3B8"}
            style={[styles.mobileSearchInput, demo50 && styles.mobileSearchInput50]}
          />
          {query ? (
            <Pressable
              testID="mobile-sales-search-clear"
              accessibilityLabel="Xóa tìm kiếm"
              onPress={() => setQuery("")}
              style={styles.mobileSearchClear}
            >
              <Text style={[styles.mobileSearchClearText, demo50 && styles.mobileSearchClearText50]}>×</Text>
            </Pressable>
          ) : null}
        </View>
        {demo50 && roleLoaded && !isAdmin ? (
          <Pressable
            testID="sales-phone-open"
            accessibilityLabel="Bán điện thoại"
            onPress={() => { setPhoneQuery(""); setPhonePickerOpen(true); }}
            style={styles.salesPhoneBtn}
          >
            <Text style={styles.salesPhoneBtnText}>Bán điện thoại</Text>
          </Pressable>
        ) : null}
        </View>
        </StaggerRise>
        <StaggerRise active={staggerActive} index={2} testID="stagger-sales-2">
        <View style={[styles.mobilePillRow, { flexDirection: "row", flexWrap: "wrap" }]}>
          {MOBILE_SALES_TABS.map((tab) => {
            const chip = {
              key: tab.key,
              label: tab.label,
              active: tab.key === "all" ? mobileTab === "all" && mobilePill === "all" : mobileTab === tab.key,
              onPress: () => { selectMobileTab(tab.key); if (tab.key === "all") selectMobilePill("all"); },
            };
            return (
            <Pressable
              key={chip.key}
              testID={`mobile-sales-chip-${chip.key}`}
              onPress={chip.onPress}
              style={[styles.mobilePill, demo50 && styles.mobilePill50, chip.active && styles.mobilePillActive, demo50 && chip.active && styles.mobilePillActive50]}
            >
              <Text style={[styles.mobilePillText, demo50 && styles.mobilePillText50, chip.active && styles.mobilePillTextActive, demo50 && chip.active && styles.mobilePillTextActive50]}>{chip.label}</Text>
            </Pressable>
            );
          })}
        </View>
        {mobileTab === "cuong_luc" ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.mobilePillRow, { marginTop: 8 }]}>
            {MOBILE_SALES_PILLS.map((pill) => {
              const active = mobilePill === pill.key;
              return (
                <Pressable key={pill.key} testID={`mobile-sales-pill-${pill.key}`} onPress={() => selectMobilePill(pill.key)}
                  style={[styles.mobilePill, demo50 && styles.mobilePill50, active && styles.mobilePillActive, demo50 && active && styles.mobilePillActive50]}>
                  <Text style={[styles.mobilePillText, demo50 && styles.mobilePillText50, active && styles.mobilePillTextActive, demo50 && active && styles.mobilePillTextActive50]}>{pill.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
        {mobileTab === "cuong_luc" && canManageCuongLuc ? (
          <Pressable testID="mobile-add-cuong-luc" accessibilityLabel="Thêm cường lực" onPress={() => openCuongLucForm()}
            style={[styles.mobileServicePill, demo50 && styles.mobileServicePill50, { alignSelf: "flex-start", marginTop: 8 }]}>
            <Text style={[styles.mobileServicePillText, demo50 && styles.mobileServicePillText50]}>+ Thêm cường lực</Text>
          </Pressable>
        ) : null}
        {mobileTab === "dich_vu" ? (
          <Pressable testID="mobile-quick-service-open" onPress={() => { setServiceError(""); setServiceOpen(true); }}
            style={[styles.mobileServicePill, demo50 && styles.mobileServicePill50, { alignSelf: "flex-start", marginTop: 8 }]}>
            <Text style={[styles.mobileServicePillText, demo50 && styles.mobileServicePillText50]}>+ Dịch vụ nhanh</Text>
          </Pressable>
        ) : null}
        </StaggerRise>
      </View>

      <ScrollView
        testID="mobile-sales-catalog"
        keyboardShouldPersistTaps="handled"
        // Checker 15/12: catalog dừng trên nav nổi (không chữ nhóm nào
        // nằm dưới nav/cart pill ở trạng thái nghỉ; paddingBottom 188
        // để cuộn clear khi cart pill hiện).
        style={demo50 ? { flex: 1, marginBottom: floatingNavTopOffset(bottomInset) } : undefined}
        contentContainerStyle={[
          styles.mobileCatalogContent,
          demo50 && styles.mobileCatalogContent50,
          // Fix 15/12: padding đáy theo inset thật — catalog không demo50
          // phải cuộn clear khỏi cart pill (đáy inset+92, cao 72) + nav.
          { paddingBottom: demo50 ? 188 : bottomInset + 176 },
        ]}
      >
        <CustomerRequests />
        {mobileCatalog.groups.length === 0 ? (
          <View style={[styles.mobileEmptyCard, demo50 && styles.mobileEmptyCard50]}>
            <Text style={styles.mobileEmptyIcon}>⌕</Text>
            <Text style={styles.mobileEmptyTitle}>Không tìm thấy mục phù hợp</Text>
            <Text style={[styles.mobileEmptyText, demo50 && styles.mobileEmptyText50]}>
              Thử đổi từ khóa hoặc đặt lại tab và bộ lọc nhanh.
            </Text>
            <Pressable
              onPress={resetMobileFilters}
              style={[styles.mobileEmptyReset, demo50 && styles.mobileEmptyReset50]}
            >
              <Text style={[styles.mobileEmptyResetText, demo50 && styles.mobileEmptyResetText50]}>
                Đặt lại tất cả bộ lọc
              </Text>
            </Pressable>
          </View>
        ) : (
          mobileCatalog.groups.map((group, gi) => (
            <StaggerRise active={staggerActive} key={group.key} index={4 + Math.min(gi, 8)} testID={`stagger-sales-group-${gi}`} style={[styles.mobileGroupCard, demo50 && styles.mobileGroupCard50]}>
              <View style={[styles.mobileGroupHeader, demo50 && styles.mobileGroupHeader50]}>
                {!demo50 ? (
                  <View style={[styles.mobileGroupDot, { backgroundColor: group.dot }]} />
                ) : null}
                <Text style={[styles.mobileGroupTitle, demo50 && styles.mobileGroupTitle50]}>
                  {group.label}
                </Text>
                <Text style={[styles.mobileGroupCount, demo50 && styles.mobileGroupCount50]}>
                  {demo50
                    ? (() => {
                        const tracked = group.products.filter(
                          (p) => isStockTracked(p.kind) && p.status !== "da_ban",
                        );
                        const low = lowStockCount(
                          group.products.filter(
                            (p) => p.kind === "phu_kien" || p.kind === "linh_kien",
                          ),
                        );
                        return tracked.length === 0
                          ? `${group.products.length} món · Không quản tồn`
                          : `${group.products.length} món · Tồn ${tracked.reduce((s, p) => s + Math.max(0, p.qty), 0)}${low > 0 ? ` · ${low} sắp hết` : ""}`;
                      })()
                    : `${group.products.length} mục`}
                </Text>
              </View>
              <View style={demo50 && group.key !== "cuong_luc" ? styles.mobileGrid50 : demo50 ? { gap: 10 } : undefined}>
              {group.products.map((product, index) => (
                <MobileProductRow
                  key={product.id}
                  product={product}
                  index={index}
                  qty={cartQtyByProductId.get(product.id) ?? 0}
                  showCost={showCost}
                  demo50={demo50}
                  cardWidth={demo50 && group.key !== "cuong_luc" ? Math.floor((width - 28 - 10) / 2) : undefined}
                  onPress={handleMobileProductPress}
                  onDecrement={handleMobileDecrement}
                  onIncrement={handleMobileProductPress}
                  onEditCuongLuc={canManageCuongLuc ? openCuongLucForm : undefined}
                  canEditCuongLucPrice={roleLoaded && isAdmin}
                />
              ))}
              </View>
            </StaggerRise>
          ))
        )}
      </ScrollView>

      {/* Checker 15/12 + demo 5.0: cart pill chỉ hiện khi giỏ có món
          (demo .cartbar.show khi cartCount>0) — giỏ trống pill đè chữ
          nhóm PHỤ KIỆN phía sau. Có món thì pill đặc gần kín, catalog
          paddingBottom 188 để cuộn clear khỏi pill+nav. */}
      {cartQtyCount > 0 ? (
      <GlassMaterialize
        testID="mobile-cart-bar"
        style={[styles.mobileCartBar, demo50 && styles.mobileCartBar50, { bottom: cartBarBottomOffset(bottomInset) }]}
      >
        <Pressable
          testID="mobile-cart-open"
          onPress={() => {
            setCheckoutError("");
            setCartSheetOpen(true);
          }}
          style={styles.mobileCartInfo}
        >
          {demo50 ? (
            <>
              <Text style={[styles.mobileCartTotal, styles.mobileCartTotal50]}>
                {formatVnd(grandTotal)}
              </Text>
              <Text style={[styles.mobileCartText, styles.mobileCartText50]} numberOfLines={1}>
                {cartQtyCount === 0
                  ? "0 món trong giỏ"
                  : `${cart.length} mặt hàng · ${cartQtyCount} món trong giỏ`}
              </Text>
            </>
          ) : (
            <>
              <Text style={styles.mobileCartText} numberOfLines={1}>
                {cartQtyCount === 0
                  ? "0 món đã chọn · Nhấn xem đơn"
                  : `${cart.length} mặt hàng · ${cartQtyCount} món · Nhấn xem đơn`}
              </Text>
              <Text style={styles.mobileCartTotal}>{formatVnd(grandTotal)}</Text>
            </>
          )}
        </Pressable>
        <Pressable
          glassVariant={demo50 ? undefined : "prominent"}
          testID="mobile-cart-view"
          onPress={() => {
            setCheckoutError("");
            setCartSheetOpen(true);
          }}
          style={[styles.mobileCartView, demo50 && styles.mobileCartView50]}
        >
          <Text style={[styles.mobileCartViewText, demo50 && styles.mobileCartViewText50]}>
            {demo50 ? "Xem giỏ" : "Xem đơn"}
          </Text>
          <View style={[styles.mobileCartCountPill, demo50 && styles.mobileCartCountPill50]}>
            <Text style={[styles.mobileCartCountText, demo50 && styles.mobileCartCountText50]}>
              {cartQtyCount}
            </Text>
          </View>
        </Pressable>
      </GlassMaterialize>
      ) : null}
    </View>
  );

  const mobileCartLinesBlock = (
    <View style={[styles.mobileSheetLines, demo50 && styles.mobileSheetLines50]}>
      {cart.map((line, lineIndex) => {
        const eligibleWarranty = line.product
          ? isWarrantyEligible(line.kind, line.price)
          : false;
        const meta = [
          line.ticketId ? "PHIẾU SỬA" : line.product ? PRODUCT_KIND_LABELS[line.product.kind] : "Dịch vụ nhanh",
          line.ticketId ? line.ticketMeta : "",
          line.product?.sku,
          line.product?.imei ? `IMEI •••${line.product.imei.slice(-6)}` : "",
          line.ticketId ? `Còn thu ${formatVnd(line.price)}` : `${formatVnd(line.price)} × ${line.qty}`,
          showCost ? `Gốc ${formatVnd(line.cost * line.qty)}` : "",
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <View key={line.key} style={[styles.mobileSheetLine, demo50 && styles.mobileSheetLine50, demo50 && lineIndex > 0 && styles.mobileProductRowDivider]}>
            <View style={styles.mobileSheetLineTop}>
              <View style={styles.mobileSheetLineInfo}>
                <Text
                  style={[styles.mobileSheetLineName, demo50 && styles.mobileSheetLineName50]}
                  numberOfLines={2}
                >
                  {line.name}
                </Text>
                <Text style={[styles.mobileSheetLineMeta, demo50 && styles.mobileSheetLineMeta50]}>
                  {meta}
                </Text>
              </View>
              <View style={styles.mobileSheetLineRight}>
                <Text style={[styles.mobileSheetLineTotal, demo50 && styles.mobileSheetLineTotal50]}>
                  {formatVnd(line.price * line.qty)}
                </Text>
                <View style={[styles.mobileStepper, demo50 && styles.mobileStepper50]}>
                  {line.ticketId ? null : (
                  <>
                  <Pressable
                    testID={`mobile-sheet-minus-${line.key}`}
                    accessibilityLabel={`Giảm ${line.name}`}
                    onPress={() => updateQty(line.key, -1)}
                    style={[
                      styles.mobileStepBtn,
                      styles.mobileStepBtnMinus,
                      demo50 && styles.mobileStepBtn50,
                      demo50 && styles.mobileStepBtnMinus50,
                    ]}
                  >
                    <Text
                      style={[
                        styles.mobileStepBtnText,
                        styles.mobileStepBtnTextMinus,
                        demo50 && styles.mobileStepBtnTextMinus50,
                      ]}
                    >
                      −
                    </Text>
                  </Pressable>
                  <Text style={[styles.mobileStepQty, demo50 && styles.mobileStepQty50]}>
                    {line.qty}
                  </Text>
                  <Pressable
                    testID={`mobile-sheet-plus-${line.key}`}
                    accessibilityLabel={`Thêm ${line.name}`}
                    onPress={() => updateQty(line.key, 1)}
                    style={[
                      styles.mobileStepBtn,
                      styles.mobileStepBtnPlusSelected,
                      demo50 && styles.mobileStepBtn50,
                      demo50 && styles.mobileStepBtnPlus50,
                    ]}
                  >
                    <Text
                      style={[
                        styles.mobileStepBtnText,
                        styles.mobileStepBtnTextPlusSelected,
                        demo50 && styles.mobileStepBtnTextPlus50,
                      ]}
                    >
                      +
                    </Text>
                  </Pressable>
                  </>
                  )}
                  <Pressable
                    testID={`mobile-sheet-delete-${line.key}`}
                    accessibilityLabel={`Xóa ${line.name} khỏi giỏ`}
                    onPress={() => removeLine(line.key)}
                    style={[styles.mobileSheetDelete, demo50 && styles.mobileSheetDelete50]}
                  >
                    <Text style={[styles.mobileSheetDeleteText, demo50 && styles.mobileSheetDeleteText50]}>
                      ×
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
            {eligibleWarranty ? (
              <View style={styles.warrantyWrap}>
                <Text style={[styles.miniLabel, { color: colors.muted }]}>
                  Bảo hành (≥150k):
                </Text>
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
                        <Text
                          style={[
                            styles.wChipText,
                            { color: active ? colors.primary : colors.foreground },
                          ]}
                        >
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
    </View>
  );

  const mobileCartSheet = (
    <Modal statusBarTranslucent navigationBarTranslucent
      visible={!isWide && cartSheetOpen}
      transparent
      animationType="none"
      onRequestClose={() => setCartSheetOpen(false)}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.mobileSheetKeyboard}
      >
        <Pressable
          accessibilityLabel="Đóng chi tiết đơn"
          onPress={() => setCartSheetOpen(false)}
          style={styles.mobileSheetBackdrop}
        />
        <GlassMaterialize
          testID="mobile-cart-sheet"
          style={[styles.mobileSheet, demo50 && styles.mobileSheet50]}
        >
          <View style={[styles.mobileSheetHeader, demo50 && styles.mobileSheetHeader50]}>
            <Text style={[styles.mobileSheetTitle, demo50 && styles.mobileSheetTitle50]}>
              {isAccessoryOnly
                ? `Giỏ hàng (${cartQtyCount} món) — thu đủ`
                : `Checkout điện thoại / phiếu sửa (${cartQtyCount} món)`}
            </Text>
            {cart.length > 0 ? (
              <Pressable testID="mobile-sheet-clear-cart" onPress={() => setClearCartConfirmOpen(true)} style={styles.mobileSheetClear}>
                <Text style={[styles.mobileSheetClearText, demo50 && styles.mobileSheetClearText50]}>
                  Xóa giỏ
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              testID="mobile-cart-sheet-close"
              accessibilityLabel="Đóng chi tiết đơn"
              onPress={() => setCartSheetOpen(false)}
              style={[styles.mobileSheetClose, demo50 && styles.mobileSheetClose50]}
            >
              <Text style={[styles.mobileSheetCloseText, demo50 && styles.mobileSheetCloseText50]}>
                ×
              </Text>
            </Pressable>
          </View>
          <ScrollView
            testID="mobile-cart-sheet-scroll"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.mobileSheetContent, demo50 && styles.mobileSheetContent50]}
          >
            {cart.length === 0 ? (
              <View style={[styles.mobileSheetEmpty, demo50 && styles.mobileEmptyCard50]}>
                <Text style={styles.mobileEmptyTitle}>Chưa chọn món nào</Text>
                <Text style={[styles.mobileEmptyText, demo50 && styles.mobileEmptyText50]}>
                  Chạm dòng hàng hoặc nút + để thêm vào đơn.
                </Text>
              </View>
            ) : (
              <>
                {mobileCartLinesBlock}
                <Text style={[styles.mobilePaymentTitle, demo50 && styles.mobilePaymentTitle50]}>
                  Thanh toán
                </Text>
                <View style={styles.mobilePaymentBlocks}>
                  {paymentBlocks}
                  {effectivePaid > 0 &&
                  (isConfiguredStoreBank(dataset?.bank) || isAdmin || bankQr.configured) ? (
                    <View style={styles.twoCol}>{qrButtonsBlock}</View>
                  ) : null}
                  {bankQrErrorBlock}
                </View>
              </>
            )}
          </ScrollView>
          {checkoutError ? (
            <Text testID="mobile-checkout-error" style={styles.mobileCheckoutError}>
              {checkoutError}
            </Text>
          ) : null}
          <View style={[styles.mobileSheetFooter, demo50 && styles.mobileSheetFooter50, demo50 && { paddingBottom: 12 + bottomInset }]}>
            <View style={styles.mobileSheetFooterTotal}>
              <Text style={[styles.mobileSheetFooterLabel, demo50 && styles.mobileSheetFooterLabel50]}>
                {isAccessoryOnly ? "Tổng thu đủ" : partialMode ? "Đã thu lần này" : "Tổng phải thu"}
              </Text>
              <Text style={[styles.mobileSheetFooterAmount, demo50 && styles.mobileSheetFooterAmount50]}>
                {formatVnd(effectivePaid)}
              </Text>
            </View>
            <Pressable
              glassVariant={demo50 ? undefined : "prominent"}
              testID="mobile-checkout"
              disabled={checkoutDisabled}
              onPress={handleCheckout}
              style={[
                styles.mobileCheckoutBtn,
                demo50 && styles.mobileCheckoutBtn50,
                checkoutDisabled && styles.mobileCheckoutBtnDisabled,
              ]}
            >
              <Text style={[styles.mobileCheckoutBtnText, demo50 && styles.mobileCheckoutBtnText50]}>
                {syncing ? "Đang lưu..." : `Thanh toán ${formatVnd(effectivePaid)}`}
              </Text>
            </Pressable>
          </View>
        </GlassMaterialize>
      </KeyboardAvoidingView>
    </Modal>
  );


  // Vong 2: sheet chon may SALES — chi ten/IMEI/gia ban, khong von/loi,
  // khong nhap hang/sua gia; chon may vao gio san co (checkout thu du /
  // mot phan / ghi no / hen ngay nhu ADMIN tu Kho). May da ban/ton 0 an.
  const phonePickerSheet = (
    <Modal statusBarTranslucent navigationBarTranslucent
      visible={!isWide && phonePickerOpen}
      transparent
      animationType="none"
      onRequestClose={() => setPhonePickerOpen(false)}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.mobileSheetKeyboard}
      >
        <Pressable
          accessibilityLabel="Đóng chọn điện thoại"
          onPress={() => setPhonePickerOpen(false)}
          style={styles.mobileSheetBackdrop}
        />
        <GlassMaterialize
          testID="sales-phone-picker"
          style={[styles.mobileSheet, demo50 && styles.mobileSheet50]}
        >
          <View style={[styles.mobileSheetHeader, demo50 && styles.mobileSheetHeader50]}>
            <Text style={[styles.mobileSheetTitle, demo50 && styles.mobileSheetTitle50]}>
              Bán điện thoại ({salesPhones.length} máy còn tồn)
            </Text>
            <Pressable
              testID="sales-phone-picker-close"
              accessibilityLabel="Đóng chọn điện thoại"
              onPress={() => setPhonePickerOpen(false)}
              style={[styles.mobileSheetClose, demo50 && styles.mobileSheetClose50]}
            >
              <Text style={[styles.mobileSheetCloseText, demo50 && styles.mobileSheetCloseText50]}>
                ×
              </Text>
            </Pressable>
          </View>
          <View style={[styles.mobileSearchBox, demo50 && styles.mobileSearchBox50, { marginHorizontal: 16, marginBottom: 8 }]}>
            <SquircleIcon name="search" size={32} />
            <TextInput
              testID="sales-phone-search"
              value={phoneQuery}
              onChangeText={setPhoneQuery}
              placeholder="Tìm tên máy, IMEI…"
              placeholderTextColor="#5F646E"
              style={[styles.mobileSearchInput, demo50 && styles.mobileSearchInput50]}
            />
          </View>
          <ScrollView
            testID="sales-phone-list"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.mobileSheetContent, demo50 && styles.mobileSheetContent50]}
          >
            {salesPhones.length === 0 ? (
              <View style={[styles.mobileSheetEmpty, demo50 && styles.mobileEmptyCard50]}>
                <Text style={styles.mobileEmptyTitle}>Không còn máy nào trong kho</Text>
                <Text style={[styles.mobileEmptyText, demo50 && styles.mobileEmptyText50]}>
                  Máy đã bán không hiện ở đây. Nhập máy mới do ADMIN làm ở Kho hàng.
                </Text>
              </View>
            ) : (
              salesPhones.map((p) => {
                const inCart = cart.some((l) => l.product?.id === p.id);
                const noPrice = p.price <= 0;
                return (
                  <View key={p.id} testID={`sales-phone-row-${p.id}`} style={styles.salesPhoneRow}>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text numberOfLines={2} style={styles.salesPhoneName}>{p.name}</Text>
                      <Text numberOfLines={1} style={styles.salesPhoneMeta}>
                        IMEI {p.imei || "chưa ghi"}{p.model ? ` · ${p.model}` : ""}{p.color ? ` · ${p.color}` : ""}
                      </Text>
                      <Text style={[styles.salesPhonePrice, noPrice && { color: "#C2493E" }]}>
                        {noPrice ? "Chưa có giá bán — ADMIN nhập giá ở Kho" : `Giá bán: ${formatVnd(p.price)}`}
                      </Text>
                    </View>
                    <Pressable
                      testID={`sales-phone-pick-${p.id}`}
                      disabled={noPrice}
                      accessibilityLabel={inCart ? `Máy ${p.name} đã trong giỏ, mở giỏ` : `Chọn máy ${p.name} đưa vào giỏ`}
                      onPress={() => {
                        if (!inCart) addProductToCart(p);
                        setPhonePickerOpen(false);
                        setCheckoutError("");
                        setCartSheetOpen(true);
                      }}
                      style={[styles.salesPhonePickBtn, noPrice && { backgroundColor: "#E8EDEF" }]}
                    >
                      <Text style={[styles.salesPhonePickText, noPrice && { color: "#5F646E" }]}>
                        {inCart ? "Trong giỏ" : "Chọn máy"}
                      </Text>
                    </Pressable>
                  </View>
                );
              })
            )}
          </ScrollView>
        </GlassMaterialize>
      </KeyboardAvoidingView>
    </Modal>
  );

  const mobileServiceSheet = (
    <Modal statusBarTranslucent navigationBarTranslucent
      visible={!isWide && serviceOpen}
      transparent
      animationType="none"
      onRequestClose={() => setServiceOpen(false)}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.mobileSheetKeyboard}
      >
        <Pressable
          accessibilityLabel="Đóng dịch vụ nhanh"
          onPress={() => setServiceOpen(false)}
          style={styles.mobileSheetBackdrop}
        />
        <GlassMaterialize
          testID="mobile-service-sheet"
          style={[styles.mobileSheet, demo50 && styles.mobileSheet50]}
        >
          <View style={[styles.mobileSheetHeader, demo50 && styles.mobileSheetHeader50]}>
            <Text style={[styles.mobileSheetTitle, demo50 && styles.mobileSheetTitle50]}>
              Dịch vụ nhanh
            </Text>
            <Pressable
              accessibilityLabel="Đóng dịch vụ nhanh"
              onPress={() => setServiceOpen(false)}
              style={[styles.mobileSheetClose, demo50 && styles.mobileSheetClose50]}
            >
              <Text style={[styles.mobileSheetCloseText, demo50 && styles.mobileSheetCloseText50]}>
                ×
              </Text>
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.mobileServiceContent, demo50 && styles.mobileSheetContent50]}
          >
            {serviceFormBlock}
          </ScrollView>
        </GlassMaterialize>
      </KeyboardAvoidingView>
    </Modal>
  );

  return (
    <ScreenContainer edges={["left", "right"]}>
      <ToastBanner />
      {isWide ? (
        <ScrollView style={styles.scrollWide} contentContainerStyle={[styles.container, styles.containerWide]}>
          <V45Head
            eyebrow="QUẦY BÁN HÀNG"
            title="Bán nhanh"
            sub="Phụ kiện và dịch vụ thu đủ 100%; chỉ máy/phiếu mới được nợ."
            compact={width <= 1500}
            right={null}
          />
          <CustomerRequests wide />
          <View style={[styles.split, styles.splitWide]}>
            {catalogBlock}
            {cartBlock}
          </View>
        </ScrollView>
      ) : (
        mobileSalesBlock
      )}

      {mobileCartSheet}
      {phonePickerSheet}
      {mobileServiceSheet}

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
      <ConfirmModal
        visible={clearCartConfirmOpen}
        title="Xóa toàn bộ giỏ hàng?"
        message="Toàn bộ món, giảm giá và thông tin khách trong giỏ sẽ bị xóa. Phiếu sửa trong giỏ không đổi trạng thái, chưa sinh tiền/nợ."
        confirmLabel="Xóa giỏ"
        destructive
        onCancel={() => setClearCartConfirmOpen(false)}
        onConfirm={() => { setClearCartConfirmOpen(false); handleClearCart(); }}
      />
      <Modal statusBarTranslucent navigationBarTranslucent visible={doneOrder !== null} transparent animationType="none" onRequestClose={() => setDoneOrder(null)}>
        <View style={[styles.modalBackdrop, isWide && styles.modalBackdropWide]}>
          <View style={[styles.modalCard, isWide && styles.modalCardWide, demo50 && styles.obsidianModalPhone, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, isWide && styles.modalTitleWide, { color: colors.foreground }]}>Đã tạo đơn {doneOrder?.ref}</Text>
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
                  router.navigate("/(tabs)/cashbook");
                }}
                style={[styles.mBtn, isWide && styles.mBtnWide, demo50 && styles.obsidianBtnPhone, { borderColor: colors.border }]}
              >
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Xem Sổ quỹ</Text>
              </Pressable>
              ) : null}
              <Pressable
                onPress={() => setDoneOrder(null)}
                style={[styles.mBtn, isWide && styles.mBtnWide, demo50 && styles.obsidianBtnPhone, { backgroundColor: colors.primary, borderColor: colors.primary }, isWide && ({ backgroundImage: V45_PRIMARY_GRADIENT, borderColor: "transparent", borderRadius: 999 } as never)]}
              >
                <Text style={{ color: isPhoneFrame ? "#FFFFFF" : "#FFFFFF", fontWeight: "700" }}>+ Tạo đơn mới</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal sửa giá món "Chưa có giá" (luật cũ M-8): chỉ đổi giá bán
          khách; server lược mọi trường khác với SALES. */}
      <Modal statusBarTranslucent navigationBarTranslucent visible={Boolean(priceEditTarget)} transparent animationType="none" onRequestClose={() => setPriceEditTarget(null)}>
        <View style={[styles.modalBackdrop, isWide && styles.modalBackdropWide]}>
          <View style={[styles.modalCard, isWide && styles.modalCardWide, demo50 && styles.obsidianModalPhone, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, isWide && styles.modalTitleWide, { color: colors.foreground }]}>Sửa giá · {priceEditTarget?.name}</Text>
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
              <Pressable onPress={() => setPriceEditTarget(null)} style={[styles.mBtn, isWide && styles.mBtnWide, demo50 && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
              <Pressable
                disabled={syncing || priceEditValue <= 0}
                onPress={async () => {
                  if (!priceEditTarget || priceEditValue <= 0) return;
                  // Vòng 2 (Nhẹ6): modal sửa giá cũ không gửi type nên
                  // kiểm khách >= gốc ngay tại đây cho cường lực (server
                  // cũng kiểm ở đường không type — chốt cuối).
                  if (priceEditTarget.kind === "cuong_luc" && priceEditValue < priceEditTarget.cost) {
                    setPriceEditError("Giá khách cường lực không được thấp hơn giá gốc.");
                    return;
                  }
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
                    expectedRev: p.rev,
                  });
                  } catch (e) {
                    setPriceEditError(e instanceof Error ? e.message : "Lưu giá thất bại, hãy thử lại.");
                    return;
                  }
                  setPriceEditTarget(null);
                }}
                style={[styles.mBtn, isWide && styles.mBtnWide, demo50 && styles.obsidianBtnPhone, { backgroundColor: colors.primary, borderColor: colors.primary }, isWide && ({ backgroundImage: V45_PRIMARY_GRADIENT, borderColor: "transparent", borderRadius: 999 } as never)]}
              >
                <Text style={{ color: isPhoneFrame ? "#FFFFFF" : "#FFFFFF", fontWeight: "700" }}>Lưu giá</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Đợt 20/12: form Thêm/Sửa cường lực dùng chung Android + Windows.
          5 trường tên/model/loại/giá gốc/giá khách; SKU tự sinh duy nhất;
          lỗi validate/server hiện trong form, giữ dữ liệu đã nhập. */}
      <Modal statusBarTranslucent navigationBarTranslucent visible={cuongFormOpen} transparent animationType="none" onRequestClose={() => setCuongFormOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <View style={[styles.modalBackdrop, isWide && styles.modalBackdropWide]}>
            <View testID="cuong-luc-form" style={[styles.modalCard, isWide && styles.modalCardWide, demo50 && styles.obsidianModalPhone, styles.cuongModalCard, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
                <Text style={[styles.modalTitle, isWide && styles.modalTitleWide, { color: colors.foreground }]}>
                  {cuongEditTarget ? "Sửa cường lực" : "+ Thêm cường lực"}
                </Text>
                <View style={{ gap: 4 }}>
                  <Text style={[styles.miniLabel, { color: colors.muted }]}>Tên cường lực</Text>
                  <TextInput
                    testID="cuong-luc-name"
                    value={clName}
                    onChangeText={(v) => { setClName(v); setClError(""); }}
                    placeholder="VD: King Kong, BAKO, ESD"
                    placeholderTextColor={colors.muted}
                    style={[styles.textInput, demo50 && styles.obsidianInputPhone, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
                  />
                </View>
                <View style={{ gap: 4 }}>
                  <Text style={[styles.miniLabel, { color: colors.muted }]}>Model máy</Text>
                  <TextInput
                    testID="cuong-luc-model"
                    value={clModel}
                    onChangeText={(v) => { setClModel(v); setClError(""); }}
                    placeholder="VD: iPhone 13, iPhone 12 Pro Max"
                    placeholderTextColor={colors.muted}
                    style={[styles.textInput, demo50 && styles.obsidianInputPhone, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
                  />
                </View>
                <View style={{ gap: 4 }}>
                  <Text style={[styles.miniLabel, { color: colors.muted }]}>Loại cường lực</Text>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {([
                      { key: "thuong", label: "Thường" },
                      { key: "cnt", label: "Chống nhìn trộm" },
                    ] as const).map((t) => {
                      const active = clType === t.key;
                      return (
                        <Pressable
                          key={t.key}
                          testID={`cuong-luc-type-${t.key}`}
                          onPress={() => { setClType(t.key); setClError(""); }}
                          style={[
                            styles.cuongTypeChip,
                            {
                              backgroundColor: active ? colors.selectedBg : colors.surface,
                              borderColor: active ? colors.selectedBorder : colors.border,
                            },
                          ]}
                        >
                          <Text style={{ color: active ? colors.primary : colors.foreground, fontSize: 13, fontWeight: "800" }}>
                            {t.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
                {cuongEditTarget && !clType ? (
                  <Text testID="cuong-luc-type-missing" style={{ color: colors.warning, fontSize: 12, fontWeight: "700" }}>
                    Món cũ chưa ghi loại — chọn Thường hoặc Chống nhìn trộm đúng với món này trước khi lưu. App không tự ghi Thường.
                  </Text>
                ) : null}
                <View style={styles.twoCol}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <MoneyInput label="Giá gốc (vốn)" value={clCost} onChangeValue={(v) => { setClCost(v); setClError(""); }} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <MoneyInput label="Giá khách (thu)" value={clPrice} onChangeValue={(v) => { setClPrice(v); setClError(""); }} />
                  </View>
                </View>
                <Text style={{ color: clPrice - clCost >= 0 ? colors.success : colors.error, fontSize: 12, fontWeight: "700" }}>
                  Lời dự kiến: {formatVnd(clPrice - clCost)}
                  {"  ·  SKU: "}
                  {cuongEditTarget?.sku ||
                    (clName.trim()
                      ? generateUniqueShortSku(
                          { kind: "cuong_luc", name: clName.trim(), model: clModel.trim() },
                          (dataset?.products ?? []).map((x) => x.sku).filter(Boolean),
                        ) || "tự sinh khi lưu"
                      : "tự sinh khi lưu")}
                </Text>
                {clError ? (
                  <Text testID="cuong-luc-form-error" style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>
                    {clError}
                  </Text>
                ) : null}
                <View style={[styles.modalActions, { justifyContent: "space-between" }]}>
                  {cuongEditTarget ? (
                    <Pressable testID="cuong-luc-delete" disabled={syncing} onPress={() => setClDeleteOpen(true)} style={[styles.mBtn, isWide && styles.mBtnWide, demo50 && styles.obsidianBtnPhone, { borderColor: colors.error }]}>
                      <Text style={{ color: colors.error, fontWeight: "700" }}>Xóa món</Text>
                    </Pressable>
                  ) : (
                    <View />
                  )}
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <Pressable onPress={() => setCuongFormOpen(false)} style={[styles.mBtn, isWide && styles.mBtnWide, demo50 && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                      <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
                    </Pressable>
                    <Pressable
                      testID="cuong-luc-save"
                      disabled={syncing}
                      onPress={() => void saveCuongLuc()}
                      style={[styles.mBtn, isWide && styles.mBtnWide, demo50 && styles.obsidianBtnPhone, { backgroundColor: colors.primary, borderColor: colors.primary, opacity: syncing ? 0.7 : 1 }, isWide && ({ backgroundImage: V45_PRIMARY_GRADIENT, borderColor: "transparent", borderRadius: 999 } as never)]}
                    >
                      <Text style={{ color: isPhoneFrame ? "#FFFFFF" : "#FFFFFF", fontWeight: "800" }}>
                        {syncing ? "Đang lưu..." : cuongEditTarget ? "Lưu sửa" : "Lưu cường lực"}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <ConfirmModal
        visible={clDeleteOpen}
        title={`Xóa cường lực ${cuongEditTarget?.name || ""}?`}
        message="Món sẽ biến khỏi Bán nhanh và không bán lại được. Đơn đã bán giữ nguyên tên/giá/vốn trong lịch sử, Sổ quỹ không đổi."
        confirmLabel="Xóa hẳn"
        destructive
        busy={syncing}
        onConfirm={() => void deleteCuongLuc()}
        onCancel={() => setClDeleteOpen(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  obsidianBtnPhone: { minHeight: OBSIDIAN_FORM.btnHeight, borderRadius: 999, paddingHorizontal: 16, justifyContent: "center", alignItems: "center" },
  obsidianModalPhone: { borderRadius: OBSIDIAN_FORM.sheetRadius, padding: OBSIDIAN_FORM.sheetPadding, gap: OBSIDIAN_FORM.sheetGap, maxHeight: "92%" },
  obsidianInputPhone: { borderRadius: OBSIDIAN_FORM.inputRadius, height: OBSIDIAN_FORM.inputHeight, paddingHorizontal: OBSIDIAN_FORM.inputPaddingH, backgroundColor: OBSIDIAN.inputBg, borderColor: OBSIDIAN.inputRim, color: OBSIDIAN.ink, fontSize: 15 },
  obsidianMethodPhone: { minHeight: OBSIDIAN_FORM.btnHeight, borderRadius: 999, justifyContent: "center" },

  container: { paddingHorizontal: 18, paddingTop: 8, gap: 12 },
  containerWide: { width: "100%", alignSelf: "center", paddingHorizontal: 20, paddingTop: 6, paddingBottom: 96, gap: 14 },
  // Windows V45: chỉ gắn khi isWide (phone không chạm).
  scrollWide: { backgroundColor: "transparent" },
  pageTitleWide: { fontSize: 34, lineHeight: 38, letterSpacing: -0.5, fontWeight: "800" },
  chipWide: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: 999 },
  chipTextWide: { fontSize: 13, fontWeight: "700" },
  searchBoxWide: { height: 40, borderRadius: 10, paddingHorizontal: 11 },
  cardWide: { borderRadius: 18, padding: 16 },
  badgeWide: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  primaryBtnWide: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11, flexShrink: 0 },
  panelWide: { borderRadius: 18, padding: 16, gap: 12 },
  sectionTitleWide: { fontSize: 15 },
  productRowWide: { borderRadius: 14, padding: 11 },
  prodPriceWide: { fontSize: 15 },
  addTagWide: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  cartCardWide: { borderRadius: 14, padding: 12 },
  summaryBoxWide: { borderRadius: 14, padding: 14 },
  summaryTotalWide: { fontSize: 22 },
  serviceBoxWide: { borderRadius: 14, padding: 12 },
  pageTitle: { fontSize: 21, fontWeight: "800" },
  jumpCartBtn: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999 },
  split: { gap: 14 },
  splitWide: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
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
  prodRight: { alignItems: "flex-start", gap: 4, marginTop: "auto" },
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
  textInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 14, minWidth: 0 },
  methodBtn: { flex: 1, minWidth: 0, height: 42, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  toggleRow: { borderWidth: 1, borderRadius: 10, padding: 11, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  summaryBox: { borderRadius: 12, padding: 14, gap: 6 },
  // N1 (checker NO-GO pha 1): summaryTotal trắng trên thẻ trắng tàng hình —
  // summaryBox đã sang surface trắng, số tổng phải dùng token primary (số chính,
  // nổi bật như số hero dashboard) thay vì trắng thời nền tối.
  summaryTotal: { fontSize: 20, fontWeight: "800", fontVariant: ["tabular-nums"] },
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
  modalBackdropWide: { backgroundColor: "rgba(5,6,9,0.66)", padding: 26, alignItems: "center" },
  modalCardWide: { maxWidth: 560, borderRadius: 22, padding: 22, gap: 12, backgroundColor: "#1C1D26", borderColor: "rgba(255,255,255,0.15)", shadowColor: "#000000", shadowOffset: { width: 0, height: 24 }, shadowOpacity: 0.55, shadowRadius: 60 },
  modalTitleWide: { fontSize: 18, fontWeight: "700", letterSpacing: -0.2 },
  // Đợt 20/12: form cường lực + nút Sửa trên thẻ.
  cuongModalCard: { maxHeight: "92%", alignSelf: "center" },
  cuongTypeChip: { flex: 1, minHeight: OBSIDIAN_FORM.chipHeight, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  cuongEditBtn50: { borderRadius: 999, borderWidth: 1, borderColor: OBSIDIAN.rim, backgroundColor: OBSIDIAN.chip, paddingHorizontal: 9, paddingVertical: 3, minHeight: 48, justifyContent: "center", flexShrink: 0 },
  cuongEditText50: { color: OBSIDIAN.secondary, fontSize: 11, lineHeight: 13, fontWeight: "600" },
  mBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
  mBtnWide: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, minHeight: 38, justifyContent: "center" },
  // Đợt v2.0 (Bán nhanh): gợi ý nhanh tiền khách đưa + thanh giỏ cố định.
  cashQuickRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  cashQuickChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  // ===== Bán nhanh Android demo 6.67" (14/12) =====
  mobileRoot: { flex: 1, backgroundColor: "transparent" },
  mobileHeader: {
    backgroundColor: "transparent",
    borderBottomWidth: 1,
    borderBottomColor: "#E4EFFD",
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 8,
    gap: 7,
  },
  mobileTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  mobileTitleWrap: { flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 0 },
  mobileTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  mobileDeviceTag: {
    backgroundColor: "rgba(94,234,212,0.11)",
    borderWidth: 1,
    borderColor: "rgba(94,234,212,0.55)",
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  mobileDeviceTagText: { color: "#14663F", fontSize: 10.5, fontWeight: "800" },
  mobileResetBtn: {
    minHeight: 32,
    borderWidth: 1,
    borderColor: "rgba(110,155,200,0.45)",
    borderRadius: 10,
    paddingHorizontal: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  mobileResetText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  mobileStatus: { color: "#5F646E", fontSize: 11.5, lineHeight: 15 },
  mobileSearchBox: {
    height: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderWidth: 1,
    borderColor: "rgba(110,155,200,0.45)",
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    paddingLeft: 10,
    paddingRight: 4,
  },
  mobileSearchInput: {
    flex: 1,
    minWidth: 0,
    height: 40,
    color: "#FFFFFF",
    fontSize: 13,
    paddingVertical: 0,
    textAlignVertical: "center",
  },
  mobileSearchClear: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  mobileSearchClearText: { color: "#5F646E", fontSize: 22, lineHeight: 24, fontWeight: "600" },
  mobileTabs: { flexDirection: "row", gap: 6 },
  mobileTab: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    borderColor: "rgba(110,155,200,0.45)",
    borderRadius: 10,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  mobileTabActive: { backgroundColor: "#0A7AFF", borderColor: "#0A7AFF" },
  mobileTabLabel: { color: "#FFFFFF", fontSize: 12, lineHeight: 15, fontWeight: "800" },
  mobileTabLabelActive: { color: "#FFFFFF" },
  mobileTabCount: {
    color: "#5F646E",
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  mobileTabCountActive: { color: "#CCFBF1" },
  mobilePillRow: { gap: 8, paddingRight: 2, paddingBottom: 2 },
  mobilePill: {
    minHeight: 32,
    borderWidth: 1,
    borderColor: "rgba(110,155,200,0.45)",
    borderRadius: 999,
    backgroundColor: "transparent",
    paddingHorizontal: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  mobilePillActive: { backgroundColor: "#0A7AFF", borderColor: "#0A7AFF" },
  mobilePillText: { color: "#3E5A7A", fontSize: 11.5, fontWeight: "800" },
  mobilePillTextActive: { color: "#FFFFFF" },
  mobileServicePill: {
    minHeight: 32,
    borderWidth: 1,
    borderColor: "rgba(110,155,200,0.45)",
    borderRadius: 999,
    backgroundColor: "#E4EFFD",
    paddingHorizontal: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  mobileServicePillText: { color: "#14663F", fontSize: 11.5, fontWeight: "800" },
  mobileCatalogContent: { padding: 10, paddingBottom: 188, gap: 8 },
  mobileGroupCard: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "rgba(110,155,200,0.45)",
    borderRadius: 14,
    overflow: "hidden",
  },
  mobileGroupHeader: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E4EFFD",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  mobileGroupDot: { width: 8, height: 8, borderRadius: 4 },
  mobileGroupTitle: { flex: 1, color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  mobileGroupCount: { color: "#5F646E", fontSize: 11, fontWeight: "700" },
  mobileProductRow: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
    backgroundColor: "transparent",
  },
  mobileProductRowDivider: { borderTopWidth: 1, borderTopColor: "#DFE1E6" },
  mobileProductRowSelected: { backgroundColor: "rgba(94,234,212,0.11)" },
  mobilePressed: { opacity: 0.78 },
  mobileProductIndex: {
    width: 18,
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "800",
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  mobileProductInfo: { flex: 1, minWidth: 0, gap: 2 },
  mobileProductName: { color: "#FFFFFF", fontSize: 13.5, lineHeight: 16, fontWeight: "800" },
  mobileBadgeRow: { flexDirection: "row", flexWrap: "nowrap", gap: 3, minWidth: 0 },
  mobileBadge: { borderRadius: 999, paddingHorizontal: 5, paddingVertical: 1, minWidth: 0, flexShrink: 1 },
  mobileBadgeText: { fontSize: 10.5, lineHeight: 13, fontWeight: "700" },
  mobileCostBadge: { backgroundColor: OBSIDIAN.chip, flexShrink: 0 },
  mobileCostBadgeText: { color: OBSIDIAN.secondary },
  mobileProductRight: { alignItems: "flex-end", gap: 2, flexShrink: 0 },
  mobileProductPrice: {
    color: OBSIDIAN.ink,
    fontSize: 15,
    lineHeight: 15,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  mobileStepper: { flexDirection: "row", alignItems: "center", gap: 4 },
  mobileStepBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  mobileStepBtnMinus: { backgroundColor: "transparent", borderColor: "rgba(110,155,200,0.45)" },
  mobileStepBtnDisabled: { backgroundColor: "#FFFFFF", borderColor: "rgba(110,155,200,0.45)" },
  mobileStepBtnPlus: { backgroundColor: "rgba(94,234,212,0.11)", borderColor: "rgba(94,234,212,0.55)" },
  mobileStepBtnPlusSelected: { backgroundColor: "#0A7AFF", borderColor: "#0A7AFF" },
  mobileStepBtnText: { fontSize: 19, lineHeight: 22, fontWeight: "800" },
  mobileStepBtnTextMinus: { color: "#FFFFFF" },
  mobileStepBtnTextDisabled: { color: "#CBD5E1" },
  mobileStepBtnTextPlus: { color: "#14663F" },
  mobileStepBtnTextPlusSelected: { color: "#FFFFFF" },
  mobileStepQty: {
    minWidth: 22,
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  mobileEmptyCard: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "rgba(110,155,200,0.45)",
    borderRadius: 14,
    padding: 22,
    alignItems: "center",
    gap: 7,
  },
  mobileEmptyIcon: { color: "#94A3B8", fontSize: 28, lineHeight: 30, fontWeight: "700" },
  mobileEmptyTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "800", textAlign: "center" },
  mobileEmptyText: { color: "#5F646E", fontSize: 12.5, lineHeight: 17, textAlign: "center" },
  mobileEmptyReset: {
    marginTop: 4,
    minHeight: 38,
    borderRadius: 10,
    backgroundColor: "#0A7AFF",
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  mobileEmptyResetText: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "800" },
  mobileCartBar: {
    position: "absolute",
    left: 10,
    right: 10,
    bottom: 10,
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 8,
  },
  mobileCartInfo: { flex: 1, minWidth: 0, paddingLeft: 4, gap: 1 },
  mobileCartText: { color: "#CBD5E1", fontSize: 11.5, lineHeight: 14, fontWeight: "700" },
  mobileCartTotal: {
    color: "#FFFFFF",
    fontSize: 16,
    lineHeight: 19,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  mobileCartClear: {
    minWidth: 48,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.34)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  mobileCartClearDisabled: { opacity: 0.45 },
  mobileCartClearText: { color: "#FCA5A5", fontSize: 12, fontWeight: "800" },
  mobileCartClearTextDisabled: { color: "#94A3B8" },
  mobileCartView: {
    minWidth: 92,
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    backgroundColor: "#14B8A6",
    paddingHorizontal: 10,
  },
  mobileCartViewText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  mobileCartCountPill: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  mobileCartCountText: { color: "#14663F", fontSize: 11, fontWeight: "800" },
  mobileSheetKeyboard: { flex: 1, justifyContent: "flex-end" },
  mobileSheetBackdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(15,23,42,0.58)",
  },
  mobileSheet: {
    maxHeight: "88%",
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
  },
  mobileSheetHeader: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "transparent",
    borderBottomWidth: 1,
    borderBottomColor: "#E4EFFD",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  mobileSheetTitle: { flex: 1, color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  mobileSheetClear: { paddingHorizontal: 6, paddingVertical: 8 },
  mobileSheetClearText: { color: "#C2493E", fontSize: 12, fontWeight: "800" },
  mobileSheetClose: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  mobileSheetCloseText: { color: "#FFFFFF", fontSize: 24, lineHeight: 26, fontWeight: "600" },
  mobileSheetContent: { padding: 10, paddingBottom: 16, gap: 10 },
  mobileSheetLines: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "rgba(110,155,200,0.45)",
    borderRadius: 14,
    overflow: "hidden",
  },
  mobileSheetLine: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: "#E4EFFD",
    gap: 7,
  },
  mobileSheetLineTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  mobileSheetLineInfo: { flex: 1, minWidth: 0, gap: 3 },
  mobileSheetLineName: { color: "#FFFFFF", fontSize: 13.5, lineHeight: 16, fontWeight: "800" },
  mobileSheetLineMeta: { color: "#5F646E", fontSize: 11, lineHeight: 14 },
  mobileSheetLineRight: { alignItems: "flex-end", gap: 4 },
  mobileSheetLineTotal: {
    color: OBSIDIAN.ink,
    fontSize: 15,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  mobileSheetDelete: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(253,164,175,0.55)",
    backgroundColor: "rgba(253,164,175,0.11)",
    alignItems: "center",
    justifyContent: "center",
  },
  mobileSheetDeleteText: { color: "#C2493E", fontSize: 20, lineHeight: 22, fontWeight: "700" },
  mobileSheetEmpty: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "rgba(110,155,200,0.45)",
    borderRadius: 14,
    padding: 22,
    alignItems: "center",
    gap: 7,
  },
  mobilePaymentTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "800", marginTop: 2 },
  mobilePaymentBlocks: { gap: 10 },
  mobileCheckoutError: {
    color: "#B91C1C",
    backgroundColor: "rgba(253,164,175,0.11)",
    borderTopWidth: 1,
    borderTopColor: "#FECACA",
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: "700",
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  mobileSheetFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "transparent",
    borderTopWidth: 1,
    borderTopColor: "#E4EFFD",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 14,
  },
  mobileSheetFooterTotal: { minWidth: 104, gap: 1 },
  mobileSheetFooterLabel: { color: "#5F646E", fontSize: 11, fontWeight: "700" },
  mobileSheetFooterAmount: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  mobileCheckoutBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: "#0A7AFF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  mobileCheckoutBtnDisabled: { opacity: 0.65 },
  mobileCheckoutBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  mobileServiceContent: { padding: 10, paddingBottom: 18 },
  // ===== Demo Android 5.0 Bán nhanh (15/12) — chỉ phone/narrow <700 =====
  // Nền trong suốt, thẻ kính rgba(255,255,255,.07-.10), viền .16,
  // muted #A9B4BE, vàng #f5c518 chữ đen. Không flexGrow/width% ở row
  // (luật inner measured width của GlassPressable giữ nguyên).
  mobileHeader50: { backgroundColor: "transparent", borderBottomWidth: 0, paddingHorizontal: 14, paddingTop: 6, paddingBottom: 0, gap: 10 },
  mobileH1_50: { color: OBSIDIAN.ink, fontSize: 26, lineHeight: 29, fontWeight: "800", letterSpacing: -0.5 },
  mobileResetBtn50: { borderColor: OBSIDIAN.fchipRim, borderRadius: 999, backgroundColor: "transparent", paddingHorizontal: 14, minHeight: 48, justifyContent: "center" },
  mobileResetText50: { color: "#5F646E", fontSize: 12 },
  mobileSearchBox50: { height: 48, gap: 8, borderColor: OBSIDIAN.rim, borderRadius: 999, backgroundColor: OBSIDIAN.panel, paddingLeft: 14, paddingRight: 6 },
  mobileSearchInput50: { height: 46, fontSize: 14, color: OBSIDIAN.ink },
  mobileSearchClearText50: { color: OBSIDIAN.secondary },
  mobilePill50: { minHeight: 48, borderColor: OBSIDIAN.fchipRim, backgroundColor: "transparent", paddingHorizontal: 10, paddingVertical: 8, justifyContent: "center" },
  mobilePillActive50: { backgroundColor: OBSIDIAN.fchipOn, borderColor: "transparent" },
  mobilePillText50: { color: OBSIDIAN.secondary, fontSize: 12.5, fontWeight: "600" },
  mobilePillTextActive50: { color: OBSIDIAN.ink },
  mobileServicePill50: { minHeight: 48, borderColor: OBSIDIAN.fchipRim, backgroundColor: "transparent", paddingHorizontal: 14, paddingVertical: 8, justifyContent: "center" },
  mobileServicePillText50: { color: OBSIDIAN.secondary, fontSize: 13, fontWeight: "600" },
  mobileCatalogContent50: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 180, gap: 10 },
  // Vong 2: nhom phang nhu demo prod-grid (khong the boc padding an
  // chieu cao) — group-head + luoi 2 cot, 8 mon tron/man 412.
  mobileGroupCard50: {
    backgroundColor: "transparent",
    borderWidth: 0,
    borderColor: "transparent",
    borderRadius: 0,
    overflow: "visible",
    padding: 0,
    gap: 0,
  },
  mobileGroupHeader50: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "transparent", borderBottomWidth: 0, paddingHorizontal: 0, paddingVertical: 8, marginTop: 10, marginBottom: 0 },
  mobileGroupTitle50: { fontSize: 15, fontWeight: "600", letterSpacing: -0.15, color: OBSIDIAN.ink },
  mobileGroupCount50: { color: OBSIDIAN.secondary, fontSize: 12 },
  // Luoi 2 cot the mon (dot gon 17/12, vong 2 meta 2 dong): the cao
  // ~117px, 4 hang luoi = 8 mon tron ven o 412x880. Thanh ton day the.
  mobileGrid50: { flexDirection: "row", flexWrap: "wrap", gap: 10, width: "100%" },
  mobileProductCard50: { flexDirection: "column", gap: 3, padding: 10, borderRadius: 18, borderWidth: 1, borderColor: OBSIDIAN.rim, backgroundColor: OBSIDIAN.panel, overflow: "hidden" },
  mobileProductRowSelected50: { backgroundColor: OBSIDIAN.panelStrong, borderColor: OBSIDIAN.fchipRim },
  mobileCardTop50: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  mobileMetaLine50: { minHeight: 12, lineHeight: 12 },
  mobileCardMetaRow50: { flexDirection: "row", alignItems: "center", gap: 6 },
  mobileThumb50: { width: 38, height: 38, borderRadius: 14, backgroundColor: OBSIDIAN.tile, borderWidth: 1, borderColor: OBSIDIAN.rim, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  mobileStockChip50: { backgroundColor: OBSIDIAN.chip, borderWidth: 1, borderColor: OBSIDIAN.rim, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, flexShrink: 1, minWidth: 0 },
  mobileStockChipText50: { fontSize: 10.5, lineHeight: 13, fontWeight: "700" },
  mobileProductName50: { color: OBSIDIAN.ink, fontSize: 13.5, lineHeight: 16, fontWeight: "600", letterSpacing: -0.15, minHeight: 32 },
  mobileMeta50: { color: OBSIDIAN.secondary, fontSize: 12, lineHeight: 14 },
  mobileCardBottom50: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  mobileProductPrice50: { color: OBSIDIAN.ink, fontSize: 15, lineHeight: 18, fontWeight: "600", fontVariant: ["tabular-nums"], flexShrink: 0 },
  mobileStockBar50: { position: "absolute", left: 0, right: 0, bottom: 0, height: 3, backgroundColor: "#E4EFFD" },
  mobileStockFill50: { height: 3, borderRadius: 2 },
  mobileStepper50: { gap: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  mobileStepBtn50: { width: 48, height: 48, borderRadius: 999 },
  mobileStepBtnMinus50: { backgroundColor: OBSIDIAN.qty, borderColor: "transparent" },
  mobileStepBtnDisabled50: { backgroundColor: OBSIDIAN.qty, borderColor: "transparent", opacity: 0.4 },
  mobileStepBtnPlus50: { backgroundColor: OBSIDIAN.addBtn, borderColor: OBSIDIAN.fchipRim },
  mobileStepBtnPlusSelected50: { backgroundColor: OBSIDIAN.cta, borderColor: "transparent" },
  mobileStepBtnTextMinus50: { color: "#0A0B0F", fontSize: 16, lineHeight: 19, fontWeight: "600" },
  mobileStepBtnTextDisabled50: { color: "#5F646E", fontSize: 16, lineHeight: 19, fontWeight: "600" },
  mobileStepBtnTextPlus50: { color: "#0A0B0F", fontSize: 16, lineHeight: 19, fontWeight: "600" },
  mobileStepBtnTextPlusSelected50: { color: "#FFFFFF" },
  mobileStepQty50: { minWidth: 11, color: "#0A0B0F", fontSize: 13, fontWeight: "700", textAlign: "center" },
  mobileThuDuPill50: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: OBSIDIAN.chip, borderWidth: 1, borderColor: OBSIDIAN.rim, flexShrink: 0 },
  mobileThuDuPillText50: { color: OBSIDIAN.secondary, fontSize: 11, fontWeight: "600" },
  mobileOverview50: { flexDirection: "row", gap: 14, backgroundColor: OBSIDIAN.panel, borderWidth: 1, borderColor: OBSIDIAN.rim, borderRadius: 18, padding: 16 },
  mobileOverviewCell50: { flex: 1, minWidth: 0, gap: 1 },
  mobileOverviewLabel50: { color: OBSIDIAN.tertiary, fontSize: 10, fontWeight: "500", letterSpacing: 0.8, textTransform: "uppercase" },
  mobileOverviewValue50: { color: OBSIDIAN.ink, fontSize: 17, lineHeight: 20, fontWeight: "500" },
  mobileEmptyCard50: { backgroundColor: OBSIDIAN.panel, borderColor: OBSIDIAN.rim, borderRadius: 18, padding: 16 },
  mobileEmptyText50: { color: "#5F646E" },
  mobileEmptyReset50: { backgroundColor: OBSIDIAN.cta, borderRadius: 999, minHeight: 48 },
  mobileEmptyResetText50: { color: "#FFFFFF" },
  mobileCartBar50: {
    left: 18,
    right: 18,
    minHeight: 0,
    gap: 14,
    backgroundColor: OBSIDIAN.sheet,
    borderWidth: 1,
    borderColor: OBSIDIAN.rim,
    borderRadius: 18,
    paddingLeft: 16,
    paddingRight: 16,
    paddingTop: 8,
    paddingBottom: 8,
  },
  mobileCartText50: { color: "#5F646E", fontSize: 12, lineHeight: 15, fontWeight: "600" },
  mobileCartTotal50: { color: "#0A0B0F", fontSize: 15, lineHeight: 18, fontWeight: "700" },
  mobileCartClear50: { minWidth: 48, height: 48, borderColor: OBSIDIAN.fchipRim, backgroundColor: "transparent", borderRadius: 999 },
  mobileCartClearText50: { color: "#C2493E" },
  mobileCartView50: { height: 48, borderRadius: 999, backgroundColor: OBSIDIAN.cta, borderWidth: 1, borderColor: "transparent", paddingHorizontal: 16 },
  mobileCartViewText50: { color: "#FFFFFF", fontWeight: "800" },
  mobileCartCountPill50: { backgroundColor: "#FFFFFF" },
  mobileCartCountText50: { color: "#0A0B0F" },
  mobileSheet50: { backgroundColor: OBSIDIAN.sheet, borderTopLeftRadius: OBSIDIAN_FORM.sheetRadius, borderTopRightRadius: OBSIDIAN_FORM.sheetRadius, borderTopWidth: 1, borderColor: "rgba(110,155,200,0.45)" },
  mobileSheetHeader50: { backgroundColor: "transparent", borderBottomColor: OBSIDIAN.divider, paddingHorizontal: OBSIDIAN_FORM.sheetPadding, minHeight: 50 },
  mobileSheetTitle50: { color: OBSIDIAN.ink, fontSize: 17, fontWeight: "600" },
  mobileSheetClearText50: { color: OBSIDIAN.negative },
  mobileSheetClose50: { backgroundColor: OBSIDIAN.chip, borderRadius: 999, width: OBSIDIAN_FORM.btnHeight, height: OBSIDIAN_FORM.btnHeight, alignItems: "center", justifyContent: "center" },
  mobileSheetCloseText50: { color: OBSIDIAN.ink },
  mobileSheetContent50: { padding: OBSIDIAN_FORM.sheetPadding, paddingBottom: OBSIDIAN_FORM.sheetPadding, gap: OBSIDIAN_FORM.sheetGap },
  mobileSheetLines50: { backgroundColor: "transparent", borderWidth: 0, borderRadius: 0, overflow: "visible", padding: 0, gap: 0 },
  mobileSheetLine50: { backgroundColor: "transparent", borderWidth: 0, borderBottomWidth: 1, borderBottomColor: OBSIDIAN.divider, borderRadius: 0, paddingHorizontal: 0, paddingVertical: 8, minHeight: 50 },
  mobileSheetLineName50: { color: OBSIDIAN.ink, fontSize: 15, lineHeight: 18, fontWeight: "600" },
  mobileSheetLineMeta50: { color: OBSIDIAN.secondary, fontSize: 12, lineHeight: 16 },
  mobileSheetLineTotal50: { color: OBSIDIAN.ink, fontSize: 15, fontWeight: "500" },
  mobileSheetDelete50: { width: 48, height: 48, borderRadius: 999, borderColor: OBSIDIAN.rim, backgroundColor: OBSIDIAN.chip },
  mobileSheetDeleteText50: { color: "#C2493E" },
  mobilePaymentTitle50: { color: OBSIDIAN.tertiary, fontSize: 10, fontWeight: "500", letterSpacing: 0.8, textTransform: "uppercase" },
  mobileSheetFooter50: { backgroundColor: OBSIDIAN.sheet, borderTopColor: OBSIDIAN.divider, paddingHorizontal: OBSIDIAN_FORM.sheetPadding, paddingBottom: 12, paddingTop: 10 },
  mobileSheetFooterLabel50: { color: "#5F646E" },
  mobileSheetFooterAmount50: { color: "#0A0B0F" },
  mobileCheckoutBtn50: { minHeight: OBSIDIAN_FORM.saveHeight, borderRadius: 999, backgroundColor: OBSIDIAN.cta },
  mobileCheckoutBtnText50: { color: "#FFFFFF" },
  salesPhoneBtn: { minHeight: 48, borderRadius: 999, backgroundColor: OBSIDIAN.cta, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  salesPhoneBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  salesPhoneRow: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: OBSIDIAN.panel, borderWidth: 1, borderColor: OBSIDIAN.rim, borderRadius: 16, padding: 12, marginBottom: 8 },
  salesPhoneName: { color: OBSIDIAN.ink, fontSize: 14, lineHeight: 17, fontWeight: "700" },
  salesPhoneMeta: { color: OBSIDIAN.secondary, fontSize: 12 },
  salesPhonePrice: { color: OBSIDIAN.ink, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  salesPhonePickBtn: { minHeight: 48, borderRadius: 999, backgroundColor: OBSIDIAN.cta, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  salesPhonePickText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  mobileCartHeaderBtn: { minHeight: 48, borderRadius: 999, backgroundColor: OBSIDIAN.cta, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  mobileCartHeaderText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  mobileCuongLucCard: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: OBSIDIAN.rim, backgroundColor: OBSIDIAN.panel, width: "100%" },
  mobileCuongLucName: { color: OBSIDIAN.ink, fontSize: 15, lineHeight: 19, fontWeight: "700" },
  mobileCuongLucModel: { color: OBSIDIAN.secondary, fontSize: 13, lineHeight: 17 },
  mobileCuongLucPrice: { color: OBSIDIAN.ink, fontSize: 13, lineHeight: 17, fontWeight: "700", fontVariant: ["tabular-nums"] },

});
