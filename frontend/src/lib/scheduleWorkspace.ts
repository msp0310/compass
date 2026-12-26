import type { ScheduleSnapshot, ScheduleWorkspace } from "../data/scheduleRepository";
import { normalizeSummaryTasks } from "./tasks/taskSummary";

/** 取得済み案件を重複なくワークスペースへ追加または置換します。 */
export function mergeScheduleIntoWorkspace(
  workspace: ScheduleWorkspace,
  schedule: ScheduleSnapshot,
): ScheduleWorkspace {
  // 親行の集計値を取り込み時にそろえ、画面側の再集計を未保存の変更と誤判定させません。
  const normalized = { ...schedule, tasks: normalizeSummaryTasks(schedule.tasks) };
  const exists = workspace.schedules.some((item) => item.project.id === schedule.project.id);
  return {
    ...workspace,
    schedules: exists
      ? workspace.schedules.map((item) =>
          item.project.id === schedule.project.id ? normalized : item,
        )
      : [...workspace.schedules, normalized],
  };
}
