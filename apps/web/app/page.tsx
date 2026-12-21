"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Shell } from "@/components/Masthead";
import { SectionTitle } from "@/components/SectionTitle";
import { Shelf } from "@/components/Shelf";
import { api, type OwnDraft, type OwnEntry, type PublicEntry } from "@/lib/api";
import { monthDay, MONTH_NAMES, parts, todayIn, weekday } from "@/lib/dates";
import { useSession } from "@/lib/session";

interface Book {
  year: number;
  entries: number;
  public_entries: number;
  chars: number;
}

export default function Home() {
  const { status, profile } = useSession();
  if (status === "loading") return <div className="loading">ひらいています</div>;
  if (status === "anonymous") return <Welcome />;
  if (!profile) {
    return (
      <Shell>
        <main className="page">
          <div className="hero">
            <div className="hero__mark">綴</div>
            <p className="hero__title">まず、本の表紙を。</p>
            <Link href="/me" className="btn btn--primary">
              表紙をつくる
            </Link>
          </div>
        </main>
      </Shell>
    );
  }
  return <Study timezone={profile.timezone} />;
}

/** 書斎：今日・今年の本・本棚・出会い */
function Study({ timezone }: { timezone: string }) {
  const today = todayIn(timezone);
  const { y, m } = parts(today);
  const [todayEntry, setTodayEntry] = useState<{ entry: OwnEntry | null; draft: OwnDraft | null } | null>(null);
  const [books, setBooks] = useState<Book[] | null>(null);
  const [months, setMonths] = useState<number[] | null>(null);

  useEffect(() => {
    api("GET", `/api/me/entries/${today}`).then(setTodayEntry).catch(() => setTodayEntry({ entry: null, draft: null }));
    api<{ books: Book[] }>("GET", "/api/me/books").then((r) => setBooks(r.books)).catch(() => setBooks([]));
    api<{ days: { date: string }[] }>("GET", `/api/me/calendar/${y}`)
      .then((r) => {
        const c = Array.from({ length: 12 }, () => 0);
        for (const d of r.days) c[Number(d.date.slice(5, 7)) - 1]!++;
        setMonths(c);
      })
      .catch(() => setMonths(Array(12).fill(0)));
  }, [today, y]);

  const thisBook = books?.find((b) => b.year === y);
  const shelf = books && !thisBook ? [{ year: y, entries: 0 }, ...books] : books;
  const written = todayEntry?.entry?.content ?? todayEntry?.draft?.content ?? "";
  const maxMonth = Math.max(...(months ?? [0]), 1);
  const daysInMonthMax = 31;

  return (
    <Shell>
      <main className="page fade-in">
        <section className="greeting">
          <span className="eyebrow">TODAY</span>
          <h1 className="greeting__date">
            {monthDay(today)}
            <small>{weekday(today)}曜日</small>
          </h1>
          <p className="greeting__sub">
            {y}年 {MONTH_NAMES[m - 1]}
          </p>
        </section>

        <section className="panel today-card">
          {todayEntry === null ? (
            <div style={{ height: "6.5rem" }} />
          ) : written ? (
            <>
              <span className="today-card__label">
                {todayEntry.entry ? (todayEntry.entry.visibility === "public" ? "今日の頁・公開中" : "今日の頁・非公開") : "今日の頁・書きかけ"}
              </span>
              <p className="today-card__excerpt">{written}</p>
              <div className="today-card__actions">
                <Link href={`/write/${today}`} className="btn btn--primary">
                  続きを書く
                </Link>
                {todayEntry.entry && (
                  <Link href={`/read/${today}`} className="btn btn--ghost">
                    本として読む
                  </Link>
                )}
              </div>
            </>
          ) : (
            <>
              <span className="today-card__label">今日の頁</span>
              <p className="today-card__prompt">今日は、どんな一日でしたか。</p>
              <div className="today-card__actions">
                <Link href={`/write/${today}`} className="btn btn--shu">
                  今日を綴る
                </Link>
              </div>
            </>
          )}
        </section>

        <SectionTitle en="THIS YEAR" aside={<Link href={`/book/${y}`}>暦をひらく ›</Link>}>
          {y}年の本
        </SectionTitle>
        <Link href={`/book/${y}`} className="panel" style={{ display: "block" }}>
          <div className="stats">
            <div>
              <strong>{thisBook?.entries ?? 0}</strong>
              <span>綴った日</span>
            </div>
            <div>
              <strong>{thisBook?.public_entries ?? 0}</strong>
              <span>公開した日</span>
            </div>
            <div>
              <strong>{(thisBook?.chars ?? 0).toLocaleString()}</strong>
              <span>字</span>
            </div>
          </div>
          <div className="yearbar" aria-label="月ごとの記録">
            {(months ?? Array(12).fill(0)).map((c: number, i: number) => (
              <div key={i} className={`yearbar__m ${i + 1 === m ? "is-current" : ""}`}>
                <div className="yearbar__bar">
                  <span style={{ height: c ? `max(3px, ${(c / Math.max(maxMonth, daysInMonthMax * 0.5)) * 100}%)` : 0 }} />
                </div>
                {i + 1}
              </div>
            ))}
          </div>
        </Link>

        <SectionTitle en="BOOKSHELF">本棚</SectionTitle>
        {shelf && <Shelf books={shelf} hrefFor={(yy) => `/book/${yy}`} />}

        <SectionTitle en="SOMEONE'S YEAR">誰かの一年</SectionTitle>
        <div className="encounters">
          <Link href={`/day/${today}`} className="encounter">
            <span className="encounter__icon">同</span>
            <span className="encounter__body">
              <span className="encounter__title">同じ日の文章</span>
              <span className="encounter__desc">{monthDay(today)}を、ほかの誰かはどう過ごしたか</span>
            </span>
            <span className="encounter__arrow">›</span>
          </Link>
          <Link href="/random" className="encounter">
            <span className="encounter__icon">偶</span>
            <span className="encounter__body">
              <span className="encounter__title">偶然の一頁</span>
              <span className="encounter__desc">知らない誰かの、ある一日をひらく</span>
            </span>
            <span className="encounter__arrow">›</span>
          </Link>
        </div>
      </main>
    </Shell>
  );
}

function Welcome() {
  const [sample, setSample] = useState<PublicEntry | null>(null);
  useEffect(() => {
    api<{ entry: PublicEntry | null }>("GET", "/api/random").then((r) => setSample(r.entry)).catch(() => {});
  }, []);
  return (
    <Shell>
      <main className="page fade-in">
        <div className="hero">
          <p className="hero__title">
            自分の一年を、一冊の本に。
            <br />
            誰かの一年を、読む。
          </p>
          <p className="hero__lead">
            一日にひとつ、文章を綴る。
            <br />
            公開した日だけが、誰かに読まれる。
          </p>
          <Link href="/login" className="btn btn--primary">
            はじめる
          </Link>
        </div>
        {sample && (
          <>
            <SectionTitle en="A PASSAGE">ある日の一節</SectionTitle>
            <Link href={`/@${sample.author.handle}/${sample.date}`} className="excerpt">
              <p className="excerpt__text">{sample.content.replace(/\n{2,}/g, "\n")}</p>
              <span className="excerpt__by">
                <span className="avatar">{Array.from(sample.author.display_name)[0]}</span>
                {sample.author.display_name}・{monthDay(sample.date)}
              </span>
            </Link>
          </>
        )}
      </main>
    </Shell>
  );
}
