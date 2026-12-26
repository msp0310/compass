import type { CalendarDefinition, Member, Project, ScheduleTask, Team } from "../../types/schedule";
import type { ScheduleSnapshot } from "../scheduleRepository";

export type ProjectImportData = ScheduleSnapshot & {
  team?: Team;
};

export type TaskCsvImportData = {
  sourceRows: number;
  tasks: ScheduleTask[];
};

export type BrabioXlsxImportData = {
  draft: TaskCsvImportDraft;
  members: Member[];
  projectTitle: string | null;
  warnings: string[];
};

export type TaskCsvColumn =
  | "assignees"
  | "dependencies"
  | "effortHours"
  | "end"
  | "id"
  | "parentId"
  | "progress"
  | "start"
  | "status"
  | "title"
  | "type";

export type TaskCsvImportMapping = Partial<Record<TaskCsvColumn, number>>;

export type TaskCsvImportDraft = {
  headers: string[];
  mapping: TaskCsvImportMapping;
  rows: string[][];
  sourceRows: number;
};

export type TaskCsvImportContext = {
  members: Member[];
};

export type TaskCsvImportValidationContext = {
  calendar: CalendarDefinition;
  members: Member[];
  project: Project;
};

export type ProjectImportValidation = {
  errors: string[];
  warnings: string[];
};

/** プロジェクト取込データがCOMPASSの契約に合わないことを表します。 */
export class ProjectImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectImportError";
  }
}
