import type { ScheduleWorkspace } from "../../data/scheduleRepository";
import type { Member, Project, Team } from "../../types/schedule";
import { getProjectLifecycleStatus, projectLifecycleLabels } from "../projects";

export function formatProjectAssignments(
  assignments: NonNullable<Project["assignments"]>,
  membersById: Map<string, string>,
) {
  if (assignments.length === 0) {
    return "なし";
  }
  return [...assignments]
    .toSorted((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id))
    .map(
      (assignment) =>
        `${membersById.get(assignment.memberId) ?? assignment.memberId} ${assignment.role} ${assignment.allocationPercent}% ${assignment.startDate}-${assignment.endDate} ${assignment.status === "confirmed" ? "確定" : "仮"}`,
    )
    .join(" / ");
}

export function formatStaffingDemands(demands: NonNullable<Project["staffingDemands"]>) {
  if (demands.length === 0) {
    return "なし";
  }
  return [...demands]
    .toSorted((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id))
    .map(
      (demand) =>
        `${demand.role} ${demand.requiredCount}名 ${demand.allocationPercent}% ${demand.startDate}-${demand.endDate} ${demand.status === "filled" ? "充足" : "未充足"}`,
    )
    .join(" / ");
}

export function formatProjectStatus(project: Project) {
  return project.status === "archived" ? "アーカイブ" : "有効";
}

export function formatProjectLifecycleStatus(project: Project) {
  return projectLifecycleLabels[getProjectLifecycleStatus(project)];
}

export function formatTeamName(teamId: string | null, teams: Team[]) {
  if (teamId === null) {
    return "未所属";
  }
  return teams.find((team) => team.id === teamId)?.name ?? teamId;
}

export function formatWorkWeek(days: number[]) {
  const labels = ["日", "月", "火", "水", "木", "金", "土"];
  return [...days]
    .toSorted((a, b) => a - b)
    .map((day) => labels[day] ?? String(day))
    .join(", ");
}

export function formatCalendarHolidays(
  holidays: ScheduleWorkspace["schedules"][number]["calendar"]["holidays"],
) {
  if (holidays.length === 0) {
    return "なし";
  }
  return [...holidays]
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .map((holiday) => `${holiday.date} ${holiday.name}`)
    .join(" / ");
}

export function formatMemberNames(members: Member[], status: "active" | "inactive") {
  const names = members
    .filter((member) =>
      status === "active" ? member.status !== "inactive" : member.status === "inactive",
    )
    .map((member) => member.name)
    .toSorted((a, b) => a.localeCompare(b, "ja"));
  return names.length > 0 ? names.join(", ") : "なし";
}

export function formatCapacityTotal(members: Member[]) {
  const total = members
    .filter((member) => member.status !== "inactive")
    .reduce((sum, member) => sum + member.capacityHours, 0);
  return `${total}h/週`;
}

export function formatAvailabilitySummary(members: Member[]) {
  const rows = members
    .flatMap((member) =>
      (member.availabilityOverrides ?? []).map(
        (override) => `${member.name}:${override.date} ${override.label}`,
      ),
    )
    .toSorted((a, b) => a.localeCompare(b, "ja"));
  return rows.length > 0 ? rows.join(" / ") : "なし";
}

export function formatMemberRoles(members: Member[]) {
  return members
    .map((member) => `${member.initials}:${member.role}`)
    .toSorted((a, b) => a.localeCompare(b, "ja"))
    .join(", ");
}

export function formatTeamMemberIds(memberIds: string[], membersById: Map<string, string>) {
  if (memberIds.length === 0) {
    return "なし";
  }
  return [...memberIds]
    .toSorted((a, b) => a.localeCompare(b))
    .map((memberId) => membersById.get(memberId) ?? memberId)
    .join(", ");
}
