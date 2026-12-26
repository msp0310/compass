import type { ScheduleTask } from "../../types/schedule";

export function getTaskAssigneeAllocationMap(
  task: Pick<ScheduleTask, "assigneeAllocations" | "assigneeIds">,
) {
  const allocationMap = new Map<string, number>();
  const assigneeIds = [...new Set(task.assigneeIds)];
  if (assigneeIds.length === 0) {
    return allocationMap;
  }
  if (assigneeIds.length === 1) {
    allocationMap.set(assigneeIds[0], 100);
    return allocationMap;
  }

  const explicitAllocations = new Map(
    (task.assigneeAllocations ?? [])
      .filter(
        (allocation) =>
          assigneeIds.includes(allocation.memberId) &&
          Number.isFinite(allocation.percent) &&
          allocation.percent > 0,
      )
      .map((allocation) => [allocation.memberId, Math.min(Math.max(allocation.percent, 0), 100)]),
  );
  const explicitTotal = [...explicitAllocations.values()].reduce(
    (sum, percent) => sum + percent,
    0,
  );

  if (explicitAllocations.size === 0 || explicitTotal <= 0) {
    const equalShare = 100 / assigneeIds.length;
    assigneeIds.forEach((memberId) => allocationMap.set(memberId, equalShare));
    return allocationMap;
  }

  if (explicitTotal >= 100) {
    assigneeIds.forEach((memberId) => {
      const percent = explicitAllocations.get(memberId) ?? 0;
      allocationMap.set(memberId, (percent / explicitTotal) * 100);
    });
    return allocationMap;
  }

  const missingMemberIds = assigneeIds.filter((memberId) => !explicitAllocations.has(memberId));
  const missingShare =
    missingMemberIds.length > 0 ? (100 - explicitTotal) / missingMemberIds.length : 0;
  assigneeIds.forEach((memberId) => {
    allocationMap.set(memberId, explicitAllocations.get(memberId) ?? missingShare);
  });
  return allocationMap;
}

export function getTaskAssigneeAllocationPercent(
  task: Pick<ScheduleTask, "assigneeAllocations" | "assigneeIds">,
  memberId: string,
) {
  return getTaskAssigneeAllocationMap(task).get(memberId) ?? 0;
}
