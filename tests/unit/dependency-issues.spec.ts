import { expect, test } from "@playwright/test";

import { getDependencyIssues } from "../../frontend/src/lib/schedule/dependencies";
import { buildScheduleHealthReport } from "../../frontend/src/lib/scheduleHealth";
import type { ScheduleTask } from "../../frontend/src/types/schedule";
import { calendar, members, project } from "../fixtures/schedule";

const today = "2025-06-02";

function task(id: string, start: string, end: string, patch: Partial<ScheduleTask> = {}) {
  return {
    assigneeIds: [members[0].id],
    color: "#89b7ff",
    end: `2025-06-${end}`,
    id,
    parentId: null,
    progress: 0,
    start: `2025-06-${start}`,
    status: "notStarted",
    title: id,
    type: "task",
    ...patch,
  } satisfies ScheduleTask;
}

function reasons(previous: ScheduleTask, next: ScheduleTask, todayKey = today) {
  return getDependencyIssues({ ...next, dependencies: [previous.id] }, [previous], todayKey).map(
    (issue) => [issue.severity, issue.reason],
  );
}

test("これから始まるタスクの前提が未完了なだけなら知らせない", () => {
  expect(reasons(task("a", "02", "05"), task("b", "06", "10"))).toEqual([]);
});

test("計画として重ねた工程は、警告と区別する", () => {
  expect(reasons(task("a", "02", "05"), task("b", "04", "10"))).toEqual([["planned", "overlap"]]);
  const baseline = { baselineEnd: "2025-06-05", baselineStart: "2025-06-02" };
  expect(
    reasons(
      task("a", "02", "05", baseline),
      task("b", "04", "10", { baselineEnd: "2025-06-10", baselineStart: "2025-06-04" }),
    ),
  ).toEqual([["planned", "overlap"]]);
});

test("基準計画より重なりが増えたら警告する", () => {
  expect(
    reasons(
      task("a", "02", "06", { baselineEnd: "2025-06-05", baselineStart: "2025-06-02" }),
      task("b", "06", "10", { baselineEnd: "2025-06-10", baselineStart: "2025-06-06" }),
    ),
  ).toEqual([["alert", "slipped"]]);
});

test("前提の遅延が後続の開始に影響するときだけ警告する", () => {
  const delayed = task("a", "02", "05", { status: "delayed" });
  expect(reasons(delayed, task("b", "04", "10"))).toEqual([["alert", "late"]]);
  expect(reasons(delayed, task("b", "09", "10"))).toEqual([]);

  // 期限を過ぎた前提が残ったまま、後続の開始日を迎えた状態です。
  const overdue = task("a", "02", "05");
  expect(reasons(overdue, task("b", "06", "10"), "2025-06-06")).toEqual([["alert", "late"]]);
});

test("前提か後続のどちらかが完了していれば知らせない", () => {
  const done = { progress: 100, status: "done" as const };
  expect(reasons(task("a", "02", "05", done), task("b", "04", "10"))).toEqual([]);
  expect(reasons(task("a", "02", "05"), task("b", "04", "10", done))).toEqual([]);
});

test("健全性スコアは対応が必要な依存関係だけを数える", () => {
  const dependencyIssues = (previous: ScheduleTask) =>
    buildScheduleHealthReport({
      calendar,
      members,
      project,
      resourceRows: [],
      tasks: [previous, task("b", "04", "10", { dependencies: ["a"] })],
      todayKey: today,
    }).issues.filter((issue) => issue.category === "dependency");

  expect(dependencyIssues(task("a", "02", "05"))).toEqual([]);
  expect(dependencyIssues(task("a", "02", "05", { status: "delayed" }))).toHaveLength(1);
});
