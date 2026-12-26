import { globalStyle, style } from "@vanilla-extract/css";

const narrow = "(max-width: 1120px)";

export const layout = style({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1.6fr) minmax(320px, 1fr)",
  alignItems: "start",
  gap: 14,
  marginTop: 16,
  "@media": { [narrow]: { gridTemplateColumns: "minmax(0, 1fr)" } },
});

export const panel = style({
  minWidth: 0,
  padding: "14px 16px 16px",
  border: "1px solid #dfe6ef",
  borderRadius: 8,
  background: "#fff",
});

export const header = style({
  display: "flex",
  alignItems: "center",
  gap: 10,
  minHeight: 30,
  marginBottom: 10,
});

export const heading = style({
  flex: 1,
  margin: 0,
  color: "#172033",
  fontSize: 15,
  fontWeight: 800,
});

export const meta = style({ color: "#66758b", fontSize: 12 });

export const textButton = style({
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  padding: "5px 8px",
  border: 0,
  borderRadius: 6,
  background: "transparent",
  color: "#1f57d6",
  cursor: "pointer",
  fontSize: 13,
  fontWeight: 700,
  selectors: {
    "&:hover": { background: "#eef4ff" },
    "&:focus-visible": { outline: "2px solid #7aa7ff" },
  },
});

export const buttonIcon = style({ width: 16, height: 16 });

export const facts = style({
  display: "flex",
  flexWrap: "wrap",
  gap: "10px 28px",
  margin: 0,
  paddingBottom: 12,
  borderBottom: "1px solid #edf1f6",
});

export const factLabel = style({ color: "#66758b", fontSize: 11, fontWeight: 700 });

export const factValue = style({
  margin: "2px 0 0",
  color: "#25334a",
  fontSize: 13,
  fontWeight: 650,
  overflowWrap: "anywhere",
});

export const empty = style({
  margin: "14px 0 2px",
  color: "#66758b",
  fontSize: 13,
  lineHeight: 1.7,
});

export const loadError = style({
  display: "flex",
  alignItems: "center",
  gap: 10,
  marginTop: 16,
  padding: "10px 14px",
  border: "1px solid #f3d9a4",
  borderRadius: 8,
  background: "#fff9ec",
  color: "#7a4b00",
  fontSize: 13,
});

export const markdown = style({
  maxWidth: "72ch",
  marginTop: 12,
  color: "#25334a",
  fontSize: 13,
  lineHeight: 1.8,
  overflowWrap: "anywhere",
});

globalStyle(`${markdown} :is(h1, h2, h3)`, {
  margin: "18px 0 4px",
  color: "#172033",
  fontWeight: 800,
  lineHeight: 1.5,
});
globalStyle(`${markdown} h1`, { fontSize: 16 });
globalStyle(`${markdown} h2`, { fontSize: 14 });
globalStyle(`${markdown} h3`, { fontSize: 13 });
globalStyle(`${markdown} > :first-child`, { marginTop: 0 });
globalStyle(`${markdown} p`, { margin: "4px 0" });
globalStyle(`${markdown} ul`, { margin: "4px 0", paddingLeft: 20 });
globalStyle(`${markdown} a`, { color: "#1f57d6" });
globalStyle(`${markdown} blockquote`, {
  margin: "8px 0",
  paddingLeft: 12,
  borderLeft: "3px solid #c9d8f5",
  color: "#4d5c72",
});
globalStyle(`${markdown} pre`, {
  overflow: "auto",
  padding: 10,
  borderRadius: 6,
  background: "#f4f7fb",
});

export const editor = style({ display: "grid", gap: 10, marginTop: 12 });

export const textarea = style({
  width: "100%",
  minHeight: 280,
  boxSizing: "border-box",
  padding: 12,
  border: "1px solid #cfd9e8",
  borderRadius: 8,
  color: "#25334a",
  font: "inherit",
  fontSize: 13,
  lineHeight: 1.7,
  resize: "vertical",
  selectors: { "&:focus": { borderColor: "#7aa7ff", outline: "2px solid #dbe7ff" } },
});

export const previewBox = style({
  minHeight: 280,
  boxSizing: "border-box",
  marginTop: 0,
  padding: 12,
  border: "1px solid #dfe6ef",
  borderRadius: 8,
});

export const conflict = style({
  display: "grid",
  justifyItems: "start",
  gap: 6,
  padding: "10px 12px",
  border: "1px solid #f3d9a4",
  borderRadius: 8,
  background: "#fff9ec",
  color: "#5f3d05",
  fontSize: 13,
});

export const actions = style({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 8,
});

export const hint = style({ flex: 1, minWidth: 120, color: "#66758b", fontSize: 12 });

export const category = style({
  margin: "14px 0 2px",
  color: "#66758b",
  fontSize: 11,
  fontWeight: 700,
});

export const linkList = style({ margin: 0, padding: 0, listStyle: "none" });

export const linkRow = style({
  display: "flex",
  alignItems: "center",
  gap: 6,
  margin: "0 -8px",
  borderRadius: 6,
  selectors: { "&:hover": { background: "#f5f8fd" } },
});

export const link = style({
  display: "grid",
  flex: 1,
  minWidth: 0,
  gap: 1,
  padding: "6px 8px",
  borderRadius: 6,
  color: "#1f57d6",
  textDecoration: "none",
  selectors: { "&:focus-visible": { outline: "2px solid #7aa7ff" } },
});

export const linkTitle = style({ fontSize: 13, fontWeight: 700, overflowWrap: "anywhere" });

export const externalIcon = style({
  width: 13,
  height: 13,
  marginLeft: 4,
  color: "#8a99b0",
  verticalAlign: "-1px",
});

export const linkNote = style({ color: "#66758b", fontSize: 12, overflowWrap: "anywhere" });

// タッチ端末にはホバーがないため、操作ボタンを常に表示します。
export const rowActions = style({
  display: "flex",
  flexShrink: 0,
  paddingRight: 4,
  "@media": {
    "(hover: hover)": {
      opacity: 0,
      selectors: { [`${linkRow}:hover &, ${linkRow}:focus-within &`]: { opacity: 1 } },
    },
  },
});

export const iconButton = style({
  display: "grid",
  width: 28,
  height: 28,
  placeItems: "center",
  padding: 0,
  border: 0,
  borderRadius: 6,
  background: "transparent",
  color: "#52627a",
  cursor: "pointer",
  selectors: {
    "&:hover:not(:disabled)": { background: "#e4ecfa", color: "#172033" },
    "&:focus-visible": { outline: "2px solid #7aa7ff" },
    "&:disabled": { opacity: 0.3, cursor: "default" },
  },
});
globalStyle(`${iconButton} svg`, { width: 16, height: 16 });

export const linkForm = style({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) 110px",
  alignItems: "start",
  gap: 10,
  margin: "4px 0 10px",
  padding: 12,
  border: "1px solid #dbe4f0",
  borderRadius: 8,
  background: "#f8fafd",
});

export const wideField = style({ gridColumn: "1 / -1" });

export const field = style({
  display: "grid",
  gap: 4,
  color: "#4b5a70",
  fontSize: 12,
  fontWeight: 700,
});
globalStyle(`${field} :is(input, select)`, {
  width: "100%",
  height: 34,
  boxSizing: "border-box",
  padding: "0 10px",
  border: "1px solid #cfd9e8",
  borderRadius: 6,
  background: "#fff",
  color: "#25334a",
  font: "inherit",
  fontSize: 13,
  fontWeight: 500,
});
globalStyle(`${field} [aria-invalid="true"]`, { borderColor: "#d9480f" });
