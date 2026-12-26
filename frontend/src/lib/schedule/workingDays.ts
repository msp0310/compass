import type { CalendarDefinition, Member } from "../../types/schedule";
import { addDays, daysInclusive, parseDate, toDateKey } from "./dates";

export function isWorkingDay(
  date: Date,
  calendar: CalendarDefinition,
  includeCalendar = true,
): boolean {
  if (!includeCalendar) {
    return true;
  }
  const key = toDateKey(date);
  const isHoliday = calendar.holidays.some((item) => item.date === key);
  return calendar.workWeek.includes(date.getDay()) && !isHoliday;
}

export function addWorkingDays(
  start: string,
  workingDays: number,
  calendar: CalendarDefinition,
  includeCalendar = true,
): string {
  if (!includeCalendar) {
    return toDateKey(addDays(parseDate(start), Math.max(workingDays, 1) - 1));
  }

  let date = parseDate(start);
  let counted = 0;
  const requiredDays = Math.max(workingDays, 1);

  while (counted < requiredDays) {
    if (isWorkingDay(date, calendar, includeCalendar)) {
      counted += 1;
    }
    if (counted >= requiredDays) {
      break;
    }
    date = addDays(date, 1);
  }

  return toDateKey(date);
}

export function extendEndForWorkingDays(
  start: string,
  workingDays: number,
  calendar: CalendarDefinition,
  includeCalendar = true,
): string {
  return addWorkingDays(start, workingDays, calendar, includeCalendar);
}

export function getWorkingDays(
  start: string,
  end: string,
  calendar: CalendarDefinition,
  includeCalendar = true,
): number {
  if (end < start) {
    return 0;
  }
  const first = parseDate(start);
  const total = daysInclusive(start, end);
  return Array.from({ length: total }, (_, index) => addDays(first, index)).filter((date) =>
    isWorkingDay(date, calendar, includeCalendar),
  ).length;
}

function getMemberUnavailableDates(member: Pick<Member, "availabilityOverrides">) {
  return new Set(
    (member.availabilityOverrides ?? [])
      .filter((override) => override.type === "unavailable")
      .map((override) => override.date),
  );
}

export function getMemberAvailableWorkingDays(
  start: string,
  end: string,
  calendar: CalendarDefinition,
  member: Pick<Member, "availabilityOverrides">,
  includeCalendar = true,
): number {
  if (end < start) {
    return 0;
  }
  const unavailableDates = getMemberUnavailableDates(member);
  const first = parseDate(start);
  const total = daysInclusive(start, end);
  return Array.from({ length: total }, (_, index) => addDays(first, index)).filter((date) => {
    const key = toDateKey(date);
    return isWorkingDay(date, calendar, includeCalendar) && !unavailableDates.has(key);
  }).length;
}

export function getMemberUnavailableWorkingDays(
  start: string,
  end: string,
  calendar: CalendarDefinition,
  member: Pick<Member, "availabilityOverrides">,
  includeCalendar = true,
): number {
  const calendarWorkingDays = getWorkingDays(start, end, calendar, includeCalendar);
  const memberWorkingDays = getMemberAvailableWorkingDays(
    start,
    end,
    calendar,
    member,
    includeCalendar,
  );
  return Math.max(calendarWorkingDays - memberWorkingDays, 0);
}

export function getWorkingDaySpan(
  start: string,
  end: string,
  calendar: CalendarDefinition,
  includeCalendar = true,
): number {
  return Math.max(getWorkingDays(start, end, calendar, includeCalendar), 1);
}
