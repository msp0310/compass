import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type Dispatch, type MutableRefObject, type SetStateAction, useState } from "react";

import { isVersionConflict } from "../data/apiClient";
import { apiScheduleRepository } from "../data/apiScheduleRepository";
import { saveLocalScheduleDraft } from "../data/localScheduleStorage";
import type { ScheduleWorkspace } from "../data/scheduleRepository";
import { projectQueryKeys } from "../features/projects/api/projectQueries";
import type { MergeSide } from "../lib/scheduleMerge/threeWayMerge";
import { createDraftSignature } from "./appState";
import type { ApiSyncState, PersistableDraft } from "./appTypes";
import {
  type PendingScheduleMerge,
  resolveScheduleMerge,
  saveWithMerge,
  ScheduleMergeError,
} from "./saveWithMerge";
import type { AdoptLatestSchedule } from "./useLatestSchedule";

type UseScheduleSyncOptions = {
  addToast: (input: {
    detail?: string;
    title: string;
    tone?: "info" | "success" | "warning";
  }) => void;
  adoptLatest: AdoptLatestSchedule;
  apiSyncState: ApiSyncState;
  hasUnsavedChangesRef: MutableRefObject<boolean>;
  requestSaveDraft: () => void;
  saveOperationIdRef: MutableRefObject<number>;
  savedDraftRef: MutableRefObject<PersistableDraft>;
  setApiSyncState: Dispatch<SetStateAction<ApiSyncState>>;
  setLastSavedAt: Dispatch<SetStateAction<string | null>>;
  setSavedSignature: Dispatch<SetStateAction<string>>;
  setSavedWorkspace: Dispatch<SetStateAction<ScheduleWorkspace>>;
  setWorkspace: Dispatch<SetStateAction<ScheduleWorkspace>>;
};

/** 同じ項目の選択を待っている保存です。 */
type PendingMerge = PendingScheduleMerge & {
  changeCount: number;
  changeReason?: string;
  draft: PersistableDraft;
};

/** 選択結果を反映して送る、保存データと比較の起点です。 */
type PreparedWorkspaces = ReturnType<typeof resolveScheduleMerge>;

/**
 * Schedule APIへの送信状態と競合時の再送を管理します。
 */
export function useScheduleSync({
  addToast,
  adoptLatest,
  apiSyncState,
  hasUnsavedChangesRef,
  requestSaveDraft,
  saveOperationIdRef,
  savedDraftRef,
  setApiSyncState,
  setLastSavedAt,
  setSavedSignature,
  setSavedWorkspace,
  setWorkspace,
}: UseScheduleSyncOptions) {
  const queryClient = useQueryClient();
  const [pendingMerge, setPendingMerge] = useState<PendingMerge | null>(null);
  const { mutateAsync: saveWorkspace } = useMutation({
    mutationFn: ({
      changeReason,
      draft,
      prepared,
    }: {
      changeReason?: string;
      draft: PersistableDraft;
      prepared?: PreparedWorkspaces;
    }) =>
      saveWithMerge({
        baseWorkspace: prepared?.baseWorkspace ?? savedDraftRef.current.workspace,
        isVersionConflict,
        options: {
          activeProjectId: draft.activeProjectId,
          activeTeamId: draft.activeTeamId,
          changeReason,
          reason: "manual",
        },
        repository: apiScheduleRepository,
        workspace: prepared?.workspace ?? draft.workspace,
      }),
  });

  /** 指定時点の案件データをAPIへ送信し、成功した応答を保存基準にします。 */
  async function scheduleApiSync(
    draftToSync: PersistableDraft,
    changeCount: number,
    mode: "save" | "retry" = "save",
    changeReason?: string,
    prepared?: PreparedWorkspaces,
  ) {
    const operationId = saveOperationIdRef.current + 1;
    saveOperationIdRef.current = operationId;
    const queuedChangeCount = Math.max(changeCount, 1);
    const attemptAt = new Date().toISOString();
    setApiSyncState((current) => ({
      ...current,
      error: null,
      lastAttemptAt: attemptAt,
      queuedChangeCount,
      status: "sending",
    }));

    try {
      const outcome = await saveWorkspace({ changeReason, draft: draftToSync, prepared });
      if (saveOperationIdRef.current !== operationId) {
        return;
      }
      if (outcome.status === "conflict") {
        setPendingMerge({ ...outcome.merge, changeCount, changeReason, draft: draftToSync });
        setApiSyncState((current) => ({
          ...current,
          error: "他の人と同じ項目を変更しています。残すほうを選ぶと保存できます。",
          status: "failed",
        }));
        return;
      }
      const { isMerged, result, takenCount } = outcome;
      const successAt = new Date().toISOString();
      const syncedDraft = { ...draftToSync, workspace: result.workspace };
      const savedSchedule = result.workspace.schedules.find(
        (snapshot) => snapshot.project.id === draftToSync.activeProjectId,
      );
      if (savedSchedule) {
        queryClient.setQueryData(
          projectQueryKeys.schedule(draftToSync.activeProjectId),
          savedSchedule,
        );
      }
      void queryClient.invalidateQueries({ queryKey: projectQueryKeys.workspaceSummary });
      const saved = saveLocalScheduleDraft(syncedDraft);
      savedDraftRef.current = syncedDraft;
      setLastSavedAt(saved.savedAt);
      if ((isMerged || prepared) && savedSchedule) {
        // 送信中に続けた編集も残せるよう、保存を始めた時点を起点に合わせ直します。
        adoptLatest(savedSchedule, {
          base: draftToSync.workspace.schedules.find(
            (snapshot) => snapshot.project.id === draftToSync.activeProjectId,
          ),
          keepMineOnConflict: true,
        });
      } else {
        setWorkspace(result.workspace);
        setSavedSignature(createDraftSignature(syncedDraft));
        setSavedWorkspace(result.workspace);
      }
      setApiSyncState({
        error: null,
        lastAttemptAt: attemptAt,
        lastSuccessAt: successAt,
        queuedChangeCount: 0,
        status: "synced",
      });
      addToast({
        detail:
          takenCount > 0
            ? `他の人の変更${takenCount}件を取り込んで保存しました`
            : mode === "retry"
              ? `${queuedChangeCount}件をAPIへ再送しました`
              : `${draftToSync.activeProjectId} を ${result.revision} として保存しました`,
        title: "API送信が完了しました",
      });
    } catch (error) {
      if (saveOperationIdRef.current !== operationId) {
        return;
      }
      const errorMessage =
        error instanceof Error ? error.message : "API送信中に不明なエラーが発生しました。";
      setApiSyncState((current) => ({
        ...current,
        error: errorMessage,
        lastAttemptAt: attemptAt,
        queuedChangeCount,
        status: "failed",
      }));
      addToast({
        detail:
          error instanceof ScheduleMergeError
            ? error.message
            : "変更は未保存のまま画面に保持しています。内容を確認して再送できます。",
        title: "API送信に失敗しました",
        tone: "warning",
      });
    }
  }

  /** 失敗した送信を、現在の未保存内容を失わずに再試行します。 */
  function retryApiSync() {
    if (apiSyncState.status === "sending") {
      return;
    }
    if (hasUnsavedChangesRef.current) {
      requestSaveDraft();
      return;
    }
    if (apiSyncState.status !== "failed") {
      addToast({
        detail: "再送待ちのキューはありません",
        title: "API再送は不要です",
        tone: "info",
      });
      return;
    }
    void scheduleApiSync(savedDraftRef.current, apiSyncState.queuedChangeCount, "retry");
  }

  /** 選んだ内容で最新版と合わせ、保存を再開します。 */
  function confirmMerge(choices: ReadonlyMap<string, MergeSide>) {
    if (!pendingMerge) {
      return;
    }
    const { changeCount, changeReason, draft } = pendingMerge;
    setPendingMerge(null);
    try {
      const prepared = resolveScheduleMerge(pendingMerge, choices, draft.workspace);
      void scheduleApiSync(draft, changeCount, "save", changeReason, prepared);
    } catch (error) {
      addToast({
        detail: error instanceof Error ? error.message : undefined,
        title: "変更を合わせられませんでした",
        tone: "warning",
      });
    }
  }

  return {
    cancelMerge: () => setPendingMerge(null),
    confirmMerge,
    mergeConflicts: pendingMerge?.conflicts ?? null,
    retryApiSync,
    scheduleApiSync,
  };
}
