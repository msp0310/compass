import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { useState } from "react";

import { MarkdownPreview } from "../../../components/common/MarkdownPreview";
import type { Member, Project } from "../../../types/schedule";
import type { useProjectOverview } from "../hooks/useProjectOverview";
import { buildProjectFacts } from "../model/projectOverview";

import * as styles from "./ProjectOverviewPanel.css";

type OverviewBodyPanelProps = {
  canEdit: boolean;
  controller: ReturnType<typeof useProjectOverview>;
  members: Member[];
  project: Project;
  teamName?: string;
};

/** 登録済みの案件情報と、Markdownで書く案件概要を表示・編集します。 */
export function OverviewBodyPanel({
  canEdit,
  controller,
  members,
  project,
  teamName,
}: OverviewBodyPanelProps) {
  const { draft, overview } = controller;
  const facts = buildProjectFacts(project, members, teamName);

  return (
    <section aria-label="案件概要" className={styles.panel}>
      <header className={styles.header}>
        <h2 className={styles.heading}>案件概要</h2>
        {overview?.updatedAt && !draft ? (
          <span className={styles.meta}>
            {new Date(overview.updatedAt).toLocaleDateString("ja-JP")} {overview.updatedBy}
          </span>
        ) : null}
        {canEdit && overview && !draft ? (
          <button className={styles.textButton} onClick={controller.startEditing} type="button">
            <PencilSquareIcon className={styles.buttonIcon} />
            編集
          </button>
        ) : null}
      </header>
      <dl className={styles.facts}>
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt className={styles.factLabel}>{fact.label}</dt>
            <dd className={styles.factValue}>{fact.value}</dd>
          </div>
        ))}
      </dl>
      {draft ? (
        <OverviewEditor controller={controller} />
      ) : overview?.body ? (
        <div className={styles.markdown}>
          <MarkdownPreview content={overview.body} />
        </div>
      ) : (
        <p className={styles.empty}>
          {overview
            ? canEdit
              ? "目的や対象範囲を書いておくと、新しく参加した人がすぐに案件をつかめます。"
              : "概要はまだ書かれていません。"
            : "読み込んでいます。"}
        </p>
      )}
    </section>
  );
}

function OverviewEditor({ controller }: Pick<OverviewBodyPanelProps, "controller">) {
  const [previewing, setPreviewing] = useState(false);
  const { conflicted, draft, overview, savingBody } = controller;
  if (!draft) {
    return null;
  }
  return (
    <div className={styles.editor}>
      {conflicted && overview ? (
        <div className={styles.conflict} role="alert">
          <strong>{overview.updatedBy}さんが先に更新しました</strong>
          <span>必要な内容を下書きへ取り込んでから、保存してください。下書きは残っています。</span>
          <details>
            <summary>最新の内容を見る</summary>
            <div className={styles.markdown}>
              <MarkdownPreview content={overview.body || "_内容は空です_"} />
            </div>
          </details>
          <button className="subtle-action" onClick={controller.acceptLatestVersion} type="button">
            確認したので、下書きで上書きできるようにする
          </button>
        </div>
      ) : null}
      {previewing ? (
        <div className={`${styles.markdown} ${styles.previewBox}`}>
          <MarkdownPreview content={draft.body} />
        </div>
      ) : (
        <textarea
          aria-label="案件概要の本文"
          autoFocus
          className={styles.textarea}
          maxLength={20_000}
          onChange={(event) => controller.editBody(event.target.value)}
          value={draft.body}
        />
      )}
      <div className={styles.actions}>
        <button
          aria-pressed={previewing}
          className={styles.textButton}
          onClick={() => setPreviewing((current) => !current)}
          type="button"
        >
          {previewing ? "編集に戻る" : "プレビュー"}
        </button>
        <span className={styles.hint}>Markdownで書けます</span>
        <button
          className="subtle-action"
          onClick={() => {
            const unchanged = draft.body === overview?.body;
            if (unchanged || window.confirm("書きかけの内容を破棄しますか？")) {
              controller.stopEditing();
            }
          }}
          type="button"
        >
          キャンセル
        </button>
        <button
          className="primary-button"
          disabled={savingBody || conflicted}
          onClick={controller.saveBody}
          type="button"
        >
          {savingBody ? "保存中" : "概要を保存"}
        </button>
      </div>
    </div>
  );
}
