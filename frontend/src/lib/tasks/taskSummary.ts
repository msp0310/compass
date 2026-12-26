import type { ScheduleTask, TaskStatus } from "../../types/schedule";

export function normalizeProgressStatus(progress: number): TaskStatus {
  if (progress >= 100) {
    return "done";
  }
  if (progress > 0) {
    return "inProgress";
  }
  return "notStarted";
}

export function normalizeSummaryTasks(tasks: ScheduleTask[]): ScheduleTask[] {
  const byParent = new Map<string | null, ScheduleTask[]>();
  tasks.forEach((task) => {
    byParent.set(task.parentId, [...(byParent.get(task.parentId) ?? []), task]);
  });

  const taskMap = new Map(tasks.map((task) => [task.id, task]));
  const parentIds = [...taskMap.values()]
    .filter((task) => task.type === "summary" || task.type === "phase")
    .map((task) => task.id)
    .toReversed();

  parentIds.forEach((parentId) => {
    const parent = taskMap.get(parentId);
    const children = (byParent.get(parentId) ?? [])
      .map((child) => taskMap.get(child.id))
      .filter((task): task is ScheduleTask => Boolean(task));
    if (!parent || children.length === 0) {
      return;
    }
    const sourceChildren = getSummarySourceTasks(children);
    const progress = Math.round(
      sourceChildren.reduce((sum, task) => sum + task.progress, 0) / sourceChildren.length,
    );
    const status = deriveStatus(sourceChildren, progress);
    taskMap.set(parentId, {
      ...parent,
      ...getSummaryDateRange(children),
      progress,
      status,
    });
  });

  return tasks.map((task) => taskMap.get(task.id) ?? task);
}

/** 親行の集計対象を返します。作業が一つでもあれば、マイルストーンは期間や進捗に含めません。 */
function getSummarySourceTasks(children: ScheduleTask[]) {
  const actionableChildren = children.filter((child) => child.type !== "milestone");
  return actionableChildren.length > 0 ? actionableChildren : children;
}

/** 子タスクから親行の開始日と終了日を求めます。 */
export function getSummaryDateRange(children: ScheduleTask[]): Pick<ScheduleTask, "end" | "start"> {
  const sourceTasks = getSummarySourceTasks(children);
  return {
    end: sourceTasks.reduce(
      (latest, task) => (task.end > latest ? task.end : latest),
      sourceTasks[0].end,
    ),
    start: sourceTasks.reduce(
      (earliest, task) => (task.start < earliest ? task.start : earliest),
      sourceTasks[0].start,
    ),
  };
}

function deriveStatus(tasks: ScheduleTask[], progress: number): TaskStatus {
  if (tasks.some((task) => task.status === "delayed")) {
    return "delayed";
  }
  if (tasks.every((task) => task.status === "done")) {
    return "done";
  }
  if (progress > 0 || tasks.some((task) => task.status === "inProgress")) {
    return "inProgress";
  }
  return "notStarted";
}
