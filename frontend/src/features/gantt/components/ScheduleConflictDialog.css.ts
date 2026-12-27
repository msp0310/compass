import { style } from "@vanilla-extract/css";

export const bulkActions = style({ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 });

export const list = style({
  display: "grid",
  gap: 10,
  maxHeight: "min(460px, 52vh)",
  marginTop: 12,
  overflowY: "auto",
});

export const item = style({
  display: "grid",
  minWidth: 0,
  gap: 2,
  margin: 0,
  padding: "6px 12px 10px",
  border: "1px solid #dbe4f0",
  borderRadius: 8,
});

export const legend = style({
  padding: "0 4px",
  color: "#172033",
  fontSize: 13,
  fontWeight: 700,
  overflowWrap: "anywhere",
});

export const option = style({
  display: "grid",
  gridTemplateColumns: "auto 76px minmax(0, 1fr)",
  alignItems: "start",
  gap: 8,
  padding: "6px 4px",
  borderRadius: 6,
  cursor: "pointer",
  fontSize: 13,
  selectors: { "&:hover": { background: "#f5f8fc" } },
});

export const optionLabel = style({ color: "#66758b" });

export const optionValue = style({ color: "#172033", fontWeight: 600, overflowWrap: "anywhere" });

export const footer = style({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: 8,
  marginTop: 14,
  color: "#66758b",
  fontSize: 12,
});
