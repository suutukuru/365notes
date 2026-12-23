"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Shell } from "@/components/Masthead";
import { ProfileForm } from "@/components/ProfileForm";
import { RecoveryCode } from "@/components/RecoveryCode";
import { OutsideFirst } from "@/components/StartWriting";
import { api } from "@/lib/api";
import { insideApp } from "@/lib/browser";
import { afterLogin, markCame, setAfterLogin, type AfterLogin } from "@/lib/entry";
import { createKey, KEY_MESSAGE } from "@/lib/keys";
import { useSession } from "@/lib/session";
import { Loading } from "@/components/Loading";

/** 登録する：顔や指紋の鍵 → 復旧コード → 書き手の名前。途中でやめても、次は続きから */
export default function KeepPage() {
  const { status, guest, recovery, named, profile, refresh } = useSession();
  const router = useRouter();
  // 画面が出るのは入っているかを確かめてからなので、はじめから読んでよい
  const [after] = useState<AfterLogin | null>(afterLogin);
  const [app, setApp] = useState<ReturnType<typeof insideApp>>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setApp(insideApp());
  }, []);

  const step = guest ? 1 : !recovery ? 2 : !named ? 3 : 4;
  const leave = async () => {
    if (after?.cheer) await api("PUT", `/api/me/cheers/${after.cheer}`).catch(() => {});
    setAfterLogin(null);
    router.replace(after?.to ?? "/works");
  };
  useEffect(() => {
    if (status === "anonymous") router.replace("/login");
    else if (status === "authenticated" && step === 4) void leave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, step]);

  const keep = async () => {
    setBusy(true);
    setError(null);
    const r = await createKey();
    if (r === "ok") {
      markCame();
      await refresh();
    } else setError(KEY_MESSAGE[r]);
    setBusy(false);
  };

  if (status !== "authenticated" || step === 4) return <Loading />;
  return (
    <Shell>
      <main className="page fade-in" key={step}>
        <p className="faint small steps">{step}／3</p>
        {step === 1 && (
          <>
            <section className="greeting">
              <h1 className="greeting__date">登録する</h1>
              <p className="greeting__sub">{after?.why ?? "登録すると、ブラウザのデータを消しても、端末を替えても、この本を開けます。"}</p>
            </section>
            {app ? (
              <OutsideFirst app={app} />
            ) : (
              <>
                <ul className="keep-list">
                  <li>ここまで書いた本は、そのまま引き継がれます。</li>
                  <li>メールアドレスもパスワードも要りません。</li>
                  <li>ほかの端末でも続きを書け、作品を公開できるようになります。</li>
                </ul>
                <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={keep}>
                  {busy ? "確かめています" : "Face IDや指紋で登録する"}
                </button>
                <p className="field__hint">顔や指紋の情報は端末の中だけで使われ、ここには届きません。画面のロックの番号でも登録できます。</p>
              </>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <p style={{ textAlign: "center", marginTop: "1.6rem" }}>
              <Link href="/login" className="text-btn">
                登録したことがある方：ログイン ›
              </Link>
            </p>
          </>
        )}
        {step === 2 && (
          <>
            <section className="greeting">
              <h1 className="greeting__date">復旧コードを控える</h1>
              <p className="greeting__sub">{busy ? "" : "登録できました。あとは、もしものときの備えです。"}</p>
            </section>
            <RecoveryCode onDone={refresh} />
          </>
        )}
        {step === 3 && (
          <>
            <ProfileForm initial={profile} isNew onDone={refresh} />
            {profile && (
              <p style={{ textAlign: "center", marginTop: "1rem" }}>
                <button type="button" className="text-btn" onClick={leave}>
                  あとで決める（公開するときに要ります）
                </button>
              </p>
            )}
          </>
        )}
      </main>
    </Shell>
  );
}
