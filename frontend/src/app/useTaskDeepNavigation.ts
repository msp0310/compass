import type { ViewTab } from "../components/layout/ViewTabs";
import type { ScheduleHealthIssue } from "../lib/scheduleHealth";
import type { TaskInspectorFocusTarget } from "../types/schedule";
import { getHealthIssueFocusTarget } from "./appState";

type UseTaskDeepNavigationOptions = {
  activateProject: (projectId: string) => boolean;
  activeProjectId: string;
  changeTab: (tab: ViewTab) => void;
  navigateToProjectView: (projectId: string, tab?: ViewTab) => unknown;
  openProjectSettings: () => void;
  openTaskInspector: (taskId: string, target?: TaskInspectorFocusTarget) => void;
  scheduleProjectId: string;
  selectOnlyTask: (taskId: string) => void;
};

/** 分析や健全性レポートなど、Gantt以外の画面から該当箇所へ移動する操作を提供します。 */
export function useTaskDeepNavigation({
  activateProject,
  activeProjectId,
  changeTab,
  navigateToProjectView,
  openProjectSettings,
  openTaskInspector,
  scheduleProjectId,
  selectOnlyTask,
}: UseTaskDeepNavigationOptions) {
  /** 別画面からタスクを選択してGanttへ移動します。 */
  function selectTaskFromSecondaryView(
    taskId: string,
    focusTarget?: TaskInspectorFocusTarget,
    projectId?: string,
  ) {
    if (!taskId) {
      return;
    }
    if (projectId && projectId !== scheduleProjectId && !activateProject(projectId)) {
      return;
    }
    selectOnlyTask(taskId);
    void navigateToProjectView(projectId ?? activeProjectId, "Gantt");
    openTaskInspector(taskId, focusTarget);
    // 画面遷移と仮想行の描画が終わるまで、2フレーム待ってからスクロールします。
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document
          .querySelector(`[data-task-id="${taskId}"]`)
          ?.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
    });
  }

  /** 健全性レポートの問題箇所を開きます。 */
  function openHealthIssue(issue: ScheduleHealthIssue) {
    if (issue.taskId) {
      selectTaskFromSecondaryView(issue.taskId, getHealthIssueFocusTarget(issue));
      return;
    }
    if (issue.category === "calendar") {
      changeTab("Calendar");
      return;
    }
    if (issue.category === "load") {
      changeTab("Resource");
      return;
    }
    changeTab("Gantt");
    if (issue.category === "assign") {
      openProjectSettings();
    }
  }

  return { openHealthIssue, selectTaskFromSecondaryView };
}
