import { useCallback, useMemo, useRef, useState } from "react";

import { type ExportFormat } from "../components/layout/Topbar";
import { apiScheduleRepository } from "../data/apiScheduleRepository";
import { type AuthUser } from "../data/authRepository";
import { clearLocalScheduleDraft } from "../data/localScheduleStorage";
import { useActivityLog } from "../features/activity/hooks/useActivityLog";
import { useBaselineCapture } from "../features/gantt/hooks/useBaselineCapture";
import { useGanttKeyboardShortcuts } from "../features/gantt/hooks/useGanttKeyboardShortcuts";
import { useTaskActions } from "../features/gantt/hooks/useTaskActions";
import { useTaskActualUpdater } from "../features/gantt/hooks/useTaskActualUpdater";
import { useTaskHistory } from "../features/gantt/hooks/useTaskHistory";
import { useTaskSelection } from "../features/gantt/hooks/useTaskSelection";
import type { TaskClipboard } from "../features/gantt/types/ganttState";
import { useInitialTour } from "../features/onboarding/hooks/useInitialTour";
import { useProjectActivityActions } from "../features/projects/hooks/useProjectActivityActions";
import { useProjectAttachments } from "../features/projects/hooks/useProjectAttachments";
import { useProjectConfigurationActions } from "../features/projects/hooks/useProjectConfigurationActions";
import { useProjectImportActions } from "../features/projects/hooks/useProjectImportActions";
import { useProjectImportCommitActions } from "../features/projects/hooks/useProjectImportCommitActions";
import { createProjectExportFile } from "../features/projects/lib/projectExportService";
import { useMasterDataActions } from "../features/settings/hooks/useMasterDataActions";
import { useToastQueue } from "../hooks/useToastQueue";
import { countMemberAssignments } from "../lib/members";
import { getProgressStats } from "../lib/schedule/taskStatus";
import { buildScheduleHealthReport } from "../lib/scheduleHealth";
import { type TaskPasteMode } from "../lib/tasks/taskClipboard";
import { normalizeSummaryTasks } from "../lib/tasks/taskSummary";
import type { AppInitialState } from "./appTypes";
import { useProjectRouteSync } from "./routing/useProjectRouteSync";
import { useSharedLinkNotice } from "./routing/useSharedLinkNotice";
import { useWorkbenchRouting } from "./routing/useWorkbenchRouting";
import { useDailyReportReminders } from "./useDailyReportReminders";
import { useAdoptLatestSchedule } from "./useLatestSchedule";
import { useSavedDraftState } from "./useSavedDraftState";
import { useTaskDeepNavigation } from "./useTaskDeepNavigation";
import { useTeamScheduleLoading } from "./useTeamScheduleLoading";
import { useWorkbenchGanttControls } from "./useWorkbenchGanttControls";
import { useWorkbenchGanttModel } from "./useWorkbenchGanttModel";
import { useWorkbenchNotifications } from "./useWorkbenchNotifications";
import { useWorkbenchOverlays } from "./useWorkbenchOverlays";
import { useWorkbenchProjectContext } from "./useWorkbenchProjectContext";
import { useWorkbenchProjectNavigation } from "./useWorkbenchProjectNavigation";
import { useWorkbenchResources } from "./useWorkbenchResources";
import { useWorkbenchSave } from "./useWorkbenchSave";
import { useWorkbenchScreenNavigation } from "./useWorkbenchScreenNavigation";
import { downloadTextFile, focusTaskTitleEditor } from "./workbenchHelpers";
import { useWorkbenchViewState } from "./workbenchViewState";

export type AppWorkbenchProps = {
  currentUser: AuthUser;
  initialAppState: AppInitialState;
  onLogout: () => Promise<void>;
  onReloadWorkspace: () => void;
};

export type AppWorkbenchController = ReturnType<typeof useAppWorkbenchController>;

/** プロジェクト状態・タスク操作・feature間の調停を担当します。 */
export function useAppWorkbenchController({
  currentUser,
  initialAppState,
  onLogout,
  onReloadWorkspace,
}: AppWorkbenchProps) {
  const {
    activeProjectId,
    activeTeamId,
    activeTourId,
    calendarAware,
    collapsedIdsByProject,
    columnVisibility,
    filterOpen,
    filters,
    ganttDisplayMode,
    resourceDisplaySettings,
    resourceScope,
    scale,
    setActiveProjectId,
    setActiveTeamId,
    setActiveTourId,
    setCalendarAware,
    setCollapsedIdsByProject,
    setColumnVisibility,
    setFilterOpen,
    setFilters,
    setGanttDisplayMode,
    setResourceDisplaySettings,
    setResourceScope,
    setScale,
    setTaskStartFocusSignal,
    setTaskTitleEditRequest,
    setTimeUnit,
    setTodaySignal,
    taskStartFocusSignal,
    taskTitleEditRequest,
    timeUnit,
    todaySignal,
  } = useWorkbenchViewState();
  const {
    activeTab,
    navigateToHelp,
    navigateToManagementSettings,
    navigateToProjectSettings,
    navigateToProjectView,
    routeProjectId,
    setActiveTab,
    showHelpPage,
    showMasterSettings,
    showProjectSettings,
  } = useWorkbenchRouting(activeProjectId);
  const [workspace, setWorkspace] = useState(initialAppState.workspace);
  const dailyReportReminders = useDailyReportReminders(activeTab);
  const {
    pendingProjectImport,
    pendingTaskCsvImport,
    setPendingProjectImport,
    setPendingTaskCsvImport,
    setShowAiConnection,
    setShowCreateSheet,
    setShowProjectCreateSheet,
    setShowResetConfirm,
    setShowSaveReview,
    setShowShortcutHelp,
    showAiConnection,
    showCreateSheet,
    showProjectCreateSheet,
    showResetConfirm,
    showSaveReview,
    showShortcutHelp,
  } = useWorkbenchOverlays();
  const savedState = useSavedDraftState(initialAppState);
  const [taskClipboard, setTaskClipboard] = useState<TaskClipboard | null>(null);
  const [taskPasteMode] = useState<TaskPasteMode>("sibling");
  const taskClipboardRef = useRef<TaskClipboard | null>(null);
  const { addToast, dismissToast, toasts } = useToastQueue();
  const startInitialTour = useCallback(() => setActiveTourId("basic"), [setActiveTourId]);
  const handleTeamScheduleLoadError = useCallback(
    (message: string) =>
      addToast({
        detail: message,
        title: "チーム案件を読み込めませんでした",
        tone: "warning",
      }),
    [addToast],
  );
  const {
    activeProjectCount,
    activeTeam,
    activeTeamProjects,
    availableTourIds,
    canEditPlan,
    canEnterActual,
    managementTeam,
    projectSummaries,
    schedule,
    workspaceProjects,
  } = useWorkbenchProjectContext({
    activeProjectId,
    activeTeamId,
    currentUserRole: currentUser.role,
    workspace,
  });
  const { activityLogs, appendActivityEntry, createActivityEntry, recordActivity } = useActivityLog(
    {
      actor: currentUser.name,
      activeProjectId: schedule.project.id,
      initialLogs: initialAppState.activityLogs,
    },
  );
  const { commitTasks, initializeProject, replaceProject, redo, taskHistories, tasks, undo } =
    useTaskHistory({
      initialHistories: initialAppState.taskHistories,
      onActivity: recordActivity,
      onToast: addToast,
      projectId: schedule.project.id,
      sourceTasks: schedule.tasks,
    });
  const currentReviewSchedules = useMemo(
    () =>
      workspace.schedules.map((snapshot) => ({
        ...snapshot,
        tasks: taskHistories[snapshot.project.id]?.present ?? normalizeSummaryTasks(snapshot.tasks),
      })),
    [taskHistories, workspace.schedules],
  );
  const adoptLatest = useAdoptLatestSchedule({
    currentSchedules: currentReviewSchedules,
    replaceProject,
    savedState,
    setWorkspace,
  });

  const { collapsedIds, ganttColumns, projectMembers, resourceWeeks, timeline, visibleRows } =
    useWorkbenchGanttModel({
      activeProjectId,
      activeTeam,
      calendarAware,
      collapsedIdsByProject,
      filters,
      schedule,
      tasks,
      timeUnit,
    });
  const { setCollapsedIds, setCollapsedIdsForProject, toggleCollapsed, updateStatusFilter } =
    useWorkbenchGanttControls({ activeProjectId, setCollapsedIdsByProject, setFilters });
  const {
    clearTaskSelection,
    closeTaskInspector,
    openTaskInspector,
    selectOnlyTask,
    selectTask,
    selectTaskIds,
    selectTaskRange,
    selectedTaskId,
    selectedTaskIds,
    selectionAnchorTaskId,
    taskFocusRequest,
    taskInspectorTaskId,
  } = useTaskSelection({ visibleRows });
  const {
    changeTab,
    closeTransientUi,
    closeTour,
    helpDocumentId,
    openHelpPage,
    openMasterSettings,
    openProjectCreateSheet,
    openProjectSettings,
    startTour,
  } = useWorkbenchScreenNavigation({
    activeTab,
    clearTaskSelection,
    closeTaskInspector,
    currentUserEmail: currentUser.email,
    navigateToHelp,
    navigateToManagementSettings,
    navigateToProjectSettings,
    setActiveTab,
    setActiveTourId,
    setFilterOpen,
    setPendingProjectImport,
    setPendingTaskCsvImport,
    setShowCreateSheet,
    setShowProjectCreateSheet,
    setShowShortcutHelp,
    showMasterSettings,
    showProjectSettings,
  });
  const {
    activateProject,
    archiveProject,
    changeProject,
    changeTeam,
    createProject,
    favoriteProjectIds,
    loadingProjectId,
    nextProjectIndex,
    removeFavoriteProject,
    restoreProject,
    toggleFavoriteProject,
  } = useWorkbenchProjectNavigation({
    activeProjectId,
    activeTab,
    activeTeam,
    activeTeamId,
    addToast,
    calendarAware,
    clearTaskSelection,
    closeTransientUi,
    initialFavoriteProjectIds: initialAppState.favoriteProjectIds,
    initializeProject,
    mergeSavedSchedules: savedState.mergeSavedSchedules,
    navigateToProjectView,
    persistNavigationState: savedState.persistNavigationState,
    projectSummaries,
    recordActivity,
    replaceProject,
    schedule,
    selectOnlyTask,
    setActiveProjectId,
    setActiveTab,
    setActiveTeamId,
    setCollapsedIdsForProject,
    setFilterOpen,
    setWorkspace,
    workspace,
  });
  const guardedCommitTasks = canEditPlan
    ? commitTasks
    : () => addToast({ title: "計画の編集権限がありません", tone: "warning" });
  const updateTaskActual = useTaskActualUpdater({
    onSaved: adoptLatest,
    onToast: addToast,
    schedule,
    tasks,
  });
  const taskActions = useTaskActions({
    canComment: schedule.access?.canComment ?? false,
    canEditPlan,
    canEnterActual,
    calendar: schedule.calendar,
    calendarAware,
    clearTaskSelection,
    commitTasks: guardedCommitTasks,
    onActivity: recordActivity,
    onUpdateComment: (taskId, patch) => {
      commitTasks((current) =>
        current.map((task) => (task.id === taskId ? { ...task, ...patch } : task)),
      );
    },
    onUpdateActual: updateTaskActual,
    onToast: addToast,
    projectMembers,
    projectRangeStart: schedule.project.rangeStart,
    scheduleMembers: schedule.members,
    selectedTaskId,
    selectedTaskIds,
    selectAndFocusTaskTitle,
    selectOnlyTask,
    setCollapsedIds,
    setShowCreateSheet,
    setTaskClipboard,
    taskClipboard,
    taskClipboardRef,
    taskPasteMode,
    tasks,
    visibleRows,
  });
  const {
    createProjectIssue,
    createProjectWorkLog,
    deleteProjectWorkLog,
    updateProjectIssue,
    updateProjectWorkLog,
  } = useProjectActivityActions({
    currentUserName: currentUser.name,
    defaultMemberId: projectMembers[0]?.id,
    onActivity: recordActivity,
    onToast: addToast,
    projectId: schedule.project.id,
    projectName: schedule.project.workspace,
    selectedTaskId,
    setWorkspace,
  });
  const { addAttachment: addProjectAttachment, deleteAttachment: deleteProjectAttachment } =
    useProjectAttachments({ projectId: schedule.project.id, setWorkspace });
  const navigateToGantt = useCallback(
    (projectId: string) => navigateToProjectView(projectId, "Gantt", { replace: true }),
    [navigateToProjectView],
  );
  const {
    updateCalendar,
    updateProjectLifecycleStatus,
    updateProjectSettings,
    updateProjectStaffing,
  } = useProjectConfigurationActions({
    activeProjectId: schedule.project.id,
    navigateToGantt,
    onActivity: recordActivity,
    onToast: addToast,
    projectSummaries,
    setActiveTeamId,
    setWorkspace,
    workspace,
  });
  const closeImportCompetingOverlays = useCallback(() => {
    setShowCreateSheet(false);
    setShowProjectCreateSheet(false);
    setShowShortcutHelp(false);
  }, [setShowCreateSheet, setShowProjectCreateSheet, setShowShortcutHelp]);
  const { importBrabioXlsx, importProject, importTaskCsv, updatePendingTaskCsvMapping } =
    useProjectImportActions({
      closeCompetingOverlays: closeImportCompetingOverlays,
      onToast: addToast,
      schedule,
      setPendingProjectImport,
      setPendingTaskCsvImport,
    });
  const { applyPendingProjectImport, applyPendingTaskImport: applyPendingTaskCsvImport } =
    useProjectImportCommitActions({
      activeTeam,
      activeTeamId,
      clearTaskSelection,
      commitTasks,
      navigateToProjectView,
      onToast: addToast,
      pendingProjectImport,
      pendingTaskCsvImport,
      project: schedule.project,
      recordActivity,
      removeFavoriteProject,
      replaceProject,
      selectOnlyTask,
      setActiveProjectId,
      setActiveTab,
      setActiveTeamId,
      setCollapsedIds,
      setCollapsedIdsForProject,
      setPendingProjectImport,
      setPendingTaskCsvImport,
      setWorkspace,
      workspace,
    });
  const {
    createMember,
    createTeam,
    deleteTeam,
    toggleTeamMember,
    updateMember,
    updateMemberLifecycle,
    updateTeam,
    updateTeamCalendarMaster,
  } = useMasterDataActions({
    activeTeam,
    onActivity: recordActivity,
    onToast: addToast,
    projectSummaries,
    scheduleMembers: schedule.members,
    setWorkspace,
    workspace,
  });
  const { activeTeamReviewSchedules, displayedResourceRows, displayedResourceWeeks, resourceRows } =
    useWorkbenchResources({
      activeTeam,
      activeTeamId,
      calendarAware,
      currentReviewSchedules,
      projectMembers,
      resourceScope,
      resourceWeeks,
      schedule,
      tasks,
    });
  const stats = useMemo(() => getProgressStats(tasks), [tasks]);
  const healthReport = useMemo(
    () =>
      buildScheduleHealthReport({
        calendar: schedule.calendar,
        calendarAware,
        members: projectMembers,
        project: schedule.project,
        resourceRows,
        tasks,
      }),
    [calendarAware, projectMembers, resourceRows, schedule.calendar, schedule.project, tasks],
  );
  const taskInspectorTask = tasks.find((task) => task.id === taskInspectorTaskId) ?? null;
  const activeIssues = schedule.issues ?? [];
  const activeWorkLogs = schedule.workLogs ?? [];
  const activeActivityEntries = activityLogs[schedule.project.id] ?? [];
  const memberAssignmentCounts = useMemo(
    () => countMemberAssignments(currentReviewSchedules.map((snapshot) => snapshot.tasks)),
    [currentReviewSchedules],
  );
  const topbarNotifications = useWorkbenchNotifications({
    dailyReportReminders,
    healthReport,
    resourceRows,
    tasks,
  });
  const draftInput = useMemo(
    () => ({
      activeProjectId,
      activeTab,
      activeTeamId,
      activityLogs,
      calendarAware,
      columnVisibility,
      collapsedIdsByProject,
      favoriteProjectIds,
      filterOpen,
      filters,
      resourceDisplaySettings,
      resourceScope,
      scale,
      taskHistories,
      timeUnit,
      workspace,
    }),
    [
      activeProjectId,
      activeTab,
      activeTeamId,
      activityLogs,
      calendarAware,
      columnVisibility,
      collapsedIdsByProject,
      favoriteProjectIds,
      filterOpen,
      filters,
      resourceDisplaySettings,
      resourceScope,
      scale,
      taskHistories,
      timeUnit,
      workspace,
    ],
  );
  const {
    cancelMerge,
    configChangeReview,
    confirmMerge,
    hasNewerSchedule,
    hasUnsavedChanges,
    isTakingLatest,
    localDraftChangeSummary,
    mergeConflicts,
    requestSaveDraft,
    retryApiSync,
    saveDraft,
    saveScopeLabel,
    syncQueueItems,
    syncStatus,
    takeLatest,
    taskChangeReview,
    workspaceConfigChangeReview,
    workspaceTaskChangeReview,
  } = useWorkbenchSave({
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
  });
  const { lastSavedAt, mergeSavedSchedules } = savedState;
  const refreshSchedulesAfterDailyReport = useCallback(
    async (projectIds: string[]) => {
      const loadedSchedules = await Promise.all(
        [...new Set(projectIds)].map((projectId) =>
          apiScheduleRepository.getProjectSchedule(projectId),
        ),
      );
      // 同じ項目を編集中の案件は変えません。保存するときに、残すほうを選んでもらいます。
      loadedSchedules.forEach((latest) => adoptLatest(latest));
    },
    [adoptLatest],
  );
  const teamResourcesLoading = useTeamScheduleLoading({
    activeTab,
    activeTeamId,
    onError: handleTeamScheduleLoadError,
    onLoaded: mergeSavedSchedules,
    projectSummaries,
    resourceScope,
    setWorkspace,
    workspace,
  });
  useSharedLinkNotice({ addToast, initialAppState, projectName: schedule.project.workspace });
  useProjectRouteSync({
    activateProject,
    activeProjectId,
    activeTab,
    addToast,
    loadingProjectId,
    navigateToProjectView,
    projectSummaries,
    routeProjectId,
    schedules: workspace.schedules,
  });
  useInitialTour({
    enabled:
      activeTab === "Projects" && !showHelpPage && !showMasterSettings && !showProjectSettings,
    onStart: startInitialTour,
    userEmail: currentUser.email,
  });

  /** タスクを選択し、タイトル編集へフォーカスします。 */
  function selectAndFocusTaskTitle(taskId: string) {
    selectOnlyTask(taskId);
    void setActiveTab("Gantt");
    setTaskTitleEditRequest((current) => ({ requestId: current.requestId + 1, taskId }));
  }

  const { openHealthIssue, selectTaskFromSecondaryView } = useTaskDeepNavigation({
    activateProject,
    activeProjectId,
    changeTab,
    navigateToProjectView,
    openProjectSettings,
    openTaskInspector,
    scheduleProjectId: schedule.project.id,
    selectOnlyTask,
  });

  /** プロジェクトデータを指定形式で出力します。 */
  function exportProject(format: ExportFormat) {
    const file = createProjectExportFile(format, schedule, tasks, activeTeam);
    downloadTextFile(file.fileName, file.content, file.mimeType);
    addToast({ detail: file.fileName, title: file.toastTitle });
    recordActivity({
      category: "import",
      detail: file.fileName,
      title: file.activityTitle,
      tone: "info",
    });
  }

  const captureBaseline = useBaselineCapture({
    commitTasks,
    onActivity: recordActivity,
    onToast: addToast,
    tasks,
  });

  /** ローカル下書きを破棄して再読み込みします。 */
  function resetDraft() {
    clearLocalScheduleDraft();
    setShowResetConfirm(false);
    onReloadWorkspace();
  }

  useGanttKeyboardShortcuts({
    activeTab,
    filterOpen,
    getTaskTitle: (taskId) => tasks.find((task) => task.id === taskId)?.title,
    hasTaskClipboard: Boolean(taskClipboardRef.current || taskClipboard),
    onChangeTab: changeTab,
    onClearTaskSelection: clearTaskSelection,
    onCloseBlockingDialog: () => {
      taskActions.dateCascade.cancel();
      cancelMerge();
      setShowAiConnection(false);
    },
    onCloseCreateSheet: () => setShowCreateSheet(false),
    onCloseFilter: () => setFilterOpen(false),
    onCloseProjectCreateSheet: () => setShowProjectCreateSheet(false),
    onCloseProjectImport: () => {
      setPendingProjectImport(null);
      setPendingTaskCsvImport(null);
    },
    onCloseResetConfirm: () => setShowResetConfirm(false),
    onCloseSaveReview: () => setShowSaveReview(false),
    onCloseShortcutHelp: () => setShowShortcutHelp(false),
    onCloseTaskInspector: closeTaskInspector,
    onCopyTask: taskActions.copySelectedTask,
    onDeleteSelectedTasks: taskActions.deleteSelectedTasks,
    onDuplicateTask: taskActions.duplicateSelectedTask,
    onFocusAssigneeFilter: () => {
      const select = document.querySelector<HTMLSelectElement>('[data-command="assignee-filter"]');
      select?.focus();
    },
    onFocusSelectedTitle: () => {
      if (selectedTaskId) {
        focusTaskTitleEditor(selectedTaskId);
      }
    },
    onFocusTaskStart: () => setTaskStartFocusSignal((value) => value + 1),
    onIndentSelectedTasks: taskActions.indentSelectedTasks,
    onInsertTaskAbove: taskActions.insertTaskAbove,
    onInsertTaskBelow: taskActions.insertTaskBelow,
    onMoveSelectedTask: taskActions.moveSelectedTaskWithinSiblings,
    onOpenShortcutHelp: () => setShowShortcutHelp(true),
    onOutdentSelectedTasks: taskActions.outdentSelectedTasks,
    onPasteTask: taskActions.pasteCopiedTask,
    onRedo: redo,
    onRequestSave: requestSaveDraft,
    onSelectAllVisibleTasks: () => selectTaskIds(visibleRows.map((row) => row.id)),
    onSelectOnlyTask: selectOnlyTask,
    onSelectTask: selectTask,
    onSetFilterOpen: setFilterOpen,
    onSetTimeUnit: setTimeUnit,
    onShiftSelectedTasks: taskActions.shiftSelectedTasksByDays,
    onShowToday: () => setTodaySignal((value) => value + 1),
    onUndo: undo,
    blockingDialogOpen:
      taskActions.dateCascade.pending != null || mergeConflicts != null || showAiConnection,
    pendingProjectImport: pendingProjectImport != null,
    pendingTaskCsvImport: pendingTaskCsvImport != null,
    selectedTaskId,
    selectedTaskIds,
    selectionAnchorTaskId,
    showCreateSheet,
    showHelpPage,
    showProjectCreateSheet,
    showResetConfirm,
    showSaveReview,
    showShortcutHelp,
    taskInspectorTaskId,
    visibleRows,
  });

  const activeFilterCount =
    Object.values(filters.statuses).filter((enabled) => !enabled).length +
    (filters.assigneeId !== "all" ? 1 : 0);
  const importExistingProject = pendingProjectImport
    ? (projectSummaries.find(
        (summary) => summary.project.id === pendingProjectImport.data.project.id,
      )?.project ?? null)
    : null;
  const showMainProjectViews = !showMasterSettings && !showProjectSettings && !showHelpPage;

  return {
    cancelMerge,
    confirmMerge,
    hasNewerSchedule,
    isTakingLatest,
    mergeConflicts,
    takeLatest,
    setShowAiConnection,
    showAiConnection,
    lastSavedAt,
    localDraftChangeSummary,
    activeActivityEntries,
    activeFilterCount,
    activeIssues,
    activeProjectCount,
    activeTab,
    activeTeam,
    activeTeamId,
    activeTeamProjects,
    activeTeamReviewSchedules,
    activeTourId,
    activeWorkLogs,
    addProjectAttachment,
    addToast,
    applyPendingProjectImport,
    applyPendingTaskCsvImport,
    archiveProject,
    availableTourIds,
    calendarAware,
    canEditPlan,
    captureBaseline,
    changeProject,
    changeTab,
    changeTeam,
    clearTaskSelection,
    closeTaskInspector,
    closeTour,
    collapsedIds,
    columnVisibility,
    configChangeReview,
    createMember,
    createProject,
    createProjectIssue,
    createProjectWorkLog,
    createTeam,
    deleteTeam,
    currentReviewSchedules,
    currentUser,
    deleteProjectAttachment,
    deleteProjectWorkLog,
    dismissToast,
    displayedResourceRows,
    displayedResourceWeeks,
    exportProject,
    favoriteProjectIds,
    filterOpen,
    filters,
    ganttColumns,
    ganttDisplayMode,
    hasUnsavedChanges,
    healthReport,
    helpDocumentId,
    importBrabioXlsx,
    importExistingProject,
    importProject,
    importTaskCsv,
    loadingProjectId,
    managementTeam,
    memberAssignmentCounts,
    navigateToProjectView,
    nextProjectIndex,
    onLogout,
    onReloadWorkspace,
    openHelpPage,
    openHealthIssue,
    openMasterSettings,
    openProjectCreateSheet,
    openProjectSettings,
    openTaskInspector,
    pendingProjectImport,
    pendingTaskCsvImport,
    projectMembers,
    projectSummaries,
    recordActivity,
    refreshSchedulesAfterDailyReport,
    requestSaveDraft,
    resetDraft,
    resourceDisplaySettings,
    resourceRows,
    resourceScope,
    restoreProject,
    retryApiSync,
    saveDraft,
    saveScopeLabel,
    scale,
    schedule,
    selectTask,
    selectTaskFromSecondaryView,
    selectTaskRange,
    selectedTaskId,
    selectedTaskIds,
    setActiveTourId,
    setCalendarAware,
    setColumnVisibility,
    setFilterOpen,
    setFilters,
    setGanttDisplayMode,
    setPendingProjectImport,
    setPendingTaskCsvImport,
    setResourceDisplaySettings,
    setResourceScope,
    setScale,
    setShowCreateSheet,
    setShowProjectCreateSheet,
    setShowResetConfirm,
    setShowSaveReview,
    setShowShortcutHelp,
    setTimeUnit,
    setTodaySignal,
    showCreateSheet,
    showHelpPage,
    showMainProjectViews,
    showMasterSettings,
    showProjectCreateSheet,
    showProjectSettings,
    showResetConfirm,
    showSaveReview,
    showShortcutHelp,
    startTour,
    stats,
    syncQueueItems,
    syncStatus,
    taskActions,
    taskChangeReview,
    taskClipboard,
    taskFocusRequest,
    taskInspectorTask,
    tasks,
    taskStartFocusSignal,
    taskTitleEditRequest,
    teamResourcesLoading,
    timeUnit,
    timeline,
    todaySignal,
    toasts,
    toggleCollapsed,
    toggleFavoriteProject,
    toggleTeamMember,
    topbarNotifications,
    updateCalendar,
    updateMember,
    updateMemberLifecycle,
    updatePendingTaskCsvMapping,
    updateProjectIssue,
    updateProjectLifecycleStatus,
    updateProjectSettings,
    updateProjectStaffing,
    updateProjectWorkLog,
    updateStatusFilter,
    updateTeam,
    updateTeamCalendarMaster,
    visibleRows,
    workspace,
    workspaceConfigChangeReview,
    workspaceProjects,
    workspaceTaskChangeReview,
  };
}
