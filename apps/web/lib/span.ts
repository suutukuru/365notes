import { addDays, daysInMonth, dayNumber, iso, parts } from "./dates";

/** 作品の長さ。1ヶ月・1年は、翌月・翌年の同じ日の前の日まで（API の spanDays と合わせる） */
export type Span = "week" | "month" | "year";
export const SPANS: { id: Span; label: string; hint: string }[] = [
  { id: "week", label: "7日", hint: "2,000字ほど。はじめての一冊に" },
  { id: "month", label: "1ヶ月", hint: "8,000字ほど。短編くらい" },
  { id: "year", label: "1年", hint: "10万字ほど。文庫本一冊くらい" },
];

export function spanDays(start: string, span: Span): number {
  if (span === "week") return 7;
  const { y, m, d } = parts(start);
  const [ny, nm] = span === "year" ? [y + 1, m] : m === 12 ? [y + 1, 1] : [y, m + 1];
  return dayNumber(start, iso(ny, nm, Math.min(d, daysInMonth(ny, nm)))) - 1;
}
/** その日数が、どの長さにあたるか */
export const spanOf = (days: number): Span => (days <= 7 ? "week" : days <= 31 ? "month" : "year");
export const lastDate = (start: string, span: Span) => addDays(start, spanDays(start, span) - 1);
export const isSpan = (v: unknown): v is Span => SPANS.some((s) => s.id === v);
/** 選べるはじめの日 */
export const START_MIN = "2020-01-01";
export const startMax = (today: string) => `${parts(today).y + 1}-12-31`;
export const startOk = (start: string, today: string) => /^\d{4}-\d\d-\d\d$/.test(start) && start >= START_MIN && start <= startMax(today);
