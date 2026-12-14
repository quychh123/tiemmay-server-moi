import { Tabs, usePathname } from "expo-router";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HapticTab } from "@/components/haptic-tab";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { CounterModeProvider } from "@/lib/counter-mode";
import { WindowsShell, type WindowsShellActive } from "@/components/windows-main-tabs";

export default function TabLayout() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const bottomPadding = Platform.OS === "web" ? 10 : Math.max(insets.bottom, 8);
  const tabBarHeight = 60 + bottomPadding;
  // tabBarStyle DÙNG CHUNG cho navigator + màn index: React Navigation
  // gộp options bằng Object.assign NÔNG — tabBarStyle riêng của 1 màn
  // THAY HẲN tabBarStyle của navigator (không gộp sâu). Trước đây màn
  // index chỉ đặt { display: ... } nên backgroundColor/border/height của
  // navigator bị mất trên màn đó, tab bar rơi về màu card trắng của
  // DefaultTheme (NavigationContainer không đặt theme riêng; máy anh ở
  // chế độ sáng) — đúng ảnh anh gửi sau khi lên 1937: icon tím (primary
  // mới đã áp, vì tabBarActiveTintColor là option riêng, không nằm trong
  // tabBarStyle) nhưng nền trắng. Web không lộ vì tab bar màn index bị
  // display:none nên probe chỉ đo được các màn khác (nơi screenOptions
  // còn nguyên) — probe web 29/29 PASS mà máy thật vẫn trắng.
  const tabBarStyle = {
    paddingTop: 8,
    paddingBottom: bottomPadding,
    height: tabBarHeight,
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    borderTopWidth: 1,
  };
  // Quyền tab (08/12, luật cũ): SALES chỉ còn Bán nhanh / Đơn hàng / Sửa
  // chữa. Tổng quan (Dashboard: lời, két, nợ, vốn kho) và Sổ quỹ chỉ ADMIN.
  // Sửa chữa trước đây ẩn với SALES là sai luật — SALES xem phiếu (không
  // thấy giá gốc/lời, xem repairs.tsx) để bán + thu nợ qua Đơn hàng.
  // Chưa đọc xong role thì hiện đủ tab để ADMIN không bị lóe mất tab.
  const { isAdmin, roleLoaded } = useIsAdmin();
  const pathname = usePathname();
  // Đợt 3 tab Windows 14/12: Giao dịch gồm cả Đơn hàng/Sổ quỹ; các tab
  // Tổng quan/Bán nhanh/Sửa chữa giữ nguyên, header chỉ thêm đường vào thẳng.
  const shellActive: WindowsShellActive = pathname.includes("orders")
    ? "donhang"
    : pathname.includes("transactions") || pathname.includes("cashbook")
      ? "giaodich"
      : pathname.includes("sales") || pathname.includes("repairs")
        ? null
        : "dashboard";
  const showShellSidebar = shellActive !== null;
  const hideAdminTab = roleLoaded && !isAdmin;

  return (
    <CounterModeProvider>
      <WindowsShell active={shellActive} showSidebar={showShellSidebar}>
      <Tabs
        screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        headerShown: false,
        // lazy: false — nạp sẵn cả 5 tab ngay khi vào app. Mặc định lazy
        // (chỉ mount tab khi bấm lần đầu) khiến lần bấm đầu phải tải chunk
        // JS của tab đó, trong lúc đó navigator không render gì nên màn
        // hình chính trắng xóa hoàn toàn (~1s trên máy anh, VC10.1).
        // Chunk các tab nhỏ (sales 26KB / orders 23KB / repairs 60KB) nên
        // nạp sẵn ở lúc đăng nhập là rẻ hơn lóe trắng mỗi lần đổi tab.
        lazy: false,
        tabBarButton: HapticTab,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "700",
          marginTop: 2,
        },
        tabBarStyle,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          href: hideAdminTab ? null : undefined,
          title: "Tổng quan",
          tabBarIcon: ({ color }) => <IconSymbol size={23} name="house.fill" color={color} />,
          // Web (Windows, Finance 5.0): Dashboard đã có sidebar riêng nên
          // ẩn thanh tab dưới ở màn này để khỏi trùng điều hướng. Chỉ ẩn ở
          // màn index (sidebar chỉ có ở Dashboard); các màn khác trên web
          // vẫn dùng tab bar để điều hướng. Android giữ tab như cũ.
          // PHẢI spread tabBarStyle chung (xem chú thích ở trên): đặt
          // { display: ... } riêng sẽ thay hẳn style navigator, mất nền.
          tabBarStyle:
            Platform.OS === "web" ? { ...tabBarStyle, display: "none" } : tabBarStyle,
        }}
      />
      <Tabs.Screen
        name="sales"
        options={{
          title: "Bán nhanh",
          tabBarIcon: ({ color }) => <IconSymbol size={23} name="cart.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="repairs"
        options={{
          title: "Sửa chữa",
          tabBarIcon: ({ color }) => <IconSymbol size={23} name="wrench.and.screwdriver.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="transactions"
        options={{
          title: "Giao dịch",
          tabBarIcon: ({ color }) => <IconSymbol size={23} name="doc.text.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          // Ẩn khỏi tab bar (vào bằng màn Giao dịch) nhưng route vẫn còn để
          // rollback + deep link (repairs.tsx push /(tabs)/orders). Không
          // sửa gì trong orders.tsx.
          // DÙNG tabBarButton thay vì href:null: href:null khiến expo-router
          // đánh dấu route hidden, router.push tới tab ẩn bị bật về "/" trên
          // web (probe 12/12: /orders hiện rồi bật về / ngay, cả dạng
          // "/(tabs)/orders" lẫn "/orders"). tabBarButton () => null chỉ ẩn
          // nút, route vẫn là tab thường nên push đi đúng.
          // NHƯNG tabBarButton null chỉ gỡ nút, wrapper flex:1 của route vẫn
          // còn -> 2 tab ẩn chiếm 2/6 chiều rộng (probe 12/12: 4 tab chỉ
          // chiếm 2/3, 1/3 phải trống; nhãn Tổng quan/Bán nhanh bị cắt ở
          // 390px). tabBarItemStyle display:none xẹp luôn wrapper đó.
          tabBarButton: () => null,
          tabBarItemStyle: { display: "none" },
          title: "Đơn hàng",
          tabBarIcon: ({ color }) => <IconSymbol size={23} name="doc.text.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="cashbook"
        options={{
          // Như orders: ẩn khỏi tab bar, route vẫn còn. Quyền vẫn do
          // AdminOnlyGate trong cashbook.tsx chặn (SALES gõ thẳng route
          // cũng không vào được), không chỉ dựa vào ẩn tab.
          tabBarButton: () => null,
          tabBarItemStyle: { display: "none" },
          title: "Sổ quỹ",
          tabBarIcon: ({ color }) => <IconSymbol size={23} name="banknote.fill" color={color} />,
        }}
      />
    </Tabs>
      </WindowsShell>
    </CounterModeProvider>
  );
}
