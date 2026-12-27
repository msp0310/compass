import { CloudArrowUpIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { useState } from "react";

import type { MergeSide, ScheduleConflict } from "../../../lib/scheduleMerge/threeWayMerge";

import * as styles from "./ScheduleConflictDialog.css";

type ScheduleConflictDialogProps = {
  conflicts: ScheduleConflict[];
  onClose: () => void;
  onConfirm: (choices: ReadonlyMap<string, MergeSide>) => void;
};

const sides: { label: string; side: MergeSide }[] = [
  { label: "自分の変更", side: "mine" },
  { label: "最新の内容", side: "latest" },
];

/** 他の人と同じ項目を変更したとき、どちらを残すかを選んでもらうダイアログです。 */
export function ScheduleConflictDialog({
  conflicts,
  onClose,
  onConfirm,
}: ScheduleConflictDialogProps) {
  const [choices, setChoices] = useState<ReadonlyMap<string, MergeSide>>(new Map());
  const remainingCount = conflicts.filter((conflict) => !choices.has(conflict.key)).length;

  return (
    <div className="settings-overlay" role="presentation">
      <aside
        aria-label="同じ項目の変更を確認"
        aria-modal="true"
        className="save-review-sheet"
        role="dialog"
      >
        <div className="panel-heading">
          <div>
            <strong>同じ項目が変更されています（{conflicts.length}件）</strong>
            <span>残すほうを選んでください。ほかの変更は、両方とも残ります。</span>
          </div>
          <button
            aria-label="閉じる"
            autoFocus
            className="close-button"
            onClick={onClose}
            type="button"
          >
            <XMarkIcon />
          </button>
        </div>

        {conflicts.length > 1 ? (
          <div className={styles.bulkActions}>
            {sides.map(({ label, side }) => (
              <button
                className="subtle-action"
                key={side}
                onClick={() =>
                  setChoices(new Map(conflicts.map((conflict) => [conflict.key, side])))
                }
                type="button"
              >
                すべて{label}
              </button>
            ))}
          </div>
        ) : null}

        <div className={styles.list}>
          {conflicts.map((conflict) => (
            <fieldset className={styles.item} key={conflict.key}>
              <legend className={styles.legend}>
                {conflict.itemTitle} / {conflict.label}
              </legend>
              {sides.map(({ label, side }) => (
                <label className={styles.option} key={side}>
                  <input
                    checked={choices.get(conflict.key) === side}
                    name={conflict.key}
                    onChange={() =>
                      setChoices((current) => new Map(current).set(conflict.key, side))
                    }
                    type="radio"
                  />
                  <span className={styles.optionLabel}>{label}</span>
                  <span className={styles.optionValue}>{conflict[side]}</span>
                </label>
              ))}
            </fieldset>
          ))}
        </div>

        <div className={styles.footer}>
          <span>{remainingCount > 0 ? `未選択 ${remainingCount}件` : ""}</span>
          <button className="subtle-action" onClick={onClose} type="button">
            戻る
          </button>
          <button
            className="primary-button"
            disabled={remainingCount > 0}
            onClick={() => onConfirm(choices)}
            type="button"
          >
            <CloudArrowUpIcon />
            この内容で保存
          </button>
        </div>
      </aside>
    </div>
  );
}
