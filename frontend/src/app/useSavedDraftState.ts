import { useCallback, useRef, useState } from "react";

import { saveLocalScheduleDraft } from "../data/localScheduleStorage";
import type { ProjectSummary, ScheduleSnapshot } from "../data/scheduleRepository";
import { mergeScheduleIntoWorkspace } from "../lib/scheduleWorkspace";
import { copyLocalDraftState, createDraftSignature } from "./appState";
import type { AppInitialState, PersistableDraft } from "./appTypes";

export type SavedDraftState = ReturnType<typeof useSavedDraftState>;

/**
 * 未保存判定の基準となる「最後に保存した内容」を管理します。
 * 案件切替など保存Hookより先に動く処理からも更新するため、送信処理とは分けています。
 */
export function useSavedDraftState(initialAppState: AppInitialState) {
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(initialAppState.lastSavedAt);
  const [savedSignature, setSavedSignature] = useState(initialAppState.savedSignature);
  const [savedWorkspace, setSavedWorkspace] = useState(initialAppState.savedWorkspace);
  const savedDraftRef = useRef(initialAppState.savedDraft);

  /** API保存対象ではない表示状態を端末へ保存し、未保存判定から除外します。 */
  const persistLocalState = useCallback((draft: PersistableDraft) => {
    saveLocalScheduleDraft(draft);
    savedDraftRef.current = copyLocalDraftState(savedDraftRef.current, draft);
    setSavedSignature(createDraftSignature(savedDraftRef.current));
  }, []);

  /** 案件・チーム選択を表示設定として保存します。 */
  const persistNavigationState = useCallback(
    (projectId: string, teamId: string | null) =>
      persistLocalState({
        ...savedDraftRef.current,
        activeProjectId: projectId,
        activeTeamId: teamId ?? "",
      }),
    [persistLocalState],
  );

  /** APIから取得・作成した案件を保存済みとして扱い、未保存と誤判定させません。 */
  const mergeSavedSchedules = useCallback(
    (schedules: ScheduleSnapshot[], addedSummaries: ProjectSummary[] = []) => {
      const merged = schedules.reduce(mergeScheduleIntoWorkspace, savedDraftRef.current.workspace);
      const workspace =
        addedSummaries.length > 0
          ? {
              ...merged,
              projectSummaries: [...(merged.projectSummaries ?? []), ...addedSummaries],
            }
          : merged;
      savedDraftRef.current = { ...savedDraftRef.current, workspace };
      setSavedWorkspace(workspace);
      setSavedSignature(createDraftSignature(savedDraftRef.current));
    },
    [],
  );

  return {
    lastSavedAt,
    mergeSavedSchedules,
    persistLocalState,
    persistNavigationState,
    savedDraftRef,
    savedSignature,
    savedWorkspace,
    setLastSavedAt,
    setSavedSignature,
    setSavedWorkspace,
  };
}
