import type {
  Project,
  ProjectAssignment,
  ProjectLifecycleStatus,
  StaffingDemand,
} from "../../types/schedule";
import { ProjectImportError } from "./types";
import { assertRecord, readArray, readDate, readNumber, readString } from "./valueReaders";

export function parseProject(value: unknown): Project {
  const record = assertRecord(value, "project");
  const nextMilestone = assertRecord(record.nextMilestone, "project.nextMilestone");
  return {
    archivedAt:
      record.archivedAt == null ? undefined : readString(record.archivedAt, "project.archivedAt"),
    id: readString(record.id, "project.id"),
    assignments:
      record.assignments == null
        ? undefined
        : readArray(record.assignments, "project.assignments").map(parseProjectAssignment),
    lifecycleStatus:
      record.lifecycleStatus == null
        ? undefined
        : readProjectLifecycleStatus(record.lifecycleStatus, "project.lifecycleStatus"),
    memberIds:
      record.memberIds == null
        ? undefined
        : readArray(record.memberIds, "project.memberIds").map((id) =>
            readString(id, "project.memberIds"),
          ),
    name: readString(record.name, "project.name"),
    projectNo:
      record.projectNo == null ? undefined : readString(record.projectNo, "project.projectNo"),
    nextMilestone: {
      date: readDate(nextMilestone.date, "project.nextMilestone.date"),
      title: readString(nextMilestone.title, "project.nextMilestone.title"),
    },
    rangeEnd: readDate(record.rangeEnd, "project.rangeEnd"),
    rangeStart: readDate(record.rangeStart, "project.rangeStart"),
    status: record.status == null ? undefined : readProjectStatus(record.status, "project.status"),
    staffingDemands:
      record.staffingDemands == null
        ? undefined
        : readArray(record.staffingDemands, "project.staffingDemands").map(parseStaffingDemand),
    teamId: readString(record.teamId, "project.teamId"),
    workspace: readString(record.workspace, "project.workspace"),
  };
}

function parseProjectAssignment(value: unknown): ProjectAssignment {
  const record = assertRecord(value, "project.assignment");
  const status = readString(record.status, "project.assignment.status");
  if (status !== "draft" && status !== "confirmed") {
    throw new ProjectImportError("project.assignment.status の値が正しくありません。");
  }
  return {
    allocationPercent: readNumber(record.allocationPercent, "project.assignment.allocationPercent"),
    endDate: readDate(record.endDate, "project.assignment.endDate"),
    id: readString(record.id, "project.assignment.id"),
    memberId: readString(record.memberId, "project.assignment.memberId"),
    role: readString(record.role, "project.assignment.role"),
    startDate: readDate(record.startDate, "project.assignment.startDate"),
    status,
  };
}

function parseStaffingDemand(value: unknown): StaffingDemand {
  const record = assertRecord(value, "project.staffingDemand");
  const status = readString(record.status, "project.staffingDemand.status");
  if (status !== "open" && status !== "filled") {
    throw new ProjectImportError("project.staffingDemand.status の値が正しくありません。");
  }
  return {
    allocationPercent: readNumber(
      record.allocationPercent,
      "project.staffingDemand.allocationPercent",
    ),
    endDate: readDate(record.endDate, "project.staffingDemand.endDate"),
    id: readString(record.id, "project.staffingDemand.id"),
    requiredCount: readNumber(record.requiredCount, "project.staffingDemand.requiredCount"),
    role: readString(record.role, "project.staffingDemand.role"),
    startDate: readDate(record.startDate, "project.staffingDemand.startDate"),
    status,
  };
}

function readProjectStatus(value: unknown, label: string) {
  if (value === "active" || value === "archived") {
    return value;
  }
  throw new ProjectImportError(`${label} の値が正しくありません。`);
}

function readProjectLifecycleStatus(value: unknown, label: string): ProjectLifecycleStatus {
  if (value === "planning" || value === "inProgress" || value === "completed") {
    return value;
  }
  throw new ProjectImportError(`${label} の値が正しくありません。`);
}
