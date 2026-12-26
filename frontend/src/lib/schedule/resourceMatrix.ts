import type {
  CalendarDefinition,
  Member,
  ResourceRowModel,
  ScheduleTask,
  TimelineColumn,
  UtilizationTone,
} from "../../types/schedule";
import { getTaskAssigneeAllocationPercent } from "./assigneeAllocations";
import { addDays, parseDate, toDateKey } from "./dates";
import {
  getMemberAvailableWorkingDays,
  getMemberUnavailableWorkingDays,
  getWorkingDays,
} from "./workingDays";

export function buildResourceMatrix(
  tasks: (ScheduleTask & {
    sourceProjectId?: string;
    sourceProjectName?: string;
  })[],
  members: Member[],
  weeks: TimelineColumn[],
  calendar: CalendarDefinition,
  includeCalendar = true,
): ResourceRowModel[] {
  const actionable = tasks.filter((task) => task.type === "task");
  const actionableByMember = new Map<
    string,
    {
      allocationPercent: number;
      task: (typeof actionable)[number];
      taskHours: number;
      totalWorkingDays: number;
    }[]
  >();
  actionable.forEach((task) => {
    const totalWorkingDays = Math.max(
      getWorkingDays(task.start, task.end, calendar, includeCalendar),
      1,
    );
    const taskHours = task.effortHours ?? totalWorkingDays * 8;
    task.assigneeIds.forEach((memberId) => {
      const allocationPercent = getTaskAssigneeAllocationPercent(task, memberId);
      if (allocationPercent <= 0) {
        return;
      }
      actionableByMember.set(memberId, [
        ...(actionableByMember.get(memberId) ?? []),
        {
          allocationPercent,
          task,
          taskHours,
          totalWorkingDays,
        },
      ]);
    });
  });
  return members.map((member) => {
    const assignedTasks = actionableByMember.get(member.id) ?? [];
    const cells = weeks.map((week) => {
      const weekStart = parseDate(week.start ?? week.key);
      const weekEnd = addDays(weekStart, week.span - 1);
      const weekStartKey = toDateKey(weekStart);
      const weekEndKey = toDateKey(weekEnd);
      const weekWorkingDays = getWorkingDays(weekStartKey, weekEndKey, calendar, includeCalendar);
      const availableWorkingDays = getMemberAvailableWorkingDays(
        weekStartKey,
        weekEndKey,
        calendar,
        member,
        includeCalendar,
      );
      const unavailableDays = getMemberUnavailableWorkingDays(
        weekStartKey,
        weekEndKey,
        calendar,
        member,
        includeCalendar,
      );
      const capacityHours =
        weekWorkingDays > 0
          ? (member.capacityHours / weekWorkingDays) * availableWorkingDays
          : member.capacityHours;
      const contributions = assignedTasks
        .flatMap(({ allocationPercent, task, taskHours, totalWorkingDays }) => {
          const taskStart = parseDate(task.start);
          const taskEnd = parseDate(task.end);
          const overlapStart = taskStart > weekStart ? taskStart : weekStart;
          const overlapEnd = taskEnd < weekEnd ? taskEnd : weekEnd;
          if (overlapStart > overlapEnd) {
            return [];
          }
          const workingDays = getWorkingDays(
            toDateKey(overlapStart),
            toDateKey(overlapEnd),
            calendar,
            includeCalendar,
          );
          const contributionHours =
            ((taskHours / totalWorkingDays) * workingDays * allocationPercent) / 100;
          if (contributionHours <= 0) {
            return [];
          }
          return [
            {
              allocationPercent: Math.round(allocationPercent),
              assigneeCount: task.assigneeIds.length,
              end: task.end,
              hours: roundResourceContributionHours(contributionHours),
              progress: task.progress,
              projectId: task.sourceProjectId,
              projectName: task.sourceProjectName,
              start: task.start,
              status: task.status,
              taskId: task.id,
              title: task.title,
            },
          ];
        })
        .toSorted((a, b) => b.hours - a.hours || a.start.localeCompare(b.start));
      const hours = contributions.reduce((sum, contribution) => sum + contribution.hours, 0);
      const percent =
        capacityHours > 0 ? Math.round((hours / capacityHours) * 100) : hours > 0 ? 100 : 0;
      let tone: UtilizationTone = "good";
      if (percent >= 100) {
        tone = "danger";
      } else if (percent >= 82) {
        tone = "warning";
      }
      return {
        capacityHours: Math.round(capacityHours),
        contributions,
        week: week.key,
        hours: Math.round(hours),
        percent,
        tone,
        unavailableDays,
      };
    });
    const average = cells.reduce((sum, cell) => sum + cell.percent, 0) / cells.length;
    return {
      member,
      utilization: Math.round(average),
      cells,
    };
  });
}

function roundResourceContributionHours(hours: number): number {
  return Math.round(hours * 10) / 10;
}
