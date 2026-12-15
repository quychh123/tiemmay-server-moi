import { useEffect, useState } from "react";
import { useWindowDimensions } from "react-native";

/**
 * Web: màn hẹp < 700 = Liquid Glass toàn app (scheme dark, anh ra lệnh
 * 23:05 14/12/2026); Windows màn rộng Vitrea kính tối (dark, anh chốt 15/12).
 * Hydration (checker V2): render đầu xác định "light" khớp HTML tĩnh
 * (server width=0), sau mount mới theo width thật -> hết React #418.
 */
export function useColorScheme() {
  const { width } = useWindowDimensions();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  return hydrated ? "dark" : "light";
}
