import { style } from "@vanilla-extract/css";

export const warning = style({
  display: "flex",
  alignItems: "center",
  gap: 8,
  marginTop: 12,
  padding: "9px 12px",
  border: "1px solid #f3d9a4",
  borderRadius: 8,
  background: "#fff9ec",
  color: "#7a4b00",
  fontSize: 13,
  fontWeight: 600,
});

export const warningIcon = style({ width: 18, height: 18, flexShrink: 0 });

export const list = style({
  maxHeight: "min(420px, 48vh)",
  margin: "12px 0 0",
  padding: 0,
  overflowY: "auto",
  border: "1px solid #dbe4f0",
  borderRadius: 8,
  listStyle: "none",
});

export const row = style({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) auto 52px",
  alignItems: "center",
  gap: 12,
  padding: "8px 12px",
  selectors: { "& + &": { borderTop: "1px solid #edf1f7" } },
  "@media": {
    "(max-width: 600px)": { gridTemplateColumns: "minmax(0, 1fr) auto" },
  },
});

export const taskCopy = style({
  display: "grid",
  minWidth: 0,
  gap: 2,
  "@media": { "(max-width: 600px)": { gridColumn: "1 / -1" } },
});

export const title = style({
  overflow: "hidden",
  color: "#172033",
  fontSize: 13,
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

export const milestoneIcon = style({
  width: 14,
  height: 14,
  marginRight: 4,
  color: "#d97706",
  verticalAlign: "-2px",
});

export const cause = style({
  overflow: "hidden",
  color: "#66758b",
  fontSize: 11,
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

export const dates = style({
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  color: "#66758b",
  fontSize: 12,
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
});

export const arrow = style({ width: 12, height: 12 });

export const delay = style({
  color: "#b45309",
  fontSize: 12,
  fontStyle: "normal",
  fontVariantNumeric: "tabular-nums",
  fontWeight: 700,
  textAlign: "right",
});

export const held = style({ marginTop: 12, color: "#4b5a70", fontSize: 12 });

export const heldList = style({ margin: "6px 0 0", paddingLeft: 18 });

export const actions = style({
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "flex-end",
  gap: 8,
  marginTop: 14,
});
