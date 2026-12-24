"use client";

import Link from "next/link";
import type { OwnWork, Profile } from "@/lib/api";
import { CONFIG } from "@/lib/config";
import { dayNumber, monthDay, todayIn } from "@/lib/dates";
import { useMyWorks, workTitle } from "@/lib/works";
import { Cover } from "./Cover";
import { GuestNote, KeepSuggestion } from "./GuestNote";
import { Loading } from "./Loading";

/** 自分の本の一覧。本をさわると、そのまま今日の分（続き）を書く画面へ。目次や公開・設定は「詳細」から */
export function MyWorks({ userId, profile }: { userId: string; profile: Profile }) {
  const { works, failed, offline, reload } = useMyWorks(userId);
  return (
    <main className="page fade-in">
      <section className="greeting">
        <h1 className="greeting__date">自分の本</h1>
      </section>
      <GuestNote />
      {offline && (
        <p className="offline-note" role="status">
          つながっていないか、電波が弱いようです。このまま書けます。書いた文はこの端末に残り、つながったら自動で保存されます。
        </p>
      )}
      {failed ? (
        <button type="button" className="btn btn--ghost" onClick={reload}>
          もう一度ひらく
        </button>
      ) : !works ? (
        <Loading />
      ) : (
        <>
          <ul className="works">
            {works.map((w) => (
              <li key={w.id} className="works__own">
                <Link href={writable(w, profile.timezone) ? `/w/${w.id}` : `/w/${w.id}/toc`} className="work">
                  <Cover id={w.id} title={w.title} />
                  <span className="work__body">
                    <span className="work__title">{workTitle(w)}{w.finished_at && <span className="badge">完結</span>}</span>
                    <span className="work__sub">{progress(w, profile.timezone)}</span>
                    <span className="pile" aria-hidden>
                      <i style={{ width: `${Math.min(100, (w.chars / CONFIG.bookChars) * 100)}%` }} />
                    </span>
                    <span className="work__meta">
                      {w.chars.toLocaleString()}字・{w.suspended ? "公開は停止中" : w.visibility === "private" ? "非公開" : w.released ? (w.dated ? `${w.released}日ぶん公開中` : w.released < w.written ? "一部を公開中" : "公開中") : "まだ公開していない"}
                      {w.cheers > 0 && `・${w.cheers}人が楽しみに`}
                    </span>
                    {writable(w, profile.timezone) && <span className="work__go">{w.dated ? "今日の分を書く" : w.written ? "続きを書く" : "書きはじめる"} ›</span>}
                  </span>
                </Link>
                <Link href={`/w/${w.id}/toc`} className="btn btn--ghost btn--small" aria-label={`${workTitle(w)}の詳細`}>
                  詳細
                </Link>
              </li>
            ))}
          </ul>
          {!works.length && <p className="empty-note">まだ本がありません。小説でも、エッセイでも、7日の短い一冊からはじめられます。</p>}
          <Link href="/works/new" className={`btn btn--block ${works.length ? "btn--ghost" : "btn--primary"}`} style={{ marginTop: "1.2rem" }}>
            新しい作品をはじめる
          </Link>
          <KeepSuggestion written={works.reduce((n, w) => n + w.written, 0)} />
        </>
      )}
    </main>
  );
}

function writable(w: OwnWork, tz: string) {
  if (w.finished_at) return false;
  if (!w.dated) return true;
  const day = dayNumber(w.start_date, todayIn(tz));
  return day >= 1 && day <= w.days;
}

function progress(w: OwnWork, tz: string) {
  if (w.finished_at) return w.dated ? `${w.written}日で書き終えた` : "書き終えた";
  const day = dayNumber(w.start_date, todayIn(tz));
  if (day < 1) return `${monthDay(w.start_date)}にはじまる`;
  if (!w.dated) return day > w.days ? `${w.days}日がたった` : `${w.days}日のうち${day}日目`;
  if (day > w.days) return `${w.days}日を終えた・${w.written}日書いた`;
  return `今日は第${day}日・${w.written}日書いた`;
}
