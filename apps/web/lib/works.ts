"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, keepWorks, type OwnWork } from "./api";
import { CONFIG } from "./config";
import { dirtyPages } from "./draftStore";
import type { OwnPart } from "./api";
import { isKept } from "./offline";
import { pendingSaves } from "./usePart";

export const workTitle = (w: { title: string }) => w.title || "無題";

/** 表紙の色：作品ごとに和色から一つ（ID から決めるので、いつも同じ色） */
const COLORS = ["--iro-ai", "--iro-enji", "--iro-uguisu", "--iro-nibi", "--iro-kuchiba"];
export function coverColor(id: string): string {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  h ^= h >>> 17; // 下の桁だけだと偏るので、上の桁も混ぜる
  return `var(${COLORS[(h >>> 0) % COLORS.length]})`;
}

const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};

/** 本の中の場所：第何日（回）の、何文字目か。URL では 12 か 12-340 と書く */
export interface Spot {
  day: number;
  at: number;
  /** 書く画面ではなく、本で開く（12-0 のように、位置まで書いてあるとき） */
  read?: boolean;
}
export const parseSpot = (s: string): Spot => {
  const m = /^(\d+)(?:-(\d+))?$/.exec(s);
  return { day: Math.max(1, Number(m?.[1]) || 1), at: Number(m?.[2]) || 0, read: m?.[2] !== undefined };
};
export const spotPath = ({ day, at }: Spot) => (at ? `${day}-${at}` : `${day}`);

/** 画面はそのままで、URL だけをいまの場所にする（読み込み直しても、同じ頁が開くように） */
export const replacePath = (path: string) => {
  if (process.env.NEXT_PUBLIC_DEMO !== "1") window.history.replaceState(null, "", path);
};

/** 読んでいる作品の栞（この端末だけ）。読み進めたところまで */
export const bookmarkOf = (workId: string): Spot | null => {
  const v = get(`365notes:bookmark:${workId}`);
  return v ? parseSpot(v) : null;
};
export const setBookmark = (workId: string, spot: Spot | null) => {
  if (spot) set(`365notes:bookmark:${workId}`, spotPath(spot));
  else
    try {
      localStorage.removeItem(`365notes:bookmark:${workId}`);
    } catch {}
};

/** 日付と結びつけない作品で、続きを書くところ：いちばん後ろの文の、つづき。公開していても同じ。いっぱいに近いときだけ、次の白い頁 */
export const resumeOf = (w: OwnWork) => (!w.finished_at && w.last && (w.last_chars ?? 0) >= CONFIG.continueUpTo ? Math.min(CONFIG.maxParts, w.last + 1) : Math.max(1, w.last));

/** 一覧や詳細で読んだばかりの作品。次の画面を、読み直しを待たずに開くために、一度だけ使う */
let fresh: { at: number; works: OwnWork[] } | null = null;
let opening = false;
/** できたばかりの一冊を、一覧をはさまず、そのまま開く用意をする */
export function openMade(w: OwnWork) {
  fresh = { at: Date.now(), works: [w] };
  ahead = { at: Date.now(), id: w.id, day: 1, page: { part: null, prev: null, next: null } }; // まだ何も書いていない
  opening = true;
}
/** 詳細で読んだ作品を、書く画面へ渡す。まだ送っている途中の文があるなら渡さない（続きの場所が古いかもしれない） */
export const passOn = (userId: string, w: OwnWork) => void (fresh = dirtyPages(userId).length ? null : { at: Date.now(), works: [w] });
/** 続きの頁の中身。詳細を見ているあいだに取っておき、「続きを書く」ですぐ開く。一度だけ使う */
export type Page = { part: OwnPart | null; prev: number | null; next: number | null };
let ahead: { at: number; id: string; day: number; page: Page } | null = null;
export async function fetchAhead(id: string, day: number) {
  ahead = null;
  await pendingSaves();
  const page = await api<Page>("GET", `/api/me/works/${id}/parts/${day}`);
  ahead = { at: Date.now(), id, day, page };
}
export function takeAhead(id: string): [number, Page][] {
  const a = ahead;
  ahead = null;
  return a && a.id === id && Date.now() - a.at < 60_000 ? [[a.day, a.page]] : [];
}
export const isOpeningMade = () => opening;
export function takeFresh(id: string): OwnWork | null {
  opening = false;
  const w = fresh && Date.now() - fresh.at < 60_000 ? (fresh.works.find((x) => x.id === id) ?? null) : null;
  fresh = null;
  return w;
}

/** 自分の作品 */
export function useMyWorks(userId: string) {
  const [works, setWorks] = useState<OwnWork[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** 控えから出している（つながっていない） */
  const [offline, setOffline] = useState(false);
  const turn = useRef(0);
  const reload = useCallback(() => {
    const mine = ++turn.current;
    setFailed(false);
    // 書いてすぐ戻ってきたときは、まだ送っている途中の文がある。いまの一覧は古いかもしれないので、開くのには使わず、読み直す
    const sending = !!pendingSaves() || dirtyPages(userId).length > 0;
    api<{ works: OwnWork[] }>("GET", "/api/me/works")
      .then((r) => {
        if (mine !== turn.current) return;
        setWorks(r.works);
        setOffline(isKept(r));
        // 画面が落ち着いてから、どの本も圏外で開けるように控える
        if (!isKept(r)) setTimeout(() => void keepWorks(r.works), 1500);
        fresh = sending ? null : { at: Date.now(), works: r.works };
      })
      .catch(() => mine === turn.current && setFailed(true));
  }, [userId]);
  useEffect(() => {
    reload();
    // 送っている途中の文があれば、済みしだい読み直す
    let here = true;
    void pendingSaves()?.then(() => here && reload());
    return () => void (here = false);
  }, [reload]);
  // つながったら、自分で読み直す
  useEffect(() => {
    window.addEventListener("online", reload);
    const id = offline ? setInterval(reload, 15_000) : undefined;
    return () => {
      window.removeEventListener("online", reload);
      clearInterval(id);
    };
  }, [reload, offline]);
  return { works, failed, offline, reload };
}
