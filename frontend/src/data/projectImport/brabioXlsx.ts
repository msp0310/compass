import type { Member, TaskStatus, TaskType } from "../../types/schedule";
import { normalizeCsvToken } from "./taskCsv";
import { normalizeCsvHeader, taskCsvColumnLabels } from "./taskCsvColumns";
import {
  type BrabioXlsxImportData,
  ProjectImportError,
  type TaskCsvColumn,
  type TaskCsvImportMapping,
} from "./types";
import { clampProgress } from "./valueReaders";

/** BrabioのXLSXを読み込み、確認画面へ渡す中間データを作成します。 */
export async function createBrabioXlsxImportDraft(file: File): Promise<BrabioXlsxImportData> {
  const xlsx = await import("@e965/xlsx");
  const workbook = xlsx.read(await file.arrayBuffer(), { cellDates: true, type: "array" });
  const [firstSheetName] = workbook.SheetNames;
  if (!firstSheetName) {
    throw new ProjectImportError("Brabio XLSXにシートがありません。");
  }
  const rows = xlsx.utils.sheet_to_json<unknown[]>(workbook.Sheets[firstSheetName], {
    blankrows: false,
    defval: "",
    header: 1,
    raw: true,
  });
  const headerIndex = findBrabioHeaderRow(rows);
  if (headerIndex < 0) {
    throw new ProjectImportError("Brabioのタスク一覧ヘッダーが見つかりません。");
  }

  const header = rows[headerIndex].map((value) => String(value).trim());
  const columns = getBrabioColumns(header);
  const taskRows = rows
    .slice(headerIndex + 1)
    .map((row, index) => readBrabioRow(row, index + headerIndex + 3, columns))
    .filter((row): row is BrabioRawTaskRow => row !== null);

  if (taskRows.length === 0) {
    throw new ProjectImportError("Brabio XLSXに取り込めるタスク行がありません。");
  }

  const memberResult = collectBrabioMembers(taskRows);
  const convertedRows = convertBrabioRowsToTaskRows(taskRows, memberResult.memberIdByName);
  const warnings = [...memberResult.warnings, ...convertedRows.warnings];

  return {
    draft: {
      headers: brabioTaskImportHeaders,
      mapping: brabioTaskImportMapping,
      rows: convertedRows.rows,
      sourceRows: convertedRows.rows.length,
    },
    members: memberResult.members,
    projectTitle: taskRows.find((row) => row.type === "project")?.title ?? null,
    warnings,
  };
}

type BrabioColumnKey =
  | "assigneeIds"
  | "assignees"
  | "completedAt"
  | "end"
  | "id"
  | "outline"
  | "progress"
  | "status"
  | "situation"
  | "start"
  | "title"
  | "type";

type BrabioRawTaskRow = {
  assigneeIds: string[];
  assignees: string[];
  completedAt: string;
  end: string;
  id: string;
  outline: number;
  progress: number;
  rowNumber: number;
  situation: string;
  start: string;
  status: string;
  title: string;
  type: string;
};

type BrabioResolvedTaskRow = BrabioRawTaskRow & {
  end: string;
  parentId: string | null;
  start: string;
  taskId: string;
  taskType: TaskType;
};

const brabioColumnAliases: Record<BrabioColumnKey, string[]> = {
  assigneeIds: ["メンバーID", "担当者ID"],
  assignees: ["メンバー", "担当者", "担当"],
  completedAt: ["完了日"],
  end: ["〆切日", "締切日", "終了日", "期限"],
  id: ["ID", "タスクID"],
  outline: ["アウトライン", "階層"],
  progress: ["進捗率", "進捗"],
  situation: ["状況"],
  start: ["開始日"],
  status: ["ステータス", "状態"],
  title: ["タイトル", "タスク名"],
  type: ["タイプ", "種別"],
};

const brabioTaskImportColumns: TaskCsvColumn[] = [
  "id",
  "parentId",
  "type",
  "title",
  "status",
  "start",
  "end",
  "progress",
  "assignees",
  "effortHours",
  "dependencies",
];

const brabioTaskImportHeaders = brabioTaskImportColumns.map(
  (column) => taskCsvColumnLabels[column],
);

const brabioTaskImportMapping = Object.fromEntries(
  brabioTaskImportColumns.map((column, index) => [column, index]),
) as TaskCsvImportMapping;

const brabioMemberPalette = [
  "#675df6",
  "#ff7a8a",
  "#35b979",
  "#2f80ed",
  "#8b70f6",
  "#0ea5a3",
  "#f7933d",
  "#64748b",
];

function findBrabioHeaderRow(rows: unknown[][]) {
  return rows.findIndex((row) => {
    const normalized = new Set(row.map((cell) => normalizeCsvHeader(String(cell))));
    return (
      normalized.has(normalizeCsvHeader("タイプ")) &&
      normalized.has(normalizeCsvHeader("アウトライン")) &&
      normalized.has(normalizeCsvHeader("タイトル"))
    );
  });
}

function getBrabioColumns(header: string[]) {
  const columns = {} as Record<BrabioColumnKey, number>;
  const normalizedHeader = header.map(normalizeCsvHeader);
  (Object.keys(brabioColumnAliases) as BrabioColumnKey[]).forEach((key) => {
    const index = brabioColumnAliases[key]
      .map(normalizeCsvHeader)
      .map((alias) => normalizedHeader.indexOf(alias))
      .find((candidate) => candidate >= 0);
    if (index != null && index >= 0) {
      columns[key] = index;
    }
  });

  (["type", "outline", "id", "title"] as BrabioColumnKey[]).forEach((key) => {
    if (columns[key] == null) {
      throw new ProjectImportError(
        `Brabio XLSXに必要な列がありません: ${brabioColumnAliases[key][0]}`,
      );
    }
  });

  return columns;
}

function readBrabioRow(
  row: unknown[],
  rowNumber: number,
  columns: Record<BrabioColumnKey, number>,
): BrabioRawTaskRow | null {
  const type = readBrabioCell(row, columns.type);
  const title = readBrabioCell(row, columns.title);
  if (!type || !title) {
    return null;
  }
  const outline = readBrabioOutline(readBrabioCell(row, columns.outline), rowNumber);

  return {
    assigneeIds: splitBrabioList(readBrabioCell(row, columns.assigneeIds)),
    assignees: splitBrabioList(readBrabioCell(row, columns.assignees)),
    completedAt: readBrabioDateCell(row[columns.completedAt]),
    end: readBrabioDateCell(row[columns.end]),
    id: readBrabioCell(row, columns.id) || `row-${rowNumber}`,
    outline,
    progress: readBrabioProgress(readBrabioCell(row, columns.progress)),
    rowNumber,
    situation: readBrabioCell(row, columns.situation),
    start: readBrabioDateCell(row[columns.start]),
    status: readBrabioCell(row, columns.status),
    title,
    type,
  };
}

function readBrabioCell(row: unknown[], index: number | undefined) {
  if (index == null) {
    return "";
  }
  const value = row[index];
  if (value == null) {
    return "";
  }
  if (value instanceof Date) {
    return formatDateKey(value);
  }
  return String(value).trim();
}

function readBrabioOutline(value: string, rowNumber: number) {
  const outline = Number(value);
  if (!Number.isInteger(outline) || outline < 0) {
    throw new ProjectImportError(`Brabio XLSX ${rowNumber}行目のアウトラインが正しくありません。`);
  }
  return outline;
}

function readBrabioDateCell(value: unknown) {
  if (value == null || value === "") {
    return "";
  }
  if (value instanceof Date) {
    return formatDateKey(value);
  }
  const text = String(value).trim();
  if (!text) {
    return "";
  }
  const normalized = text
    .replaceAll("/", "-")
    .replaceAll(".", "-")
    .replace("年", "-")
    .replace("月", "-")
    .replace(/日$/, "");
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(normalized);
  if (!match) {
    return "";
  }
  const [, year, month, day] = match;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function readBrabioProgress(value: string) {
  if (!value) {
    return 0;
  }
  const parsed = Number(value.replace("%", "").trim());
  return Number.isFinite(parsed) ? clampProgress(parsed) : 0;
}

function collectBrabioMembers(taskRows: BrabioRawTaskRow[]) {
  const membersByName = new Map<string, Member>();
  const warnings: string[] = [];
  taskRows.forEach((row) => {
    row.assignees.forEach((name, index) => {
      if (membersByName.has(name)) {
        return;
      }
      const brabioId = row.assigneeIds[index] ?? "";
      const id = createBrabioMemberId(name, brabioId, membersByName.size + 1);
      membersByName.set(name, {
        capacityHours: 40,
        color: brabioMemberPalette[membersByName.size % brabioMemberPalette.length],
        id,
        initials: createBrabioMemberInitials(name),
        name,
        role: "Brabio移行",
        status: "active",
      });
    });
    if (row.assigneeIds.length > row.assignees.length) {
      warnings.push(
        `${row.title} のメンバーID数がメンバー名数より多いため、余ったIDは無視しました。`,
      );
    }
  });
  return {
    memberIdByName: new Map([...membersByName].map(([name, member]) => [name, member.id])),
    members: [...membersByName.values()],
    warnings,
  };
}

function convertBrabioRowsToTaskRows(
  taskRows: BrabioRawTaskRow[],
  memberIdByName: Map<string, string>,
) {
  const taskIdsByOutline = new Map<number, string>();
  const resolvedRows: BrabioResolvedTaskRow[] = [];
  const warnings: string[] = [];
  const projectStart =
    taskRows
      .map((row) => row.start)
      .filter(Boolean)
      .toSorted()[0] ?? todayKey();
  const projectEnd =
    taskRows
      .map((row) => row.end || row.completedAt || row.start)
      .filter(Boolean)
      .toSorted()
      .at(-1) ?? projectStart;

  taskRows.forEach((row) => {
    const taskId = createBrabioTaskId(row.id);
    const taskType = readBrabioTaskType(row.type, row.outline);
    const parentId = row.outline === 0 ? null : (taskIdsByOutline.get(row.outline - 1) ?? null);
    let { start } = row;
    let { end } = row;
    if (!start && !end && row.completedAt) {
      start = row.completedAt;
      end = row.completedAt;
    }
    if (start && !end) {
      end = start;
    }
    if (!start && end) {
      start = end;
    }
    if (!start || !end) {
      const parent = parentId
        ? resolvedRows.find((candidate) => candidate.taskId === parentId)
        : null;
      start = parent?.start ?? projectStart;
      end = parent?.end ?? projectEnd;
      warnings.push(
        `${row.title} は開始日または〆切日が空のため、${start} - ${end} で補完しました。`,
      );
    }
    if (end < start) {
      warnings.push(`${row.title} の〆切日が開始日より前のため、開始日に合わせました。`);
      end = start;
    }

    taskIdsByOutline.set(row.outline, taskId);
    [...taskIdsByOutline.keys()]
      .filter((outline) => outline > row.outline)
      .forEach((outline) => taskIdsByOutline.delete(outline));

    resolvedRows.push({
      ...row,
      end,
      parentId,
      start,
      taskId,
      taskType,
    });
  });

  return {
    rows: resolvedRows.map((row) => {
      const assignees = row.assignees
        .map((name) => memberIdByName.get(name) ?? "")
        .filter(Boolean)
        .join("\n");
      return [
        row.taskId,
        row.parentId ?? "",
        row.taskType,
        row.title,
        readBrabioTaskStatus(row.status, row.situation, row.progress),
        row.start,
        row.end,
        String(row.progress),
        assignees,
        "",
        "",
      ];
    }),
    warnings,
  };
}

function readBrabioTaskType(type: string, outline: number): TaskType {
  const normalized = normalizeCsvToken(type);
  if (normalized === "project") {
    return "summary";
  }
  if (normalized === "folder") {
    return outline <= 1 ? "phase" : "summary";
  }
  if (normalized === "milestone" || normalized === "マイルストーン") {
    return "milestone";
  }
  return "task";
}

function readBrabioTaskStatus(status: string, situation: string, progress: number): TaskStatus {
  const normalized = normalizeCsvToken(status || situation);
  if (normalized.includes("完了") || progress >= 100) {
    return "done";
  }
  if (normalized.includes("遅") || normalized.includes("delay")) {
    return "delayed";
  }
  if (normalized.includes("着手") || normalized.includes("進行") || progress > 0) {
    return "inProgress";
  }
  return "notStarted";
}

function createBrabioTaskId(sourceId: string) {
  return `brabio-${sourceId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

function createBrabioMemberId(name: string, brabioId: string, fallbackIndex: number) {
  const source = brabioId || `${fallbackIndex}-${name}`;
  return `brabio-member-${source.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

function createBrabioMemberInitials(name: string) {
  const compact = name.replace(/\s+/g, "");
  return (compact.slice(0, 2) || "BR").toUpperCase();
}

function splitBrabioList(value: string) {
  return value
    .split(/\r?\n|,|、|;|；|\//)
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function todayKey() {
  return formatDateKey(new Date());
}
