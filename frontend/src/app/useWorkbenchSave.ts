import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";

import type { ViewTab } from "../components/layout/ViewTabs";
import { saveLocalScheduleDraft } from "../data/localScheduleStorage";
import type { ScheduleSnapshot, ScheduleWorkspace } from "../data/scheduleRepository";
import type { ToastInput } from "../hooks/useToastQueue";
import type { ActivityInput } from "../types/activity";
import type { ActivityLogEntry, ScheduleTask } from "../types/schedule";
import {
  copyLocalDraftState,
  createDraftSignature,
  type createPersistableDraft,
  mergeProjectScopedSavedDraft,
} from "./appState";
import type { ApiSyncState } from "./appTypes";
import { type AdoptLatestSchedule, useNewerSchedule } from "./useLatestSchedule";
import type { SavedDraftState } from "./useSavedDraftState";
import { useScheduleSync } from "./useScheduleSync";
import { useWorkbenchDraftModel } from "./useWorkbenchDraftModel";

type UseWorkbenchSaveOptions = {
  activeTab: ViewTab;
  addToast: (input: ToastInput) => void;
  adoptLatest: AdoptLatestSchedule;
  appendActivityEntry: (entry: ActivityLogEntry) => Record<string, ActivityLogEntry[]>;
  createActivityEntry: (input: ActivityInput) => ActivityLogEntry;
  currentReviewSchedules: ScheduleSnapshot[];
  draftInput: Parameters<typeof createPersistableDraft>[0];
  savedState: SavedDraftState;
  schedule: ScheduleSnapshot;
  setShowSaveReview: (show: boolean) => void;
  setWorkspace: Dispatch<SetStateAction<ScheduleWorkspace>>;
  showHelpPage: boolean;
  showMasterSettings: boolean;
  tasks: ScheduleTask[];
};

/** 未保存差分の判定、保存前確認、API送信、離脱警告を一つの保存境界にまとめます。 */
export function useWorkbenchSave({
  activeTab,
  addToast,
  adoptLatest,
  appendActivityEntry,
  createActivityEntry,
  currentReviewSchedules,
  draftInput,
  savedState,
  schedule,
  setShowSaveReview,
  setWorkspace,
  showHelpPage,
  showMasterSettings,
  tasks,
}: UseWorkbenchSaveOptions) {
  const {
    lastSavedAt,
    persistLocalState,
    savedDraftRef,
    savedSignature,
    savedWorkspace,
    setLastSavedAt,
    setSavedSignature,
    setSavedWorkspace,
  } = savedState;
  const [apiSyncState, setApiSyncState] = useState<ApiSyncState>({
    error: null,
    lastAttemptAt: null,
    lastSuccessAt: null,
    queuedChangeCount: 0,
    status: "idle",
  });
  const [saveRequestId, setSaveRequestId] = useState(0);
  const saveOperationIdRef = useRef(0);
  const draftModel = useWorkbenchDraftModel({
    activeTab,
    apiSyncState,
    currentReviewSchedules,
    draftInput,
    lastSavedAt,
    savedDraft: savedDraftRef.current,
    savedSignature,
    savedWorkspace,
    schedule,
    showHelpPage,
    showMasterSettings,
    tasks,
  });
  const {
    configChangeReview,
    currentDraft,
    hasUnsavedChanges,
    isProjectSaveScope,
    saveScopeLabel,
    taskChangeReview,
  } = draftModel;
  // 遅延実行する保存処理が、要求時点ではなく最新の編集内容を参照するために保持します。
  const currentDraftRef = useRef(currentDraft);
  const hasUnsavedChangesRef = useRef(hasUnsavedChanges);
  const taskChangeReviewRef = useRef(taskChangeReview);
  const configChangeReviewRef = useRef(configChangeReview);
  const { cancelMerge, confirmMerge, mergeConflicts, retryApiSync, scheduleApiSync } =
    useScheduleSync({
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
    });

  const newerSchedule = useNewerSchedule({
    addToast,
    adoptLatest,
    // 自分の保存で版が進んだだけの間は、他の人の更新として知らせません。
    enabled: isProjectSaveScope && apiSyncState.status !== "sending",
    projectId: schedule.project.id,
    version: schedule.project.version,
  });

  useEffect(() => {
    currentDraftRef.current = currentDraft;
    hasUnsavedChangesRef.current = hasUnsavedChanges;
    taskChangeReviewRef.current = taskChangeReview;
    configChangeReviewRef.current = configChangeReview;
  }, [configChangeReview, currentDraft, hasUnsavedChanges, taskChangeReview]);

  useEffect(() => {
    if (!hasUnsavedChanges) {
      return;
    }
    // 差分が表示状態だけなら、APIへ送らず端末保存だけで完了させます。
    const savedDraft = savedDraftRef.current;
    const currentWithSavedLocalState = copyLocalDraftState(currentDraft, savedDraft);
    if (createDraftSignature(currentWithSavedLocalState) === createDraftSignature(savedDraft)) {
      persistLocalState(currentDraft);
    }
  }, [currentDraft, hasUnsavedChanges]);

  useEffect(() => {
    if (saveRequestId === 0) {
      return;
    }
    const timeoutId = window.setTimeout(() => {
      if (
        hasUnsavedChangesRef.current &&
        (taskChangeReviewRef.current.totalCount > 0 || configChangeReviewRef.current.totalCount > 0)
      ) {
        setShowSaveReview(true);
        return;
      }
      saveDraft();
    }, 50);
    return () => window.clearTimeout(timeoutId);
  }, [saveRequestId]);

  useEffect(() => {
    if (!hasUnsavedChanges) {
      return;
    }
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  /** 現在の変更をAPIへ送り、成功するまで未保存状態を維持します。 */
  function saveDraft(changeReason?: string) {
    const apiChangeCount = Math.max(
      taskChangeReviewRef.current.totalCount + configChangeReviewRef.current.totalCount,
      1,
    );
    const entry = createActivityEntry({
      category: "sync",
      detail: isProjectSaveScope
        ? `${schedule.project.workspace} の変更をAPIへ送信します。`
        : `${saveScopeLabel}の変更をAPIへ送信します。`,
      title: "保存を開始しました",
      tone: "info",
    });
    const draftWithActivity = {
      ...currentDraftRef.current,
      activityLogs: appendActivityEntry(entry),
    };
    const nextDraft = isProjectSaveScope
      ? mergeProjectScopedSavedDraft(savedDraftRef.current, draftWithActivity, schedule.project.id)
      : draftWithActivity;
    saveLocalScheduleDraft(nextDraft);
    setShowSaveReview(false);
    addToast({
      detail: isProjectSaveScope ? schedule.project.workspace : saveScopeLabel,
      title: "APIへ送信しています",
      tone: "info",
    });
    void scheduleApiSync(nextDraft, apiChangeCount, "save", changeReason);
  }

  /** 編集中の入力を確定させてから、保存要求をキューに登録します。 */
  function requestSaveDraft() {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setSaveRequestId((value) => value + 1);
  }

  return {
    ...draftModel,
    ...newerSchedule,
    cancelMerge,
    confirmMerge,
    mergeConflicts,
    requestSaveDraft,
    retryApiSync,
    saveDraft,
  };
}
