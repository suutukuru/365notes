const KANJI = ["〇", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
const WEEK = ["日", "月", "火", "水", "木", "金", "土"];

export function todayIn(tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

export function parts(date: string) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { y, m, d, wd };
}

/** 一〇、二十一 のような漢数字（月日向け：1〜31） */
export function kanjiNumber(n: number): string {
  if (n < 10) return KANJI[n]!;
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return (tens === 1 ? "" : KANJI[tens]!) + "十" + (ones ? KANJI[ones]! : "");
}

/** 年は 二〇二六 のように一字ずつ */
export function kanjiYear(y: number): string {
  return String(y)
    .split("")
    .map((c) => KANJI[Number(c)]!)
    .join("");
}

export function weekday(date: string): string {
  return WEEK[parts(date).wd]!;
}

/** 十二月二十一日 */
export function kanjiMonthDay(date: string): string {
  const { m, d } = parts(date);
  return `${kanjiNumber(m)}月${kanjiNumber(d)}日`;
}

/** 12月21日 */
export function monthDay(date: string): string {
  const { m, d } = parts(date);
  return `${m}月${d}日`;
}

export function fullDate(date: string, vertical = false): string {
  const { y } = parts(date);
  return vertical
    ? `${kanjiYear(y)}年${kanjiMonthDay(date)}（${weekday(date)}）`
    : `${y}年${monthDay(date)}（${weekday(date)}）`;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function isValidDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

export const MONTH_NAMES = ["睦月", "如月", "弥生", "卯月", "皐月", "水無月", "文月", "葉月", "長月", "神無月", "霜月", "師走"];
export const WEEK_LABELS = WEEK;

export const addDays = (date: string, n: number) => {
  const { y, m, d } = parts(date);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
/** 元日を 1 とした日数 */
export const dayOfYear = (date: string) => {
  const { y, m, d } = parts(date);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1;
};
export const daysOfYear = (y: number) => (Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1)) / 86400000;
