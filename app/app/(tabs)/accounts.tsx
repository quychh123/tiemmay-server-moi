import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { OBSIDIAN } from "@/lib/obsidian";
import React, { useEffect, useState } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { ChangePinCard } from "@/components/change-pin-card";
import { ConfirmModal } from "@/components/confirm-modal";
import { AdminOnlyGate } from "@/components/admin-only-gate";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { V45, V45Head, V45Toggle, V45_PRIMARY_GRADIENT, v45Input } from "@/components/v45-ui";
import { useCounterMode } from "@/lib/counter-mode";
import { useColors } from "@/hooks/use-colors";
import * as Auth from "@/lib/_core/auth";
import { useStoreData } from "@/lib/store-provider";
import { trpc } from "@/lib/trpc";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import { isConfiguredStoreBank } from "@/shared/money-engine";

type Role = "ADMIN" | "SALES";
type AccountRow = { id: number; username: string; displayName: string; role: Role };

/** Ngân hàng thường gặp + mã BIN VietQR (chip chọn nhanh; ô BIN sửa tay
 * được cho ngân hàng khác). */
const BANK_CHOICES: Array<{ label: string; bin: string }> = [
  { label: "Vietcombank", bin: "970436" },
  { label: "MB Bank", bin: "970422" },
  { label: "Techcombank", bin: "970407" },
  { label: "BIDV", bin: "970418" },
  { label: "VietinBank", bin: "970415" },
  { label: "Agribank", bin: "970405" },
  { label: "ACB", bin: "970416" },
  { label: "VPBank", bin: "970432" },
  { label: "TPBank", bin: "970423" },
  { label: "Sacombank", bin: "970403" },
];

function maskAccount(account: string): string {
  const s = String(account || "").replace(/\s+/g, "");
  return s.length <= 4 ? "****" : `****${s.slice(-4)}`;
}

// Quản lý tài khoản trong app (08/12, đợt tạo tài khoản + đổi vai trò) —
// tương đương màn Tài khoản app cũ (AccountPage). Vào từ Tổng quan ->
// thẻ "Tài khoản" (Tổng quan đã chỉ ADMIN, SALES không thấy đường vào);
// màn này bọc thêm AdminOnlyGate nên SALES gõ thẳng /accounts cũng bị chặn.
// Form tạo mới dùng lại đúng luật server: username 3–64 ký tự (chữ không
// dấu/số/. _ -), mật khẩu tối thiểu 8 ký tự, PIN đúng 4 số, vai trò
// ADMIN (quản lý, xem giá gốc/lời) hoặc SALES (bán hàng, sửa chữa).
// Đổi vai trò / xóa dùng lại ConfirmModal sẵn có. Không tự đổi/xóa
// chính mình, không hạ/xóa ADMIN cuối cùng (server chặn, UI ẩn nút).
export default function AccountsScreen() {
  const colors = useColors();
  const router = useRouter();
  const utils = trpc.useUtils();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const isWindows = Platform.OS === "web" && width >= 700;
  const isPhone = !isWindows;

  const [me, setMe] = useState<Auth.InternalUser | null>(null);
  useEffect(() => {
    Auth.getLocalUserInfo().then(setMe);
  }, []);

  const list = trpc.auth.listUsers.useQuery(undefined, { staleTime: 5 * 60_000, refetchOnWindowFocus: false });
  const createUser = trpc.auth.createUser.useMutation();
  const changeRole = trpc.auth.changeRole.useMutation();
  const deleteUser = trpc.auth.deleteUser.useMutation();

  // STK nhận chuyển khoản (14/12): chỉ ADMIN (màn này đã AdminOnlyGate,
  // server updateBank cũng ADMIN-only). Hiện số đã che; form nhập đủ số
  // mới khi sửa, không hiện số đầy đủ sẵn trong ô.
  const { dataset, refreshState, notify } = useStoreData();
  const updateBank = trpc.tiemmay.updateBank.useMutation();
  const bank = dataset?.bank;
  const bankConfigured = isConfiguredStoreBank(bank);
  const [bankForm, setBankForm] = useState({ bin: "", account: "", name: "" });
  const [bankError, setBankError] = useState("");
  const [bankNotice, setBankNotice] = useState("");
  useEffect(() => {
    if (bankConfigured && bank) {
      setBankForm((x) => ({ bin: x.bin || bank.bin, account: x.account, name: x.name || bank.name }));
    }
    // Chỉ điền sẵn BIN/tên 1 lần khi dữ liệu về; STK luôn để trống.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bankConfigured]);

  const submitBank = async () => {
    setBankError("");
    setBankNotice("");
    const bin = bankForm.bin.trim();
    const account = bankForm.account.replace(/\s+/g, "");
    const name = bankForm.name.trim();
    if (!/^\d{6}$/.test(bin)) {
      setBankError("Mã ngân hàng (BIN) phải gồm đúng 6 chữ số — chọn ngân hàng ở trên hoặc nhập BIN.");
      return;
    }
    if (!/^\d{6,20}$/.test(account)) {
      setBankError("Số tài khoản chỉ gồm chữ số, dài từ 6 đến 20 số.");
      return;
    }
    if (!name) {
      setBankError("Tên chủ tài khoản không được để trống.");
      return;
    }
    try {
      const res = await updateBank.mutateAsync({ bin, account, name });
      setBankForm({ bin: res.bank.bin, account: "", name: res.bank.name });
      const msg = `Đã lưu STK ${maskAccount(res.bank.account)} — mã VietQR và nút Chép STK dùng số này.`;
      setBankNotice(msg);
      notify("success", msg);
      await refreshState();
    } catch (e) {
      setBankError(toVietnameseErrorMessage(e, "Không thể lưu STK"));
    }
  };

  const [form, setForm] = useState({ username: "", displayName: "", password: "", pin: "" });
  const [focusedField, setFocusedField] = useState("");
  const [role, setRole] = useState<Role>("SALES");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmRole, setConfirmRole] = useState<AccountRow | null>(null);
  const { counterMode, setCounterMode } = useCounterMode();
  const [showCreate, setShowCreate] = useState(false);
  const [showBankForm, setShowBankForm] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<AccountRow | null>(null);

  const busy = createUser.isPending || changeRole.isPending || deleteUser.isPending;

  const submitCreate = async () => {
    setError("");
    setNotice("");
    try {
      const created = await createUser.mutateAsync({
        username: form.username.trim().toLowerCase(),
        displayName: form.displayName.trim(),
        password: form.password,
        pin: form.pin,
        role,
      });
      setNotice(`Đã tạo tài khoản ${created.displayName} (${created.username} · ${created.role}).`);
      setForm({ username: "", displayName: "", password: "", pin: "" });
      setRole("SALES");
      await utils.auth.listUsers.invalidate();
    } catch (e) {
      setError(toVietnameseErrorMessage(e, "Không thể tạo tài khoản"));
    }
  };

  const submitChangeRole = async () => {
    if (!confirmRole) return;
    setError("");
    try {
      const next: Role = confirmRole.role === "ADMIN" ? "SALES" : "ADMIN";
      await changeRole.mutateAsync({ userId: confirmRole.id, role: next });
      setNotice(`Đã đổi ${confirmRole.displayName} thành ${next}.`);
      setConfirmRole(null);
      await utils.auth.listUsers.invalidate();
    } catch (e) {
      setConfirmRole(null);
      setError(toVietnameseErrorMessage(e, "Không thể đổi vai trò"));
    }
  };

  const submitDelete = async () => {
    if (!confirmDelete) return;
    setError("");
    try {
      await deleteUser.mutateAsync({ userId: confirmDelete.id });
      setNotice(`Đã xóa tài khoản ${confirmDelete.displayName} (${confirmDelete.username}).`);
      setConfirmDelete(null);
      await utils.auth.listUsers.invalidate();
    } catch (e) {
      setConfirmDelete(null);
      setError(toVietnameseErrorMessage(e, "Không thể xóa tài khoản"));
    }
  };

  const inputStyleFor = (key: string) => [
    styles.textInput,
    { color: isPhone ? "#0A0B0F" : colors.foreground, borderColor: isPhone ? "rgba(110,155,200,0.45)" : focusedField === key ? V45.focus : V45.line, backgroundColor: isPhone ? OBSIDIAN.inputBg : V45.inputBg, ...(isPhone ? { borderRadius: 14, height: 50, paddingHorizontal: 14 } : null) },
  ];

  return (
    <AdminOnlyGate>
      <>
      <ScreenContainer>
        <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
          <View style={styles.headerRow}>
            {!isWindows ? (
              <Pressable
                onPress={() => router.back()}
                style={[styles.backBtn, { borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, backgroundColor: isPhone ? "#FFFFFF" : colors.surface, ...(isPhone ? { borderRadius: 999, width: 48, height: 48 } : null) }]}
              >
                <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
              </Pressable>
            ) : null}
            {isWindows ? (
              <View style={{ flex: 1 }}>
                <V45Head eyebrow="CHỦ TIỆM & NHÂN VIÊN" title="Tài khoản" sub="Phân quyền rõ: nhân viên không thấy vốn, lời và sổ quỹ." compact={width <= 1500} />
              </View>
            ) : (
              <Text style={[styles.pageTitle, { color: colors.foreground, fontSize: isPhone ? 25 : 22, letterSpacing: -0.3, flex: 1 }]}>Tài khoản & Phân quyền</Text>
            )}
          </View>
          {!isWindows ? (
          <Text style={{ color: "#5F646E", fontSize: 13 }}>
            Quản lý tài khoản đăng nhập và vai trò ADMIN / SALES
          </Text>
          ) : null}

          <View style={width >= 1180 ? styles.panelGrid : { gap: isPhone ? 11 : 16 }}>
          {/* STK nhận chuyển khoản (VietQR) — 14/12 */}
          <View style={{ ...(width >= 1180 ? { flex: 1, order: 2 } as any : null), gap: 16 }}>
          {isWindows ? <ChangePinCard /> : null}
          <View style={[styles.panel, { backgroundColor: isPhone ? "#FFFFFF" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 18, padding: 16, gap: 14 } : { gap: 14 }) }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <Text style={[styles.sectionTitle, { color: colors.foreground, flex: 1, minWidth: 180, ...(isWindows ? { fontSize: 17, letterSpacing: -0.3 } : null) }]}>{isWindows ? "STK nhận chuyển khoản" : "STK nhận chuyển khoản (VietQR)"}</Text>
              {isWindows && bankConfigured ? (
                <>
                  <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(46,204,133,0.16)" }}>
                    <Text style={{ color: "#6FE3AE", fontSize: 11.5, fontWeight: "700" }}>Đang dùng</Text>
                  </View>
                  <Pressable testID="accounts-edit-bank" accessibilityRole="button" onPress={() => setShowBankForm((v) => !v)}
                    style={{ minHeight: 36, borderRadius: 999, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.07)" }}>
                    <Text style={{ color: colors.foreground, fontSize: 12.5, fontWeight: "700" }}>Sửa STK</Text>
                  </Pressable>
                </>
              ) : null}
            </View>
            {bankConfigured && bank ? (
              <Text testID="bank-current" style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 13 }}>
                Đang dùng: <Text style={{ color: colors.foreground, fontWeight: "800" }}>{maskAccount(bank.account)}</Text>
                {" · "}{bank.name}{" · BIN "}{bank.bin}
              </Text>
            ) : (
              <Text testID="bank-not-configured" style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>
                Chưa cài STK thật — VietQR đang bị chặn.
              </Text>
            )}
            {!isWindows || !bankConfigured || showBankForm ? (<>
            <View style={styles.roleRow}>
              {BANK_CHOICES.map((b) => (
                <Pressable
                  key={b.bin}
                  onPress={() => setBankForm((x) => ({ ...x, bin: b.bin }))}
                  style={[
                    styles.roleChip,
                    {
                      borderColor: isPhone ? (bankForm.bin === b.bin ? "transparent" : "rgba(110,155,200,0.45)") : bankForm.bin === b.bin ? "rgba(168,85,247,0.55)" : V45.line,
                      backgroundColor: isPhone ? (bankForm.bin === b.bin ? OBSIDIAN.fchipOn : "transparent") : bankForm.bin === b.bin ? "rgba(168,85,247,0.20)" : "rgba(255,255,255,0.05)",
                      ...(isPhone ? { borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 } : null),
                    },
                  ]}
                >
                  <Text style={{ color: isPhone ? (bankForm.bin === b.bin ? OBSIDIAN.ink : OBSIDIAN.secondary) : bankForm.bin === b.bin ? "#D0A2FF" : V45.text, fontSize: 13, fontWeight: "700" }}>
                    {b.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={[styles.twoCol, isWindows && { gap: 12 }]}>
              <TextInput onFocus={() => setFocusedField("f1")} onBlur={() => setFocusedField("")}
                value={bankForm.bin}
                onChangeText={(v) => setBankForm((x) => ({ ...x, bin: v.replace(/[^\d]/g, "") }))}
                placeholder="Mã BIN (6 số)"
                placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
                keyboardType="number-pad"
                maxLength={6}
                style={[inputStyleFor("f1"), { flex: 1, minWidth: 0 }]}
              />
              <TextInput onFocus={() => setFocusedField("f2")} onBlur={() => setFocusedField("")}
                value={bankForm.account}
                onChangeText={(v) => setBankForm((x) => ({ ...x, account: v }))}
                placeholder={bankConfigured && bank ? `STK mới (đang dùng ${maskAccount(bank.account)})` : "Số tài khoản"}
                placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
                keyboardType="number-pad"
                autoCapitalize="none"
                autoCorrect={false}
                style={[inputStyleFor("f2"), { flex: 2, minWidth: 0 }]}
              />
            </View>
            <TextInput onFocus={() => setFocusedField("f3")} onBlur={() => setFocusedField("")}
              value={bankForm.name}
              onChangeText={(v) => setBankForm((x) => ({ ...x, name: v }))}
              placeholder="Tên chủ tài khoản (vd: NGUYEN VAN A)"
              placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
              autoCapitalize="characters"
              style={inputStyleFor("f5")}
            />
            {bankError ? <Text testID="bank-form-error" style={{ color: colors.error, fontSize: 13 }}>{bankError}</Text> : null}
            {bankNotice ? <Text testID="bank-form-notice" style={{ color: colors.success, fontSize: 13 }}>{bankNotice}</Text> : null}
            <Pressable
              disabled={updateBank.isPending}
              onPress={submitBank}
              style={[styles.primaryBtn, { backgroundColor: isPhone ? "#0A7AFF" : "#7C3AED", opacity: updateBank.isPending ? 0.65 : 1, ...(isPhone ? { borderRadius: 999, height: 50 } : { backgroundImage: V45_PRIMARY_GRADIENT, borderRadius: 999 } as never) }]}>
              <Text style={[styles.primaryBtnText, { color: isPhone ? "#FFFFFF" : colors.onAccent, fontWeight: isPhone ? "700" : "900" }]}>{updateBank.isPending ? "Đang lưu..." : "Lưu STK"}</Text>
            </Pressable>
            </>) : null}
          </View>
          </View>

          {/* Form tạo tài khoản mới */}
          <View style={[styles.panel, { backgroundColor: isPhone ? "#FFFFFF" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 18, padding: 16, gap: 14 } : { gap: 14 }), ...(width >= 1180 ? { flex: 1, order: 1 } as any : null) }]}>
            <Text style={[styles.sectionTitle, { color: colors.foreground, ...(isWindows ? { fontSize: 17, letterSpacing: -0.3 } : null) }]}>{isWindows ? "Tài khoản cửa hàng" : "Tạo tài khoản mới"}</Text>
            {isWindows ? (
              <View testID="windows-accounts-list" style={{ gap: 4 }}>
                {list.isPending ? (
                  <Text style={{ color: colors.muted, fontSize: 13 }}>Đang tải danh sách...</Text>
                ) : list.isError ? (
                  <Text style={{ color: colors.error, fontSize: 13 }}>Không tải được danh sách tài khoản.</Text>
                ) : (list.data ?? []).map((a) => {
                  const isMe = me?.id === a.id;
                  const nextRole: Role = a.role === "ADMIN" ? "SALES" : "ADMIN";
                  const initials = a.displayName.trim().split(/\s+/).slice(-2).map((w) => w[0]).join("").toUpperCase() || "?";
                  return (
                    <View key={a.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
                      <View style={{ width: 40, height: 40, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: a.role === "ADMIN" ? "#F2760A" : "#2F6FDE", ...(a.role === "ADMIN" ? { backgroundImage: "linear-gradient(135deg,#F6A21E,#F2760A)" as any } : { backgroundImage: "linear-gradient(135deg,#60A5FA,#2F6FDE)" as any }) }}>
                        <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "800" }}>{initials}</Text>
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 14, fontWeight: "800" }}>
                          {a.role} · {a.username}{isMe ? " · đang dùng" : ""}
                        </Text>
                        <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 12.5 }}>
                          {a.displayName} · {a.role === "ADMIN" ? "Chủ tiệm · thấy vốn/lời, sửa giá, quản kho" : "Bán hàng, tiếp nhận phiếu · không thấy vốn/lời"}
                        </Text>
                      </View>
                      {!isMe ? (
                        <View style={{ flexDirection: "row", gap: 6 }}>
                          <Pressable disabled={busy} onPress={() => setConfirmRole(a)}
                            style={{ minHeight: 32, borderRadius: 999, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.07)", opacity: busy ? 0.65 : 1 }}>
                            <Text style={{ color: colors.foreground, fontSize: 11.5, fontWeight: "700" }}>Đổi thành {nextRole}</Text>
                          </Pressable>
                          <Pressable disabled={busy} onPress={() => setConfirmDelete(a)}
                            style={{ minHeight: 32, borderRadius: 999, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,92,92,0.14)", opacity: busy ? 0.65 : 1 }}>
                            <Text style={{ color: "#FF8FB4", fontSize: 11.5, fontWeight: "700" }}>Xóa</Text>
                          </Pressable>
                        </View>
                      ) : null}
                      <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: a.role === "ADMIN" ? "rgba(168,85,247,0.20)" : "rgba(96,165,250,0.18)" }}>
                        <Text style={{ color: a.role === "ADMIN" ? "#D0A2FF" : "#93C5FD", fontSize: 11, fontWeight: "800" }}>{a.role}</Text>
                      </View>
                    </View>
                  );
                })}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: colors.foreground, fontSize: 13.5, fontWeight: "800" }}>Xem thử như SALES</Text>
                    <Text style={{ color: colors.muted, fontSize: 12 }}>Ẩn vốn/lời toàn app như nhân viên nhìn thấy</Text>
                  </View>
                  <V45Toggle testID="accounts-view-as-sales" label="Xem thử như SALES" on={counterMode} onToggle={() => setCounterMode(!counterMode)} />
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: colors.foreground, fontSize: 13.5, fontWeight: "800" }}>Vai trò đang dùng</Text>
                    <Text style={{ color: colors.muted, fontSize: 12 }}>{me ? `${me.displayName} · ${me.username}` : ""}</Text>
                  </View>
                  <Pressable accessibilityRole="button" onPress={() => setCounterMode(false)}
                    style={{ minHeight: 34, borderRadius: 999, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: !counterMode ? "#7C3AED" : "rgba(255,255,255,0.07)", ...(!counterMode ? { backgroundImage: V45_PRIMARY_GRADIENT as any } : null) }}>
                    <Text style={{ color: "#FFFFFF", fontSize: 12.5, fontWeight: "800" }}>ADMIN</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => setCounterMode(true)}
                    style={{ minHeight: 34, borderRadius: 999, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: counterMode ? "#7C3AED" : "rgba(255,255,255,0.07)", ...(counterMode ? { backgroundImage: V45_PRIMARY_GRADIENT as any } : null) }}>
                    <Text style={{ color: "#FFFFFF", fontSize: 12.5, fontWeight: "800" }}>SALES</Text>
                  </Pressable>
                </View>
                <Pressable testID="accounts-add-toggle" accessibilityRole="button" onPress={() => setShowCreate((v) => !v)}
                  style={{ alignSelf: "flex-start", minHeight: 38, borderRadius: 999, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.07)" }}>
                  <Text style={{ color: colors.foreground, fontSize: 12.5, fontWeight: "700" }}>+ Thêm tài khoản nhân viên</Text>
                </Pressable>
              </View>
            ) : null}
            {!isWindows || showCreate ? (<>
            <TextInput onFocus={() => setFocusedField("f4")} onBlur={() => setFocusedField("")}
              value={form.username}
              onChangeText={(v) => setForm((x) => ({ ...x, username: v }))}
              placeholder="Tên đăng nhập (vd: nvlan)"
              placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
              autoCapitalize="none"
              style={inputStyleFor("f6")}
            />
            <TextInput onFocus={() => setFocusedField("f5")} onBlur={() => setFocusedField("")}
              value={form.displayName}
              onChangeText={(v) => setForm((x) => ({ ...x, displayName: v }))}
              placeholder="Tên hiển thị (vd: Nhân viên Lan)"
              placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
              style={inputStyleFor("f7")}
            />
            <View style={[styles.twoCol, isWindows && { gap: 12 }]}>
              <TextInput onFocus={() => setFocusedField("f6")} onBlur={() => setFocusedField("")}
                value={form.password}
                onChangeText={(v) => setForm((x) => ({ ...x, password: v }))}
                placeholder="Mật khẩu (≥ 8 ký tự)"
                placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
                secureTextEntry
                // 08/12 (hqsale): ô mật khẩu form tạo THIẾU autoCapitalize
                // trong khi form đăng nhập có — bàn phím có thể tự viết hoa
                // chữ đầu lúc tạo, đăng nhập gõ thường thì không khớp hash
                // đã lưu. Khóa hẳn ở đây (y form đăng nhập).
                autoCapitalize="none"
                autoCorrect={false}
                style={[inputStyleFor("f3"), { flex: 1, minWidth: 0 }]}
              />
              <TextInput onFocus={() => setFocusedField("f7")} onBlur={() => setFocusedField("")}
                value={form.pin}
                onChangeText={(v) => setForm((x) => ({ ...x, pin: v }))}
                placeholder="PIN 4 số"
                placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
                secureTextEntry
                keyboardType="number-pad"
                maxLength={4}
                style={[inputStyleFor("f4"), { flex: 1, minWidth: 0 }]}
              />
            </View>
            <View style={styles.roleRow}>
              <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 13, fontWeight: "700" }}>Vai trò:</Text>
              {(["SALES", "ADMIN"] as Role[]).map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setRole(r)}
                  style={[
                    styles.roleChip,
                    {
                      borderColor: isPhone ? (role === r ? "transparent" : "rgba(110,155,200,0.45)") : role === r ? "rgba(168,85,247,0.55)" : V45.line,
                      backgroundColor: isPhone ? (role === r ? OBSIDIAN.fchipOn : "transparent") : role === r ? "rgba(168,85,247,0.20)" : "rgba(255,255,255,0.05)",
                      ...(isPhone ? { borderRadius: 18, padding: 14 } : null),
                    },
                  ]}
                >
                  <Text style={{ color: isPhone ? OBSIDIAN.ink : role === r ? "#D0A2FF" : V45.text, fontSize: 13, fontWeight: "700" }}>
                    {r === "ADMIN" ? "ADMIN — Quản lý" : "SALES — Bán hàng"}
                  </Text>
                </Pressable>
              ))}
            </View>
            {isPhone ? (
            <Text style={{ color: "#5F646E", fontSize: 12 }}>
              ADMIN xem được giá gốc, lời, két và quản lý tài khoản. SALES chỉ Bán hàng, Đơn hàng, Sửa chữa.
            </Text>
            ) : null}
            {error ? <Text style={{ color: colors.error, fontSize: 13 }}>{error}</Text> : null}
            {notice ? <Text style={{ color: colors.success, fontSize: 13 }}>{notice}</Text> : null}
            <Pressable
              disabled={busy}
              onPress={submitCreate}
              style={[styles.primaryBtn, { backgroundColor: isPhone ? "#0A7AFF" : "#7C3AED", opacity: busy ? 0.65 : 1, ...(isPhone ? { borderRadius: 999, height: 50 } : { backgroundImage: V45_PRIMARY_GRADIENT, borderRadius: 999 } as never) }]}>
              <Text style={[styles.primaryBtnText, { color: isPhone ? "#FFFFFF" : colors.onAccent, fontWeight: isPhone ? "700" : "900" }]}>{createUser.isPending ? "Đang tạo..." : "Tạo tài khoản"}</Text>
            </Pressable>
            </>) : null}
          </View>

          </View>

          {/* Danh sách tài khoản */}
          {isWindows ? null : (
          <View style={[styles.panel, { backgroundColor: isPhone ? "#FFFFFF" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 18, padding: 16, gap: 14 } : { gap: 14 }) }]}>
            <Text style={[styles.sectionTitle, { color: colors.foreground, ...(isWindows ? { fontSize: 17, letterSpacing: -0.3 } : null) }]}>{isWindows ? "Phân quyền" : "Danh sách tài khoản"}</Text>
            {list.isPending ? (
              <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 13 }}>Đang tải danh sách...</Text>
            ) : list.isError ? (
              <Text style={{ color: colors.error, fontSize: 13 }}>Không tải được danh sách tài khoản.</Text>
            ) : (list.data ?? []).length === 0 ? (
              <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 13 }}>Chưa có tài khoản nào.</Text>
            ) : (
              (list.data ?? []).map((a) => {
                const isMe = me?.id === a.id;
                const nextRole: Role = a.role === "ADMIN" ? "SALES" : "ADMIN";
                return (
                  <View key={a.id} style={[styles.accountRow, { borderBottomColor: isPhone ? "#DFE1E6" : colors.border, ...(isPhone ? { paddingVertical: 11 } : null) }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.foreground, fontSize: isWindows ? 15 : 14, fontWeight: "800" }}>
                        {a.displayName}
                        {isMe ? " · đang dùng" : ""}
                      </Text>
                      <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 13, marginTop: 2 }}>
                        {a.username} · <Text style={{ color: a.role === "ADMIN" ? "#D0A2FF" : "#93C5FD", fontWeight: "700" }}>{a.role === "ADMIN" ? "ADMIN — Quản lý" : "SALES — Bán hàng"}</Text>
                      </Text>
                    </View>
                    {!isMe ? (
                      <View style={styles.accountActions}>
                        <Pressable
                          disabled={busy}
                          onPress={() => setConfirmRole(a)}
                          style={[styles.smallBtn, { borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, opacity: busy ? 0.65 : 1, ...(isPhone ? { borderRadius: 999, paddingVertical: 10, backgroundColor: "#FFFFFF" } : { paddingHorizontal: 14, backgroundColor: colors.surface2 }) }]}>
                          <Text style={[styles.smallBtnText, { color: isPhone ? OBSIDIAN.secondary : colors.border }]}>
                            Đổi thành {nextRole}
                          </Text>
                        </Pressable>
                        <Pressable
                          disabled={busy}
                          onPress={() => setConfirmDelete(a)}
                          style={[styles.smallBtn, { borderColor: colors.error, opacity: busy ? 0.65 : 1, ...(isPhone ? { borderRadius: 999, paddingVertical: 10, backgroundColor: "#FFFFFF" } : { paddingHorizontal: 14, backgroundColor: colors.surface2 }) }]}>
                          <Text style={[styles.smallBtnText, { color: colors.error }]}>Xóa</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
          )}
        </ScrollView>

        <ConfirmModal
          visible={confirmRole !== null}
          title="Đổi vai trò"
          message={
            confirmRole
              ? `Đổi ${confirmRole.displayName} (${confirmRole.username}) từ ${confirmRole.role} thành ${confirmRole.role === "ADMIN" ? "SALES" : "ADMIN"}?`
              : ""
          }
          confirmLabel="Đổi vai trò"
          busy={changeRole.isPending}
          onConfirm={submitChangeRole}
          onCancel={() => setConfirmRole(null)}
        />
        <ConfirmModal
          visible={confirmDelete !== null}
          title="Xóa tài khoản"
          message={
            confirmDelete
              ? `Xóa tài khoản ${confirmDelete.displayName} (${confirmDelete.username})? Các phiên đăng nhập của tài khoản sẽ bị thu hồi. Hành động này không hoàn lại.`
              : ""
          }
          confirmLabel="Xóa tài khoản"
          destructive
          busy={deleteUser.isPending}
          onConfirm={submitDelete}
          onCancel={() => setConfirmDelete(null)}
        />
      </ScreenContainer>
      </>
    </AdminOnlyGate>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 40, gap: 12 },
  containerWide: { width: "100%", alignSelf: "center", paddingHorizontal: 20, paddingTop: 6, paddingBottom: 96, gap: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 15, fontWeight: "800" },
  pageTitleWindows: { fontSize: 34, fontWeight: "800", letterSpacing: -0.8, lineHeight: 40 },
  panel: { borderWidth: 1, borderRadius: 22, paddingHorizontal: 22, paddingVertical: 20, gap: 12 },
  panelGrid: { flexDirection: "row", gap: 16, alignItems: "stretch", width: "100%" },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  textInput: { borderWidth: 1, borderRadius: 14, height: 48, paddingHorizontal: 14, fontSize: 14 },
  twoCol: { flexDirection: "row", gap: 8 },
  roleRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  roleChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  primaryBtn: { height: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  accountRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  accountActions: { flexDirection: "row", gap: 8 },
  smallBtn: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 8 },
  smallBtnText: { fontSize: 12, fontWeight: "700" },
});
