"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Masthead } from "@/components/Masthead";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function LoginPage() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { refresh } = useSession();
  const router = useRouter();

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
      await refresh();
      router.replace("/");
    } catch (err) {
      const code = err instanceof ApiError ? String(err.body?.code ?? err.code) : "";
      setError(
        /USER_ALREADY_EXISTS/.test(code)
          ? "このメールアドレスはすでに使われています"
          : /PASSWORD_TOO_SHORT/.test(code)
            ? "合言葉は8文字以上にしてください"
            : mode === "in"
              ? "メールアドレスか合言葉が違います"
              : "はじめられませんでした",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Masthead />
      <main className="page fade-in">
        <div className="hero" style={{ margin: "10vh 0 2.4rem" }}>
          <p className="hero__title">{mode === "in" ? "ふたたび、ひらく" : "一冊目を、はじめる"}</p>
        </div>
        <form onSubmit={submit} noValidate>
          <label className="field">
            <span className="field__label">メールアドレス</span>
            <input className="field__input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="field">
            <span className="field__label">合言葉</span>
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
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "2rem" }}>
            <button type="button" className="text-btn small" onClick={() => setMode(mode === "in" ? "up" : "in")}>
              {mode === "in" ? "はじめての方" : "すでに本をお持ちの方"}
            </button>
            <button type="submit" className="seal-btn" disabled={busy || !email || password.length < 8}>
              {mode === "in" ? "ひらく" : "はじめる"}
            </button>
          </div>
        </form>
        <p className="faint small" style={{ marginTop: "3rem", lineHeight: 2 }}>
          実名は必要ありません。書いた文章は、ひらかない限りあなただけのものです。
        </p>
      </main>
    </>
  );
}
