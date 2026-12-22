"use client";

import Link from "next/link";
import { Shell } from "@/components/Masthead";
import { MyBook } from "@/components/MyBook";
import type { Profile } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useMyWorks } from "@/lib/works";

/** ひらくと、書いている本が机の上にある。さわると今日の頁が開く */
export default function Home() {
  const { status, userId, profile } = useSession();
  if (status === "loading") return <div className="loading">ひらいています</div>;
  if (status === "anonymous") return <Welcome />;
  if (!profile || !userId) {
    return (
      <Door title="まず、書き手の名前を。">
        <Link href="/me" className="btn btn--primary">
          名前を決める
        </Link>
      </Door>
    );
  }
  return <Desk userId={userId} profile={profile} />;
}

function Desk({ userId, profile }: { userId: string; profile: Profile }) {
  const { works, current, failed, reload } = useMyWorks();
  if (failed) {
    return (
      <Door title="本をひらけませんでした">
        <button type="button" className="btn btn--ghost" onClick={reload}>
          もう一度
        </button>
      </Door>
    );
  }
  if (!works) return <div className="loading">ひらいています</div>;
  if (!current) {
    return (
      <Door title="最初の作品を、はじめる。" lead="小説でも、エッセイでも。一日280字ほどを365日続けると、文庫本一冊の長さになります。">
        <Link href="/works/new" className="btn btn--primary">
          作品をはじめる
        </Link>
      </Door>
    );
  }
  return <MyBook userId={userId} profile={profile} work={current} opening="tap" />;
}

function Welcome() {
  return (
    <Door
      title={
        <>
          365日かけて、
          <br />
          一冊を書く。
        </>
      }
      lead={
        <>
          小説でも、エッセイでも。毎日すこしずつ積み上げる。
          <br />
          見せるかどうかは、自分で決められる。
        </>
      }
    >
      <Link href="/login" className="btn btn--primary">
        はじめる
      </Link>
    </Door>
  );
}

function Door({ title, lead, children }: { title: React.ReactNode; lead?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Shell>
      <main className="page fade-in">
        <div className="hero">
          <p className="hero__title">{title}</p>
          {lead && <p className="hero__lead">{lead}</p>}
          {children}
        </div>
      </main>
    </Shell>
  );
}
