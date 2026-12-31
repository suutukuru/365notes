"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Backup } from "@/components/Keep";
import { Install } from "@/components/Install";
import { Keys } from "@/components/Keys";
import { Shell } from "@/components/Masthead";
import { ProfileForm } from "@/components/ProfileForm";
import { Withdraw } from "@/components/Withdraw";
import { WritingDays } from "@/components/WritingDays";
import { bookShowsBlank, setBookShowsBlank } from "@/components/MyBook";
import { useSession } from "@/lib/session";
import { sendLeftovers } from "@/lib/usePart";
import { Loading } from "@/components/Loading";

export default function MePage() {
  const { status, userId, profile, guest, named, admin, unread, waiting, refresh, signOut } = useSession();
  const [unsent, setUnsent] = useState(0);
  const [stuck, setStuck] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const router = useRouter();
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (status === "anonymous") router.replace("/");
    else if (status === "authenticated" && !profile) router.replace("/keep");
  }, [status, profile, router]);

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

  if (status !== "authenticated" || !profile) return <Loading />;

  if (editing) {
    return (
      <Shell>
        <main className="page fade-in">
          <ProfileForm
            initial={profile}
            isNew={false}
            onDone={async () => {
              await refresh();
              setEditing(false);
            }}
          />
        </main>
      </Shell>
    );
  }

  return (
    <Shell>
      <main className="page fade-in">
        {!named && (
          <>
            <section className="greeting">
              <h1 className="greeting__date">私</h1>
              <p className="greeting__sub">{guest ? "まだ登録していません。いま書いている本は、このブラウザでだけ開けます。" : "書き手の名前は、まだ決めていません。"}</p>
            </section>
            <Link href="/keep" className="btn btn--primary btn--block">
              {guest ? "登録して、この本を残す" : "名前を決める"}
            </Link>
            {guest && <p className="field__hint">Face IDや指紋だけで登録できます。メールアドレスもパスワードも要りません。</p>}
          </>
        )}
        {named && <div className="profile-head">
          <span className="avatar">{Array.from(profile.display_name)[0]}</span>
          <h1 className="profile-head__name">{profile.display_name}</h1>
          <span className="profile-head__handle">@{profile.handle}</span>
          {profile.bio && <p className="profile-head__bio">{profile.bio}</p>}
        </div>}
        {named && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(9.5rem, 1fr))", gap: "0.6rem", marginTop: "1.2rem" }}>
          <button className="btn btn--ghost" onClick={() => setEditing(true)}>
            名前を書き直す
          </button>
          <Link className="btn btn--ghost" href={`/@${profile.handle}`}>
            公開ページを見る
          </Link>
        </div>}

        <WritingDays timezone={profile.timezone} />

        <Link href="/notices" className="btn btn--ghost btn--block" style={{ marginTop: "0.6rem" }}>
          運営からのお知らせ
          {unread > 0 && <span className="dot" role="img" aria-label={`新しいお知らせが${unread}件`} />}
        </Link>

        <h2 className="section-title">設定<Link href="/settings">読む画面の設定 ›</Link></h2>
        <dl className="panel settings">
          <div className="settings__row">
            <dt>新しい本の向き</dt>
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
        {!guest && <Keys />}
        <Install />
        {userId && <Backup userId={userId} />}
        {admin && (
          <Link href="/admin" className="btn btn--ghost btn--block" style={{ marginTop: "1.4rem" }}>
            管理（通報の確認）
            {waiting > 0 && <span className="dot" role="img" aria-label={`確かめていない通報が${waiting}件`} />}
          </Link>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "1.6rem" }}>
          <button className="text-btn" onClick={() => setLeaving(true)}>
            {guest ? "登録しないで、この本を手放す" : "ログアウト"}
          </button>
          {!guest && <Withdraw />}
        </div>
        {leaving && (
          <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="leave-title" onClick={closeLeave}>
            <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
              <h2 id="leave-title" className="sheet__title">
                {guest ? "この本を手放しますか" : "ログアウトしますか"}
              </h2>
              <p className="muted small">
                {guest
                  ? "まだ登録していないので、手放すと、ここで書いた本を二度と開けません。続けて書くなら、先に登録してください。"
                  : "本は消えません。Face IDや指紋、または復旧コードでログインすれば、続きから書けます。"}
              </p>
              {stuck && (
                <p className="error" role="alert">
                  いまはつながっていないので、できません。つながっているところで、もう一度押してください。
                </p>
              )}
              {unsent > 0 && (
                <p className="error" role="alert">
                  まだ保存できていないページが{unsent}件、この端末に残っています。このまま進むと、その文は消えます。通信できるところで開き直すと保存されます。
                </p>
              )}
              <div className="sheet__actions">
                {guest && (
                  <Link href="/keep" className="btn btn--primary">
                    登録して、この本を残す
                  </Link>
                )}
                <button type="button" className={`btn ${unsent || guest ? "btn--shu" : "btn--primary"}`} onClick={leave}>
                  {guest ? "手放す（元に戻せません）" : unsent ? "それでもログアウトする" : "ログアウトする"}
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
