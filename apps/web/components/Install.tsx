"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { insideApp, installed, isApple } from "@/lib/browser";
import { useSession } from "@/lib/session";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Android などで、ブラウザが「入れられます」と知らせてくる。画面が出るより先に来ることがあるので、覚えておく */
let offer: InstallEvent | null = null;
const waiting = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e as InstallEvent;
    waiting.forEach((f) => f());
  });
}

/** 「私」の画面：ホーム画面に置いて、アプリのように開く */
export function Install() {
  const { guest } = useSession();
  const [how, setHow] = useState<"ios" | "button" | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const look = () => setHow(installed() || insideApp() ? null : offer ? "button" : isApple() && navigator.maxTouchPoints > 0 ? "ios" : null);
    look();
    waiting.add(look);
    return () => void waiting.delete(look);
  }, []);
  if (!how) return null;
  const press = async () => {
    if (how === "ios" || !offer) return setOpen(!open);
    await offer.prompt();
    if ((await offer.userChoice).outcome === "accepted") {
      offer = null;
      setHow(null);
    }
  };
  return (
    <>
      <h2 className="section-title">ホーム画面に置く</h2>
      <p className="muted small">アプリのように、すぐ開いて書けます。電波のないところでも書けます。</p>
      {how === "ios" && guest ? (
        // iPhone では、ホーム画面のものと Safari とで記録が分かれる
        <p className="small">
          ホーム画面から開くと、いまのSafariとは別のものとして始まります。先に<Link href="/keep" className="inline-link">この本を残す</Link>と、ホーム画面のほうでも続きを書けます。
        </p>
      ) : (
        <button type="button" className="btn btn--ghost btn--block" aria-expanded={how === "ios" ? open : undefined} onClick={press}>
          {how === "ios" ? "置き方を見る" : "ホーム画面に置く"}
        </button>
      )}
      {open && (
        <ol className="keep-list" style={{ marginTop: "0.8rem" }}>
          <li>Safariの共有ボタン（四角から上向きの矢印）を押す。見あたらなければ「…」の中にあります。</li>
          <li>「ホーム画面に追加」を選ぶ。</li>
          <li>ホーム画面のアイコンから開き、Face IDや指紋で本をひらく（はじめの一度だけ）。</li>
        </ol>
      )}
    </>
  );
}
