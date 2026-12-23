import type { Direction, Visibility } from "./config";
import { canKeep, markKept, recall, remember } from "./offline";
import type { BlankLines, Rules } from "./typeset";

/** 控えがあるとき、電波の悪いところで待つ上限 */
const SLOW_MS = 5000;
/** 読むだけの通信を待つ上限。返事のない通信を、いつまでも待たない */
const GIVE_UP_MS = 15000;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public body: any,
  ) {
    super(code);
  }
}

/** API を呼ぶ。自分の作品を読むときに通信できなければ、この端末の控えから返す（isKept で見分けられる） */
export async function api<T = any>(method: string, path: string, body?: unknown, init?: RequestInit): Promise<T> {
  if (method !== "GET" || !canKeep(path)) {
    const data = await call<T>(method, path, body, init);
    await remember(method, path, data);
    return data;
  }
  const net = call<T>(method, path, body, init);
  // 控えに頼るのは、つながらないときとサーバが倒れているときだけ（401・404 などは、そのまま伝える）
  const down = (e: unknown) => !(e instanceof ApiError) || e.status >= 500;
  const slow = new Promise<"slow">((r) => setTimeout(() => r("slow"), SLOW_MS));
  try {
    const first = await Promise.race([net, slow]);
    if (first === "slow") {
      const kept = await recall<T>(path);
      if (kept !== undefined) {
        net.catch(() => {});
        return markKept(kept);
      }
    }
    const data = await net;
    await remember(method, path, data);
    return data;
  } catch (e) {
    const kept = down(e) ? await recall<T>(path) : undefined;
    if (kept !== undefined) return markKept(kept);
    throw e;
  }
}

async function call<T>(method: string, path: string, body?: unknown, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    ...(method === "GET" && typeof AbortSignal.timeout === "function" ? { signal: AbortSignal.timeout(GIVE_UP_MS) } : {}),
    ...init,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error ?? "error", data);
  return data as T;
}

export interface Profile {
  handle: string;
  display_name: string;
  bio: string;
  timezone: string;
  default_direction: Direction;
}

/** 頁の頭に刷るもの：第N日／第N日と日付／日付／なし */
export type Heading = "day" | "day_date" | "date" | "none";

export interface OwnWork {
  /** 運営が公開を止めている */
  suspended: number;
  id: string;
  title: string;
  synopsis: string;
  start_date: string;
  days: number;
  /** 日付と結びついているか（1＝第N日は暦の一日 / 0＝第N回。日付とは関係ない） */
  dated: number;
  /** 書き終えた時刻。null は書いている途中 */
  finished_at: string | null;
  /** いちばん後ろの、書いた回と公開した回 */
  last: number;
  released_last: number;
  writing_direction: Direction;
  visibility: Visibility;
  /** 頁の頭・改行で段落（一字下げ）にするか・空行の扱い */
  heading: Heading;
  indent: 0 | 1;
  blank_lines: BlankLines;
  /** 書いた日数・字数・出した日数・楽しみにしている人の数 */
  written: number;
  chars: number;
  released: number;
  cheers: number;
}

export interface OwnPart {
  day: number;
  content: string;
  char_count: number;
  revision: number;
  /** 読者に出してあるか／出したあとに書き直しているか */
  released: boolean;
  changed: boolean;
  /** null は作品の決まりどおり */
  heading: Heading | null;
  updated_at: string;
}

export interface PublicWork {
  id: string;
  title: string;
  synopsis: string;
  days: number;
  dated: number;
  /** 書き終えた作品 */
  finished: number;
  writing_direction: Direction;
  indent: 0 | 1;
  blank_lines: BlankLines;
  released: number;
  chars: number;
  last_day: number;
  cheers: number;
  /** 退会した書き手なら handle は null */
  author: { handle: string | null; display_name: string };
}

export const rulesOf = (w: { indent: 0 | 1; blank_lines: BlankLines }): Rules => ({ indent: !!w.indent, blankLines: w.blank_lines });

export interface TocPart {
  day: number;
  char_count: number;
  opening: string;
  /** 書き手が文の中に置いた見出しと、その文字の位置 */
  headings: { text: string; at: number }[];
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Tokyo";
  } catch {
    return "Asia/Tokyo";
  }
}
