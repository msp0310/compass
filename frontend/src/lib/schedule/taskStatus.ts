import type { ProgressStats, ScheduleTask, TaskStatus } from "../../types/schedule";

export const statusLabels: Record<TaskStatus, string> = {
  notStarted: "未着手",
  inProgress: "進行中",
  done: "完了",
  delayed: "遅延",
};

export function getProgressStats(tasks: ScheduleTask[]): ProgressStats {
  const actionable = tasks.filter((task) => task.type === "task");
  const delayed = actionable.filter((task) => task.status === "delayed").length;
  const completed = actionable.filter((task) => task.status === "done").length;
  const totalProgress = actionable.reduce((sum, task) => sum + task.progress, 0);
  return {
    delayed,
    completed,
    total: actionable.length,
    progress: actionable.length > 0 ? Math.round(totalProgress / actionable.length) : 0,
  };
}
