import { CONFIG } from "../config";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 'YYYY-MM-DD' として妥当な暦日か */
export function isValidDate(s: string): boolean {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y < CONFIG.minYear || y > CONFIG.maxYear) return false;
  if (mo < 1 || mo > 12 || d < 1) return false;
  const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return d <= dim;
}

export function yearOf(date: string): number {
  return Number(date.slice(0, 4));
}

export function isValidYear(y: number): boolean {
  return Number.isInteger(y) && y >= CONFIG.minYear && y <= CONFIG.maxYear;
}

export function isValidTimeZone(tz: string): boolean {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** 指定タイムゾーンでの日付 'YYYY-MM-DD' */
export function localDate(at: Date, tz: string): string {
  // en-CA は YYYY-MM-DD 形式で返す
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}
