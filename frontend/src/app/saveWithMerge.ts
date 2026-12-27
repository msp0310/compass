import type {
  ScheduleRepository,
  ScheduleRepositorySaveOptions,
  ScheduleRepositorySaveResult,
  ScheduleSnapshot,
  ScheduleWorkspace,
} from "../data/scheduleRepository";
import { mergeSchedule } from "../lib/scheduleMerge/mergeSchedule";
import type { MergeSide, ScheduleConflict } from "../lib/scheduleMerge/threeWayMerge";
import { mergeScheduleIntoWorkspace } from "../lib/scheduleWorkspace";

/** 他の保存と重なり続けたときに、統合をやり直す上限です。 */
const maxMergeCount = 3;

/** 同じ項目の変更を選んでもらうまで、保存を止めておくための情報です。 */
export type PendingScheduleMerge = {
  base: ScheduleSnapshot;
  conflicts: ScheduleConflict[];
  latest: ScheduleSnapshot;
  mine: ScheduleSnapshot;
};

/** 利用者へそのまま表示できる理由で、保存を中止したことを表します。 */
export class ScheduleMergeError extends Error {
  override readonly name = "ScheduleMergeError";
}

type SaveWithMergeInput = {
  /** 編集前の内容です。未取得の案件を保存するときは統合できません。 */
  baseWorkspace: ScheduleWorkspace;
  /** 他の保存と重なったことによる失敗かを判定します。 */
  isVersionConflict: (error: unknown) => boolean;
  options: ScheduleRepositorySaveOptions;
  repository: Pick<ScheduleRepository, "getProjectSchedule" | "saveWorkspace">;
  workspace: ScheduleWorkspace;
};

type SaveWithMergeResult =
  | { merge: PendingScheduleMerge; status: "conflict" }
  | {
      isMerged: boolean;
      result: ScheduleRepositorySaveResult;
      status: "saved";
      takenCount: number;
    };

/** 案件を保存し、他の保存と重なったときは最新版へ自分の変更を合わせて送り直します。 */
export async function saveWithMerge({
  baseWorkspace,
  isVersionConflict,
  options,
  repository,
  workspace,
}: SaveWithMergeInput): Promise<SaveWithMergeResult> {
  let base = baseWorkspace;
  let current = workspace;
  let takenCount = 0;

  for (let mergeCount = 0; ; mergeCount += 1) {
    try {
      const result = await repository.saveWorkspace(current, options, base);
      return { isMerged: mergeCount > 0, result, status: "saved", takenCount };
    } catch (error) {
      if (!isVersionConflict(error)) {
        throw error;
      }
      const baseSchedule = findSchedule(base, options.activeProjectId);
      const mine = findSchedule(current, options.activeProjectId);
      if (!baseSchedule || !mine) {
        throw error;
      }
      if (mergeCount >= maxMergeCount) {
        throw new ScheduleMergeError(
          "他の人の保存が続いているため、保存できませんでした。少し待ってから、もう一度保存してください。",
        );
      }
      const latest = await repository.getProjectSchedule(options.activeProjectId);
      const {
        conflicts,
        merged,
        problem,
        takenCount: count,
      } = mergeSchedule({
        base: baseSchedule,
        latest,
        mine,
      });
      if (conflicts.length > 0) {
        return { merge: { base: baseSchedule, conflicts, latest, mine }, status: "conflict" };
      }
      if (problem) {
        throw new ScheduleMergeError(problem);
      }
      takenCount += count;
      base = mergeScheduleIntoWorkspace(base, latest);
      current = mergeScheduleIntoWorkspace(current, merged);
    }
  }
}

/** 選択結果を反映し、最新版を編集前の内容とみなした保存用データを作ります。 */
export function resolveScheduleMerge(
  { base, latest, mine }: PendingScheduleMerge,
  choices: ReadonlyMap<string, MergeSide>,
  workspace: ScheduleWorkspace,
) {
  const { merged, problem } = mergeSchedule({ base, choices, latest, mine });
  if (problem) {
    throw new ScheduleMergeError(problem);
  }
  return {
    baseWorkspace: mergeScheduleIntoWorkspace(workspace, latest),
    workspace: mergeScheduleIntoWorkspace(workspace, merged),
  };
}

function findSchedule(workspace: ScheduleWorkspace, projectId: string) {
  return workspace.schedules.find((snapshot) => snapshot.project.id === projectId);
}
