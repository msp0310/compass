import type { Member, ScheduleTask, TaskStatus, TaskType } from "../../types/schedule";
import {
  buildTaskCsvColumns,
  normalizeTaskCsvMapping,
  taskCsvColumnLabels,
  taskCsvRequiredColumns,
} from "./taskCsvColumns";
import {
  ProjectImportError,
  type ProjectImportValidation,
  type TaskCsvColumn,
  type TaskCsvImportContext,
  type TaskCsvImportData,
  type TaskCsvImportDraft,
  type TaskCsvImportMapping,
  type TaskCsvImportValidationContext,
} from "./types";
import { validateProjectImportData } from "./validation";
import { clampProgress } from "./valueReaders";
import { getDuplicates, isValidDateKey, uniqueStrings } from "./valueUtils";

export function createTaskCsvImportDraft(source: string): TaskCsvImportDraft {
  const rows = parseCsvRows(source);
  if (rows.length === 0) {
    throw new ProjectImportError("CSVに行がありません。");
  }

  const dataRows = rows.slice(1).filter((row) => !isBlankCsvRow(row));
  if (dataRows.length === 0) {
    throw new ProjectImportError("取り込めるタスク行がありません。");
  }

  return {
    headers: rows[0].map((header) => header.trim()),
    mapping: buildTaskCsvColumns(rows[0]),
    rows: dataRows,
    sourceRows: dataRows.length,
  };
}

export function parseTaskCsvImportFromDraft(
  draft: TaskCsvImportDraft,
  context: TaskCsvImportContext,
  mapping: TaskCsvImportMapping = draft.mapping,
): TaskCsvImportData {
  const columns = normalizeTaskCsvMapping(mapping);
  const missingRequiredColumns = taskCsvRequiredColumns.filter((column) => columns[column] == null);
  if (missingRequiredColumns.length > 0) {
    throw new ProjectImportError(
      `CSVに必要な列がありません: ${missingRequiredColumns
        .map((column) => taskCsvColumnLabels[column])
        .join(", ")}`,
    );
  }

  const duplicateMappedHeaders = getDuplicates(
    Object.values(columns)
      .filter((index): index is number => index != null)
      .map((index) => draft.headers[index] ?? `${index + 1}列目`),
  );
  if (duplicateMappedHeaders.length > 0) {
    throw new ProjectImportError(
      `同じCSV列が複数フィールドに割り当てられています: ${duplicateMappedHeaders.join(", ")}`,
    );
  }

  const memberLookup = createMemberLookup(context.members);
  const tasks = draft.rows.map((row, index) =>
    parseTaskCsvRow(row, index + 2, columns, memberLookup),
  );

  if (tasks.length === 0) {
    throw new ProjectImportError("取り込めるタスク行がありません。");
  }

  return {
    sourceRows: tasks.length,
    tasks,
  };
}

export function validateTaskCsvImportData(
  data: TaskCsvImportData,
  context: TaskCsvImportValidationContext,
): ProjectImportValidation {
  return validateProjectImportData({
    calendar: context.calendar,
    members: context.members,
    project: context.project,
    tasks: data.tasks,
  });
}

const taskCsvStatusMap: Record<string, TaskStatus> = {
  delayed: "delayed",
  done: "done",
  inprogress: "inProgress",
  notstarted: "notStarted",
  作業中: "inProgress",
  完了: "done",
  未開始: "notStarted",
  未着手: "notStarted",
  済: "done",
  着手: "inProgress",
  進行中: "inProgress",
  遅れ: "delayed",
  遅延: "delayed",
};

const taskCsvTypeMap: Record<string, TaskType> = {
  milestone: "milestone",
  phase: "phase",
  summary: "summary",
  task: "task",
  サマリー: "summary",
  タスク: "task",
  フェーズ: "phase",
  マイルストーン: "milestone",
  作業: "task",
  工程: "phase",
  親: "summary",
};

const taskCsvPalette = ["#89b7ff", "#9addb8", "#ffc184", "#c7d2fe", "#8bd4d2"];

const taskCsvTypeColors: Record<TaskType, string> = {
  milestone: "#f7933d",
  phase: "#0ea5a3",
  summary: "#5865e8",
  task: taskCsvPalette[0],
};

function parseTaskCsvRow(
  row: string[],
  rowNumber: number,
  columns: Partial<Record<TaskCsvColumn, number>>,
  memberLookup: Map<string, string>,
): ScheduleTask {
  const id = readCsvCell(row, columns, "id") || `csv-${rowNumber - 1}`;
  const title = readRequiredCsvCell(row, columns, "title", rowNumber);
  const type = readCsvTaskType(readCsvCell(row, columns, "type"), rowNumber);
  const start = readCsvDate(
    readRequiredCsvCell(row, columns, "start", rowNumber),
    rowNumber,
    "開始日",
  );
  const endValue = readRequiredCsvCell(row, columns, "end", rowNumber);
  const end = readCsvDate(endValue, rowNumber, "終了日");
  const status = readCsvTaskStatus(readCsvCell(row, columns, "status"), rowNumber);
  const progress = readCsvProgress(readCsvCell(row, columns, "progress"), status, rowNumber);
  const effortHours = readCsvOptionalNumber(
    readCsvCell(row, columns, "effortHours"),
    rowNumber,
    "工数",
  );
  const assigneeIds = uniqueStrings(
    splitCsvList(readCsvCell(row, columns, "assignees")).map(
      (token) => memberLookup.get(normalizeLookupToken(token)) ?? token,
    ),
  );
  const dependencies = uniqueStrings(splitCsvList(readCsvCell(row, columns, "dependencies")));

  return {
    assigneeIds,
    color: getTaskCsvColor(type, rowNumber),
    dependencies,
    effortHours,
    end,
    expanded: type === "summary" || type === "phase" ? true : undefined,
    id,
    parentId: readCsvCell(row, columns, "parentId") || null,
    progress,
    start,
    status,
    title,
    type,
  };
}

function parseCsvRows(source: string): string[][] {
  const text = source.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let cellTouched = false;
  let inQuotes = false;

  function pushCell() {
    row.push(cell);
    cell = "";
    cellTouched = false;
  }

  function pushRow() {
    pushCell();
    if (!isBlankCsvRow(row)) {
      rows.push(row);
    }
    row = [];
  }

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      cellTouched = true;
      continue;
    }

    if (char === '"' && !cellTouched && cell === "") {
      inQuotes = true;
      cellTouched = true;
      continue;
    }
    if (char === ",") {
      pushCell();
      continue;
    }
    if (char === "\r" || char === "\n") {
      pushRow();
      if (char === "\r" && text[index + 1] === "\n") {
        index += 1;
      }
      continue;
    }

    cell += char;
    cellTouched = true;
  }

  if (inQuotes) {
    throw new ProjectImportError("CSVの引用符が閉じていません。");
  }
  if (cellTouched || cell.length > 0 || row.length > 0) {
    pushRow();
  }

  return rows;
}

function readCsvCell(
  row: string[],
  columns: Partial<Record<TaskCsvColumn, number>>,
  column: TaskCsvColumn,
) {
  const index = columns[column];
  return index == null ? "" : (row[index] ?? "").trim();
}

function readRequiredCsvCell(
  row: string[],
  columns: Partial<Record<TaskCsvColumn, number>>,
  column: TaskCsvColumn,
  rowNumber: number,
) {
  const value = readCsvCell(row, columns, column);
  if (value === "") {
    throw new ProjectImportError(`CSV ${rowNumber}行目の${taskCsvColumnLabels[column]}が空です。`);
  }
  return value;
}

function readCsvDate(value: string, rowNumber: number, label: string) {
  const normalized = value
    .trim()
    .replaceAll("/", "-")
    .replaceAll(".", "-")
    .replace("年", "-")
    .replace("月", "-")
    .replace(/日$/, "");
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(normalized);
  if (!match) {
    throw new ProjectImportError(`CSV ${rowNumber}行目の${label}はYYYY-MM-DD形式にしてください。`);
  }
  const [, year, month, day] = match;
  const date = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  if (!isValidDateKey(date)) {
    throw new ProjectImportError(`CSV ${rowNumber}行目の${label}が実在しません。`);
  }
  return date;
}

function readCsvTaskStatus(value: string, rowNumber: number): TaskStatus {
  if (value === "") {
    return "notStarted";
  }
  const status = taskCsvStatusMap[normalizeCsvToken(value)];
  if (!status) {
    throw new ProjectImportError(`CSV ${rowNumber}行目の状態が正しくありません。`);
  }
  return status;
}

function readCsvTaskType(value: string, rowNumber: number): TaskType {
  if (value === "") {
    return "task";
  }
  const type = taskCsvTypeMap[normalizeCsvToken(value)];
  if (!type) {
    throw new ProjectImportError(`CSV ${rowNumber}行目の種別が正しくありません。`);
  }
  return type;
}

function readCsvProgress(value: string, status: TaskStatus, rowNumber: number) {
  if (value === "") {
    return status === "done" ? 100 : 0;
  }
  const parsed = Number(value.replace("%", "").trim());
  if (!Number.isFinite(parsed)) {
    throw new ProjectImportError(`CSV ${rowNumber}行目の進捗は数値にしてください。`);
  }
  return clampProgress(parsed);
}

function readCsvOptionalNumber(value: string, rowNumber: number, label: string) {
  if (value === "") {
    return undefined;
  }
  const parsed = Number(
    value.replaceAll(",", "").replace(/[hH]/g, "").replaceAll("時間", "").trim(),
  );
  if (!Number.isFinite(parsed)) {
    throw new ProjectImportError(`CSV ${rowNumber}行目の${label}は数値にしてください。`);
  }
  return parsed;
}

function splitCsvList(value: string) {
  return value
    .split(/[/,、;；\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function createMemberLookup(members: Member[]) {
  const lookup = new Map<string, string>();
  members.forEach((member) => {
    [member.id, member.name, member.initials].forEach((value) => {
      lookup.set(normalizeLookupToken(value), member.id);
    });
  });
  return lookup;
}

function getTaskCsvColor(type: TaskType, rowNumber: number) {
  if (type !== "task") {
    return taskCsvTypeColors[type];
  }
  return taskCsvPalette[(rowNumber - 2) % taskCsvPalette.length];
}

export function normalizeCsvToken(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");
}

function normalizeLookupToken(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, "");
}

function isBlankCsvRow(row: string[]) {
  return row.every((cell) => cell.trim() === "");
}
