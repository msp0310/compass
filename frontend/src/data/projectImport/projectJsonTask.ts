import type {
  ScheduleTask,
  TaskAssigneeAllocation,
  TaskChecklistItem,
  TaskComment,
  TaskReferenceLink,
  TaskStatus,
  TaskType,
} from "../../types/schedule";
import { ProjectImportError } from "./types";
import {
  assertRecord,
  clampProgress,
  readArray,
  readBoolean,
  readDate,
  readNumber,
  readString,
} from "./valueReaders";

export function parseTask(value: unknown): ScheduleTask {
  const record = assertRecord(value, "task");
  const parentId = record.parentId == null ? null : readString(record.parentId, "task.parentId");
  const dependencies =
    record.dependencies == null
      ? undefined
      : readArray(record.dependencies, "task.dependencies").map((id) =>
          readString(id, "task.dependencies"),
        );
  const assigneeAllocations =
    record.assigneeAllocations == null
      ? undefined
      : readArray(record.assigneeAllocations, "task.assigneeAllocations").map(
          parseTaskAssigneeAllocation,
        );
  const effortHours =
    record.effortHours == null ? undefined : readNumber(record.effortHours, "task.effortHours");
  const expanded =
    record.expanded == null ? undefined : readBoolean(record.expanded, "task.expanded");
  const description =
    record.description == null ? undefined : readString(record.description, "task.description");
  const baselineStart =
    record.baselineStart == null ? undefined : readDate(record.baselineStart, "task.baselineStart");
  const baselineEnd =
    record.baselineEnd == null ? undefined : readDate(record.baselineEnd, "task.baselineEnd");
  const baselineCapturedAt =
    record.baselineCapturedAt == null
      ? undefined
      : readString(record.baselineCapturedAt, "task.baselineCapturedAt");
  const checklist =
    record.checklist == null
      ? undefined
      : readArray(record.checklist, "task.checklist").map(parseTaskChecklistItem);
  const comments =
    record.comments == null
      ? undefined
      : readArray(record.comments, "task.comments").map(parseTaskComment);
  const links =
    record.links == null
      ? undefined
      : readArray(record.links, "task.links").map(parseTaskReferenceLink);

  return {
    assigneeAllocations,
    assigneeIds: readArray(record.assigneeIds, "task.assigneeIds").map((id) =>
      readString(id, "task.assigneeIds"),
    ),
    baselineCapturedAt,
    baselineEnd,
    baselineStart,
    checklist,
    color: readString(record.color, "task.color"),
    comments,
    dependencies,
    description,
    effortHours,
    end: readDate(record.end, "task.end"),
    expanded,
    id: readString(record.id, "task.id"),
    links,
    parentId,
    progress: clampProgress(readNumber(record.progress, "task.progress")),
    start: readDate(record.start, "task.start"),
    status: readTaskStatus(record.status),
    title: readString(record.title, "task.title"),
    type: readTaskType(record.type),
  };
}

function parseTaskAssigneeAllocation(value: unknown): TaskAssigneeAllocation {
  const record = assertRecord(value, "task.assigneeAllocations");
  return {
    memberId: readString(record.memberId, "task.assigneeAllocations.memberId"),
    percent: readNumber(record.percent, "task.assigneeAllocations.percent"),
  };
}

function parseTaskChecklistItem(value: unknown): TaskChecklistItem {
  const record = assertRecord(value, "task.checklist");
  return {
    done: readBoolean(record.done, "task.checklist.done"),
    id: readString(record.id, "task.checklist.id"),
    label: readString(record.label, "task.checklist.label"),
  };
}

function parseTaskComment(value: unknown): TaskComment {
  const record = assertRecord(value, "task.comments");
  return {
    author: readString(record.author, "task.comments.author"),
    body: readString(record.body, "task.comments.body"),
    createdAt: readString(record.createdAt, "task.comments.createdAt"),
    id: readString(record.id, "task.comments.id"),
  };
}

function parseTaskReferenceLink(value: unknown): TaskReferenceLink {
  const record = assertRecord(value, "task.links");
  return {
    createdAt: readString(record.createdAt, "task.links.createdAt"),
    id: readString(record.id, "task.links.id"),
    label: readString(record.label, "task.links.label"),
    url: readString(record.url, "task.links.url"),
  };
}

function readTaskStatus(value: unknown): TaskStatus {
  if (value === "notStarted" || value === "inProgress" || value === "done" || value === "delayed") {
    return value;
  }
  throw new ProjectImportError("task.status の値が正しくありません。");
}

function readTaskType(value: unknown): TaskType {
  if (value === "summary" || value === "phase" || value === "task" || value === "milestone") {
    return value;
  }
  throw new ProjectImportError("task.type の値が正しくありません。");
}
