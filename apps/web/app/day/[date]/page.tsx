"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Masthead } from "@/components/Masthead";
import { api, type PublicEntry } from "@/lib/api";
import { fullDate, isValidDate } from "@/lib/dates";

/** 同じ日（投稿対象日）に書かれた、誰かの文章。順番は毎回シャッフル */
export default function SameDayPage() {
  const { date } = useParams<{ date: string }>();
  const [entries, setEntries] = useState<PublicEntry[] | null>(null);
  useEffect(() => {
    if (!isValidDate(date)) return setEntries([]);
    api<{ entries: PublicEntry[] }>("GET", `/api/days/${date}`).then((r) => setEntries(r.entries)).catch(() => setEntries([]));
  }, [date]);

  return (
    <>
      <Masthead />
      <main className="page fade-in">
        <h1 className="rubric" style={{ marginTop: "2rem" }}>
          {isValidDate(date) ? fullDate(date) : ""}
        </h1>
        <p className="muted small" style={{ textAlign: "center", marginTop: "-0.4rem", lineHeight: 2 }}>
          同じ日を、ほかの誰かはこう過ごした。
        </p>
        {entries === null ? (
          <div className="loading">ひらいています</div>
        ) : entries.length === 0 ? (
          <p className="empty-note">この日にひらかれた文章は、まだありません</p>
        ) : (
          <div className="excerpts">
            {entries.map((e) => (
              <Link key={e.author.handle} href={`/@${e.author.handle}/${e.date}`} className="excerpt">
                <p className="excerpt__text">{e.content.replace(/\n{2,}/g, "\n")}</p>
                <span className="excerpt__by">
                  {e.author.display_name}
                  {e.writing_direction === "vertical" && <span className="excerpt__dir">縦書き</span>}
                </span>
              </Link>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
