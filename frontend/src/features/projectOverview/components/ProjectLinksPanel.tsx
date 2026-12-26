import {
  ArrowTopRightOnSquareIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { useState } from "react";

import type { ProjectLink, ProjectLinkInput } from "../../../data/projectOverviewRepository";
import { groupProjectLinks, linkCategoryLabels } from "../model/projectOverview";
import { ProjectLinkForm } from "./ProjectLinkForm";

import * as styles from "./ProjectOverviewPanel.css";

type ProjectLinksPanelProps = {
  canEdit: boolean;
  links?: ProjectLink[];
  onDelete: (linkId: string) => void;
  onMove: (linkId: string, direction: -1 | 1) => void;
  onSave: (input: ProjectLinkInput, linkId?: string) => Promise<unknown>;
};

/** 関連資料や環境へのリンクを分類ごとに表示し、案件メンバーが編集できるようにします。 */
export function ProjectLinksPanel({
  canEdit,
  links,
  onDelete,
  onMove,
  onSave,
}: ProjectLinksPanelProps) {
  const [editingId, setEditingId] = useState<"new" | (string & {}) | null>(null);

  return (
    <section aria-label="リンク集" className={styles.panel}>
      <header className={styles.header}>
        <h2 className={styles.heading}>リンク集</h2>
        {canEdit && links && editingId !== "new" ? (
          <button className={styles.textButton} onClick={() => setEditingId("new")} type="button">
            <PlusIcon className={styles.buttonIcon} />
            リンクを追加
          </button>
        ) : null}
      </header>
      {editingId === "new" ? (
        <ProjectLinkForm onClose={() => setEditingId(null)} onSave={onSave} />
      ) : null}
      {links?.length === 0 && editingId !== "new" ? (
        <p className={styles.empty}>設計書、リポジトリ、検証環境などのURLをまとめておけます。</p>
      ) : null}
      {groupProjectLinks(links ?? []).map((group) => (
        <div key={group.category}>
          <h3 className={styles.category}>{linkCategoryLabels[group.category]}</h3>
          <ul className={styles.linkList}>
            {group.links.map((link, index) =>
              editingId === link.id ? (
                <li key={link.id}>
                  <ProjectLinkForm
                    link={link}
                    onClose={() => setEditingId(null)}
                    onSave={(input) => onSave(input, link.id)}
                  />
                </li>
              ) : (
                <li className={styles.linkRow} key={link.id}>
                  <a
                    className={styles.link}
                    href={link.url}
                    rel="noopener noreferrer"
                    target="_blank"
                    title={link.url}
                  >
                    <span className={styles.linkTitle}>
                      {link.title}
                      <ArrowTopRightOnSquareIcon className={styles.externalIcon} />
                    </span>
                    <small className={styles.linkNote}>{link.note || getHost(link.url)}</small>
                  </a>
                  {canEdit ? (
                    <span className={styles.rowActions}>
                      <button
                        aria-label={`${link.title}を上へ`}
                        className={styles.iconButton}
                        disabled={index === 0}
                        onClick={() => onMove(link.id, -1)}
                        type="button"
                      >
                        <ChevronUpIcon />
                      </button>
                      <button
                        aria-label={`${link.title}を下へ`}
                        className={styles.iconButton}
                        disabled={index === group.links.length - 1}
                        onClick={() => onMove(link.id, 1)}
                        type="button"
                      >
                        <ChevronDownIcon />
                      </button>
                      <button
                        aria-label={`${link.title}を編集`}
                        className={styles.iconButton}
                        onClick={() => setEditingId(link.id)}
                        type="button"
                      >
                        <PencilSquareIcon />
                      </button>
                      <button
                        aria-label={`${link.title}を削除`}
                        className={styles.iconButton}
                        onClick={() => {
                          if (window.confirm(`「${link.title}」をリンク集から削除しますか？`)) {
                            onDelete(link.id);
                          }
                        }}
                        type="button"
                      >
                        <TrashIcon />
                      </button>
                    </span>
                  ) : null}
                </li>
              ),
            )}
          </ul>
        </div>
      ))}
    </section>
  );
}

function getHost(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
