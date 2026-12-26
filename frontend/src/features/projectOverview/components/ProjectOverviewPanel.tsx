import type { ToastInput } from "../../../hooks/useToastQueue";
import type { Member, Project } from "../../../types/schedule";
import { useProjectOverview } from "../hooks/useProjectOverview";
import { OverviewBodyPanel } from "./OverviewBodyPanel";
import { ProjectLinksPanel } from "./ProjectLinksPanel";

import * as styles from "./ProjectOverviewPanel.css";

type ProjectOverviewPanelProps = {
  canEditBody: boolean;
  canEditLinks: boolean;
  members: Member[];
  onToast: (input: ToastInput) => void;
  project: Project;
  teamName?: string;
};

/** 案件の背景を共有する概要と、関連資料のリンク集を並べて表示します。 */
export function ProjectOverviewPanel({
  canEditBody,
  canEditLinks,
  members,
  onToast,
  project,
  teamName,
}: ProjectOverviewPanelProps) {
  const controller = useProjectOverview({ onToast, projectId: project.id });

  if (controller.failed) {
    return (
      <div className={styles.loadError} role="alert">
        案件概要を読み込めませんでした。
        <button className="subtle-action" onClick={controller.reload} type="button">
          再読み込み
        </button>
      </div>
    );
  }

  return (
    <div className={styles.layout}>
      <OverviewBodyPanel
        canEdit={canEditBody}
        controller={controller}
        members={members}
        project={project}
        teamName={teamName}
      />
      <ProjectLinksPanel
        canEdit={canEditLinks}
        key={project.id}
        links={controller.overview?.links}
        onDelete={controller.deleteLink}
        onMove={controller.moveLink}
        onSave={controller.saveLink}
      />
    </div>
  );
}
