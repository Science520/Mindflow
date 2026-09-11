const SHANGHAI_TIME_ZONE = "Asia/Shanghai";

export function localDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SHANGHAI_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function localClock(date = new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: SHANGHAI_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function minutesFromClock(value: string | null | undefined) {
  if (!value) return null;
  const match = value.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function parseDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

function utcDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function weekStartDateKey(value = localDateKey()) {
  const date = parseDateKey(value);
  if (!date) throw new Error("日期格式需要是 YYYY-MM-DD");
  const mondayOffset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - mondayOffset);
  return utcDateKey(date);
}

export function weekDateKeys(value = localDateKey()) {
  const monday = parseDateKey(weekStartDateKey(value));
  if (!monday) return [];
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setUTCDate(date.getUTCDate() + index);
    return utcDateKey(date);
  });
}
