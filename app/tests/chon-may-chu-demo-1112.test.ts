// Nền tảng chọn máy chủ demo (ticket 02, đợt chon-may-chu-demo-1112).
//
// Kiểm: URL theo lựa chọn (thật/demo/mặc định/giá trị lạ -> thật); key
// thật = key cũ y nguyên, key demo = key + ":demo" (token phiên, thông tin
// user, tài khoản đã lưu, map token, khóa PIN, mốc chạy nền); token demo
// không rò sang máy chủ thật; createTRPCClient tính URL theo lựa chọn.
//
// Đối chứng âm: file này FAIL trên code chưa sửa — server-select.ts chưa
// tồn tại (import lỗi), getApiBaseUrl() cũ luôn trả URL thật bất kể lựa
// chọn, auth.ts cũ dùng 1 key chung cho cả 2 máy chủ.
// Dữ liệu GIẢ hoàn toàn (token/tài khoản demo giả) — không chạm DB/tài
// khoản/máy chủ thật. Mock SecureStore bằng Map trong bộ nhớ + mock
// react-native Platform (y mẫu khoi-tao-tai-khoan-demo-1112.test.ts).
import { beforeEach, describe, expect, it, vi } from "vitest";

// Native trong test: SecureStore qua mock Map; Platform.OS != "web".
// expo-linking / expo-constants thật kéo expo-modules-core (cần __DEV__
// toàn cục, không có trong vitest node) nên mock tối thiểu 2 package này.
vi.mock("react-native", () => ({
  Platform: { OS: "android", select: (spec: Record<string, unknown>) => spec.android ?? spec.default },
  ActivityIndicator: () => null,
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  Pressable: () => null,
  ScrollView: () => null,
  Text: () => null,
  TextInput: () => null,
  View: () => null,
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// internal-auth-gate (ticket 03) kéo thêm 3 module này; chỉ giữ hàm thuần
// cần kiểm nên mock tối thiểu (y mẫu khoi-tao-tai-khoan-demo-1112.test.ts).
vi.mock("@/lib/store-provider", () => ({
  useStore: () => ({ refreshState: async () => {} }),
}));
vi.mock("@/hooks/use-colors", () => ({
  useColors: () => ({ primary: "#EA580C", error: "#DC2626" }),
}));
vi.mock("@/lib/account-switch", () => ({
  pinAfterFail: (s: any) => s,
  pinLockRemainingMs: () => 0,
  removeSavedAccount: (l: any) => l,
  removeSavedToken: (t: any) => t,
  setSavedToken: (t: any) => t,
  shouldLockOnReturn: () => false,
  upsertSavedAccount: (l: any) => l,
}));
vi.mock("expo-linking", () => ({
  createURL: (path: string) => `manus://test${path}`,
  canOpenURL: async () => true,
  openURL: async () => {},
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: undefined } }));
vi.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: vi.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: vi.fn(async (key: string) => {
      store.delete(key);
    }),
    __store: store,
  };
});

// createTRPCClient: chỉ bắt URL nó truyền vào httpBatchLink.
const capturedLinks = vi.hoisted(() => [] as Array<{ url: string }>);
vi.mock("@trpc/client", () => ({
  httpBatchLink: (opts: { url: string }) => {
    capturedLinks.push(opts);
    return { __link: opts.url };
  },
}));
vi.mock("@trpc/react-query", () => ({
  createTRPCReact: () => ({ createClient: (config: unknown) => ({ __config: config }) }),
}));

import * as SecureStoreMock from "expo-secure-store";
import {
  LOCAL_BACKGROUND_AT_KEY,
  LOCAL_PIN_LOCK_KEY,
  LOCAL_SAVED_ACCOUNTS_KEY,
  LOCAL_SAVED_TOKENS_KEY,
  LOCAL_SESSION_TOKEN_KEY,
  LOCAL_USER_INFO_KEY,
  SELECTED_SERVER_KEY,
  SESSION_TOKEN_KEY,
  USER_INFO_KEY,
  getApiBaseUrl,
  getApiBaseUrlFor,
} from "../constants/oauth";
import * as Auth from "../lib/_core/auth";
import {
  DEMO_SERVER_URL,
  REAL_SERVER_URL,
  getSelectedServerId,
  getServerBaseUrl,
  getServerEntries,
  loadSelectedServer,
  normalizeSelectedServer,
  saveSelectedServer,
  serverScopedKey,
} from "../lib/server-select";
import { createTRPCClient } from "../lib/trpc";
import {
  SERVER_SWITCH_SAVE_ERROR_MESSAGE,
  nextAuthGateMode,
  resolveServerSwitch,
  serverUnreachableMessage,
  shouldShowServerUnreachable,
} from "../components/internal-auth-gate";

const mockStore = (SecureStoreMock as unknown as { __store: Map<string, string> }).__store;

// 8 key phiên/tài khoản phải tách theo máy chủ (ticket 02).
const ALL_KEYS = [
  SESSION_TOKEN_KEY,
  USER_INFO_KEY,
  LOCAL_SESSION_TOKEN_KEY,
  LOCAL_USER_INFO_KEY,
  LOCAL_SAVED_ACCOUNTS_KEY,
  LOCAL_SAVED_TOKENS_KEY,
  LOCAL_PIN_LOCK_KEY,
  LOCAL_BACKGROUND_AT_KEY,
];

beforeEach(async () => {
  mockStore.clear();
  capturedLinks.length = 0;
  delete process.env.EXPO_PUBLIC_API_BASE_URL;
  delete process.env.EXPO_PUBLIC_DEMO_API_BASE_URL;
  await saveSelectedServer("real");
});

describe("normalizeSelectedServer — mặc định thật khi chưa có / giá trị lạ", () => {
  it("'demo' -> 'demo', 'real' -> 'real'", () => {
    expect(normalizeSelectedServer("demo")).toBe("demo");
    expect(normalizeSelectedServer("real")).toBe("real");
  });

  it("undefined/null/rỗng/chữ hoa/máy chủ lạ -> 'real'", () => {
    expect(normalizeSelectedServer(undefined)).toBe("real");
    expect(normalizeSelectedServer(null)).toBe("real");
    expect(normalizeSelectedServer("")).toBe("real");
    expect(normalizeSelectedServer("DEMO")).toBe("real");
    expect(normalizeSelectedServer("may-chu-la")).toBe("real");
    expect(normalizeSelectedServer(123)).toBe("real");
  });
});

describe("URL theo lựa chọn — đúng 2 entry cố định, không ô nhập URL", () => {
  it("key lựa chọn mới đúng tên spec", () => {
    expect(SELECTED_SERVER_KEY).toBe("tiemmay_selected_server");
  });

  it("entry thật/demo đúng 2 URL live", () => {
    expect(REAL_SERVER_URL).toBe("https://tiemmay-api-2.onrender.com");
    expect(DEMO_SERVER_URL).toBe("https://tiemmay-demo-api.onrender.com");
    expect(getServerBaseUrl("real")).toBe("https://tiemmay-api-2.onrender.com");
    expect(getServerBaseUrl("demo")).toBe("https://tiemmay-demo-api.onrender.com");
  });

  it("override build-time EXPO_PUBLIC_DEMO_API_BASE_URL chỉ đổi entry demo", () => {
    process.env.EXPO_PUBLIC_DEMO_API_BASE_URL = "https://demo-gia.example.com/";
    expect(getServerBaseUrl("demo")).toBe("https://demo-gia.example.com");
    expect(getServerBaseUrl("real")).toBe("https://tiemmay-api-2.onrender.com");
  });

  it("getApiBaseUrlFor('demo') -> URL demo; ('real') -> URL thật", () => {
    expect(getApiBaseUrlFor("demo")).toBe("https://tiemmay-demo-api.onrender.com");
    expect(getApiBaseUrlFor("real")).toBe("https://tiemmay-api-2.onrender.com");
  });

  it("getApiBaseUrl() bám lựa chọn đã lưu (đổi lựa chọn -> đổi URL)", async () => {
    await saveSelectedServer("demo");
    expect(getApiBaseUrl()).toBe("https://tiemmay-demo-api.onrender.com");
    await saveSelectedServer("real");
    expect(getApiBaseUrl()).toBe("https://tiemmay-api-2.onrender.com");
  });
});

describe("load/save lựa chọn — qua SecureStore, mặc định thật", () => {
  it("save 'demo' -> load ra 'demo', storage ghi đúng key", async () => {
    await saveSelectedServer("demo");
    expect(mockStore.get(SELECTED_SERVER_KEY)).toBe("demo");
    expect(await loadSelectedServer()).toBe("demo");
    expect(getSelectedServerId()).toBe("demo");
  });

  it("chưa có gì lưu -> load ra 'real'", async () => {
    mockStore.delete(SELECTED_SERVER_KEY);
    expect(await loadSelectedServer()).toBe("real");
    expect(getSelectedServerId()).toBe("real");
  });

  it("giá trị lạ trong storage -> load ra 'real'", async () => {
    mockStore.set(SELECTED_SERVER_KEY, "may-chu-la");
    expect(await loadSelectedServer()).toBe("real");
  });

  it("save giá trị lạ -> chuẩn hoá về 'real' rồi mới ghi", async () => {
    expect(await saveSelectedServer("may-chu-la" as never)).toBe("real");
    expect(mockStore.get(SELECTED_SERVER_KEY)).toBe("real");
  });
});

describe("key theo máy chủ — thật = key cũ, demo = key + ':demo'", () => {
  it("đủ 8 key: real giữ nguyên, demo thêm hậu tố", () => {
    for (const key of ALL_KEYS) {
      expect(serverScopedKey(key, "real")).toBe(key);
      expect(serverScopedKey(key, "demo")).toBe(`${key}:demo`);
    }
  });
});

describe("auth theo máy chủ — token/tài khoản không trộn", () => {
  it("token demo lưu dưới key ':demo'; về thật thì không đọc được token demo", async () => {
    await saveSelectedServer("demo");
    await Auth.setLocalSessionToken("tok-demo-gia");
    expect(mockStore.get("tiemmay_local_session_token:demo")).toBe("tok-demo-gia");
    expect(mockStore.has("tiemmay_local_session_token")).toBe(false);
    expect(await Auth.getLocalSessionToken()).toBe("tok-demo-gia");

    await saveSelectedServer("real");
    expect(await Auth.getLocalSessionToken()).toBeNull();
    await Auth.setLocalSessionToken("tok-that-gia");
    expect(mockStore.get("tiemmay_local_session_token")).toBe("tok-that-gia");
    expect(mockStore.get("tiemmay_local_session_token:demo")).toBe("tok-demo-gia");
  });

  it("user info + tài khoản đã lưu + map token demo dùng key ':demo'", async () => {
    await saveSelectedServer("demo");
    await Auth.setLocalUserInfo({ id: 1, username: "demo.admin", displayName: "Quản trị demo", role: "ADMIN" });
    await Auth.setSavedAccounts([{ username: "demo.admin", displayName: "Quản trị demo", role: "ADMIN" }]);
    await Auth.setSavedTokens({ "demo.admin": "tok-demo-gia" });
    expect(mockStore.has("tiemmay_local_user_info:demo")).toBe(true);
    expect(mockStore.has("tiemmay_saved_accounts:demo")).toBe(true);
    expect(mockStore.has("tiemmay_saved_tokens:demo")).toBe(true);
    expect((await Auth.getLocalUserInfo())?.username).toBe("demo.admin");
    expect(await Auth.getSavedAccounts()).toEqual([
      { username: "demo.admin", displayName: "Quản trị demo", role: "ADMIN" },
    ]);
    expect(await Auth.getSavedTokens()).toEqual({ "demo.admin": "tok-demo-gia" });

    await saveSelectedServer("real");
    expect(await Auth.getLocalUserInfo()).toBeNull();
    expect(await Auth.getSavedAccounts()).toEqual([]);
    expect(await Auth.getSavedTokens()).toEqual({});
  });

  it("khóa PIN + mốc chạy nền demo dùng key ':demo', thật dùng key cũ", async () => {
    await saveSelectedServer("demo");
    await Auth.setPinFailState({ fails: 2, lockedUntil: 0 });
    await Auth.setBackgroundHiddenAt(123456789);
    expect(mockStore.has("tiemmay_pin_lock:demo")).toBe(true);
    expect(mockStore.has("tiemmay_background_at:demo")).toBe(true);
    expect(await Auth.getPinFailState()).toEqual({ fails: 2, lockedUntil: 0 });
    expect(await Auth.getBackgroundHiddenAt()).toBe(123456789);

    await saveSelectedServer("real");
    expect(await Auth.getPinFailState()).toEqual({ fails: 0, lockedUntil: 0 });
    expect(await Auth.getBackgroundHiddenAt()).toBeNull();
    await Auth.setPinFailState({ fails: 1, lockedUntil: 0 });
    expect(mockStore.has("tiemmay_pin_lock")).toBe(true);
  });
});

describe("createTRPCClient — URL theo lựa chọn, không bake 1 URL", () => {
  it("'demo' -> URL demo, 'real' -> URL thật", () => {
    createTRPCClient("demo");
    createTRPCClient("real");
    expect(capturedLinks[0]?.url).toBe("https://tiemmay-demo-api.onrender.com/api/trpc");
    expect(capturedLinks[1]?.url).toBe("https://tiemmay-api-2.onrender.com/api/trpc");
  });

  it("không truyền serverId -> theo lựa chọn đã lưu lúc tạo client", async () => {
    await saveSelectedServer("demo");
    createTRPCClient();
    expect(capturedLinks[0]?.url).toBe("https://tiemmay-demo-api.onrender.com/api/trpc");
  });
});

// ---------- Ticket 03 — giao diện chọn máy chủ + trạng thái lỗi ----------
//
// Kiểm ở tầng hàm thuần + mock query (không render React Native thật):
// selector đúng 2 lựa chọn cố định; đổi lựa chọn -> reset form + mode suy
// lại bằng nextAuthGateMode (đổi qua lại không kẹt); lưu lựa chọn lỗi
// (N2) -> ở lại máy chủ cũ, không reset, chỉ báo câu tiếng Việt; query
// setupStatus lỗi hẳn -> hiện câu tiếng Việt, không đổi mode, không mã thô.
//
// Đối chứng âm: các hàm resolveServerSwitch / shouldShowServerUnreachable /
// serverUnreachableMessage CHƯA TỒN TẠI trên code chưa sửa (import
// undefined -> TypeError ở mọi test ticket 03) — xem log đối chứng âm.
// Phần chỉ probe Chrome thật mới chứng minh được (không test ở đây):
// render selector thật trên màn 390px (không đẩy form khỏi màn hình,
// không chồng lấn), bấm thật đổi máy chủ (client tạo lại + setupStatus
// đọc lại từ máy chủ mới), bấm "Thử lại" thật khi máy chủ ngủ.

describe("ticket 03 — selector: đúng 2 lựa chọn cố định + URL", () => {
  it("đúng 2 entry: thật + demo, nhãn + URL đúng spec, không máy chủ thứ 3", () => {
    const entries = getServerEntries();
    expect(entries).toHaveLength(2);
    expect(entries.map((e) => e.id)).toEqual(["real", "demo"]);
    expect(entries.map((e) => e.label)).toEqual(["Máy chủ thật", "Máy chủ demo"]);
    expect(entries.map((e) => e.url)).toEqual([
      "https://tiemmay-api-2.onrender.com",
      "https://tiemmay-demo-api.onrender.com",
    ]);
  });
});

describe("ticket 03 — resolveServerSwitch: đổi lựa chọn -> reset + mode suy lại", () => {
  it("đổi thật -> demo (chưa có tài khoản): reset form, mode setup", () => {
    const plan = resolveServerSwitch("login", { configured: false, unavailable: false }, true);
    expect(plan).toEqual({ mode: "setup", resetForm: true, error: "" });
  });

  it("đổi demo -> thật (đã có tài khoản): reset form, mode login", () => {
    const plan = resolveServerSwitch("setup", { configured: true, unavailable: false }, true);
    expect(plan).toEqual({ mode: "login", resetForm: true, error: "" });
  });

  it("đổi qua lại nhiều lần không kẹt: login -> setup -> login", () => {
    let mode = nextAuthGateMode("login", { configured: false, unavailable: false });
    expect(resolveServerSwitch(mode, { configured: false, unavailable: false }, true).mode).toBe("setup");
    mode = nextAuthGateMode("setup", { configured: true, unavailable: false });
    expect(resolveServerSwitch(mode, { configured: true, unavailable: false }, true).mode).toBe("login");
    expect(mode).toBe("login");
  });

  it("đang migrate thì đổi máy chủ không đá khỏi form giữa chừng", () => {
    const plan = resolveServerSwitch("migrate", { configured: true, unavailable: false }, true);
    expect(plan.mode).toBe("migrate");
    expect(plan.resetForm).toBe(true);
  });

  it("status lỗi nhất thời (unavailable:true) -> ở lại mode cũ, không nhảy setup", () => {
    const plan = resolveServerSwitch("login", { configured: false, unavailable: true }, true);
    expect(plan.mode).toBe("login");
    expect(plan.resetForm).toBe(true);
  });

  it("chưa có status (query chưa về) -> giữ mode cũ, vẫn reset form", () => {
    const plan = resolveServerSwitch("login", undefined, true);
    expect(plan).toEqual({ mode: "login", resetForm: true, error: "" });
  });
});

describe("ticket 03 — N2: lưu lựa chọn lỗi -> ở lại máy chủ cũ + câu tiếng Việt", () => {
  it("save thất bại ở login: giữ mode login, KHÔNG reset form, báo câu tiếng Việt", () => {
    const plan = resolveServerSwitch("login", { configured: false, unavailable: false }, false);
    expect(plan.mode).toBe("login");
    expect(plan.resetForm).toBe(false);
    expect(plan.error).toBe(SERVER_SWITCH_SAVE_ERROR_MESSAGE);
    expect(plan.error).toContain("Vẫn dùng máy chủ cũ");
  });

  it("save thất bại ở setup: giữ mode setup, KHÔNG reset form", () => {
    const plan = resolveServerSwitch("setup", { configured: false, unavailable: false }, false);
    expect(plan.mode).toBe("setup");
    expect(plan.resetForm).toBe(false);
    expect(plan.error).toBe(SERVER_SWITCH_SAVE_ERROR_MESSAGE);
  });

  it("câu báo lỗi lưu: tiếng Việt, không mã thô, không 'Failed to fetch'", () => {
    expect(SERVER_SWITCH_SAVE_ERROR_MESSAGE).toMatch(/Không lưu được lựa chọn máy chủ/);
    expect(SERVER_SWITCH_SAVE_ERROR_MESSAGE).not.toMatch(/Failed to fetch|fetch|Error|TypeError|500|stack/i);
  });

  it("saveSelectedServer reject thật (storage lỗi) -> reject lan ra để handler bắt", async () => {
    // Giả lập storage lỗi: SecureStore.setItemAsync ném (y N2 checker-02).
    const store = SecureStoreMock as unknown as { setItemAsync: ReturnType<typeof vi.fn> };
    store.setItemAsync.mockRejectedValueOnce(new Error("QuotaExceededError gia"));
    await expect(saveSelectedServer("demo")).rejects.toThrow("QuotaExceededError gia");
    // Lựa chọn trong bộ nhớ KHÔNG đổi sang demo (vẫn real) — handler ở
    // lại máy chủ cũ vì layout không đổi state khi setter reject.
    expect(getSelectedServerId()).toBe("real");
  });
});

describe("ticket 03 — shouldShowServerUnreachable: chỉ hiện khi query lỗi hẳn", () => {
  it("isError + hết fetching (đã hết retry) -> hiện", () => {
    expect(shouldShowServerUnreachable({ isError: true, isFetching: false })).toBe(true);
  });

  it("isError nhưng còn fetching (đang retry) -> KHÔNG hiện", () => {
    expect(shouldShowServerUnreachable({ isError: true, isFetching: true })).toBe(false);
  });

  it("đang loading (isFetching, chưa lỗi) -> KHÔNG hiện", () => {
    expect(shouldShowServerUnreachable({ isError: false, isFetching: true })).toBe(false);
  });

  it("query thành công -> KHÔNG hiện", () => {
    expect(shouldShowServerUnreachable({ isError: false, isFetching: false })).toBe(false);
  });
});

describe("ticket 03 — serverUnreachableMessage: câu tiếng Việt, không mã thô", () => {
  it("nêu đúng tên máy chủ + hướng thử lại", () => {
    const msg = serverUnreachableMessage("Máy chủ demo");
    expect(msg).toContain("Máy chủ demo");
    expect(msg).toContain("Không kết nối được");
    expect(msg).toContain("Thử lại");
    expect(msg).toContain("Kiểm tra mạng");
  });

  it("không chứa chữ lỗi thô / mã lỗi / stack", () => {
    for (const label of ["Máy chủ thật", "Máy chủ demo"]) {
      const msg = serverUnreachableMessage(label);
      expect(msg).not.toMatch(/Failed to fetch|fetch|Error|ECONN|ETIMEDOUT|500|404|stack|undefined|null/i);
    }
  });
});
