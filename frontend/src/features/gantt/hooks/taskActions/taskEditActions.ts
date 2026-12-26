import { statusLabels } from "../../../../lib/schedule/taskStatus";
import { updateTaskById } from "../../../../lib/tasks/taskDates";
import { normalizeSummaryTasks } from "../../../../lib/tasks/taskSummary";
import type { ScheduleTask, TaskAssigneeAllocation, TaskStatus } from "../../../../types/schedule";
import type { TaskActionContext } from "./types";

/** 項目編集、担当変更、一括更新の操作を作成します。 */
export function createTaskEditActions({
  canComment,
  canEditPlan,
  canEnterActual,
  calendar,
  calendarAware,
  commitDateChange,
  commitTasks,
  onActivity,
  onUpdateComment,
  onUpdateActual,
  onToast,
  projectMembers,
  tasks,
  getSelectedTaskIdList,
}: TaskActionContext) {
  function getEditableSelectedTasks(taskIdOverride?: string | null) {
    const selectedIds = new Set(getSelectedTaskIdList(taskIdOverride));
    return tasks.filter(
      (task) => selectedIds.has(task.id) && task.type !== "summary" && task.type !== "phase",
    );
  }

  function updateTask(taskId: string, patch: Partial<ScheduleTask>) {
    if (!canEditPlan) {
      if (canComment && Object.keys(patch).every((key) => key === "comments")) {
        onUpdateComment(taskId, { comments: patch.comments });
        return;
      }
      const actualKeys = new Set(["status", "progress", "actualStart", "actualEnd"]);
      if (canEnterActual && Object.keys(patch).every((key) => actualKeys.has(key))) {
        onUpdateActual(taskId, patch);
        return;
      }
      onToast({ title: "計画の編集権限がありません", tone: "warning" });
      return;
    }
    const updater = (current: ScheduleTask[]) =>
      updateTaskById(current, taskId, patch, calendar, calendarAware);
    if (patch.start === undefined && patch.end === undefined) {
      commitTasks(updater);
      return;
    }
    commitDateChange(updater);
  }

  function setTaskDates(taskId: string, patch: Partial<Pick<ScheduleTask, "end" | "start">>) {
    commitDateChange((current) =>
      normalizeSummaryTasks(
        current.map((task) => {
          if (task.id !== taskId) {
            return task;
          }
          const start = patch.start ?? task.start;
          const end = task.type === "milestone" ? start : (patch.end ?? task.end);
          return { ...task, end: end < start ? start : end, start };
        }),
      ),
    );
  }

  function bulkUpdateSelectedStatus(status: TaskStatus, taskIdOverride?: string | null) {
    const editableTasks = getEditableSelectedTasks(taskIdOverride);
    if (editableTasks.length === 0) {
      onToast({ title: "変更できる行がありません", tone: "warning" });
      return;
    }
    commitTasks((current) =>
      editableTasks.reduce(
        (nextTasks, task) =>
          updateTaskById(nextTasks, task.id, { status }, calendar, calendarAware),
        current,
      ),
    );
    onToast({
      detail: `${editableTasks.length}行を${statusLabels[status]}に変更`,
      title: "状態を一括変更しました",
    });
    onActivity({
      category: "task",
      detail: `${editableTasks.length}行を${statusLabels[status]}に変更しました。`,
      taskId: editableTasks[0]?.id,
      title: "状態を一括変更しました",
      tone: "success",
    });
  }

  function bulkUpdateSelectedAssignee(memberId: string, taskIdOverride?: string | null) {
    const editableTasks = getEditableSelectedTasks(taskIdOverride);
    const member = projectMembers.find((item) => item.id === memberId);
    if (editableTasks.length === 0) {
      onToast({ title: "変更できる行がありません", tone: "warning" });
      return;
    }
    commitTasks((current) =>
      editableTasks.reduce(
        (nextTasks, task) =>
          updateTaskById(
            nextTasks,
            task.id,
            { assigneeAllocations: undefined, assigneeIds: [memberId] },
            calendar,
            calendarAware,
          ),
        current,
      ),
    );
    onToast({
      detail: `${editableTasks.length}行を${member?.name ?? memberId}に変更`,
      title: "担当者を一括変更しました",
    });
    onActivity({
      category: "task",
      detail: `${editableTasks.length}行の主担当を${member?.name ?? memberId}に変更しました。`,
      taskId: editableTasks[0]?.id,
      title: "担当者を一括変更しました",
      tone: "success",
    });
  }

  function shareTaskWithMember(taskId: string, memberId: string) {
    const task = tasks.find((item) => item.id === taskId);
    const member = projectMembers.find((item) => item.id === memberId);
    if (!task || task.type === "summary" || task.type === "phase") {
      onToast({ title: "分担できるタスクが見つかりません", tone: "warning" });
      return;
    }
    if (task.assigneeIds.includes(memberId)) {
      onToast({
        detail: `${member?.name ?? memberId} は既に担当に含まれています`,
        title: "配分を確認してください",
        tone: "info",
      });
      return;
    }
    const assigneeIds = [...new Set([...task.assigneeIds, memberId])];
    commitTasks((current) =>
      updateTaskById(
        current,
        taskId,
        { assigneeAllocations: buildEvenAssigneeAllocations(assigneeIds), assigneeIds },
        calendar,
        calendarAware,
      ),
    );
    onToast({
      detail: `${member?.name ?? memberId} を分担に追加`,
      title: "担当を分担しました",
      tone: "success",
    });
    onActivity({
      category: "task",
      detail: `${member?.name ?? memberId} を分担者として追加しました。`,
      taskId,
      title: `担当を分担: ${task.title}`,
      tone: "success",
    });
  }

  return {
    updateTask,
    setTaskDates,
    bulkUpdateSelectedStatus,
    bulkUpdateSelectedAssignee,
    shareTaskWithMember,
  };
}

/** 担当者をできるだけ均等な割合で割り当てます。 */
function buildEvenAssigneeAllocations(assigneeIds: string[]) {
  const ids = [...new Set(assigneeIds)];
  if (ids.length === 0) {
    return undefined;
  }
  const base = Math.floor(100 / ids.length);
  const remainder = 100 - base * ids.length;
  return ids.map(
    (memberId, index): TaskAssigneeAllocation => ({
      memberId,
      percent: base + (index < remainder ? 1 : 0),
    }),
  );
}
