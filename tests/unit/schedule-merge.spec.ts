import { expect, test } from "@playwright/test";

import type { ScheduleSnapshot } from "../../frontend/src/data/scheduleRepository";
import { mergeSchedule } from "../../frontend/src/lib/scheduleMerge/mergeSchedule";
import type { MergeSide } from "../../frontend/src/lib/scheduleMerge/threeWayMerge";
import type { ProjectIssue, ProjectWorkLog, ScheduleTask } from "../../frontend/src/types/schedule";
import { calendar, members } from "../fixtures/schedule";

function task(id: string, patch: Partial<ScheduleTask> = {}): ScheduleTask {
  return {
    assigneeIds: [],
    color: "#89b7ff",
    end: "2025-06-06",
    id,
    parentId: null,
    progress: 0,
    start: "2025-06-02",
    status: "notStarted",
    title: id,
    type: "task",
    ...patch,
  };
}

function schedule(tasks: ScheduleTask[], patch: Partial<ScheduleSnapshot> = {}): ScheduleSnapshot {
  return {
    calendar,
    issues: [],
    members,
    project: {
      id: "project",
      name: "案件",
      nextMilestone: { date: "2025-06-30", title: "検収" },
      rangeEnd: "2025-06-30",
      rangeStart: "2025-06-01",
      teamId: null,
      version: 1,
      workspace: "案件",
    },
    tasks,
    workLogs: [],
    ...patch,
  };
}

function edit(tasks: ScheduleTask[], id: string, patch: Partial<ScheduleTask>) {
  return tasks.map((item) => (item.id === id ? { ...item, ...patch } : item));
}

function mergeTasks(
  base: ScheduleTask[],
  mine: ScheduleTask[],
  latest: ScheduleTask[],
  choices?: Record<string, MergeSide>,
) {
  return mergeSchedule({
    base: schedule(base),
    choices: choices && new Map(Object.entries(choices)),
    latest: schedule(latest),
    mine: schedule(mine),
  });
}

const comment = (id: string) => ({ author: "山田", body: id, createdAt: "2025-06-01", id });
const check = (id: string, done = false) => ({ done, id, label: id });
const reply = (id: string) => ({ authorName: "山田", body: id, createdAt: "2025-06-01", id });
const ids = (tasks: ScheduleTask[]) => tasks.map((item) => item.id);

test("別々のタスクと、同じタスクの別の項目は両方の変更を残す", () => {
  const base = [task("a"), task("b"), task("c")];
  const mine = edit(edit(base, "a", { end: "2025-06-10" }), "b", { title: "自分の名前" });
  const latest = edit(edit(base, "b", { progress: 50, status: "inProgress" }), "c", {
    effortHours: 8,
  });

  const { conflicts, merged, takenCount } = mergeTasks(base, mine, latest);

  expect(conflicts).toEqual([]);
  expect(takenCount).toBe(2);
  expect(merged.tasks).toMatchObject([
    { end: "2025-06-10", id: "a" },
    { id: "b", progress: 50, title: "自分の名前" },
    { effortHours: 8, id: "c" },
  ]);
});

test("開始日と終了日は1組で比べ、選んだ側の日程をまとめて採用する", () => {
  const base = [task("a")];
  const mine = edit(base, "a", { start: "2025-06-04" });
  const latest = edit(base, "a", { end: "2025-06-03" });

  const { conflicts } = mergeTasks(base, mine, latest);
  expect(conflicts).toEqual([
    {
      itemTitle: "a",
      key: "tasks/a/start",
      label: "日程",
      latest: expect.stringContaining("〜"),
      mine: expect.stringContaining("〜"),
    },
  ]);

  const chosenMine = mergeTasks(base, mine, latest, { "tasks/a/start": "mine" });
  expect(chosenMine.conflicts).toEqual([]);
  expect(chosenMine.merged.tasks[0]).toMatchObject({ end: "2025-06-06", start: "2025-06-04" });
  const chosenLatest = mergeTasks(base, mine, latest, { "tasks/a/start": "latest" });
  expect(chosenLatest.merged.tasks[0]).toMatchObject({ end: "2025-06-03", start: "2025-06-02" });
});

test("同じ値への変更と、未設定の表し方の違いは競合にしない", () => {
  const base = [task("a")];
  const mine = edit(base, "a", { effortHours: 8 });
  const latest = edit(base, "a", { comments: [], dependencies: [], effortHours: 8 });

  expect(mergeTasks(base, mine, latest)).toMatchObject({ conflicts: [], takenCount: 0 });
});

test("サーバーが補った0%の配分は、他の人の変更として扱わない", () => {
  const base = [task("a", { assigneeIds: ["yk"] }), task("b", { assigneeIds: ["yk"] })];
  const mine = edit(base, "a", { assigneeIds: ["st"] });
  const latest = base.map((item) => ({
    ...item,
    assigneeAllocations: [{ memberId: "yk", percent: 0 }],
  }));

  const { conflicts, merged, takenCount } = mergeTasks(base, mine, latest);
  expect(conflicts).toEqual([]);
  expect(takenCount).toBe(0);
  expect(merged.tasks[0]).toMatchObject({
    assigneeAllocations: [{ memberId: "st", percent: 0 }],
    assigneeIds: ["st"],
  });
});

test("親工程の日程と進捗は競合にせず、合わせた子から計算し直す", () => {
  const base = [
    task("phase", { type: "phase" }),
    task("a", { parentId: "phase" }),
    task("b", { parentId: "phase" }),
  ];
  const mine = edit(base, "a", { end: "2025-06-13" });
  const latest = edit(base, "b", { progress: 100, start: "2025-05-30", status: "done" });

  const { conflicts, merged, takenCount } = mergeTasks(base, mine, latest);
  expect(conflicts).toEqual([]);
  expect(takenCount).toBe(1);
  expect(merged.tasks[0]).toMatchObject({
    end: "2025-06-13",
    progress: 50,
    start: "2025-05-30",
    status: "inProgress",
  });
});

test("コメント、チェックリスト、依存関係は追加と削除をそれぞれ反映する", () => {
  const base = [
    task("a", {
      checklist: [check("x"), check("y")],
      comments: [comment("1")],
      dependencies: ["b"],
    }),
    task("b"),
    task("c"),
    task("d"),
  ];
  const mine = edit(base, "a", {
    checklist: [check("x", true), check("y")],
    comments: [comment("1"), comment("mine")],
    dependencies: ["b", "c"],
  });
  const latest = edit(base, "a", {
    checklist: [check("x"), check("y", true)],
    comments: [comment("1"), comment("latest")],
    dependencies: ["d"],
  });

  const { conflicts, merged } = mergeTasks(base, mine, latest);
  expect(conflicts).toEqual([]);
  expect(merged.tasks[0].comments?.map((item) => item.id).toSorted()).toEqual([
    "1",
    "latest",
    "mine",
  ]);
  expect(merged.tasks[0].checklist?.map((item) => item.done)).toEqual([true, true]);
  expect(merged.tasks[0].dependencies).toEqual(["d", "c"]);
});

test("変更していないタスクの削除は反映し、依存関係からも外す", () => {
  const base = [task("a"), task("b"), task("c", { dependencies: ["a", "b"] })];
  const mine = edit(
    base.filter((item) => item.id !== "a").map((item) => ({ ...item, dependencies: [] })),
    "c",
    { dependencies: ["b"] },
  );
  const latest = base
    .filter((item) => item.id !== "b")
    .map((item) => (item.id === "c" ? { ...item, dependencies: ["a"] } : item));

  const { conflicts, merged } = mergeTasks(base, mine, latest);
  expect(conflicts).toEqual([]);
  expect(merged.tasks).toMatchObject([{ dependencies: [], id: "c" }]);
});

test("削除と変更が重なったら選び、残すタスクの親工程も残す", () => {
  const base = [task("phase", { type: "phase" }), task("a", { parentId: "phase" }), task("b")];
  const mine = [base[2]];
  const latest = edit(base, "a", { title: "変更後" });

  expect(mergeTasks(base, mine, latest).conflicts).toEqual([
    {
      itemTitle: "変更後",
      key: "tasks/a/removed",
      label: "削除",
      latest: "内容を変更（残す）",
      mine: "削除",
    },
  ]);
  const removed = mergeTasks(base, mine, latest, { "tasks/a/removed": "mine" });
  expect(ids(removed.merged.tasks)).toEqual(["b"]);
  const kept = mergeTasks(base, mine, latest, { "tasks/a/removed": "latest" });
  expect(ids(kept.merged.tasks)).toEqual(["phase", "a", "b"]);
});

test("削除した工程の下に他の人が追加していたら、工程ごと残す", () => {
  const base = [task("phase", { type: "phase" }), task("a", { parentId: "phase" }), task("b")];
  const latest = [...base.slice(0, 2), task("new", { parentId: "phase" }), base[2]];

  const { conflicts, merged } = mergeTasks(base, [base[2]], latest);
  expect(conflicts).toEqual([]);
  expect(ids(merged.tasks)).toEqual(["phase", "new", "b"]);
});

test("自分の並べ替えを保ち、他の人が追加した行は元の隣に入れる", () => {
  const base = [task("a"), task("b"), task("c")];
  const mine = [base[2], base[0], base[1], task("mine")];
  const latest = [base[0], task("latest"), base[1], base[2]];

  expect(ids(mergeTasks(base, mine, latest).merged.tasks)).toEqual([
    "c",
    "a",
    "latest",
    "b",
    "mine",
  ]);
});

test("合わせた結果の循環を見つける", () => {
  const base = [task("a"), task("b")];
  const mine = edit(base, "a", { dependencies: ["b"] });
  const latest = edit(base, "b", { dependencies: ["a"] });
  expect(mergeTasks(base, mine, latest).problem).toContain("依存関係が循環");

  const phases = [task("p", { type: "phase" }), task("q", { type: "phase" })];
  expect(
    mergeTasks(phases, edit(phases, "p", { parentId: "q" }), edit(phases, "q", { parentId: "p" }))
      .problem,
  ).toContain("階層が循環");
});

test("課題の返信は両方残し、更新日時だけの違いは競合にしない", () => {
  const issue: ProjectIssue = {
    assigneeIds: ["yk"],
    body: "本文",
    createdAt: "2025-06-01",
    id: "issue",
    priority: "medium",
    replies: [],
    status: "open",
    taskIds: [],
    title: "課題",
    type: "bug",
    updatedAt: "2025-06-01",
  };
  const withIssue = (patch: Partial<ProjectIssue>) =>
    schedule([], { issues: [{ ...issue, ...patch }] });

  const { conflicts, merged } = mergeSchedule({
    base: withIssue({}),
    latest: withIssue({
      assigneeIds: ["yk", "st"],
      replies: [reply("latest")],
      updatedAt: "2025-06-03",
    }),
    mine: withIssue({ priority: "high", replies: [reply("mine")], updatedAt: "2025-06-02" }),
  });
  expect(conflicts).toEqual([]);
  expect(merged.issues?.[0]).toMatchObject({
    assigneeIds: ["yk", "st"],
    priority: "high",
    updatedAt: "2025-06-03",
  });
  expect(merged.issues?.[0].replies?.map((item) => item.id).toSorted()).toEqual(["latest", "mine"]);
});

test("日報から作られた作業時間は最新に合わせる", () => {
  const log: ProjectWorkLog = {
    billable: false,
    category: "other",
    createdAt: "2025-06-01",
    createdBy: "山田",
    dailyReportId: "report",
    date: "2025-06-01",
    hours: 2,
    id: "log",
    memberId: "yk",
    summary: "作業",
    updatedAt: "2025-06-01",
  };
  const withHours = (hours: number) => schedule([], { workLogs: [{ ...log, hours }] });
  const { conflicts, merged } = mergeSchedule({
    base: withHours(2),
    latest: withHours(4),
    mine: withHours(3),
  });
  expect(conflicts).toEqual([]);
  expect(merged.workLogs?.[0].hours).toBe(4);
});

test("案件設定とカレンダーの別々の変更を合わせ、版番号は最新を使う", () => {
  const base = schedule([]);
  const { conflicts, merged, takenCount } = mergeSchedule({
    base,
    latest: {
      ...base,
      calendar: {
        ...calendar,
        holidays: [...calendar.holidays, { date: "2025-06-20", name: "創立記念日" }],
      },
      project: { ...base.project, customerName: "顧客A", version: 5 },
    },
    mine: { ...base, project: { ...base.project, name: "新しい名前" } },
  });
  expect(conflicts).toEqual([]);
  expect(takenCount).toBe(2);
  expect(merged.project).toMatchObject({ customerName: "顧客A", name: "新しい名前", version: 5 });
  expect(merged.calendar.holidays.at(-1)?.name).toBe("創立記念日");
});

test("自分の変更がなければ、最新の内容をそのまま返す", () => {
  const base = schedule([task("a"), task("b")]);
  const latest = schedule(edit(base.tasks, "b", { title: "変更後" }), {
    project: { ...base.project, version: 2 },
  });
  expect(mergeSchedule({ base, latest, mine: base }).merged).toEqual(latest);
});
