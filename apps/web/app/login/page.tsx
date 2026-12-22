"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Shell } from "@/components/Masthead";
import { api, ApiError } from "@/lib/api";
import { afterLogin, cameBefore, markCame, setAfterLogin, type AfterLogin } from "@/lib/entry";
import { useSession } from "@/lib/session";

export default function LoginPage() {
  const [mode, setMode] = useState<"in" | "up">("up");
  const [after, setAfter] = useState<AfterLogin | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { status, refresh } = useSession();
  const router = useRouter();

  useEffect(() => {
    // この端末で前に入ったことがあれば、ログインのほうを開いておく
    if (cameBefore()) setMode("in");
    setAfter(afterLogin());
  }, []);
  // もう入っている人が来たら、元の場所へ
  useEffect(() => {
    if (status === "authenticated" && !busy) router.replace(afterLogin()?.to ?? "/");
  }, [status, busy, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "up") {
        // 表示名はあとでプロフィールに書く。認証側の name にはメールの前半を仮に入れる
        await api("POST", "/api/auth/sign-up/email", { email, password, name: email.split("@")[0] });
      } else {
        await api("POST", "/api/auth/sign-in/email", { email, password });
      }
      markCame();
      if (after?.cheer) await api("PUT", `/api/me/cheers/${after.cheer}`).catch(() => {});
      setAfterLogin(null);
      await refresh();
      router.replace(after?.to ?? "/");
    } catch (err) {
      const code = err instanceof ApiError ? String(err.body?.code ?? err.code) : "";
      setError(
        /USER_ALREADY_EXISTS/.test(code)
          ? "このメールアドレスはすでに使われています"
          : /PASSWORD_TOO_SHORT/.test(code)
            ? "パスワードは8文字以上にしてください"
            : mode === "in"
              ? "メールアドレスかパスワードが違います"
              : "はじめられませんでした",
      );
      setBusy(false);
    }
  };

  return (
    <Shell>
      <main className="page fade-in">
        <div className="hero" style={{ margin: "6vh 0 1.8rem" }}>
          <p className="hero__title">{mode === "in" ? "おかえりなさい" : "一冊目を、はじめる"}</p>
        </div>
        {after && (
          <p className="small" style={{ textAlign: "center", marginBottom: "1.2rem" }}>
            {after.why}
          </p>
        )}
        <form onSubmit={submit} noValidate className="panel" style={{ padding: "1.4rem 1.2rem 1.2rem" }}>
          <label className="field">
            <span className="field__label">メールアドレス</span>
            <input className="field__input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="field">
            <span className="field__label">パスワード</span>
            <input
              className="field__input"
              type="password"
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
            {mode === "up" && <span className="field__hint">8文字以上</span>}
          </label>
          {error && <p className="error">{error}</p>}
          <button type="submit" className="btn btn--primary btn--block" style={{ marginTop: "0.6rem" }} disabled={busy || !email || password.length < 8}>
            {mode === "in" ? "ログイン" : "登録してはじめる"}
          </button>
        </form>
        <p style={{ textAlign: "center", marginTop: "1.2rem" }}>
          <button type="button" className="text-btn" onClick={() => setMode(mode === "in" ? "up" : "in")}>
            {mode === "in" ? "はじめての方はこちら ›" : "すでに本をお持ちの方 ›"}
          </button>
        </p>
        {mode === "up" && (
          <p className="small" style={{ marginTop: "1rem", textAlign: "center" }}>
            登録する前に、<Link href="/terms" className="inline-link">利用規約</Link>と<Link href="/privacy" className="inline-link">プライバシーポリシー</Link>をお読みください。
          </p>
        )}
        <p className="faint small" style={{ marginTop: "1.6rem", lineHeight: 2, textAlign: "center" }}>
          実名は必要ありません。書いた文章は、自分で公開するまで、ほかの利用者からは見えません。
        </p>
      </main>
    </Shell>
  );
}
