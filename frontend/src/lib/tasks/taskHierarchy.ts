import type { ScheduleTask } from "../../types/schedule";
import { normalizeSummaryTasks } from "./taskSummary";

export function getDescendantIds(tasks: ScheduleTask[], taskId: string): Set<string> {
  const ids = new Set<string>();
  const walk = (parentId: string) => {
    tasks
      .filter((task) => task.parentId === parentId)
      .forEach((task) => {
        ids.add(task.id);
        walk(task.id);
      });
  };
  walk(taskId);
  return ids;
}

export function getTaskSubtrees(tasks: ScheduleTask[], taskIds: string[]): ScheduleTask[] {
  const selectedIds = new Set(taskIds);
  const movableSelectedIds = new Set(
    tasks
      .filter((task) => selectedIds.has(task.id) && task.parentId !== null)
      .map((task) => task.id),
  );
  const rootIds = tasks
    .filter(
      (task) =>
        movableSelectedIds.has(task.id) && !hasSelectedAncestor(tasks, task.id, movableSelectedIds),
    )
    .map((task) => task.id);
  const subtreeIds = new Set<string>();
  rootIds.forEach((taskId) => {
    subtreeIds.add(taskId);
    getDescendantIds(tasks, taskId).forEach((id) => subtreeIds.add(id));
  });
  return tasks.filter((task) => subtreeIds.has(task.id));
}

export function deleteTaskSubtrees(tasks: ScheduleTask[], taskIds: string[]): ScheduleTask[] {
  const deletedTasks = getTaskSubtrees(tasks, taskIds);
  if (deletedTasks.length === 0) {
    return tasks;
  }
  const deletedIds = new Set(deletedTasks.map((task) => task.id));
  return normalizeSummaryTasks(
    tasks
      .filter((task) => !deletedIds.has(task.id))
      .map((task) => ({
        ...task,
        dependencies: (task.dependencies ?? []).filter(
          (dependencyId) => !deletedIds.has(dependencyId),
        ),
      })),
  );
}

export function getSubtreeEndIndex(tasks: ScheduleTask[], taskId: string): number {
  const subtreeIds = getDescendantIds(tasks, taskId);
  subtreeIds.add(taskId);
  return tasks.reduce((endIndex, task, index) => (subtreeIds.has(task.id) ? index : endIndex), -1);
}

export function hasSelectedAncestor(
  tasks: ScheduleTask[],
  taskId: string,
  selectedIds: Set<string>,
): boolean {
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  let parentId = taskById.get(taskId)?.parentId;
  while (parentId) {
    if (selectedIds.has(parentId)) {
      return true;
    }
    parentId = taskById.get(parentId)?.parentId;
  }
  return false;
}

export function getInsertIndexAfterSiblings(
  tasks: ScheduleTask[],
  parentId: string | null,
  siblings: ScheduleTask[],
): number {
  if (siblings.length === 0) {
    const parentIndex = tasks.findIndex((task) => task.id === parentId);
    return parentIndex !== -1 ? parentIndex + 1 : tasks.length;
  }
  const lastSibling = siblings[siblings.length - 1];
  const subtreeIds = getDescendantIds(tasks, lastSibling.id);
  subtreeIds.add(lastSibling.id);
  const subtreeEndIndex = tasks.reduce(
    (endIndex, task, index) => (subtreeIds.has(task.id) ? index : endIndex),
    -1,
  );
  return subtreeEndIndex >= 0 ? subtreeEndIndex + 1 : tasks.length;
}

export function getMovableSelectedRootIds(tasks: ScheduleTask[], taskIds: string[]): string[] {
  const selectedIds = new Set(taskIds);
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  return tasks
    .filter(
      (task) =>
        selectedIds.has(task.id) &&
        task.parentId !== null &&
        !hasSelectedMovableAncestor(taskById, task.id, selectedIds),
    )
    .map((task) => task.id);
}

export function getSelectedRootIds(tasks: ScheduleTask[], taskIds: string[]): string[] {
  const selectedIds = new Set(taskIds);
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  return tasks
    .filter(
      (task) =>
        selectedIds.has(task.id) && !hasSelectedAncestorFromMap(taskById, task.id, selectedIds),
    )
    .map((task) => task.id);
}

function hasSelectedMovableAncestor(
  taskById: Map<string, ScheduleTask>,
  taskId: string,
  selectedIds: Set<string>,
): boolean {
  let parentId = taskById.get(taskId)?.parentId;
  while (parentId) {
    const parent = taskById.get(parentId);
    if (selectedIds.has(parentId) && parent?.parentId !== null) {
      return true;
    }
    parentId = parent?.parentId;
  }
  return false;
}

function hasSelectedAncestorFromMap(
  taskById: Map<string, ScheduleTask>,
  taskId: string,
  selectedIds: Set<string>,
): boolean {
  let parentId = taskById.get(taskId)?.parentId;
  while (parentId) {
    if (selectedIds.has(parentId)) {
      return true;
    }
    parentId = taskById.get(parentId)?.parentId;
  }
  return false;
}
