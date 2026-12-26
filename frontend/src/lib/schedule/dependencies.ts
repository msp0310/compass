import type { ScheduleTask } from "../../types/schedule";

export type DependencyIssue = {
  dateOrder: boolean;
  dependency: ScheduleTask;
  incomplete: boolean;
};

export function getDependencyIssues(
  task: Pick<ScheduleTask, "dependencies" | "start">,
  tasks: ScheduleTask[] | Map<string, ScheduleTask>,
): DependencyIssue[] {
  const taskById = Array.isArray(tasks) ? new Map(tasks.map((item) => [item.id, item])) : tasks;
  return (task.dependencies ?? [])
    .map((dependencyId) => taskById.get(dependencyId))
    .filter((dependency): dependency is ScheduleTask => Boolean(dependency))
    .map((dependency) => ({
      dateOrder: dependency.end >= task.start,
      dependency,
      incomplete: dependency.status !== "done",
    }))
    .filter((issue) => issue.dateOrder || issue.incomplete);
}
