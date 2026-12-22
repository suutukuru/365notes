"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Calendar, CalendarLegend, type DayMark } from "@/components/Calendar";
import { Gate } from "@/components/Gate";
import { Shell } from "@/components/Masthead";
import { Toc } from "@/components/Toc";
import { api, type OwnWork, type TocPart } from "@/lib/api";
import { CONFIG } from "@/lib/config";
import { addDays, dayNumber, todayIn } from "@/lib/dates";
import { useMyWorks, workTitle } from "@/lib/works";

type Part = TocPart & { state: DayMark };

/** いま机の上にある作品の目次：積み上がった字数と、書いた日 */
export default function TocPage() {
  return (
    <Shell>
      <Gate>{({ profile }) => <CurrentToc timezone={profile.timezone} />}</Gate>
    </Shell>
  );
}

function CurrentToc({ timezone }: { timezone: string }) {
  const { works, current, failed, reload } = useMyWorks();
  if (failed)
    return (
      <p className="empty-note">
        ひらけませんでした。
        <button type="button" className="text-btn" onClick={reload}>
          もう一度
        </button>
      </p>
    );
  if (!works) return <div className="loading">ひらいています</div>;
  if (!current)
    return (
      <main className="page">
        <div className="hero">
          <p className="hero__title">まだ作品がありません</p>
          <Link href="/works/new" className="btn btn--primary">
            作品をはじめる
          </Link>
        </div>
      </main>
    );
  return <WorkToc key={current.id} work={current} timezone={timezone} />;
}

function WorkToc({ work, timezone }: { work: OwnWork; timezone: string }) {
  const today = todayIn(timezone);
  const end = addDays(work.start_date, work.days - 1);
  const [view, setView] = useState<"list" | "calendar">("list");
  const [parts, setParts] = useState<Part[] | null>(null);
  // 暦は今日の月から（始まる前・終わったあとは、作品の範囲の端）
  const [month, setMonth] = useState(() => (today < work.start_date ? work.start_date : today > end ? end : today).slice(0, 7));
  useEffect(() => {
    api<{ parts: Part[] }>("GET", `/api/me/works/${work.id}`)
      .then((r) => setParts(r.parts))
      .catch(() => setParts([]));
  }, [work.id]);
  const marks = useMemo(() => new Map((parts ?? []).map((p) => [addDays(work.start_date, p.day - 1), p.state])), [parts, work.start_date]);
  const ratio = work.chars / CONFIG.bookChars;

  return (
    <main className="page fade-in">
      <section className="greeting">
        <h1 className="greeting__date">{workTitle(work)}</h1>
        <p className="greeting__sub">
          {work.written}日書いた・{work.released}日公開
          {work.cheers > 0 && `・${work.cheers}人が続きを楽しみにしています`}
        </p>
      </section>
      <div className="panel piled">
        <p className="piled__chars">
          <strong>{work.chars.toLocaleString()}</strong>字
          <small>{ratio >= 1 ? "文庫本一冊ぶんを超えました" : `文庫本一冊まで、あと約${(CONFIG.bookChars - work.chars).toLocaleString()}字`}</small>
        </p>
        <span className="pile" aria-hidden>
          <i style={{ width: `${Math.min(100, ratio * 100)}%` }} />
        </span>
      </div>
      <div className="toc-head">
        <div className="segmented" role="group" aria-label="表示">
          <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
            目次
          </button>
          <button type="button" aria-pressed={view === "calendar"} onClick={() => setView("calendar")}>
            暦
          </button>
        </div>
        <Link href="/works" className="text-btn">
          ほかの作品 ›
        </Link>
      </div>
      {!parts ? (
        <div className="loading">ひらいています</div>
      ) : view === "list" ? (
        parts.length ? (
          <Toc
            parts={parts}
            hrefFor={(d) => `/w/${work.id}/${d}`}
            mark={(p) => <span className={`toc__mark is-${p.state}`}>{p.state === "released" ? "公開" : p.state === "changed" ? "公開・直しあり" : ""}</span>}
          />
        ) : (
          <p className="empty-note">書いた日が、ここに並びます</p>
        )
      ) : (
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
      )}
      <Link href={`/w/${work.id}/edit`} className="text-btn" style={{ marginTop: "1.4rem" }}>
        表紙と設定・書き出し ›
      </Link>
    </main>
  );
}
