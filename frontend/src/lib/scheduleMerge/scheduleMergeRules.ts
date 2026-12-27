import type { Member, ScheduleTask } from "../../types/schedule";
import { formatShortDate } from "../schedule/dates";
import { statusLabels } from "../schedule/taskStatus";
import type { FieldGroup, ListRules, MergeItem, MergeRules } from "./threeWayMerge";

const maxTextLength = 60;
const issueStatusLabels: Record<string, string> = {
  blocked: "保留",
  closed: "クローズ",
  inProgress: "対応中",
  open: "未対応",
  resolved: "解決済み",
};
const issuePriorityLabels: Record<string, string> = {
  critical: "緊急",
  high: "高",
  low: "低",
  medium: "中",
};
const roleLabels: Record<string, string> = {
  member: "メンバー",
  owner: "PM / オーナー",
  planner: "PL / 計画編集",
  viewer: "閲覧者",
};

function formatText(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text) {
    return "未設定";
  }
  return text.length > maxTextLength ? `${text.slice(0, maxTextLength)}…` : text;
}

function formatRange(start: unknown, end: unknown) {
  if (!start && !end) {
    return "未設定";
  }
  const [from, to] = [start, end].map((date) => (date ? formatShortDate(String(date)) : "未設定"));
  return from === to ? from : `${from}〜${to}`;
}

function field(name: string, label: string, format: (value: unknown) => string = formatText) {
  return { fields: [name], format: (item: MergeItem) => format(item[name]), label };
}

const byId = (item: MergeItem) => String(item.id);
const scheduleGroup: FieldGroup = {
  fields: ["start", "end"],
  format: (item) => formatRange(item.start, item.end),
  label: "日程",
};
const periodGroup: FieldGroup = {
  fields: ["startDate", "endDate"],
  format: (item) => formatRange(item.startDate, item.endDate),
  label: "期間",
};

/** タスクの統合規則です。子を持つ親行の日程と進捗は後で再集計するため、比較に使いません。 */
export function createTaskRules(members: Member[], isRollup: (id: string) => boolean): ListRules {
  const nameById = new Map(members.map((member) => [member.id, member.name]));
  const derivedFields = new Set(["end", "expanded", "progress", "start", "status"]);
  return {
    getId: byId,
    getTitle: (item) => formatText(item.title),
    groups: [
      scheduleGroup,
      {
        fields: ["status", "progress", "actualStart", "actualEnd"],
        format: (item) =>
          [
            statusLabels[item.status as ScheduleTask["status"]],
            `${Number(item.progress ?? 0)}%`,
            item.actualStart || item.actualEnd
              ? `実績 ${formatRange(item.actualStart, item.actualEnd)}`
              : null,
          ]
            .filter(Boolean)
            .join(" / "),
        label: "状態・進捗",
      },
      {
        fields: ["assigneeIds", "assigneeAllocations"],
        format: (item) => {
          const allocations = new Map(
            ((item.assigneeAllocations ?? []) as { memberId: string; percent: number }[]).map(
              (allocation) => [allocation.memberId, allocation.percent],
            ),
          );
          return (
            ((item.assigneeIds ?? []) as string[])
              .map((id) => {
                const percent = allocations.get(id);
                return `${nameById.get(id) ?? id}${percent == null ? "" : ` ${percent}%`}`;
              })
              .join("、") || "未設定"
          );
        },
        label: "担当",
      },
      {
        fields: ["baselineStart", "baselineEnd", "baselineCapturedAt"],
        format: (item) => formatRange(item.baselineStart, item.baselineEnd),
        label: "基準計画",
      },
      field("title", "タスク名"),
      field("description", "説明"),
      field("effortHours", "予定工数", (value) => (value == null ? "未設定" : `${String(value)}h`)),
      field("parentId", "階層", (value) => (value ? "別の工程の下" : "最上位")),
      field("type", "種類"),
      field("color", "色"),
    ],
    lists: {
      checklist: {
        getId: byId,
        getTitle: (item) => formatText(item.label),
        groups: [
          field("done", "チェック", (value) => (value ? "完了" : "未完了")),
          field("label", "チェック項目"),
        ],
      },
      comments: {
        getId: byId,
        getTitle: () => "コメント",
        groups: [field("body", "コメント")],
        latestFields: ["attachments"],
      },
      links: {
        getId: byId,
        getTitle: (item) => formatText(item.label),
        groups: [field("label", "リンク名"), field("url", "URL")],
      },
    },
    mineFields: ["expanded"],
    sets: ["dependencies"],
    toComparable: (item) =>
      Object.fromEntries(
        Object.entries(item).filter(([key]) =>
          isRollup(byId(item)) ? !derivedFields.has(key) : key !== "expanded",
        ),
      ),
  };
}

export const issueRules: ListRules = {
  getId: byId,
  getTitle: (item) => `課題: ${formatText(item.title)}`,
  groups: [
    {
      fields: ["status", "closedAt"],
      format: (item) => issueStatusLabels[String(item.status)] ?? formatText(item.status),
      label: "状態",
    },
    field("title", "件名"),
    field("body", "内容"),
    field("priority", "優先度", (value) => issuePriorityLabels[String(value)] ?? formatText(value)),
    field("dueDate", "期限", (value) => formatRange(value, value)),
    field("type", "種類"),
    field("github", "GitHub連携", (value) => (value ? "設定あり" : "未設定")),
  ],
  latestFields: ["attachments", "createdAt"],
  lists: {
    replies: {
      getId: byId,
      getTitle: () => "返信",
      groups: [field("body", "返信")],
      latestFields: ["attachments"],
      newerFields: ["updatedAt"],
    },
  },
  newerFields: ["updatedAt"],
  sets: ["assigneeIds", "taskIds"],
};

export const workLogRules: ListRules = {
  getId: byId,
  getTitle: (item) => `作業時間: ${formatText(item.summary)}`,
  groups: [
    field("hours", "時間", (value) => `${String(value)}h`),
    field("date", "日付", (value) => formatRange(value, value)),
    field("summary", "内容"),
    field("note", "補足"),
  ],
  // 日報から作られた作業時間は日報が正本のため、案件側の内容では上書きしません。
  isServerOwned: (item) => Boolean(item.dailyReportId),
  latestFields: ["attachments", "createdAt", "createdBy"],
  newerFields: ["updatedAt"],
};

export const memberRules: ListRules = {
  getId: byId,
  getTitle: (item) => `メンバー: ${formatText(item.name)}`,
  groups: [field("name", "名前"), field("role", "職種"), field("capacityHours", "週の稼働時間")],
  latestFields: [
    "loginEmail",
    "permissionRole",
    "loginEnabled",
    "loginCreatedAt",
    "lastLoginAt",
    "passwordChangedAt",
    "passwordResetRequired",
  ],
  lists: {
    availabilityOverrides: {
      getId: byId,
      getTitle: (item) => formatText(item.label),
      groups: [field("label", "休暇"), field("date", "日付")],
    },
  },
};

export const calendarRules: MergeRules = {
  groups: [
    field("name", "カレンダー名"),
    field("workWeek", "稼働曜日", (value) =>
      ((value ?? []) as number[])
        .toSorted((left, right) => left - right)
        .map((day) => "日月火水木金土"[day])
        .join("・"),
    ),
  ],
  latestFields: ["id"],
  lists: {
    holidays: {
      getId: (item) => String(item.date),
      getTitle: (item) => formatRange(item.date, item.date),
      groups: [field("name", "休日名")],
    },
  },
};

export function createProjectRules(members: Member[]): MergeRules {
  const nameById = new Map(members.map((member) => [member.id, member.name]));
  const getMemberName = (item: MergeItem) =>
    nameById.get(String(item.memberId)) ?? String(item.memberId);
  return {
    groups: [
      {
        fields: ["rangeStart", "rangeEnd"],
        format: (item) => formatRange(item.rangeStart, item.rangeEnd),
        label: "案件期間",
      },
      {
        fields: ["lifecycleStatus", "status", "archivedAt"],
        format: (item) =>
          item.status === "archived"
            ? "アーカイブ済み"
            : ({ completed: "完了", inProgress: "進行中", planning: "計画中" }[
                String(item.lifecycleStatus)
              ] ?? "未設定"),
        label: "案件の状態",
      },
      field("nextMilestone", "次のマイルストーン", (value) => {
        const milestone = value as { date?: string; title?: string } | null;
        return `${formatText(milestone?.title)} ${formatRange(milestone?.date, milestone?.date)}`;
      }),
      field("name", "案件名"),
      field("workspace", "表示名"),
      field("projectNo", "プロジェクトNo."),
      field("customerName", "顧客名"),
      field("orderingCompanyName", "発注元"),
      field("teamId", "所属チーム", (value) => (value ? "別のチーム" : "未所属")),
    ],
    latestFields: [
      "externalId",
      "externalSource",
      "externalUrl",
      "projectTypeId",
      "projectTypeName",
      "version",
    ],
    lists: {
      assignments: {
        getId: byId,
        getTitle: (item) => `要員: ${getMemberName(item)}`,
        groups: [
          periodGroup,
          field("allocationPercent", "配分", (value) => `${String(value)}%`),
          field("role", "役割"),
        ],
      },
      memberships: {
        getId: (item) => String(item.memberId),
        getTitle: (item) => `案件メンバー: ${getMemberName(item)}`,
        groups: [field("role", "権限", (value) => roleLabels[String(value)] ?? formatText(value))],
      },
      staffingDemands: {
        getId: byId,
        getTitle: (item) => `必要要員: ${formatText(item.role)}`,
        groups: [periodGroup, field("requiredCount", "人数", (value) => `${String(value)}人`)],
      },
    },
    sets: ["memberIds"],
  };
}
