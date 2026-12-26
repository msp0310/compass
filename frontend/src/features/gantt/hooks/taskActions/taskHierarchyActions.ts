import {
  type TaskSiblingReorderPlacement,
  moveTaskSubtreesToParent,
  moveTaskSubtreesToParentPosition,
  moveTaskSubtreesToSiblingPosition,
  moveTaskSubtreesWithinSiblings,
  outdentTask,
} from "../../../../lib/tasks/taskReorder";
import type { ScheduleTask } from "../../../../types/schedule";
import type { TaskActionContext } from "./types";

function scrollTask(taskId: string) {
  window.requestAnimationFrame(() => {
    document
      .querySelector(`[data-task-id="${taskId}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
}

/** タスクの階層移動と並べ替えの操作を作成します。 */
export function createTaskHierarchyActions({
  commitTasks,
  onActivity,
  onToast,
  selectedTaskId,
  setCollapsedIds,
  tasks,
  visibleRows,
  getSelectedTaskIdList,
}: TaskActionContext) {
  function getSelectedMovableRootIds(taskIds: string[]) {
    const selectedIds = new Set(taskIds);
    const taskById = new Map(tasks.map((task) => [task.id, task]));
    return tasks
      .filter((task) => selectedIds.has(task.id) && task.parentId !== null)
      .filter((task) => {
        let { parentId } = task;
        while (parentId) {
          if (selectedIds.has(parentId)) {
            return false;
          }
          parentId = taskById.get(parentId)?.parentId ?? null;
        }
        return true;
      })
      .map((task) => task.id);
  }

  function indentSelectedTasks() {
    const taskIds = getSelectedTaskIdList();
    if (taskIds.length === 0) {
      return;
    }
    const selectedIds = new Set(taskIds);
    const firstSelectedIndex = visibleRows.findIndex((row) => selectedIds.has(row.id));
    let targetParent: Pick<ScheduleTask, "id" | "title" | "type"> | undefined = undefined;
    for (let index = firstSelectedIndex - 1; index >= 0; index -= 1) {
      const row = visibleRows[index];
      if (!selectedIds.has(row.id) && row.type !== "milestone") {
        targetParent = row;
        break;
      }
    }
    const movableRootIds = getSelectedMovableRootIds(taskIds);
    if (!targetParent || movableRootIds.length === 0) {
      onToast({ title: "階層を下げられる行がありません", tone: "warning" });
      return;
    }
    setCollapsedIds((current) => {
      const next = new Set(current);
      next.delete(targetParent!.id);
      return next;
    });
    commitTasks((current) => moveTaskSubtreesToParent(current, movableRootIds, targetParent!.id));
    onToast({ detail: `${movableRootIds.length}行`, title: "階層を下げました", tone: "info" });
    onActivity({
      category: "task",
      detail: `${targetParent.title} の子階層に${movableRootIds.length}行を移動しました。`,
      taskId: movableRootIds[0],
      title: "階層を下げました",
      tone: "info",
    });
  }

  function outdentSelectedTasks() {
    const movableRootIds = getSelectedMovableRootIds(getSelectedTaskIdList());
    if (movableRootIds.length === 0) {
      onToast({ title: "階層を上げられる行がありません", tone: "warning" });
      return;
    }
    commitTasks((current) =>
      movableRootIds.reduce((next, taskId) => outdentTask(next, taskId), current),
    );
    onToast({ detail: `${movableRootIds.length}行`, title: "階層を上げました", tone: "info" });
    onActivity({
      category: "task",
      detail: `${movableRootIds.length}行を親階層へ移動しました。`,
      taskId: movableRootIds[0],
      title: "階層を上げました",
      tone: "info",
    });
  }

  function moveSelectedTaskWithinSiblings(direction: -1 | 1, taskIdOverride?: string | null) {
    const taskIds = getSelectedTaskIdList(taskIdOverride);
    if (taskIds.length === 0) {
      return;
    }
    if (moveTaskSubtreesWithinSiblings(tasks, taskIds, direction) === tasks) {
      onToast({
        title: direction > 0 ? "これ以上下へ移動できません" : "これ以上上へ移動できません",
        tone: "warning",
      });
      return;
    }
    const focusTaskId = taskIdOverride ?? selectedTaskId ?? taskIds[0];
    const focusTask = tasks.find((item) => item.id === focusTaskId);
    commitTasks((current) => moveTaskSubtreesWithinSiblings(current, taskIds, direction));
    scrollTask(focusTaskId);
    onToast({
      detail: taskIds.length > 1 ? `${taskIds.length}行` : (focusTask?.title ?? "選択行"),
      title: direction > 0 ? "下へ移動しました" : "上へ移動しました",
      tone: "info",
    });
    onActivity({
      category: "task",
      detail: `${taskIds.length}行を同階層内で${direction > 0 ? "下" : "上"}へ移動しました。`,
      taskId: focusTask?.id ?? taskIds[0],
      title: "並び順を変更しました",
      tone: "info",
    });
  }

  function moveSelectedTasksToSiblingPosition(
    targetTaskId: string,
    placement: TaskSiblingReorderPlacement,
    taskIdsOverride?: string[],
  ) {
    const taskIds = taskIdsOverride?.length ? taskIdsOverride : getSelectedTaskIdList();
    if (taskIds.length === 0) {
      return;
    }
    const targetTask = tasks.find((task) => task.id === targetTaskId);
    if (moveTaskSubtreesToSiblingPosition(tasks, taskIds, targetTaskId, placement) === tasks) {
      onToast({ title: "同じ階層内で移動できません", tone: "warning" });
      return;
    }
    const focusTaskId =
      selectedTaskId && taskIds.includes(selectedTaskId) ? selectedTaskId : taskIds[0];
    commitTasks((current) =>
      moveTaskSubtreesToSiblingPosition(current, taskIds, targetTaskId, placement),
    );
    scrollTask(focusTaskId);
    onToast({
      detail:
        taskIds.length > 1
          ? `${taskIds.length}行`
          : (tasks.find((task) => task.id === focusTaskId)?.title ?? "選択行"),
      title: "行順を変更しました",
      tone: "info",
    });
    onActivity({
      category: "task",
      detail: `${taskIds.length}行を${targetTask?.title ?? "対象行"}の${placement === "before" ? "前" : "後"}へ移動しました。`,
      taskId: focusTaskId,
      title: "行順を変更しました",
      tone: "info",
    });
  }

  function moveSelectedTasksToParentPosition(
    targetParentId: string | null,
    taskIdsOverride: string[],
    referenceTaskId: string | null = null,
    placement: TaskSiblingReorderPlacement = "after",
  ) {
    const taskIds = taskIdsOverride.length ? taskIdsOverride : getSelectedTaskIdList();
    if (taskIds.length === 0) {
      return;
    }
    if (
      moveTaskSubtreesToParentPosition(
        tasks,
        taskIds,
        targetParentId,
        referenceTaskId,
        placement,
      ) === tasks
    ) {
      onToast({ title: "階層を移動できません", tone: "warning" });
      return;
    }
    if (targetParentId) {
      setCollapsedIds((current) => {
        const next = new Set(current);
        next.delete(targetParentId);
        return next;
      });
    }
    const focusTaskId =
      selectedTaskId && taskIds.includes(selectedTaskId) ? selectedTaskId : taskIds[0];
    const targetTask = targetParentId ? tasks.find((task) => task.id === targetParentId) : null;
    const referenceTask = referenceTaskId
      ? tasks.find((task) => task.id === referenceTaskId)
      : null;
    commitTasks((current) =>
      moveTaskSubtreesToParentPosition(
        current,
        taskIds,
        targetParentId,
        referenceTaskId,
        placement,
      ),
    );
    scrollTask(focusTaskId);
    const destination =
      targetTask?.title ?? referenceTask?.title ?? (targetParentId ? "指定した階層" : "最上位");
    onToast({ detail: destination, title: "階層を移動しました", tone: "info" });
    onActivity({
      category: "task",
      detail: `${taskIds.length}行を${destination}へ移動しました。`,
      taskId: focusTaskId,
      title: "階層を移動しました",
      tone: "info",
    });
  }

  return {
    indentSelectedTasks,
    outdentSelectedTasks,
    moveSelectedTaskWithinSiblings,
    moveSelectedTasksToSiblingPosition,
    moveSelectedTasksToParentPosition,
  };
}
