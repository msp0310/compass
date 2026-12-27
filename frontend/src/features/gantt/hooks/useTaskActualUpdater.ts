import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { isVersionConflict } from "../../../data/apiClient";
import { apiScheduleRepository } from "../../../data/apiScheduleRepository";
import type { ScheduleSnapshot } from "../../../data/scheduleRepository";
import { isSameValue } from "../../../lib/scheduleMerge/threeWayMerge";
import type { ScheduleTask } from "../../../types/schedule";
import { projectQueryKeys } from "../../projects/api/projectQueries";

type UseTaskActualUpdaterOptions = {
  onSaved: (latest: ScheduleSnapshot) => void;
  onToast: (input: {
    detail?: string;
    title: string;
    tone?: "info" | "success" | "warning";
  }) => void;
  schedule: ScheduleSnapshot;
  tasks: ScheduleTask[];
};

type TaskActual = Pick<ScheduleTask, "actualEnd" | "actualStart" | "progress" | "status">;

/** 担当タスクの実績更新をAPIへ送り、最新案件スナップショットへ置き換えます。 */
export function useTaskActualUpdater({
  onSaved,
  onToast,
  schedule,
  tasks,
}: UseTaskActualUpdaterOptions) {
  const queryClient = useQueryClient();
  const { mutate: updateActual } = useMutation({
    mutationFn: ({ actual, taskId }: { actual: TaskActual; taskId: string }) =>
      saveTaskActual(schedule, taskId, actual),
    onError: (error: unknown) =>
      onToast({
        detail:
          error instanceof TaskActualConflictError
            ? error.message
            : "通信状態を確認して、もう一度お試しください。",
        title: "タスク実績の保存に失敗しました",
        tone: "warning",
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData<ScheduleSnapshot>(
        projectQueryKeys.schedule(saved.project.id),
        (current) => ({
          ...saved,
          attachments: current?.attachments,
          changeLogs: current?.changeLogs,
        }),
      );
      void queryClient.invalidateQueries({ queryKey: projectQueryKeys.workspaceSummary });
      onSaved({
        ...saved,
        attachments: schedule.attachments,
        changeLogs: schedule.changeLogs,
      });
      onToast({ title: "タスク実績を保存しました", tone: "success" });
    },
  });

  return useCallback(
    (taskId: string, patch: Partial<ScheduleTask>) => {
      const currentTask = tasks.find((task) => task.id === taskId);
      if (!currentTask) {
        return;
      }

      updateActual({
        actual: {
          actualEnd: patch.actualEnd ?? currentTask.actualEnd,
          actualStart: patch.actualStart ?? currentTask.actualStart,
          progress: patch.progress ?? currentTask.progress,
          status: patch.status ?? currentTask.status,
        },
        taskId,
      });
    },
    [tasks, updateActual],
  );
}

/** 同じタスクの実績が、画面を開いた後に更新されていたことを表します。 */
class TaskActualConflictError extends Error {
  override readonly name = "TaskActualConflictError";
}

function pickActual(task: TaskActual | undefined): TaskActual | null {
  return task
    ? {
        actualEnd: task.actualEnd,
        actualStart: task.actualStart,
        progress: task.progress,
        status: task.status,
      }
    : null;
}

/** 別のタスクの更新で版が進んだだけなら、最新の版番号で送り直します。 */
async function saveTaskActual(schedule: ScheduleSnapshot, taskId: string, actual: TaskActual) {
  const { id, version } = schedule.project;
  try {
    return await apiScheduleRepository.updateTaskActual(id, taskId, actual, version);
  } catch (error) {
    if (!isVersionConflict(error)) {
      throw error;
    }
    const latest = await apiScheduleRepository.getProjectSchedule(id);
    const findActual = (tasks: ScheduleTask[]) =>
      pickActual(tasks.find((task) => task.id === taskId));
    if (!isSameValue(findActual(latest.tasks), findActual(schedule.tasks))) {
      throw new TaskActualConflictError(
        "このタスクの実績が先に更新されています。最新の内容を取り込んでから入力してください。",
      );
    }
    return apiScheduleRepository.updateTaskActual(id, taskId, actual, latest.project.version);
  }
}
