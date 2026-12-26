import { duplicateTaskSubtrees, pasteTaskSubtree } from "../../../../lib/tasks/taskClipboard";
import {
  type TaskInsertionResult,
  addMilestone,
  addTask,
  insertTaskAtTaskPosition,
} from "../../../../lib/tasks/taskCreation";
import { deleteTaskSubtrees, getTaskSubtrees } from "../../../../lib/tasks/taskHierarchy";
import type {
  CreateMilestoneInput,
  CreateTaskInput,
  ScheduleTask,
} from "../../../../types/schedule";
import type { TaskActionContext } from "./types";

/** タスクの追加、複製、貼り付け、削除の操作を作成します。 */
export function createTaskStructureActions({
  calendar,
  calendarAware,
  clearTaskSelection,
  commitTasks,
  onActivity,
  onToast,
  projectMembers,
  projectRangeStart,
  scheduleMembers,
  selectedTaskId,
  selectAndFocusTaskTitle,
  selectOnlyTask,
  setShowCreateSheet,
  setTaskClipboard,
  taskClipboard,
  taskClipboardRef,
  taskPasteMode,
  tasks,
  getSelectedTaskIdList,
}: TaskActionContext) {
  function commitTaskInsertion(createNext: (current: ScheduleTask[]) => TaskInsertionResult) {
    const result = createNext(tasks);
    if (result.tasks === tasks) {
      return;
    }
    commitTasks(() => result.tasks);
    if (result.insertedTaskId) {
      selectAndFocusTaskTitle(result.insertedTaskId);
    }
  }

  function createTask(input: CreateTaskInput) {
    commitTasks((current) => {
      const next = addTask(current, input, calendar, calendarAware);
      const created = next.at(-1);
      if (created) {
        selectOnlyTask(created.id);
      }
      return next;
    });
    setShowCreateSheet(false);
    onToast({ detail: input.title, title: "タスクを追加しました" });
    onActivity({
      category: "task",
      detail: `${input.start} - ${input.end}`,
      title: `タスクを追加: ${input.title}`,
      tone: "success",
    });
  }

  function buildQuickTaskInput(anchorTask: ScheduleTask | undefined): CreateTaskInput {
    const fallbackAssigneeId = projectMembers[0]?.id ?? scheduleMembers[0]?.id ?? "yk";
    const start = anchorTask?.start ?? projectRangeStart;
    const parentId =
      anchorTask == null
        ? (tasks.find((task) => task.parentId === null)?.id ?? null)
        : anchorTask.type === "summary" || anchorTask.type === "phase"
          ? anchorTask.id
          : anchorTask.parentId;
    return {
      assigneeIds:
        anchorTask && anchorTask.assigneeIds.length > 0
          ? anchorTask.assigneeIds
          : [fallbackAssigneeId],
      effortHours: anchorTask?.type === "task" ? (anchorTask.effortHours ?? 8) : 8,
      end: anchorTask?.type === "task" || anchorTask?.type === "milestone" ? anchorTask.end : start,
      parentId,
      start,
      title: "新しい作業項目",
    };
  }

  function insertTaskNearSelection(
    placement: "before" | "after",
    anchorTaskIdOverride?: string | null,
  ) {
    commitTaskInsertion((current) => {
      const anchorTaskId =
        anchorTaskIdOverride ??
        selectedTaskId ??
        current.find((task) => task.parentId === null)?.id ??
        null;
      const anchorTask = anchorTaskId
        ? current.find((task) => task.id === anchorTaskId)
        : undefined;
      return insertTaskAtTaskPosition(
        current,
        anchorTaskId,
        buildQuickTaskInput(anchorTask),
        placement,
        calendar,
        calendarAware,
      );
    });
    onToast({ title: placement === "before" ? "上に行を挿入しました" : "下に行を挿入しました" });
    onActivity({
      category: "task",
      detail: `選択行の${placement === "before" ? "上" : "下"}に新しい作業項目を挿入しました。`,
      title: "行を挿入しました",
      tone: "success",
    });
  }

  function copySelectedTask(taskIdOverride?: string | null) {
    const taskIds = getSelectedTaskIdList(taskIdOverride);
    if (taskIds.length === 0) {
      return;
    }
    const copiedTasks = getTaskSubtrees(tasks, taskIds);
    const [rootTask] = copiedTasks;
    if (!rootTask || rootTask.parentId === null) {
      return;
    }
    const nextClipboard = { copiedAt: Date.now(), label: rootTask.title, tasks: copiedTasks };
    taskClipboardRef.current = nextClipboard;
    setTaskClipboard(nextClipboard);
    onToast({
      detail: copiedTasks.length > 1 ? `${copiedTasks.length}行をコピー` : rootTask.title,
      title: "コピーしました",
      tone: "info",
    });
  }

  function pasteCopiedTask(targetTaskIdOverride?: string | null) {
    const clipboard = taskClipboardRef.current ?? taskClipboard;
    if (!clipboard) {
      onToast({ title: "貼り付けるタスクがありません", tone: "warning" });
      return;
    }
    commitTaskInsertion((current) =>
      pasteTaskSubtree(
        current,
        clipboard.tasks,
        targetTaskIdOverride ??
          selectedTaskId ??
          current.find((task) => task.parentId === null)?.id ??
          null,
        taskPasteMode,
      ),
    );
    onToast({ detail: clipboard.label, title: "貼り付けました" });
    onActivity({
      category: "task",
      detail: `${clipboard.label} を${taskPasteMode === "child" ? "子階層" : "同階層"}として貼り付けました。`,
      title: "タスクを貼り付けました",
      tone: "success",
    });
  }

  function duplicateSelectedTask(taskIdOverride?: string | null) {
    const taskIds = getSelectedTaskIdList(taskIdOverride);
    if (taskIds.length === 0) {
      return;
    }
    commitTaskInsertion((current) =>
      duplicateTaskSubtrees(current, taskIds, taskIds.at(-1) ?? null),
    );
    onToast({ detail: `${taskIds.length}行`, title: "複製しました" });
    onActivity({
      category: "task",
      detail: `${taskIds.length}行を複製しました。`,
      taskId: taskIds[0],
      title: "タスクを複製しました",
      tone: "success",
    });
  }

  function deleteSelectedTasks(taskIdOverride?: string | null) {
    const taskIds = getSelectedTaskIdList(taskIdOverride);
    if (taskIds.length === 0) {
      return;
    }
    commitTasks((current) => deleteTaskSubtrees(current, taskIds));
    clearTaskSelection();
    onToast({ detail: `${taskIds.length}行`, title: "削除しました", tone: "warning" });
    onActivity({
      category: "task",
      detail: `${taskIds.length}行を削除しました。`,
      title: "タスクを削除しました",
      tone: "warning",
    });
  }

  function createMilestone(input: CreateMilestoneInput) {
    commitTasks((current) => addMilestone(current, input));
    onToast({ detail: input.title, title: "マイルストーンを追加しました" });
    onActivity({
      category: "task",
      detail: `${input.date} / ${input.assigneeIds.length}名`,
      title: `マイルストーンを追加: ${input.title}`,
      tone: "success",
    });
  }

  return {
    createTask,
    copySelectedTask,
    pasteCopiedTask,
    duplicateSelectedTask,
    deleteSelectedTasks,
    createMilestone,
    insertTaskAbove: (taskId?: string | null) => insertTaskNearSelection("before", taskId),
    insertTaskBelow: (taskId?: string | null) => insertTaskNearSelection("after", taskId),
  };
}
