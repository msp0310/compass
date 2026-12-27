const dayMs = 24 * 60 * 60 * 1000;

export function parseDate(value: string): Date {
  return new Date(`${value}T00:00:00`);
}

/**
 * 端末のタイムゾーンでの日付キーを返します。
 * toISOString() はUTCへ変換するため、日本時間の9時より前は前日の日付になります。
 */
export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** 保存済みの日時を、端末のタイムゾーンでの日付キーへ変換します。 */
export function timestampToDateKey(value: string): string {
  const date = new Date(value);
  // 日付だけの値はUTCの0時と解釈されるため変換せず、不正な値も元の表記を残します。
  if (value.length <= 10 || Number.isNaN(date.getTime())) {
    return value.slice(0, 10);
  }
  return toDateKey(date);
}

/** 端末のタイムゾーンでの今日を返します。 */
export function getTodayKey(): string {
  return toDateKey(new Date());
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** 日付キーを指定日数だけ前後へ移動します。 */
export function shiftDateKey(dateKey: string, days: number): string {
  return toDateKey(addDays(parseDate(dateKey), days));
}

export function addMonths(date: Date, months: number): Date {
  const next = new Date(date);
  const targetDay = next.getDate();
  next.setDate(1);
  next.setMonth(next.getMonth() + months);
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(targetDay, lastDay));
  return next;
}

export function diffDays(start: string, end: string): number {
  return Math.round((parseDate(end).getTime() - parseDate(start).getTime()) / dayMs);
}

export function daysInclusive(start: string, end: string): number {
  return diffDays(start, end) + 1;
}

export function startOfWeek(date: Date): Date {
  return addDays(date, date.getDay() === 0 ? -6 : 1 - date.getDay());
}

export function endOfWeek(date: Date): Date {
  return addDays(startOfWeek(date), 6);
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

export function getWeekNumber(date: Date): number {
  const firstDay = new Date(date.getFullYear(), 0, 1);
  const pastDays = Math.floor((date.getTime() - firstDay.getTime()) / dayMs);
  return Math.ceil((pastDays + firstDay.getDay() + 1) / 7);
}

export function formatShortDate(dateKey: string): string {
  const date = parseDate(dateKey);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export function formatDateWithWeekday(dateKey: string): string {
  const date = parseDate(dateKey);
  const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
  return `${date.getMonth() + 1}/${date.getDate()}（${weekdays[date.getDay()]}）`;
}
