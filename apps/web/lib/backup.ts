"use client";

import { api, type Heading, type OwnPart, type OwnWork } from "./api";
import { CONFIG, type Direction } from "./config";
import { addDays, dayLabel, kanjiMonthDay, monthDay, weekday } from "./dates";
import { loadLocal } from "./draftStore";
import { isKept } from "./offline";
import type { BlankLines } from "./typeset";
import { sendLeftovers } from "./usePart";
import { workTitle } from "./works";

/** 作品まるごとと、書いたすべての日 */
export interface Whole {
  work: OwnWork;
  parts: { day: number; content: string; heading: Heading | null }[];
  /** 圏外なので、この端末に控えてあった文から作った */
  kept: boolean;
}

export async function loadWhole(userId: string, workId: string): Promise<Whole> {
  await sendLeftovers(userId).catch(() => {});
  const r = await api<{ work: OwnWork; parts: OwnPart[] }>("GET", `/api/me/works/${workId}/export`);
  const parts = new Map(r.parts.map((p) => [p.day, { day: p.day, content: p.content, heading: p.heading }]));
  // まだサーバに送れていない文があれば、そちらを入れる
  for (let day = 1; day <= (r.work.dated ? r.work.days : CONFIG.maxParts); day++) {
    const local = loadLocal(userId, `${workId}:${day}`);
    if (local?.dirty) parts.set(day, { day, content: local.content.trimEnd(), heading: parts.get(day)?.heading ?? null });
  }
  return { work: r.work, parts: [...parts.values()].filter((p) => p.content).sort((a, b) => a.day - b.day), kept: isKept(r) };
}

/** 頁の頭に刷る見出し（読む画面の PageHeading と同じ決まり）。刷らないときは空 */
export function partHead(work: OwnWork, p: Whole["parts"][number], vertical = false): string {
  const h = p.heading ?? work.heading;
  if (h === "none") return "";
  const date = addDays(work.start_date, p.day - 1);
  const when = work.dated ? `${vertical ? kanjiMonthDay(date) : monthDay(date)}（${weekday(date)}）` : "";
  if (h === "date" && when) return when;
  return h === "day_date" && when ? `${dayLabel(p.day, work)}　${when}` : dayLabel(p.day, work);
}

/** 読める形のテキスト。日の区切りには、本に刷るのと同じ見出しを置く。記法（ルビ・改ページなど）は書いたまま */
export function toText({ work, parts }: Whole): string {
  return `${[workTitle(work), ...parts.map((p) => [partHead(work, p), p.content].filter(Boolean).join("\n\n"))].join("\n\n\n")}\n`;
}

interface BackupWork {
  title: string;
  synopsis: string;
  start_date: string;
  days: number;
  /** ないのは、日付との結びつきを選べるようになる前のもの（＝結びついている） */
  dated?: boolean;
  writing_direction: Direction;
  heading: Heading;
  indent: boolean;
  blank_lines: BlankLines;
  /** ないのは、表紙を選べるようになる前のもの */
  cover?: string;
  parts: Whole["parts"];
}
const APP = "365notes";

export function toBackup(all: Whole[]): string {
  const works: BackupWork[] = all.map(({ work: w, parts }) => ({
    title: w.title,
    synopsis: w.synopsis,
    start_date: w.start_date,
    days: w.days,
    dated: !!w.dated,
    writing_direction: w.writing_direction,
    heading: w.heading,
    indent: !!w.indent,
    blank_lines: w.blank_lines,
    cover: w.cover ?? "",
    parts,
  }));
  return JSON.stringify({ app: APP, version: 1, exported_at: new Date().toISOString(), works }, null, 1);
}

/** バックアップのファイルを読む。このアプリのものでなければ null */
export function parseBackup(json: string): { exportedAt: string; works: BackupWork[] } | null {
  try {
    const b = JSON.parse(json);
    if (b?.app !== APP || b.version !== 1 || !Array.isArray(b.works) || !b.works.every((w: BackupWork) => w && Array.isArray(w.parts))) return null;
    return { exportedAt: String(b.exported_at), works: b.works };
  } catch {
    return null;
  }
}

/** 新しい作品として足す。途中でだめになったら、足しかけの作品は消す */
export async function restoreWork({ parts, ...meta }: BackupWork): Promise<OwnWork> {
  const { work } = await api<{ work: OwnWork }>("POST", "/api/me/works/restore", meta);
  try {
    // 一度に送れる大きさに限りがあるので分ける
    let batch: typeof parts = [];
    let size = 0;
    const send = async () => {
      if (batch.length) await api("POST", `/api/me/works/${work.id}/restore`, { parts: batch });
      batch = [];
      size = 0;
    };
    for (const p of parts) {
      const n = new TextEncoder().encode(JSON.stringify(p)).length;
      if (batch.length >= 50 || (size && size + n > 300_000)) await send();
      batch.push({ day: p.day, content: p.content, heading: p.heading ?? null });
      size += n;
    }
    await send();
  } catch (e) {
    await api("DELETE", `/api/me/works/${work.id}`).catch(() => {});
    throw e;
  }
  return work;
}
