import { expect, test } from "@playwright/test";

import { planDependencyCascade } from "../../frontend/src/lib/tasks/dependencyCascade";
import { moveTaskSubtreesByDays, resizeTaskByDays } from "../../frontend/src/lib/tasks/taskDates";
import { normalizeSummaryTasks } from "../../frontend/src/lib/tasks/taskSummary";
import type { ScheduleTask } from "../../frontend/src/types/schedule";
import { calendar } from "../fixtures/schedule";

// 2025-06-02は月曜日です。
function task(
  id: string,
  start: string,
  end: string,
  dependencies: string[] = [],
  patch: Partial<ScheduleTask> = {},
): ScheduleTask {
  return {
    assigneeIds: [],
    color: "#89b7ff",
    dependencies,
    end: `2025-06-${end}`,
    id,
    parentId: null,
    progress: 0,
    start: `2025-06-${start}`,
    status: "notStarted",
    title: id,
    type: "task",
    ...patch,
  };
}

/** 終了日を延ばしたときの波及結果を求めます。 */
function extend(tasks: ScheduleTask[], id: string, days: number, calendarAware = true) {
  const before = normalizeSummaryTasks(tasks);
  return planDependencyCascade({
    after: resizeTaskByDays(before, id, "end", days),
    before,
    calendar,
    calendarAware,
  });
}

function ranges(tasks: ScheduleTask[]) {
  return Object.fromEntries(
    tasks.map((item) => [item.id, `${item.start.slice(8)}-${item.end.slice(8)}`]),
  );
}

test("先行タスクの遅れを、稼働日数を保ったまま後続の後続まで伝える", () => {
  const plan = extend(
    [task("a", "02", "03"), task("b", "04", "05", ["a"]), task("c", "06", "06", ["b"])],
    "a",
    2,
  );

  // 「b」は水木の2日間から金月へ、「c」は火曜へ動き、土日は飛ばします。
  expect(ranges(plan.tasks)).toEqual({ a: "02-05", b: "06-09", c: "10-10" });
  expect(plan.moves.map((move) => [move.taskId, move.causeTaskId, move.delayDays])).toEqual([
    ["b", "a", 4],
    ["c", "b", 4],
  ]);
});

test("空き日数で吸収できる遅れは後続へ伝えない", () => {
  const plan = extend([task("a", "02", "03"), task("b", "10", "11", ["a"])], "a", 2);

  expect(plan.moves).toEqual([]);
  expect(ranges(plan.tasks)).toEqual({ a: "02-05", b: "10-11" });
});

test("先行タスクを短縮しても後続を前倒ししない", () => {
  const plan = extend([task("a", "02", "05"), task("b", "06", "06", ["a"])], "a", -2);

  expect(plan.moves).toEqual([]);
});

test("以前からある日付の矛盾は、今回の変更と関係なければ動かさない", () => {
  const plan = extend(
    [task("a", "02", "03"), task("x", "02", "06"), task("y", "04", "04", ["x"])],
    "a",
    1,
  );

  expect(plan.moves).toEqual([]);
});

test("複数の先行タスクがある場合は、最も遅い終了日の翌稼働日に合わせる", () => {
  const plan = extend(
    [
      task("a", "02", "03"),
      task("b", "04", "06", ["a"]),
      task("c", "04", "04", ["a"]),
      task("d", "09", "10", ["b", "c"]),
    ],
    "a",
    1,
  );

  expect(ranges(plan.tasks)).toMatchObject({ b: "05-09", c: "05-05", d: "10-11" });
});

test("完了・着手済みの後続は動かさず、理由とともに返す", () => {
  const plan = extend(
    [
      task("a", "02", "03"),
      task("done", "04", "04", ["a"], { progress: 100, status: "done" }),
      task("started", "04", "05", ["a"], { progress: 30, status: "inProgress" }),
      task("actual", "04", "05", ["a"], { actualStart: "2025-06-04", status: "delayed" }),
      task("next", "06", "06", ["started"]),
    ],
    "a",
    3,
  );

  expect(plan.moves).toEqual([]);
  expect(plan.held.map((item) => [item.taskId, item.reason])).toEqual([
    ["done", "done"],
    ["started", "started"],
    ["actual", "started"],
  ]);
});

test("マイルストーンは1日のまま動かす", () => {
  const plan = extend(
    [task("a", "02", "05"), task("m", "06", "06", ["a"], { type: "milestone" })],
    "a",
    1,
  );

  expect(ranges(plan.tasks).m).toBe("09-09");
  expect(plan.moves[0].type).toBe("milestone");
});

test("まとめて動かしたタスク同士の間隔は変えない", () => {
  const before = [
    task("a", "02", "03"),
    task("b", "04", "05", ["a"]),
    task("c", "06", "06", ["b"]),
  ];
  const plan = planDependencyCascade({
    after: moveTaskSubtreesByDays(before, ["a", "b"], 7, calendar, true),
    before,
    calendar,
    calendarAware: true,
  });

  expect(ranges(plan.tasks)).toEqual({ a: "09-10", b: "11-12", c: "13-13" });
  expect(plan.moves.map((move) => move.taskId)).toEqual(["c"]);
});

test("後続がフェーズなら、配下の未着手タスクを同じ稼働日数だけ動かす", () => {
  const plan = extend(
    [
      task("a", "02", "03"),
      task("phase", "04", "10", ["a"], { type: "phase" }),
      task("p1", "04", "05", [], { parentId: "phase" }),
      task("p2", "09", "10", [], { parentId: "phase" }),
      task("after", "11", "11", ["phase"]),
    ],
    "a",
    1,
  );

  expect(ranges(plan.tasks)).toEqual({
    a: "02-04",
    after: "12-12",
    p1: "05-06",
    p2: "10-11",
    phase: "05-11",
  });
  expect(plan.moves.map((move) => move.taskId)).toEqual(["p1", "p2", "after"]);
});

test("休日を考慮しない設定では暦日で動かす", () => {
  const plan = extend([task("a", "02", "06"), task("b", "07", "08", ["a"])], "a", 1, false);

  expect(ranges(plan.tasks).b).toBe("08-09");
});

test("元から重ねて計画した後続は、重なりを保って遅れた日数だけ動かす", () => {
  const plan = extend(
    [task("a", "02", "06"), task("b", "04", "11", ["a"]), task("c", "10", "12", ["b"])],
    "a",
    3,
  );

  // 「a」は6日(金)から9日(月)へ1稼働日だけ遅れるため、後続も1稼働日ずつ動きます。
  expect(ranges(plan.tasks)).toEqual({ a: "02-09", b: "05-12", c: "11-13" });
});

test("終了日が非稼働日へ延びただけなら後続へ伝えない", () => {
  const plan = extend([task("a", "02", "06"), task("b", "04", "11", ["a"])], "a", 1);

  expect(plan.moves).toEqual([]);
});

test("依存関係が循環していても、遅れた日数を超えて動かさない", () => {
  const plan = extend(
    [task("a", "02", "03"), task("b", "04", "05", ["a", "c"]), task("c", "06", "06", ["b"])],
    "a",
    2,
  );

  expect(ranges(plan.tasks)).toEqual({ a: "02-05", b: "06-09", c: "10-10" });
});

test("3,000件が連なる計画でも操作を待たせない", () => {
  const tasks = Array.from({ length: 3000 }, (_, index) => {
    const date = new Date(Date.UTC(2025, 0, 1 + index)).toISOString().slice(0, 10);
    return task(`t${index}`, "01", "01", index > 0 ? [`t${index - 1}`] : [], {
      end: date,
      start: date,
    });
  });
  const startedAt = performance.now();
  const plan = extend(tasks, "t0", 1, false);

  expect(plan.moves).toHaveLength(2999);
  expect(performance.now() - startedAt).toBeLessThan(500);
});
