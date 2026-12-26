import { useEffect } from "react";

import type { ViewTab } from "../../components/layout/ViewTabs";
import type { ProjectSummary, ScheduleSnapshot } from "../../data/scheduleRepository";
import type { ToastInput } from "../../hooks/useToastQueue";
import { isProjectArchived } from "../../lib/projects";

type UseProjectRouteSyncOptions = {
  activateProject: (projectId: string, options?: { updateRoute?: boolean }) => boolean;
  activeProjectId: string;
  activeTab: ViewTab;
  addToast: (input: ToastInput) => void;
  loadingProjectId: string | null;
  navigateToProjectView: (
    projectId: string,
    tab?: ViewTab,
    options?: { replace?: boolean },
  ) => unknown;
  projectSummaries: ProjectSummary[];
  routeProjectId: string | null;
  schedules: ScheduleSnapshot[];
};

/** ブラウザの戻る・進むなどでURLの案件が変わったとき、表示中の案件を追従させます。 */
export function useProjectRouteSync({
  activateProject,
  activeProjectId,
  activeTab,
  addToast,
  loadingProjectId,
  navigateToProjectView,
  projectSummaries,
  routeProjectId,
  schedules,
}: UseProjectRouteSyncOptions) {
  useEffect(() => {
    if (
      !routeProjectId ||
      routeProjectId === activeProjectId ||
      routeProjectId === loadingProjectId
    ) {
      return;
    }
    const nextProject =
      schedules.find((snapshot) => snapshot.project.id === routeProjectId)?.project ??
      projectSummaries.find((summary) => summary.project.id === routeProjectId)?.project;
    if (!nextProject || isProjectArchived(nextProject)) {
      addToast({
        detail: nextProject?.workspace ?? routeProjectId,
        title: nextProject
          ? "アーカイブ済みプロジェクトです"
          : "共有リンクのプロジェクトが見つかりません",
        tone: "warning",
      });
      void navigateToProjectView(activeProjectId, activeTab, { replace: true });
      return;
    }
    activateProject(nextProject.id, { updateRoute: false });
  }, [
    activateProject,
    activeProjectId,
    activeTab,
    loadingProjectId,
    projectSummaries,
    routeProjectId,
    schedules,
  ]);
}
