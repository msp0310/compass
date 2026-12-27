import { ArrowPathIcon } from "@heroicons/react/24/outline";

import * as styles from "./NewerScheduleNotice.css";

type NewerScheduleNoticeProps = {
  isTakingLatest: boolean;
  onTakeLatest: () => void;
};

/** 開いている案件が他の人に保存されたことを伝え、取り込む操作を示します。 */
export function NewerScheduleNotice({ isTakingLatest, onTakeLatest }: NewerScheduleNoticeProps) {
  return (
    <div className={styles.notice} role="status">
      <span>この案件が更新されました。未保存の編集を残したまま取り込めます。</span>
      <button
        className="subtle-action"
        disabled={isTakingLatest}
        onClick={onTakeLatest}
        type="button"
      >
        <ArrowPathIcon />
        取り込む
      </button>
    </div>
  );
}
