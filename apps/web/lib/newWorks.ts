"use client";

import type { OwnPart, OwnWork, TocPart, WritingDay } from "./api";
import type { Direction, Visibility } from "./config";
import { dirtyPages, loadLocal } from "./draftStore";
import { spanDays, type Span } from "./span";

/**
 * まだサーバに送れていない本と原稿を、読み込んだ一覧や目次に重ねる。
 * - 圏外で始めた本：番号は書き手と端末の鍵から決める（サーバの workIdFor と同じ計算）。何度送り直しても一冊のまま
 * - 圏外で書いた回：文は draftStore にある。ここでは「ある」ことだけを一覧・目次に足す
 */
export interface NewWorkBody {
  title: string;
  synopsis: string;
  writing_direction: Direction;
  period: Span;
  start: string;
  dated: boolean;
  visibility: Visibility;
}
export interface NewWork {
  body: NewWorkBody & { client_key: string };
  work: OwnWork;
}

const PREFIX = "365notes:new-work:";
const userNow = () => {
  try {
    return localStorage.getItem("365notes:last-user") ?? "";
  } catch {
    return "";
  }
};
const keyOf = (id: string) => `${PREFIX}${userNow()}:${id}`;
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** 端末に本を一冊用意する。残せなかったときは null（そのときは、つながっていないと始められない） */
export async function prepareWork(userId: string, body: NewWorkBody): Promise<NewWork | null> {
  try {
    const client_key = hex(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${userId}:${client_key}`));
    const n: NewWork = {
      body: { ...body, client_key },
      work: {
        id: hex(new Uint8Array(hash).subarray(0, 16)),
        title: body.title.trim(),
        synopsis: body.synopsis.trim(),
        start_date: body.start,
        days: spanDays(body.start, body.period),
        writing_direction: body.writing_direction,
        visibility: body.visibility,
        dated: Number(body.dated),
        heading: body.dated ? "day" : "none",
        indent: 1,
        blank_lines: "paragraph",
        finished_at: null,
        suspended: 0,
        last: 0,
        first: 0,
        cover: "",
        released_last: 0,
        written: 0,
        chars: 0,
        released: 0,
        cheers: 0,
      },
    };
    localStorage.setItem(`${PREFIX}${userId}:${n.work.id}`, JSON.stringify(n));
    return n;
  } catch {
    return null;
  }
}
export function getNewWork(id: string): NewWork | null {
  try {
    return JSON.parse(localStorage.getItem(keyOf(id)) ?? "null") as NewWork | null;
  } catch {
    return null;
  }
}
export function dropNewWork(id: string) {
  try {
    localStorage.removeItem(keyOf(id));
  } catch {}
}
export function listNewWorks(): NewWork[] {
  const out: NewWork[] = [];
  try {
    const p = keyOf("");
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      const n = k?.startsWith(p) ? getNewWork(k.slice(p.length)) : null;
      if (n) out.push(n);
    }
  } catch {}
  return out;
}

// ------------------------------------------------------------ 重ねる
const WORK = /^\/api\/me\/works\/([^/?]+)(?:\/(export|parts\/(\d+)))?$/;
const bodyChars = (t: string) => Array.from(t.replace(/\s/g, "")).length;

/** まだ送れていない原稿（文のあるもの）を、日の順に */
function draftsOf(workId: string) {
  const user = userNow();
  return dirtyPages(user)
    .filter((p) => p.startsWith(`${workId}:`))
    .map((p) => {
      const d = loadLocal(user, p);
      return { day: Number(p.slice(workId.length + 1)), text: d?.content ?? "", at: d?.savedAt ?? Date.now() };
    })
    .filter((d) => d.text.trim())
    .sort((a, b) => a.day - b.day);
}
function withDrafts(w: OwnWork): OwnWork {
  const more = draftsOf(w.id).filter((d) => d.day > w.last);
  if (!more.length) return w;
  return { ...w, first: w.first || more[0]!.day, last: more[more.length - 1]!.day, last_chars: bodyChars(more[more.length - 1]!.text), written: w.written + more.length, chars: w.chars + more.reduce((n, d) => n + bodyChars(d.text), 0) };
}

/** 書いた日の字数にも、まだ送れていない分を足す */
function daysWithDrafts(workId: string, days: WritingDay[], parts: TocPart[]): WritingDay[] {
  const sum = new Map(days.map((d) => [d.date, d.chars]));
  for (const d of draftsOf(workId)) {
    const date = new Intl.DateTimeFormat("en-CA").format(new Date(d.at));
    sum.set(date, (sum.get(date) ?? 0) + bodyChars(d.text) - (parts.find((p) => p.day === d.day)?.char_count ?? 0));
  }
  return [...sum].map(([date, chars]) => ({ date, chars })).sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** 応答に、まだ送れていないものを重ねる。控えに残すのは、重ねる前のサーバの状態 */
export function withLocal<T>(path: string, data: T, news: NewWork[] = []): T {
  if (path === "/api/me/works") {
    const { works } = data as { works: OwnWork[] };
    const ids = new Set(works.map((w) => w.id));
    return { ...data, works: [...news.filter((n) => !ids.has(n.work.id)).map((n) => n.work), ...works].map(withDrafts) };
  }
  const m = WORK.exec(path);
  if (!m || m[2] === "export") return data;
  if (!m[2]) {
    const d = data as { work: OwnWork; parts: (TocPart & { state: string; revision: number })[]; days?: WritingDay[] };
    if (!d.work) return data;
    const have = new Set(d.parts.map((p) => p.day));
    const more = draftsOf(m[1]!)
      .filter((x) => !have.has(x.day))
      .map((x) => ({ day: x.day, char_count: bodyChars(x.text), revision: 0, opening: x.text.slice(0, 80), headings: [], state: "written" }));
    return { ...d, work: withDrafts(d.work), days: daysWithDrafts(m[1]!, d.days ?? [], d.parts), parts: [...d.parts, ...more].sort((a, b) => a.day - b.day) } as T;
  }
  const d = data as { part: OwnPart | null; prev: number | null; next: number | null };
  const day = Number(m[3]);
  const days = draftsOf(m[1]!).map((x) => x.day);
  const prev = Math.max(d.prev ?? 0, ...days.filter((x) => x < day)) || null;
  const next = Math.min(d.next ?? Infinity, ...days.filter((x) => x > day));
  return { ...d, prev, next: Number.isFinite(next) ? next : null } as T;
}

/** まだ送れていない本についての答え（サーバには何もない） */
export function answerNew(path: string, n: NewWork): unknown {
  const m = WORK.exec(path);
  if (!m) return undefined;
  if (!m[2]) return { work: n.work, parts: [], days: [] };
  if (m[2] === "export") return { work: n.work, parts: [] };
  return { part: null, prev: null, next: null };
}
