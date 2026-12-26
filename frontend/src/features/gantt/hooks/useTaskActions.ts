import { createTaskEditActions } from "./taskActions/taskEditActions";
import { createTaskHierarchyActions } from "./taskActions/taskHierarchyActions";
import { createTaskScheduleActions } from "./taskActions/taskScheduleActions";
import { createTaskStructureActions } from "./taskActions/taskStructureActions";
import type { TaskActionContext, UseTaskActionsOptions } from "./taskActions/types";
import { useDateCascade } from "./useDateCascade";

/**
 * Ganttのタスク変更操作をまとめます。
 * 操作の実装は種類ごとに分け、ここでは選択状態の共有と合成だけを行います。
 */
export function useTaskActions(options: UseTaskActionsOptions) {
  const { selectedTaskId, selectedTaskIds, tasks } = options;

  function getSelectedTaskIdList(taskIdOverride?: string | null) {
    if (taskIdOverride) {
      return [taskIdOverride];
    }
    const ids =
      selectedTaskIds.size > 0 ? selectedTaskIds : new Set(selectedTaskId ? [selectedTaskId] : []);
    return tasks.filter((task) => ids.has(task.id)).map((task) => task.id);
  }

  const { commitDateChange, ...dateCascade } = useDateCascade(options);
  const context: TaskActionContext = { ...options, commitDateChange, getSelectedTaskIdList };
  return {
    ...createTaskEditActions(context),
    ...createTaskStructureActions(context),
    ...createTaskScheduleActions(context),
    ...createTaskHierarchyActions(context),
    dateCascade,
    getSelectedTaskIdList,
  };
}
