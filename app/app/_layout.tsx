import "@/global.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-reanimated";
import { Platform, ActivityIndicator, useWindowDimensions, View } from "react-native";
import "@/lib/_core/nativewind-pressable";
import { ThemeProvider } from "@/lib/theme-provider";
import {
  SafeAreaFrameContext,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  initialWindowMetrics,
} from "react-native-safe-area-context";
import type { EdgeInsets, Metrics, Rect } from "react-native-safe-area-context";

import { trpc, createTRPCClient } from "@/lib/trpc";
import {
  ServerSelectContext,
  loadSelectedServer,
  saveSelectedServer,
  type ServerId,
  type ServerSelectContextValue,
} from "@/lib/server-select";
import { StoreProvider } from "@/lib/store-provider";
import { initManusRuntime, subscribeSafeAreaInsets } from "@/lib/_core/manus-runtime";
import { InternalAuthGate } from "@/components/internal-auth-gate";
import { CounterModeProvider } from "@/lib/counter-mode";
import { useThemeContextOptional } from "@/lib/theme-context";

const DEFAULT_WEB_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const DEFAULT_WEB_FRAME: Rect = { x: 0, y: 0, width: 0, height: 0 };

export const unstable_settings = {
  anchor: "(tabs)",
};


function NavigationThemeBridge({ phoneNav, hydrated }: { phoneNav: boolean; hydrated: boolean }) {
  const theme = useThemeContextOptional();
  const colors = theme?.colors;
  const winLight = theme?.winTheme === "light";
  const navTheme = phoneNav
    ? { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: "transparent", card: "rgba(255,255,255,0.76)", text: "#172033", border: "rgba(100,116,139,0.18)", primary: "#3157d5" } }
    : hydrated && colors
      ? { ...(winLight ? DefaultTheme : DarkTheme), colors: { ...(winLight ? DefaultTheme.colors : DarkTheme.colors), background: "transparent", card: colors.modalSurface, text: colors.foreground, border: colors.border, primary: colors.primary } }
      : DefaultTheme;
  return (
    <NavigationThemeProvider value={navTheme}>
      {/* Kinh trong suot 17/12: moi lop navigator trong suot de
          aurora ThemeProvider xuyen qua (nen dac #f7f9fc cu che het
          aurora tren may that). Man khong active an that (display
          none) nen khong chong hinh; frame gap chi con nen su+aurora
          cua ThemeProvider, khong trang thuan. */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="oauth/callback" />
      </Stack>
    </NavigationThemeProvider>
  );
}

export default function RootLayout() {
  const { width: winWidth } = useWindowDimensions();
  // Liquid Glass toàn app Android/màn hẹp: theme điều hướng trong suốt
  // để backdrop tối mờ hiện xuyên scene (mặc định rgb(242,242,242) che
  // kính thành thẻ trắng — soi mắt probe 14/12). Windows rộng Coban.
  // Hydration web (checker V2): render đầu xác định, sau mount mới theo width.
  const [hydrated, setHydrated] = useState(Platform.OS !== "web");
  useEffect(() => { setHydrated(true); }, []);
  const liquidNav = Platform.OS !== "web" || hydrated; // Vitrea Windows rộng kính tối 15/12
  // Demo trang cao cap 16/12: phone nav theme trang/muc/indigo; Windows
  // rong giu nguyen DarkTheme Vitrea tung mau.
  const phoneNav = Platform.OS !== "web" || (hydrated && winWidth < 700);
  const initialInsets = initialWindowMetrics?.insets ?? DEFAULT_WEB_INSETS;
  const initialFrame = initialWindowMetrics?.frame ?? DEFAULT_WEB_FRAME;

  const [insets, setInsets] = useState<EdgeInsets>(initialInsets);
  const [frame, setFrame] = useState<Rect>(initialFrame);

  // Chọn máy chủ (11/12, đợt chon-may-chu-demo-1112): nạp lựa chọn đã lưu
  // TRƯỚC khi tạo tRPC client — boot gate hiện spinner tới khi nạp xong,
  // rồi mới tạo client + render cửa, để không gọi API nhầm máy chủ.
  const [selectedServer, setSelectedServerState] = useState<ServerId>("real");
  const [serverReady, setServerReady] = useState(false);

  useEffect(() => {
    let alive = true;
    loadSelectedServer()
      .then((id) => {
        if (!alive) return;
        setSelectedServerState(id);
        setServerReady(true);
      })
      .catch(() => {
        // Không đọc được storage -> mặc định máy chủ thật, vẫn mở app.
        if (alive) setServerReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Đổi máy chủ: lưu lựa chọn -> state đổi -> client + QueryClient tạo
  // lại theo lựa chọn mới (useMemo bên dưới) VÀ <InternalAuthGate> remount
  // theo key={selectedServer} (ticket 04, probe-01 NO-GO): chỉ tạo lại
  // client là KHÔNG đủ — observer useQuery đã mount không phát lại
  // request khi QueryClientProvider đổi client, nên status.data giữ
  // nguyên của máy chủ cũ và effect [status.data] không suy lại mode.
  // Remount gate -> observer mount mới trên client mới -> setupStatus
  // phát lại tới máy chủ mới -> effect suy lại mode. Remount reset state
  // nội bộ của gate (form/mode/user) — ĐÚNG với đổi máy chủ vì phiên là
  // theo từng máy chủ; selector chỉ hiện trên màn chưa đăng nhập nên
  // không mất trạng thái trong app. Lưu thất bại (N2): setter reject
  // trước khi set state -> key không đổi -> không remount.
  // Cửa (ticket 03) gọi qua context này.
  const setSelectedServer = useCallback(async (serverId: ServerId) => {
    const next = await saveSelectedServer(serverId);
    setSelectedServerState(next);
    return next;
  }, []);

  const serverSelectValue = useMemo<ServerSelectContextValue>(
    () => ({ selectedServer, serverReady, setSelectedServer }),
    [selectedServer, serverReady, setSelectedServer],
  );

  // Initialize Manus runtime for cookie injection from parent container
  useEffect(() => {
    initManusRuntime();
  }, []);

  const handleSafeAreaUpdate = useCallback((metrics: Metrics) => {
    setInsets(metrics.insets);
    setFrame(metrics.frame);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const unsubscribe = subscribeSafeAreaInsets(handleSafeAreaUpdate);
    return () => unsubscribe();
  }, [handleSafeAreaUpdate]);

  // Create clients per selected server and recreate them when it changes —
  // a new QueryClient means a fresh cache, so no data leaks across servers.
  const queryClient = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Disable automatic refetching on window focus for mobile
            refetchOnWindowFocus: false,
            // Retry failed requests once
            retry: 1,
          },
        },
      }),
    [selectedServer],
  );
  const trpcClient = useMemo(() => createTRPCClient(selectedServer), [selectedServer]);

  // Ensure minimum 8px padding for top and bottom on mobile
  const providerInitialMetrics = useMemo(() => {
    const metrics = initialWindowMetrics ?? { insets: initialInsets, frame: initialFrame };
    return {
      ...metrics,
      insets: {
        ...metrics.insets,
        top: Math.max(metrics.insets.top, 16),
        bottom: Math.max(metrics.insets.bottom, 12),
      },
    };
  }, [initialInsets, initialFrame]);

  const content = (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ServerSelectContext.Provider value={serverSelectValue}>
      <trpc.Provider client={trpcClient} queryClient={queryClient}>
        <QueryClientProvider client={queryClient}>
          <StoreProvider>
            <CounterModeProvider>
            <InternalAuthGate key={selectedServer}>
              <NavigationThemeBridge phoneNav={phoneNav} hydrated={hydrated} />
            </InternalAuthGate>
            </CounterModeProvider>
            {/* Nen su trang demo: icon thanh trang thai luon toi tren
                native, khong theo che do sang/toi cua may (auto co the
                ra icon trang tren nen su). Web giu auto nhu cu. */}
            <StatusBar style={Platform.OS === "web" ? "auto" : "dark"} />
          </StoreProvider>
        </QueryClientProvider>
      </trpc.Provider>
      </ServerSelectContext.Provider>
    </GestureHandlerRootView>
  );

  const shouldOverrideSafeArea = Platform.OS === "web";

  // Boot gate: chưa nạp xong lựa chọn máy chủ thì chỉ hiện spinner,
  // chưa tạo client, chưa render cửa (không gọi API nhầm máy chủ).
  if (!serverReady) {
    return (
      <ThemeProvider>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" />
        </View>
      </ThemeProvider>
    );
  }

  if (shouldOverrideSafeArea) {
    return (
      <ThemeProvider>
        <SafeAreaProvider initialMetrics={providerInitialMetrics}>
          <SafeAreaFrameContext.Provider value={frame}>
            <SafeAreaInsetsContext.Provider value={insets}>
              {content}
            </SafeAreaInsetsContext.Provider>
          </SafeAreaFrameContext.Provider>
        </SafeAreaProvider>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <SafeAreaProvider initialMetrics={providerInitialMetrics}>{content}</SafeAreaProvider>
    </ThemeProvider>
  );
}
