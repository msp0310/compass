import type { ScheduleFilters, ScheduleTask, TaskRow } from "../../types/schedule";

/**
 * タスク階層を表示順の行へ平坦化します。
 * 配列コピーと再帰を避け、行数と階層の深さが増えてもスタックオーバーフローや
 * 不要な二次計算を起こさないようにします。
 */
export function flattenTasks(tasks: ScheduleTask[], collapsedIds = new Set<string>()): TaskRow[] {
  const childrenByParent = new Map<string, ScheduleTask[]>();
  tasks.forEach((task) => {
    const key = task.parentId ?? "root-level";
    const children = childrenByParent.get(key);
    if (children) {
      children.push(task);
    } else {
      childrenByParent.set(key, [task]);
    }
  });

  const rows: TaskRow[] = [];
  const stack = [...(childrenByParent.get("root-level") ?? [])]
    .toReversed()
    .map((task) => ({ depth: 0, task }));

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) {
      continue;
    }
    const children = childrenByParent.get(current.task.id) ?? [];
    rows.push({
      ...current.task,
      depth: current.depth,
      hasChildren: children.length > 0,
    });
    if (collapsedIds.has(current.task.id)) {
      continue;
    }
    for (let index = children.length - 1; index >= 0; index -= 1) {
      stack.push({ depth: current.depth + 1, task: children[index] });
    }
  }

  return rows;
}

export function filterTaskRows(rows: TaskRow[], filters: ScheduleFilters): TaskRow[] {
  const statusMatchedRows = rows.filter(
    (task) => filters.statuses[task.status] || task.type !== "task",
  );
  if (filters.assigneeId === "all") {
    return statusMatchedRows;
  }

  const rowById = new Map(rows.map((row) => [row.id, row]));
  const visibleIds = new Set<string>();
  statusMatchedRows.forEach((task) => {
    const directlyMatches =
      filters.assigneeId === "unassigned"
        ? (task.type === "task" || task.type === "milestone") && task.assigneeIds.length === 0
        : task.assigneeIds.includes(filters.assigneeId);
    if (!directlyMatches) {
      return;
    }

    let current: TaskRow | undefined = task;
    while (current) {
      visibleIds.add(current.id);
      current = current.parentId ? rowById.get(current.parentId) : undefined;
    }
  });

  return rows.filter((task) => visibleIds.has(task.id));
}

export function taskMatchesQuery(
  task: Pick<ScheduleTask, "assigneeIds" | "title">,
  query: string,
): boolean {
  const normalizedQuery = query.trim().toLowerCase();
  return (
    normalizedQuery.length > 0 &&
    (task.title.toLowerCase().includes(normalizedQuery) ||
      task.assigneeIds.some((id) => id.toLowerCase().includes(normalizedQuery)))
  );
}
