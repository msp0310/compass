import type { Member, Project, ScheduleTask } from "../../types/schedule";
import { getTaskAssigneeAllocationMap } from "../schedule/assigneeAllocations";
import { statusLabels } from "../schedule/taskStatus";
import { addChange } from "./fieldChange";
import type { TaskChangeReview, TaskChangeRow, TaskFieldChange } from "./types";

type BuildTaskChangeReviewInput = {
  currentTasks: ScheduleTask[];
  members: Member[];
  projectId?: string;
  projectLabel?: string;
  savedTasks: ScheduleTask[];
};

type ReviewSchedule = {
  members: Member[];
  project: Pick<Project, "id" | "workspace">;
  tasks: ScheduleTask[];
};

type BuildWorkspaceTaskChangeReviewInput = {
  currentSchedules: ReviewSchedule[];
  savedSchedules: ReviewSchedule[];
};

const taskTypeLabels: Record<ScheduleTask["type"], string> = {
  milestone: "マイルストーン",
  phase: "フェーズ",
  summary: "サマリー",
  task: "タスク",
};

export function buildTaskChangeReview({
  currentTasks,
  members,
  projectId,
  projectLabel,
  savedTasks,
}: BuildTaskChangeReviewInput): TaskChangeReview {
  const currentById = new Map(currentTasks.map((task) => [task.id, task]));
  const savedById = new Map(savedTasks.map((task) => [task.id, task]));
  const allIds = new Set([...savedById.keys(), ...currentById.keys()]);
  const rows: TaskChangeRow[] = [];
  const rowIdPrefix = projectId ? `${projectId}:` : "";
  const projectMeta = { projectId, projectLabel };

  allIds.forEach((taskId) => {
    const before = savedById.get(taskId);
    const after = currentById.get(taskId);
    if (!before && after) {
      rows.push({
        assigneeLabel: formatAssignees(after.assigneeIds, members),
        changeCount: 1,
        fields: [
          {
            after: `${after.start} - ${after.end}`,
            before: "-",
            focusTarget: "start",
            label: "期間",
          },
        ],
        id: `${rowIdPrefix}added-${taskId}`,
        kind: "added",
        ...projectMeta,
        taskId,
        title: after.title,
      });
      return;
    }

    if (before && !after) {
      rows.push({
        assigneeLabel: formatAssignees(before.assigneeIds, members),
        changeCount: 1,
        fields: [
          {
            after: "-",
            before: `${before.start} - ${before.end}`,
            focusTarget: "start",
            label: "期間",
          },
        ],
        id: `${rowIdPrefix}removed-${taskId}`,
        kind: "removed",
        ...projectMeta,
        taskId,
        title: before.title,
      });
      return;
    }

    if (!before || !after) {
      return;
    }

    const fields = getTaskFieldChanges(before, after, currentTasks, savedTasks, members);
    if (fields.length === 0) {
      return;
    }
    rows.push({
      assigneeLabel: formatAssignees(after.assigneeIds, members),
      changeCount: fields.length,
      fields,
      id: `${rowIdPrefix}updated-${taskId}`,
      kind: "updated",
      ...projectMeta,
      taskId,
      title: after.title,
    });
  });

  return summarizeTaskChangeRows(rows);
}

export function buildWorkspaceTaskChangeReview({
  currentSchedules,
  savedSchedules,
}: BuildWorkspaceTaskChangeReviewInput): TaskChangeReview {
  const currentByProjectId = new Map(
    currentSchedules.map((schedule) => [schedule.project.id, schedule]),
  );
  const savedByProjectId = new Map(
    savedSchedules.map((schedule) => [schedule.project.id, schedule]),
  );
  const rows: TaskChangeRow[] = [];

  currentSchedules.forEach((currentSchedule) => {
    const savedSchedule = savedByProjectId.get(currentSchedule.project.id);
    rows.push(
      ...buildTaskChangeReview({
        currentTasks: currentSchedule.tasks,
        members: currentSchedule.members,
        projectId: currentSchedule.project.id,
        projectLabel: currentSchedule.project.workspace,
        savedTasks: savedSchedule?.tasks ?? [],
      }).rows,
    );
  });

  savedSchedules.forEach((savedSchedule) => {
    if (currentByProjectId.has(savedSchedule.project.id)) {
      return;
    }
    rows.push(
      ...buildTaskChangeReview({
        currentTasks: [],
        members: savedSchedule.members,
        projectId: savedSchedule.project.id,
        projectLabel: savedSchedule.project.workspace,
        savedTasks: savedSchedule.tasks,
      }).rows,
    );
  });

  return summarizeTaskChangeRows(rows);
}

function summarizeTaskChangeRows(rows: TaskChangeRow[]): TaskChangeReview {
  const addedCount = rows.filter((row) => row.kind === "added").length;
  const removedCount = rows.filter((row) => row.kind === "removed").length;
  const updatedCount = rows.filter((row) => row.kind === "updated").length;
  return {
    addedCount,
    fieldChangeCount: rows.reduce((total, row) => total + row.changeCount, 0),
    removedCount,
    rows,
    totalCount: rows.length,
    updatedCount,
  };
}

function getTaskFieldChanges(
  before: ScheduleTask,
  after: ScheduleTask,
  currentTasks: ScheduleTask[],
  savedTasks: ScheduleTask[],
  members: Member[],
) {
  const changes: TaskFieldChange[] = [];
  addChange(changes, "タスク名", before.title, after.title, "title");
  addChange(changes, "種類", taskTypeLabels[before.type], taskTypeLabels[after.type]);
  addChange(changes, "状態", statusLabels[before.status], statusLabels[after.status], "status");
  addChange(changes, "開始日", before.start, after.start, "start");
  addChange(changes, "終了日", before.end, after.end, "end");
  addChange(changes, "進捗", `${before.progress}%`, `${after.progress}%`, "progress");
  addChange(
    changes,
    "担当",
    formatAssignees(before.assigneeIds, members),
    formatAssignees(after.assigneeIds, members),
    "assignees",
  );
  addChange(
    changes,
    "配分",
    formatAssigneeAllocations(before, members),
    formatAssigneeAllocations(after, members),
    "allocations",
  );
  addChange(
    changes,
    "階層",
    formatParent(before.parentId, savedTasks),
    formatParent(after.parentId, currentTasks),
  );
  addChange(
    changes,
    "依存",
    formatDependencies(before.dependencies ?? [], savedTasks),
    formatDependencies(after.dependencies ?? [], currentTasks),
    "dependencies",
  );
  addChange(
    changes,
    "予定工数",
    formatEffort(before.effortHours),
    formatEffort(after.effortHours),
    "effort",
  );
  addChange(changes, "基準計画", formatBaseline(before), formatBaseline(after), "baseline");
  addChange(
    changes,
    "詳細",
    formatDetailSummary(before),
    formatDetailSummary(after),
    "description",
  );
  return changes;
}

function formatAssignees(assigneeIds: string[], members: Member[]) {
  if (assigneeIds.length === 0) {
    return "未設定";
  }
  return assigneeIds
    .map((id) => {
      const member = members.find((item) => item.id === id);
      return member ? member.initials : id;
    })
    .join(", ");
}

function formatAssigneeAllocations(task: ScheduleTask, members: Member[]) {
  if (task.assigneeIds.length <= 1) {
    return "100%";
  }
  const allocationMap = getTaskAssigneeAllocationMap(task);
  return task.assigneeIds
    .map((id) => {
      const member = members.find((item) => item.id === id);
      return `${member?.initials ?? id} ${Math.round(allocationMap.get(id) ?? 0)}%`;
    })
    .join(", ");
}

function formatParent(parentId: string | null, tasks: ScheduleTask[]) {
  if (!parentId) {
    return "最上位";
  }
  return tasks.find((task) => task.id === parentId)?.title ?? parentId;
}

function formatDependencies(dependencyIds: string[], tasks: ScheduleTask[]) {
  if (dependencyIds.length === 0) {
    return "なし";
  }
  return dependencyIds.map((id) => tasks.find((task) => task.id === id)?.title ?? id).join(" / ");
}

function formatEffort(effortHours?: number) {
  return effortHours == null ? "未設定" : `${effortHours}h`;
}

function formatBaseline(task: ScheduleTask) {
  if (!task.baselineStart || !task.baselineEnd) {
    return "なし";
  }
  return `${task.baselineStart} - ${task.baselineEnd}`;
}

function formatDetailSummary(task: ScheduleTask) {
  const count =
    (task.description?.trim() ? 1 : 0) +
    (task.checklist?.length ?? 0) +
    (task.comments?.length ?? 0) +
    (task.links?.length ?? 0);
  return count === 0 ? "なし" : `${count}件`;
}
