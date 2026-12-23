"use client";

import Link from "next/link";
import { Shell } from "@/components/Masthead";
import { MyWorks } from "@/components/MyWorks";
import { isOpeningMade } from "@/lib/works";
import { StartWriting } from "@/components/StartWriting";
import { cameBefore } from "@/lib/entry";
import { useSession } from "@/lib/session";
import { Loading } from "@/components/Loading";

/** はじめの画面：自分の本の一覧。まだ入っていなければ、紹介とはじめる口 */
export default function Home() {
  const { status, userId, profile } = useSession();
  if (status === "loading" || (status === "authenticated" && isOpeningMade())) return <Loading />;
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
  return (
    <Shell>
      <MyWorks userId={userId} profile={profile} />
    </Shell>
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
