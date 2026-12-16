import { useRouter } from "expo-router";
import { WindowsHero } from "@/components/windows-hero";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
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
import { ConfirmModal } from "@/components/confirm-modal";
import { AdminOnlyGate } from "@/components/admin-only-gate";
import { ScreenContainer } from "@/components/screen-container";
import { WindowsShell } from "@/components/windows-main-tabs";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import * as Auth from "@/lib/_core/auth";
import { useStore } from "@/lib/store-provider";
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

  const list = trpc.auth.listUsers.useQuery(undefined);
  const createUser = trpc.auth.createUser.useMutation();
  const changeRole = trpc.auth.changeRole.useMutation();
  const deleteUser = trpc.auth.deleteUser.useMutation();

  // STK nhận chuyển khoản (14/12): chỉ ADMIN (màn này đã AdminOnlyGate,
  // server updateBank cũng ADMIN-only). Hiện số đã che; form nhập đủ số
  // mới khi sửa, không hiện số đầy đủ sẵn trong ô.
  const { dataset, refreshState, notify } = useStore();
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
    { color: colors.foreground, borderColor: isPhone ? "rgba(255,255,255,0.16)" : focusedField === key ? "rgba(250,204,21,0.85)" : "rgba(255,255,255,0.14)", backgroundColor: isPhone ? "rgba(255,255,255,0.08)" : focusedField === key ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.04)", ...(isPhone ? { borderRadius: 16, height: 48, paddingHorizontal: 14 } : null) },
  ];

  return (
    <AdminOnlyGate>
      <WindowsShell active="taikhoan">
      <ScreenContainer>
        <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
          <WindowsHero tab="taikhoan" />
          <View style={styles.headerRow}>
            {!isWindows ? (
              <Pressable
                onPress={() => router.back()}
                style={[styles.backBtn, { borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.14)", backgroundColor: isPhone ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.055)", ...(isPhone ? { borderRadius: 14 } : null) }]}
              >
                <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
              </Pressable>
            ) : null}
            <Text style={[isWindows ? styles.pageTitleWindows : styles.pageTitle, { color: colors.foreground, ...(isPhone ? { fontSize: 22, letterSpacing: -0.5 } : null), flex: 1 }]}>Tài khoản & Phân quyền</Text>
          </View>
          <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: isWindows ? 13.5 : 13, marginTop: isWindows ? -6 : 0 }}>
            Quản lý tài khoản đăng nhập và vai trò ADMIN / SALES
          </Text>

          <View style={width >= 1180 ? styles.panelGrid : { gap: isPhone ? 11 : 16 }}>
          {/* STK nhận chuyển khoản (VietQR) — 14/12 */}
          <View style={[styles.panel, { backgroundColor: isPhone ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.055)", borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.14)", ...(isPhone ? { borderRadius: 24, padding: 16 } : { gap: 14 }), ...(width >= 1180 ? { flex: 1 } : null) }]}>
            <Text style={[styles.sectionTitle, { color: colors.foreground, ...(isWindows ? { fontSize: 17, letterSpacing: -0.3 } : null) }]}>STK nhận chuyển khoản (VietQR)</Text>
            {bankConfigured && bank ? (
              <Text testID="bank-current" style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 13 }}>
                Đang dùng: <Text style={{ color: colors.foreground, fontWeight: "800" }}>{maskAccount(bank.account)}</Text>
                {" · "}{bank.name}{" · BIN "}{bank.bin}
              </Text>
            ) : (
              <Text testID="bank-not-configured" style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>
                Chưa cài STK thật — mã VietQR và nút Chép STK đang bị chặn để khách không chuyển nhầm số mẫu. Nhập STK thật của cửa hàng ở dưới.
              </Text>
            )}
            <View style={styles.roleRow}>
              {BANK_CHOICES.map((b) => (
                <Pressable
                  key={b.bin}
                  onPress={() => setBankForm((x) => ({ ...x, bin: b.bin }))}
                  style={[
                    styles.roleChip,
                    {
                      borderColor: isPhone ? (bankForm.bin === b.bin ? "rgba(255,223,107,0.8)" : "rgba(255,255,255,0.16)") : bankForm.bin === b.bin ? "rgba(250,204,21,0.6)" : "rgba(255,255,255,0.14)",
                      backgroundColor: isPhone ? (bankForm.bin === b.bin ? "rgba(245,197,24,0.17)" : "rgba(255,255,255,0.055)") : bankForm.bin === b.bin ? "rgba(250,204,21,0.16)" : "rgba(255,255,255,0.04)",
                      ...(isPhone ? { borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 } : null),
                    },
                  ]}
                >
                  <Text style={{ color: isPhone ? (bankForm.bin === b.bin ? "#ffdf6b" : "#aeb8c8") : bankForm.bin === b.bin ? "#FACC15" : colors.foreground, fontSize: 13, fontWeight: "700" }}>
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
                placeholderTextColor={isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)"}
                keyboardType="number-pad"
                maxLength={6}
                style={[inputStyleFor("f1"), { flex: 1, minWidth: 0 }]}
              />
              <TextInput onFocus={() => setFocusedField("f2")} onBlur={() => setFocusedField("")}
                value={bankForm.account}
                onChangeText={(v) => setBankForm((x) => ({ ...x, account: v }))}
                placeholder={bankConfigured && bank ? `STK mới (đang dùng ${maskAccount(bank.account)})` : "Số tài khoản"}
                placeholderTextColor={isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)"}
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
              placeholderTextColor={isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)"}
              autoCapitalize="characters"
              style={inputStyleFor("f5")}
            />
            {bankError ? <Text testID="bank-form-error" style={{ color: colors.error, fontSize: 13 }}>{bankError}</Text> : null}
            {bankNotice ? <Text testID="bank-form-notice" style={{ color: colors.success, fontSize: 13 }}>{bankNotice}</Text> : null}
            <Pressable
              disabled={updateBank.isPending}
              onPress={submitBank}
              style={[styles.primaryBtn, { backgroundColor: isPhone ? "#f5c518" : "#FACC15", opacity: updateBank.isPending ? 0.65 : 1, ...(isPhone ? { borderRadius: 17, height: 50 } : null) }]}>
              <Text style={[styles.primaryBtnText, { color: "#1b1403", fontWeight: "900" }]}>{updateBank.isPending ? "Đang lưu..." : "Lưu STK"}</Text>
            </Pressable>
          </View>

          {/* Form tạo tài khoản mới */}
          <View style={[styles.panel, { backgroundColor: isPhone ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.055)", borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.14)", ...(isPhone ? { borderRadius: 24, padding: 16 } : { gap: 14 }), ...(width >= 1180 ? { flex: 1 } : null) }]}>
            <Text style={[styles.sectionTitle, { color: colors.foreground, ...(isWindows ? { fontSize: 17, letterSpacing: -0.3 } : null) }]}>Tạo tài khoản mới</Text>
            <TextInput onFocus={() => setFocusedField("f4")} onBlur={() => setFocusedField("")}
              value={form.username}
              onChangeText={(v) => setForm((x) => ({ ...x, username: v }))}
              placeholder="Tên đăng nhập (vd: nvlan)"
              placeholderTextColor={isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)"}
              autoCapitalize="none"
              style={inputStyleFor("f6")}
            />
            <TextInput onFocus={() => setFocusedField("f5")} onBlur={() => setFocusedField("")}
              value={form.displayName}
              onChangeText={(v) => setForm((x) => ({ ...x, displayName: v }))}
              placeholder="Tên hiển thị (vd: Nhân viên Lan)"
              placeholderTextColor={isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)"}
              style={inputStyleFor("f7")}
            />
            <View style={[styles.twoCol, isWindows && { gap: 12 }]}>
              <TextInput onFocus={() => setFocusedField("f6")} onBlur={() => setFocusedField("")}
                value={form.password}
                onChangeText={(v) => setForm((x) => ({ ...x, password: v }))}
                placeholder="Mật khẩu (≥ 8 ký tự)"
                placeholderTextColor={isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)"}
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
                placeholderTextColor={isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)"}
                secureTextEntry
                keyboardType="number-pad"
                maxLength={4}
                style={[inputStyleFor("f4"), { flex: 1, minWidth: 0 }]}
              />
            </View>
            <View style={styles.roleRow}>
              <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 13, fontWeight: "700" }}>Vai trò:</Text>
              {(["SALES", "ADMIN"] as Role[]).map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setRole(r)}
                  style={[
                    styles.roleChip,
                    {
                      borderColor: isPhone ? (role === r ? "rgba(255,223,107,0.8)" : "rgba(255,255,255,0.16)") : role === r ? "rgba(250,204,21,0.6)" : "rgba(255,255,255,0.14)",
                      backgroundColor: isPhone ? (role === r ? "rgba(245,197,24,0.17)" : "rgba(255,255,255,0.055)") : role === r ? "rgba(250,204,21,0.16)" : "rgba(255,255,255,0.04)",
                      ...(isPhone ? { borderRadius: 18, padding: 14 } : null),
                    },
                  ]}
                >
                  <Text style={{ color: isPhone ? colors.foreground : role === r ? "#FACC15" : colors.foreground, fontSize: 13, fontWeight: "700" }}>
                    {r === "ADMIN" ? "ADMIN — Quản lý" : "SALES — Bán hàng"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 12 }}>
              ADMIN xem được giá gốc, lời, két và quản lý tài khoản. SALES chỉ Bán hàng, Đơn hàng, Sửa chữa.
            </Text>
            {error ? <Text style={{ color: colors.error, fontSize: 13 }}>{error}</Text> : null}
            {notice ? <Text style={{ color: colors.success, fontSize: 13 }}>{notice}</Text> : null}
            <Pressable
              disabled={busy}
              onPress={submitCreate}
              style={[styles.primaryBtn, { backgroundColor: isPhone ? "#f5c518" : "#FACC15", opacity: busy ? 0.65 : 1, ...(isPhone ? { borderRadius: 17, height: 50 } : null) }]}>
              <Text style={[styles.primaryBtnText, { color: "#1b1403", fontWeight: "900" }]}>{createUser.isPending ? "Đang tạo..." : "Tạo tài khoản"}</Text>
            </Pressable>
          </View>

          </View>

          {/* Danh sách tài khoản */}
          <View style={[styles.panel, { backgroundColor: isPhone ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.055)", borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.14)", ...(isPhone ? { borderRadius: 24, padding: 16 } : { gap: 14 }) }]}>
            <Text style={[styles.sectionTitle, { color: colors.foreground, ...(isWindows ? { fontSize: 17, letterSpacing: -0.3 } : null) }]}>Danh sách tài khoản</Text>
            {list.isPending ? (
              <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 13 }}>Đang tải danh sách...</Text>
            ) : list.isError ? (
              <Text style={{ color: colors.error, fontSize: 13 }}>Không tải được danh sách tài khoản.</Text>
            ) : (list.data ?? []).length === 0 ? (
              <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 13 }}>Chưa có tài khoản nào.</Text>
            ) : (
              (list.data ?? []).map((a) => {
                const isMe = me?.id === a.id;
                const nextRole: Role = a.role === "ADMIN" ? "SALES" : "ADMIN";
                return (
                  <View key={a.id} style={[styles.accountRow, { borderBottomColor: isPhone ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.14)", ...(isPhone ? { paddingVertical: 11 } : null) }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.foreground, fontSize: isWindows ? 15 : 14, fontWeight: "800" }}>
                        {a.displayName}
                        {isMe ? " · đang dùng" : ""}
                      </Text>
                      <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 13, marginTop: 2 }}>
                        {a.username} · <Text style={{ color: a.role === "ADMIN" ? "#FACC15" : "#7CC4FF", fontWeight: "700" }}>{a.role === "ADMIN" ? "ADMIN — Quản lý" : "SALES — Bán hàng"}</Text>
                      </Text>
                    </View>
                    {!isMe ? (
                      <View style={styles.accountActions}>
                        <Pressable
                          disabled={busy}
                          onPress={() => setConfirmRole(a)}
                          style={[styles.smallBtn, { borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(124,196,255,0.45)", opacity: busy ? 0.65 : 1, ...(isPhone ? { borderRadius: 17, paddingVertical: 10, backgroundColor: "rgba(255,255,255,0.09)" } : { paddingHorizontal: 14, backgroundColor: "rgba(255,255,255,0.04)" }) }]}>
                          <Text style={[styles.smallBtnText, { color: isPhone ? "#ffdf6b" : "rgba(124,196,255,0.45)" }]}>
                            Đổi thành {nextRole}
                          </Text>
                        </Pressable>
                        <Pressable
                          disabled={busy}
                          onPress={() => setConfirmDelete(a)}
                          style={[styles.smallBtn, { borderColor: colors.error, opacity: busy ? 0.65 : 1, ...(isPhone ? { borderRadius: 17, paddingVertical: 10, backgroundColor: "rgba(255,255,255,0.09)" } : { paddingHorizontal: 14, backgroundColor: "rgba(255,255,255,0.04)" }) }]}>
                          <Text style={[styles.smallBtnText, { color: colors.error }]}>Xóa</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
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
      </WindowsShell>
    </AdminOnlyGate>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, paddingBottom: 40, gap: 11 },
  containerWide: { width: "100%", alignSelf: "center", paddingHorizontal: 4, paddingTop: 2, paddingBottom: 48, gap: 16 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 15, fontWeight: "800" },
  pageTitleWindows: { fontSize: 34, fontWeight: "800", letterSpacing: -0.8, lineHeight: 40 },
  panel: { borderWidth: 1, borderRadius: 22, paddingHorizontal: 22, paddingVertical: 20, gap: 12 },
  panelGrid: { flexDirection: "row", gap: 16, alignItems: "stretch" },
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
