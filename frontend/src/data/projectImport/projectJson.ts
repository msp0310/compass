import type {
  CalendarDefinition,
  Member,
  MemberAvailabilityOverride,
  MemberAvailabilityOverrideType,
  MemberStatus,
  Team,
} from "../../types/schedule";
import { parseProjectIssue, parseProjectWorkLog } from "./projectJsonActivity";
import { parseProject } from "./projectJsonProject";
import { parseTask } from "./projectJsonTask";
import { type ProjectImportData, ProjectImportError } from "./types";
import { assertRecord, readArray, readDate, readNumber, readString } from "./valueReaders";

export function parseProjectImportJson(source: string): ProjectImportData {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new ProjectImportError("JSONの形式を確認してください。");
  }

  const record = assertRecord(parsed, "インポートファイル");
  return {
    calendar: parseCalendar(record.calendar),
    issues: record.issues == null ? [] : readArray(record.issues, "issues").map(parseProjectIssue),
    members: readArray(record.members, "members").map(parseMember),
    project: parseProject(record.project),
    tasks: readArray(record.tasks, "tasks").map(parseTask),
    team: record.team == null ? undefined : parseTeam(record.team),
    workLogs:
      record.workLogs == null
        ? []
        : readArray(record.workLogs, "workLogs").map(parseProjectWorkLog),
  };
}

function parseCalendar(value: unknown): CalendarDefinition {
  const record = assertRecord(value, "calendar");
  const workWeek = readArray(record.workWeek, "calendar.workWeek");
  if (
    !workWeek.every(
      (day): day is number =>
        typeof day === "number" && Number.isInteger(day) && day >= 0 && day <= 6,
    )
  ) {
    throw new ProjectImportError("稼働日の形式が正しくありません。");
  }

  return {
    holidays: readArray(record.holidays, "calendar.holidays").map(parseHoliday),
    id: readString(record.id, "calendar.id"),
    name: readString(record.name, "calendar.name"),
    workWeek,
  };
}

function parseHoliday(value: unknown) {
  const record = assertRecord(value, "holiday");
  return {
    date: readDate(record.date, "holiday.date"),
    name: readString(record.name, "holiday.name"),
  };
}

function parseMember(value: unknown): Member {
  const record = assertRecord(value, "member");
  return {
    availabilityOverrides:
      record.availabilityOverrides == null
        ? undefined
        : readArray(record.availabilityOverrides, "member.availabilityOverrides").map(
            parseMemberAvailabilityOverride,
          ),
    capacityHours: readNumber(record.capacityHours, "member.capacityHours"),
    color: readString(record.color, "member.color"),
    id: readString(record.id, "member.id"),
    inactiveAt:
      record.inactiveAt == null ? undefined : readString(record.inactiveAt, "member.inactiveAt"),
    initials: readString(record.initials, "member.initials"),
    name: readString(record.name, "member.name"),
    role: readString(record.role, "member.role"),
    status: record.status == null ? undefined : readMemberStatus(record.status, "member.status"),
  };
}

function parseMemberAvailabilityOverride(value: unknown): MemberAvailabilityOverride {
  const record = assertRecord(value, "member.availabilityOverride");
  return {
    date: readDate(record.date, "member.availabilityOverride.date"),
    id: readString(record.id, "member.availabilityOverride.id"),
    label: readString(record.label, "member.availabilityOverride.label"),
    type: readMemberAvailabilityOverrideType(record.type, "member.availabilityOverride.type"),
  };
}

function parseTeam(value: unknown): Team {
  const record = assertRecord(value, "team");
  return {
    code: readString(record.code, "team.code"),
    description: readString(record.description, "team.description"),
    id: readString(record.id, "team.id"),
    memberIds: readArray(record.memberIds, "team.memberIds").map((id) =>
      readString(id, "team.memberIds"),
    ),
    name: readString(record.name, "team.name"),
  };
}

function readMemberStatus(value: unknown, label: string): MemberStatus {
  if (value === "active" || value === "inactive") {
    return value;
  }
  throw new ProjectImportError(`${label} の値が正しくありません。`);
}

function readMemberAvailabilityOverrideType(
  value: unknown,
  label: string,
): MemberAvailabilityOverrideType {
  if (value === "unavailable") {
    return value;
  }
  throw new ProjectImportError(`${label} の値が正しくありません。`);
}
