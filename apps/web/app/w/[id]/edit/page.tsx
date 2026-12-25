"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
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
  const change = async (visibility: "public" | "private") => {
    if (visibility === vis) return;
    if (visibility === "public" && !registered({ to: `/w/${work.id}/edit`, why: "公開するには、登録と、書き手の名前が要ります。終わると、この本に戻ります。" })) return;
    setError(null);
    try {
      setVis((await api<{ work: OwnWork }>("PATCH", `/api/me/works/${work.id}`, { visibility })).work.visibility);
    } catch {
      setError("公開の設定を変えられませんでした");
    }
  };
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
      <div className="segmented" role="group" aria-label="だれが読むか">
        <button type="button" aria-pressed={vis === "public"} onClick={() => change("public")}>
          公開
        </button>
        <button type="button" aria-pressed={vis === "private"} onClick={() => change("private")}>
          自分だけ
        </button>
      </div>
      <p className="field__hint">
        {vis === "public"
          ? work.released > 0
            ? `公開した${work.dated ? `${work.released}日ぶん` : "ところ"}が読まれています。まだ公開していないところは、ほかの人には見えません。`
            : "まだ何も公開していないので、ほかの人には見えていません。書く画面の上の「公開する」か、本の「詳細」の「まとめて公開する」で公開できます。"
          : "作品があることも、ほかの人には分かりません。"}
      </p>
      {error && <p className="error">{error}</p>}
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
