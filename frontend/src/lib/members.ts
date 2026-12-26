import type { Member, ScheduleTask } from "../types/schedule";
export function isMemberActive(member: Pick<Member, "status">) {
  return member.status !== "inactive";
}
export function getActiveMembers(members: Member[]) {
  return members.filter(isMemberActive);
}
export function getActiveTeamMembers(members: Member[], teamMemberIds: string[]) {
  const teamMemberIdSet = new Set(teamMemberIds);
  return members.filter((member) => teamMemberIdSet.has(member.id) && isMemberActive(member));
}
export function getAssignableMembers(members: Member[]) {
  return members.filter(isMemberActive);
}
export function getMemberStatusLabel(member: Pick<Member, "status">) {
  return isMemberActive(member) ? "有効" : "休止中";
}

/** メンバーごとの担当タスク件数を、複数案件をまたいで集計します。 */
export function countMemberAssignments(taskGroups: ScheduleTask[][]) {
  const counts: Record<string, number> = {};
  taskGroups.flat().forEach((task) => {
    task.assigneeIds.forEach((memberId) => {
      counts[memberId] = (counts[memberId] ?? 0) + 1;
    });
  });
  return counts;
}
