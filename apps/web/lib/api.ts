import type { Direction, Visibility } from "./config";
import { answerNew, dropNewWork, getNewWork, listNewWorks, prepareWork, withLocal, type NewWork, type NewWorkBody } from "./newWorks";
import { canKeep, isWhole, keepNew, markKept, recall, remember } from "./offline";
import type { BlankLines, Rules } from "./typeset";

/** 控えがあるとき、電波の悪いところで待つ上限 */
const SLOW_MS = 2500;
/** いちど遅かったら、しばらくはあまり待たずに控えを出す（画面ごとに何度も待たせない） */
const IMPATIENT_MS = 400;
const SLOW_KEY = "365notes:slow-until";
/** 画面を開き直しても覚えておく */
const setSlow = (until: number) => {
  try {
    if (until) sessionStorage.setItem(SLOW_KEY, String(until));
    else sessionStorage.removeItem(SLOW_KEY);
  } catch {}
};
const isSlow = () => {
  try {
    // 画面そのものが来るのも遅かった（控えから開いた）なら、続けて待たせない
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav && nav.responseStart - nav.startTime > 2000 && performance.now() < 15_000) return true;
    return Date.now() < Number(sessionStorage.getItem(SLOW_KEY));
  } catch {
    return false;
  }
};
const patience = () => (navigator.onLine === false || isSlow() ? IMPATIENT_MS : SLOW_MS);
/** 読むだけの通信を待つ上限。返事のない通信を、いつまでも待たない */
const GIVE_UP_MS = 15000;
/** 文の保存を待つ上限。返事がなければ送り直す（届いていたかどうかは、そのとき見分ける） */
const SAVE_MS = 20000;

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
  // 圏外で始めた本は、先に本そのものを送る。まだ送れなければ、端末にあるもので答える
  const id = /^\/api\/me\/works\/([^/?]+)/.exec(path)?.[1];
  const mine = id ? getNewWork(id) : null;
  if (mine && !(await soon(sendNewWork(mine).catch(() => null), method === "GET" ? patience() : SAVE_MS))) {
    const local = method === "GET" ? answerNew(path, mine) : undefined;
    if (local === undefined) throw new TypeError("not sent yet");
    return markKept(withLocal(path, local as T));
  }
  if (method !== "GET" || !canKeep(path)) {
    const data = await call<T>(method, path, body, init);
    await remember(method, path, data);
    return data;
  }
  const isList = path === "/api/me/works";
  if (isList) await soon(sendNewWorks(), patience());
  const news = isList ? listNewWorks() : [];
  const net = call<T>(method, path, body, init);
  // 控えに頼るのは、つながらないときとサーバが倒れているときだけ（401・404 などは、そのまま伝える）
  const down = (e: unknown) => !(e instanceof ApiError) || e.status >= 500;
  const slow = new Promise<"slow">((r) => setTimeout(() => r("slow"), patience()));
  try {
    const first = await Promise.race([net, slow]);
    if (first === "slow") {
      const kept = await recall<T>(path);
      if (kept !== undefined) {
        setSlow(Date.now() + 30_000);
        // 遅れて届いた返事も、控えには残しておく
        net.then((d) => remember(method, path, d)).catch(() => {});
        return markKept(withLocal(path, kept, news));
      }
    }
    const data = await net;
    if (first !== "slow") setSlow(0);
    await remember(method, path, data);
    return withLocal(path, data, news);
  } catch (e) {
    const kept = down(e) ? await recall<T>(path) : undefined;
    if (kept !== undefined) return markKept(withLocal(path, kept, news));
    throw e;
  }
}

/** ms だけ待つ。間に合わなければ null（通信はそのまま続く） */
const soon = <T>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

// ------------------------------------------------------------ 作品をはじめる（圏外でも）
const sending = new Map<string, Promise<OwnWork>>();
/** 端末で始めた本をサーバに送る。何度呼んでも、送るのは一つずつ */
function sendNewWork(n: NewWork): Promise<OwnWork> {
  const { id } = n.work;
  const now = sending.get(id);
  if (now) return now;
  const p = call<{ work: OwnWork }>("POST", "/api/me/works", n.body, { signal: AbortSignal.timeout(SAVE_MS) })
    .then(async ({ work }) => {
      await keepNew(work);
      dropNewWork(id);
      return work;
    })
    .finally(() => sending.delete(id));
  sending.set(id, p);
  return p;
}
/** まだ送れていない本をすべて送る。残った数を返す */
export async function sendNewWorks(): Promise<number> {
  await Promise.all(listNewWorks().map((n) => sendNewWork(n).catch(() => null)));
  return listNewWorks().length;
}

/** 作品をはじめ、サーバの返事を待たずに返す（送るのは裏で。届かなければ、つながったときに送り直す） */
export async function createWorkNow(userId: string, body: NewWorkBody): Promise<OwnWork> {
  const n = await prepareWork(userId, body);
  if (!n) return (await api<{ work: OwnWork }>("POST", "/api/me/works", body)).work;
  void sendNewWork(n).catch(() => {});
  return n.work;
}

/** 作品をはじめる。つながらなければ、この端末に用意した本をそのまま返す（つながったときに送る） */
export async function createWork(userId: string, body: NewWorkBody): Promise<OwnWork> {
  const n = await prepareWork(userId, body);
  if (!n) return (await api<{ work: OwnWork }>("POST", "/api/me/works", body)).work;
  try {
    return (await soon(sendNewWork(n), navigator.onLine === false ? IMPATIENT_MS : 6000)) ?? n.work;
  } catch (e) {
    if (e instanceof ApiError && e.status < 500) {
      dropNewWork(n.work.id);
      throw e;
    }
    return n.work;
  }
}

let keeping = false;
/** 自分の本をすべて端末に控える。この端末で開いたことのない本も、圏外で開いて書けるように */
export async function keepWorks(works: OwnWork[]) {
  if (keeping || !canKeep("/api/me/works")) return;
  keeping = true;
  let some = false;
  try {
    for (const w of works) {
      if (getNewWork(w.id) || (await isWhole(w))) continue;
      some = true;
      for (const u of ["", "/export"]) {
        const path = `/api/me/works/${w.id}${u}`;
        await remember("GET", path, await call("GET", path));
      }
    }
    if (some) await remember("GET", "/api/me/days", await call("GET", "/api/me/days"));
  } catch {
    // つながらなくなった：次に一覧を開いたときに続きから
  } finally {
    keeping = false;
  }
}

async function call<T>(method: string, path: string, body?: unknown, init?: RequestInit): Promise<T> {
  const limit = method === "GET" ? GIVE_UP_MS : method === "PUT" && path.includes("/parts/") ? SAVE_MS : 0;
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    ...(limit && typeof AbortSignal.timeout === "function" ? { signal: AbortSignal.timeout(limit) } : {}),
    ...init,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error ?? "error", data);
  return data as T;
}

/** GET /api/me */
export interface Me {
  user: { id: string };
  profile: Profile | null;
  guest?: boolean;
  recovery?: boolean;
  named?: boolean;
  admin?: boolean;
  unread?: number;
  waiting?: number;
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
  /** いちばん前の、書いた回（前の控えにはない） */
  first?: number;
  /** いちばん後ろの、書いた回の字数（前の控えにはない） */
  last_chars?: number | null;
  /** 表紙の「形-色」。空なら、おまかせ */
  cover?: string;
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
  cover?: string;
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

/** 何日に何字ふえたか（減らした日は負） */
export interface WritingDay {
  date: string;
  chars: number;
}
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
