import type { CalendarDefinition, ScheduleTask, TaskType } from "../../types/schedule";
import { addDays, diffDays, parseDate, toDateKey } from "../schedule/dates";
import {
  addWorkingDays,
  getWorkingDays,
  getWorkingDaySpan,
  isWorkingDay,
} from "../schedule/workingDays";
import { getSummaryDateRange, normalizeSummaryTasks } from "./taskSummary";

type DateRange = Pick<ScheduleTask, "end" | "start">;

/** 先行タスクの遅れを受けて動く後続タスクと、その移動量です。 */
export type CascadeMove = {
  after: DateRange;
  before: DateRange;
  causeTaskId: string;
  causeTitle: string;
  delayDays: number;
  taskId: string;
  title: string;
  type: TaskType;
};

/** 影響を受けるものの、実績があるため動かさない後続タスクです。 */
export type CascadeHeldTask = {
  reason: "done" | "started";
  taskId: string;
  title: string;
};

export type DependencyCascadePlan = {
  held: CascadeHeldTask[];
  moves: CascadeMove[];
  /** 後続の移動まで反映したタスク一覧。動くものがなければ`after`と同じです。 */
  tasks: ScheduleTask[];
};

type PlanDependencyCascadeInput = {
  after: ScheduleTask[];
  before: ScheduleTask[];
  calendar: CalendarDefinition;
  calendarAware: boolean;
};

/**
 * 日程変更で終了日が遅れたタスクを起点に、後続タスクの移動案を作ります。
 * 移動量は、前提タスクが遅れた稼働日数を上限とします。
 * 利用者が直接動かしたタスクは意図した配置とみなし、ここでは動かしません。
 */
export function planDependencyCascade({
  after,
  before,
  calendar,
  calendarAware,
}: PlanDependencyCascadeInput): DependencyCascadePlan {
  const beforeById = new Map(before.map((task) => [task.id, task]));
  const taskById = new Map(after.map((task) => [task.id, task]));
  const originalById = new Map(after.map((task) => [task.id, task]));
  const childrenByParent = groupBy(after, (task) => (task.parentId ? [task.parentId] : []));
  const successorsByTask = groupBy(after, (task) => task.dependencies ?? []);
  const editedIds = new Set(
    after.filter((task) => hasDateChange(beforeById.get(task.id), task)).map((task) => task.id),
  );
  const queue = after
    .filter((task) => task.end > (beforeById.get(task.id)?.end ?? task.end))
    .map((task) => task.id);
  const causeByTask = new Map<string, string>();
  const held = new Map<string, CascadeHeldTask>();

  /** フェーズなら配下の末端タスク、それ以外は自分自身を返します。 */
  function getMovableLeaves(task: ScheduleTask): ScheduleTask[] {
    const leaves: ScheduleTask[] = [];
    const stack = [task.id];
    while (stack.length > 0) {
      const id = stack.pop()!;
      const current = taskById.get(id)!;
      if (current.type === "summary" || current.type === "phase") {
        stack.push(...(childrenByParent.get(id) ?? []).map((child) => child.id));
        continue;
      }
      if (editedIds.has(id)) {
        continue;
      }
      const reason = getHoldReason(current);
      if (reason) {
        held.set(id, { reason, taskId: id, title: current.title });
        continue;
      }
      leaves.push(current);
    }
    return leaves;
  }

  /** 末端の移動を親の期間へ反映し、親を先行とするタスクにも遅れを伝えます。 */
  function updateAncestors(parentId: string | null) {
    let currentId = parentId;
    while (currentId) {
      const parent = taskById.get(currentId);
      if (!parent) {
        return;
      }
      const children = (childrenByParent.get(currentId) ?? []).map(
        (child) => taskById.get(child.id)!,
      );
      const range = getSummaryDateRange(children);
      if (range.start === parent.start && range.end === parent.end) {
        return;
      }
      taskById.set(currentId, { ...parent, ...range });
      if (range.end > parent.end) {
        queue.push(currentId);
      }
      currentId = parent.parentId;
    }
  }

  // 走査中に追加した要素もfor...ofの対象になるため、波及先を末尾へ積みながら処理します。
  for (const sourceId of queue) {
    const source = taskById.get(sourceId)!;
    // 移動量は起点の遅れを超えないため、依存関係が循環していても処理は必ず終わります。
    const delayDays = getWorkingDays(
      shiftByDays(beforeById.get(sourceId)?.end ?? source.end, 1),
      source.end,
      calendar,
      calendarAware,
    );

    for (const { id } of successorsByTask.get(source.id) ?? []) {
      const successor = taskById.get(id)!;
      if (successor.start > source.end) {
        continue;
      }
      const original = originalById.get(id)!;
      const nextStart = shiftByWorkingDays(source.end, 1, calendar, calendarAware);
      const daysToClear = getWorkingDays(
        original.start,
        shiftByDays(nextStart, -1),
        calendar,
        calendarAware,
      );
      // 元から重ねて計画された工程は、重なりを解消せず遅れた日数だけ動かします。
      const shiftDays = Math.min(daysToClear, delayDays);
      if (shiftDays === 0) {
        continue;
      }
      const isGroup = successor.type === "summary" || successor.type === "phase";
      for (const leaf of getMovableLeaves(successor)) {
        const originalLeaf = originalById.get(leaf.id)!;
        const start =
          isGroup || daysToClear > delayDays
            ? shiftByWorkingDays(originalLeaf.start, shiftDays, calendar, calendarAware)
            : nextStart;
        if (start <= leaf.start) {
          continue;
        }
        const end =
          leaf.type === "milestone"
            ? start
            : addWorkingDays(
                start,
                getWorkingDaySpan(originalLeaf.start, originalLeaf.end, calendar, calendarAware),
                calendar,
                calendarAware,
              );
        taskById.set(leaf.id, { ...leaf, end, start });
        causeByTask.set(leaf.id, source.id);
        if (end > leaf.end) {
          queue.push(leaf.id);
        }
        updateAncestors(leaf.parentId);
      }
    }
  }

  if (causeByTask.size === 0) {
    return { held: [...held.values()], moves: [], tasks: after };
  }
  const moves = after
    .filter((task) => causeByTask.has(task.id))
    .map((task): CascadeMove => {
      const moved = taskById.get(task.id)!;
      const causeTaskId = causeByTask.get(task.id)!;
      return {
        after: { end: moved.end, start: moved.start },
        before: { end: task.end, start: task.start },
        causeTaskId,
        causeTitle: originalById.get(causeTaskId)?.title ?? causeTaskId,
        delayDays: diffDays(task.end, moved.end),
        taskId: task.id,
        title: task.title,
        type: task.type,
      };
    });
  return {
    held: [...held.values()],
    moves,
    tasks: normalizeSummaryTasks(after.map((task) => taskById.get(task.id)!)),
  };
}

function groupBy(tasks: ScheduleTask[], getKeys: (task: ScheduleTask) => string[]) {
  const groups = new Map<string, ScheduleTask[]>();
  tasks.forEach((task) => {
    getKeys(task).forEach((key) => {
      const group = groups.get(key);
      if (group) {
        group.push(task);
      } else {
        groups.set(key, [task]);
      }
    });
  });
  return groups;
}

function hasDateChange(before: ScheduleTask | undefined, after: ScheduleTask) {
  return !before || before.start !== after.start || before.end !== after.end;
}

function getHoldReason(task: ScheduleTask): CascadeHeldTask["reason"] | null {
  if (task.status === "done") {
    return "done";
  }
  return task.status === "inProgress" || task.actualStart ? "started" : null;
}

function shiftByDays(date: string, days: number) {
  return toDateKey(addDays(parseDate(date), days));
}

/** 指定した稼働日数だけ後ろの稼働日を返します。 */
function shiftByWorkingDays(
  date: string,
  days: number,
  calendar: CalendarDefinition,
  calendarAware: boolean,
) {
  let current = parseDate(date);
  let remaining = days;
  while (remaining > 0) {
    current = addDays(current, 1);
    if (isWorkingDay(current, calendar, calendarAware)) {
      remaining -= 1;
    }
  }
  return toDateKey(current);
}
