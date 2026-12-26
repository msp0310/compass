import {
  moveTaskByDays,
  moveTaskSubtreesByDays,
  resizeTaskByDays,
} from "../../../../lib/tasks/taskDates";
import type { ScheduleTask } from "../../../../types/schedule";
import type { TaskActionContext } from "./types";

/** タスク日程の移動と期間変更の操作を作成します。 */
export function createTaskScheduleActions({
  calendar,
  calendarAware,
  commitDateChange,
  onActivity,
  onToast,
  tasks,
  getSelectedTaskIdList,
}: TaskActionContext) {
  function moveTask(taskId: string, deltaDays: number) {
    const task = tasks.find((item) => item.id === taskId);
    const updater = (current: ScheduleTask[]) =>
      moveTaskByDays(current, taskId, deltaDays, calendar, calendarAware);
    commitDateChange(updater, () => {
      if (!task || deltaDays === 0) {
        return;
      }
      onActivity({
        category: "task",
        detail: `${Math.abs(deltaDays)}日${deltaDays > 0 ? "後ろ" : "前"}へ移動`,
        taskId,
        title: `日程を移動: ${task.title}`,
        tone: "info",
      });
    });
  }

  function shiftSelectedTasksByDays(deltaDays: number, taskIdOverride?: string | null) {
    const selectedIds = getSelectedTaskIdList(taskIdOverride);
    const selectedSet = new Set(selectedIds);
    const movableTasks = tasks.filter(
      (task) => selectedSet.has(task.id) && task.type !== "summary",
    );
    if (movableTasks.length === 0) {
      onToast({ title: "移動できる行がありません", tone: "warning" });
      return;
    }
    const direction = deltaDays > 0 ? "後ろ" : "前";
    const updater = (current: ScheduleTask[]) =>
      moveTaskSubtreesByDays(current, selectedIds, deltaDays, calendar, calendarAware);
    commitDateChange(updater, () => {
      onToast({
        detail: `${movableTasks.length}行を${Math.abs(deltaDays)}日${direction}へ移動`,
        title: "日付を一括移動しました",
        tone: "info",
      });
      onActivity({
        category: "task",
        detail: `${movableTasks.length}行を${Math.abs(deltaDays)}日${direction}へ移動しました。`,
        taskId: movableTasks[0]?.id,
        title: "日付を一括移動しました",
        tone: "info",
      });
    });
  }

  function resizeTask(taskId: string, edge: "start" | "end", deltaDays: number) {
    const task = tasks.find((item) => item.id === taskId);
    const updater = (current: ScheduleTask[]) => resizeTaskByDays(current, taskId, edge, deltaDays);
    commitDateChange(updater, () => {
      if (!task || deltaDays === 0) {
        return;
      }
      onActivity({
        category: "task",
        detail: `${edge === "start" ? "開始日" : "終了日"}を${Math.abs(deltaDays)}日${deltaDays > 0 ? "後ろ" : "前"}へ調整しました。`,
        taskId,
        title: `期間を変更: ${task.title}`,
        tone: "info",
      });
    });
  }

  return { moveTask, shiftSelectedTasksByDays, resizeTask };
}
