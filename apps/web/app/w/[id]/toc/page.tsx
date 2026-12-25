"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BulkRelease, type OwnTocPart } from "@/components/BulkRelease";
import { Calendar } from "@/components/Calendar";
import { FinishWork } from "@/components/FinishWork";
import { Gate } from "@/components/Gate";
import { Shell } from "@/components/Masthead";
import { Load } from "@/components/OpenWork";
import { SearchWork } from "@/components/SearchWork";
import { ShareLink } from "@/components/ShareLink";
import { SuspendedNote } from "@/components/SuspendedNote";
import { hasHeadings, Toc } from "@/components/Toc";
import { api, type OwnWork, type WritingDay } from "@/lib/api";
import { CONFIG } from "@/lib/config";
import { addDays, dayNumber, todayIn } from "@/lib/dates";
import { pendingSaves } from "@/lib/usePart";
import { fetchAhead, passOn, resumeOf, workTitle } from "@/lib/works";
import { Loading } from "@/components/Loading";

/** 本の詳細：続きへの入口、積み上がった字数、書いた日の暦、目次 */
export default function TocPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <Shell>
      <Gate>{({ userId, profile }) => <Load id={id} quick>{(work) => <WorkToc userId={userId} work={work} timezone={profile.timezone} />}</Load>}</Gate>
    </Shell>
  );
}

type View = "headings" | "parts";

function WorkToc({ userId, work: initial, timezone }: { userId: string; work: OwnWork; timezone: string }) {
  const [work, setWork] = useState(initial);
  const today = todayIn(timezone);
  const end = addDays(work.start_date, work.days - 1);
  const [picked, setPicked] = useState<View | null>(null);
  const [parts, setParts] = useState<OwnTocPart[] | null>(null);
  const [days, setDays] = useState<WritingDay[]>([]);
  // 暦は今日の月から（一日が一頁の作品では、始まる前・終わったあとは、作品の範囲の端）
  const [month, setMonth] = useState(() => (!work.dated ? today : today < work.start_date ? work.start_date : today > end ? end : today).slice(0, 7));
  const turn = useRef(0);
  const reload = useCallback(() => {
    const mine = ++turn.current;
    api<{ work: OwnWork; parts: OwnTocPart[]; days?: WritingDay[] }>("GET", `/api/me/works/${initial.id}`)
      .then((r) => {
        if (mine !== turn.current) return;
        setWork(r.work);
        passOn(userId, r.work);
        if (!r.work.finished_at && !r.work.dated) void fetchAhead(r.work.id, resumeOf(r.work)).catch(() => {});
        setParts(r.parts);
        setDays(r.days ?? []);
      })
      .catch(() => setParts((p) => p ?? []));
  }, [initial.id, userId]);
  useEffect(() => {
    reload();
    // 書いてすぐ戻ってきたときは、まだ送っている途中の文がある。済みしだい読み直す
    let here = true;
    void pendingSaves()?.then(() => here && reload());
    return () => void (here = false);
  }, [reload]);
  // 一日が一頁の作品は、その日の頁の字数。そうでなければ、その日に書いた字数
  const dateOf = useCallback((p: OwnTocPart) => addDays(work.start_date, p.day - 1), [work.start_date]);
  const amounts = useMemo(() => new Map<string, number>(work.dated ? (parts ?? []).map((p) => [dateOf(p), p.char_count]) : days.map((d) => [d.date, d.chars])), [work.dated, parts, days, dateOf]);
  const released = useMemo(() => (work.dated ? new Set((parts ?? []).filter((p) => p.state !== "written").map(dateOf)) : undefined), [work.dated, parts, dateOf]);
  const day = dayNumber(work.start_date, today);
  const open = work.dated ? Math.min(day, work.days) : resumeOf(work);
  const wrote = parts ? parts.some((p) => p.day === open) : work.last === open;
  // 1年の作品は文庫本一冊、短い作品は日数に合わせた長さを目安にする
  const long = work.days > 31;
  const goal = long ? CONFIG.bookChars : work.days * CONFIG.dailyChars;
  const ratio = work.chars / goal;
  const headed = !!parts && hasHeadings(parts);
  const views: [View, string][] = [...(headed ? [["headings", "見出し"] as [View, string]] : []), ["parts", "書いた順"]];
  const view = picked && views.some(([v]) => v === picked) ? picked : views[0]![0];
  const live = work.visibility === "public" && !work.suspended && work.released > 0;

  return (
    <main className="page fade-in">
      <Link href="/works" className="text-btn">
        ‹ 自分の本
      </Link>
      <section className="greeting">
        <h1 className="greeting__date">
          {workTitle(work)}
          {work.finished_at && <span className="badge">完結</span>}
        </h1>
        <p className="greeting__sub">
          {work.dated ? `${work.written}日書いた・${work.released}日公開` : work.visibility === "private" ? "自分だけの作品" : !work.released ? "まだ公開していません" : work.released < work.written ? "一部を公開中" : "公開中"}
          {work.cheers > 0 && `・${work.cheers}人が続きを楽しみにしています`}
        </p>
      </section>
      {!!work.suspended && <SuspendedNote />}
      <div className="pair">
        {!work.finished_at && (!work.dated || day >= 1) && (
          <Link href={`/w/${work.id}`} className="btn btn--primary">
            {!work.dated ? `${wrote ? "続きを書く" : open === 1 ? "書きはじめる" : "次を書く"}` : day > work.days ? "最後の日をひらく" : `今日の${wrote ? "続き" : "分"}を書く（第${day}日）`}
          </Link>
        )}
        {/* 本の形で、はじめから */}
        {(parts ? parts.length > 0 : work.written > 0) && (
          <Link href={`/w/${work.id}/${parts?.[0]?.day ?? (work.first || 1)}-0`} className="btn btn--ghost">
            読む
          </Link>
        )}
      </div>
      <div className="panel piled">
        <p className="piled__chars">
          <strong>{work.chars.toLocaleString()}</strong>字
          <small>{ratio >= 1 ? (long ? "文庫本一冊ぶんを超えました" : "目安の長さを超えました") : `${long ? "文庫本一冊" : `${work.days}日ぶんの目安`}まで、あと約${(goal - work.chars).toLocaleString()}字`}</small>
        </p>
        <span className="pile" aria-hidden>
          <i style={{ width: `${Math.min(100, ratio * 100)}%` }} />
        </span>
        {!work.dated && !work.finished_at && day >= 1 && <p className="field__hint">{day <= work.days ? `はじめてから${day}日目（${work.days}日のうち）` : `はじめてから${work.days}日がたちました`}</p>}
      </div>
      {parts && (
        <>
          <h2 className="section-title">書いた日</h2>
          <Calendar
            month={month}
            min={work.dated ? work.start_date : (days[0]?.date ?? today)}
            max={work.dated ? end : today}
            onMonthChange={setMonth}
            amounts={amounts}
            released={released}
            hrefFor={work.dated ? (date) => (date >= work.start_date && date <= today && date <= end ? `/w/${work.id}/${dayNumber(work.start_date, date)}` : null) : undefined}
            today={today}
          />
        </>
      )}
      <h2 className="section-title">目次</h2>
      {!!parts?.length && <SearchWork userId={userId} work={work} />}
      {views.length > 1 && (
        <div className="toc-head">
          <div className="segmented" role="group" aria-label="目次の並べ方">
            {views.map(([v, label]) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setPicked(v)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {!parts ? (
        <Loading />
      ) : parts.length ? (
        <Toc
          parts={parts}
          by={view}
          dated={work.dated}
          hrefFor={(s) => `/w/${work.id}/${s}`}
          mark={(p) => <span className={`toc__mark is-${p.state}`}>{p.state === "released" ? "公開" : p.state === "changed" ? "公開・直しあり" : ""}</span>}
        />
      ) : (
        <p className="empty-note">書いたものが、ここに並びます</p>
      )}
      <div className="toc-foot">
        {parts && <BulkRelease userId={userId} work={work} parts={parts} onDone={reload} className="btn btn--ghost btn--block toc-foot__open" />}
        {live && <ShareLink work={work} className="row-btn" />}
        <Link href={`/w/${work.id}/edit`} className="row-btn">
          表紙と設定・書き出し
        </Link>
        {parts && <FinishWork userId={userId} work={work} parts={parts} onChange={reload} />}
      </div>
    </main>
  );
}
