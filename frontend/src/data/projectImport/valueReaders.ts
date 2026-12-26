import { ProjectImportError } from "./types";

export function assertRecord(value: unknown, label: string): Record<string, unknown> {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    throw new ProjectImportError(`${label} の形式が正しくありません。`);
  }
  return value as Record<string, unknown>;
}

export function readArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new ProjectImportError(`${label} は配列である必要があります。`);
  }
  return value;
}

export function readBoolean(value: unknown, label: string): boolean {
  if (typeof value !== "boolean") {
    throw new ProjectImportError(`${label} はtrue/falseである必要があります。`);
  }
  return value;
}

export function readDate(value: unknown, label: string): string {
  const date = readString(value, label);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new ProjectImportError(`${label} はYYYY-MM-DD形式である必要があります。`);
  }
  return date;
}

export function readNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ProjectImportError(`${label} は数値である必要があります。`);
  }
  return value;
}

export function readString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new ProjectImportError(`${label} は文字列である必要があります。`);
  }
  return value;
}

export function clampProgress(value: number) {
  return Math.min(Math.max(Math.round(value), 0), 100);
}
