import type { Dispatch, SetStateAction } from "react";

import type { TaskPasteMode } from "../../../../lib/tasks/taskClipboard";
import type {
  ActivityCategory,
  ActivityTone,
  CalendarDefinition,
  Member,
  ScheduleTask,
} from "../../../../types/schedule";
import type { TaskClipboard } from "../../types/ganttState";

type CollapsedIdUpdate = Set<string> | ((current: Set<string>) => Set<string>);

type ActivityCallback = (input: {
  category: ActivityCategory;
  detail: string;
  taskId?: string;
  title: string;
  tone?: ActivityTone;
}) => void;

type ToastCallback = (input: {
  detail?: string;
  title: string;
  tone?: "info" | "success" | "warning";
}) => void;

export type UseTaskActionsOptions = {
  canComment: boolean;
  canEditPlan: boolean;
  canEnterActual: boolean;
  calendar: CalendarDefinition;
  calendarAware: boolean;
  clearTaskSelection: () => void;
  commitTasks: (updater: (current: ScheduleTask[]) => ScheduleTask[]) => void;
  onActivity: ActivityCallback;
  onUpdateComment: (taskId: string, patch: Pick<ScheduleTask, "comments">) => void;
  onUpdateActual: (taskId: string, patch: Partial<ScheduleTask>) => void;
  onToast: ToastCallback;
  projectMembers: Member[];
  projectRangeStart: string;
  scheduleMembers: Member[];
  selectedTaskId: string | null;
  selectedTaskIds: Set<string>;
  selectAndFocusTaskTitle: (taskId: string) => void;
  selectOnlyTask: (taskId: string) => void;
  setCollapsedIds: (update: CollapsedIdUpdate) => void;
  setShowCreateSheet: Dispatch<SetStateAction<boolean>>;
  setTaskClipboard: Dispatch<SetStateAction<TaskClipboard | null>>;
  taskClipboard: TaskClipboard | null;
  taskClipboardRef: { current: TaskClipboard | null };
  taskPasteMode: TaskPasteMode;
  tasks: ScheduleTask[];
  visibleRows: Pick<ScheduleTask, "id" | "title" | "type">[];
};

/** 各操作群が共有する入力と、現在の選択行を取得する関数です。 */
export type TaskActionContext = UseTaskActionsOptions & {
  /** 日程変更を確定します。後続へ影響する場合は確認を挟み、確定後に`onCommitted`を呼びます。 */
  commitDateChange: (
    updater: (current: ScheduleTask[]) => ScheduleTask[],
    onCommitted?: () => void,
  ) => void;
  getSelectedTaskIdList: (taskIdOverride?: string | null) => string[];
};
