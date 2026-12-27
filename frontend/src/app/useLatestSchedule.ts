import { useMutation, useQuery } from "@tanstack/react-query";
import { type Dispatch, type SetStateAction, useCallback, useEffect, useRef } from "react";

import { apiScheduleRepository } from "../data/apiScheduleRepository";
import type { ScheduleSnapshot, ScheduleWorkspace } from "../data/scheduleRepository";
import { projectQueryKeys } from "../features/projects/api/projectQueries";
import type { ToastInput } from "../hooks/useToastQueue";
import { mergeSchedule } from "../lib/scheduleMerge/mergeSchedule";
import { mergeScheduleIntoWorkspace } from "../lib/scheduleWorkspace";
import type { ScheduleTask } from "../types/schedule";
import type { SavedDraftState } from "./useSavedDraftState";

const versionCheckIntervalMs = 60_000;

type AdoptOptions = {
  /** 比較の起点です。省略すると、最後に保存した内容を使います。 */
  base?: ScheduleSnapshot;
  /** 同じ項目が重なったとき、中止せずに編集中の値を残します。 */
  keepMineOnConflict?: boolean;
};

export type AdoptLatestSchedule = (latest: ScheduleSnapshot, options?: AdoptOptions) => boolean;

type UseAdoptLatestScheduleOptions = {
  currentSchedules: ScheduleSnapshot[];
  replaceProject: (projectId: string, tasks: ScheduleTask[]) => void;
  savedState: SavedDraftState;
  setWorkspace: Dispatch<SetStateAction<ScheduleWorkspace>>;
};

/**
 * 未保存の編集を残したまま、案件を最新版へ更新する処理を提供します。
 * 同じ項目が重なるときは何も変えずに`false`を返し、保存時の確認へ任せます。
 */
export function useAdoptLatestSchedule({
  currentSchedules,
  replaceProject,
  savedState,
  setWorkspace,
}: UseAdoptLatestScheduleOptions): AdoptLatestSchedule {
  // 通信後に呼ばれるため、開始時点ではなく最新の編集内容を参照します。
  const currentSchedulesRef = useRef(currentSchedules);
  useEffect(() => {
    currentSchedulesRef.current = currentSchedules;
  }, [currentSchedules]);
  const { mergeSavedSchedules, savedDraftRef } = savedState;

  return useCallback(
    (latest, { base: requestedBase, keepMineOnConflict = false } = {}) => {
      const isTarget = (snapshot: ScheduleSnapshot) => snapshot.project.id === latest.project.id;
      const mine = currentSchedulesRef.current.find(isTarget);
      const base = requestedBase ?? savedDraftRef.current.workspace.schedules.find(isTarget);
      if (!mine || !base) {
        mergeSavedSchedules([latest]);
        setWorkspace((current) => mergeScheduleIntoWorkspace(current, latest));
        return true;
      }
      const { conflicts, merged, problem } = mergeSchedule({ base, latest, mine });
      if (!keepMineOnConflict && (conflicts.length > 0 || problem)) {
        return false;
      }
      mergeSavedSchedules([latest]);
      setWorkspace((current) => mergeScheduleIntoWorkspace(current, merged));
      // 古い状態へのUndoは他の人の変更まで消すため、タスクが変わったときだけ履歴を作り直します。
      if (JSON.stringify(merged.tasks) !== JSON.stringify(mine.tasks)) {
        replaceProject(latest.project.id, merged.tasks);
      }
      return true;
    },
    [mergeSavedSchedules, replaceProject, savedDraftRef, setWorkspace],
  );
}

type UseNewerScheduleOptions = {
  addToast: (input: ToastInput) => void;
  adoptLatest: AdoptLatestSchedule;
  enabled: boolean;
  projectId: string;
  version: number | undefined;
};

/** 他の人やAIが案件を保存したことを検知し、最新版を取り込む操作を提供します。 */
export function useNewerSchedule({
  addToast,
  adoptLatest,
  enabled,
  projectId,
  version,
}: UseNewerScheduleOptions) {
  const { data: latestVersion } = useQuery({
    enabled,
    queryFn: async () => {
      const summaries = await apiScheduleRepository.getProjectSummaries();
      return summaries.find((summary) => summary.project.id === projectId)?.project.version ?? null;
    },
    queryKey: projectQueryKeys.latestVersion(projectId),
    refetchInterval: versionCheckIntervalMs,
    refetchOnWindowFocus: "always",
  });
  const { isPending: isTakingLatest, mutate: takeLatest } = useMutation({
    mutationFn: () => apiScheduleRepository.getProjectSchedule(projectId),
    onError: () =>
      addToast({
        detail: "通信状態を確認して、もう一度お試しください。",
        title: "最新の内容を取り込めませんでした",
        tone: "warning",
      }),
    onSuccess: (latest) => {
      if (adoptLatest(latest)) {
        addToast({ title: "最新の内容を取り込みました", tone: "success" });
        return;
      }
      addToast({
        detail: "保存するときに、どちらの変更を残すか選べます。",
        title: "同じ項目を編集中のため、取り込みませんでした",
        tone: "warning",
      });
    },
  });

  return {
    hasNewerSchedule: enabled && latestVersion != null && latestVersion > (version ?? 0),
    isTakingLatest,
    takeLatest,
  };
}
