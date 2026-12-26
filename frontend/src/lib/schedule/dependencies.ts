import type { ScheduleTask } from "../../types/schedule";
import { diffDays, getTodayKey } from "./dates";

/**
 * 前提タスクとの関係で利用者に伝える状態です。
 * `alert`は対応が必要な遅れ、`planned`は計画として重ねた工程を表します。
 */
export type DependencyIssue = {
  dependency: ScheduleTask;
  reason: "late" | "overlap" | "slipped";
  severity: "alert" | "planned";
};

type DependentTask = Pick<ScheduleTask, "baselineStart" | "dependencies" | "start" | "status">;

/** 前提が未完了なだけの状態は通常の計画とみなし、結果に含めません。 */
export function getDependencyIssues(
  task: DependentTask,
  tasks: ScheduleTask[] | Map<string, ScheduleTask>,
  todayKey = getTodayKey(),
): DependencyIssue[] {
  if (task.status === "done" || !task.dependencies?.length) {
    return [];
  }
  const taskById = Array.isArray(tasks) ? new Map(tasks.map((item) => [item.id, item])) : tasks;
  return task.dependencies.flatMap((dependencyId): DependencyIssue[] => {
    const dependency = taskById.get(dependencyId);
    if (!dependency || dependency.status === "done") {
      return [];
    }
    const overlaps = dependency.end >= task.start;
    const isLate = dependency.status === "delayed" || dependency.end < todayKey;
    if (isLate && (overlaps || task.start <= todayKey)) {
      return [{ dependency, reason: "late", severity: "alert" }];
    }
    if (!overlaps) {
      return [];
    }
    return hasOverlapGrown(task, dependency)
      ? [{ dependency, reason: "slipped", severity: "alert" }]
      : [{ dependency, reason: "overlap", severity: "planned" }];
  });
}

/** 前提タスクの遅れが影響し、対応が必要なタスクかを返します。 */
export function hasDependencyAlert(task: DependentTask, tasks: Map<string, ScheduleTask>) {
  return getDependencyIssues(task, tasks).some((issue) => issue.severity === "alert");
}

/** 基準計画がなければ遅れと判断できないため、計画上の重なりとして扱います。 */
function hasOverlapGrown(task: DependentTask, dependency: ScheduleTask) {
  if (!task.baselineStart || !dependency.baselineEnd) {
    return false;
  }
  return (
    diffDays(task.start, dependency.end) > diffDays(task.baselineStart, dependency.baselineEnd)
  );
}
