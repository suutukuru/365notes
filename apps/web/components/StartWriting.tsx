"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, type OwnWork } from "@/lib/api";
import { openMade } from "@/lib/works";
import { insideApp, isApple } from "@/lib/browser";
import { introduceTabs, startGuest } from "@/lib/entry";
import { copyText } from "@/lib/files";
import { useSession } from "@/lib/session";
import { forgetKept, useKept } from "@/lib/kept";
import { isSpan, SPANS, type Span } from "@/lib/span";
import { SpanChoice } from "./PeriodForm";

/** 登録せずに、すぐ書きはじめる。アプリの中のブラウザなら、書く前に外のブラウザへ案内する */
export function StartWriting({ primary = true }: { primary?: boolean }) {
  const { refresh } = useSession();
  const router = useRouter();
  const [app, setApp] = useState<ReturnType<typeof insideApp>>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [span, setSpan] = useKept<Span>("start:span", "week", isSpan);
  useEffect(() => setApp(insideApp()), []);
  const start = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await startGuest();
      const { works } = await api<{ works: unknown[] }>("GET", "/api/me/works");
      const made = works.length ? null : await api<{ work: OwnWork }>("POST", "/api/me/works", { period: span });
      if (made) openMade(made.work);
      forgetKept("start:");
      introduceTabs();
      await refresh();
      router.replace(made ? `/w/${made.work.id}` : "/");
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
        {busy ? "用意しています" : `${SPANS.find((s) => s.id === span)!.label}の本を書きはじめる`}
      </button>
      {failed && (
        <p className="error" role="alert">
          はじめられませんでした。つながっているところで、もう一度お試しください。
        </p>
      )}
      <GuestLimits />
      <p className="muted small start-note">
        押すと、あなたの本が一冊でき、そのまま書けます。登録は要りません。いまは無料です。長さはあとから変えられ、本ごと消すこともできます。
      </p>
      <Agreement />
    </>
  );
}

/** 登録しないで書くときに、知らないと困ること */
export function GuestLimits() {
  return (
    <div className="caution">
      <p className="caution__title">登録するまでは、このブラウザでだけ開けます</p>
      <p>60日ほど開かないか、ブラウザのデータを消すと、書いた本を開けなくなります。登録は、書きはじめたあとでいつでもできます。</p>
    </div>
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
      <p className="muted small">いまは、ほかのアプリの中で開いています。ここで書いた本は、{name}には引き継げず、あとから登録できないことがあります。</p>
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
