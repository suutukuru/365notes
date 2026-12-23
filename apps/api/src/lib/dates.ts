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

export type Span = "week" | "month" | "year";
export const isSpan = (v: unknown): v is Span => v === "week" || v === "month" || v === "year";
/** 作品の日数。1ヶ月・1年は、翌月・翌年の同じ日の前の日まで（その日がない月は月末の前の日まで）。画面の lib/span.ts と合わせる */
export function spanDays(start: string, span: Span): number {
  if (span === "week") return 7;
  const [y, m, d] = start.split("-").map(Number) as [number, number, number];
  const [ny, nm] = span === "year" ? [y + 1, m] : [y, m + 1];
  const end = Math.min(d, new Date(Date.UTC(ny, nm, 0)).getUTCDate());
  return daysBetween(start, new Date(Date.UTC(ny, nm - 1, end)).toISOString().slice(0, 10));
}
/** バックアップから戻すときに受け付ける日数 */
export const isSpanDays = (n: unknown) => typeof n === "number" && (n === 7 || (Number.isInteger(n) && n >= 28 && n <= 31) || n === 365 || n === 366);
