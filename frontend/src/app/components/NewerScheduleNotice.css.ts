import { style } from "@vanilla-extract/css";

export const notice = style({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
  padding: "6px 16px",
  borderBottom: "1px solid #cfe0fb",
  background: "#f2f7ff",
  color: "#1f3b66",
  fontSize: 13,
});
