"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AdminActions } from "@/components/AdminActions";
import { CheerButton } from "@/components/CheerButton";
import { Cover } from "@/components/Cover";
import { Shell } from "@/components/Masthead";
import { ReportButton } from "@/components/ReportButton";
import { ShareLink } from "@/components/ShareLink";
import { hasHeadings, Toc } from "@/components/Toc";
import { api, type PublicWork, type TocPart } from "@/lib/api";
import { unitOf } from "@/lib/dates";
import { useSession } from "@/lib/session";
import { bookmarkOf, setBookmark, spotPath, workTitle, type Spot } from "@/lib/works";
import { Loading } from "@/components/Loading";

type Data = { work: PublicWork; parts: TocPart[]; cheered: boolean };

/** 作品の扉：表紙・あらすじ・目次 */
export default function ReadWorkPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Data | "none" | "offline" | null>(null);
  useEffect(() => {
    api<Data>("GET", `/api/works/${id}`).then(setData).catch((e) => setData(e?.status === 404 ? "none" : "offline"));
  }, [id]);
  return (
    <Shell>
      <main className="page fade-in">
        {data === null ? (
          <Loading />
        ) : data === "none" ? (
          <p className="empty-note">この作品は見つかりませんでした</p>
        ) : data === "offline" ? (
          <p className="empty-note">ひらけませんでした。通信を確かめて、読み込み直してください</p>
        ) : (
          <Door data={data} setData={setData} />
        )}
      </main>
    </Shell>
  );
}

function Door({ data, setData }: { data: Data; setData: (d: Data) => void }) {
  const { work, parts } = data;
  const { admin } = useSession();
  const router = useRouter();
  const [mark, setMark] = useState<Spot | null>(null);
  const [by, setBy] = useState<"headings" | "parts">("headings");
  useEffect(() => setMark(bookmarkOf(work.id)), [work.id]);
  const first = parts[0]!.day;
  // 栞の日がひっこめられていたら、その次にある日から
  const there = mark && (parts.find((p) => p.day >= mark.day)?.day ?? null);
  const resume: Spot | null = mark && there && (there > first || mark.at > 0) ? { day: there, at: there === mark.day ? mark.at : 0 } : null;
  const u = unitOf(work);
  const headed = hasHeadings(parts);
  return (
    <>
      <div className="door">
        <Cover id={work.id} title={work.title} />
        <h1 className="door__title">{workTitle(work)}</h1>
        {work.author.handle ? (
          <Link href={`/@${work.author.handle}`} className="door__author">
            {work.author.display_name}
          </Link>
        ) : (
          <span className="door__author">{work.author.display_name}</span>
        )}
        <p className="door__meta">
          {work.finished ? `完結・${work.released}${u}` : work.dated ? `第${work.last_day}日まで ／ ${work.days}日` : `第${work.last_day}回まで`}・{work.chars.toLocaleString()}字
        </p>
        {work.synopsis && <p className="door__synopsis">{work.synopsis}</p>}
        <Link href={`/read/${work.id}/${resume ? spotPath(resume) : first}`} className="btn btn--primary btn--block">
          {resume ? `続きから読む（第${resume.day}${u}）` : "はじめから読む"}
        </Link>
        {resume && (
          <Link href={`/read/${work.id}/${first}`} className="text-btn" onClick={() => setBookmark(work.id, null)}>
            はじめから読む
          </Link>
        )}
        <CheerButton
          workId={work.id}
          authorHandle={work.author.handle}
          over={!!work.finished || !work.author.handle}
          value={{ cheers: work.cheers, cheered: data.cheered }}
          onChange={(c) => setData({ ...data, work: { ...work, cheers: c.cheers }, cheered: c.cheered })}
        />
        <ShareLink work={work} author={work.author.display_name} />
      </div>
      <h2 className="section-title">目次</h2>
      {headed && (
        <div className="toc-head">
          <div className="segmented" role="group" aria-label="目次の並べ方">
            <button type="button" aria-pressed={by === "headings"} onClick={() => setBy("headings")}>
              見出し
            </button>
            <button type="button" aria-pressed={by === "parts"} onClick={() => setBy("parts")}>
              {u}ごと
            </button>
          </div>
        </div>
      )}
      <Toc parts={parts} by={headed ? by : "parts"} dated={work.dated} hrefFor={(s) => `/read/${work.id}/${s}`} />
      <ReportButton workId={work.id} authorHandle={work.author.handle} days={parts.map((p) => p.day)} dated={work.dated} />
      {admin && (
        <>
          <h2 className="section-title">管理</h2>
          <div className="row-actions">
            <AdminActions work={{ ...work, departed: !work.author.handle }} onDone={() => router.replace("/discover")} />
          </div>
        </>
      )}
    </>
  );
}
