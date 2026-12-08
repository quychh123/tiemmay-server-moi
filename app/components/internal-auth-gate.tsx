import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { trpc } from "@/lib/trpc";
import { useStore } from "@/lib/store-provider";
import * as Auth from "@/lib/_core/auth";
import { useColors } from "@/hooks/use-colors";

const LOGIN_BG = "#F6F5F2";
const LOGIN_TEXT = "#111827";
const LOGIN_MUTED = "#475569";
const LOGIN_SURFACE = "#FFFFFF";
const LOGIN_INPUT = "#FFFFFF";
const LOGIN_BORDER = "#CBD5E1";
const Field = (p: any) => <TextInput {...p} placeholderTextColor={LOGIN_MUTED} style={[{ borderWidth: 1, borderColor: LOGIN_BORDER, borderRadius: 10, padding: 12, marginTop: 8, backgroundColor: LOGIN_INPUT, color: LOGIN_TEXT }, p.style]} />;

// Đăng nhập CHỈ qua auth nội bộ của máy chủ mới (tRPC auth.login / auth.setup).
// Đường đăng nhập legacy qua máy chủ cũ đã cắt hẳn (07/12): nó fetch thẳng
// /api/login của máy chủ cũ từ trình duyệt, máy chủ cũ không trả header CORS
// nên trình duyệt chặn và app hiện "Failed to fetch".
export function InternalAuthGate({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { refreshState } = useStore();
  const status = trpc.auth.setupStatus.useQuery(undefined);
  const meLocal = trpc.auth.meLocal.useQuery(undefined, { enabled: false, retry: false });
  const [user, setUser] = useState<Auth.InternalUser | null>(null);
  const [ready, setReady] = useState(false);
  const login = trpc.auth.login.useMutation();
  const setup = trpc.auth.setup.useMutation();
  const migrate = trpc.auth.migrateLegacy.useMutation();
  const logout = trpc.auth.logout.useMutation();
  const [mode, setMode] = useState<"login" | "setup" | "migrate">("login");
  const [form, setForm] = useState({ username: "", password: "", pin: "" });
  const [sales, setSales] = useState({ username: "", displayName: "Nhân viên bán hàng", password: "", pin: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await Auth.getLocalSessionToken();
      if (!token) { if (!cancelled) setReady(true); return; }
      const result = await meLocal.refetch();
      if (!cancelled) {
        if (result.data) {
          await Auth.setLocalUserInfo(result.data);
          setUser(result.data);
          // Phiên đã lưu: token đã có nên nạp dữ liệu ngay — không thì
          // Dashboard kẹt ở "Đang tính toán sổ cái..." vì dataset null.
          // Không await: để màn Tổng quan tự hiện spinner nạp rồi hiện số.
          void refreshState();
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
  }, [meLocal.refetch, refreshState]);

  useEffect(() => { if (status.data && !status.data.configured) setMode("setup"); }, [status.data]);
  if (!ready || status.isLoading) return <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}><ActivityIndicator color={colors.primary} /></View>;
  // Thanh tài khoản trên cùng: paddingTop = insets.top để không chui dưới
  // thanh trạng thái Android (edge-to-edge) làm nút "Đăng xuất" góc phải
  // bị cắt mép trên (VC13/VC14); tên dài thì co lại (flexShrink + 1 dòng),
  // nút Đăng xuất không bao giờ bị co/cắt (flexShrink 0).
  if (user) return <View style={{ flex: 1 }}><View style={{ minHeight: 34, paddingTop: insets.top, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 12, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border }}><Text numberOfLines={1} style={{ color: colors.muted, fontSize: 12, flexShrink: 1 }}>{user.displayName} · {user.role}</Text><Pressable style={{ flexShrink: 0 }} onPress={async () => { try { await logout.mutateAsync(); } finally { await Auth.removeLocalSessionToken(); await Auth.clearLocalUserInfo(); setUser(null); } }}><Text style={{ color: colors.primary, fontWeight: "700", fontSize: 12 }}>Đăng xuất</Text></Pressable></View>{children}</View>;

  const loginPending = submitting || login.isPending;
  const submitLogin = async () => { if (loginPending) return; setSubmitting(true); try { setError(""); const result = await login.mutateAsync(form); await Auth.setLocalSessionToken(result.token); await Auth.setLocalUserInfo(result.user); setUser(result.user); /* Token đã lưu xong mới nạp dữ liệu (header tRPC đọc token theo từng request) — không thì Dashboard kẹt ở "Đang tính toán sổ cái..." vì dataset null. Không await: để màn Tổng quan tự hiện spinner nạp rồi hiện số. */ void refreshState(); } catch (e) { setError(e instanceof Error ? e.message : "Đăng nhập thất bại"); } finally { setSubmitting(false); } };
  const submitSetup = async () => { try { setError(""); await setup.mutateAsync({ admin: { ...form, displayName: "Quản trị viên" }, sales }); setMode("login"); setForm({ username: form.username, password: "", pin: "" }); } catch (e) { setError(e instanceof Error ? e.message : "Không thể khởi tạo tài khoản"); } };
  // Chuyển tài khoản cũ qua máy chủ mới (08/12): nhập tài khoản + mật khẩu
  // cũ (máy chủ cũ) + PIN 4 số mới cho máy chủ mới. Thành công -> về màn
  // đăng nhập với tên tài khoản điền sẵn, đăng nhập bằng mật khẩu cũ + PIN mới.
  const submitMigrate = async () => { if (submitting || migrate.isPending) return; setSubmitting(true); try { setError(""); setNotice(""); const result = await migrate.mutateAsync(form); setMode("login"); setForm({ username: result.username, password: "", pin: "" }); setNotice("Đã chuyển tài khoản qua máy chủ mới. Đăng nhập bằng mật khẩu cũ và PIN mới vừa đặt."); } catch (e) { setError(e instanceof Error ? e.message : "Không thể chuyển tài khoản cũ"); } finally { setSubmitting(false); } };
  const input = (key: keyof typeof form) => <Field value={form[key]} onChangeText={(v: string) => setForm((x) => ({ ...x, [key]: v }))} placeholder={mode === "migrate" ? (key === "pin" ? "PIN 4 số mới" : key === "password" ? "Mật khẩu cũ (máy chủ cũ)" : "Tên đăng nhập cũ") : key === "pin" ? "PIN 4 số" : key === "password" ? "Mật khẩu (tối thiểu 8 ký tự)" : "Tên đăng nhập"} secureTextEntry={key !== "username"} keyboardType={key === "pin" ? "number-pad" : "default"} autoCapitalize="none" />;
  return <ScrollView style={{ flex: 1, backgroundColor: LOGIN_BG }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, maxWidth: 520, width: "100%", alignSelf: "center" }}><Text style={{ fontSize: 28, fontWeight: "800", color: LOGIN_TEXT }}>Tiệm Máy</Text><Text style={{ marginTop: 6, color: LOGIN_MUTED }}>{mode === "setup" ? "Khởi tạo đúng 2 tài khoản nội bộ" : mode === "migrate" ? "Chuyển tài khoản cũ (máy chủ cũ) qua máy chủ mới" : "Đăng nhập nội bộ"}</Text>{status.data?.unavailable ? <Text style={{ marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: "#FEF3C7", color: "#92400E" }}>Máy chủ chưa hoàn tất migration đăng nhập. Vui lòng chạy migration auth trên Render rồi bấm Làm mới.</Text> : null}<View style={{ marginTop: 20, padding: 16, borderWidth: 1, borderRadius: 14, borderColor: LOGIN_BORDER, backgroundColor: LOGIN_SURFACE }}><Text style={{ fontWeight: "800", color: LOGIN_TEXT }}>{mode === "setup" ? "ADMIN" : mode === "migrate" ? "Tài khoản cũ" : "Tài khoản"}</Text>{input("username")}{input("password")}{input("pin")}{mode === "migrate" ? <Text style={{ marginTop: 10, color: LOGIN_MUTED, fontSize: 13 }}>Mật khẩu cũ dùng để xác minh trên máy chủ cũ; sau khi chuyển, đăng nhập bằng mật khẩu cũ + PIN mới vừa đặt.</Text> : null}{mode === "setup" ? <><Text style={{ fontWeight: "800", color: LOGIN_TEXT, marginTop: 18 }}>SALES</Text><Field value={sales.username} onChangeText={(v: string) => setSales((x) => ({ ...x, username: v }))} placeholder="Tên đăng nhập SALES" autoCapitalize="none" /><Field value={sales.password} onChangeText={(v: string) => setSales((x) => ({ ...x, password: v }))} placeholder="Mật khẩu SALES" secureTextEntry /><Field value={sales.pin} onChangeText={(v: string) => setSales((x) => ({ ...x, pin: v }))} placeholder="PIN SALES 4 số" secureTextEntry keyboardType="number-pad" /></> : null}<Text style={{ color: colors.error, marginTop: 10 }}>{error}</Text>{notice ? <Text style={{ color: "#15803D", marginTop: 10 }}>{notice}</Text> : null}<Pressable disabled={mode === "login" && loginPending} onPress={mode === "setup" ? submitSetup : mode === "migrate" ? submitMigrate : submitLogin} style={{ marginTop: 14, padding: 14, borderRadius: 10, backgroundColor: colors.primary, opacity: mode === "login" && loginPending ? 0.65 : 1 }}><Text style={{ color: "#fff", textAlign: "center", fontWeight: "800" }}>{mode === "setup" ? "Tạo tài khoản" : mode === "migrate" ? (submitting || migrate.isPending ? "Đang chuyển..." : "Chuyển tài khoản") : loginPending ? "Đang đăng nhập..." : "Đăng nhập"}</Text></Pressable>{mode === "migrate" ? <Pressable onPress={() => { setMode("login"); setError(""); }}><Text style={{ textAlign: "center", marginTop: 14, color: colors.primary }}>Đã có tài khoản, đăng nhập</Text></Pressable> : null}{status.data?.configured && mode === "login" ? <Pressable onPress={() => { setMode("migrate"); setError(""); setNotice(""); setForm({ username: "", password: "", pin: "" }); }}><Text style={{ textAlign: "center", marginTop: 14, color: colors.primary }}>Chuyển tài khoản cũ qua</Text></Pressable> : null}{status.data?.configured && mode !== "migrate" ? <Pressable onPress={() => setMode(mode === "login" ? "setup" : "login")}><Text style={{ textAlign: "center", marginTop: 14, color: colors.primary }}>{mode === "login" ? "Thiết lập lại?" : "Đã có tài khoản, đăng nhập"}</Text></Pressable> : null}</View></ScrollView>;
}
