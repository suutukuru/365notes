"use client";

import { useCallback, useEffect, useState } from "react";
import { Shell } from "@/components/Masthead";
import { api, ApiError, type TocPart } from "@/lib/api";
import { reasonLabel } from "@/lib/reports";
import { workTitle } from "@/lib/works";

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
  handle: string;
  display_name: string;
  suspended_at: string | null;
  visibility: "public" | "private";
  reports: Report[];
}

const when = (iso: string) => new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** 管理：通報された作品を確かめ、公開を止める・戻す。管理者でなければ、サーバが何も返さない */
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
  if (works === "none")
    return (
      <Shell>
        <main className="page">
          <p className="empty-note">この頁は見つかりませんでした</p>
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
          <p className="greeting__sub">見られるのは、書き手が公開している文だけです。</p>
        </section>
        {works === "failed" ? (
          <button type="button" className="btn btn--ghost" onClick={load}>
            ひらけませんでした。もう一度
          </button>
        ) : !works ? (
          <div className="loading">ひらいています</div>
        ) : (
          <>
            <h2 className="section-title">
              通報された作品<small>{reported.length}件</small>
            </h2>
            {reported.length ? reported.map((w) => <Case key={w.id} work={w} reload={load} />) : <p className="empty-note">いま、確かめるものはありません</p>}
            {stopped.length > 0 && (
              <>
                <h2 className="section-title">
                  公開を止めている作品<small>{stopped.length}件</small>
                </h2>
                {stopped.map((w) => (
                  <Case key={w.id} work={w} reload={load} />
                ))}
              </>
            )}
          </>
        )}
      </main>
    </Shell>
  );
}

function Case({ work, reload }: { work: Work; reload: () => Promise<void> }) {
  const [parts, setParts] = useState<TocPart[] | null>(null);
  const [text, setText] = useState<{ day: number; content: string } | null>(null);
  const [asking, setAsking] = useState(false);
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
      setAsking(false);
    }
  };
  const read = (day: number) => act(async () => setText((await api<{ part: { day: number; content: string } }>("GET", `${url}/parts/${day}`)).part), false);
  return (
    <section className="panel case">
      <h3 className="case__title">{workTitle(work)}</h3>
      <p className="muted small">
        {work.display_name}（@{work.handle}）{work.suspended_at && `・${when(work.suspended_at)}に公開を止めた`}
      </p>
      {work.reports.length > 0 && (
        <ul className="case__reports">
          {work.reports.map((r) => (
            <li key={r.id}>
              <strong>{reasonLabel(r.reason)}</strong>
              <small>
                {when(r.created_at)}・{r.day ? `第${r.day}日` : "作品ぜんたい"}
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
                第{p.day}日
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
          <p className="faint small">第{text.day}日</p>
          {text.content}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          うまくいきませんでした。もう一度お試しください
        </p>
      )}
      <div className="row-actions" style={{ marginTop: "0.9rem" }}>
        {work.suspended_at ? (
          <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={() => act(() => api("DELETE", `${url}/suspension`))}>
            公開を戻す
          </button>
        ) : (
          <>
            <button type="button" className="btn btn--shu btn--small" disabled={busy} onClick={() => setAsking(true)}>
              公開を止める
            </button>
            <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={() => act(() => api("DELETE", `${url}/reports`))}>
              問題なし
            </button>
          </>
        )}
      </div>
      {asking && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-label="公開を止める" onClick={() => setAsking(false)}>
          <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
            <h2 className="sheet__title">『{workTitle(work)}』の公開を止めますか</h2>
            <p className="muted small">ほかの人から見えなくなります。書き手の文は消えず、書き手には「運営が公開を止めています」と出ます。あとから戻せます。</p>
            <div className="sheet__actions">
              <button type="button" className="btn btn--shu" disabled={busy} onClick={() => act(() => api("PUT", `${url}/suspension`))}>
                公開を止める
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setAsking(false)}>
                やめる
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
