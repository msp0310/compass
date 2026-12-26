import type { ScheduleTask } from "../../types/schedule";
import type { TaskInsertionResult } from "./taskCreation";
import { getSubtreeEndIndex, getTaskSubtrees } from "./taskHierarchy";
import { normalizeSummaryTasks } from "./taskSummary";

export type TaskPasteMode = "child" | "sibling";

export function duplicateTaskSubtrees(
  tasks: ScheduleTask[],
  sourceTaskIds: string[],
  targetTaskId = sourceTaskIds.at(-1) ?? null,
): TaskInsertionResult {
  return pasteTaskSubtree(tasks, getTaskSubtrees(tasks, sourceTaskIds), targetTaskId, "sibling");
}

export function pasteTaskSubtree(
  tasks: ScheduleTask[],
  copiedTasks: ScheduleTask[],
  targetTaskId: string | null,
  mode: TaskPasteMode = "sibling",
): TaskInsertionResult {
  const copiedRootTasks = getCopiedRootTasks(copiedTasks);
  if (copiedRootTasks.length === 0) {
    return { insertedTaskId: null, tasks };
  }

  const target = targetTaskId ? tasks.find((task) => task.id === targetTaskId) : null;
  const fallbackParentId = tasks.find((task) => task.parentId === null)?.id ?? null;
  const [firstSourceRoot] = copiedRootTasks;
  const parentId = target
    ? getPastedTaskParentId(target, mode)
    : tasks.some((task) => task.id === firstSourceRoot.parentId)
      ? firstSourceRoot.parentId
      : fallbackParentId;
  const insertIndex = target ? getSubtreeEndIndex(tasks, target.id) + 1 : tasks.length;
  const pastedTasks = createPastedSubtree(copiedTasks, parentId);
  const [pastedRoot] = pastedTasks;
  if (!pastedRoot) {
    return { insertedTaskId: null, tasks };
  }

  return {
    insertedTaskId: pastedRoot.id,
    tasks: normalizeSummaryTasks([
      ...tasks.slice(0, insertIndex),
      ...pastedTasks,
      ...tasks.slice(insertIndex),
    ]),
  };
}

function getPastedTaskParentId(anchor: ScheduleTask, mode: TaskPasteMode): string | null {
  if (mode === "child" && anchor.type !== "milestone") {
    return anchor.id;
  }
  if (anchor.parentId === null && anchor.type === "summary") {
    return anchor.id;
  }
  return anchor.parentId;
}

function getCopiedRootTasks(copiedTasks: ScheduleTask[]) {
  const copiedIds = new Set(copiedTasks.map((task) => task.id));
  return copiedTasks.filter((task) => task.parentId !== null && !copiedIds.has(task.parentId));
}

function createPastedSubtree(copiedTasks: ScheduleTask[], parentId: string | null): ScheduleTask[] {
  const copiedRootIds = new Set(getCopiedRootTasks(copiedTasks).map((task) => task.id));
  const stamp = Date.now().toString(36);
  const idMap = new Map(
    copiedTasks.map((task, index) => [
      task.id,
      `${task.type}-${stamp}-${index}-${Math.round(Math.random() * 999)}`,
    ]),
  );

  return copiedTasks.map((task, index) => {
    const id = idMap.get(task.id) ?? `${task.type}-${stamp}-${index}`;
    const dependencies = (task.dependencies ?? [])
      .filter((dependencyId) => idMap.has(dependencyId))
      .map((dependencyId) => idMap.get(dependencyId) ?? dependencyId);
    const nextParentId = copiedRootIds.has(task.id)
      ? parentId
      : (idMap.get(task.parentId ?? "") ?? parentId);

    return {
      ...task,
      dependencies,
      expanded: task.type === "task" || task.type === "milestone" ? task.expanded : true,
      id,
      parentId: nextParentId,
      progress: 0,
      status: "notStarted",
      title: copiedRootIds.has(task.id) ? `${task.title} コピー` : task.title,
    };
  });
}
