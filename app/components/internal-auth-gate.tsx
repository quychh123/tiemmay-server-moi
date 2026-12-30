import { createContext, useContext, useEffect, useRef, useState } from "react";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { OBSIDIAN } from "@/lib/obsidian";
import { ActivityIndicator, AppState, Platform, ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { trpc } from "@/lib/trpc";
import { getServerBaseUrl, getServerEntries, pingApiHealth, useServerSelect, type ServerId } from "@/lib/server-select";
import { clearDatasetCache, datasetCacheKey, datasetCacheStorage, purgeDatasetCachesExcept } from "@/lib/dataset-cache";
import { useStoreData } from "@/lib/store-provider";
import * as Auth from "@/lib/_core/auth";
import { useColors } from "@/hooks/use-colors";
import {
  classifyPinError,
  pinAfterFail,
  pinLockRemainingMs,
  PIN_SERVER_ERROR_MESSAGE,
  PIN_WRONG_MESSAGE,
  removeSavedAccount,
  removeSavedToken,
  setSavedToken,
  shouldLockOnReturn,
  upsertSavedAccount,
  type SavedAccount,
} from "@/lib/account-switch";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import { AutoUpdateBanner } from "@/components/auto-update-banner";
import { V45, V45_PRIMARY_GRADIENT, v45Card, v45Input } from "@/components/v45-ui";

// Màn đăng nhập/PIN/đổi tài khoản: phone Taper, Windows V45 tối —
// lấy từ token theme (SchemeColors.light) để không lệch với theme app;
// trước đây hardcode tối mẫu 2 — trước nữa hardcode sáng nên màn đăng
// nhập sáng trong khi app đã tối
// (cùng họ lỗi tab không đồng đều, video 19:01 12/12).


const Field = (p: any) => { const colors = useColors(); const { width } = useWindowDimensions(); const isPhone = !(Platform.OS === "web" && width >= 700); const [focused, setFocused] = useState(false); return <TextInput {...p} onFocus={(e: any) => { setFocused(true); p.onFocus?.(e); }} onBlur={(e: any) => { setFocused(false); p.onBlur?.(e); }} placeholderTextColor={isPhone ? "#8A919C" : V45.muted2} style={[isPhone ? { borderWidth: 1, borderColor: focused ? "rgba(10,122,255,0.55)" : OBSIDIAN.inputRim, borderRadius: 14, paddingHorizontal: 12, height: 50, padding: 12, marginTop: 8, backgroundColor: OBSIDIAN.inputBg, color: colors.foreground, fontSize: 15, fontWeight: "500" } : { ...v45Input(focused), marginTop: 8, height: 42, color: V45.text, fontSize: 13.5 }, p.style]} />; };

// Đăng nhập CHỈ qua auth nội bộ của máy chủ mới (tRPC auth.login / auth.setup).
// Đường đăng nhập legacy qua máy chủ cũ đã cắt hẳn (07/12): nó fetch thẳng
// /api/login của máy chủ cũ từ trình duyệt, máy chủ cũ không trả header CORS
// nên trình duyệt chặn và app hiện "Failed to fetch".
//
// ĐỔI TÀI KHOẢN + KHÓA PIN (08/12, đợt VC17 — y app cũ, PIN kiểm tra qua
// server, không lưu PIN trên máy):
// - Thanh trên cùng có nút "Đổi tài khoản" (hiện với MỌI tài khoản, kể cả
//   SALES): bấm -> màn switcher liệt kê tài khoản đã đăng nhập trên máy
//   này -> bấm tài khoản khác -> nhập PIN của tài khoản đó -> đổi.
//   Đổi bằng auth.switchByPin (PIN kiểm tra qua server, đúng thì cấp
//   token mới); không nhập lại mật khẩu; token mỗi tài khoản giữ riêng
//   trong map (lib/_core/auth) và KHÔNG BAO GIỜ kích hoạt trực tiếp.
// - Đóng hẳn app / reload -> về màn PIN: cờ `locked` chỉ trong bộ nhớ,
//   mặc định true mỗi lần gate mount có phiên hợp lệ (y app cũ: cờ
//   `unlocked` trong bộ nhớ mất khi đóng app). Chạy nền quá 5 phút rồi
//   quay lại cũng khóa lại (app cũ không có ngưỡng nền — ngưỡng 5 phút
//   là quyết định mới của đợt này). Trong lúc khóa: KHÔNG render màn
//   trong, KHÔNG nạp dữ liệu; token vẫn giữ nên mở khóa xong không cần
//   nhập lại username/mật khẩu. Sai PIN 5 lần -> khóa 30 giây (y app cũ).
export type AuthGateMode = "login" | "setup" | "migrate";

// Dọn sót cũ Android 14/12: thanh tài khoản trên cùng bỏ khỏi màn điện
// thoại (chồng header demo) — Đổi tài khoản/Đăng xuất chuyển vào pane
// Hệ thống qua context này. Windows màn rộng giữ thanh cũ như trước.
export type AuthSessionActions = {
  user: { displayName: string; username: string; role: string } | null;
  switchAccount: () => void;
  logout: () => void;
};
const AuthSessionContext = createContext<AuthSessionActions>({
  user: null,
  switchAccount: () => {},
  logout: () => {},
});
export function useAuthSession(): AuthSessionActions {
  return useContext(AuthSessionContext);
}
export type AuthSetupStatus = { configured: boolean; unavailable: boolean };

// 11/12 (tao-tk-demo-1112): quyết định mode từ setupStatus — CẢ 2 CHIỀU.
// Code cũ chỉ chuyển 1 chiều sang setup nên mode kẹt ở setup khi máy chủ
// Render ngủ lúc mở app (setupStatus lỗi -> configured:false +
// unavailable:true), rồi không về login khi status thành configured:true.
// - configured:true -> login (kể cả khi mode đang kẹt ở setup).
// - Chỉ sang setup khi query THÀNH CÔNG và configured:false (máy chủ mới
//   0 tài khoản).
// - unavailable:true (lỗi nhất thời) -> Ở LẠI mode hiện tại + giữ banner
//   vàng, không nhảy sang setup vì 1 lỗi nhất thời.
// - mode "migrate" được giữ nguyên: đang chuyển tài khoản cũ thì 1 lần
//   refetch (configured:true) không đá người dùng khỏi form giữa chừng.
export function nextAuthGateMode(current: AuthGateMode, status: AuthSetupStatus | undefined): AuthGateMode {
  if (!status) return current;
  if (current === "migrate") return current;
  if (status.configured) return "login";
  if (status.unavailable) return current;
  return "setup";
}

// 11/12 (ticket 03, chon-may-chu-demo-1112): chọn máy chủ trên cửa chưa
// đăng nhập + trạng thái lỗi query setupStatus.
//
// - Selector chỉ hiện trên màn chưa đăng nhập (login/setup/migrate) —
//   không hiện trên màn PIN / màn đổi tài khoản / bên trong app (các
//   return sớm phía dưới không render nó).
// - Đổi máy chủ: lưu lựa chọn (qua setter của layout — layout tạo lại
//   client + QueryClient VÀ remount gate bằng key={selectedServer},
//   ticket 04: chỉ tạo lại client thì observer đã mount không phát lại
//   request) + reset form + lỗi cũ. Đổi qua lại nhiều lần không kẹt vì
//   mode suy lại cả 2 chiều.
// - LƯU Ý N2 (checker-02): saveSelectedServer() có thể reject nếu storage
//   lỗi — handler PHẢI bắt reject: ở lại máy chủ cũ (layout không đổi
//   state nên client không tạo lại), giữ nguyên form/mode, chỉ báo câu
//   tiếng Việt dưới đây; không để UI rơi vào trạng thái nửa vời (không
//   reset form, không đổi mode), không hiện mã thô.
// - Lỗi query setupStatus (không tới được máy chủ: ngủ, mất mạng,
//   timeout): chỉ hiện khi query đã lỗi hẳn (isError và không còn
//   fetching — tức đã hết retry), KHÔNG đổi mode, KHÔNG hiện chữ lỗi thô
//   (không "Failed to fetch", không mã lỗi, không stack). Nút "Thử lại"
//   gọi status.refetch(). Banner vàng sẵn có khi server TRẢ
//   unavailable:true KHÔNG đổi câu chữ (N3, ngoài phạm vi).
export const SERVER_SWITCH_SAVE_ERROR_MESSAGE =
  "Không lưu được lựa chọn máy chủ. Vẫn dùng máy chủ cũ, thử lại sau.";

export function serverUnreachableMessage(serverLabel: string): string {
  return `Không kết nối được ${serverLabel}. Kiểm tra mạng rồi bấm Thử lại.`;
}

export type SetupStatusQueryState = { isError: boolean; isFetching: boolean };

export function shouldShowServerUnreachable(query: SetupStatusQueryState): boolean {
  return query.isError && !query.isFetching;
}

// Mở app nhanh (18/12): gate chỉ chặn quay vòng trong lúc đọc storage
// local (mili giây). setupStatus/meLocal là request mạng (Render free
// ngủ thì 30-60s) — KHÔNG được chặn màn PIN/đăng nhập; PIN/login hiện
// ngay từ token + user info đã lưu, kiểm phiên chạy nền.
export function shouldBlockBoot(readyLocal: boolean, _statusLoading: boolean): boolean {
  return !readyLocal;
}

// Kết quả kiểm phiên nền (meLocal): server trả user = hợp lệ; trả null
// (không lỗi) = token hết hạn thật, xóa phiên; lỗi mạng/timeout = giữ
// nguyên phiên local + màn PIN (code cũ xóa token khi mạng lỗi, bắt
// đăng nhập lại mỗi lần server ngủ — sai).
export type MeLocalOutcome = "valid" | "invalid" | "keep-local";
export function resolveMeLocalOutcome(
  data: unknown,
  error: unknown,
): MeLocalOutcome {
  if (error) return "keep-local";
  return data ? "valid" : "invalid";
}

// PIN: lỗi mạng/timeout/5xx/429 khác PIN sai — không đếm fail, không
// khóa 30s, hiện câu kết nối thay vì "PIN không đúng". Luật phân loại
// nằm ở classifyPinError (lib/account-switch, dùng chung + test thuần);
// hàm này giữ tên cũ cho test/caller sẵn có.
export function isPinNetworkError(error: unknown): boolean {
  return classifyPinError(error) === "server";
}

export type ServerSwitchPlan = { mode: AuthGateMode; resetForm: boolean; error: string };

/**
 * Kế hoạch đổi máy chủ, ở tầng hàm thuần (test được không cần render):
 * - Lưu thất bại -> ở lại mode cũ, KHÔNG reset form, chỉ báo câu tiếng
 *   Việt (N2). Handler dùng nhánh này khi setter reject.
 * - Lưu thành công -> reset form + lỗi cũ; mode = mode mà effect sẽ suy
 *   lại khi setupStatus của máy chủ MỚI về (cùng hàm nextAuthGateMode).
 *   Handler KHÔNG set mode từ plan này ngay lúc đổi — status.data lúc đó
 *   vẫn là của máy chủ cũ, mode phải chờ status mới (xem handleServerChange).
 */
export function resolveServerSwitch(
  current: AuthGateMode,
  status: AuthSetupStatus | undefined,
  saveSucceeded: boolean,
): ServerSwitchPlan {
  if (!saveSucceeded) {
    return { mode: current, resetForm: false, error: SERVER_SWITCH_SAVE_ERROR_MESSAGE };
  }
  return { mode: nextAuthGateMode(current, status), resetForm: true, error: "" };
}

export function InternalAuthGate({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width: winWidth } = useWindowDimensions();
  const isWideWeb = Platform.OS === "web" && winWidth >= 700;
  const isPhone = !isWideWeb;
  const { refreshState, clearState, showCachedDataset } = useStoreData();
  // Chọn máy chủ (ticket 03): lựa chọn + setter từ layout (context).
  // Đặt ở đây — trước mọi return sớm — vì là hook.
  const { selectedServer, setSelectedServer } = useServerSelect();
  const [switchingServer, setSwitchingServer] = useState(false);
  const [serverError, setServerError] = useState("");
  const status = trpc.auth.setupStatus.useQuery(undefined);
  const meLocal = trpc.auth.meLocal.useQuery(undefined, { enabled: false, retry: false });
  // Ping health sớm khi mở app (18/12): đánh thức Render free song song
  // với màn PIN/login hiện từ local, không chặn render, không throw.
  useEffect(() => {
    void pingApiHealth(getServerBaseUrl(selectedServer));
  }, [selectedServer]);
  const [user, setUser] = useState<Auth.InternalUser | null>(null);
  const [ready, setReady] = useState(false);
  const login = trpc.auth.login.useMutation();
  const setup = trpc.auth.setup.useMutation();
  const migrate = trpc.auth.migrateLegacy.useMutation();
  const logout = trpc.auth.logout.useMutation();
  const switchByPin = trpc.auth.switchByPin.useMutation();
  const [mode, setMode] = useState<"login" | "setup" | "migrate">("login");
  const [form, setForm] = useState({ username: "", password: "", pin: "" });
  const [sales, setSales] = useState({ username: "", displayName: "Nhân viên bán hàng", password: "", pin: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // Đổi tài khoản + khóa PIN
  const [locked, setLocked] = useState(true);
  const [view, setView] = useState<"app" | "switcher">("app");
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const [pinTarget, setPinTarget] = useState<SavedAccount | null>(null);
  const [pinDigits, setPinDigits] = useState("");
  const [pinError, setPinError] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  // DB/máy chủ lỗi lúc kiểm phiên (30/12): giữ phiên + báo tiếng Việt
  // + nút Thử lại, không xóa token/user local.
  const [sessionCheckError, setSessionCheckError] = useState("");
  const [sessionCheckBusy, setSessionCheckBusy] = useState(false);
  const [pinLockedUntil, setPinLockedUntil] = useState(0);
  const pinBusyRef = useRef(false);
  const pinLockedUntilRef = useRef(0);
  const userRef = useRef<Auth.InternalUser | null>(null);
  userRef.current = user;

  // Mở app nhanh (18/12): đọc token + user info + tài khoản đã lưu từ
  // storage local rồi hiện PIN/login NGAY; meLocal kiểm phiên chạy nền
  // (server ngủ thì PIN vẫn hiện, nhập PIN xong switchByPin tự kiểm).
  // Lỗi mạng khi kiểm nền KHÔNG xóa token (resolveMeLocalOutcome).
  // Kiểm phiên nền dùng chung cho lần mở app + nút Thử lại (30/12):
  // valid -> cập nhật user; invalid (null, không lỗi) -> hết hạn thật,
  // xóa phiên; keep-local (lỗi mạng/DB/máy chủ) -> GIỮ token/user/PIN,
  // hiện báo tiếng Việt + Thử lại, tuyệt đối không xóa phiên oan.
  const runSessionCheck = async (token: string, localUser: Auth.InternalUser | null) => {
    setSessionCheckBusy(true);
    try {
      const result = await meLocal.refetch();
      // Token đã đổi (anh mở khóa/đổi tài khoản trong lúc kiểm nền)
      // thì kết quả của token cũ không được đụng phiên mới.
      if ((await Auth.getLocalSessionToken()) !== token) return;
      const outcome = resolveMeLocalOutcome(result.data, result.error ?? null);
      if (outcome === "valid" && result.data) {
        setSessionCheckError("");
        await Auth.setLocalUserInfo(result.data);
        setUser(result.data);
        if (!localUser) setLocked(true);
        const nextAccounts = upsertSavedAccount(await Auth.getSavedAccounts(), result.data);
        await Auth.setSavedAccounts(nextAccounts);
        await Auth.setSavedTokens(setSavedToken(await Auth.getSavedTokens(), result.data.username, token));
        setSavedAccounts(nextAccounts);
      } else if (outcome === "invalid") {
        setSessionCheckError("");
        await Auth.removeLocalSessionToken();
        await Auth.clearLocalUserInfo();
        setUser(null);
        setSavedAccounts(await Auth.getSavedAccounts());
      } else {
        setSessionCheckError(
          "Máy chủ đang lỗi, chưa kiểm tra được phiên. Phiên đăng nhập vẫn được giữ — kiểm tra mạng rồi bấm Thử lại.",
        );
      }
    } finally {
      setSessionCheckBusy(false);
    }
  };
  const retrySessionCheck = async () => {
    if (sessionCheckBusy) return;
    const [token, localUser] = await Promise.all([
      Auth.getLocalSessionToken(),
      Auth.getLocalUserInfo(),
    ]);
    if (!token) { setSessionCheckError(""); return; }
    await runSessionCheck(token, localUser);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [token, localUser, accounts] = await Promise.all([
        Auth.getLocalSessionToken(),
        Auth.getLocalUserInfo(),
        Auth.getSavedAccounts(),
      ]);
      if (cancelled) return;
      setSavedAccounts(accounts);
      if (token && localUser) {
        setUser(localUser);
        setLocked(true);
      }
      setReady(true);
      if (!token || cancelled) return;
      await runSessionCheck(token, localUser);
    })().catch(() => {
      // Lỗi đọc storage local: hiện màn đăng nhập, không xóa token.
      if (!cancelled) setReady(true);
    });
    return () => { cancelled = true; };
    // runSessionCheck chỉ dùng setter ổn định + meLocal.refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meLocal.refetch, refreshState]);

  // Chạy nền quá 5 phút rồi quay lại -> khóa lại (màn PIN). App cũ không
  // có ngưỡng nền (chỉ khóa khi đóng hẳn); ngưỡng 5 phút là quyết định
  // mới của đợt này. Chỉ ghi timestamp, không PIN/token.
  useEffect(() => {
    if (!user) return;
    const onAppStateChange = async (state: string) => {
      if (state === "background" || state === "inactive") {
        await Auth.setBackgroundHiddenAt(Date.now());
        return;
      }
      if (state === "active") {
        const hiddenAt = await Auth.getBackgroundHiddenAt();
        await Auth.setBackgroundHiddenAt(null);
        if (shouldLockOnReturn(hiddenAt, Date.now()) && userRef.current) setLocked(true);
      }
    };
    const sub = AppState.addEventListener("change", onAppStateChange);
    let onVisible: (() => void) | null = null;
    if (typeof document !== "undefined") {
      onVisible = async () => {
        if (!document.hidden) {
          const hiddenAt = await Auth.getBackgroundHiddenAt();
          await Auth.setBackgroundHiddenAt(null);
          if (shouldLockOnReturn(hiddenAt, Date.now()) && userRef.current) setLocked(true);
        } else {
          await Auth.setBackgroundHiddenAt(Date.now());
        }
      };
      document.addEventListener("visibilitychange", onVisible);
    }
    return () => {
      sub.remove();
      if (onVisible && typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user]);

  // Đếm ngược khóa tạm sau 5 lần sai PIN.
  useEffect(() => {
    if (!pinLockedUntil) return;
    const t = setInterval(() => {
      if (Date.now() >= pinLockedUntilRef.current) {
        pinLockedUntilRef.current = 0;
        setPinLockedUntil(0);
        setPinError("");
        clearInterval(t);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [pinLockedUntil]);

  useEffect(() => {
    if (!status.data) return;
    const data = status.data;
    setMode((m) => nextAuthGateMode(m, data));
  }, [status.data]);
  if (shouldBlockBoot(ready, status.isLoading)) return <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}><ActivityIndicator color={isPhone ? colors.primary : "#A31D7E"} /></View>;

  // Đăng xuất 1 tài khoản: revoke token hiện tại + xóa tài khoản đó khỏi
  // danh sách/token đã lưu; tài khoản còn lại vẫn ở đó, vào lại bằng PIN.
  // Còn tài khoản khác đã lưu -> về switcher; hết -> về màn đăng nhập.
  // Vào app (mở khóa PIN / đăng nhập): xóa cache dataset của tài khoản
  // khác trên máy (SALES không bao giờ thấy cache ADMIN), hiện cache của
  // đúng tài khoản này trước, rồi làm mới nền bằng getState.
  const enterAppWithCache = async (username: string, role: unknown) => {
    // Key gắn role (19/12): purge xóa cả cache role cũ của cùng username
    // (hạ ADMIN->SALES không còn đọc cache ADMIN chứa vốn/lời).
    await purgeDatasetCachesExcept(datasetCacheStorage, datasetCacheKey(selectedServer, username, role));
    await showCachedDataset(username, role);
    void refreshState();
  };

  const logoutCurrent = async () => {
    const current = userRef.current;
    try { await logout.mutateAsync(); } catch { /* token hết hạn rồi thì thôi */ }
    const accounts = await Auth.getSavedAccounts();
    const tokens = await Auth.getSavedTokens();
    const remaining = current ? removeSavedAccount(accounts, current.username) : accounts;
    await Auth.setSavedAccounts(remaining);
    await Auth.setSavedTokens(current ? removeSavedToken(tokens, current.username) : tokens);
    setSavedAccounts(remaining);
    if (current) await clearDatasetCache(datasetCacheStorage, selectedServer, current.username);
    clearState();
    await Auth.removeLocalSessionToken();
    await Auth.clearLocalUserInfo();
    setUser(null);
    setLocked(true);
    setPinTarget(null);
    setPinDigits("");
    setPinError("");
    setView(remaining.length > 0 ? "switcher" : "app");
    setMode("login");
    setForm({ username: "", password: "", pin: "" });
    setNotice("");
    setSessionCheckError("");
  };

  // Mở khóa / đổi tài khoản bằng PIN (kiểm tra QUA SERVER):
  // đúng PIN -> token mới cho tài khoản đích, vào app với đúng quyền của
  // tài khoản đó; sai PIN -> đếm fail, 5 sai khóa 30 giây.
  const submitPin = async (pin: string) => {
    const target = pinTarget ?? (user ? { username: user.username, displayName: user.displayName, role: user.role } : null);
    if (!target || pinBusyRef.current || pin.length !== 4) return;
    const lockState = await Auth.getPinFailState();
    const left = pinLockRemainingMs(lockState, Date.now());
    if (left > 0) {
      pinLockedUntilRef.current = lockState.lockedUntil;
      setPinLockedUntil(lockState.lockedUntil);
      setPinError(`Nhập sai nhiều lần. Thử lại sau ${Math.ceil(left / 1000)} giây`);
      return;
    }
    pinBusyRef.current = true;
    setPinBusy(true);
    setPinError("");
    try {
      // Đang đăng xuất (không có phiên hiện tại): dùng token đã lưu của
      // tài khoản đích làm Bearer cho lần gọi này; PIN vẫn kiểm tra qua
      // server trước khi cấp token mới. Token đã lưu hết hạn -> về màn
      // đăng nhập với tên điền sẵn.
      if (!userRef.current) {
        const tokens = await Auth.getSavedTokens();
        const savedToken = tokens[target.username.trim().toLowerCase()];
        if (savedToken) await Auth.setLocalSessionToken(savedToken);
      }
      const result = await switchByPin.mutateAsync({ username: target.username, pin });
      await Auth.setLocalSessionToken(result.token);
      await Auth.setLocalUserInfo(result.user);
      const accounts = upsertSavedAccount(await Auth.getSavedAccounts(), result.user);
      await Auth.setSavedAccounts(accounts);
      await Auth.setSavedTokens(setSavedToken(await Auth.getSavedTokens(), result.user.username, result.token));
      setSavedAccounts(accounts);
      await Auth.clearPinFailState();
      pinLockedUntilRef.current = 0;
      setPinLockedUntil(0);
      clearState();
      setUser(result.user);
      setLocked(false);
      setView("app");
      setPinTarget(null);
      setPinDigits("");
      setPinError("");
      setSessionCheckError("");
      void enterAppWithCache(result.user.username, result.user.role);
    } catch (e) {
      // Chỉ PIN sai thật (máy chủ xác nhận) mới đếm fail/khóa 30s. Lỗi
      // mạng/timeout/5xx/429: câu kết nối, không đếm. Phiên hết hạn:
      // về đăng nhập, không đếm sai PIN.
      const kind = classifyPinError(e);
      setPinDigits("");
      if (kind === "server") {
        setPinError(PIN_SERVER_ERROR_MESSAGE);
        return;
      }
      if (kind === "session-expired") {
        setPinError("");
        setUser(null);
        setMode("login");
        setForm({ username: target.username, password: "", pin: "" });
        setPinTarget(null);
        setNotice("Phiên đã lưu hết hạn. Đăng nhập lại bằng mật khẩu.");
        return;
      }
      const now = Date.now();
      const next = pinAfterFail(await Auth.getPinFailState(), now);
      await Auth.setPinFailState(next);
      const lockedLeft = pinLockRemainingMs(next, now);
      if (lockedLeft > 0) {
        pinLockedUntilRef.current = next.lockedUntil;
        setPinLockedUntil(next.lockedUntil);
        setPinError(`Nhập sai nhiều lần. Thử lại sau ${Math.ceil(lockedLeft / 1000)} giây`);
      } else {
        setPinError(PIN_WRONG_MESSAGE);
      }
    } finally {
      pinBusyRef.current = false;
      setPinBusy(false);
    }
  };

  const onPinInput = (value: string) => {
    const clean = value.replace(/\D/g, "").slice(0, 4);
    setPinDigits(clean);
    if (clean.length === 4) {
      // Tránh submit dồn: submitPin tự chốt bằng pinBusyRef.
      setTimeout(() => void submitPin(clean), 120);
    }
  };

  // Thanh tài khoản trên cùng: paddingTop = insets.top để không chui dưới
  // thanh trạng thái Android (edge-to-edge) làm nút "Đăng xuất" góc phải
  // bị cắt mép trên (VC13/VC14); tên dài thì co lại (flexShrink + 1 dòng),
  // nút Đăng xuất không bao giờ bị co/cắt (flexShrink 0).
  const sessionErrorBanner = sessionCheckError ? (
    <View testID="session-check-error" style={{ marginTop: 12, padding: 12, borderRadius: 14, backgroundColor: isPhone ? "#FBEED3" : "rgba(246,162,30,0.16)", alignSelf: "stretch" }}>
      <Text style={{ color: isPhone ? "#8A5A00" : "#FFC46B", fontSize: 12.5, lineHeight: 17 }}>{sessionCheckError}</Text>
      <Pressable testID="session-check-retry" accessibilityRole="button" disabled={sessionCheckBusy} onPress={() => void retrySessionCheck()} style={{ marginTop: 10, minHeight: 48, justifyContent: "center", alignItems: "center", borderRadius: 999, backgroundColor: isPhone ? OBSIDIAN.cta : "#7C3AED", opacity: sessionCheckBusy ? 0.65 : 1 }}>
        <Text style={{ color: isPhone ? OBSIDIAN.onCta : "#FFFFFF", fontWeight: "700", fontSize: 14 }}>{sessionCheckBusy ? "Đang thử lại..." : "Thử lại"}</Text>
      </Pressable>
    </View>
  ) : null;

  if (user && !locked && view === "app" && !pinTarget) {
    const session: AuthSessionActions = {
      user: { displayName: user.displayName, username: user.username, role: user.role },
      switchAccount: () => { setPinTarget(null); setPinDigits(""); setPinError(""); setView("switcher"); },
      logout: () => void logoutCurrent(),
    };
    return (
      <AuthSessionContext.Provider value={session}>
        <View style={{ flex: 1 }}>
          {/* N5: bo thanh auth tren cung; Doi tai khoan/Dang xuat o avatar topbar Windows + pane He thong. */}
          {/* Android tu OTA (18/12): banner chi mount o day — da mo khoa
              PIN, da vao app — khong bao gio de man PIN/dang nhap; web/
              Windows no-op. Banner khong chan, anh bam moi khoi dong lai. */}
          <AutoUpdateBanner />
          <View key={user.id} style={{ flex: 1 }}>{children}</View>
        </View>
      </AuthSessionContext.Provider>
    );
  }

  // Màn đổi tài khoản: liệt kê tài khoản đã đăng nhập trên máy này.
  // (!pinTarget: đã chọn tài khoản thì xuống màn PIN bên dưới.)
  if (view === "switcher" && !pinTarget) {
    return <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingVertical: 24, paddingHorizontal: isPhone ? 20 : 24, maxWidth: 520, width: "100%", alignSelf: "center" }}>{isPhone ? <View style={{ width: 72, height: 72, borderRadius: 18, backgroundColor: OBSIDIAN.tile, borderWidth: 1, borderColor: OBSIDIAN.rim, alignItems: "center", justifyContent: "center", marginBottom: 14 }}><Text style={{ color: OBSIDIAN.ink, fontWeight: "800", fontSize: 24 }}>TM</Text></View> : <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: "#C2187A", backgroundImage: "linear-gradient(135deg,#A31D7E,#F2760A)" as any, alignItems: "center", justifyContent: "center", marginBottom: 14 }}><Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 20 }}>TM</Text></View>}<Text style={{ fontSize: isPhone ? 25 : 28, fontWeight: isPhone ? "600" : "800", color: colors.foreground, ...(isPhone ? { letterSpacing: -0.3 } : null) }}>Đổi tài khoản</Text><Text style={{ marginTop: 6, color: isPhone ? "#5F646E" : V45.muted }}>Chọn tài khoản rồi nhập mã PIN của tài khoản đó. Không cần nhập lại mật khẩu.</Text><View style={{ marginTop: 20, padding: 16, borderWidth: 1, borderRadius: isPhone ? 24 : 22, borderColor: isPhone ? OBSIDIAN.rim : "rgba(255,255,255,0.15)", backgroundColor: isPhone ? OBSIDIAN.panel : "#1C1D26" }}>{savedAccounts.length === 0 ? <Text style={{ padding: 12, color: isPhone ? "#5F646E" : V45.muted }}>Chưa có tài khoản nào lưu trên máy này.</Text> : savedAccounts.map((a) => <Pressable key={a.username} onPress={() => { setPinTarget(a); setPinDigits(""); setPinError(""); }} style={{ paddingVertical: 8, minHeight: 50, justifyContent: "center", borderBottomWidth: 1, borderBottomColor: isPhone ? OBSIDIAN.divider : V45.line }}><Text style={{ fontSize: isPhone ? 15 : undefined, fontWeight: isPhone ? "600" : "800", color: colors.foreground }}>{a.displayName}{user && user.username === a.username ? " · đang dùng" : ""}</Text><Text style={{ marginTop: 2, color: isPhone ? "#5F646E" : V45.muted, fontSize: 13 }}>{a.username} · {a.role}</Text></Pressable>)}</View><Pressable onPress={() => { setUser(null); setLocked(true); setPinTarget(null); setPinDigits(""); setPinError(""); setView("app"); setMode("login"); }}><Text style={{ textAlign: "center", marginTop: 14, color: isPhone ? OBSIDIAN.secondary : "#D0A2FF" }}>Đăng nhập tài khoản khác</Text></Pressable>{user ? <Pressable onPress={() => setView("app")}><Text style={{ textAlign: "center", marginTop: 14, color: isPhone ? OBSIDIAN.secondary : "#D0A2FF" }}>‹ Quay lại</Text></Pressable> : null}</ScrollView>;
  }

  // Màn mã PIN: mở khóa sau khi mở lại app, hoặc vào tài khoản đã chọn ở
  // màn đổi tài khoản. PIN kiểm tra qua server (auth.switchByPin).
  const pinTargetUser = pinTarget ?? (user ? { username: user.username, displayName: user.displayName, role: user.role } : null);
  if (pinTargetUser) {
    const lockLeft = pinLockedUntil ? Math.max(0, pinLockedUntil - Date.now()) : 0;
    // PIN Windows V45 (25/12 vong 2, demo pin-overlay/pin-box): chi
    // nhanh web rong; phone giu nguyen JSX duoi (diff/render 0).
    // Thong so demo: box 340 padding 34/30 bo 28 nen trang .045,
    // dots 15 vien 2, pad 3 cot gap 11 nut cao 58 bo tron, msg 12.5.
    // PIN kiem tra qua server nhu cu, tu gui khi du 4 so; o nhap an
    // giu ban phim vat ly Windows.
    if (!isPhone) {
      return (
        <View testID="windows-pin-overlay" style={{ flex: 1, backgroundColor: "#0C0D11", alignItems: "center", justifyContent: "center", padding: 24, overflow: "hidden", ...({ backgroundImage: "radial-gradient(800px 500px at 80% -10%, #3B1D52 0%, transparent 55%), radial-gradient(700px 500px at 0% 110%, #123C2D 0%, transparent 50%)" } as any) }}>
          <View testID="windows-pin-box" style={{ width: 340, maxWidth: "100%", alignItems: "center", paddingVertical: 34, paddingHorizontal: 30, backgroundColor: "rgba(255,255,255,0.045)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 28 }}>
            <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: "#C2187A", backgroundImage: "linear-gradient(135deg,#A31D7E,#F2760A)" as any, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 20 }}>TM</Text>
            </View>
            <Text style={{ marginTop: 14, fontSize: 20, fontWeight: "800", color: "#F5F5F7" }}>Tiệm Máy</Text>
            <Text style={{ marginTop: 4, fontSize: 12.5, color: "#A9ACB8", textAlign: "center" }}>
              Nhập mã PIN để mở · {pinTargetUser.displayName} ({pinTargetUser.username} · {pinTargetUser.role})
            </Text>
            {sessionErrorBanner}
            <View style={{ flexDirection: "row", gap: 14, justifyContent: "center", marginTop: 20, marginBottom: 6 }}>
              {[0, 1, 2, 3].map((i) => (
                <View key={i} style={{ width: 15, height: 15, borderRadius: 999, borderWidth: 2, borderColor: i < pinDigits.length ? "#FFFFFF" : "rgba(255,255,255,0.4)", backgroundColor: i < pinDigits.length ? "#FFFFFF" : "transparent" }} />
              ))}
            </View>
            <Text style={{ minHeight: 20, fontSize: 12.5, color: "#FF9A9A", marginTop: 8, textAlign: "center" }}>
              {pinBusy ? "Đang kiểm tra..." : lockLeft > 0 ? `Nhập sai nhiều lần. Thử lại sau ${Math.ceil(lockLeft / 1000)} giây` : pinError}
            </Text>
            <TextInput value={pinDigits} onChangeText={onPinInput} placeholder="••••" placeholderTextColor="transparent" secureTextEntry keyboardType="number-pad" maxLength={4} autoFocus autoCapitalize="none" editable={!pinBusy && lockLeft <= 0} accessibilityLabel="Nhập mã PIN" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }} />
            <View testID="windows-pin-pad" style={{ flexDirection: "row", flexWrap: "wrap", gap: 11, marginTop: 18, width: 196, alignSelf: "center", justifyContent: "center" }}>
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((k, i) =>
                k === "" ? (
                  <View key={i} style={{ width: 58, height: 58 }} />
                ) : (
                  <Pressable key={i} testID={`pin-key-${k === "⌫" ? "del" : k}`} disabled={pinBusy || lockLeft > 0} onPress={() => onPinInput(k === "⌫" ? pinDigits.slice(0, -1) : pinDigits + k)} style={({ pressed }: any) => ({ width: 58, height: 58, borderRadius: 999, backgroundColor: pressed ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)", alignItems: "center", justifyContent: "center", opacity: pinBusy || lockLeft > 0 ? 0.5 : 1 })}>
                    <Text style={{ color: "#F5F5F7", fontSize: 21, fontWeight: "600" }}>{k}</Text>
                  </Pressable>
                ),
              )}
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", width: "100%", marginTop: 18 }}>
              <Pressable onPress={() => void logoutCurrent()}><Text style={{ color: "#A9ACB8", fontSize: 12.5 }}>Quên PIN?</Text></Pressable>
              <Pressable onPress={() => { setPinTarget(null); setPinDigits(""); setPinError(""); setView("switcher"); }}><Text style={{ color: "#A9ACB8", fontSize: 12.5 }}>Đổi tài khoản ›</Text></Pressable>
            </View>
            {pinTarget ? (
              <Pressable onPress={() => { setPinTarget(null); setPinDigits(""); setPinError(""); }}>
                <Text style={{ textAlign: "center", marginTop: 14, color: "#A9ACB8", fontSize: 12.5 }}>‹ Quay lại</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      );
    }
    return <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingVertical: 24, paddingHorizontal: isPhone ? 20 : 24, maxWidth: 520, width: "100%", alignSelf: "center" }}>{isPhone ? <View style={{ width: 72, height: 72, borderRadius: 18, backgroundColor: OBSIDIAN.tile, borderWidth: 1, borderColor: OBSIDIAN.rim, alignItems: "center", justifyContent: "center", marginBottom: 14 }}><Text style={{ color: OBSIDIAN.ink, fontWeight: "800", fontSize: 24 }}>TM</Text></View> : <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: "#C2187A", backgroundImage: "linear-gradient(135deg,#A31D7E,#F2760A)" as any, alignItems: "center", justifyContent: "center", marginBottom: 14 }}><Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 20 }}>TM</Text></View>}<Text style={{ fontSize: isPhone ? 25 : 28, fontWeight: isPhone ? "600" : "800", color: colors.foreground, ...(isPhone ? { letterSpacing: -0.3 } : null) }}>Nhập mã PIN</Text><Text style={{ marginTop: 6, color: isPhone ? "#5F646E" : V45.muted }}>Mở khóa: {pinTargetUser.displayName} ({pinTargetUser.username} · {pinTargetUser.role})</Text>{sessionErrorBanner}<View style={{ marginTop: 20, padding: 16, borderWidth: 1, borderRadius: isPhone ? 24 : 22, borderColor: isPhone ? OBSIDIAN.rim : "rgba(255,255,255,0.15)", backgroundColor: isPhone ? OBSIDIAN.panel : "#1C1D26" }}><View style={{ flexDirection: "row", gap: 10, justifyContent: "center", marginTop: 6 }}>{[0, 1, 2, 3].map((i) => <View key={i} style={{ width: isPhone ? 15 : 16, height: isPhone ? 15 : 16, borderRadius: 99, borderWidth: isPhone ? 2 : 0, borderColor: i < pinDigits.length ? "#0A7AFF" : "rgba(255,255,255,0.45)", backgroundColor: i < pinDigits.length ? (isPhone ? "#0A7AFF" : colors.primary) : isPhone ? "transparent" : colors.border }} />)}</View><TextInput value={pinDigits} onChangeText={onPinInput} placeholder="••••" placeholderTextColor={isPhone ? "#8A919C" : colors.muted} secureTextEntry keyboardType="number-pad" maxLength={4} autoFocus={!isPhone} autoCapitalize="none" editable={!pinBusy && lockLeft <= 0} style={{ borderWidth: 1, borderColor: isPhone ? OBSIDIAN.inputRim : colors.border, borderRadius: isPhone ? 14 : 10, padding: isPhone ? 12 : 12, height: isPhone ? 50 : undefined, marginTop: 14, backgroundColor: isPhone ? OBSIDIAN.inputBg : colors.surface, color: colors.foreground, textAlign: "center", fontSize: 18, letterSpacing: 8 }} />{isPhone ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, maxWidth: 280, alignSelf: "center", marginTop: 16 }}>{["1","2","3","4","5","6","7","8","9","","0","⌫"].map((k, i) => k === "" ? <View key={i} style={{ width: "30%", height: 58 }} /> : <Pressable key={i} testID={`pin-key-${k === "⌫" ? "del" : k}`} disabled={pinBusy || lockLeft > 0} onPress={() => onPinInput(k === "⌫" ? pinDigits.slice(0, -1) : pinDigits + k)} style={({ pressed }: any) => ({ width: "30%", height: 64, borderWidth: 1, borderColor: OBSIDIAN.rim, borderRadius: 14, backgroundColor: pressed ? OBSIDIAN.fchipOn : OBSIDIAN.tile, alignItems: "center", justifyContent: "center", opacity: pinBusy || lockLeft > 0 ? 0.5 : 1 })}><Text style={{ color: colors.foreground, fontSize: 20, fontWeight: "600" }}>{k}</Text></Pressable>)}</View> : null}<Text style={{ color: colors.error, marginTop: 10 }}>{pinError}</Text>{lockLeft > 0 ? <Text style={{ color: colors.error, marginTop: 4 }}>Nhập sai nhiều lần. Thử lại sau {Math.ceil(lockLeft / 1000)} giây</Text> : null}<Pressable disabled={pinBusy || lockLeft > 0} onPress={() => void submitPin(pinDigits)} style={{ marginTop: 14, padding: 14, minHeight: isPhone ? 48 : undefined, justifyContent: "center", borderRadius: 999, backgroundColor: isPhone ? OBSIDIAN.cta : "#7C3AED", opacity: pinBusy || lockLeft > 0 ? 0.65 : 1 }}><Text style={{ color: isPhone ? OBSIDIAN.onCta : "#fff", textAlign: "center", fontSize: isPhone ? 15 : undefined, fontWeight: isPhone ? "700" : "800" }}>{pinBusy ? "Đang kiểm tra..." : "Mở khóa"}</Text></Pressable><View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 14 }}><Pressable onPress={() => void logoutCurrent()}><Text style={{ color: isPhone ? OBSIDIAN.secondary : "#D0A2FF" }}>Quên PIN?</Text></Pressable><Pressable onPress={() => { setPinTarget(null); setPinDigits(""); setPinError(""); setView("switcher"); }}><Text style={{ color: isPhone ? OBSIDIAN.secondary : "#D0A2FF" }}>Đổi tài khoản ›</Text></Pressable></View>{pinTarget ? <Pressable onPress={() => { setPinTarget(null); setPinDigits(""); setPinError(""); }}><Text style={{ textAlign: "center", marginTop: 14, color: isPhone ? OBSIDIAN.secondary : "#D0A2FF" }}>‹ Quay lại</Text></Pressable> : null}</View></ScrollView>;
  }

  // Đổi máy chủ trên cửa chưa đăng nhập (ticket 03):
  // lưu lựa chọn (setter của layout tạo lại client + QueryClient, VÀ
  // layout remount gate bằng key={selectedServer} — ticket 04: chỉ tạo
  // lại client thì observer useQuery đã mount KHÔNG phát lại request,
  // remount mới làm setupStatus đọc lại từ máy chủ mới) -> effect suy
  // lại mode -> reset form + lỗi cũ. Đổi qua lại nhiều lần không kẹt.
  // LƯU Ý N2: setter reject (storage lỗi) -> ở lại máy chủ cũ, giữ
  // nguyên form/mode, chỉ báo câu tiếng Việt (resolveServerSwitch,
  // nhánh saveSucceeded=false); không reset gì, không đổi mode.
  const handleServerChange = async (next: ServerId) => {
    if (next === selectedServer || switchingServer) return;
    setSwitchingServer(true);
    setServerError("");
    let saved = true;
    try {
      await setSelectedServer(next);
    } catch {
      saved = false;
    }
    const plan = resolveServerSwitch(mode, status.data, saved);
    if (!plan.resetForm) {
      setServerError(plan.error);
      setSwitchingServer(false);
      return;
    }
    setForm({ username: "", password: "", pin: "" });
    setSales({ username: "", displayName: "Nhân viên bán hàng", password: "", pin: "" });
    setError("");
    setNotice("");
    setSwitchingServer(false);
    // Mode: KHÔNG set từ plan.mode ở đây — status.data lúc này vẫn là
    // của máy chủ cũ; layout remount gate (key={selectedServer}) nên
    // observer setupStatus mount mới trên client mới, effect trên
    // status.data suy lại mode bằng nextAuthGateMode (cùng hàm mà
    // resolveServerSwitch dùng). Lưu thất bại (N2) thì state lựa chọn
    // không đổi -> key không đổi -> không remount, đã return ở trên.
  };
  const serverEntries = getServerEntries();
  const selectedServerLabel =
    serverEntries.find((e) => e.id === selectedServer)?.label ?? "Máy chủ thật";

  const loginPending = submitting || login.isPending;
  const submitLogin = async () => { if (loginPending) return; setSubmitting(true); try { setError(""); const result = await login.mutateAsync(form); await Auth.setLocalSessionToken(result.token); await Auth.setLocalUserInfo(result.user); const accounts = upsertSavedAccount(await Auth.getSavedAccounts(), result.user); await Auth.setSavedAccounts(accounts); await Auth.setSavedTokens(setSavedToken(await Auth.getSavedTokens(), result.user.username, result.token)); setSavedAccounts(accounts); clearState(); setUser(result.user); setLocked(false); setView("app"); setPinTarget(null); /* Token đã lưu xong mới nạp dữ liệu (header tRPC đọc token theo từng request) — không thì Dashboard kẹt ở "Đang tính toán sổ cái..." vì dataset null. Không await: để màn Tổng quan tự hiện spinner nạp rồi hiện số. */ void enterAppWithCache(result.user.username, result.user.role); } catch (e) { setError(toVietnameseErrorMessage(e, "Tên đăng nhập, mật khẩu hoặc PIN không đúng")); } finally { setSubmitting(false); } };
  const submitSetup = async () => { try { setError(""); await setup.mutateAsync({ admin: { ...form, displayName: "Quản trị viên" }, sales }); setMode("login"); setForm({ username: form.username, password: "", pin: "" }); } catch (e) { setError(toVietnameseErrorMessage(e, "Không thể khởi tạo tài khoản")); } };
  // Chuyển tài khoản cũ qua máy chủ mới (08/12): nhập tài khoản + mật khẩu
  // cũ (máy chủ cũ) + PIN 4 số mới cho máy chủ mới. Thành công -> về màn
  // đăng nhập với tên tài khoản điền sẵn, đăng nhập bằng mật khẩu cũ + PIN mới.
  const submitMigrate = async () => { if (submitting || migrate.isPending) return; setSubmitting(true); try { setError(""); setNotice(""); const result = await migrate.mutateAsync(form); setMode("login"); setForm({ username: result.username, password: "", pin: "" }); setNotice("Đã chuyển tài khoản qua máy chủ mới. Đăng nhập bằng mật khẩu cũ và PIN mới vừa đặt."); } catch (e) { setError(toVietnameseErrorMessage(e, "Không thể chuyển tài khoản cũ")); } finally { setSubmitting(false); } };
  const input = (key: keyof typeof form) => <>{isPhone ? <Text style={{ color: OBSIDIAN.secondary, fontSize: 10.5, fontWeight: "600", letterSpacing: 1, textTransform: "uppercase", marginTop: 11 }}>{key === "pin" ? "Mã PIN" : key === "password" ? "Mật khẩu" : "Tên đăng nhập"}</Text> : null}<Field value={form[key]} onChangeText={(v: string) => setForm((x) => ({ ...x, [key]: v }))} placeholder={mode === "migrate" ? (key === "pin" ? "PIN 4 số mới" : key === "password" ? "Mật khẩu cũ (máy chủ cũ)" : "Tên đăng nhập cũ") : key === "pin" ? "PIN 4 số" : key === "password" ? "Mật khẩu (tối thiểu 8 ký tự)" : "Tên đăng nhập"} secureTextEntry={key !== "username"} keyboardType={key === "pin" ? "number-pad" : "default"} autoCapitalize="none" autoCorrect={false} /></>;
  return <ScrollView style={{ flex: 1, backgroundColor: isPhone ? colors.background : "#0C0D11", ...(isPhone ? null : ({ backgroundImage: "radial-gradient(800px 500px at 80% -10%, #3B1D52 0%, transparent 55%), radial-gradient(700px 500px at 0% 110%, #123C2D 0%, transparent 50%)" } as any)) }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingVertical: 24, paddingHorizontal: isPhone ? 20 : 24, maxWidth: isPhone ? 520 : 460, width: "100%", alignSelf: "center" }}>{isPhone ? <View style={{ width: 72, height: 72, borderRadius: 18, backgroundColor: OBSIDIAN.tile, borderWidth: 1, borderColor: OBSIDIAN.rim, alignItems: "center", justifyContent: "center", marginBottom: 14 }}><Text style={{ color: OBSIDIAN.ink, fontWeight: "800", fontSize: 24 }}>TM</Text></View> : <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: "#C2187A", backgroundImage: "linear-gradient(135deg,#A31D7E,#F2760A)" as any, alignItems: "center", justifyContent: "center", marginBottom: 14, alignSelf: "center" }}><Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 20 }}>TM</Text></View>}<Text style={{ fontSize: isPhone ? 25 : 28, fontWeight: isPhone ? "600" : "800", color: colors.foreground, textAlign: isPhone ? "left" : "center", ...(isPhone ? { letterSpacing: -0.3 } : null) }}>Tiệm Máy</Text><Text style={{ marginTop: 6, color: isPhone ? "#5F646E" : V45.muted, textAlign: isPhone ? "left" : "center" }}>{mode === "setup" ? "Khởi tạo đúng 2 tài khoản nội bộ" : mode === "migrate" ? "Chuyển tài khoản cũ (máy chủ cũ) qua máy chủ mới" : "Đăng nhập nội bộ"}</Text>{/* Chọn máy chủ (ticket 03): đúng 2 lựa chọn cố định, phía trên thẻ form, chỉ trên màn chưa đăng nhập. Gọn: 2 ô cạnh nhau, URL chữ nhỏ. */}<View style={{ marginTop: 12 }}><Text style={{ color: isPhone ? OBSIDIAN.secondary : colors.muted, fontSize: isPhone ? 10.5 : 12, fontWeight: isPhone ? "600" : "800", ...(isPhone ? { letterSpacing: 1, textTransform: "uppercase" } : null) }}>Máy chủ</Text><View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>{serverEntries.map((entry) => { const active = entry.id === selectedServer; return <Pressable key={entry.id} testID={`server-${entry.id}`} accessibilityRole="button" accessibilityState={{ selected: active, disabled: switchingServer }} disabled={switchingServer} onPress={() => void handleServerChange(entry.id)} style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 10, borderWidth: 1, borderRadius: 999, minHeight: isPhone ? 48 : 38, justifyContent: "center", borderColor: isPhone ? (active ? "transparent" : OBSIDIAN.fchipRim) : "transparent", backgroundColor: isPhone ? (active ? OBSIDIAN.fchipOn : "transparent") : active ? "#FFFFFF" : "rgba(255,255,255,0.07)", opacity: switchingServer ? 0.65 : 1 }}><Text style={{ fontWeight: "700", color: isPhone ? colors.foreground : active ? "#17181E" : V45.text, fontSize: 13 }}>{entry.label}</Text><Text numberOfLines={2} style={{ marginTop: 2, color: isPhone ? "#5F646E" : active ? "#5B5E6B" : V45.muted, fontSize: 10 }}>{entry.url}</Text></Pressable>; })}</View>{serverError ? <Text style={{ color: colors.error, marginTop: 8 }}>{serverError}</Text> : null}{shouldShowServerUnreachable(status) ? <View style={{ marginTop: 10, padding: isPhone ? 13 : 12, borderRadius: isPhone ? 14 : 10, backgroundColor: isPhone ? OBSIDIAN.chip : "rgba(246,162,30,0.16)" }}><Text style={{ color: isPhone ? colors.warning : "#FFC46B" }}>{serverUnreachableMessage(selectedServerLabel)}</Text><Pressable testID="server-retry" onPress={() => void status.refetch()} style={{ marginTop: 10, padding: isPhone ? 13 : 10, minHeight: isPhone ? 48 : undefined, justifyContent: "center", borderRadius: 999, backgroundColor: isPhone ? OBSIDIAN.cta : "#7C3AED" }}><Text style={{ color: isPhone ? OBSIDIAN.onCta : "#fff", textAlign: "center", fontSize: isPhone ? 15 : undefined, fontWeight: isPhone ? "700" : "800" }}>Thử lại</Text></Pressable></View> : null}</View>{sessionErrorBanner}{status.data?.unavailable ? <Text style={{ marginTop: 12, padding: isPhone ? 13 : 12, borderRadius: isPhone ? 14 : 10, backgroundColor: isPhone ? OBSIDIAN.chip : "rgba(246,162,30,0.16)", color: isPhone ? colors.warning : "#FFC46B" }}>Máy chủ chưa hoàn tất migration đăng nhập. Vui lòng chạy migration auth trên Render rồi bấm Làm mới.</Text> : null}<View style={{ marginTop: 20, padding: 16, borderWidth: 1, borderRadius: isPhone ? 24 : 22, borderColor: isPhone ? OBSIDIAN.rim : "rgba(255,255,255,0.15)", backgroundColor: isPhone ? OBSIDIAN.panel : "#1C1D26" }}><Text style={{ fontWeight: "800", color: colors.foreground }}>{mode === "setup" ? "ADMIN" : mode === "migrate" ? "Tài khoản cũ" : "Tài khoản"}</Text>{input("username")}{input("password")}{input("pin")}{mode === "migrate" ? <Text style={{ marginTop: 10, color: isPhone ? "#5F646E" : V45.muted, fontSize: 13 }}>Mật khẩu cũ dùng để xác minh trên máy chủ cũ; sau khi chuyển, đăng nhập bằng mật khẩu cũ + PIN mới vừa đặt.</Text> : null}{mode === "setup" ? <><Text style={{ fontWeight: "800", color: colors.foreground, marginTop: 18 }}>SALES</Text><Field value={sales.username} onChangeText={(v: string) => setSales((x) => ({ ...x, username: v }))} placeholder="Tên đăng nhập SALES" autoCapitalize="none" /><Field value={sales.password} onChangeText={(v: string) => setSales((x) => ({ ...x, password: v }))} placeholder="Mật khẩu SALES" secureTextEntry autoCapitalize="none" autoCorrect={false} /><Field value={sales.pin} onChangeText={(v: string) => setSales((x) => ({ ...x, pin: v }))} placeholder="PIN SALES 4 số" secureTextEntry keyboardType="number-pad" /></> : null}<Text style={{ color: colors.error, marginTop: 10 }}>{error}</Text>{notice ? <Text style={{ color: colors.success, marginTop: 10 }}>{notice}</Text> : null}<Pressable disabled={mode === "login" && loginPending} onPress={mode === "setup" ? submitSetup : mode === "migrate" ? submitMigrate : submitLogin} style={{ marginTop: 14, padding: 14, minHeight: isPhone ? 48 : undefined, justifyContent: "center", borderRadius: 999, backgroundColor: isPhone ? OBSIDIAN.cta : "#7C3AED", ...(isPhone ? null : ({ backgroundImage: V45_PRIMARY_GRADIENT } as any)), opacity: mode === "login" && loginPending ? 0.65 : 1 }}><Text style={{ color: isPhone ? OBSIDIAN.onCta : "#fff", textAlign: "center", fontSize: isPhone ? 15 : undefined, fontWeight: isPhone ? "700" : "800" }}>{mode === "setup" ? "Tạo tài khoản" : mode === "migrate" ? (submitting || migrate.isPending ? "Đang chuyển..." : "Chuyển tài khoản") : loginPending ? "Đang đăng nhập..." : "Đăng nhập"}</Text></Pressable>{mode === "migrate" ? <Pressable onPress={() => { setMode("login"); setError(""); }}><Text style={{ textAlign: "center", marginTop: 14, color: isPhone ? OBSIDIAN.secondary : "#D0A2FF" }}>Đã có tài khoản, đăng nhập</Text></Pressable> : null}{status.data?.configured && mode === "login" ? <Pressable onPress={() => { setMode("migrate"); setError(""); setNotice(""); setForm({ username: "", password: "", pin: "" }); }}><Text style={{ textAlign: "center", marginTop: 14, color: isPhone ? OBSIDIAN.secondary : "#D0A2FF" }}>Chuyển tài khoản cũ qua</Text></Pressable> : null}{status.data?.configured && mode !== "migrate" ? <Pressable onPress={() => setMode(mode === "login" ? "setup" : "login")}><Text style={{ textAlign: "center", marginTop: 14, color: isPhone ? OBSIDIAN.secondary : "#D0A2FF" }}>{mode === "login" ? "Thiết lập lại?" : "Đã có tài khoản, đăng nhập"}</Text></Pressable> : null}{savedAccounts.length > 0 && mode === "login" ? <Pressable onPress={async () => { const u = await Auth.getLocalUserInfo(); if (u) { setUser(u); setLocked(true); setPinTarget(null); setView("app"); } }}><Text style={{ textAlign: "center", marginTop: 14, color: isPhone ? OBSIDIAN.secondary : "#D0A2FF" }}>‹ Quay lại tài khoản đã lưu</Text></Pressable> : null}</View></ScrollView>;
}
