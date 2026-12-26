import { ArrowTopRightOnSquareIcon, LinkIcon, PlusIcon } from "@heroicons/react/24/outline";

import * as styles from "./Sidebar.css";

export type SidebarProjectLink = {
  id: string;
  note?: string | null;
  title: string;
  url: string;
};

type SidebarProjectLinksProps = {
  canEdit: boolean;
  links?: SidebarProjectLink[];
  onOpenAll: () => void;
};

/** メニューが長くなりすぎないよう、直接並べる件数を抑えます。 */
const visibleLinkCount = 5;

/** どの画面からでも関連資料を開けるよう、案件のリンクをメニューに並べます。 */
export function SidebarProjectLinks({ canEdit, links, onOpenAll }: SidebarProjectLinksProps) {
  if (!links || (links.length === 0 && !canEdit)) {
    return null;
  }
  const hiddenCount = links.length - visibleLinkCount;
  return (
    <nav aria-label="案件リンク" className={styles.projectLinks}>
      <div className={styles.projectNavGroup}>
        <span>リンク</span>
        {links.slice(0, visibleLinkCount).map((link) => (
          <a
            className={styles.projectNavItem}
            href={link.url}
            key={link.id}
            rel="noopener noreferrer"
            target="_blank"
            title={[link.title, link.note].filter(Boolean).join("\n")}
          >
            <ArrowTopRightOnSquareIcon />
            <span>{link.title}</span>
          </a>
        ))}
        {hiddenCount > 0 || links.length === 0 ? (
          <button className={styles.projectNavItem} onClick={onOpenAll} type="button">
            {links.length === 0 ? <PlusIcon /> : <LinkIcon />}
            <span>{links.length === 0 ? "リンクを追加" : `ほか${hiddenCount}件`}</span>
          </button>
        ) : null}
      </div>
    </nav>
  );
}
