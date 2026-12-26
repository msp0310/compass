import type { ScheduleWorkspace } from "../../data/scheduleRepository";
import type { Member, Project, Team } from "../../types/schedule";
import {
  formatAvailabilitySummary,
  formatCalendarHolidays,
  formatCapacityTotal,
  formatMemberNames,
  formatMemberRoles,
  formatProjectAssignments,
  formatProjectLifecycleStatus,
  formatProjectStatus,
  formatStaffingDemands,
  formatTeamMemberIds,
  formatTeamName,
  formatWorkWeek,
} from "./configFormatters";
import { addChange } from "./fieldChange";
import type { ConfigChangeReview, ConfigChangeRow, TaskFieldChange } from "./types";

export function buildWorkspaceConfigChangeReview({
  currentWorkspace,
  savedWorkspace,
}: {
  currentWorkspace: ScheduleWorkspace;
  savedWorkspace: ScheduleWorkspace;
}): ConfigChangeReview {
  const rows: ConfigChangeRow[] = [];
  const currentMembersById = getWorkspaceMemberNameMap(currentWorkspace);
  const savedMembersById = getWorkspaceMemberNameMap(savedWorkspace);
  const currentByProjectId = new Map(
    currentWorkspace.schedules.map((schedule) => [schedule.project.id, schedule]),
  );
  const savedByProjectId = new Map(
    savedWorkspace.schedules.map((schedule) => [schedule.project.id, schedule]),
  );
  const allProjectIds = new Set([...currentByProjectId.keys(), ...savedByProjectId.keys()]);

  allProjectIds.forEach((projectId) => {
    const currentSchedule = currentByProjectId.get(projectId);
    const savedSchedule = savedByProjectId.get(projectId);
    const projectLabel =
      currentSchedule?.project.workspace ?? savedSchedule?.project.workspace ?? projectId;

    if (!savedSchedule && currentSchedule) {
      rows.push({
        category: "project",
        detail: "新しいプロジェクト",
        fields: [
          {
            after: currentSchedule.project.rangeStart,
            before: "-",
            label: "開始日",
          },
          {
            after: currentSchedule.project.rangeEnd,
            before: "-",
            label: "終了日",
          },
        ],
        id: `project-added-${projectId}`,
        projectId,
        projectLabel,
        title: currentSchedule.project.workspace,
      });
      return;
    }

    if (savedSchedule && !currentSchedule) {
      rows.push({
        category: "project",
        detail: "プロジェクトを削除",
        fields: [
          {
            after: "-",
            before: savedSchedule.project.rangeStart,
            label: "開始日",
          },
          {
            after: "-",
            before: savedSchedule.project.rangeEnd,
            label: "終了日",
          },
        ],
        id: `project-removed-${projectId}`,
        projectId,
        projectLabel,
        title: savedSchedule.project.workspace,
      });
      return;
    }

    if (!currentSchedule || !savedSchedule) {
      return;
    }

    const projectFields = getProjectFieldChanges(
      savedSchedule.project,
      currentSchedule.project,
      savedWorkspace.teams,
      currentWorkspace.teams,
      savedMembersById,
      currentMembersById,
    );
    if (projectFields.length > 0) {
      rows.push({
        category: "project",
        detail: `${projectFields.length}項目を変更`,
        fields: projectFields,
        id: `project-updated-${projectId}`,
        projectId,
        projectLabel,
        title: currentSchedule.project.workspace,
      });
    }

    const calendarFields = getCalendarFieldChanges(
      savedSchedule.calendar,
      currentSchedule.calendar,
    );
    if (calendarFields.length > 0) {
      rows.push({
        category: "calendar",
        detail: `${calendarFields.length}項目を変更`,
        fields: calendarFields,
        id: `calendar-updated-${projectId}`,
        projectId,
        projectLabel,
        title: `${currentSchedule.project.workspace} のカレンダー`,
      });
    }

    const memberFields = getMemberDirectoryFieldChanges(
      savedSchedule.members,
      currentSchedule.members,
    );
    if (memberFields.length > 0) {
      rows.push({
        category: "member",
        detail: `${memberFields.length}項目を変更`,
        fields: memberFields,
        id: `members-updated-${projectId}`,
        projectId,
        projectLabel,
        title: `${currentSchedule.project.workspace} のメンバー設定`,
      });
    }
  });

  rows.push(
    ...getTeamChangeRows({
      currentMembersById,
      currentTeams: currentWorkspace.teams,
      savedMembersById,
      savedTeams: savedWorkspace.teams,
    }),
  );

  return summarizeConfigChangeRows(rows);
}

function summarizeConfigChangeRows(rows: ConfigChangeRow[]): ConfigChangeReview {
  return {
    calendarCount: rows.filter((row) => row.category === "calendar").length,
    fieldChangeCount: rows.reduce((total, row) => total + row.fields.length, 0),
    memberCount: rows.filter((row) => row.category === "member").length,
    projectCount: rows.filter((row) => row.category === "project").length,
    rows,
    teamCount: rows.filter((row) => row.category === "team").length,
    totalCount: rows.length,
  };
}

function getProjectFieldChanges(
  before: Project,
  after: Project,
  savedTeams: Team[],
  currentTeams: Team[],
  savedMembersById: Map<string, string>,
  currentMembersById: Map<string, string>,
) {
  const changes: TaskFieldChange[] = [];
  addChange(changes, "プロジェクト名", before.workspace, after.workspace);
  addChange(changes, "プロジェクトNo.", before.projectNo ?? "", after.projectNo ?? "");
  addChange(changes, "管理コード", before.name, after.name);
  addChange(
    changes,
    "所属チーム",
    formatTeamName(before.teamId, savedTeams),
    formatTeamName(after.teamId, currentTeams),
  );
  addChange(
    changes,
    "プロジェクトステータス",
    formatProjectLifecycleStatus(before),
    formatProjectLifecycleStatus(after),
  );
  addChange(
    changes,
    "プロジェクト要員",
    formatTeamMemberIds(before.memberIds ?? [], savedMembersById),
    formatTeamMemberIds(after.memberIds ?? [], currentMembersById),
  );
  addChange(
    changes,
    "アサイン計画",
    formatProjectAssignments(before.assignments ?? [], savedMembersById),
    formatProjectAssignments(after.assignments ?? [], currentMembersById),
  );
  addChange(
    changes,
    "要員要求",
    formatStaffingDemands(before.staffingDemands ?? []),
    formatStaffingDemands(after.staffingDemands ?? []),
  );
  addChange(changes, "開始日", before.rangeStart, after.rangeStart);
  addChange(changes, "終了日", before.rangeEnd, after.rangeEnd);
  addChange(
    changes,
    "次マイルストーン",
    `${before.nextMilestone.title} ${before.nextMilestone.date}`,
    `${after.nextMilestone.title} ${after.nextMilestone.date}`,
  );
  addChange(changes, "状態", formatProjectStatus(before), formatProjectStatus(after));
  return changes;
}

function getCalendarFieldChanges(
  before: ScheduleWorkspace["schedules"][number]["calendar"],
  after: ScheduleWorkspace["schedules"][number]["calendar"],
) {
  const changes: TaskFieldChange[] = [];
  addChange(changes, "カレンダー名", before.name, after.name);
  addChange(changes, "稼働曜日", formatWorkWeek(before.workWeek), formatWorkWeek(after.workWeek));
  addChange(
    changes,
    "休日",
    formatCalendarHolidays(before.holidays),
    formatCalendarHolidays(after.holidays),
  );
  return changes;
}

function getMemberDirectoryFieldChanges(before: Member[], after: Member[]) {
  const changes: TaskFieldChange[] = [];
  addChange(
    changes,
    "有効メンバー",
    formatMemberNames(before, "active"),
    formatMemberNames(after, "active"),
  );
  addChange(
    changes,
    "休止メンバー",
    formatMemberNames(before, "inactive"),
    formatMemberNames(after, "inactive"),
  );
  addChange(changes, "週キャパ合計", formatCapacityTotal(before), formatCapacityTotal(after));
  addChange(
    changes,
    "非稼働日",
    formatAvailabilitySummary(before),
    formatAvailabilitySummary(after),
  );
  addChange(changes, "ロール", formatMemberRoles(before), formatMemberRoles(after));
  return changes;
}

function getTeamChangeRows({
  currentMembersById,
  currentTeams,
  savedMembersById,
  savedTeams,
}: {
  currentMembersById: Map<string, string>;
  currentTeams: Team[];
  savedMembersById: Map<string, string>;
  savedTeams: Team[];
}): ConfigChangeRow[] {
  const currentById = new Map(currentTeams.map((team) => [team.id, team]));
  const savedById = new Map(savedTeams.map((team) => [team.id, team]));
  const allIds = new Set([...currentById.keys(), ...savedById.keys()]);
  const rows: ConfigChangeRow[] = [];

  allIds.forEach((teamId) => {
    const before = savedById.get(teamId);
    const after = currentById.get(teamId);
    if (!before && after) {
      rows.push({
        category: "team",
        detail: "新しいチーム",
        fields: [
          { after: after.name, before: "-", label: "チーム名" },
          {
            after: formatTeamMemberIds(after.memberIds, currentMembersById),
            before: "-",
            label: "所属メンバー",
          },
        ],
        id: `team-added-${teamId}`,
        title: after.name,
      });
      return;
    }
    if (before && !after) {
      rows.push({
        category: "team",
        detail: "チームを削除",
        fields: [
          { after: "-", before: before.name, label: "チーム名" },
          {
            after: "-",
            before: formatTeamMemberIds(before.memberIds, savedMembersById),
            label: "所属メンバー",
          },
        ],
        id: `team-removed-${teamId}`,
        title: before.name,
      });
      return;
    }
    if (!before || !after) {
      return;
    }
    const fields: TaskFieldChange[] = [];
    addChange(fields, "チーム名", before.name, after.name);
    addChange(fields, "チーム記号", before.code, after.code);
    addChange(fields, "説明", before.description, after.description);
    addChange(
      fields,
      "所属メンバー",
      formatTeamMemberIds(before.memberIds, savedMembersById),
      formatTeamMemberIds(after.memberIds, currentMembersById),
    );
    if (fields.length === 0) {
      return;
    }
    rows.push({
      category: "team",
      detail: `${fields.length}項目を変更`,
      fields,
      id: `team-updated-${teamId}`,
      title: after.name,
    });
  });

  return rows;
}

function getWorkspaceMemberNameMap(workspace: ScheduleWorkspace) {
  const members = new Map<string, string>();
  workspace.schedules.forEach((schedule) => {
    schedule.members.forEach((member) => {
      if (!members.has(member.id)) {
        members.set(member.id, member.name);
      }
    });
  });
  return members;
}
