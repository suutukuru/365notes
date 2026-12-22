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

/** 二十一、三百五十六 のような漢数字（1〜999） */
export function kanjiNumber(n: number): string {
  if (n >= 100) {
    const h = Math.floor(n / 100);
    return (h === 1 ? "" : KANJI[h]!) + "百" + (n % 100 ? kanjiNumber(n % 100) : "");
  }
  if (n < 10) return KANJI[n]!;
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return (tens === 1 ? "" : KANJI[tens]!) + "十" + (ones ? KANJI[ones]! : "");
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

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export const WEEK_LABELS = WEEK;

export const addDays = (date: string, n: number) => {
  const { y, m, d } = parts(date);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
/** 第N日：start を第1日としたときの、date の日番号（始まる前は 0 以下） */
export const dayNumber = (start: string, date: string) =>
  Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1;

/** 一回ぶんの呼び方：日付と結びついた作品は「日」、そうでなければ「回」 */
export const unitOf = (w: { dated: number }) => (w.dated ? "日" : "回");
/** 第十二日・第十二回 */
export const dayLabel = (day: number, w: { dated: number }) => `第${kanjiNumber(day)}${unitOf(w)}`;
