import { ArrowTopRightOnSquareIcon, LinkIcon } from "@heroicons/react/24/outline";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import * as styles from "./Sidebar.css";

export type SidebarLinkGroup = {
  label: string;
  links: { id: string; note?: string | null; title: string; url: string }[];
};

type SidebarProjectLinksProps = {
  canEdit: boolean;
  groups?: SidebarLinkGroup[];
  onManage: () => void;
};

const menuWidth = 280;
const menuMargin = 12;

/** どの画面からでも関連資料を開けるよう、案件のリンク一覧をメニューの横に開きます。 */
export function SidebarProjectLinks({ canEdit, groups, onManage }: SidebarProjectLinksProps) {
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLElement>(null);
  const open = position !== null;

  useEffect(() => {
    if (!open) {
      return;
    }
    menuRef.current?.querySelector<HTMLElement>("a, button")?.focus();

    function closeOnOutsideClick(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !menuRef.current?.contains(event.target) &&
        !buttonRef.current?.contains(event.target)
      ) {
        setPosition(null);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        // 一覧を閉じるだけにとどめ、ガントの選択解除などへEscを渡しません。
        event.preventDefault();
        setPosition(null);
        buttonRef.current?.focus();
      }
    }

    function close() {
      setPosition(null);
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  /** メニュー列は内容をはみ出させないため、画面座標で横（狭い画面では下）に開きます。 */
  function toggle() {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (open || !rect) {
      setPosition(null);
      return;
    }
    const fitsBeside = rect.right + menuWidth + menuMargin * 2 <= window.innerWidth;
    const top = fitsBeside ? rect.top : rect.bottom + 4;
    setPosition({
      left: fitsBeside
        ? rect.right + menuMargin
        : Math.max(menuMargin, Math.min(rect.left, window.innerWidth - menuWidth - menuMargin)),
      maxHeight: window.innerHeight - top - menuMargin,
      top,
      width: menuWidth,
    });
  }

  return (
    <div className={styles.projectNavEntry}>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        className={styles.projectNavItem}
        onClick={toggle}
        ref={buttonRef}
        type="button"
      >
        <LinkIcon />
        <span>リンク</span>
      </button>
      {position
        ? createPortal(
            <section
              aria-label="案件リンク"
              className={styles.linkMenu}
              ref={menuRef}
              role="dialog"
              style={position}
            >
              {groups?.map((group) => (
                <div key={group.label}>
                  <strong className={styles.linkMenuLabel}>{group.label}</strong>
                  {group.links.map((link) => (
                    <a
                      className={styles.linkMenuItem}
                      href={link.url}
                      key={link.id}
                      onClick={() => setPosition(null)}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      <span>
                        {link.title}
                        {link.note ? <small>{link.note}</small> : null}
                      </span>
                      <ArrowTopRightOnSquareIcon />
                    </a>
                  ))}
                </div>
              ))}
              {groups?.length === 0 ? (
                <p className={styles.linkMenuEmpty}>リンクはまだ登録されていません。</p>
              ) : null}
              {groups ? null : <p className={styles.linkMenuEmpty}>読み込んでいます。</p>}
              {canEdit ? (
                <button
                  className={styles.linkMenuManage}
                  onClick={() => {
                    setPosition(null);
                    onManage();
                  }}
                  type="button"
                >
                  概要で追加・編集
                </button>
              ) : null}
            </section>,
            document.body,
          )
        : null}
    </div>
  );
}
