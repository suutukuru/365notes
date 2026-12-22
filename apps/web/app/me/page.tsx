"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Shell } from "@/components/Masthead";
import { bookShowsBlank, setBookShowsBlank } from "@/components/MyBook";
import { Shelf, type ShelfBook } from "@/components/Shelf";
import { api, ApiError, browserTimeZone } from "@/lib/api";
import type { Direction } from "@/lib/config";
import { useSession } from "@/lib/session";

export default function MePage() {
  const { status, profile, refresh, signOut } = useSession();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [books, setBooks] = useState<ShelfBook[] | null>(null);

  useEffect(() => {
    if (status === "anonymous") router.replace("/login");
  }, [status, router]);

  useEffect(() => {
    if (profile) api<{ books: ShelfBook[] }>("GET", "/api/me/books").then((r) => setBooks(r.books)).catch(() => setBooks([]));
  }, [profile]);

  if (status !== "authenticated") return <div className="loading">ひらいています</div>;

  if (!profile || editing) {
    return (
      <Shell>
        <main className="page fade-in">
          <ProfileForm
            initial={profile}
            onDone={async () => {
              await refresh();
              setEditing(false);
              if (!profile) router.replace("/");
            }}
          />
        </main>
      </Shell>
    );
  }

  return (
    <Shell>
      <main className="page fade-in">
        <div className="profile-head">
          <span className="avatar">{Array.from(profile.display_name)[0]}</span>
          <h1 className="profile-head__name">{profile.display_name}</h1>
          <span className="profile-head__handle">@{profile.handle}</span>
          {profile.bio && <p className="profile-head__bio">{profile.bio}</p>}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.6rem", marginTop: "1.2rem" }}>
          <button className="btn btn--ghost" onClick={() => setEditing(true)}>
            表紙を書き直す
          </button>
          <Link className="btn btn--ghost" href={`/@${profile.handle}`}>
            公開ページを見る
          </Link>
        </div>

        <h2 className="section-title">本棚</h2>
        {books && <Shelf books={books} hrefFor={(y) => `/book/${y}`} />}

        <h2 className="section-title">設定</h2>
        <dl className="panel settings">
          <div className="settings__row">
            <dt>本の向き</dt>
            <dd>{profile.default_direction === "vertical" ? "縦書き" : "横書き"}</dd>
          </div>
          <div className="settings__row">
            <dt>時間帯</dt>
            <dd>{profile.timezone}</dd>
          </div>
          <div className="settings__row">
            <dt>書かなかった日</dt>
            <dd>
              <BlankDaysSetting />
            </dd>
          </div>
        </dl>
        <button
          className="text-btn"
          style={{ marginTop: "1.6rem" }}
          onClick={async () => {
            await signOut();
            router.replace("/");
          }}
        >
          この端末から離れる
        </button>
      </main>
    </Shell>
  );
}

function ProfileForm({ initial, onDone }: { initial: import("@/lib/api").Profile | null; onDone: () => void }) {
  const [handle, setHandle] = useState(initial?.handle ?? "");
  const [name, setName] = useState(initial?.display_name ?? "");
  const [bio, setBio] = useState(initial?.bio ?? "");
  const [dir, setDir] = useState<Direction>(initial?.default_direction ?? "horizontal");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isNew = !initial;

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
        <h1 className="greeting__date">{isNew ? "本の表紙をつくる" : "表紙を書き直す"}</h1>
        {isNew && <p className="greeting__sub">あなたの本の、名前と住所です。</p>}
      </section>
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
          <span className="field__hint">本の住所になります（365notes/@{handle || "…"}）。あとから変えられません。</span>
        </label>
      )}
      <label className="field">
        <span className="field__label">名前</span>
        <input className="field__input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        <span className="field__hint">実名でなくて構いません。</span>
      </label>
      <label className="field">
        <span className="field__label">ひとこと</span>
        <textarea className="field__input" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={400} />
      </label>
      <div className="field">
        <span className="field__label">本の向き</span>
        <div className="segmented" role="group">
          <button type="button" aria-pressed={dir === "horizontal"} onClick={() => setDir("horizontal")}>
            横書き
          </button>
          <button type="button" aria-pressed={dir === "vertical"} onClick={() => setDir("vertical")}>
            縦書き
          </button>
        </div>
        <span className="field__hint">縦書きの本は、和書と同じく右から左へめくります。文字の向きは一日ごとにも変えられます。</span>
      </div>
      {error && <p className="error">{error}</p>}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "2rem" }}>
        <button type="submit" className="btn btn--primary btn--block" disabled={busy || !name.trim() || (isNew && handle.length < 3)}>
          {isNew ? "はじめる" : "保存"}
        </button>
      </div>
    </form>
  );
}

/** 本に、書かなかった日も白紙の頁として並べるか（この端末の設定） */
function BlankDaysSetting() {
  const [show, setShow] = useState(true);
  useEffect(() => setShow(bookShowsBlank()), []);
  const pick = (v: boolean) => {
    setBookShowsBlank(v);
    setShow(v);
  };
  return (
    <div className="segmented" role="group" aria-label="書かなかった日">
      <button type="button" aria-pressed={show} onClick={() => pick(true)}>
        白紙で並べる
      </button>
      <button type="button" aria-pressed={!show} onClick={() => pick(false)}>
        飛ばす
      </button>
    </div>
  );
}
