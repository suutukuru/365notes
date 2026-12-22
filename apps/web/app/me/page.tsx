"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Backup } from "@/components/Keep";
import { Shell } from "@/components/Masthead";
import { Withdraw } from "@/components/Withdraw";
import { bookShowsBlank, setBookShowsBlank } from "@/components/MyBook";
import { api, ApiError, browserTimeZone } from "@/lib/api";
import type { Direction } from "@/lib/config";
import { useSession } from "@/lib/session";
import { sendLeftovers } from "@/lib/usePart";

export default function MePage() {
  const { status, userId, profile, admin, unread, waiting, refresh, signOut } = useSession();
  const [unsent, setUnsent] = useState(0);
  const [stuck, setStuck] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const router = useRouter();
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (status === "anonymous") router.replace("/login");
  }, [status, router]);

  const closeLeave = () => {
    setLeaving(false);
    setStuck(false);
    setUnsent(0);
  };
  const leave = async () => {
    // ログアウトすると端末の退避は消える。まだ送れていない文があれば、先に送り、だめなら確かめる
    if (!unsent && userId) {
      const left = await sendLeftovers(userId);
      if (left > 0) return setUnsent(left);
    }
    try {
      await signOut();
      router.replace("/");
    } catch {
      setStuck(true);
    }
  };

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
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(9.5rem, 1fr))", gap: "0.6rem", marginTop: "1.2rem" }}>
          <button className="btn btn--ghost" onClick={() => setEditing(true)}>
            名前を書き直す
          </button>
          <Link className="btn btn--ghost" href={`/@${profile.handle}`}>
            公開ページを見る
          </Link>
        </div>

        <Link href="/notices" className="btn btn--ghost btn--block" style={{ marginTop: "0.6rem" }}>
          運営からのお知らせ
          {unread > 0 && <span className="dot" role="img" aria-label={`新しいお知らせが${unread}件`} />}
        </Link>

        <h2 className="section-title">設定<Link href="/settings">本の見え方・書き方 ›</Link></h2>
        <dl className="panel settings">
          <div className="settings__row">
            <dt>新しい作品の向き</dt>
            <dd>{profile.default_direction === "vertical" ? "縦書き" : "横書き"}</dd>
          </div>
          <div className="settings__row">
            <dt>時間帯</dt>
            <dd>{profile.timezone === "Asia/Tokyo" ? "日本時間" : profile.timezone}</dd>
          </div>
          <div className="settings__row">
            <dt>書かなかった日</dt>
            <dd>
              <BlankDaysSetting />
            </dd>
          </div>
        </dl>
        {userId && <Backup userId={userId} />}
        {admin && (
          <Link href="/admin" className="btn btn--ghost btn--block" style={{ marginTop: "1.4rem" }}>
            管理（通報の確認）
            {waiting > 0 && <span className="dot" role="img" aria-label={`確かめていない通報が${waiting}件`} />}
          </Link>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "1.6rem" }}>
          <button className="text-btn" onClick={() => setLeaving(true)}>
            ログアウト
          </button>
          <Withdraw />
        </div>
        {leaving && (
          <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="leave-title" onClick={closeLeave}>
            <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
              <h2 id="leave-title" className="sheet__title">
                ログアウトしますか
              </h2>
              <p className="muted small">保存した作品は消えません。もう一度ログインすると、続きから書けます。</p>
              {stuck && (
                <p className="error" role="alert">
                  いまはつながっていないので、ログアウトできません。つながっているところで、もう一度押してください。
                </p>
              )}
              {unsent > 0 && (
                <p className="error" role="alert">
                  まだ保存できていない頁が{unsent}枚、この端末に残っています。このままログアウトすると、その文は消えます。通信できるところで開き直すと保存されます。
                </p>
              )}
              <div className="sheet__actions">
                <button type="button" className={`btn ${unsent ? "btn--shu" : "btn--primary"}`} onClick={leave}>
                  {unsent ? "それでもログアウトする" : "ログアウトする"}
                </button>
                <button type="button" className="btn btn--ghost" onClick={closeLeave}>
                  やめる
                </button>
              </div>
            </div>
          </div>
        )}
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
        <h1 className="greeting__date">{isNew ? "書き手の名前" : "名前を書き直す"}</h1>
        {isNew && <p className="greeting__sub">作品に添える名前です。</p>}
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
          {isNew ? "はじめる" : "保存"}
        </button>
      </div>
    </form>
  );
}

/** 本に、書かなかった日も白紙の頁として並べるか（この端末の設定） */
function BlankDaysSetting() {
  const [show, setShow] = useState(false);
  useEffect(() => setShow(bookShowsBlank()), []);
  const pick = (v: boolean) => {
    setBookShowsBlank(v);
    setShow(v);
  };
  return (
    <div className="segmented" role="group" aria-label="書かなかった日">
      <button type="button" aria-pressed={!show} onClick={() => pick(false)}>
        飛ばす
      </button>
      <button type="button" aria-pressed={show} onClick={() => pick(true)}>
        白紙で並べる
      </button>
    </div>
  );
}
