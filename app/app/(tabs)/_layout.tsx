import { Tabs } from "expo-router";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HapticTab } from "@/components/haptic-tab";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";

export default function TabLayout() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const bottomPadding = Platform.OS === "web" ? 10 : Math.max(insets.bottom, 8);
  const tabBarHeight = 60 + bottomPadding;
  // Quyền tab (08/12, luật cũ): SALES chỉ còn Bán nhanh / Đơn hàng / Sửa
  // chữa. Tổng quan (Dashboard: lời, két, nợ, vốn kho) và Sổ quỹ chỉ ADMIN.
  // Sửa chữa trước đây ẩn với SALES là sai luật — SALES xem phiếu (không
  // thấy giá gốc/lời, xem repairs.tsx) để bán + thu nợ qua Đơn hàng.
  // Chưa đọc xong role thì hiện đủ tab để ADMIN không bị lóe mất tab.
  const { isAdmin, roleLoaded } = useIsAdmin();
  const hideAdminTab = roleLoaded && !isAdmin;

  return (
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
        tabBarStyle: {
          paddingTop: 8,
          paddingBottom: bottomPadding,
          height: tabBarHeight,
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          href: hideAdminTab ? null : undefined,
          title: "Tổng quan",
          tabBarIcon: ({ color }) => <IconSymbol size={23} name="house.fill" color={color} />,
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
        name="orders"
        options={{
          title: "Đơn hàng",
          tabBarIcon: ({ color }) => <IconSymbol size={23} name="doc.text.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="cashbook"
        options={{
          href: hideAdminTab ? null : undefined,
          title: "Sổ quỹ",
          tabBarIcon: ({ color }) => <IconSymbol size={23} name="banknote.fill" color={color} />,
        }}
      />
    </Tabs>
  );
}
