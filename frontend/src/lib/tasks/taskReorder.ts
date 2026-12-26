import type { ScheduleTask } from "../../types/schedule";
import {
  getDescendantIds,
  getMovableSelectedRootIds,
  getSelectedRootIds,
  getSubtreeEndIndex,
} from "./taskHierarchy";
import { normalizeSummaryTasks } from "./taskSummary";

export type TaskSiblingReorderPlacement = "before" | "after";

export function outdentTask(tasks: ScheduleTask[], taskId: string): ScheduleTask[] {
  const task = tasks.find((item) => item.id === taskId);
  if (!task?.parentId) {
    return tasks;
  }
  const parent = tasks.find((item) => item.id === task.parentId);
  if (!parent) {
    return tasks;
  }
  return normalizeSummaryTasks(
    tasks.map((item) => (item.id === taskId ? { ...item, parentId: parent.parentId } : item)),
  );
}

export function moveTaskSubtreesWithinSiblings(
  tasks: ScheduleTask[],
  taskIds: string[],
  direction: -1 | 1,
): ScheduleTask[] {
  if (taskIds.length === 0) {
    return tasks;
  }

  const rootIds = getSelectedRootIds(tasks, taskIds);
  if (rootIds.length === 0) {
    return tasks;
  }

  const rootIdSet = new Set(rootIds);
  const reorderedSiblingsByParent = new Map<string | null, ScheduleTask[]>();
  let changed = false;

  rootIds.forEach((taskId) => {
    const task = tasks.find((item) => item.id === taskId);
    if (!task || reorderedSiblingsByParent.has(task.parentId)) {
      return;
    }

    const siblings = tasks.filter((item) => item.parentId === task.parentId);
    const siblingRootIds = new Set(
      siblings.filter((item) => rootIdSet.has(item.id)).map((item) => item.id),
    );
    const nextSiblings = [...siblings];

    if (direction < 0) {
      for (let index = 1; index < nextSiblings.length; index += 1) {
        const current = nextSiblings[index];
        const previous = nextSiblings[index - 1];
        if (siblingRootIds.has(current.id) && !siblingRootIds.has(previous.id)) {
          [nextSiblings[index - 1], nextSiblings[index]] = [current, previous];
          changed = true;
        }
      }
    } else {
      for (let index = nextSiblings.length - 2; index >= 0; index -= 1) {
        const current = nextSiblings[index];
        const next = nextSiblings[index + 1];
        if (siblingRootIds.has(current.id) && !siblingRootIds.has(next.id)) {
          [nextSiblings[index], nextSiblings[index + 1]] = [next, current];
          changed = true;
        }
      }
    }

    reorderedSiblingsByParent.set(task.parentId, nextSiblings);
  });

  if (!changed) {
    return tasks;
  }

  const siblingCursors = new Map<string | null, number>();
  return normalizeSummaryTasks(
    tasks.map((item) => {
      const nextSiblings = reorderedSiblingsByParent.get(item.parentId);
      if (!nextSiblings) {
        return item;
      }
      const cursor = siblingCursors.get(item.parentId) ?? 0;
      siblingCursors.set(item.parentId, cursor + 1);
      return nextSiblings[cursor] ?? item;
    }),
  );
}

export function moveTaskSubtreesToSiblingPosition(
  tasks: ScheduleTask[],
  taskIds: string[],
  targetTaskId: string,
  placement: TaskSiblingReorderPlacement,
): ScheduleTask[] {
  const targetTask = tasks.find((task) => task.id === targetTaskId);
  if (!targetTask || taskIds.length === 0) {
    return tasks;
  }

  const rootIds = getSelectedRootIds(tasks, taskIds);
  if (rootIds.length === 0 || rootIds.includes(targetTaskId)) {
    return tasks;
  }

  const rootTasks = rootIds
    .map((taskId) => tasks.find((task) => task.id === taskId))
    .filter((task): task is ScheduleTask => Boolean(task));
  if (rootTasks.length === 0 || rootTasks.some((task) => task.parentId !== targetTask.parentId)) {
    return tasks;
  }

  const movingRootIds = new Set(rootTasks.map((task) => task.id));
  const siblings = tasks.filter((task) => task.parentId === targetTask.parentId);
  const movingSiblings = siblings.filter((task) => movingRootIds.has(task.id));
  const remainingSiblings = siblings.filter((task) => !movingRootIds.has(task.id));
  const targetIndex = remainingSiblings.findIndex((task) => task.id === targetTaskId);
  if (targetIndex === -1) {
    return tasks;
  }

  const insertIndex = placement === "after" ? targetIndex + 1 : targetIndex;
  const nextSiblings = [
    ...remainingSiblings.slice(0, insertIndex),
    ...movingSiblings,
    ...remainingSiblings.slice(insertIndex),
  ];
  if (hasSameTaskOrder(siblings, nextSiblings)) {
    return tasks;
  }

  let siblingCursor = 0;
  return normalizeSummaryTasks(
    tasks.map((task) =>
      task.parentId === targetTask.parentId ? nextSiblings[siblingCursor++] : task,
    ),
  );
}

export function moveTaskSubtreesToParent(
  tasks: ScheduleTask[],
  taskIds: string[],
  targetParentId: string | null,
): ScheduleTask[] {
  return moveTaskSubtreesToParentPosition(tasks, taskIds, targetParentId);
}

export function moveTaskSubtreesToParentPosition(
  tasks: ScheduleTask[],
  taskIds: string[],
  targetParentId: string | null,
  referenceTaskId: string | null = null,
  placement: TaskSiblingReorderPlacement = "after",
): ScheduleTask[] {
  const targetParent = targetParentId ? tasks.find((task) => task.id === targetParentId) : null;
  if (targetParentId && (!targetParent || targetParent.type === "milestone")) {
    return tasks;
  }

  const rootIds = getMovableSelectedRootIds(tasks, taskIds);
  if (rootIds.length === 0) {
    return tasks;
  }

  const movingSubtreeIds = new Set<string>();
  rootIds.forEach((taskId) => {
    movingSubtreeIds.add(taskId);
    getDescendantIds(tasks, taskId).forEach((id) => movingSubtreeIds.add(id));
  });
  if (targetParentId && movingSubtreeIds.has(targetParentId)) {
    return tasks;
  }

  const movingRootIds = new Set(rootIds);
  const updatedTasks = tasks.map((task) =>
    movingRootIds.has(task.id) ? { ...task, parentId: targetParentId } : task,
  );
  const movingRoots = updatedTasks.filter((task) => movingRootIds.has(task.id));
  const remainingTasks = updatedTasks.filter((task) => !movingRootIds.has(task.id));
  const insertIndex = referenceTaskId
    ? getReferenceInsertIndex(remainingTasks, referenceTaskId, placement)
    : getMoveTargetInsertIndex(remainingTasks, targetParentId);

  return normalizeSummaryTasks([
    ...remainingTasks.slice(0, insertIndex),
    ...movingRoots,
    ...remainingTasks.slice(insertIndex),
  ]);
}

function hasSameTaskOrder(left: ScheduleTask[], right: ScheduleTask[]) {
  return left.length === right.length && left.every((task, index) => task.id === right[index]?.id);
}

function getMoveTargetInsertIndex(tasks: ScheduleTask[], targetParentId: string | null): number {
  let lastSiblingIndex = -1;
  tasks.forEach((task, index) => {
    if (task.parentId === targetParentId) {
      lastSiblingIndex = index;
    }
  });
  if (lastSiblingIndex >= 0) {
    return lastSiblingIndex + 1;
  }

  if (!targetParentId) {
    return tasks.length;
  }
  const parentIndex = tasks.findIndex((task) => task.id === targetParentId);
  return parentIndex !== -1 ? parentIndex + 1 : tasks.length;
}

function getReferenceInsertIndex(
  tasks: ScheduleTask[],
  referenceTaskId: string,
  placement: TaskSiblingReorderPlacement,
): number {
  const referenceIndex = tasks.findIndex((task) => task.id === referenceTaskId);
  if (referenceIndex === -1) {
    return tasks.length;
  }
  if (placement === "before") {
    return referenceIndex;
  }
  const subtreeEndIndex = getSubtreeEndIndex(tasks, referenceTaskId);
  return (subtreeEndIndex >= 0 ? subtreeEndIndex : referenceIndex) + 1;
}
