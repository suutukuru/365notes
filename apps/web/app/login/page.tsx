"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Shell } from "@/components/Masthead";
import { Agreement, OutsideFirst } from "@/components/StartWriting";
import { api, ApiError } from "@/lib/api";
import { insideApp } from "@/lib/browser";
import { afterLogin, cameBefore, markCame, setAfterLogin, startGuest, type AfterLogin } from "@/lib/entry";
import { KEY_MESSAGE, openWithKey } from "@/lib/keys";
import { useSession } from "@/lib/session";
import { sendLeftovers } from "@/lib/usePart";
import { Loading } from "@/components/Loading";

/** ログイン（登録した本を開く）。公開などの途中で登録が要るときは、ここから登録もできる */
export default function LoginPage() {
  const { status, guest, userId, refresh } = useSession();
  const router = useRouter();
  const [known, setKnown] = useState(false);
  // 画面が出るのは入っているかを確かめてからなので、はじめから読んでよい
  const [after] = useState<AfterLogin | null>(afterLogin);
  const [app, setApp] = useState<ReturnType<typeof insideApp>>(null);
  const [byCode, setByCode] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setKnown(cameBefore());
    setApp(insideApp());
  }, []);
  // もう入っている人が来たら、元の場所へ（登録せずに書いている人は、前の本をひらきに来ている）
  useEffect(() => {
    if (status === "authenticated" && !guest && !busy) router.replace(afterLogin()?.to ?? "/");
  }, [status, guest, busy, router]);

  const enter = async (how: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    try {
      // いま書いている本もいっしょに移る。この端末にだけある文を、先に送っておく
      const left = userId && guest ? await sendLeftovers(userId) : 0;
      const why = left ? "まだ保存できていないページがあります。つながっているところでそのページを開き、保存されたのを確かめてから、もう一度お試しください。" : await how();
      if (why) {
        setError(why);
        return setBusy(false);
      }
      markCame();
      if (after?.cheer) await api("PUT", `/api/me/cheers/${after.cheer}`).catch(() => {});
      setAfterLogin(null);
      await refresh();
      router.replace(after?.to ?? "/");
    } catch {
      setError(KEY_MESSAGE.failed);
      setBusy(false);
    }
  };
  const withKey = () =>
    enter(async () => {
      const r = await openWithKey();
      return r === "ok" ? null : KEY_MESSAGE[r];
    });
  const withCode = (e: React.FormEvent) => {
    e.preventDefault();
    void enter(async () => {
      try {
        await api("POST", "/api/auth/recovery/sign-in", { code });
        return null;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return "コードが違います。もう一度確かめてください。";
        if (err instanceof ApiError && err.status === 429) return "何度も試したので、すこし止めています。一分ほどおいてお試しください。";
        throw err;
      }
    });
  };
  const register = async () => {
    setBusy(true);
    setError(null);
    try {
      await startGuest();
      await refresh();
      router.replace("/keep");
    } catch {
      setError(KEY_MESSAGE.failed);
      setBusy(false);
    }
  };

  if (status === "loading") return <Loading />;
  const failure = error && (
    <p className="error" role="alert">
      {error}
    </p>
  );
  const back = (
    <section className="door-choice">
      {after && !guest && !known && <h2 className="section-title">登録したことがある方</h2>}
      {guest && <p className="muted small">いま書いている本も、いっしょに移ります。</p>}
      {byCode ? (
        <form onSubmit={withCode}>
          <label className="field">
            <span className="field__label">復旧コード</span>
            <input className="field__input recovery-input" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" />
            <span className="field__hint">登録したときに控えた、20文字のコードです。</span>
          </label>
          {failure}
          <button type="submit" className="btn btn--primary btn--block" disabled={busy || code.length < 20}>
            復旧コードでログイン
          </button>
        </form>
      ) : (
        <>
          <button type="button" className={`btn btn--block ${known || guest || !after ? "btn--primary" : "btn--ghost"}`} disabled={busy} onClick={withKey}>
            Face IDや指紋でログイン
          </button>
          {failure}
        </>
      )}
      <p style={{ textAlign: "center", marginTop: "0.9rem" }}>
        <button type="button" className="text-btn" onClick={() => (setByCode(!byCode), setError(null))}>
          {byCode ? "Face IDや指紋でログインする ›" : "復旧コードを使う ›"}
        </button>
      </p>
    </section>
  );
  const start = !guest && (
    <section className="door-choice" style={{ textAlign: "center" }}>
      {(known || !after) && <h2 className="section-title">はじめての方</h2>}
      {!after ? (
        <>
          <Link href="/" className="btn btn--ghost btn--block">
            登録しないで書きはじめる
          </Link>
          <p className="faint small start-note">登録は、書きはじめたあとで「私」からできます。</p>
        </>
      ) : app ? (
        <OutsideFirst app={app} />
      ) : (
        <>
          <button type="button" className={`btn btn--block ${known ? "btn--ghost" : "btn--primary"}`} disabled={busy} onClick={register}>
            登録する
          </button>
          <p className="faint small start-note">メールアドレスもパスワードも要りません。</p>
          <Agreement />
        </>
      )}
    </section>
  );

  return (
    <Shell>
      <main className="page fade-in">
        <div className="hero" style={{ margin: "6vh 0 1.8rem" }}>
          <p className="hero__title">{after && !guest && !known ? "登録する" : "ログイン"}</p>
          <p className="small">{after?.why ?? "登録した本を開いて、続きを書けます。メールアドレスやパスワードは使いません。"}</p>
        </div>
        {known || guest || !after ? (
          <>
            {back}
            {start}
          </>
        ) : (
          <>
            {start}
            {back}
          </>
        )}
        <p className="faint small" style={{ marginTop: "1.6rem", lineHeight: 2, textAlign: "center" }}>
          書いた文章は、自分で公開するまで、ほかの利用者からは見えません。
        </p>
      </main>
    </Shell>
  );
}
