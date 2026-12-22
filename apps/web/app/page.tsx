"use client";

import Link from "next/link";
import { Shell } from "@/components/Masthead";
import { MyBook } from "@/components/MyBook";
import { todayIn } from "@/lib/dates";
import { useSession } from "@/lib/session";

/** ひらいたら、自分の本が今日の頁で開いている。書くことがこのアプリの真ん中 */
export default function Home() {
  const { status, userId, profile } = useSession();
  if (status === "loading") return <div className="loading">ひらいています</div>;
  if (status === "anonymous") return <Welcome />;
  if (!profile || !userId) {
    return (
      <Shell>
        <main className="page">
          <div className="hero">
            <p className="hero__title">まず、本の表紙を。</p>
            <Link href="/me" className="btn btn--primary">
              表紙をつくる
            </Link>
          </div>
        </main>
      </Shell>
    );
  }
  const today = todayIn(profile.timezone);
  return <MyBook userId={userId} profile={profile} today={today} start={today} opening />;
}

function Welcome() {
  return (
    <Shell>
      <main className="page fade-in">
        <div className="hero">
          <p className="hero__title">
            一日にひとつ、綴る。
            <br />
            一年で、一冊の本になる。
          </p>
          <p className="hero__lead">
            書いたものは、はじめは自分だけのもの。
            <br />
            ひらくかどうかは、一頁ずつ決められる。
          </p>
          <Link href="/login" className="btn btn--primary">
            はじめる
          </Link>
        </div>
      </main>
    </Shell>
  );
}
