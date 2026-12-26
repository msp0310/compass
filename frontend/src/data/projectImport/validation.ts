import type { ScheduleTask } from "../../types/schedule";
import type { ProjectImportData, ProjectImportValidation } from "./types";
import { getDuplicates, isValidDateKey, uniqueMessages } from "./valueUtils";

export function validateProjectImportData(data: ProjectImportData): ProjectImportValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const memberIds = new Set(data.members.map((member) => member.id));
  const taskIds = new Set(data.tasks.map((task) => task.id));
  const duplicateMemberIds = getDuplicates(data.members.map((member) => member.id));
  const duplicateTaskIds = getDuplicates(data.tasks.map((task) => task.id));
  const duplicateHolidayDates = getDuplicates(
    data.calendar.holidays.map((holiday) => holiday.date),
  );

  if (data.tasks.length === 0) {
    errors.push("タスクが1件もありません。");
  }
  if (duplicateMemberIds.length > 0) {
    errors.push(`メンバーIDが重複しています: ${duplicateMemberIds.join(", ")}`);
  }
  if (duplicateTaskIds.length > 0) {
    errors.push(`タスクIDが重複しています: ${duplicateTaskIds.join(", ")}`);
  }
  if (duplicateHolidayDates.length > 0) {
    warnings.push(`休日が重複しています: ${duplicateHolidayDates.join(", ")}`);
  }
  if (new Set(data.calendar.workWeek).size !== data.calendar.workWeek.length) {
    warnings.push("稼働曜日が重複しています。");
  }
  if (data.project.rangeEnd < data.project.rangeStart) {
    errors.push("プロジェクト終了日が開始日より前です。");
  }
  if (!isValidDateKey(data.project.rangeStart) || !isValidDateKey(data.project.rangeEnd)) {
    errors.push("プロジェクト期間の日付が実在しません。");
  }
  if (!isValidDateKey(data.project.nextMilestone.date)) {
    errors.push("次のマイルストーン日が実在しません。");
  } else if (
    data.project.nextMilestone.date < data.project.rangeStart ||
    data.project.nextMilestone.date > data.project.rangeEnd
  ) {
    warnings.push("次のマイルストーンがプロジェクト期間外です。");
  }
  if (data.team && data.team.id !== data.project.teamId) {
    warnings.push("チーム定義のIDとプロジェクトのteamIdが異なります。");
  }
  if (data.team && data.team.memberIds.some((memberId) => !memberIds.has(memberId))) {
    errors.push("チーム所属メンバーに存在しないメンバーIDがあります。");
  }
  if (data.project.memberIds?.some((memberId) => !memberIds.has(memberId))) {
    errors.push("プロジェクト要員に存在しないメンバーIDがあります。");
  }
  if (data.project.assignments?.some((assignment) => !memberIds.has(assignment.memberId))) {
    errors.push("アサイン計画に存在しないメンバーIDがあります。");
  }
  const duplicateAssignmentIds = getDuplicates(
    (data.project.assignments ?? []).map((assignment) => assignment.id),
  );
  if (duplicateAssignmentIds.length > 0) {
    errors.push(`アサイン計画IDが重複しています: ${duplicateAssignmentIds.join(", ")}`);
  }
  (data.project.assignments ?? []).forEach((assignment) => {
    if (
      assignment.startDate > assignment.endDate ||
      assignment.allocationPercent < 1 ||
      assignment.allocationPercent > 100
    ) {
      errors.push(`アサイン計画「${assignment.id}」の期間または配分率が不正です。`);
    }
  });
  (data.project.staffingDemands ?? []).forEach((demand) => {
    if (
      demand.startDate > demand.endDate ||
      demand.requiredCount < 1 ||
      demand.allocationPercent < 1 ||
      demand.allocationPercent > 100
    ) {
      errors.push(`要員要求「${demand.id}」の内容が不正です。`);
    }
  });
  if (
    data.team &&
    data.project.memberIds?.some((memberId) => !data.team?.memberIds.includes(memberId))
  ) {
    warnings.push("プロジェクト要員にチーム所属外のメンバーが含まれています。");
  }
  if (data.tasks.every((task) => task.parentId !== null)) {
    errors.push("ルートタスクがありません。");
  }

  data.members.forEach((member) => {
    if (member.capacityHours <= 0) {
      warnings.push(`${member.name} の稼働時間が0以下です。`);
    }
  });

  data.tasks.forEach((task) => {
    if (!isValidDateKey(task.start) || !isValidDateKey(task.end)) {
      errors.push(`${task.title} の開始日または終了日が実在しません。`);
    }
    if (task.end < task.start) {
      errors.push(`${task.title} の終了日が開始日より前です。`);
    }
    if (task.start < data.project.rangeStart || task.end > data.project.rangeEnd) {
      warnings.push(`${task.title} がプロジェクト期間外にあります。`);
    }
    if (task.type === "milestone" && task.start !== task.end) {
      errors.push(`${task.title} はマイルストーンですが開始日と終了日が異なります。`);
    }
    if (
      task.baselineStart != null &&
      task.baselineEnd != null &&
      task.baselineEnd < task.baselineStart
    ) {
      errors.push(`${task.title} の基準計画終了日が開始日より前です。`);
    }
    if (
      (task.baselineStart != null && !isValidDateKey(task.baselineStart)) ||
      (task.baselineEnd != null && !isValidDateKey(task.baselineEnd))
    ) {
      errors.push(`${task.title} の基準計画日付が実在しません。`);
    }
    if (task.parentId === task.id) {
      errors.push(`${task.title} の親IDが自分自身です。`);
    }
    if (task.parentId !== null && !taskIds.has(task.parentId)) {
      errors.push(`${task.title} の親タスクが見つかりません。`);
    }
    const parent = task.parentId
      ? data.tasks.find((candidate) => candidate.id === task.parentId)
      : null;
    if (parent && parent.type !== "summary" && parent.type !== "phase") {
      errors.push(`${task.title} の親タスクはフェーズまたはサマリーではありません。`);
    }
    task.assigneeIds.forEach((assigneeId) => {
      if (!memberIds.has(assigneeId)) {
        errors.push(`${task.title} の担当者ID「${assigneeId}」が見つかりません。`);
      }
    });
    const allocationMemberIds = new Set(task.assigneeIds);
    (task.assigneeAllocations ?? []).forEach((allocation) => {
      if (!allocationMemberIds.has(allocation.memberId)) {
        warnings.push(
          `${task.title} の担当配分に担当者ではないメンバーID「${allocation.memberId}」があります。`,
        );
      }
      if (allocation.percent < 0 || allocation.percent > 100) {
        warnings.push(`${task.title} の担当配分が0-100%の範囲外です。`);
      }
    });
    const allocationTotal = (task.assigneeAllocations ?? []).reduce(
      (sum, allocation) => sum + allocation.percent,
      0,
    );
    if (
      task.assigneeAllocations != null &&
      task.assigneeAllocations.length > 0 &&
      Math.round(allocationTotal) !== 100
    ) {
      warnings.push(`${task.title} の担当配分合計が100%ではありません。`);
    }
    if (task.assigneeIds.length === 0 && task.type !== "summary") {
      warnings.push(`${task.title} に担当者が設定されていません。`);
    }
    (task.dependencies ?? []).forEach((dependencyId) => {
      if (dependencyId === task.id) {
        errors.push(`${task.title} が自分自身に依存しています。`);
      } else if (!taskIds.has(dependencyId)) {
        errors.push(`${task.title} の依存タスク「${dependencyId}」が見つかりません。`);
      }
    });
  });

  findParentCycles(data.tasks).forEach((title) => {
    errors.push(`${title} の階層に循環があります。`);
  });
  findDependencyCycles(data.tasks).forEach((title) => {
    errors.push(`${title} の依存関係に循環があります。`);
  });

  return {
    errors: uniqueMessages(errors),
    warnings: uniqueMessages(warnings),
  };
}

function findDependencyCycles(tasks: ScheduleTask[]) {
  return findCycles(tasks, (task) => task.dependencies ?? []);
}

function findParentCycles(tasks: ScheduleTask[]) {
  return findCycles(tasks, (task) => (task.parentId ? [task.parentId] : []));
}

function findCycles(tasks: ScheduleTask[], getNextIds: (task: ScheduleTask) => string[]) {
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const cyclicTitles = new Set<string>();

  function visit(task: ScheduleTask) {
    if (visiting.has(task.id)) {
      cyclicTitles.add(task.title);
      return;
    }
    if (visited.has(task.id)) {
      return;
    }

    visiting.add(task.id);
    getNextIds(task).forEach((nextId) => {
      const nextTask = taskById.get(nextId);
      if (nextTask) {
        visit(nextTask);
      }
    });
    visiting.delete(task.id);
    visited.add(task.id);
  }

  tasks.forEach(visit);
  return [...cyclicTitles];
}
