"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Gate } from "@/components/Gate";
import { CoverPicker } from "@/components/CoverPicker";
import { ExportWork } from "@/components/Keep";
import { Shell } from "@/components/Masthead";
import { Load } from "@/components/OpenWork";
import { PeriodForm } from "@/components/PeriodForm";
import { SuspendedNote } from "@/components/SuspendedNote";
import { WorkForm } from "@/components/WorkForm";
import { WorkLayout } from "@/components/WorkLayout";
import { api, type OwnWork } from "@/lib/api";
import { dropCoverPhoto } from "@/lib/cover";
import { useNeedsRegistration } from "@/lib/register";
import { useSession } from "@/lib/session";
import { workTitle } from "@/lib/works";

/** 表紙と設定：題・あらすじ・向き・公開・削除 */
export default function EditWorkPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { named } = useSession();
  return (
    <Shell>
      <Gate>
        {({ userId, profile }) => (
          <Load id={id}>
            {(work) => (
              <Edit first={work}>
                {(work, setWork) => (
                  <main className="page fade-in">
                    <Link href={`/w/${id}/toc`} className="text-btn">
                      ‹ {workTitle(work)}
                    </Link>
                    <section className="greeting">
                      <h1 className="greeting__date">表紙と設定</h1>
                    </section>
                    <CoverPicker work={work} onChange={setWork} />
                    <WorkForm userId={userId} profile={profile} work={work} onDone={() => router.replace(`/w/${id}/toc`)} />
                    <WorkLayout work={work} />
                    <PeriodForm userId={userId} profile={profile} work={work} />
                    <ExportWork userId={userId} work={work} author={named ? profile.display_name : ""} />
                    <Settings work={work} />
                  </main>
                )}
              </Edit>
            )}
          </Load>
        )}
      </Gate>
    </Shell>
  );
}

/** 表紙を変えたら、同じ画面の書き出しにもすぐ効くように */
function Edit({ first, children }: { first: OwnWork; children: (work: OwnWork, set: (w: OwnWork) => void) => React.ReactNode }) {
  const [work, setWork] = useState(first);
  return <>{children(work, setWork)}</>;
}

function Settings({ work }: { work: OwnWork }) {
  const router = useRouter();
  const [vis, setVis] = useState(work.visibility);
  const registered = useNeedsRegistration();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 切り替えの確かめ。done は、切り替え終わったあと */
  const [turning, setTurning] = useState<null | "ask" | "busy" | "done">(null);
  const to = vis === "public" ? "private" : "public";
  const ask = () => {
    if (to === "public" && !registered({ to: `/w/${work.id}/edit`, why: "公開するには、登録と、書き手の名前が要ります。終わると、この本に戻ります。" })) return;
    setError(null);
    setTurning("ask");
  };
  const change = async () => {
    setTurning("busy");
    setError(null);
    try {
      setVis((await api<{ work: OwnWork }>("PATCH", `/api/me/works/${work.id}`, { visibility: to })).work.visibility);
      setTurning("done");
    } catch {
      setError("変えられませんでした。通信を確かめて、もう一度お試しください");
      setTurning("ask");
    }
  };
  const open = `公開した${work.dated ? `${work.released}日ぶん` : "ところ"}`;
  const explain =
    vis === "private"
      ? "作品があることも、ほかの人には分かりません。"
      : work.released > 0
        ? `${open}が読まれています。まだ公開していないところは、ほかの人には見えません。`
        : "まだ何も公開していないので、ほかの人には見えていません。書く画面の上の「公開する」か、本の「詳細」の「まとめて公開する」で公開できます。";
  const remove = async () => {
    try {
      await api("DELETE", `/api/me/works/${work.id}`);
      void dropCoverPhoto(work.id).catch(() => {});
      router.replace("/works");
    } catch {
      setAsking(false);
      setError("消せませんでした");
    }
  };
  return (
    <>
      <h2 className="section-title">だれが読むか</h2>
      {!!work.suspended && <SuspendedNote />}
      <div className="vis-now">
        <span>
          いまは<strong>{vis === "public" ? "公開" : "自分だけ"}</strong>
        </span>
        <button type="button" className="btn btn--ghost" onClick={ask}>
          {to === "public" ? "公開に変える" : "自分だけに変える"}
        </button>
      </div>
      <p className="field__hint">{explain}</p>
      {error && !turning && <p className="error">{error}</p>}
      {turning &&
        createPortal(
          <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="vis-title" onClick={() => turning !== "busy" && setTurning(null)}>
            <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
              {turning === "done" ? (
                <>
                  <h2 id="vis-title" className="sheet__title" role="status">
                    {vis === "public" ? "公開に変えました" : "自分だけに変えました"}
                  </h2>
                  <p className="muted small">{explain}</p>
                  <div className="sheet__actions">
                    <button type="button" className="btn btn--primary btn--block" autoFocus onClick={() => setTurning(null)}>
                      閉じる
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h2 id="vis-title" className="sheet__title">
                    『{workTitle(work)}』を{to === "public" ? "公開に" : "自分だけに"}変えますか
                  </h2>
                  <p className="muted small">
                    {to === "private"
                      ? work.released === 0
                        ? "作品があることも、ほかの人には分からなくなります。あとで公開に戻せます。"
                        : "みんなの本棚から消え、ほかの人は読めなくなります。書いた文はそのまま残り、あとで公開に戻せます。"
                      : work.released > 0
                        ? `前に${open}が、すぐにほかの人から読めるようになり、みんなの本棚に並びます。`
                        : "変えただけでは、まだ何も読まれません。このあと「公開する」を押したところだけが、ほかの人に読まれます。"}
                  </p>
                  {error && (
                    <p className="error" role="alert">
                      {error}
                    </p>
                  )}
                  <div className="sheet__actions">
                    <button type="button" className="btn btn--primary" disabled={turning === "busy"} onClick={change}>
                      {turning === "busy" ? "変えています" : to === "public" ? "公開に変える" : "自分だけに変える"}
                    </button>
                    <button type="button" className="btn btn--ghost" disabled={turning === "busy"} onClick={() => setTurning(null)}>
                      やめる
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body,
        )}
      <button type="button" className="text-btn" style={{ marginTop: "2.4rem", color: "var(--danger, var(--shu-ink))" }} onClick={() => setAsking(true)}>
        この作品を消す
      </button>
      {asking && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="del-title" onClick={() => setAsking(false)}>
          <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
            <h2 id="del-title" className="sheet__title">
              『{workTitle(work)}』を消しますか
            </h2>
            <p className="muted small">書いた{work.dated ? `${work.written}日ぶん、` : "文、"}{work.chars.toLocaleString()}字がすべて消えます。元に戻せません。</p>
            <div className="sheet__actions">
              <button type="button" className="btn btn--shu" onClick={remove}>
                すべて消す
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setAsking(false)}>
                やめる
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
