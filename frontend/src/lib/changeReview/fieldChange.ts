import type { TaskInspectorFocusTarget } from "../../types/schedule";
import type { TaskFieldChange } from "./types";

export function addChange(
  changes: TaskFieldChange[],
  label: string,
  before: string,
  after: string,
  focusTarget?: TaskInspectorFocusTarget,
) {
  if (before === after) {
    return;
  }
  changes.push({ after, before, focusTarget, label });
}
