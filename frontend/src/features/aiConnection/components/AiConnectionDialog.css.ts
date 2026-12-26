import { globalStyle, style } from "@vanilla-extract/css";

const border = "1px solid #dbe4f0";

export const note = style({
  margin: "14px 0 4px",
  color: "#4b5a70",
  fontSize: 13,
  lineHeight: 1.7,
});

export const points = style({
  margin: "12px 0",
  paddingLeft: 18,
  color: "#4b5a70",
  fontSize: 13,
  lineHeight: 1.8,
});

export const form = style({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) 90px",
  alignItems: "end",
  gap: 10,
  "@media": { "(max-width: 560px)": { gridTemplateColumns: "minmax(0, 1fr)" } },
});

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

export const checkbox = style({
  display: "flex",
  alignItems: "flex-start",
  gap: 8,
  color: "#25334a",
  fontSize: 13,
  fontWeight: 600,
});
globalStyle(`${checkbox} input`, { width: 16, height: 16, margin: "2px 0 0" });
globalStyle(`${checkbox} small`, {
  display: "block",
  marginTop: 2,
  color: "#66758b",
  fontSize: 12,
  fontWeight: 500,
});
globalStyle(`${form} > button`, { justifySelf: "end", gridColumn: "-2 / -1" });
globalStyle(`${form} > ${checkbox}`, { gridColumn: "1 / -1" });

export const heading = style({
  margin: "20px 0 4px",
  color: "#66758b",
  fontSize: 12,
  fontWeight: 700,
});

export const tokenList = style({ margin: 0, padding: 0, listStyle: "none" });

export const tokenRow = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
  padding: "8px 0",
  selectors: { "& + &": { borderTop: "1px solid #edf1f6" } },
});

export const tokenCopy = style({
  display: "grid",
  minWidth: 0,
  gap: 2,
  color: "#25334a",
  fontSize: 13,
  overflowWrap: "anywhere",
});
globalStyle(`${tokenCopy} small`, { color: "#66758b", fontSize: 12 });

export const setup = style({
  display: "grid",
  gap: 10,
  padding: 14,
  border,
  borderRadius: 8,
  background: "#f8fafd",
  color: "#25334a",
  fontSize: 13,
});

export const clientTabs = style({ display: "flex", gap: 6 });

export const clientTab = style({
  padding: "6px 12px",
  border,
  borderRadius: 6,
  background: "#fff",
  color: "#4b5a70",
  cursor: "pointer",
  fontSize: 12,
  fontWeight: 700,
  selectors: {
    '&[aria-pressed="true"]': {
      borderColor: "#8fb5ff",
      background: "#edf4ff",
      color: "#1450cf",
    },
    "&:focus-visible": { outline: "2px solid #8fb5ff" },
  },
});

export const instruction = style({ margin: 0, color: "#4b5a70", lineHeight: 1.7 });

export const snippet = style({
  width: "100%",
  boxSizing: "border-box",
  padding: 10,
  border,
  borderRadius: 6,
  background: "#fff",
  color: "#25334a",
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  fontSize: 12,
  lineHeight: 1.6,
  overflowWrap: "anywhere",
  resize: "vertical",
});

export const actions = style({
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "flex-end",
  gap: 8,
});
