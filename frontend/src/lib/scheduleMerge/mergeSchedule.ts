import type { ScheduleSnapshot } from "../../data/scheduleRepository";
import type { ScheduleTask } from "../../types/schedule";
import { normalizeSummaryTasks } from "../tasks/taskSummary";
import {
  calendarRules,
  createProjectRules,
  createTaskRules,
  issueRules,
  memberRules,
  workLogRules,
} from "./scheduleMergeRules";
import {
  isSameValue,
  mergeList,
  mergeListItems,
  mergeRecord,
  MergeSession,
  orderItems,
  type ListRules,
  type MergeItem,
  type MergeRules,
  type MergeSide,
  type ScheduleConflict,
} from "./threeWayMerge";

type MergeScheduleInput = {
  /** 編集前に読み込んだ内容です。 */
  base: ScheduleSnapshot;
  /** 競合の選択結果です。未選択の項目は、結果の`conflicts`に残ります。 */
  choices?: ReadonlyMap<string, MergeSide>;
  latest: ScheduleSnapshot;
  mine: ScheduleSnapshot;
};

export type ScheduleMergeResult = {
  conflicts: ScheduleConflict[];
  merged: ScheduleSnapshot;
  /** 保存できない構造になった理由です。 */
  problem: string | null;
  /** 他の人の変更として取り込んだ件数です。 */
  takenCount: number;
};

/** 編集前・自分・最新の3つを比べ、両方の変更を残した案件スケジュールを作ります。 */
export function mergeSchedule({
  base,
  choices,
  latest,
  mine,
}: MergeScheduleInput): ScheduleMergeResult {
  const session = new MergeSession(choices);
  const members = [
    ...new Map([...mine.members, ...latest.members].map((member) => [member.id, member])).values(),
  ];
  const mergeItems = <T>(
    key: string,
    select: (schedule: ScheduleSnapshot) => T[] | undefined,
    rules: ListRules,
  ) =>
    mergeList(
      session,
      asItems(toVersions(base, latest, mine, (schedule) => select(schedule) ?? [])),
      rules,
      {
        key,
      },
    ) as T[];
  const mergeOne = <T>(
    key: string,
    itemTitle: string,
    select: (schedule: ScheduleSnapshot) => T,
    rules: MergeRules,
  ) =>
    mergeRecord(session, asItem(toVersions(base, latest, mine, select)), rules, {
      countKey: key,
      itemTitle,
      key,
    }) as T;

  const tasks = mergeTasks(session, { base, latest, mine }, members);
  const project = mergeOne(
    "project",
    "案件設定",
    ignoreVersion(latest),
    createProjectRules(members),
  );
  const merged: ScheduleSnapshot = {
    ...latest,
    calendar: mergeOne("calendar", "カレンダー", (schedule) => schedule.calendar, calendarRules),
    issues: mergeItems("issues", (schedule) => schedule.issues, issueRules),
    members: mergeItems("members", (schedule) => schedule.members, memberRules),
    project: { ...project, version: latest.project.version },
    tasks,
    workLogs: mergeItems("workLogs", (schedule) => schedule.workLogs, workLogRules),
  };
  return {
    conflicts: session.conflicts,
    merged,
    problem: findStructureProblem(tasks),
    takenCount: session.takenKeys.size,
  };
}

/** 版番号だけの差を、案件設定の変更として数えないようにします。 */
function ignoreVersion(latest: ScheduleSnapshot) {
  return (schedule: ScheduleSnapshot) => ({
    ...schedule.project,
    version: latest.project.version,
  });
}

function toVersions<T>(
  base: ScheduleSnapshot,
  latest: ScheduleSnapshot,
  mine: ScheduleSnapshot,
  select: (schedule: ScheduleSnapshot) => T,
) {
  return { base: select(base), latest: select(latest), mine: select(mine) };
}

type Versions<T> = Record<"base" | "latest" | "mine", T>;

/** 統合処理は項目名で汎用的に扱うため、業務型との変換をここに閉じ込めます。 */
function asItem(versions: Versions<unknown>) {
  return versions as Versions<MergeItem>;
}

function asItems(versions: Versions<unknown[]>) {
  return versions as Versions<MergeItem[]>;
}

function mergeTasks(
  session: MergeSession,
  schedules: Record<"base" | "latest" | "mine", ScheduleSnapshot>,
  members: ScheduleSnapshot["members"],
): ScheduleTask[] {
  const base = normalizeSummaryTasks(schedules.base.tasks);
  const latest = normalizeSummaryTasks(schedules.latest.tasks);
  const mine = normalizeSummaryTasks(schedules.mine.tasks);
  if (isSameValue(mine, base) && isSameValue(latest, base)) {
    return latest;
  }

  const childrenOwners = [base, latest, mine].map(
    (tasks) => new Set(tasks.map((task) => task.parentId)),
  );
  const rollupIds = new Set(
    [base, latest, mine].flatMap((tasks) =>
      tasks
        .filter(
          (task) =>
            (task.type === "summary" || task.type === "phase") &&
            childrenOwners.some((owners) => owners.has(task.id)),
        )
        .map((task) => task.id),
    ),
  );
  const latestById = new Map(latest.map((task) => [task.id, task]));
  // 利用者が変えていない差を除き、競合や取り込み件数に含めないようにします。
  const alignToLatest = (tasks: ScheduleTask[]) =>
    tasks.map((task) => {
      const source = latestById.get(task.id);
      if (!source) {
        return task;
      }
      const aligned = alignUnsetAllocations(task, source);
      return rollupIds.has(task.id)
        ? {
            ...aligned,
            end: source.end,
            progress: source.progress,
            start: source.start,
            status: source.status,
          }
        : aligned;
    });
  const versions = {
    base: alignToLatest(base) as unknown as MergeItem[],
    latest: latest as unknown as MergeItem[],
    mine: alignToLatest(mine) as unknown as MergeItem[],
  };
  const rules = createTaskRules(members, (id) => rollupIds.has(id));
  const items = mergeListItems(session, versions, rules, { key: "tasks" });
  restoreMissingParents(items, [versions.latest, versions.mine]);

  const merged = orderItems(items, versions, rules.getId) as unknown as ScheduleTask[];
  return normalizeSummaryTasks(
    merged.map((task) =>
      task.dependencies?.some((id) => !items.has(id))
        ? { ...task, dependencies: task.dependencies.filter((id) => items.has(id)) }
        : task,
    ),
  );
}

function hasUnsetAllocations({ assigneeAllocations }: ScheduleTask) {
  return (assigneeAllocations ?? []).every(({ percent }) => percent === 0);
}

/** 配分の未設定は、保存時にサーバーが0%で補うため、同じ状態として扱います。 */
function alignUnsetAllocations(task: ScheduleTask, latest: ScheduleTask): ScheduleTask {
  if (!hasUnsetAllocations(task) || !hasUnsetAllocations(latest)) {
    return task;
  }
  return {
    ...task,
    assigneeAllocations: isSameValue(task.assigneeIds, latest.assigneeIds)
      ? latest.assigneeAllocations
      : task.assigneeIds.map((memberId) => ({ memberId, percent: 0 })),
  };
}

/** 残したタスクの親工程が削除されていたら、行き場を失わないよう親工程も残します。 */
function restoreMissingParents(items: Map<string, MergeItem>, sources: MergeItem[][]) {
  const sourceById = new Map(sources.flat().map((item) => [String(item.id), item]));
  const queue = [...items.values()];
  for (let item = queue.pop(); item; item = queue.pop()) {
    const parentId = item.parentId as string | null;
    const parent = parentId && !items.has(parentId) ? sourceById.get(parentId) : undefined;
    if (parent) {
      items.set(parentId!, parent);
      queue.push(parent);
    }
  }
}

/** 双方の変更を合わせた結果、階層や依存関係が循環していないかを確かめます。 */
function findStructureProblem(tasks: ScheduleTask[]): string | null {
  const findCycle = (getNext: (task: ScheduleTask) => string[]) => {
    const remaining = new Map(tasks.map((task) => [task.id, getNext(task).length]));
    const dependents = new Map<string, string[]>();
    tasks.forEach((task) =>
      getNext(task).forEach((id) => dependents.set(id, [...(dependents.get(id) ?? []), task.id])),
    );
    const queue = tasks.filter((task) => remaining.get(task.id) === 0).map((task) => task.id);
    for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
      remaining.delete(id);
      dependents.get(id)?.forEach((dependentId) => {
        const count = remaining.get(dependentId)! - 1;
        remaining.set(dependentId, count);
        if (count === 0) {
          queue.push(dependentId);
        }
      });
    }
    return tasks.filter((task) => remaining.has(task.id)).map((task) => `「${task.title}」`);
  };

  const hierarchy = findCycle((task) => (task.parentId ? [task.parentId] : []));
  if (hierarchy.length > 0) {
    return `他の人の変更と合わせると階層が循環します。${formatTitles(hierarchy)}の階層の変更を戻してから保存してください。`;
  }
  const dependencies = findCycle((task) => [...new Set(task.dependencies)]);
  return dependencies.length > 0
    ? `他の人の変更と合わせると依存関係が循環します。${formatTitles(dependencies)}の依存関係の変更を戻してから保存してください。`
    : null;
}

function formatTitles(titles: string[]) {
  const omitted = titles.length > 3 ? ` ほか${titles.length - 3}件` : "";
  return titles.slice(0, 3).join("、") + omitted;
}
