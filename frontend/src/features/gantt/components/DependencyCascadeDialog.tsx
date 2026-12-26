import {
  ArrowRightIcon,
  ExclamationTriangleIcon,
  FlagIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

import { formatShortDate } from "../../../lib/schedule/dates";
import type { CascadeMove, DependencyCascadePlan } from "../../../lib/tasks/dependencyCascade";

import * as styles from "./DependencyCascadeDialog.css";

type DependencyCascadeDialogProps = {
  onApply: () => void;
  onCancel: () => void;
  onKeepSuccessors: () => void;
  plan: DependencyCascadePlan;
  projectEnd: string;
};

/** 日程変更が後続タスクへ与える影響を示し、まとめて動かすかを確認します。 */
export function DependencyCascadeDialog({
  onApply,
  onCancel,
  onKeepSuccessors,
  plan,
  projectEnd,
}: DependencyCascadeDialogProps) {
  const { held, moves } = plan;
  const milestoneCount = moves.filter((move) => move.type === "milestone").length;
  const overrunCount = moves.filter(
    (move) => move.after.end > projectEnd && move.before.end <= projectEnd,
  ).length;

  return (
    <div className="settings-overlay" role="presentation">
      <aside
        aria-label="後続タスクへの影響"
        aria-modal="true"
        className="save-review-sheet"
        role="dialog"
      >
        <div className="panel-heading">
          <div>
            <strong>後続{moves.length}件に影響します</strong>
            <span>前提タスクの遅れに合わせて、次のように動かせます。</span>
          </div>
          <button aria-label="閉じる" className="close-button" onClick={onCancel} type="button">
            <XMarkIcon />
          </button>
        </div>

        {milestoneCount > 0 || overrunCount > 0 ? (
          <div className={styles.warning} role="status">
            <ExclamationTriangleIcon className={styles.warningIcon} />
            <span>
              {[
                milestoneCount > 0 ? `マイルストーン${milestoneCount}件が遅れます` : null,
                overrunCount > 0
                  ? `${overrunCount}件が案件の終了日（${formatShortDate(projectEnd)}）を超えます`
                  : null,
              ]
                .filter(Boolean)
                .join("。")}
              。
            </span>
          </div>
        ) : null}

        <ul aria-label="移動する後続タスク" className={styles.list}>
          {moves.map((move) => (
            <CascadeMoveRow key={move.taskId} move={move} />
          ))}
        </ul>

        {held.length > 0 ? (
          <section aria-label="動かさないタスク" className={styles.held}>
            <strong>実績があるため動かさないタスク</strong>
            <ul className={styles.heldList}>
              {held.map((item) => (
                <li key={item.taskId}>
                  {item.title}（{item.reason === "done" ? "完了" : "着手済み"}）
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className={styles.actions}>
          <button className="subtle-action" onClick={onCancel} type="button">
            キャンセル
          </button>
          <button className="subtle-action" onClick={onKeepSuccessors} type="button">
            後続は動かさない
          </button>
          {/* 確認後にEnterだけで進められるよう、推奨操作へフォーカスします。 */}
          <button autoFocus className="primary-button" onClick={onApply} type="button">
            後続もずらす
          </button>
        </div>
      </aside>
    </div>
  );
}

function CascadeMoveRow({ move }: { move: CascadeMove }) {
  return (
    <li className={styles.row}>
      <div className={styles.taskCopy}>
        <strong className={styles.title} title={move.title}>
          {move.type === "milestone" ? (
            <FlagIcon aria-label="マイルストーン" className={styles.milestoneIcon} />
          ) : null}
          {move.title}
        </strong>
        <small className={styles.cause}>前提: {move.causeTitle}</small>
      </div>
      <span className={styles.dates}>
        {formatRange(move.before)}
        <ArrowRightIcon aria-label="から" className={styles.arrow} />
        <b>{formatRange(move.after)}</b>
      </span>
      <em className={styles.delay}>+{move.delayDays}日</em>
    </li>
  );
}

function formatRange({ end, start }: CascadeMove["after"]) {
  return start === end
    ? formatShortDate(start)
    : `${formatShortDate(start)}〜${formatShortDate(end)}`;
}
