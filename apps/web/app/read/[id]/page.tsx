"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AdminActions } from "@/components/AdminActions";
import { CheerButton } from "@/components/CheerButton";
import { Cover } from "@/components/Cover";
import { Shell } from "@/components/Masthead";
import { ReportButton } from "@/components/ReportButton";
import { Toc } from "@/components/Toc";
import { api, type PublicWork, type TocPart } from "@/lib/api";
import { useSession } from "@/lib/session";
import { bookmarkOf, workTitle } from "@/lib/works";

type Data = { work: PublicWork; parts: TocPart[]; cheered: boolean };

/** 作品の扉：表紙・あらすじ・目次 */
export default function ReadWorkPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Data | "none" | null>(null);
  useEffect(() => {
    api<Data>("GET", `/api/works/${id}`).then(setData).catch(() => setData("none"));
  }, [id]);
  return (
    <Shell>
      <main className="page fade-in">
        {data === null ? (
          <div className="loading">ひらいています</div>
        ) : data === "none" ? (
          <p className="empty-note">この作品は見つかりませんでした</p>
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
  const [mark, setMark] = useState<number | null>(null);
  useEffect(() => setMark(bookmarkOf(work.id)), [work.id]);
  const first = parts[0]!.day;
  // 栞の日がひっこめられていたら、その次にある日から
  const resume = mark && mark > first ? (parts.find((p) => p.day >= mark)?.day ?? null) : null;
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
          第{work.last_day}日まで ／ {work.days}日・{work.chars.toLocaleString()}字
        </p>
        {work.synopsis && <p className="door__synopsis">{work.synopsis}</p>}
        <Link href={`/read/${work.id}/${resume ?? first}`} className="btn btn--primary btn--block">
          {resume ? `第${resume}日から続きを読む` : "はじめから読む"}
        </Link>
        <CheerButton
          workId={work.id}
          authorHandle={work.author.handle}
          value={{ cheers: work.cheers, cheered: data.cheered }}
          onChange={(c) => setData({ ...data, work: { ...work, cheers: c.cheers }, cheered: c.cheered })}
        />
      </div>
      <h2 className="section-title">目次</h2>
      <Toc parts={parts} hrefFor={(d) => `/read/${work.id}/${d}`} />
      <ReportButton workId={work.id} authorHandle={work.author.handle} days={parts.map((p) => p.day)} />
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
