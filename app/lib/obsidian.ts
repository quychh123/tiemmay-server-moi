/**
 * Taper Latch 90% + Obsidian Mist 10% — token + manh style dung chung
 * RUOT tung tab Android (23/12, anh chot demo Dashboard Taper 90/10
 * roi lenh ap TOAN APP Android; Windows giu Lumelle tuyet doi).
 * Ten export giu nguyen (OBSIDIAN/obsidian*) de ID/su kien/logic khong
 * doi — mot luat mot implementation, gia tri la Taper sang.
 * So do demo da soi: nen sky #9EC6F8 -> #D3E4F8 230px -> #F1F2F5
 * 440px; the trang radius14 (stack)/18 (grouped) padding11x16/16,
 * margin18, taper inset +10/bac overlap -5, shadow navy #1F3A5F nhe
 * 10/8/7px; so lon dam tabular hero36/800 mid27/800 debt23/800,
 * title30/800; blue #0A7AFF, tick #1C8FE6, wash #E4EFFD, mint-bg
 * #D9F2E4 chu #14663F, amber-bg #FBEED3 chu #8A5A00; dock capsule
 * trang margin22 cao62.
 * Obsidian 10%: vien xanh/xam manh 1px rgba(110,155,200,.45), dung 1
 * glow glacier #4F86B0 nho dau Dashboard, shadow nhe ban kinh nho,
 * 2 the taper opacity .93/.88, blur toi da 1 lop nho (thanh ky).
 * Cam: blur toan man, nhieu backdrop, glow khap noi, the trong suot
 * chong nhieu, animation lien tuc, native module moi qua OTA.
 * Chi gate phone (isPhone/<700); Windows khong import file nay o
 * file Windows (dashboard-web/windows-main/lumelle/repairs-form-web).
 */
export const OBSIDIAN = {
  canvas: "#F1F2F5",
  ink: "#0A0B0F",
  secondary: "#5F646E",
  tertiary: "#70747E",
  panel: "#FFFFFF",
  panelStrong: "#FFFFFF",
  rim: "rgba(110,155,200,0.45)",
  divider: "#DFE1E6",
  chip: "#E4EFFD",
  fchipOn: "#E4EFFD",
  fchipRim: "rgba(110,155,200,0.45)",
  cta: "#0A7AFF",
  onCta: "#FFFFFF",
  addBtn: "#E4EFFD",
  tile: "#E4EFFD",
  nav: "#FFFFFF",
  navLens: "#E4EFFD",
  // Sheet/modal phone nen DAC #15181C (21/12 anh chup 1331: alpha .90
  // thay chu man sau xuyen qua; demo sheetbox dac). Khong alpha.
  sheet: "#FFFFFF",
  sheetSolid: "#FFFFFF",
  // The form phieu demo Obsidian: card dac #151A1F vien #39434D,
  // thanh luu dac #0E1114, placeholder #9AA7B2.
  cardSolid: "#FFFFFF",
  cardRim: "rgba(110,155,200,0.45)",
  saveBar: "#FFFFFF",
  placeholder: "#8A919C",
  toast: "#0A0B0F",
  qty: "#E4EFFD",
  glow: "#4F86B0",
  positive: "#14663F",
  negative: "#C2493E",
  amber: "#8A5A00",
  // Form phieu demo: input dac #20262D vien #39434D radius14.
  inputBg: "#FFFFFF",
  inputRim: "rgba(110,155,200,0.45)",
  radiusPanel: 18,
  radiusHero: 14,
  radiusTile: 12,
  padding: 16,
  gap: 12,
  margin: 18,
  section: 12,
  rowHeight: 56,
  // Taper token bo sung (demo 23/12)
  skyTop: "#9EC6F8",
  skyMid: "#D3E4F8",
  blue: "#0A7AFF",
  blueText: "#0A5FC2",
  tick: "#1C8FE6",
  blueWash: "#E4EFFD",
  mintBg: "#D9F2E4",
  amberBg: "#FBEED3",
  hairline: "#DFE1E6",
  shadow: "#1F3A5F",
} as const;

/** Card Taper: trang, rim xanh/xam manh, radius18, padding16, shadow navy nhe. */
export const obsidianPanel = {
  backgroundColor: OBSIDIAN.panel,
  borderWidth: 1,
  borderColor: OBSIDIAN.rim,
  borderRadius: 18,
  padding: 16,
  shadowColor: "#1F3A5F",
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.12,
  shadowRadius: 10,
  elevation: 2,
} as const;

/** Hero/taper card radius14 padding 11x16. */
export const obsidianHeroPanel = {
  ...obsidianPanel,
  borderRadius: 14,
  paddingVertical: 11,
} as const;

/** Chip trang thai: pill blue-wash rim manh (delta mau rieng). */
export const obsidianChip = {
  backgroundColor: OBSIDIAN.chip,
  borderWidth: 1,
  borderColor: OBSIDIAN.rim,
  borderRadius: 999,
  paddingHorizontal: 9,
  paddingVertical: 4,
} as const;

/** Filter chip off: trang, chu secondary, rim manh, cham >=48. */
export const obsidianFchip = {
  backgroundColor: "#FFFFFF",
  borderWidth: 1,
  borderColor: OBSIDIAN.fchipRim,
  borderRadius: 999,
  minHeight: 48,
  paddingHorizontal: 14,
  alignItems: "center",
  justifyContent: "center",
} as const;

/** Filter chip on: blue-wash, chu blueText/ink o cho dung. */
export const obsidianFchipOn = {
  ...obsidianFchip,
  backgroundColor: OBSIDIAN.fchipOn,
  borderColor: "transparent",
} as const;

/** CTA chinh: blue #0A7AFF chu trang pill, cao >=48. */
export const obsidianCta = {
  backgroundColor: OBSIDIAN.cta,
  borderRadius: 999,
  minHeight: 48,
  alignItems: "center",
  justifyContent: "center",
  paddingHorizontal: 16,
  shadowOpacity: 0,
  elevation: 0,
} as const;

/** Nut them (+): blue-wash rim manh tron 48. */
export const obsidianAddBtn = {
  backgroundColor: OBSIDIAN.addBtn,
  borderWidth: 1,
  borderColor: OBSIDIAN.fchipRim,
  borderRadius: 999,
  width: 48,
  height: 48,
  alignItems: "center",
  justifyContent: "center",
} as const;

/** Tile icon: blue-wash rim manh radius12 (Squircle nam trong, 1 cho 1 icon). */
export const obsidianTile = {
  backgroundColor: OBSIDIAN.tile,
  borderWidth: 1,
  borderColor: OBSIDIAN.rim,
  borderRadius: 12,
  alignItems: "center",
  justifyContent: "center",
} as const;

/** Micro-label/eyebrow demo: 10.5/700 uppercase tracking .8 secondary. */
export const obsidianMicro = {
  fontSize: 10.5,
  fontWeight: "700",
  letterSpacing: 0.8,
  textTransform: "uppercase",
  color: OBSIDIAN.secondary,
} as const;

/** Title demo 30/800. */
export const obsidianHeadline = {
  fontSize: 30,
  fontWeight: "800",
  letterSpacing: -0.5,
  color: OBSIDIAN.ink,
} as const;

/** Hero num demo 36/800 tabular. */
export const obsidianHeroFigure = {
  fontSize: 36,
  fontWeight: "800",
  letterSpacing: -1,
  color: OBSIDIAN.ink,
  fontVariant: ["tabular-nums"],
} as const;

/** Mid num demo 27/800 tabular. */
export const obsidianFigure = {
  fontSize: 27,
  fontWeight: "800",
  letterSpacing: -0.6,
  color: OBSIDIAN.ink,
  fontVariant: ["tabular-nums"],
} as const;

/** Row title 14.5-15/600, body 14, meta 12.5 secondary. */
export const obsidianRowTitle = {
  fontSize: 15,
  fontWeight: "600",
  letterSpacing: -0.15,
  color: OBSIDIAN.ink,
} as const;
export const obsidianBody = {
  fontSize: 14,
  fontWeight: "400",
  color: OBSIDIAN.ink,
} as const;
export const obsidianMeta = {
  fontSize: 12.5,
  fontWeight: "400",
  color: OBSIDIAN.secondary,
} as const;

/** Row danh sach cao 56, divider hairline (borderBottom o cho dung). */
export const obsidianRow = {
  minHeight: 56,
  flexDirection: "row",
  alignItems: "center",
  gap: 10,
  paddingVertical: 8,
} as const;

/** Input form gon 2122: trang vien rim radius12 cao44 chu15. */
export const obsidianInput = {
  backgroundColor: OBSIDIAN.inputBg,
  borderWidth: 1,
  borderColor: OBSIDIAN.inputRim,
  borderRadius: 12,
  minHeight: 44,
  paddingHorizontal: 12,
  fontSize: 15,
  color: OBSIDIAN.ink,
} as const;

/** Sheet: trang dac bo tren 20, rim manh. */
export const obsidianSheet = {
  backgroundColor: OBSIDIAN.sheet,
  borderTopWidth: 1,
  borderColor: OBSIDIAN.rim,
  borderTopLeftRadius: 20,
  borderTopRightRadius: 20,
  padding: 16,
} as const;

/** Toast: ink dac chu trang pill (noi tren nen sang). */
export const obsidianToast = {
  backgroundColor: OBSIDIAN.toast,
  borderRadius: 999,
  paddingHorizontal: 18,
  paddingVertical: 10,
} as const;

/** Nut qty -/+: blue-wash tron 48. */
export const obsidianQtyBtn = {
  backgroundColor: OBSIDIAN.qty,
  borderRadius: 999,
  width: 48,
  height: 48,
  alignItems: "center",
  justifyContent: "center",
} as const;

/**
 * Token FORM GON Android (22/12, anh chup form phieu 18:31: o/card/chu
 * qua to, moi toi Linh kien trong kho da het man Xiaomi 11T 393x873,
 * thanh Tong/Luu de nut dieu huong he thong; "Chinh sao du vua kich
 * thuoc dien thoai anh"). Chuan da luu: Full HD+ 1080x2400 6.67",
 * khung chinh 412x880, may anh 393x873, kiem them 360.
 * Mot he so do cho MOI form/sheet phone (phieu, them hang, cuong luc,
 * thu no, tao khach, gio/thanh toan): input 44 chu 15, chip/nut them
 * 44, nut Luu/thanh toan 48, card padding 12 radius 18 gap 7, margin
 * ngang 14, sheet padding 16 gap 10 radius 20. Vung cham >=44, nut
 * chinh 48. Chi gate phone; Windows Lumelle khong dung token nay.
 * Thanh day form phai cong insets.bottom that (useBottomInset) va
 * tieu de cong insets.top — Modal translucent ve sau thanh he thong.
 */
export const OBSIDIAN_FORM = {
  margin: 14,
  cardPadding: 12,
  cardRadius: 18,
  gap: 7,
  rowGap: 8,
  sectionFont: 11,
  labelFont: 10,
  labelMargin: 3,
  inputHeight: 44,
  inputRadius: 12,
  inputFont: 15,
  inputPaddingH: 11,
  textAreaMin: 52,
  chipHeight: 44,
  chipPaddingH: 12,
  chipFont: 13,
  addBtnHeight: 44,
  addBtnFont: 14.5,
  btnHeight: 44,
  saveHeight: 48,
  savePaddingH: 22,
  saveFont: 15.5,
  titleFont: 24,
  sheetPadding: 16,
  sheetGap: 10,
  sheetRadius: 20,
  footerPaddingTop: 8,
  footerPaddingBottom: 8,
} as const;
