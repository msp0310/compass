import { expect, test } from "@playwright/test";

import { resolveScheduleMerge, saveWithMerge } from "../../frontend/src/app/saveWithMerge";
import type {
  ScheduleSnapshot,
  ScheduleWorkspace,
} from "../../frontend/src/data/scheduleRepository";
import type { ScheduleTask } from "../../frontend/src/types/schedule";
import { calendar, members } from "../fixtures/schedule";

/** 版番号の不一致で保存できなかったことを表します。 */
const conflictError = new Error("conflict");
const isVersionConflict = (error: unknown) => error === conflictError;
const options = { activeProjectId: "project", activeTeamId: "", reason: "manual" as const };

function snapshot(version: number, patches: Record<string, Partial<ScheduleTask>> = {}) {
  return {
    calendar,
    members,
    project: {
      id: "project",
      name: "案件",
      nextMilestone: { date: "2025-06-30", title: "検収" },
      rangeEnd: "2025-06-30",
      rangeStart: "2025-06-01",
      teamId: null,
      version,
      workspace: "案件",
    },
    tasks: ["a", "b"].map((id) => ({
      assigneeIds: [],
      color: "#89b7ff",
      end: "2025-06-06",
      id,
      parentId: null,
      progress: 0,
      start: "2025-06-02",
      status: "notStarted" as const,
      title: id,
      type: "task" as const,
      ...patches[id],
    })),
  } satisfies ScheduleSnapshot;
}

function workspace(schedule: ScheduleSnapshot): ScheduleWorkspace {
  return { schedules: [schedule], teams: [] };
}

/** 版番号が一致したときだけ保存できる、サーバーの代わりです。 */
function createServer(
  stored: ScheduleSnapshot,
  beforeSave?: (server: { stored: ScheduleSnapshot }) => void,
) {
  const server = { saveCount: 0, stored };
  return Object.assign(server, {
    async getProjectSchedule() {
      return server.stored;
    },
    async saveWorkspace(next: ScheduleWorkspace) {
      server.saveCount += 1;
      beforeSave?.(server);
      const [schedule] = next.schedules;
      if (schedule.project.version !== server.stored.project.version) {
        throw conflictError;
      }
      const version = (schedule.project.version ?? 0) + 1;
      server.stored = { ...schedule, project: { ...schedule.project, version } };
      return {
        mode: "remote" as const,
        revision: `v${version}`,
        savedAt: "2025-06-01",
        workspace: workspace(server.stored),
      };
    },
  });
}

test("別のタスクが先に保存されていたら、両方の変更を残して保存する", async () => {
  const server = createServer(snapshot(2, { b: { title: "相手" } }));

  const outcome = await saveWithMerge({
    baseWorkspace: workspace(snapshot(1)),
    isVersionConflict,
    options,
    repository: server,
    workspace: workspace(snapshot(1, { a: { title: "自分" } })),
  });

  expect(outcome).toMatchObject({ isMerged: true, status: "saved", takenCount: 1 });
  expect(server.stored.tasks.map((task) => task.title)).toEqual(["自分", "相手"]);
});

test("同じ項目が重なったら保存せず、選んだ内容で保存を再開できる", async () => {
  const server = createServer(snapshot(2, { a: { title: "相手" } }));
  const mine = workspace(snapshot(1, { a: { title: "自分" }, b: { effortHours: 8 } }));

  const outcome = await saveWithMerge({
    baseWorkspace: workspace(snapshot(1)),
    isVersionConflict,
    options,
    repository: server,
    workspace: mine,
  });
  if (outcome.status !== "conflict") {
    throw new Error("競合を検出できませんでした。");
  }
  expect(server.stored.tasks[0].title).toBe("相手");
  expect(outcome.merge.conflicts.map(({ key }) => key)).toEqual(["tasks/a/title"]);

  const prepared = resolveScheduleMerge(
    outcome.merge,
    new Map([["tasks/a/title", "latest"]]),
    mine,
  );
  const resumed = await saveWithMerge({
    ...prepared,
    isVersionConflict,
    options,
    repository: server,
  });
  expect(resumed.status).toBe("saved");
  expect(server.stored.tasks).toMatchObject([{ title: "相手" }, { effortHours: 8 }]);
});

test("統合中に別の保存が続いたら、上限で止めて理由を返す", async () => {
  const server = createServer(snapshot(2), (current) => {
    const version = (current.stored.project.version ?? 0) + 1;
    current.stored = snapshot(version, { b: { effortHours: version } });
  });

  await expect(
    saveWithMerge({
      baseWorkspace: workspace(snapshot(1)),
      isVersionConflict,
      options,
      repository: server,
      workspace: workspace(snapshot(1, { a: { title: "自分" } })),
    }),
  ).rejects.toThrow("他の人の保存が続いている");
  expect(server.saveCount).toBe(4);
});

test("競合以外の失敗は、統合せずそのまま伝える", async () => {
  const failure = new Error("server error");
  await expect(
    saveWithMerge({
      baseWorkspace: workspace(snapshot(1)),
      isVersionConflict,
      options,
      repository: {
        getProjectSchedule: () => Promise.reject(new Error("呼ばれてはいけません。")),
        saveWorkspace: () => Promise.reject(failure),
      },
      workspace: workspace(snapshot(1)),
    }),
  ).rejects.toBe(failure);
});
