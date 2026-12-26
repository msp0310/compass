import { useState } from "react";

import {
  type DependencyCascadePlan,
  planDependencyCascade,
} from "../../../lib/tasks/dependencyCascade";
import type { ScheduleTask } from "../../../types/schedule";
import type { UseTaskActionsOptions } from "./taskActions/types";

type PendingDateCascade = {
  baseTasks: ScheduleTask[];
  editedTasks: ScheduleTask[];
  onCommitted?: () => void;
  plan: DependencyCascadePlan;
};

type UseDateCascadeOptions = Pick<
  UseTaskActionsOptions,
  "calendar" | "calendarAware" | "canEditPlan" | "commitTasks" | "onActivity" | "onToast" | "tasks"
>;

/**
 * 日程変更が後続タスクへ影響するとき、確定前に移動案を提示します。
 * 元の変更と後続の移動を一度に確定し、1回のUndoで両方を戻せるようにします。
 */
export function useDateCascade({
  calendar,
  calendarAware,
  canEditPlan,
  commitTasks,
  onActivity,
  onToast,
  tasks,
}: UseDateCascadeOptions) {
  const [pending, setPending] = useState<PendingDateCascade | null>(null);

  function commitDateChange(
    updater: (current: ScheduleTask[]) => ScheduleTask[],
    onCommitted?: () => void,
  ) {
    const editedTasks = canEditPlan ? updater(tasks) : tasks;
    if (editedTasks === tasks) {
      commitTasks(updater);
      onCommitted?.();
      return;
    }
    const plan = planDependencyCascade({
      after: editedTasks,
      before: tasks,
      calendar,
      calendarAware,
    });
    if (plan.moves.length > 0) {
      setPending({ baseTasks: tasks, editedTasks, onCommitted, plan });
      return;
    }
    commitTasks(updater);
    onCommitted?.();
  }

  /** 確認中に計画が差し替わっていた場合は、古い案で上書きせずに中止します。 */
  function commitPending(select: (value: PendingDateCascade) => ScheduleTask[]) {
    if (!pending) {
      return false;
    }
    setPending(null);
    if (pending.baseTasks !== tasks) {
      onToast({
        detail: "もう一度、日程を変更してください。",
        title: "確認中に計画が更新されました",
        tone: "warning",
      });
      return false;
    }
    commitTasks(() => select(pending));
    pending.onCommitted?.();
    return true;
  }

  function applyAll() {
    if (!pending || !commitPending((value) => value.plan.tasks)) {
      return;
    }
    const { moves } = pending.plan;
    const maxDelay = Math.max(...moves.map((move) => move.delayDays));
    onToast({
      detail: `後続${moves.length}件を最大${maxDelay}日後ろへ移動`,
      title: "後続タスクもずらしました",
      tone: "success",
    });
    onActivity({
      category: "task",
      detail: `${moves[0].causeTitle} の遅れに合わせて、後続${moves.length}件を最大${maxDelay}日後ろへ移動しました。`,
      taskId: moves[0].causeTaskId,
      title: "後続タスクを自動調整しました",
      tone: "info",
    });
  }

  return {
    applyAll,
    applyEditOnly: () => {
      commitPending((value) => value.editedTasks);
    },
    cancel: () => setPending(null),
    commitDateChange,
    pending,
  };
}
