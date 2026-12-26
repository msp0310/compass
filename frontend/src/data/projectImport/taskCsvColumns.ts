import type { TaskCsvColumn, TaskCsvImportMapping } from "./types";

export const taskCsvRequiredColumns: TaskCsvColumn[] = ["title", "start", "end"];

export const taskCsvColumnLabels: Record<TaskCsvColumn, string> = {
  assignees: "担当者",
  dependencies: "依存",
  effortHours: "工数",
  end: "終了日",
  id: "ID",
  parentId: "親ID",
  progress: "進捗",
  start: "開始日",
  status: "状態",
  title: "タスク名",
  type: "種別",
};

const taskCsvHeaderAliases: Record<TaskCsvColumn, string[]> = {
  assignees: ["担当者", "担当", "担当者ID", "assignees", "assigneeIds"],
  dependencies: ["依存", "依存ID", "先行", "先行タスク", "dependencies"],
  effortHours: ["工数", "工数h", "工数(h)", "時間", "effortHours"],
  end: ["終了日", "終了", "期限", "end", "endDate"],
  id: ["ID", "id", "taskId", "task_id", "タスクID"],
  parentId: ["親ID", "親", "上位ID", "parentId", "parent_id", "parent"],
  progress: ["進捗", "進捗率", "progress"],
  start: ["開始日", "開始", "start", "startDate"],
  status: ["状態", "ステータス", "status"],
  title: ["タスク名", "名称", "件名", "title", "name"],
  type: ["種別", "タスク種別", "type"],
};

export function buildTaskCsvColumns(headerRow: string[]): Partial<Record<TaskCsvColumn, number>> {
  const normalizedAliases = Object.fromEntries(
    Object.entries(taskCsvHeaderAliases).map(([column, aliases]) => [
      column,
      new Set(aliases.map(normalizeCsvHeader)),
    ]),
  ) as Record<TaskCsvColumn, Set<string>>;
  const columns: Partial<Record<TaskCsvColumn, number>> = {};

  headerRow.forEach((header, index) => {
    const normalizedHeader = normalizeCsvHeader(header);
    (Object.keys(normalizedAliases) as TaskCsvColumn[]).forEach((column) => {
      if (columns[column] == null && normalizedAliases[column].has(normalizedHeader)) {
        columns[column] = index;
      }
    });
  });

  return columns;
}

export function normalizeTaskCsvMapping(mapping: TaskCsvImportMapping) {
  return Object.fromEntries(
    Object.entries(mapping).filter(([, index]) => index != null && index >= 0),
  ) as TaskCsvImportMapping;
}

export function normalizeCsvHeader(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");
}
