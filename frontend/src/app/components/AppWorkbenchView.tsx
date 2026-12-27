import type { AppWorkbenchController } from "../useAppWorkbenchController";
import { NewerScheduleNotice } from "./NewerScheduleNotice";
import { WorkbenchMainViews } from "./WorkbenchMainViews";
import { WorkbenchSidebar, WorkbenchTopbar } from "./WorkbenchNavigation";
import { WorkbenchOverlays } from "./WorkbenchOverlays";

type AppWorkbenchViewProps = {
  controller: AppWorkbenchController;
};

/** 認証後シェルを構成し、各領域の描画責務を専用コンポーネントへ委譲します。 */
export function AppWorkbenchView({ controller }: AppWorkbenchViewProps) {
  const { hasNewerSchedule, isTakingLatest, loadingProjectId, takeLatest, teamResourcesLoading } =
    controller;

  return (
    <div className="app-shell">
      <WorkbenchSidebar controller={controller} />
      <main className="workspace">
        {loadingProjectId || teamResourcesLoading ? (
          <div className="project-loading-indicator" role="status">
            <span className="loading-spinner" />
            {teamResourcesLoading ? "チーム案件を読み込み中..." : "案件詳細を読み込み中..."}
          </div>
        ) : null}
        <WorkbenchTopbar controller={controller} />
        {hasNewerSchedule ? (
          <NewerScheduleNotice isTakingLatest={isTakingLatest} onTakeLatest={() => takeLatest()} />
        ) : null}
        <WorkbenchMainViews controller={controller} />
      </main>
      <WorkbenchOverlays controller={controller} />
    </div>
  );
}
