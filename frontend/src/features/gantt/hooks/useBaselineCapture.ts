import type { ToastInput } from "../../../hooks/useToastQueue";
import type { ActivityInput } from "../../../types/activity";
import type { ScheduleTask } from "../../../types/schedule";

type UseBaselineCaptureOptions = {
  commitTasks: (updater: (current: ScheduleTask[]) => ScheduleTask[]) => void;
  onActivity: (input: ActivityInput) => void;
  onToast: (input: ToastInput) => void;
  tasks: ScheduleTask[];
};

/** 現在の日程を全タスクの基準計画として保存する操作を返します。 */
export function useBaselineCapture({
  commitTasks,
  onActivity,
  onToast,
  tasks,
}: UseBaselineCaptureOptions) {
  return function captureBaseline() {
    const targetTasks = tasks.filter((task) => task.type !== "summary");
    if (targetTasks.length === 0) {
      onToast({ title: "基準計画を設定できるタスクがありません", tone: "warning" });
      return;
    }
    if (
      !window.confirm(
        "現在の開始日・終了日を基準計画として保存します。既存の基準計画は更新されます。",
      )
    ) {
      return;
    }
    const capturedAt = new Date().toISOString();
    commitTasks((current) =>
      current.map((task) =>
        task.type === "summary"
          ? task
          : {
              ...task,
              baselineCapturedAt: capturedAt,
              baselineEnd: task.end,
              baselineStart: task.start,
            },
      ),
    );
    onActivity({
      category: "task",
      detail: `${targetTasks.length}件の開始日・終了日を基準計画として保存しました。`,
      title: "基準計画を設定しました",
      tone: "success",
    });
    onToast({
      detail: `${targetTasks.length}件のタスクを対象にしました。保存するとAPIへ反映されます。`,
      title: "基準計画を設定しました",
      tone: "success",
    });
  };
}
