export function yearOf(date: string): number {
  return Number(date.slice(0, 4));
}

/** a から b まで何日あるか（同じ日なら 0） */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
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
