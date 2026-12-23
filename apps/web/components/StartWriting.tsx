"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { insideApp, isApple } from "@/lib/browser";
import { startGuest } from "@/lib/entry";
import { copyText } from "@/lib/files";
import { useSession } from "@/lib/session";
import { type Span } from "@/lib/span";
import { SpanChoice } from "./PeriodForm";

/** 登録せずに、すぐ書きはじめる。アプリの中のブラウザなら、書く前に外のブラウザへ案内する */
export function StartWriting({ primary = true }: { primary?: boolean }) {
  const { refresh } = useSession();
  const router = useRouter();
  const [app, setApp] = useState<ReturnType<typeof insideApp>>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [span, setSpan] = useState<Span>("week");
  useEffect(() => setApp(insideApp()), []);
  const start = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await startGuest();
      const { works } = await api<{ works: unknown[] }>("GET", "/api/me/works");
      if (!works.length) await api("POST", "/api/me/works", { period: span });
      await refresh();
      router.replace("/");
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  if (app) return <OutsideFirst app={app} onAnyway={() => setApp(null)} />;
  return (
    <>
      <SpanChoice span={span} onPick={setSpan} compact />
      <button type="button" className={`btn ${primary ? "btn--primary" : "btn--ghost"}`} disabled={busy} onClick={start}>
        {busy ? "用意しています" : "書いてみる"}
      </button>
      {failed && (
        <p className="error" role="alert">
          はじめられませんでした。つながっているところで、もう一度お試しください。
        </p>
      )}
      <p className="faint small start-note">
        長さは、あとから変えられます。登録なしで、すぐに書けます。登録するまでは、このブラウザでだけ開けます。ブラウザのデータを消したときや、60日ほど開かなかったときは、開けなくなります。
      </p>
      <Agreement />
    </>
  );
}

export function Agreement() {
  return (
    <p className="faint small start-note">
      はじめると、<Link href="/terms" className="inline-link">利用規約</Link>と<Link href="/privacy" className="inline-link">プライバシーポリシー</Link>に同意したことになります。
    </p>
  );
}

/** アプリの中のブラウザで開いている人へ */
export function OutsideFirst({ app, onAnyway }: { app: "line" | "other"; onAnyway?: () => void }) {
  const [note, setNote] = useState("");
  const name = isApple() ? "Safari" : "Chrome";
  const here = `${location.origin}/`;
  return (
    <div className="panel outside">
      <p className="outside__title">{name}で開いてください</p>
      <p className="muted small">いまは、ほかのアプリの中で開いています。ここで書いた本は、{name}には引き継げず、あとから残せないことがあります。</p>
      {app === "line" ? (
        // LINE は、この印の付いた住所をいつものブラウザで開く
        <a className="btn btn--primary btn--block" href={`${here}?openExternalBrowser=1`}>
          {name}で開く
        </a>
      ) : (
        <>
          <p className="small">画面の「…」や共有のボタンから「{isApple() ? "Safariで開く" : "ブラウザで開く"}」を選ぶか、アドレスを写して{name}に貼り付けてください。</p>
          <button type="button" className="btn btn--primary btn--block" onClick={async () => setNote((await copyText(here)) ? "写しました" : `写せませんでした。${here} を${name}で開いてください`)}>
            アドレスを写す
          </button>
        </>
      )}
      <p className="field__hint" role="status">
        {note}
      </p>
      {onAnyway && (
        <button type="button" className="text-btn" onClick={onAnyway}>
          このまま試しに書く
        </button>
      )}
    </div>
  );
}
