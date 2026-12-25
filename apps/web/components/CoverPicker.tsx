"use client";

import { useRef, useState } from "react";
import { api, type OwnWork } from "@/lib/api";
import { COVER_COLORS, COVER_STYLES, coverOf, dropCoverPhoto, setCoverPhoto, setPhotoLabel, useCoverPhoto } from "@/lib/cover";
import { Cover } from "./Cover";
import { Toggle } from "./ViewPanel";

/** 表紙を選ぶ。形と色はサーバに、写真はこの端末の中だけに */
export function CoverPicker({ work, onChange }: { work: OwnWork; onChange: (w: OwnWork) => void }) {
  const photo = useCoverPhoto(work.id);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const now = coverOf(work);
  const turn = useRef(0);

  const pick = async (next: Partial<typeof now>) => {
    const { style, color } = { ...now, ...next };
    const mine = ++turn.current;
    setError(null);
    onChange({ ...work, cover: `${style}-${color}` }); // 押したら、すぐ見せる
    try {
      await api("PATCH", `/api/me/works/${work.id}`, { cover: `${style}-${color}` });
    } catch {
      if (mine !== turn.current) return;
      onChange(work);
      setError("表紙を変えられませんでした。つながっているところで、もう一度お試しください");
    }
  };
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch {
      setError("この写真は使えませんでした。ほかの写真でお試しください");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="coverpick">
      <h2 className="section-title">表紙</h2>
      <p className="set__lead">選ぶと、すぐ保存されます。</p>
      <div className="coverpick__show hero">
        <figure>
          <Cover {...work} mine />
          {photo && <figcaption>この端末で見える表紙</figcaption>}
        </figure>
        {photo && (
          <figure>
            <Cover {...work} />
            <figcaption>ほかの人に見える表紙</figcaption>
          </figure>
        )}
      </div>
      <div className="field">
        <span className="field__label">形</span>
        <div className="segmented" role="group" aria-label="表紙の形">
          {COVER_STYLES.map(([v, label]) => (
            <button key={v} type="button" aria-pressed={now.style === v} onClick={() => pick({ style: v })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="field__label">色</span>
        <div className="swatches" role="group" aria-label="表紙の色">
          {COVER_COLORS.map(([v, label]) => (
            <button key={v} type="button" className="swatch" aria-label={label} aria-pressed={now.color === v} style={{ "--c": `var(--iro-${v})` } as React.CSSProperties} onClick={() => pick({ color: v })} />
          ))}
        </div>
      </div>
      <div className="field">
        <span className="field__label">写真</span>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void run(() => setCoverPhoto(work.id, file));
          }}
        />
        <div className="row-actions">
          <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? "用意しています" : photo ? "写真を替える" : "写真を選ぶ"}
          </button>
          {photo && (
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => run(() => dropCoverPhoto(work.id))}>
              写真をやめる
            </button>
          )}
        </div>
        <span className="field__hint">写真は、この端末の中だけにしまい、サーバーには送りません。撮った場所などの情報も外します。ほかの端末やほかの人には、形と色の表紙が見えます。ログアウトすると消えるので、元の写真は残しておいてください。</span>
      </div>
      {photo && (
        <Toggle
          label="写真の上の、題の札"
          value={photo.label}
          onPick={(on) => void run(() => setPhotoLabel(work.id, on))}
          words={[
            ["on", "貼る"],
            ["off", "貼らない"],
          ]}
        />
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
