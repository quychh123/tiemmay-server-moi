import React, { createContext, useCallback, useContext, useState } from "react";
import { useIsAdmin } from "@/hooks/use-is-admin";

// Chế độ quầy (đợt v2.0, Q1/H1): nút chỉ ADMIN thấy, chỉ để GIẤU vốn/lãi
// trên giao diện — KHÔNG đổi role, KHÔNG đổi dữ liệu, KHÔNG gọi server.
// State hiển thị cục bộ, sống trong CounterModeProvider ở gốc (app/_layout) nên
// 1 lần bấm áp cho toàn app. SALES không bao giờ thấy nút (toggle trả null)
// và cũng không bao giờ thấy vốn/lãi (showCost đã false sẵn vì isAdmin false).
const CounterModeContext = createContext<{
  counterMode: boolean;
  setCounterMode: (v: boolean) => void;
  toggleCounterMode: () => void;
}>({
  counterMode: false,
  setCounterMode: () => {},
  toggleCounterMode: () => {},
});

export function CounterModeProvider({ children }: { children: React.ReactNode }) {
  const [counterMode, setCounterMode] = useState(false);
  const toggleCounterMode = useCallback(() => setCounterMode((v) => !v), []);
  return (
    <CounterModeContext.Provider value={{ counterMode, setCounterMode, toggleCounterMode }}>
      {children}
    </CounterModeContext.Provider>
  );
}

export function useCounterMode() {
  return useContext(CounterModeContext);
}

/**
 * Có hiện vốn/lãi không: chỉ khi là ADMIN và không ở chế độ quầy.
 * Màn nào hiện vốn/lãi thì gate bằng hook này thay cho `isAdmin` trực tiếp.
 * Không có provider bọc ngoài (test render lẻ) thì mặc định counterMode =
 * false nên hành vi giống hệt `isAdmin` cũ.
 */
export function useShowCost(): boolean {
  const { isAdmin } = useIsAdmin();
  const { counterMode } = useCounterMode();
  return isAdmin && !counterMode;
}
