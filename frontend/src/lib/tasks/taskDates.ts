import type { CalendarDefinition, ScheduleTask } from "../../types/schedule";
import { addDays, daysInclusive, parseDate, toDateKey } from "../schedule/dates";
import { extendEndForWorkingDays, getWorkingDaySpan } from "../schedule/workingDays";
import { getDescendantIds, hasSelectedAncestor } from "./taskHierarchy";
import { normalizeSummaryTasks } from "./taskSummary";

type TaskDateRange = Pick<ScheduleTask, "end" | "start">;

export function updateTaskById(
  tasks: ScheduleTask[],
  taskId: string,
  patch: Partial<ScheduleTask>,
  calendar?: CalendarDefinition,
  calendarAware = true,
): ScheduleTask[] {
  return normalizeSummaryTasks(
    tasks.map((task) =>
      task.id === taskId ? applyTaskPatch(task, patch, calendar, calendarAware) : task,
    ),
  );
}

export function moveTaskByDays(
  tasks: ScheduleTask[],
  taskId: string,
  deltaDays: number,
  calendar?: CalendarDefinition,
  calendarAware = true,
): ScheduleTask[] {
  if (deltaDays === 0) {
    return tasks;
  }
  const targetIds = getDescendantIds(tasks, taskId);
  targetIds.add(taskId);
  return moveTaskIdsByDays(tasks, targetIds, deltaDays, calendar, calendarAware);
}

export function moveTaskSubtreesByDays(
  tasks: ScheduleTask[],
  taskIds: string[],
  deltaDays: number,
  calendar?: CalendarDefinition,
  calendarAware = true,
): ScheduleTask[] {
  if (deltaDays === 0 || taskIds.length === 0) {
    return tasks;
  }
  const selectedIds = new Set(taskIds);
  const movableSelectedIds = new Set(
    tasks
      .filter((task) => selectedIds.has(task.id) && task.type !== "summary")
      .map((task) => task.id),
  );
  const rootIds = tasks
    .filter(
      (task) =>
        movableSelectedIds.has(task.id) && !hasSelectedAncestor(tasks, task.id, movableSelectedIds),
    )
    .map((task) => task.id);
  if (rootIds.length === 0) {
    return tasks;
  }

  const targetIds = new Set<string>();
  rootIds.forEach((taskId) => {
    targetIds.add(taskId);
    getDescendantIds(tasks, taskId).forEach((id) => targetIds.add(id));
  });
  return moveTaskIdsByDays(tasks, targetIds, deltaDays, calendar, calendarAware);
}

function moveTaskIdsByDays(
  tasks: ScheduleTask[],
  targetIds: Set<string>,
  deltaDays: number,
  calendar?: CalendarDefinition,
  calendarAware = true,
): ScheduleTask[] {
  return normalizeSummaryTasks(
    tasks.map((task) => {
      if (!targetIds.has(task.id)) {
        return task;
      }
      return { ...task, ...getMovedTaskDateRange(task, deltaDays, calendar, calendarAware) };
    }),
  );
}

/** 稼働日数を維持したまま、指定した暦日数だけタスクを移動します。 */
export function getMovedTaskDateRange(
  task: ScheduleTask,
  deltaDays: number,
  calendar?: CalendarDefinition,
  calendarAware = true,
): TaskDateRange {
  const start = toDateKey(addDays(parseDate(task.start), deltaDays));
  if (task.type === "milestone") {
    return { end: start, start };
  }
  const workDays = getTaskWorkDays(task, calendar, calendarAware);
  return {
    end: resolveEndForWorkDays(start, workDays, calendar, calendarAware),
    start,
  };
}

/** ドラッグした端の日付をそのまま採用し、反対側の日付を維持します。 */
export function getResizedTaskDateRange(
  task: ScheduleTask,
  edge: "start" | "end",
  deltaDays: number,
): TaskDateRange {
  if (task.type === "milestone") {
    const date = toDateKey(addDays(parseDate(task.start), deltaDays));
    return { end: date, start: date };
  }
  if (edge === "start") {
    const start = toDateKey(addDays(parseDate(task.start), deltaDays));
    return { end: task.end, start: start > task.end ? task.end : start };
  }
  const end = toDateKey(addDays(parseDate(task.end), deltaDays));
  return { end: end < task.start ? task.start : end, start: task.start };
}

export function resizeTaskByDays(
  tasks: ScheduleTask[],
  taskId: string,
  edge: "start" | "end",
  deltaDays: number,
): ScheduleTask[] {
  if (deltaDays === 0) {
    return tasks;
  }
  return normalizeSummaryTasks(
    tasks.map((task) => {
      if (task.id !== taskId) {
        return task;
      }
      return { ...task, ...getResizedTaskDateRange(task, edge, deltaDays) };
    }),
  );
}

function normalizeTaskDates(task: ScheduleTask): ScheduleTask {
  if (task.type === "milestone") {
    return { ...task, end: task.start };
  }
  if (task.end < task.start) {
    return { ...task, end: task.start };
  }
  return task;
}

function getDurationDays(task: ScheduleTask): number {
  return Math.max(daysInclusive(task.start, task.end), 1);
}

function applyTaskPatch(
  task: ScheduleTask,
  patch: Partial<ScheduleTask>,
  calendar?: CalendarDefinition,
  calendarAware = true,
): ScheduleTask {
  const next = { ...task, ...patch };
  if (next.type === "milestone") {
    return { ...next, end: next.start };
  }

  const startChanged = typeof patch.start === "string" && patch.start !== task.start;
  const endChanged = typeof patch.end === "string" && patch.end !== task.end;

  if (endChanged) {
    const requestedWorkDays = getRequestedWorkDays(next.start, next.end);
    return {
      ...next,
      end: resolveEndForWorkDays(next.start, requestedWorkDays, calendar, calendarAware),
    };
  }

  if (startChanged) {
    const workDays = getTaskWorkDays(task, calendar, calendarAware);
    return {
      ...next,
      end: resolveEndForWorkDays(next.start, workDays, calendar, calendarAware),
    };
  }

  return normalizeTaskDates(next);
}

export function getRequestedWorkDays(start: string, end: string): number {
  const safeEnd = end < start ? start : end;
  return Math.max(daysInclusive(start, safeEnd), 1);
}

function getTaskWorkDays(
  task: ScheduleTask,
  calendar?: CalendarDefinition,
  calendarAware = true,
): number {
  if (!calendar) {
    return getDurationDays(task);
  }
  return getWorkingDaySpan(task.start, task.end, calendar, calendarAware);
}

export function resolveEndForWorkDays(
  start: string,
  workDays: number,
  calendar?: CalendarDefinition,
  calendarAware = true,
): string {
  const duration = Math.max(Math.round(workDays), 1);
  if (!calendar) {
    return toDateKey(addDays(parseDate(start), duration - 1));
  }
  return extendEndForWorkingDays(start, duration, calendar, calendarAware);
}
