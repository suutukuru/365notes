"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, ApiError, type OwnWork } from "@/lib/api";
import { loadWhole, parseBackup, restoreWork, toBackup, toText, type Whole } from "@/lib/backup";
import { copyText, fileName, saveFile, type Outcome } from "@/lib/files";
import { directionOf, useView } from "@/lib/view";
import { workTitle } from "@/lib/works";

const OUTCOME: Record<Outcome, string> = { saved: "書き出しました", cancelled: "", failed: "書き出せませんでした。もう一度お試しください" };
const stamp = () => new Intl.DateTimeFormat("en-CA").format(new Date());

/** 用意してから渡す：先に文を集めておき、渡すボタンはすぐに効くようにする（iOS の決まり） */
function usePrepared<T>(load: () => Promise<T | null>) {
  const [ready, setReady] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const prepare = async () => {
    setBusy(true);
    setNote("");
    try {
      const made = await load();
      setReady(made);
      if (!made) setNote("まだ何も書いていません");
    } catch {
      setNote("作れませんでした。つながっているところで、もう一度お試しください");
    } finally {
      setBusy(false);
    }
  };
  return { ready, busy, note, setNote, prepare };
}

/** 一つの作品を、本の形（PDF）か、テキストで書き出す */
export function ExportWork({ userId, work, author }: { userId: string; work: OwnWork; author: string }) {
  const text = usePrepared<Whole>(() => loadWhole(userId, work.id));
  const direction = directionOf(useView(), work.writing_direction);
  const [done, setDone] = useState(0);
  const book = usePrepared(async () => {
    setDone(0);
    const [whole, { toPdf }] = await Promise.all([loadWhole(userId, work.id), import("@/lib/bookPdf")]);
    if (!whole.parts.length) return null;
    return { kept: whole.kept, bytes: await toPdf(whole, { author, direction, onProgress: setDone }) };
  });
  const name = fileName(workTitle(work));
  return (
    <>
      <h2 className="section-title">書き出す</h2>
      {/* お試し版には、PDF に埋め込む書体を入れていない */}
      {process.env.NEXT_PUBLIC_DEMO !== "1" && <div className="keep">
        <h3 className="keep__name">本の形（PDF）</h3>
        {book.ready?.bytes ? (
          <button type="button" className="btn btn--primary" onClick={async () => book.setNote(OUTCOME[await saveFile(`${name}.pdf`, book.ready!.bytes, "application/pdf")])}>
            PDFを保存
          </button>
        ) : (
          <button type="button" className="btn btn--ghost" disabled={book.busy} onClick={book.prepare}>
            {book.busy ? (done ? `本にしています（${Math.round(done * 100)}％）` : "本にしています") : "PDFにする"}
          </button>
        )}
        <p className="field__hint" role="status">
          {book.note ||
            (book.ready
              ? `本ができました（${Math.max(0.1, book.ready.bytes.length / 1048576).toFixed(1)}MB）。${book.ready.kept ? "圏外のため、この端末に控えてある文で作りました。" : ""}`
              : `文庫の大きさで、表紙・目次・奥付も付きます。${direction === "vertical" ? "縦書き" : "横書き"}で作ります（読む画面と同じ向き）。`)}
        </p>
      </div>}
      <div className="keep">
        <h3 className="keep__name">テキスト</h3>
        {!text.ready ? (
          <button type="button" className="btn btn--ghost" disabled={text.busy} onClick={text.prepare}>
            {text.busy ? "文を集めています" : "テキストで書き出す"}
          </button>
        ) : (
          <>
            <p className="small">
              書いた文を、一つにまとめました。
              {text.ready.kept && "（圏外のため、この端末に控えてある文です）"}
            </p>
            <div className="row-actions">
              <button type="button" className="btn btn--primary" onClick={async () => text.setNote(OUTCOME[await saveFile(`${name}.txt`, toText(text.ready!), "text/plain")])}>
                ファイルに保存
              </button>
              <button type="button" className="btn btn--ghost" onClick={async () => text.setNote((await copyText(toText(text.ready!))) ? "写しました。メモなどに貼り付けられます" : "写せませんでした")}>
                全文をコピー
              </button>
            </div>
          </>
        )}
        <p className="field__hint" role="status">
          {text.note || "書いた順に並べます。"}
        </p>
      </div>
      <p className="field__hint">どちらにも、非公開のところや、まだ公開していない直しも入ります。</p>
    </>
  );
}

/** すべての作品のバックアップと、復元 */
export function Backup({ userId }: { userId: string }) {
  const { ready, busy, note, setNote, prepare } = usePrepared<Whole[]>(async () => {
    const { works } = await api<{ works: OwnWork[] }>("GET", "/api/me/works");
    const all: Whole[] = [];
    for (const w of works) all.push(await loadWhole(userId, w.id));
    return all;
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<ReturnType<typeof parseBackup>>(null);
  const [restoring, setRestoring] = useState(false);
  const [result, setResult] = useState("");

  const pick = async (f: File | undefined) => {
    setResult("");
    setFound(null);
    if (!f) return;
    const b = parseBackup(await f.text().catch(() => ""));
    if (!b?.works.length) setResult("このファイルからは復元できません。ここで保存したバックアップを選んでください");
    else setFound(b);
  };
  const restore = async () => {
    if (!found) return;
    setRestoring(true);
    let done = 0;
    let why = "";
    for (const w of found.works) {
      try {
        await restoreWork(w);
        done++;
      } catch (e) {
        why ||= e instanceof ApiError && e.code === "too_many_works" ? "作品の数が上限に達しています" : "通信か、ファイルの中身に問題があります";
      }
    }
    setRestoring(false);
    setFound(null);
    setResult(done === found.works.length ? `${done}作品を、新しい作品として足しました` : `${found.works.length}作品のうち${done}作品を足しました。残りは戻せませんでした（${why}）`);
  };

  return (
    <>
      <h2 className="section-title">バックアップ</h2>
      <div className="panel settings">
        <div className="settings__row">
          <span>
            すべての作品を保存
            <small className="field__hint">{ready ? `${ready.length}作品をまとめました${ready.some((w) => w.kept) ? "（圏外のため、控えてある文です）" : ""}` : "一つのファイルにまとめます"}</small>
          </span>
          {ready ? (
            <button type="button" className="btn btn--primary btn--small" onClick={async () => setNote(OUTCOME[await saveFile(`365日_バックアップ_${stamp()}.json`, toBackup(ready), "application/json")])}>
              保存
            </button>
          ) : (
            <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={prepare}>
              {busy ? "集めています" : "まとめる"}
            </button>
          )}
        </div>
        <div className="settings__row">
          <span>
            ファイルから復元
            <small className="field__hint">新しい作品として足します。いまの作品は変わりません</small>
          </span>
          <button type="button" className="btn btn--ghost btn--small" onClick={() => fileRef.current?.click()}>
            選ぶ
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            aria-label="バックアップのファイル"
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      </div>
      <p className="field__hint" role="status">
        {result || note}
      </p>
      {/* 下の帯より手前に出すため、画面のいちばん外に置く */}
      {found && createPortal(
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="restore-title" onClick={() => !restoring && setFound(null)}>
          <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
            <h2 id="restore-title" className="sheet__title">
              {found.works.length}作品を復元しますか
            </h2>
            <ul className="restore-list">
              {found.works.map((w, i) => (
                <li key={i}>
                  {workTitle({ title: String(w.title ?? "") })}
                  <small>{w.parts.length}日ぶん</small>
                </li>
              ))}
            </ul>
            <p className="muted small">新しい作品として足すので、同じ作品があれば二つになります。どれも非公開で戻ります。</p>
            <div className="sheet__actions">
              <button type="button" className="btn btn--primary" disabled={restoring} onClick={restore}>
                {restoring ? "戻しています" : "復元する"}
              </button>
              <button type="button" className="btn btn--ghost" disabled={restoring} onClick={() => setFound(null)}>
                やめる
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
