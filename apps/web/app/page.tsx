"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Masthead } from "@/components/Masthead";
import { Shelf, type ShelfBook } from "@/components/Shelf";
import { api, type OwnDraft, type OwnEntry, type PublicEntry } from "@/lib/api";
import { kanjiMonthDay, monthDay, todayIn, weekday } from "@/lib/dates";
import { useSession } from "@/lib/session";

export default function Home() {
  const { status, profile } = useSession();
  if (status === "loading") return <div className="loading">ひらいています</div>;
  if (status === "anonymous") return <Welcome />;
  if (!profile) {
    return (
      <>
        <Masthead />
        <main className="page">
          <div className="hero">
            <p className="hero__title">まず、本の表紙を。</p>
            <Link href="/me" className="seal-btn">
              表紙をつくる
            </Link>
          </div>
        </main>
      </>
    );
  }
  return <Study timezone={profile.timezone} />;
}

/** 書斎：今日・本棚・出会い */
function Study({ timezone }: { timezone: string }) {
  const today = todayIn(timezone);
  const [todayEntry, setTodayEntry] = useState<{ entry: OwnEntry | null; draft: OwnDraft | null } | null>(null);
  const [books, setBooks] = useState<ShelfBook[] | null>(null);

  useEffect(() => {
    api("GET", `/api/me/entries/${today}`).then(setTodayEntry).catch(() => setTodayEntry({ entry: null, draft: null }));
    api<{ books: ShelfBook[] }>("GET", "/api/me/books").then((r) => setBooks(r.books)).catch(() => setBooks([]));
  }, [today]);

  const year = Number(today.slice(0, 4));
  const shelf = books && !books.some((b) => b.year === year) ? [{ year, entries: 0 }, ...books] : books;
  const written = todayEntry?.entry?.content ?? todayEntry?.draft?.content ?? "";

  return (
    <>
      <Masthead />
      <main className="page fade-in">
        <section className="today">
          <div className="today__date">
            {kanjiMonthDay(today)}
            <small>{weekday(today)}曜</small>
          </div>
          <div className="today__body">
            {todayEntry === null ? (
              <p className="today__lead">&nbsp;</p>
            ) : written ? (
              <>
                <p className="today__excerpt">{written}</p>
                <div style={{ display: "flex", gap: "1.4rem" }}>
                  <Link href={`/write/${today}`} className="text-btn">
                    続きを綴る
                  </Link>
                  {todayEntry.entry && (
                    <Link href={`/read/${today}`} className="text-btn">
                      読む
                    </Link>
                  )}
                </div>
              </>
            ) : (
              <>
                <p className="today__lead">
                  今日のことを、
                  <br />
                  一頁ぶん。
                </p>
                <div>
                  <Link href={`/write/${today}`} className="seal-btn">
                    綴る
                  </Link>
                </div>
              </>
            )}
          </div>
        </section>

        <h2 className="rubric">本棚</h2>
        {shelf && <Shelf books={shelf} hrefFor={(y) => `/book/${y}`} currentYear={year} />}

        <h2 className="rubric">誰かの一年</h2>
        <div className="encounters">
          <Link href={`/day/${today}`} className="encounter">
            <span className="encounter__title">同じ日の文章</span>
            <span className="encounter__desc">{monthDay(today)}を、ほかの誰かはどう過ごしたか。</span>
            <span className="encounter__arrow">›</span>
          </Link>
          <Link href="/random" className="encounter">
            <span className="encounter__title">偶然の一頁</span>
            <span className="encounter__desc">知らない誰かの、ある一日をひらく。</span>
            <span className="encounter__arrow">›</span>
          </Link>
        </div>
      </main>
    </>
  );
}

function Welcome() {
  const [sample, setSample] = useState<PublicEntry | null>(null);
  useEffect(() => {
    api<{ entry: PublicEntry | null }>("GET", "/api/random").then((r) => setSample(r.entry)).catch(() => {});
  }, []);
  return (
    <>
      <Masthead />
      <main className="page fade-in">
        <div className="hero">
          <p className="hero__title">
            自分の一年を、一冊の本に。
            <br />
            そして、誰かの一年を読む。
          </p>
          <p className="hero__lead">
            一日にひとつ、文章を綴る。
            <br />
            ひらいた日だけが、誰かに読まれる。
          </p>
          <Link href="/login" className="seal-btn">
            はじめる
          </Link>
        </div>
        {sample && (
          <>
            <h2 className="rubric">ある日の一節</h2>
            <Link href={`/@${sample.author.handle}/${sample.date}`} className="excerpt">
              <p className="excerpt__text">{sample.content.replace(/\n{2,}/g, "\n")}</p>
              <span className="excerpt__by">
                {monthDay(sample.date)}・{sample.author.display_name}
              </span>
            </Link>
          </>
        )}
      </main>
    </>
  );
}
