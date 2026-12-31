"use client";

import { useCallback, useEffect, useState } from "react";
import { AdminActions } from "@/components/AdminActions";
import { Shell } from "@/components/Masthead";
import { api, ApiError, type TocPart } from "@/lib/api";
import { reasonLabel } from "@/lib/reports";
import { useSession } from "@/lib/session";
import { workTitle } from "@/lib/works";
import { Loading } from "@/components/Loading";

interface Report {
  id: string;
  day: number | null;
  reason: string;
  note: string;
  created_at: string;
}
interface Work {
  id: string;
  title: string;
  handle: string | null;
  display_name: string;
  suspended_at: string | null;
  visibility: "public" | "private";
  reports: Report[];
}

const when = (iso: string) => new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** 管理：通報された作品を確かめ、非表示にする・戻す・消す。管理者でなければ、サーバが何も返さない */
export default function AdminPage() {
  const [works, setWorks] = useState<Work[] | "none" | "failed" | null>(null);
  const load = useCallback(
    () =>
      api<{ works: Work[] }>("GET", "/api/admin/works")
        .then((r) => setWorks(r.works))
        .catch((e) => setWorks(e instanceof ApiError && e.status === 404 ? "none" : "failed")),
    [],
  );
  useEffect(() => void load(), [load]);
  const { refresh } = useSession();
  // 確かめ終えたら、「私」の印も合わせる
  const reload = useCallback(() => load().then(refresh), [load, refresh]);
  if (works === "none")
    return (
      <Shell>
        <main className="page">
          <p className="empty-note">このページは見つかりませんでした</p>
        </main>
      </Shell>
    );
  const list = Array.isArray(works) ? works : [];
  const reported = list.filter((w) => w.reports.length > 0);
  const stopped = list.filter((w) => w.suspended_at && !w.reports.length);
  return (
    <Shell>
      <main className="page fade-in">
        <section className="greeting">
          <h1 className="greeting__date">管理</h1>
          <p className="greeting__sub">見られるのは、書き手が公開している文だけです。通報のない作品は、その作品の目次の下から非表示や削除ができます。</p>
        </section>
        {works === "failed" ? (
          <button type="button" className="btn btn--ghost" onClick={load}>
            ひらけませんでした。もう一度
          </button>
        ) : !works ? (
          <Loading />
        ) : (
          <>
            <h2 className="section-title">
              通報された作品<small>{reported.length}件</small>
            </h2>
            {reported.length ? reported.map((w) => <Case key={w.id} work={w} reload={reload} />) : <p className="empty-note">いま、確かめるものはありません</p>}
            {stopped.length > 0 && (
              <>
                <h2 className="section-title">
                  非表示にしている作品<small>{stopped.length}件</small>
                </h2>
                {stopped.map((w) => (
                  <Case key={w.id} work={w} reload={reload} />
                ))}
              </>
            )}
            <LeftBehind />
          </>
        )}
      </main>
    </Shell>
  );
}

interface Left {
  id: string;
  departed_at: string | null;
  written: number;
  chars: number;
}

/** 書き手がもう開けない（退会した・登録しないまま離れた）非公開の作品。中身は見せず、残っている量だけを見て、手で消す */
function LeftBehind() {
  const [works, setWorks] = useState<Left[]>([]);
  const [target, setTarget] = useState<Left | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => api<{ works: Left[] }>("GET", "/api/admin/departed").then((r) => setWorks(r.works)), []);
  useEffect(() => void load().catch(() => {}), [load]);
  if (!works.length) return null;
  const about = (w: Left) => `${w.departed_at ? `${new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long", day: "numeric" }).format(new Date(w.departed_at))}に退会` : "登録しないまま離れた人"}・${w.written}ページ・${w.chars.toLocaleString()}字`;
  const close = () => {
    if (busy) return;
    setTarget(null);
    setFailed(false);
  };
  const remove = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await api("DELETE", `/api/admin/works/${target!.id}`, { confirm: true });
      await load();
      setTarget(null);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h2 className="section-title">
        書き手がもう開けない、非公開の作品<small>{works.length}件</small>
      </h2>
      <p className="muted small">退会した人と、登録しないまま60日ほど開かなかった人の作品です。ほかの利用者からは見えないまま残っています。題も文も、ここには出しません。</p>
      <dl className="panel settings">
        {works.map((w) => (
          <div key={w.id} className="settings__row">
            <dt className="small">{about(w)}</dt>
            <dd>
              <button type="button" className="text-btn" style={{ color: "var(--danger, var(--shu-ink))" }} onClick={() => setTarget(w)}>
                削除する
              </button>
            </dd>
          </div>
        ))}
      </dl>
      {target && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="left-title" onClick={close}>
          <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
            <h2 id="left-title" className="sheet__title">
              この作品を削除しますか
            </h2>
            <p className="muted small">{about(target)}。元には戻せません。</p>
            {failed && (
              <p className="error" role="alert">
                うまくいきませんでした。もう一度お試しください
              </p>
            )}
            <div className="sheet__actions">
              <button type="button" className="btn btn--shu" disabled={busy} onClick={remove}>
                削除する
              </button>
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={close}>
                やめる
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Case({ work, reload }: { work: Work; reload: () => Promise<void> }) {
  const [parts, setParts] = useState<TocPart[] | null>(null);
  const [text, setText] = useState<{ day: number; content: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const url = `/api/admin/works/${work.id}`;
  const act = async (f: () => Promise<unknown>, refresh = true) => {
    setBusy(true);
    setError(false);
    try {
      await f();
      if (refresh) await reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  const read = (day: number) => act(async () => setText((await api<{ part: { day: number; content: string } }>("GET", `${url}/parts/${day}`)).part), false);
  return (
    <section className="panel case">
      <h3 className="case__title">{workTitle(work)}</h3>
      <p className="muted small">
        {work.display_name}{work.handle && `（@${work.handle}）`}{work.suspended_at && `・${when(work.suspended_at)}に非表示にした`}
      </p>
      {work.reports.length > 0 && (
        <ul className="case__reports">
          {work.reports.map((r) => (
            <li key={r.id}>
              <strong>{reasonLabel(r.reason)}</strong>
              <small>
                {when(r.created_at)}・{r.day ? `${r.day}番目のページ` : "作品ぜんたい"}
                {r.day && (
                  <button type="button" className="inline-link" disabled={busy} onClick={() => read(r.day!)}>
                    読む
                  </button>
                )}
              </small>
              {r.note && <p>{r.note}</p>}
            </li>
          ))}
        </ul>
      )}
      {parts ? (
        parts.length ? (
          <div className="case__days">
            {parts.map((p) => (
              <button key={p.day} type="button" aria-pressed={text?.day === p.day} disabled={busy} onClick={() => read(p.day)}>
                {p.day}番目
              </button>
            ))}
          </div>
        ) : (
          <p className="faint small">いま読める日はありません（書き手が公開をやめています）</p>
        )
      ) : (
        <button type="button" className="text-btn" disabled={busy} onClick={() => act(async () => setParts((await api<{ parts: TocPart[] }>("GET", url)).parts), false)}>
          公開している日を見る ›
        </button>
      )}
      {text && (
        <div className="case__text">
          <p className="faint small">{text.day}番目のページ</p>
          {text.content}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          うまくいきませんでした。もう一度お試しください
        </p>
      )}
      <div className="row-actions" style={{ marginTop: "0.9rem" }}>
        <AdminActions work={{ ...work, suspended: !!work.suspended_at, departed: !work.handle }} onDone={reload} />
        {!work.suspended_at && (
          <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={() => act(() => api("DELETE", `${url}/reports`))}>
            問題なし
          </button>
        )}
      </div>
    </section>
  );
}
