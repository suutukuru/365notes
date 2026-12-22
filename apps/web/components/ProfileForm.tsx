"use client";

import { useState } from "react";
import { api, ApiError, browserTimeZone, type Profile } from "@/lib/api";
import type { Direction } from "@/lib/config";

/** 書き手の名前を決める・書き直す。isNew は、はじめて決めるとき（ユーザーIDも決める） */
export function ProfileForm({ initial, isNew, onDone }: { initial: Profile | null; isNew: boolean; onDone: () => void }) {
  const [handle, setHandle] = useState(isNew ? "" : (initial?.handle ?? ""));
  const [name, setName] = useState(isNew ? "" : (initial?.display_name ?? ""));
  const [bio, setBio] = useState(initial?.bio ?? "");
  const [dir, setDir] = useState<Direction>(initial?.default_direction ?? "horizontal");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("PUT", "/api/me/profile", {
        ...(isNew ? { handle } : {}),
        display_name: name,
        bio,
        default_direction: dir,
        timezone: initial?.timezone ?? browserTimeZone(),
      });
      onDone();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      setError(
        code === "handle_taken"
          ? "そのユーザーIDはすでに使われています"
          : code === "invalid_handle"
            ? "ユーザーIDは半角の小文字・数字・_ で3〜20文字です"
            : code === "invalid_display_name"
              ? "名前は1〜40文字です"
              : "保存できませんでした",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} style={{ marginTop: "0.8rem" }}>
      <section className="greeting">
        <h1 className="greeting__date">{isNew ? "書き手の名前" : "名前を書き直す"}</h1>
        {isNew && <p className="greeting__sub">公開した作品に添える名前です。</p>}
      </section>
      <label className="field">
        <span className="field__label">名前</span>
        <input className="field__input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        <span className="field__hint">実名でなくて構いません。</span>
      </label>
      {isNew && (
        <label className="field">
          <span className="field__label">ユーザーID</span>
          <input
            className="field__input"
            value={handle}
            onChange={(e) => setHandle(e.target.value.toLowerCase())}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="yuki_no_hi"
          />
          <span className="field__hint">あなたのページの住所になります（/@{handle || "…"}）。あとから変えられません。</span>
        </label>
      )}
      <label className="field">
        <span className="field__label">ひとこと</span>
        <textarea className="field__input" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={400} />
      </label>
      <div className="field">
        <span className="field__label">新しい作品の文字の向き</span>
        <div className="segmented" role="group">
          <button type="button" aria-pressed={dir === "horizontal"} onClick={() => setDir("horizontal")}>
            横書き
          </button>
          <button type="button" aria-pressed={dir === "vertical"} onClick={() => setDir("vertical")}>
            縦書き
          </button>
        </div>
        <span className="field__hint">縦書きの本は、和書と同じく右から左へめくります。作品ごとに変えられます。</span>
      </div>
      {error && <p className="error">{error}</p>}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "2rem" }}>
        <button type="submit" className="btn btn--primary btn--block" disabled={busy || !name.trim() || (isNew && handle.length < 3)}>
          {isNew ? "この名前にする" : "保存"}
        </button>
      </div>
    </form>
  );
}
