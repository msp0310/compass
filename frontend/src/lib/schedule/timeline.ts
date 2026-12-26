import type {
  CalendarDefinition,
  GanttTimeUnit,
  ScheduleTask,
  TimelineColumn,
  TimelineDay,
} from "../../types/schedule";
import {
  addDays,
  addMonths,
  daysInclusive,
  diffDays,
  endOfMonth,
  endOfWeek,
  formatShortDate,
  getWeekNumber,
  parseDate,
  startOfMonth,
  startOfWeek,
  toDateKey,
} from "./dates";
import { isWorkingDay } from "./workingDays";

export function getDateDeltaForTimeUnit(
  dateKey: string,
  unit: GanttTimeUnit,
  deltaUnits: number,
): number {
  if (deltaUnits === 0) {
    return 0;
  }
  const date = parseDate(dateKey);
  const next =
    unit === "month"
      ? addMonths(date, deltaUnits)
      : addDays(date, deltaUnits * (unit === "week" ? 7 : 1));
  return diffDays(dateKey, toDateKey(next));
}

export function buildTimeline(
  start: string,
  end: string,
  calendar: CalendarDefinition,
  includeNonWorking = true,
  unit: GanttTimeUnit = "day",
): TimelineDay[] {
  if (unit === "day") {
    const first = parseDate(start);
    const total = daysInclusive(start, end);
    return Array.from({ length: total }, (_, index) => {
      const date = addDays(first, index);
      return buildTimelineSlot(date, date, index, calendar, includeNonWorking);
    });
  }

  const slots: TimelineDay[] = [];
  const rangeEnd = parseDate(end);
  let cursor = unit === "week" ? startOfWeek(parseDate(start)) : startOfMonth(parseDate(start));
  let index = 0;
  while (cursor <= rangeEnd) {
    const slotEnd = unit === "week" ? endOfWeek(cursor) : endOfMonth(cursor);
    slots.push(buildTimelineSlot(cursor, slotEnd, index, calendar, includeNonWorking, unit));
    cursor = unit === "week" ? addDays(cursor, 7) : startOfMonth(addMonths(cursor, 1));
    index += 1;
  }
  return slots;
}

function buildTimelineSlot(
  date: Date,
  endDate: Date,
  index: number,
  calendar: CalendarDefinition,
  includeNonWorking: boolean,
  unit: GanttTimeUnit = "day",
): TimelineDay {
  const key = toDateKey(date);
  const endKey = toDateKey(endDate);
  const holiday = calendar.holidays.find((item) => item.date === key);
  const isWeekend = !calendar.workWeek.includes(date.getDay());
  return {
    key,
    start: key,
    end: endKey,
    date,
    index,
    spanDays: daysInclusive(key, endKey),
    label: getTimelineSlotLabel(date, unit),
    subLabel: unit === "day" ? undefined : formatShortDate(key),
    day: date.getDate(),
    weekday: date.getDay(),
    month: date.getMonth() + 1,
    isWeekend,
    holiday,
    isNonWorking:
      unit === "day" && includeNonWorking && !isWorkingDay(date, calendar, includeNonWorking),
  };
}

function getTimelineSlotLabel(date: Date, unit: GanttTimeUnit): string {
  if (unit === "month") {
    return `${date.getMonth() + 1}月`;
  }
  if (unit === "week") {
    return `W${getWeekNumber(date)}`;
  }
  return String(date.getDate());
}

export function buildWeekColumns(days: TimelineDay[]): TimelineColumn[] {
  const columns: TimelineColumn[] = [];
  let current: TimelineColumn | null = null;

  days.forEach((day) => {
    const monday = addDays(day.date, day.weekday === 0 ? -6 : 1 - day.weekday);
    const weekKey = toDateKey(monday);
    if (!current || current.key !== weekKey) {
      current = {
        key: weekKey,
        label: `W${getWeekNumber(day.date)} ${day.month}/${day.day}`,
        startIndex: day.index,
        span: 0,
        start: day.key,
      };
      columns.push(current);
    }
    current.span += 1;
  });

  return columns;
}

function buildMonthColumns(days: TimelineDay[]): TimelineColumn[] {
  const columns: TimelineColumn[] = [];
  let current: TimelineColumn | null = null;

  days.forEach((day) => {
    const monthKey = `${day.date.getFullYear()}-${day.month}`;
    if (!current || current.key !== monthKey) {
      current = {
        key: monthKey,
        label: `${day.date.getFullYear()}年${day.month}月`,
        startIndex: day.index,
        span: 0,
      };
      columns.push(current);
    }
    current.span += 1;
  });

  return columns;
}

function buildYearColumns(days: TimelineDay[]): TimelineColumn[] {
  const columns: TimelineColumn[] = [];
  let current: TimelineColumn | null = null;

  days.forEach((day) => {
    const yearKey = String(day.date.getFullYear());
    if (!current || current.key !== yearKey) {
      current = {
        key: yearKey,
        label: `${day.date.getFullYear()}年`,
        startIndex: day.index,
        span: 0,
      };
      columns.push(current);
    }
    current.span += 1;
  });

  return columns;
}

function buildUnitColumns(days: TimelineDay[]): TimelineColumn[] {
  return days.map((day) => ({
    key: day.key,
    label: day.label,
    startIndex: day.index,
    span: 1,
    start: day.start,
  }));
}

export function buildGanttHeaderColumns(
  days: TimelineDay[],
  unit: GanttTimeUnit,
): { primary: TimelineColumn[]; secondary: TimelineColumn[] } {
  if (unit === "month") {
    return {
      primary: buildYearColumns(days),
      secondary: buildUnitColumns(days),
    };
  }
  if (unit === "week") {
    return {
      primary: buildMonthColumns(days),
      secondary: buildUnitColumns(days),
    };
  }
  return {
    primary: buildMonthColumns(days),
    secondary: buildUnitColumns(days),
  };
}

export function getTimelineSlotIndex(dateKey: string, timeline: TimelineDay[]): number {
  if (timeline.length === 0) {
    return 0;
  }
  const slotIndex = timeline.findIndex((day) => dateKey >= day.start && dateKey <= day.end);
  if (slotIndex !== -1) {
    return slotIndex;
  }
  if (dateKey < timeline[0].start) {
    return 0;
  }
  return timeline.length - 1;
}

export function getTaskTimelineSpan(
  task: ScheduleTask,
  timeline: TimelineDay[],
): { offset: number; duration: number } {
  if (timeline.length === 0) {
    return { offset: 0, duration: 1 };
  }
  const offset = getTimelineSlotIndex(task.start, timeline);
  const end = getTimelineSlotIndex(task.end, timeline);
  return {
    offset,
    duration: Math.max(end - offset + 1, 1),
  };
}
