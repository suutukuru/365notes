"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type OwnWork } from "./api";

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

/** いちばん最近ひらいた自分の作品。次に開いたとき、この本が机の上にある */
export const rememberWork = (id: string) => set("365notes:work", id);

/** 読んでいる作品の栞（この端末だけ） */
export const bookmarkOf = (workId: string): number | null => Number(get(`365notes:bookmark:${workId}`)) || null;
export const setBookmark = (workId: string, day: number) => set(`365notes:bookmark:${workId}`, String(day));

/** 自分の作品と、いま机の上にある一冊 */
export function useMyWorks() {
  const [works, setWorks] = useState<OwnWork[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => {
    setFailed(false);
    api<{ works: OwnWork[] }>("GET", "/api/me/works")
      .then((r) => setWorks(r.works))
      .catch(() => setFailed(true));
  }, []);
  useEffect(reload, [reload]);
  const last = works && get("365notes:work");
  return { works, current: works?.find((w) => w.id === last) ?? works?.[0] ?? null, failed, reload };
}
