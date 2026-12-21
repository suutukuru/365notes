"use client";

import Link from "next/link";
import { Shell } from "@/components/Masthead";
import { monthDay, todayIn } from "@/lib/dates";
import { useSession } from "@/lib/session";

/** 読む：誰かの文章に出会う入口 */
export default function DiscoverPage() {
  const { profile } = useSession();
  const today = todayIn(profile?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  return (
    <Shell>
      <main className="page fade-in">
        <section className="greeting">
          <h1 className="greeting__date">誰かの一年を読む</h1>
          <p className="greeting__sub">人ではなく、文章から出会う。</p>
        </section>
        <div className="encounters">
          <Link href={`/day/${today}`} className="encounter">
            <span className="encounter__icon">同</span>
            <span className="encounter__body">
              <span className="encounter__title">今日と同じ日の文章</span>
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
        <p className="faint small" style={{ marginTop: "2rem", lineHeight: 2 }}>
          気になった文章の奥付から、書いた人の本へ。その人の一年を、暦から辿れます。
        </p>
      </main>
    </Shell>
  );
}
