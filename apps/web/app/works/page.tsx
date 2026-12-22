"use client";

import Link from "next/link";
import { Cover } from "@/components/Cover";
import { Gate } from "@/components/Gate";
import { Shell } from "@/components/Masthead";
import type { OwnWork, Profile } from "@/lib/api";
import { CONFIG } from "@/lib/config";
import { dayNumber, monthDay, todayIn } from "@/lib/dates";
import { useMyWorks, workTitle } from "@/lib/works";

/** 書いている作品の一覧。表紙をさわると、その本が開く */
export default function WorksPage() {
  return (
    <Shell>
      <Gate>{({ profile }) => <Works profile={profile} />}</Gate>
    </Shell>
  );
}

function Works({ profile }: { profile: Profile }) {
  const { works, failed, reload } = useMyWorks();
  return (
    <main className="page fade-in">
      <section className="greeting">
        <h1 className="greeting__date">書いている作品</h1>
      </section>
      {failed ? (
        <button type="button" className="btn btn--ghost" onClick={reload}>
          もう一度ひらく
        </button>
      ) : !works ? (
        <div className="loading">ひらいています</div>
      ) : (
        <>
          <ul className="works">
            {works.map((w) => (
              <li key={w.id} className="works__own">
                <Link href={`/w/${w.id}`} className="work">
                  <Cover id={w.id} title={w.title} />
                  <span className="work__body">
                    <span className="work__title">{workTitle(w)}</span>
                    <span className="work__sub">{progress(w, profile.timezone)}</span>
                    <span className="pile" aria-hidden>
                      <i style={{ width: `${Math.min(100, (w.chars / CONFIG.bookChars) * 100)}%` }} />
                    </span>
                    <span className="work__meta">
                      {w.chars.toLocaleString()}字・{w.visibility === "public" ? "公開中" : "非公開"}
                      {w.cheers > 0 && `・${w.cheers}人が楽しみに`}
                    </span>
                  </span>
                </Link>
                <Link href={`/w/${w.id}/edit`} className="works__edit">
                  表紙と設定
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/works/new" className="btn btn--ghost btn--block" style={{ marginTop: "1.2rem" }}>
            新しい作品をはじめる
          </Link>
        </>
      )}
    </main>
  );
}

function progress(w: OwnWork, tz: string) {
  const day = dayNumber(w.start_date, todayIn(tz));
  if (day < 1) return `${monthDay(w.start_date)}にはじまる`;
  if (day > w.days) return `${w.days}日を終えた・${w.written}日書いた`;
  return `今日は第${day}日・${w.written}日書いた`;
}
