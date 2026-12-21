"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Shell } from "@/components/Masthead";
import { api, type PublicEntry } from "@/lib/api";
import { isValidDate, monthDay, parts, weekday } from "@/lib/dates";

function shift(date: string, days: number) {
  const { y, m, d } = parts(date);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 同じ日（投稿対象日）に書かれた、誰かの文章。順番は毎回シャッフル */
export default function SameDayPage() {
  const { date } = useParams<{ date: string }>();
  const valid = isValidDate(date);
  const [entries, setEntries] = useState<PublicEntry[] | null>(null);
  useEffect(() => {
    setEntries(null);
    if (!valid) return setEntries([]);
    api<{ entries: PublicEntry[] }>("GET", `/api/days/${date}`).then((r) => setEntries(r.entries)).catch(() => setEntries([]));
  }, [date, valid]);

  return (
    <Shell>
      <main className="page fade-in">
        {valid && (
          <div className="cal-head">
            <Link href={`/day/${shift(date, -1)}`} className="cal__arrow" aria-label="前の日">
              ‹
            </Link>
            <div style={{ textAlign: "center" }}>
              <span className="eyebrow">ON THIS DAY</span>
              <h1 className="cal-head__title">
                {monthDay(date)}
                <small>{weekday(date)}</small>
              </h1>
              <p className="faint small" style={{ margin: 0 }}>
                {date.slice(0, 4)}年・同じ日の文章
              </p>
            </div>
            <Link href={`/day/${shift(date, 1)}`} className="cal__arrow" aria-label="次の日">
              ›
            </Link>
          </div>
        )}
        {entries === null ? (
          <div className="loading">ひらいています</div>
        ) : entries.length === 0 ? (
          <p className="empty-note">
            この日に公開された文章は、まだありません。
            <br />
            <Link href="/random" className="text-btn">
              偶然の一頁をひらく ›
            </Link>
          </p>
        ) : (
          <div className="excerpts">
            {entries.map((e) => (
              <Link key={e.author.handle} href={`/@${e.author.handle}/${e.date}`} className="excerpt">
                <p className="excerpt__text">{e.content.replace(/\n{2,}/g, "\n")}</p>
                <span className="excerpt__by">
                  <span className="avatar">{Array.from(e.author.display_name)[0]}</span>
                  {e.author.display_name}
                  {e.writing_direction === "vertical" && <span className="excerpt__dir">縦書き</span>}
                  <span className="faint" style={{ marginLeft: "auto" }}>
                    {e.char_count.toLocaleString()}字
                  </span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </main>
    </Shell>
  );
}
