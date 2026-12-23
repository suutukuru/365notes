"use client";

import Link from "next/link";
import { Shell } from "@/components/Masthead";
import { KeepSuggestion } from "@/components/GuestNote";
import { MyBook } from "@/components/MyBook";
import { StartWriting } from "@/components/StartWriting";
import type { Profile } from "@/lib/api";
import { cameBefore } from "@/lib/entry";
import { useSession } from "@/lib/session";
import { useMyWorks } from "@/lib/works";
import { Loading } from "@/components/Loading";

/** ひらくと、そのまま続きを書ける */
export default function Home() {
  const { status, userId, profile } = useSession();
  if (status === "loading") return <Loading />;
  if (status === "anonymous") return <Welcome />;
  if (!profile || !userId) {
    return (
      <Door title="まず、書き手の名前を。">
        <Link href="/keep" className="btn btn--primary">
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
  if (!works) return <Loading />;
  if (!current && works.length)
    return (
      <Door title="書きかけの作品は、ありません。" lead="これまでの作品は、「自分の本」からいつでも読めます。期間が終わった作品も、期間をのばせばまた書けます。">
        <Link href="/works/new" className="btn btn--primary">
          新しい作品をはじめる
        </Link>
      </Door>
    );
  if (!current) {
    return (
      <Door title="最初の作品を、はじめる。" lead="小説でも、エッセイでも。7日の短い一冊からでも、はじめられます。">
        <Link href="/works/new" className="btn btn--primary">
          作品をはじめる
        </Link>
      </Door>
    );
  }
  return (
    <>
      <MyBook userId={userId} profile={profile} work={current} />
      <KeepSuggestion written={current.written} />
    </>
  );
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
          小説でも、エッセイでも。
          <br />
          「365日」は、いちばん長い一冊のこと。
          <br />
          7日や1ヶ月の短い本から、はじめられます。
        </>
      }
    >
      {/* 前に登録した端末なら、ログインを先に */}
      {cameBefore() ? (
        <>
          <Link href="/login" className="btn btn--primary">
            ログインして、続きを書く
          </Link>
          <h2 className="section-title">新しくはじめる</h2>
          <StartWriting primary={false} />
        </>
      ) : (
        <>
          <StartWriting />
          <p style={{ marginTop: "1.2rem" }}>
            <Link href="/login" className="text-btn">
              登録したことがある方：ログイン ›
            </Link>
          </p>
        </>
      )}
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
