/**
 * Obsidian Mist — token + manh style dung chung RUOT tung tab Android
 * (21/12, anh chot demo stringers Obsidian + form phieu Obsidian, che
 * ban 1119/1155 moi doi nen: "May tab ben trong khong thay a").
 * Mot luat mot implementation: moi tab phone lay so do tu day, khong
 * tu che radius/mau rieng. Chi gate phone (isPhone/<700); Windows giu
 * Lumelle, khong import file nay o file Windows.
 * So do demo: card trang 6% rim 12% radius24 (hero28) padding16,
 * margin20 gap14 section24; chip trang10% rim12%; fchip off trong
 * suot chu secondary rim16%, on trang14% chu ink; CTA trang pill;
 * addbtn trang14% rim16%; tile trang6% rim12% radius14; row50
 * title15/600 body14 meta12; divider trang8%; nav pill noi margin
 * 0 14px 12px trang8% rim12% radius999 lens trang14%; sheet
 * #15181C; toast trang chu den; qty trang12%; micro-label 10px
 * uppercase tracking .8 tertiary; hero44/500 figure36/500
 * headline25. Dung 1 glow glacier/man (arc/chart trail), positive/
 * negative chi delta, amber chi badge dac biet. Cam panel long
 * panel, bong do, icon filled, >1 glow.
 */
export const OBSIDIAN = {
  canvas: "#0B0C0E",
  ink: "#F4F7FA",
  secondary: "#A9B4BE",
  tertiary: "#6C7780",
  panel: "rgba(255,255,255,0.06)",
  panelStrong: "rgba(255,255,255,0.10)",
  rim: "rgba(255,255,255,0.12)",
  divider: "rgba(255,255,255,0.08)",
  chip: "rgba(255,255,255,0.10)",
  fchipOn: "rgba(255,255,255,0.14)",
  fchipRim: "rgba(255,255,255,0.16)",
  cta: "#F4F7FA",
  onCta: "#0B0C0E",
  addBtn: "rgba(255,255,255,0.14)",
  tile: "rgba(255,255,255,0.06)",
  nav: "rgba(255,255,255,0.08)",
  navLens: "rgba(255,255,255,0.14)",
  // Sheet/modal phone nen DAC #15181C (21/12 anh chup 1331: alpha .90
  // thay chu man sau xuyen qua; demo sheetbox dac). Khong alpha.
  sheet: "#15181C",
  sheetSolid: "#15181C",
  // The form phieu demo Obsidian: card dac #151A1F vien #39434D,
  // thanh luu dac #0E1114, placeholder #9AA7B2.
  cardSolid: "#151A1F",
  cardRim: "#39434D",
  saveBar: "#0E1114",
  placeholder: "#9AA7B2",
  toast: "#F4F7FA",
  qty: "rgba(255,255,255,0.12)",
  glow: "#9DC5E3",
  positive: "#8FD3A6",
  negative: "#E8948A",
  amber: "#F0A93B",
  // Form phieu demo: input dac #20262D vien #39434D radius14.
  inputBg: "#20262D",
  inputRim: "#39434D",
  radiusPanel: 24,
  radiusHero: 28,
  radiusTile: 14,
  padding: 16,
  gap: 14,
  margin: 20,
  section: 24,
  rowHeight: 50,
} as const;

/** Card panel demo: trang 6%, rim 12%, radius24, padding16, khong bong. */
export const obsidianPanel = {
  backgroundColor: OBSIDIAN.panel,
  borderWidth: 1,
  borderColor: OBSIDIAN.rim,
  borderRadius: 24,
  padding: 16,
  shadowOpacity: 0,
  elevation: 0,
} as const;

/** Hero panel radius28. */
export const obsidianHeroPanel = {
  ...obsidianPanel,
  borderRadius: 28,
} as const;

/** Chip trang thai: pill trang10% rim12%, chu secondary (delta mau rieng). */
export const obsidianChip = {
  backgroundColor: OBSIDIAN.chip,
  borderWidth: 1,
  borderColor: OBSIDIAN.rim,
  borderRadius: 999,
  paddingHorizontal: 9,
  paddingVertical: 3,
} as const;

/** Filter chip off: trong suot, chu secondary, rim16%, cham >=48. */
export const obsidianFchip = {
  backgroundColor: "transparent",
  borderWidth: 1,
  borderColor: OBSIDIAN.fchipRim,
  borderRadius: 999,
  minHeight: 48,
  paddingHorizontal: 14,
  alignItems: "center",
  justifyContent: "center",
} as const;

/** Filter chip on: trang14%, chu ink, khong vien dac. */
export const obsidianFchipOn = {
  ...obsidianFchip,
  backgroundColor: OBSIDIAN.fchipOn,
  borderColor: "transparent",
} as const;

/** CTA chinh: trang #F4F7FA chu #0B0C0E pill, cao >=48. */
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

/** Nut them (+): trang14% rim16% tron 48. */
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

/** Tile icon: trang6% rim12% radius14 (Squircle nam trong, 1 cho 1 icon). */
export const obsidianTile = {
  backgroundColor: OBSIDIAN.tile,
  borderWidth: 1,
  borderColor: OBSIDIAN.rim,
  borderRadius: 14,
  alignItems: "center",
  justifyContent: "center",
} as const;

/** Micro-label/eyebrow: 10px uppercase tracking .8 tertiary. */
export const obsidianMicro = {
  fontSize: 10,
  fontWeight: "500",
  letterSpacing: 0.8,
  textTransform: "uppercase",
  color: OBSIDIAN.tertiary,
} as const;

/** Headline 25 (payload semibold o cho dung). */
export const obsidianHeadline = {
  fontSize: 25,
  fontWeight: "600",
  letterSpacing: -0.3,
  color: OBSIDIAN.ink,
} as const;

/** Hero figure 44/500. */
export const obsidianHeroFigure = {
  fontSize: 44,
  fontWeight: "500",
  letterSpacing: -0.9,
  color: OBSIDIAN.ink,
  fontVariant: ["tabular-nums"],
} as const;

/** Figure 36/500. */
export const obsidianFigure = {
  fontSize: 36,
  fontWeight: "500",
  letterSpacing: -0.6,
  color: OBSIDIAN.ink,
  fontVariant: ["tabular-nums"],
} as const;

/** Row title 15/600, body 14, meta 12 secondary. */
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
  fontSize: 12,
  fontWeight: "400",
  color: OBSIDIAN.secondary,
} as const;

/** Row danh sach cao 50, divider trang8% (borderBottom o cho dung). */
export const obsidianRow = {
  minHeight: 50,
  flexDirection: "row",
  alignItems: "center",
  gap: 10,
  paddingVertical: 8,
} as const;

/** Input form phieu demo: #20262D vien #39434D radius14 cao50 chu15. */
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

/** Sheet: #15181C dac bo tren 26, rim tren 14%. */
export const obsidianSheet = {
  backgroundColor: OBSIDIAN.sheet,
  borderTopWidth: 1,
  borderColor: "rgba(255,255,255,0.14)",
  borderTopLeftRadius: 20,
  borderTopRightRadius: 20,
  padding: 16,
} as const;

/** Toast: trang chu den pill. */
export const obsidianToast = {
  backgroundColor: OBSIDIAN.toast,
  borderRadius: 999,
  paddingHorizontal: 18,
  paddingVertical: 10,
} as const;

/** Nut qty -/+: trang12% tron 48. */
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
