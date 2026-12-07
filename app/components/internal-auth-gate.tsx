import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { trpc } from "@/lib/trpc";
import * as Auth from "@/lib/_core/auth";
import { useColors } from "@/hooks/use-colors";
import { useStore } from "@/lib/store-provider";

const LOGIN_BG = "#F6F5F2";
const LOGIN_TEXT = "#111827";
const LOGIN_MUTED = "#475569";
const LOGIN_SURFACE = "#FFFFFF";
const LOGIN_INPUT = "#FFFFFF";
const LOGIN_BORDER = "#CBD5E1";
const DEFAULT_RENDER_URL = "https://hq-apple-server.onrender.com";
const Field = (p: any) => <TextInput {...p} placeholderTextColor={LOGIN_MUTED} style={[{ borderWidth: 1, borderColor: LOGIN_BORDER, borderRadius: 10, padding: 12, marginTop: 8, backgroundColor: LOGIN_INPUT, color: LOGIN_TEXT }, p.style]} />;

export function InternalAuthGate({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const { renderConfig, connectRenderServer, disconnectRenderServer } = useStore();
  const [loginMode, setLoginMode] = useState<"legacy" | "local">("legacy");
  const status = trpc.auth.setupStatus.useQuery(undefined, { enabled: loginMode === "local" });
  const meLocal = trpc.auth.meLocal.useQuery(undefined, { enabled: false, retry: false });
  const [user, setUser] = useState<Auth.InternalUser | null>(null);
  const [ready, setReady] = useState(false);
  const login = trpc.auth.login.useMutation();
  const setup = trpc.auth.setup.useMutation();
  const logout = trpc.auth.logout.useMutation();
  const [mode, setMode] = useState<"login" | "setup">("login");
  const [form, setForm] = useState({ username: "", password: "", pin: "" });
  const [sales, setSales] = useState({ username: "", displayName: "Nhân viên bán hàng", password: "", pin: "" });
  const [error, setError] = useState("");
  const [serverUrl, setServerUrl] = useState(DEFAULT_RENDER_URL);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!serverUrl && renderConfig.baseUrl) setServerUrl(renderConfig.baseUrl);
  }, [renderConfig.baseUrl, serverUrl]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (renderConfig.enabled && renderConfig.token) {
        const savedUser = await Auth.getLocalUserInfo();
        if (savedUser && !cancelled) {
          setUser(savedUser);
          setReady(true);
          return;
        }
      }
      const token = await Auth.getLocalSessionToken();
      if (!token) { if (!cancelled) setReady(true); return; }
      const result = await meLocal.refetch();
      if (!cancelled) {
        if (result.data) {
          await Auth.setLocalUserInfo(result.data);
          setUser(result.data);
        } else {
          await Auth.removeLocalSessionToken();
          await Auth.clearLocalUserInfo();
        }
        setReady(true);
      }
    })().catch(async () => {
      await Auth.removeLocalSessionToken();
      await Auth.clearLocalUserInfo();
      if (!cancelled) setReady(true);
    });
    return () => { cancelled = true; };
  }, [renderConfig.enabled, renderConfig.token, meLocal.refetch]);

  useEffect(() => { if (status.data && !status.data.configured) setMode("setup"); }, [status.data]);
  if (!ready || status.isLoading) return <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}><ActivityIndicator color={colors.primary} /></View>;
  if (user) return <View style={{ flex: 1 }}><View style={{ minHeight: 34, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 12, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border }}><Text style={{ color: colors.muted, fontSize: 12 }}>{user.displayName} · {user.role}</Text><Pressable onPress={async () => { try { if (renderConfig.enabled) await disconnectRenderServer(); else await logout.mutateAsync(); } finally { await Auth.removeLocalSessionToken(); await Auth.clearLocalUserInfo(); setUser(null); } }}><Text style={{ color: colors.primary, fontWeight: "700", fontSize: 12 }}>Đăng xuất</Text></Pressable></View>{children}</View>;

  const loginPending = submitting || login.isPending;
  const submitLogin = async () => { if (loginPending) return; setSubmitting(true); try { setError(""); if (loginMode === "legacy") { const result = await connectRenderServer(serverUrl, form.username, form.password, "HQ Apple Server"); await Auth.removeLocalSessionToken(); await Auth.setLocalUserInfo({ id: 0, username: result.username, displayName: result.displayName, role: result.role }); setUser({ id: 0, username: result.username, displayName: result.displayName, role: result.role }); } else { const result = await login.mutateAsync(form); await Auth.setLocalSessionToken(result.token); await Auth.setLocalUserInfo(result.user); setUser(result.user); } } catch (e) { setError(e instanceof Error ? e.message : "Đăng nhập thất bại"); } finally { setSubmitting(false); } };
  const submitSetup = async () => { try { setError(""); await setup.mutateAsync({ admin: { ...form, displayName: "Quản trị viên" }, sales }); setMode("login"); setForm({ username: form.username, password: "", pin: "" }); } catch (e) { setError(e instanceof Error ? e.message : "Không thể khởi tạo tài khoản"); } };
  const input = (key: keyof typeof form) => <Field value={form[key]} onChangeText={(v: string) => setForm((x) => ({ ...x, [key]: v }))} placeholder={key === "pin" ? "PIN 4 số" : key === "password" ? "Mật khẩu (tối thiểu 8 ký tự)" : "Tên đăng nhập"} secureTextEntry={key !== "username"} keyboardType={key === "pin" ? "number-pad" : "default"} autoCapitalize="none" />;
  return <ScrollView style={{ flex: 1, backgroundColor: LOGIN_BG }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, maxWidth: 520, width: "100%", alignSelf: "center" }}><Text style={{ fontSize: 28, fontWeight: "800", color: LOGIN_TEXT }}>Tiệm Máy</Text><Text style={{ marginTop: 6, color: LOGIN_MUTED }}>{mode === "setup" ? "Khởi tạo đúng 2 tài khoản nội bộ" : loginMode === "legacy" ? "Đăng nhập tài khoản cũ trên Render" : "Đăng nhập nội bộ"}</Text>{status.data?.unavailable ? <Text style={{ marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: "#FEF3C7", color: "#92400E" }}>Máy chủ chưa hoàn tất migration đăng nhập. Vui lòng chạy migration auth trên Render rồi bấm Làm mới.</Text> : null}<View style={{ marginTop: 20, padding: 16, borderWidth: 1, borderRadius: 14, borderColor: LOGIN_BORDER, backgroundColor: LOGIN_SURFACE }}><Text style={{ fontWeight: "800", color: LOGIN_TEXT }}>{mode === "setup" ? "ADMIN" : "Tài khoản"}</Text>{mode === "login" && loginMode === "legacy" ? <Field value={serverUrl} onChangeText={setServerUrl} placeholder="URL server cũ, ví dụ https://ten-server.onrender.com" autoCapitalize="none" /> : null}{input("username")}{input("password")}{input("pin")}{mode === "setup" ? <><Text style={{ fontWeight: "800", color: LOGIN_TEXT, marginTop: 18 }}>SALES</Text><Field value={sales.username} onChangeText={(v: string) => setSales((x) => ({ ...x, username: v }))} placeholder="Tên đăng nhập SALES" autoCapitalize="none" /><Field value={sales.password} onChangeText={(v: string) => setSales((x) => ({ ...x, password: v }))} placeholder="Mật khẩu SALES" secureTextEntry /><Field value={sales.pin} onChangeText={(v: string) => setSales((x) => ({ ...x, pin: v }))} placeholder="PIN SALES 4 số" secureTextEntry keyboardType="number-pad" /></> : null}<Text style={{ color: colors.error, marginTop: 10 }}>{error}</Text><Pressable disabled={mode === "login" && loginPending} onPress={mode === "setup" ? submitSetup : submitLogin} style={{ marginTop: 14, padding: 14, borderRadius: 10, backgroundColor: colors.primary, opacity: mode === "login" && loginPending ? 0.65 : 1 }}><Text style={{ color: "#fff", textAlign: "center", fontWeight: "800" }}>{mode === "setup" ? "Tạo tài khoản" : loginPending ? "Đang kết nối server cũ..." : "Đăng nhập"}</Text></Pressable>{mode === "login" ? <Pressable disabled={loginPending} onPress={() => setLoginMode(loginMode === "legacy" ? "local" : "legacy")}><Text style={{ textAlign: "center", marginTop: 14, color: colors.primary }}>{loginMode === "legacy" ? "Đăng nhập tài khoản nội bộ mới" : "Đăng nhập tài khoản cũ Render"}</Text></Pressable> : null}{status.data?.configured ? <Pressable onPress={() => setMode(mode === "login" ? "setup" : "login")}><Text style={{ textAlign: "center", marginTop: 14, color: colors.primary }}>{mode === "login" ? "Thiết lập lại?" : "Đã có tài khoản, đăng nhập"}</Text></Pressable> : null}</View></ScrollView>;
}
