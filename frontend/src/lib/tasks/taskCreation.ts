import type {
  CalendarDefinition,
  CreateMilestoneInput,
  CreateTaskInput,
  ScheduleTask,
} from "../../types/schedule";
import { getRequestedWorkDays, resolveEndForWorkDays } from "./taskDates";
import { getInsertIndexAfterSiblings, getSubtreeEndIndex } from "./taskHierarchy";
import type { TaskSiblingReorderPlacement } from "./taskReorder";
import { normalizeSummaryTasks } from "./taskSummary";

const defaultTaskColor = "#89b7ff";

export type TaskInsertionResult = {
  insertedTaskId: string | null;
  tasks: ScheduleTask[];
};

function createTaskFromInput(
  input: CreateTaskInput,
  _existingTasks: ScheduleTask[],
  calendar?: CalendarDefinition,
  calendarAware = true,
): ScheduleTask {
  const id = `task-${Date.now().toString(36)}-${Math.round(Math.random() * 999)}`;
  const requestedWorkDays = getRequestedWorkDays(input.start, input.end);
  const assigneeIds = input.assigneeIds.length > 0 ? input.assigneeIds : ["yk"];
  return {
    assigneeAllocations: createEqualAssigneeAllocations(assigneeIds),
    assigneeIds,
    color: defaultTaskColor,
    dependencies: [],
    effortHours: input.effortHours,
    end: resolveEndForWorkDays(input.start, requestedWorkDays, calendar, calendarAware),
    id,
    parentId: input.parentId,
    progress: 0,
    start: input.start,
    status: "notStarted",
    title: input.title.trim() || "新しい作業項目",
    type: "task",
  };
}

function createEqualAssigneeAllocations(assigneeIds: string[]) {
  const ids = [...new Set(assigneeIds)];
  if (ids.length <= 1) {
    return undefined;
  }
  const base = Math.floor(100 / ids.length);
  const remainder = 100 - base * ids.length;
  return ids.map((memberId, index) => ({
    memberId,
    percent: base + (index === ids.length - 1 ? remainder : 0),
  }));
}

export function addTask(
  tasks: ScheduleTask[],
  input: CreateTaskInput,
  calendar?: CalendarDefinition,
  calendarAware = true,
): ScheduleTask[] {
  return normalizeSummaryTasks([
    ...tasks,
    createTaskFromInput(input, tasks, calendar, calendarAware),
  ]);
}

export function insertTaskAtTaskPosition(
  tasks: ScheduleTask[],
  anchorTaskId: string | null,
  input: CreateTaskInput,
  placement: TaskSiblingReorderPlacement,
  calendar?: CalendarDefinition,
  calendarAware = true,
): TaskInsertionResult {
  const anchor = anchorTaskId ? tasks.find((task) => task.id === anchorTaskId) : null;
  const parentId = anchor ? getTaskPositionParentId(anchor) : input.parentId;
  const anchorIndex = anchor ? tasks.findIndex((task) => task.id === anchor.id) : -1;
  const insertIndex =
    anchor && placement === "before" && parentId !== anchor.id
      ? Math.max(anchorIndex, 0)
      : anchor
        ? getSubtreeEndIndex(tasks, anchor.id) + 1
        : tasks.length;
  const task = createTaskFromInput({ ...input, parentId }, tasks, calendar, calendarAware);
  return {
    insertedTaskId: task.id,
    tasks: normalizeSummaryTasks([
      ...tasks.slice(0, insertIndex),
      task,
      ...tasks.slice(insertIndex),
    ]),
  };
}

export function addMilestone(tasks: ScheduleTask[], input: CreateMilestoneInput): ScheduleTask[] {
  const siblings = tasks.filter((task) => task.parentId === input.parentId);
  const insertIndex = getInsertIndexAfterSiblings(tasks, input.parentId, siblings);
  const milestone: ScheduleTask = {
    id: `milestone-${Date.now().toString(36)}-${Math.round(Math.random() * 999)}`,
    parentId: input.parentId,
    title: input.title.trim() || "新しいマイルストーン",
    type: "milestone",
    status: "notStarted",
    start: input.date,
    end: input.date,
    progress: 0,
    assigneeIds: input.assigneeIds.length > 0 ? input.assigneeIds : ["yk"],
    color: "#0f69c9",
    dependencies: [],
  };
  return normalizeSummaryTasks([
    ...tasks.slice(0, insertIndex),
    milestone,
    ...tasks.slice(insertIndex),
  ]);
}

function getTaskPositionParentId(anchor: ScheduleTask): string | null {
  if (anchor.parentId === null && anchor.type === "summary") {
    return anchor.id;
  }
  return anchor.parentId;
}
