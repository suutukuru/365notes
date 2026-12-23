"use client";

import { useEffect, useState } from "react";
import { Gate } from "@/components/Gate";
import { Shell } from "@/components/Masthead";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { workTitle } from "@/lib/works";
import { Loading } from "@/components/Loading";

interface Notice {
  id: string;
  kind: "hidden" | "shown" | "deleted" | "message";
  title: string;
  message: string;
  created_at: string;
  read_at: string | null;
}

const SAYS: Record<Notice["kind"], (t: string) => string> = {
  hidden: (t) => `『${t}』を非表示にしました`,
  shown: (t) => `『${t}』を表示に戻しました`,
  deleted: (t) => `『${t}』を削除しました`,
  message: (t) => `『${t}』について`,
};
const NOTES: Partial<Record<Notice["kind"], string>> = {
  hidden: "ほかの人からは見えません。書いた文はそのまま残っていて、続きも書けます。",
  deleted: "利用規約にもとづき、作品を消しました。",
};
const when = (iso: string) => new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long", day: "numeric" }).format(new Date(iso));

/** 運営からのお知らせ。開いたら、読んだことにする */
export default function NoticesPage() {
  return <Gate>{() => <Notices />}</Gate>;
}

function Notices() {
  const { refresh } = useSession();
  const [list, setList] = useState<Notice[] | "failed" | null>(null);
  useEffect(() => {
    api<{ notices: Notice[] }>("GET", "/api/me/notices")
      .then(async ({ notices }) => {
        setList(notices);
        if (!notices.some((n) => !n.read_at)) return;
        await api("PUT", "/api/me/notices/read", { until: notices[0]!.created_at });
        await refresh();
      })
      .catch(() => setList((l) => l ?? "failed"));
  }, [refresh]);
  return (
    <Shell>
      <main className="page fade-in">
        <section className="greeting">
          <h1 className="greeting__date">運営からのお知らせ</h1>
        </section>
        {!list ? (
          <Loading />
        ) : list === "failed" ? (
          <p className="empty-note">ひらけませんでした。つながっているところで、もう一度お試しください</p>
        ) : list.length === 0 ? (
          <p className="empty-note">お知らせはありません</p>
        ) : (
          list.map((n) => (
            <article key={n.id} className="panel case">
              <h2 className="case__title">
                {!n.read_at && <span className="dot" role="img" aria-label="新しいお知らせ" />}
                {SAYS[n.kind](workTitle(n))}
              </h2>
              <p className="faint small">{when(n.created_at)}</p>
              {n.message && <p className="notice__message">{n.message}</p>}
              {NOTES[n.kind] && <p className="muted small">{NOTES[n.kind]}</p>}
            </article>
          ))
        )}
      </main>
    </Shell>
  );
}
