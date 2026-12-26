import type {
  ProjectIssue,
  ProjectIssueGitHubLink,
  ProjectIssuePriority,
  ProjectIssueReply,
  ProjectIssueStatus,
  ProjectIssueType,
  ProjectWorkLog,
} from "../../types/schedule";
import { ProjectImportError } from "./types";
import {
  assertRecord,
  readArray,
  readBoolean,
  readDate,
  readNumber,
  readString,
} from "./valueReaders";

export function parseProjectIssue(value: unknown): ProjectIssue {
  const record = assertRecord(value, "issues");
  const assigneeIds =
    record.assigneeIds == null
      ? []
      : readArray(record.assigneeIds, "issues.assigneeIds").map((id) =>
          readString(id, "issues.assigneeIds"),
        );
  const taskIds =
    record.taskIds == null
      ? []
      : readArray(record.taskIds, "issues.taskIds").map((id) => readString(id, "issues.taskIds"));
  const dueDate = record.dueDate == null ? undefined : readDate(record.dueDate, "issues.dueDate");
  const closedAt =
    record.closedAt == null ? undefined : readString(record.closedAt, "issues.closedAt");
  const github = record.github == null ? undefined : parseProjectIssueGitHubLink(record.github);
  const replies =
    record.replies == null
      ? []
      : readArray(record.replies, "issues.replies").map(parseProjectIssueReply);

  return {
    assigneeIds,
    body: record.body == null ? "" : readString(record.body, "issues.body"),
    closedAt,
    createdAt: readString(record.createdAt, "issues.createdAt"),
    dueDate,
    github,
    id: readString(record.id, "issues.id"),
    priority: readProjectIssuePriority(record.priority),
    replies,
    status: readProjectIssueStatus(record.status),
    taskIds,
    title: readString(record.title, "issues.title"),
    type: readProjectIssueType(record.type),
    updatedAt: readString(record.updatedAt, "issues.updatedAt"),
  };
}

function parseProjectIssueReply(value: unknown): ProjectIssueReply {
  const record = assertRecord(value, "issues.replies");
  return {
    authorId:
      record.authorId == null ? undefined : readString(record.authorId, "issues.replies.authorId"),
    authorName: readString(record.authorName, "issues.replies.authorName"),
    body: readString(record.body, "issues.replies.body"),
    createdAt: readString(record.createdAt, "issues.replies.createdAt"),
    id: readString(record.id, "issues.replies.id"),
    updatedAt:
      record.updatedAt == null
        ? undefined
        : readString(record.updatedAt, "issues.replies.updatedAt"),
  };
}

function parseProjectIssueGitHubLink(value: unknown): ProjectIssueGitHubLink {
  const record = assertRecord(value, "issues.github");
  return {
    issueNumber:
      record.issueNumber == null
        ? undefined
        : readNumber(record.issueNumber, "issues.github.issueNumber"),
    lastSyncedAt:
      record.lastSyncedAt == null
        ? undefined
        : readString(record.lastSyncedAt, "issues.github.lastSyncedAt"),
    repository:
      record.repository == null
        ? undefined
        : readString(record.repository, "issues.github.repository"),
    state: record.state === "open" || record.state === "closed" ? record.state : undefined,
    syncStatus:
      record.syncStatus === "linked" ||
      record.syncStatus === "pending" ||
      record.syncStatus === "synced" ||
      record.syncStatus === "error" ||
      record.syncStatus === "unlinked"
        ? record.syncStatus
        : undefined,
    url: record.url == null ? undefined : readString(record.url, "issues.github.url"),
  };
}

export function parseProjectWorkLog(value: unknown): ProjectWorkLog {
  const record = assertRecord(value, "workLogs");
  return {
    billable: record.billable == null ? true : readBoolean(record.billable, "workLogs.billable"),
    category: readWorkLogCategory(record.category),
    createdAt: readString(record.createdAt, "workLogs.createdAt"),
    createdBy: readString(record.createdBy, "workLogs.createdBy"),
    date: readDate(record.date, "workLogs.date"),
    dailyReportEntryId:
      record.dailyReportEntryId == null
        ? undefined
        : readString(record.dailyReportEntryId, "workLogs.dailyReportEntryId"),
    dailyReportId:
      record.dailyReportId == null
        ? undefined
        : readString(record.dailyReportId, "workLogs.dailyReportId"),
    hours: readNumber(record.hours, "workLogs.hours"),
    id: readString(record.id, "workLogs.id"),
    issueId: record.issueId == null ? undefined : readString(record.issueId, "workLogs.issueId"),
    memberId: readString(record.memberId, "workLogs.memberId"),
    note: record.note == null ? undefined : readString(record.note, "workLogs.note"),
    summary: readString(record.summary, "workLogs.summary"),
    taskId: record.taskId == null ? undefined : readString(record.taskId, "workLogs.taskId"),
    updatedAt: readString(record.updatedAt, "workLogs.updatedAt"),
  };
}

function readProjectIssuePriority(value: unknown): ProjectIssuePriority {
  if (value === "critical" || value === "high" || value === "medium" || value === "low") {
    return value;
  }
  throw new ProjectImportError("issues.priority の値が正しくありません。");
}

function readProjectIssueStatus(value: unknown): ProjectIssueStatus {
  if (
    value === "open" ||
    value === "inProgress" ||
    value === "blocked" ||
    value === "resolved" ||
    value === "closed"
  ) {
    return value;
  }
  throw new ProjectImportError("issues.status の値が正しくありません。");
}

function readProjectIssueType(value: unknown): ProjectIssueType {
  if (
    value === "bug" ||
    value === "change" ||
    value === "question" ||
    value === "risk" ||
    value === "task"
  ) {
    return value;
  }
  throw new ProjectImportError("issues.type の値が正しくありません。");
}

function readWorkLogCategory(value: unknown) {
  if (
    value === "improvement" ||
    value === "incident" ||
    value === "maintenance" ||
    value === "meeting" ||
    value === "other" ||
    value === "support"
  ) {
    return value;
  }
  throw new ProjectImportError("workLogs.category の値が正しくありません。");
}
