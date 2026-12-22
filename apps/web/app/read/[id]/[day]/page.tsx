"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheerButton } from "@/components/CheerButton";
import { Reader } from "@/components/Reader";
import { api, type PublicWork } from "@/lib/api";
import { dayLabel } from "@/lib/dates";
import { setBookmark, workTitle } from "@/lib/works";

type Part = { part: { day: number; content: string; char_count: number }; prev: number | null; next: number | null };
type Info = { work: PublicWork; cheered: boolean };

/** 作品を続けて読む。その日を読み終えてめくると次の日へ。いちばん新しい日のあとに「続きを楽しみにしてる」 */
export default function ReadDayPage() {
  const params = useParams<{ id: string; day: string }>();
  const id = params.id;
  const [info, setInfo] = useState<Info | null>(null);
  const [cur, setCur] = useState<{ data: Part; enter: "first" | "last" } | null>(null);
  const [error, setError] = useState<"none" | "offline" | null>(null);
  const cache = useRef(new Map<number, Promise<Part>>());
  const wanted = useRef(0);
  const shown = useRef(0);

  const fetchDay = useCallback(
    (day: number) => {
      const c = cache.current;
      let p = c.get(day);
      if (!p) {
        p = api<Part>("GET", `/api/works/${id}/parts/${day}`);
        c.set(day, p);
        p.catch(() => c.delete(day)); // 失敗は覚えない
      }
      return p;
    },
    [id],
  );

  const open = useCallback(
    async (day: number, enter: "first" | "last") => {
      wanted.current = day;
      setError(null);
      try {
        const data = await fetchDay(day);
        if (wanted.current !== day) return;
        shown.current = day;
        setCur({ data, enter });
        setBookmark(id, day);
        if (data.next) void fetchDay(data.next).catch(() => {}); // 次の日を先に取っておく
      } catch (e) {
        if (wanted.current !== day) return;
        const status = (e as { status?: number }).status;
        // 読んでいる間に次の日がひっこめられた：いまの日を取り直して、前後を新しくする
        const from = shown.current;
        if (status === 404 && from && from !== day) {
          cache.current.delete(from);
          const fresh = await fetchDay(from).catch(() => null);
          if (wanted.current !== day) return;
          if (fresh) {
            const to = day > from ? fresh.next : fresh.prev;
            if (to && to !== day) return void open(to, enter);
            return setCur((c) => c && { ...c, data: fresh });
          }
        }
        setError(status === 404 ? "none" : "offline");
      }
    },
    [fetchDay, id],
  );

  useEffect(() => {
    void open(Number(params.day), "first");
    api<Info>("GET", `/api/works/${id}`).then(setInfo).catch((e) => setError(e?.status === 404 ? "none" : "offline"));
  }, [open, params.day, id]);

  if (error && (!cur || !info))
    return (
      <div className="empty-note">
        <p>{error === "none" ? "この頁は見つかりませんでした" : "ひらけませんでした。通信を確かめてください"}</p>
        <Link href={error === "none" ? "/discover" : `/read/${id}`} className="btn btn--ghost">
          本棚へ戻る
        </Link>
      </div>
    );
  if (!cur || !info) return <div className="loading">ひらいています</div>;

  const { work } = info;
  const { part, prev, next } = cur.data;
  const complete = work.last_day >= work.days && !next;
  return (
    <Reader
      key={part.day}
      content={part.content}
      direction={work.writing_direction}
      enter={cur.enter}
      onEdge={(d) => {
        const to = d > 0 ? next : prev;
        if (to) void open(to, d > 0 ? "first" : "last");
      }}
      topBar={
        <>
          <Link href={`/read/${id}`}>‹ 目次</Link>
          <span className="reader__title">{error ? "続きをひらけませんでした" : workTitle(work)}</span>
        </>
      }
      heading={
        <div className="dateline">
          <span className="dateline__main">{dayLabel(part.day)}</span>
        </div>
      }
      folio={
        <>
          {part.day}
          <span className="faint"> ／ {work.days}</span>
        </>
      }
      colophon={
        next ? null : (
          <div className="tail">
            <p className="tail__title">{complete ? "おわり" : "つづく"}</p>
            <p className="muted small">{complete ? `${work.days}日の作品を読み終えました。` : "書かれているのは、ここまでです。"}</p>
            {!complete && (
              <CheerButton
                workId={id}
                authorHandle={work.author.handle}
                value={{ cheers: work.cheers, cheered: info.cheered }}
                onChange={(c) => setInfo({ work: { ...work, cheers: c.cheers }, cheered: c.cheered })}
              />
            )}
            <Link href={`/@${work.author.handle}`} className="text-btn">
              {work.author.display_name}の作品を見る ›
            </Link>
          </div>
        )
      }
    />
  );
}
