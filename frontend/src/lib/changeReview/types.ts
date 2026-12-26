import type { TaskInspectorFocusTarget } from "../../types/schedule";

type TaskChangeKind = "added" | "removed" | "updated";

export type TaskFieldChange = {
  after: string;
  before: string;
  focusTarget?: TaskInspectorFocusTarget;
  label: string;
};

export type TaskChangeRow = {
  assigneeLabel: string;
  changeCount: number;
  fields: TaskFieldChange[];
  id: string;
  kind: TaskChangeKind;
  projectId?: string;
  projectLabel?: string;
  taskId: string;
  title: string;
};

export type TaskChangeReview = {
  addedCount: number;
  fieldChangeCount: number;
  removedCount: number;
  rows: TaskChangeRow[];
  totalCount: number;
  updatedCount: number;
};

type ConfigChangeCategory = "calendar" | "member" | "project" | "team";

export type ConfigChangeRow = {
  category: ConfigChangeCategory;
  detail: string;
  fields: TaskFieldChange[];
  id: string;
  projectId?: string;
  projectLabel?: string;
  title: string;
};

export type ConfigChangeReview = {
  calendarCount: number;
  fieldChangeCount: number;
  memberCount: number;
  projectCount: number;
  rows: ConfigChangeRow[];
  teamCount: number;
  totalCount: number;
};
