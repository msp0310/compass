import { Sidebar } from "../../components/layout/Sidebar";
import { Topbar } from "../../components/layout/Topbar";
import { useProjectLinks } from "../../features/projectOverview/hooks/useProjectLinks";
import type { AppWorkbenchController } from "../useAppWorkbenchController";

type WorkbenchNavigationProps = {
  controller: AppWorkbenchController;
};

/** 現在地と権限に応じたサイドナビゲーションを表示します。 */
export function WorkbenchSidebar({ controller }: WorkbenchNavigationProps) {
  const {
    activeTab,
    changeTab,
    currentUser,
    exportProject,
    importBrabioXlsx,
    importProject,
    importTaskCsv,
    openHelpPage,
    openMasterSettings,
    openProjectSettings,
    schedule,
    showHelpPage,
    showMasterSettings,
    showProjectSettings,
  } = controller;
  const projectNavigationVisible =
    !showMasterSettings &&
    !showHelpPage &&
    (showProjectSettings ||
      (activeTab !== "Projects" &&
        activeTab !== "Workload" &&
        activeTab !== "DailyReports" &&
        activeTab !== "PersonalAnalytics"));
  const projectLinkGroups = useProjectLinks(schedule.project.id, projectNavigationVisible);

  return (
    <Sidebar
      activeTab={activeTab}
      canEditProjectLinks={schedule.access?.canComment ?? false}
      helpOpen={showHelpPage}
      onHelp={openHelpPage}
      onExportProject={exportProject}
      onImportBrabioXlsx={importBrabioXlsx}
      onImportProject={importProject}
      onImportTaskCsv={importTaskCsv}
      onMasterSettingsOpen={openMasterSettings}
      onNavigate={changeTab}
      onProjectSettingsOpen={openProjectSettings}
      projectLinkGroups={projectLinkGroups}
      projectName={schedule.project.workspace}
      projectNo={schedule.project.projectNo ?? schedule.project.name}
      projectNavigationVisible={projectNavigationVisible}
      projectSettingsOpen={showProjectSettings}
      projectStatusLabel={
        schedule.project.lifecycleStatus === "planning"
          ? "計画"
          : schedule.project.lifecycleStatus === "completed"
            ? "完了"
            : "進行中"
      }
      settingsOpen={showMasterSettings}
      showAdminSettings={
        currentUser.role === "admin" || (schedule.access?.canManageStaffing ?? false)
      }
      showProjectSettings={schedule.access?.canManageProject ?? true}
    />
  );
}

/** 案件コンテキストと保存状態をTopbarへ接続します。 */
export function WorkbenchTopbar({ controller }: WorkbenchNavigationProps) {
  const {
    activeTab,
    activeTeamId,
    activeTeamProjects,
    changeProject,
    changeTeam,
    currentUser,
    favoriteProjectIds,
    hasUnsavedChanges,
    onLogout,
    requestSaveDraft,
    restoreProject,
    retryApiSync,
    schedule,
    setShowAiConnection,
    setShowResetConfirm,
    showHelpPage,
    showMasterSettings,
    syncQueueItems,
    syncStatus,
    toggleFavoriteProject,
    topbarNotifications,
    workspace,
    workspaceProjects,
  } = controller;

  return (
    <Topbar
      activeTeamId={activeTeamId}
      allProjects={workspaceProjects}
      contextMode={
        showHelpPage
          ? "help"
          : showMasterSettings
            ? "admin"
            : activeTab === "Projects"
              ? "portfolio"
              : activeTab === "DailyReports"
                ? "dailyReports"
                : activeTab === "PersonalAnalytics"
                  ? "personalAnalytics"
                  : activeTab === "Workload"
                    ? "workload"
                    : "project"
      }
      currentUser={currentUser}
      favorite={favoriteProjectIds.has(schedule.project.id)}
      favoriteProjectIds={favoriteProjectIds}
      hasUnsavedChanges={hasUnsavedChanges}
      notifications={topbarNotifications}
      onFavoriteToggle={toggleFavoriteProject}
      onAiConnectionOpen={() => setShowAiConnection(true)}
      onLogout={onLogout}
      onProjectChange={changeProject}
      onProjectRestore={restoreProject}
      onResetDraft={() => setShowResetConfirm(true)}
      onRetryApiSync={retryApiSync}
      onSaveDraft={requestSaveDraft}
      onTeamChange={changeTeam}
      project={schedule.project}
      projects={activeTeamProjects}
      syncQueueItems={syncQueueItems}
      syncStatus={syncStatus}
      teams={workspace.teams}
    />
  );
}
