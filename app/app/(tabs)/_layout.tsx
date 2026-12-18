import { Tabs, usePathname } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Platform, Text, useWindowDimensions, View } from "react-native";
import { ScrollEdgeFade } from "@/components/liquid-glass";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HapticTab } from "@/components/haptic-tab";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { AndroidNavIcon } from "@/components/android-nav-icon";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { WindowsShell, type WindowsShellActive } from "@/components/windows-main-tabs";
import { AndroidHeader, AndroidPeriodBar } from "@/components/android-shell";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { FLOATING_NAV_BOTTOM_GAP, FLOATING_NAV_HEIGHT, floatingNavTopOffset } from "@/lib/floating-nav";
import { DEMO_MOTION } from "@/lib/motion";
import { useThemeContextOptional } from "@/lib/theme-context";
import { useStoreData } from "@/lib/store-provider";

export default function TabLayout() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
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
  const baseTabBarStyle = {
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
  // Windows demo mới 14/12: sidebar 7 mục thay điều hướng cũ. Đơn hàng/
  // Sổ quỹ thuộc mục Giao dịch; Sửa chữa dẫn vào phiếu thật; Bán nhanh giữ
  // nguyên nội dung POS, chỉ còn sidebar để quay lại các màn Windows.
  // Sua lag dot 2 (16/12): Khach/Sao luu/Tai khoan la panel trong (tabs)
  // nhu demo HTML (panel active, khong remount). Truoc day moi lan bam la
  // router.push 1 instance moi + shell moi, man cu van mount duoi stack:
  // do that DOM 5.961 -> 55.163, shell 1 -> 22 sau 3 vong 7 tab, longtask
  // toi 3,3s (CPU throttle 4x) — dung lag may that du dot 1 da bo blur.
  const shellActive: WindowsShellActive =
    pathname.includes("sales")
      ? "banhang"
      : pathname.includes("orders")
        ? "donhang"
        : pathname.includes("cashbook") || pathname.includes("transactions")
          ? "soquy"
          : pathname.includes("inventory")
            ? "kho"
            : pathname.includes("customers")
              ? "khach"
              : pathname.includes("repairs")
                ? "suachua"
                : pathname.includes("backup")
                  ? "saoluu"
                  : pathname.includes("accounts")
                    ? "taikhoan"
                    : pathname.includes("settings")
                      ? "caidat"
                      : pathname.includes("system")
                        ? "hethong"
                        : "dashboard";
  // Panel Khach/Sao luu/Tai khoan tren dien thoai truoc day la man stack:
  // khong thanh nav duoi, Sao luu/Tai khoan khong header/ky Android.
  // Giu nguyen hinh Android sau khi dua vao (tabs).
  const panelNoChrome =
    pathname.includes("backup") || pathname.includes("accounts") || pathname.includes("settings");
  const panelRoute = panelNoChrome || (pathname.includes("customers") && width >= 700) || pathname.includes("system");
  const hideAdminTab = roleLoaded && !isAdmin;
  const windowsAdmin = Platform.OS === "web" && width >= 700 && roleLoaded && isAdmin;
  // SALES màn rộng (checker 15/12): bar đáy full-width + khối vàng active
  // 476px chồng cảm giác lên Bán nhanh. Giữ quyền 3 tab SALES nhưng thu
  // thành pill kính giữa màn, nằm trong flow (không absolute) nên không
  // chồng catalog/cart, active chỉ tint vàng như nav Android.
  const windowsSales = Platform.OS === "web" && width >= 700 && roleLoaded && !isAdmin;
  const isPhone = useIsPhoneFrame();
  // Liquid Glass toàn app Android (anh ra lệnh 23:05 14/12): nav pill
  // nổi lens vàng MỌI tab điện thoại; Windows rộng giữ sidebar Coban.
  const liquid = isPhone && !windowsAdmin;
  const navSide = width <= 380 ? 10 : 14;
  const tabBarStyle = windowsAdmin || windowsSales || panelRoute
    ? { ...baseTabBarStyle, display: "none" as const }
    : windowsSales
      ? {
          alignSelf: "center" as const,
          width: Math.min(520, width - 32),
          marginBottom: 12,
          paddingTop: 5,
          paddingBottom: 5,
          height: 60,
          borderRadius: 999,
          backgroundColor: "rgba(47,55,66,0.92)",
          borderTopWidth: 1,
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.34)",
          shadowColor: "#000000",
          shadowOffset: { width: 0, height: 14 },
          shadowOpacity: 0.34,
          shadowRadius: 24,
          elevation: 12,
        }
      : liquid
      ? {
          position: "absolute" as const,
          left: navSide,
          right: navSide,
          bottom: insets.bottom + FLOATING_NAV_BOTTOM_GAP,
          paddingTop: 7,
          paddingBottom: 7,
          paddingHorizontal: 7,
          height: FLOATING_NAV_HEIGHT,
          borderRadius: 28,
          // Demo lens dac indigo nam GIUA nen pill va icon/chu: nen pill
          // ve rieng duoi lens, tab bar trong suot tren cung de icon trang
          // active hien tren lens (lens trong mo vang cu khong can lop).
          backgroundColor: "transparent",
          borderTopWidth: 0,
          borderWidth: 0,
          zIndex: 3,
          // Kinh trong suot 17/12: elevation 0 moi nen mo Android
          // (elevation tren nen trong suot = dai trang/ghost). Xep
          // lop theo thu tu ve pill < lens < tabBar, khong can
          // elevation de de len nhau.
          shadowColor: "rgba(0,0,0,0)",
          shadowOpacity: 0,
          shadowRadius: 0,
          elevation: 0,
        }
      : baseTabBarStyle;

  const navKeys = hideAdminTab ? ["sales", "repairs", "transactions"] : ["index", "sales", "repairs", "transactions", "inventory"];
  const navKey = pathname.includes("sales") ? "sales" : pathname.includes("repairs") ? "repairs" : pathname.includes("transactions") || pathname.includes("orders") || pathname.includes("cashbook") || pathname.includes("customers") ? "transactions" : pathname.includes("inventory") ? "inventory" : "index";
  const navIndex = Math.max(0, navKeys.indexOf(navKey));
  const navLensWidth = Math.max(0, (width - navSide * 2 - 14) / navKeys.length);
  const navLensX = useRef(new Animated.Value(0)).current;
  const reducedMotion = useThemeContextOptional()?.reducedMotion ?? false;
  // Badge phieu nav demo (vong 2): so phieu can xu ly that (nhan may/
  // kiem tra/dang sua/cho linh kien/xong cho lay), an khi 0. Da tra/
  // huy khong dem. SALES cung thay (tab Sua chua cua SALES).
  const { dataset } = useStoreData();
  const repairBadgeCount = useMemo(
    () =>
      (dataset?.tickets ?? []).filter((t) =>
        ["nhan_may", "dang_kiem_tra", "dang_sua", "cho_linh_kien", "sua_xong"].includes(t.status),
      ).length,
    [dataset],
  );
  // Fix lag 18/12: lens nav lạc quan — chạm tab là lens trượt ngay
  // (transform native), không chờ navigator commit + render màn mới
  // (probe throttle 4x: lens đứng 188-405ms). Panel vẫn hiện ngay như
  // ghost fix 1626, chỉ lens đi trước. Pending tự xóa khi pathname
  // bắt kịp; timeout dự phòng 2000ms (V1 vòng 2: 700ms có thể cắt
  // trước commit màn đích render chậm làm lens bật ngược — Kho longtask
  // 267ms throttle 4x trên clone, data thật chậm hơn) chỉ để gỡ lens
  // khi chạm tab bị hủy (pressIn không thành press).
  const [pendingNav, setPendingNav] = useState<number | null>(null);
  useEffect(() => {
    if (pendingNav !== null && pendingNav === navIndex) setPendingNav(null);
  }, [pendingNav, navIndex]);
  useEffect(() => {
    if (pendingNav === null) return;
    const t = setTimeout(() => setPendingNav(null), 2000);
    return () => clearTimeout(t);
  }, [pendingNav]);
  const effectiveNavIndex = pendingNav ?? navIndex;
  const navButton = (key: string) => (props: any) => (
    <HapticTab
      {...props}
      onPressIn={(e: any) => {
        const i = navKeys.indexOf(key);
        if (i >= 0) setPendingNav(i);
        props.onPressIn?.(e);
      }}
    />
  );
  useEffect(() => {
    if (reducedMotion) { navLensX.setValue(effectiveNavIndex * navLensWidth); return; }
    // Demo navlens: transform .5s cubic-bezier(.22,1.25,.36,1).
    const anim = Animated.timing(navLensX, {
      toValue: effectiveNavIndex * navLensWidth,
      duration: DEMO_MOTION.navLensMs,
      easing: Easing.bezier(...DEMO_MOTION.easeLens),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [effectiveNavIndex, navLensWidth, navLensX, reducedMotion]);
  // Chuyen tab (video 1408 18/12: hoi giat, man cu chong man moi):
  // panel dung san opacity 1 hien NGAY nhu demo (.panel.active), khong
  // truot wrapper. Truot +-26px boc toan bo Tabs cu gay 3 loi: effect
  // chay sau paint nen man moi hien o 0 roi nhay sang +-26 truot ve
  // (ghost/nhay), tab bar trong Tabs bi keo lech khoi pill/lens dung
  // yen, cay kinh alpha tren aurora raster lai moi frame -> rot frame.
  // Chi lens nav truot transform native. Windows Lumelle khong doi.
  return (
      <WindowsShell
        active={shellActive}
        showPeriod={
          !pathname.includes("sales") && !pathname.includes("settings") && !pathname.includes("system")
        }
      >
      <View style={{ flex: 1, minHeight: 0, backgroundColor: liquid ? "transparent" : undefined }}>
      {panelNoChrome ? null : <AndroidHeader />}
      {/* Bán nhanh/POS không dùng kỳ dữ liệu: ẩn thẻ kỳ ở màn hẹp để catalog
          có thêm chiều cao như demo; state kỳ vẫn giữ trong store cho các màn khác. */}
      {/* N2: bo thanh ky toan cuc; seg ky gon trong Tong quan nhu demo. */}
      {liquid ? <ScrollEdgeFade edge="top" /> : null}
      {liquid && !panelRoute ? (
        <>
          <View
            pointerEvents="none"
            testID="glass-nav-pill"
            style={{
              position: "absolute",
              left: navSide,
              right: navSide,
              bottom: insets.bottom + FLOATING_NAV_BOTTOM_GAP,
              height: FLOATING_NAV_HEIGHT,
              maxHeight: FLOATING_NAV_HEIGHT,
              borderRadius: 28,
              // Kinh trong hon 18/12: nav kinh trang .035 vien .36
              // bo28, aurora xuyen qua. Elevation 0: nen mo +
              // elevation = khoi trang chu nhat trong pill (anh 1812).
              backgroundColor: "rgba(255,255,255,0.035)",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.36)",
              shadowColor: "#000000",
              shadowOffset: { width: 0, height: 14 },
              shadowOpacity: 0.45,
              shadowRadius: 34,
              elevation: 0,
            }}
          />
          <Animated.View
            pointerEvents="none"
            testID="glass-nav-lens"
            style={{
              position: "absolute",
              left: navSide + 7,
              bottom: insets.bottom + FLOATING_NAV_BOTTOM_GAP + 7,
              width: navLensWidth,
              height: 58,
              maxHeight: 58,
              overflow: "hidden",
              borderRadius: 22,
              // Glass Lens 18/12: lens vang chanh alpha .22 vien
              // #eef6a0 .65 bo22 truot transform spring .3s, chu
              // active #f2f8b8 (Name Pill). Elevation 0 nen mo.
              backgroundColor: "rgba(217,230,74,0.22)",
              borderWidth: 1,
              borderColor: "rgba(238,246,160,0.65)",
              elevation: 0,
              shadowColor: "#000000",
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.25,
              shadowRadius: 12,
              transform: [{ translateX: navLensX }],
            }}
          />
          <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: floatingNavTopOffset(insets.bottom) }}>
            <ScrollEdgeFade edge="bottom" />
          </View>
        </>
      ) : null}
      <View
        testID="screen-enter"
        style={{
          flex: 1, minHeight: 0,
          // Kinh trong suot 17/12: wrapper trong suot de aurora
          // xuyen qua the kinh; panel dung san hien ngay opacity 1.
          backgroundColor: "transparent",
        }}
      >
      <Tabs
        // Panel phu (He thong -> Sao luu/Tai khoan/Doi chieu, Khach...) back
        // ve panel truoc nhu stack cu; mac dinh firstRoute nhay thang
        // Dashboard bo qua He thong (do that probe Android 390 dot 2b).
        backBehavior="history"
        // Ghost trang vong 2: bottom-tabs mac dinh detachInactiveScreens
        // =true tren Android — man cu detach/man moi attach o 2
        // transaction Fabric rieng, hierarchy moi re-raster nen co frame
        // trong "trang trang" du opacity da 1 (web swap DOM nguyen tu
        // nen probe khong thay). Native giu panel dung san gan san nhu
        // demo (.panel visibility:hidden), chuyen tab chi doi display.
        // Web giu mac dinh cu (Windows khong doi hanh vi).
        detachInactiveScreens={Platform.OS === "web"}
        screenOptions={{
        tabBarActiveTintColor: liquid ? "#f2f8b8" : windowsSales ? "#FACC15" : colors.primary,
        // Demo Android 14/12: tab đang chọn nền xanh nhạt bo tròn.
        tabBarActiveBackgroundColor: liquid || windowsSales ? "transparent" : colors.selectedBg,
        tabBarItemStyle: { borderRadius: liquid ? 22 : windowsSales ? 999 : 12, marginHorizontal: liquid || windowsSales ? 0 : 2 },
        tabBarInactiveTintColor: liquid ? "#c3d0e2" : windowsSales ? "rgba(255,255,255,0.72)" : colors.muted,
        headerShown: false,
        // lazy: false — nạp sẵn cả 5 tab ngay khi vào app. Mặc định lazy
        // (chỉ mount tab khi bấm lần đầu) khiến lần bấm đầu phải tải chunk
        // JS của tab đó, trong lúc đó navigator không render gì nên màn
        // hình chính trắng xóa hoàn toàn (~1s trên máy anh, VC10.1).
        // Chunk các tab nhỏ (sales 26KB / orders 23KB / repairs 60KB) nên
        // nạp sẵn ở lúc đăng nhập là rẻ hơn lóe trắng mỗi lần đổi tab.
        lazy: false,
        // freezeOnBlur:true truoc day la option chet (bottom-tabs ban nay
        // hardcode freezeOnBlur:false trong MaybeScreen) — ghi ro false
        // de ban sau khong freeze/unfreeze gay frame trang. Panel dung
        // san + khong detach o tren moi la co che chong ghost native.
        freezeOnBlur: false,
        // Kinh trong suot 17/12: scene trong suot moi nen tang de
        // aurora xuyen qua the kinh. Man khong active an that native
        // (Screen fallback display:none khi khong detach) + web
        // [inert] an, nen khong chong hinh/ghost.
        sceneStyle: { backgroundColor: "transparent" },
        tabBarButton: HapticTab,
        // Name Pill demo: nhan active weight 850, inactive 700 (chi phone).
        tabBarLabel: liquid
          ? ({ focused, color, children }: any) => (
              <Text style={{ fontSize: 10, lineHeight: 12, marginTop: 1, color, fontWeight: focused ? "850" : "700" } as any}>
                {children}
              </Text>
            )
          : undefined,
        tabBarLabelStyle: {
          fontSize: liquid ? 10 : windowsSales ? 10.5 : 11,
          // lineHeight tường minh: thiếu nó nhãn nav pill bị cắt dọc
          // (đo thật h=8px, soi mắt chỉ thấy chấm dưới icon 15/12).
          lineHeight: liquid ? 12 : windowsSales ? 13 : 14,
          fontWeight: "700",
          marginTop: 1,
        },
        tabBarStyle,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          // SALES: href:null an tab — khong duoc kem tabBarButton
          // (React Navigation nem loi, SALES trang man).
          ...(hideAdminTab ? {} : { tabBarButton: navButton("index") }),
          href: hideAdminTab ? null : undefined,
          title: "Tổng quan",
          tabBarIcon: ({ color }) => liquid ? <AndroidNavIcon name="home" color={color as string} /> : <IconSymbol size={21} name="house.fill" color={color} />,
          tabBarStyle,
        }}
      />
      <Tabs.Screen
        name="sales"
        options={{
          tabBarButton: navButton("sales"),
          title: "Bán nhanh",
          // Demo 5.0 icon tia sét; icon-symbol chưa có bolt (ngoài phạm vi file này) nên giữ cart.fill.
          tabBarIcon: ({ color }) => liquid ? <AndroidNavIcon name="bolt" color={color as string} /> : <IconSymbol size={21} name="bolt.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="repairs"
        options={{
          tabBarButton: navButton("repairs"),
          title: "Sửa chữa",
          tabBarBadge: liquid && repairBadgeCount > 0 ? repairBadgeCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: "#fb7185",
            color: "#ffffff",
            fontSize: 10,
            fontWeight: "850",
            minWidth: 16,
            height: 16,
            lineHeight: 16,
            borderRadius: 999,
          } as any,
          tabBarIcon: ({ color }) => liquid ? <AndroidNavIcon name="repair" color={color as string} /> : <IconSymbol size={21} name="wrench.and.screwdriver.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="transactions"
        options={{
          tabBarButton: navButton("transactions"),
          title: "Giao dịch",
          tabBarIcon: ({ color }) => liquid ? <AndroidNavIcon name="swap" color={color as string} /> : <IconSymbol size={21} name="doc.text.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="inventory"
        options={{
          tabBarButton: navButton("inventory"),
          // Demo Android 14/12: bottom nav ADMIN 5 tab thêm Kho hàng.
          // SALES ẩn nút + xẹp wrapper (như orders/cashbook); AdminOnlyGate
          // trong inventory.tsx chặn cả đường route trực tiếp.
          ...(hideAdminTab
            ? { tabBarButton: () => null, tabBarItemStyle: { display: "none" as const } }
            : {}),
          title: "Kho hàng",
          tabBarIcon: ({ color }) => liquid ? <AndroidNavIcon name="box" color={color as string} /> : <IconSymbol size={21} name="shippingbox.fill" color={color} />,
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
          // "/(tabs)/orders" lẫn "/(tabs)/orders"). tabBarButton () => null chỉ ẩn
          // nút, route vẫn là tab thường nên push đi đúng.
          // NHƯNG tabBarButton null chỉ gỡ nút, wrapper flex:1 của route vẫn
          // còn -> 2 tab ẩn chiếm 2/6 chiều rộng (probe 12/12: 4 tab chỉ
          // chiếm 2/3, 1/3 phải trống; nhãn Tổng quan/Bán nhanh bị cắt ở
          // 390px). tabBarItemStyle display:none xẹp luôn wrapper đó.
          tabBarButton: () => null,
          tabBarItemStyle: { display: "none" },
          title: "Đơn hàng",
          tabBarIcon: ({ color }) => <IconSymbol size={21} name="doc.text.fill" color={color} />,
        }}
      />
      {/* Panel Windows 16/12: an khoi tab bar nhu orders/cashbook, lazy
          mount lan dau bam roi giu nguyen (panel active nhu demo, khong
          remount moi lan chuyen tab). Quyen: accounts AdminOnlyGate trong
          man, backup tu an khoi ADMIN theo isAdmin nhu cu. */}
      <Tabs.Screen
        name="customers"
        options={{
          tabBarButton: () => null,
          tabBarItemStyle: { display: "none" },
          lazy: true,
          title: "Khách & Công nợ",
          tabBarIcon: ({ color }) => <IconSymbol size={21} name="person.2.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="backup"
        options={{
          tabBarButton: () => null,
          tabBarItemStyle: { display: "none" },
          lazy: true,
          title: "Sao lưu",
          tabBarIcon: ({ color }) => <IconSymbol size={21} name="externaldrive.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="accounts"
        options={{
          tabBarButton: () => null,
          tabBarItemStyle: { display: "none" },
          lazy: true,
          title: "Tài khoản",
          tabBarIcon: ({ color }) => <IconSymbol size={21} name="gearshape.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          tabBarButton: () => null,
          tabBarItemStyle: { display: "none" },
          lazy: true,
          title: "Đối chiếu số liệu",
          tabBarIcon: ({ color }) => <IconSymbol size={21} name="gearshape.fill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="system"
        options={{
          tabBarButton: () => null,
          tabBarItemStyle: { display: "none" },
          lazy: true,
          title: "Hệ thống",
          tabBarIcon: ({ color }) => <IconSymbol size={21} name="gearshape.fill" color={color} />,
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
          tabBarIcon: ({ color }) => <IconSymbol size={21} name="banknote.fill" color={color} />,
        }}
      />
    </Tabs>
      </View>
      </View>
      </WindowsShell>
  );
}
