"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheerButton } from "@/components/CheerButton";
import { BookPages, type Peek } from "@/components/BookPages";
import { canHideBars, ShowBars } from "@/components/ShowBars";
import { pageHeading } from "@/components/PageHeading";
import { SettingsSheet, ViewButton, ViewPanel } from "@/components/ViewPanel";
import { api, rulesOf, type Heading, type PublicWork } from "@/lib/api";
import { directionOf, useView } from "@/lib/view";
import { bookmarkOf, parseSpot, replacePath, setBookmark, spotPath, workTitle } from "@/lib/works";
import { Loading } from "@/components/Loading";

type Part = { part: { day: number; content: string; char_count: number; heading: Heading; date: string | null }; prev: number | null; next: number | null };
type Enter = "first" | "last" | number;
type Info = { work: PublicWork; cheered: boolean };

/** 作品を続けて読む。その日を読み終えてめくると次の日へ。いちばん新しい日のあとに「続きを楽しみにしてる」 */
export default function ReadDayPage() {
  const params = useParams<{ id: string; day: string }>();
  const id = params.id;
  const start = useRef(parseSpot(params.day));
  const [info, setInfo] = useState<Info | null>(null);
  const [cur, setCur] = useState<{ data: Part; enter: Enter } | null>(null);
  const [error, setError] = useState<"none" | "offline" | null>(null);
  /** 真ん中をさわると、上の帯を隠して本だけにする */
  const [quiet, setQuiet] = useState(false);
  const [settings, setSettings] = useState(false);
  const view = useView();
  const cache = useRef(new Map<number, Promise<Part>>());
  /** 届いている日。めくっている間から中身を見せる */
  const ready = useRef(new Map<number, Part>());
  const [, setReady] = useState(0);
  const wanted = useRef(0);
  const shown = useRef(0);
  /** いま URL に書いてある場所と、めくったか */
  const place = useRef("");
  const turned = useRef(false);

  const fetchDay = useCallback(
    (day: number) => {
      const c = cache.current;
      let p = c.get(day);
      if (!p) {
        p = api<Part>("GET", `/api/works/${id}/parts/${day}`);
        c.set(day, p);
        p.then((d) => {
          ready.current.set(day, d);
          setReady((n) => n + 1);
        }).catch(() => c.delete(day)); // 失敗は覚えない
      }
      return p;
    },
    [id],
  );

  const open = useCallback(
    async (day: number, enter: Enter): Promise<boolean> => {
      wanted.current = day;
      setError(null);
      try {
        const data = await fetchDay(day);
        if (wanted.current !== day) return true;
        shown.current = day;
        setCur({ data, enter });
        // 前後の日を先に取っておく
        for (const d of [data.next, data.prev]) if (d) void fetchDay(d).catch(() => {});
        return true;
      } catch (e) {
        if (wanted.current !== day) return true;
        const status = (e as { status?: number }).status;
        // 読んでいる間に次の日がひっこめられた：いまの日を取り直して、前後を新しくする
        const from = shown.current;
        if (status === 404 && from && from !== day) {
          cache.current.delete(from);
          cache.current.delete(day);
          ready.current.delete(day);
          const fresh = await fetchDay(from).catch(() => null);
          if (wanted.current !== day) return true;
          if (fresh) {
            const to = day > from ? fresh.next : fresh.prev;
            if (to && to !== day) return open(to, enter);
            setCur((c) => c && { ...c, data: fresh });
            return false;
          }
        }
        setError(status === 404 ? "none" : "offline");
        return false;
      }
    },
    [fetchDay, id],
  );

  useEffect(() => {
    // 開くのは、来たときの一度だけ（めくるたびに URL も書きかえるので、その変化では開き直さない）
    void open(start.current.day, start.current.at || "first");
  }, [open]);
  useEffect(() => {
    api<Info>("GET", `/api/works/${id}`).then(setInfo).catch((e) => setError(e?.status === 404 ? "none" : "offline"));
  }, [id]);

  /**
   * 栞：読み進めたところまでを覚える。前の頁を見返しても戻らない。
   * 目次から先へ飛んだだけでは動かさず、そこで一度めくったら、読みはじめたとみなす
   */
  const onPage = useCallback(
    (_page: number, _pages: number, at: number) => {
      const day = shown.current;
      const spot = spotPath({ day, at });
      if (!day || spot === place.current) return;
      if (place.current) turned.current = true;
      place.current = spot;
      replacePath(`/read/${id}/${spot}`);
      const mark = bookmarkOf(id);
      if (!mark || (turned.current && (day > mark.day || (day === mark.day && at > mark.at)))) setBookmark(id, { day, at });
    },
    [id],
  );

  if (error && (!cur || !info))
    return (
      <div className="empty-note">
        <p>{error === "none" ? "この頁は見つかりませんでした" : "ひらけませんでした。通信を確かめてください"}</p>
        <Link href={error === "none" ? "/discover" : `/read/${id}`} className="btn btn--ghost">
          本棚へ戻る
        </Link>
      </div>
    );
  if (!cur || !info) return <Loading />;

  const { work } = info;
  const { part, prev, next } = cur.data;
  const direction = directionOf(view, work.writing_direction);
  const headOf = (p: Part["part"]) => pageHeading({ heading: p.heading, day: p.day, date: p.date, direction, dated: work.dated });
  const peek = (d: 1 | -1): Peek | null => {
    const p = ready.current.get((d > 0 ? next : prev) ?? 0)?.part;
    return p ? { text: p.content, heading: headOf(p), folio: String(p.day) } : null;
  };
  const complete = (!!work.finished || (!!work.dated && work.last_day >= work.days)) && !next;
  return (
    <div className={`reader ${quiet ? "is-quiet" : ""}`} data-paper={view.paper}>
      {quiet && <ShowBars onClick={() => setQuiet(false)} />}
      <header className="book__bar">
        <Link href={`/read/${id}`} className="book__side">
          ‹ 作品
        </Link>
        <span className="book__date">{error ? "続きをひらけませんでした" : workTitle(work)}</span>
        <span className="book__end">
          <ViewButton onClick={() => setSettings(true)} />
        </span>
      </header>
      <main className="book__stage">
        <BookPages
          key={part.day}
          text={part.content}
          direction={direction}
          rules={rulesOf(work)}
          heading={headOf(part)}
          peek={peek}
          title={workTitle(work)}
          folio={String(part.day)}
          enter={cur.enter}
          canEdge={(d) => !!(d > 0 ? next : prev)}
          onEdge={(d) => open((d > 0 ? next : prev)!, d > 0 ? "first" : "last")}
          onPage={onPage}
          onTap={() => setQuiet((q) => !q && canHideBars())}
          tail={
            next ? null : (
              <div className="tail">
                <p className="tail__title">{complete ? "おわり" : "つづく"}</p>
                <p className="muted small">{complete ? `『${workTitle(work)}』を読み終えました。` : "書かれているのは、ここまでです。"}</p>
                {!complete && work.author.handle && (
                  <CheerButton
                    workId={id}
                    authorHandle={work.author.handle}
                    value={{ cheers: work.cheers, cheered: info.cheered }}
                    onChange={(c) => setInfo({ work: { ...work, cheers: c.cheers }, cheered: c.cheered })}
                  />
                )}
                {work.author.handle && (
                  <Link href={`/@${work.author.handle}`} className="text-btn">
                    {work.author.display_name}の作品を見る ›
                  </Link>
                )}
              </div>
            )
          }
        />
      </main>
      {settings && <SettingsSheet title="表示設定" onClose={() => setSettings(false)}><ViewPanel /></SettingsSheet>}
    </div>
  );
}
