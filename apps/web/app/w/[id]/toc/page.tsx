"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BulkRelease, type OwnTocPart } from "@/components/BulkRelease";
import { Calendar, CalendarLegend } from "@/components/Calendar";
import { FinishWork } from "@/components/FinishWork";
import { Gate } from "@/components/Gate";
import { Shell } from "@/components/Masthead";
import { Load } from "@/components/OpenWork";
import { SearchWork } from "@/components/SearchWork";
import { ShareLink } from "@/components/ShareLink";
import { SuspendedNote } from "@/components/SuspendedNote";
import { hasHeadings, Toc } from "@/components/Toc";
import { api, type OwnWork } from "@/lib/api";
import { CONFIG } from "@/lib/config";
import { addDays, dayNumber, todayIn, unitOf } from "@/lib/dates";
import { resumeOf, workTitle } from "@/lib/works";
import { Loading } from "@/components/Loading";

/** 自分の本を一冊ひらいたところ：続きへの入口、積み上がった字数、目次と暦 */
export default function TocPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <Shell>
      <Gate>{({ userId, profile }) => <Load id={id}>{(work) => <WorkToc userId={userId} work={work} timezone={profile.timezone} />}</Load>}</Gate>
    </Shell>
  );
}

type View = "headings" | "parts" | "calendar";

function WorkToc({ userId, work: initial, timezone }: { userId: string; work: OwnWork; timezone: string }) {
  const [work, setWork] = useState(initial);
  const today = todayIn(timezone);
  const end = addDays(work.start_date, work.days - 1);
  const [picked, setPicked] = useState<View | null>(null);
  const [parts, setParts] = useState<OwnTocPart[] | null>(null);
  // 暦は今日の月から（始まる前・終わったあとは、作品の範囲の端）
  const [month, setMonth] = useState(() => (today < work.start_date ? work.start_date : today > end ? end : today).slice(0, 7));
  const reload = useCallback(() => {
    api<{ work: OwnWork; parts: OwnTocPart[] }>("GET", `/api/me/works/${initial.id}`)
      .then((r) => {
        setWork(r.work);
        setParts(r.parts);
      })
      .catch(() => setParts((p) => p ?? []));
  }, [initial.id]);
  useEffect(reload, [reload]);
  const marks = useMemo(() => new Map((parts ?? []).map((p) => [addDays(work.start_date, p.day - 1), p.state])), [parts, work.start_date]);
  const u = unitOf(work);
  const day = dayNumber(work.start_date, today);
  const open = work.dated ? Math.min(day, work.days) : resumeOf(work);
  const wrote = !!parts?.some((p) => p.day === open);
  // 1年の作品は文庫本一冊、短い作品は日数に合わせた長さを目安にする
  const long = work.days > 31;
  const goal = long ? CONFIG.bookChars : work.days * CONFIG.dailyChars;
  const ratio = work.chars / goal;
  const headed = !!parts && hasHeadings(parts);
  const views: [View, string][] = [...(headed ? [["headings", "目次"] as [View, string]] : []), ["parts", headed ? `${u}ごと` : "目次"], ...(work.dated ? [["calendar", "暦"] as [View, string]] : [])];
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
          {work.written}
          {u}書いた・{work.released}
          {u}公開
          {work.cheers > 0 && `・${work.cheers}人が続きを楽しみにしています`}
        </p>
      </section>
      {!!work.suspended && <SuspendedNote />}
      {!work.finished_at && (!work.dated || day >= 1) && (
        <Link href={`/w/${work.id}/${open}`} className="btn btn--primary btn--block" style={{ marginBottom: "1.2rem" }}>
          {!work.dated ? `${wrote ? "続きを書く" : open === 1 ? "書きはじめる" : "次の回を書く"}（第${open}回）` : day > work.days ? "最後の日をひらく" : `今日の${wrote ? "続き" : "分"}を書く（第${day}日）`}
        </Link>
      )}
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
      {!!parts?.length && <SearchWork userId={userId} work={work} />}
      {views.length > 1 && (
        <div className="toc-head">
          <div className="segmented" role="group" aria-label="表示">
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
      ) : view === "calendar" ? (
        <>
          <Calendar
            month={month}
            min={work.start_date}
            max={end}
            onMonthChange={setMonth}
            marks={marks}
            hrefFor={(date) => (date >= work.start_date && date <= today && date <= end ? `/w/${work.id}/${dayNumber(work.start_date, date)}` : null)}
            today={today}
          />
          <CalendarLegend />
        </>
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
        {parts && <BulkRelease userId={userId} work={work} parts={parts} onDone={reload} />}
        {live && <ShareLink work={work} />}
        <Link href={`/w/${work.id}/edit`} className="text-btn">
          表紙と設定・書き出し ›
        </Link>
        {parts && <FinishWork userId={userId} work={work} parts={parts} onChange={reload} />}
      </div>
    </main>
  );
}
