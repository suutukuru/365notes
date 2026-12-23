"use client";

import { useEffect, useState } from "react";
import { Bookshelf } from "@/components/Bookshelf";
import { Shell } from "@/components/Masthead";
import { api, type PublicWork } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Loading } from "@/components/Loading";

type Page = { works: PublicWork[]; next_offset: number | null };

/** 本棚：楽しみにしている作品と、みんなの本棚（新しく公開された順。人気順はない） */
export default function DiscoverPage() {
  const { status, profile } = useSession();
  const [mine, setMine] = useState<PublicWork[]>([]);
  const [shelf, setShelf] = useState<Page | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (status === "authenticated" && profile)
      api<{ works: PublicWork[] }>("GET", "/api/me/cheers")
        .then((r) => setMine(r.works))
        .catch(() => {});
  }, [status, profile]);

  const load = (offset: number) => {
    setFailed(false);
    api<Page>("GET", `/api/works?offset=${offset}`)
      .then((r) =>
        setShelf((s) => {
          const had = offset ? (s?.works ?? []) : [];
          const ids = new Set(had.map((w) => w.id));
          return { works: [...had, ...r.works.filter((w) => !ids.has(w.id))], next_offset: r.next_offset };
        }),
      )
      .catch(() => setFailed(true));
  };
  useEffect(() => load(0), []);

  return (
    <Shell>
      <main className="page fade-in">
        <section className="greeting">
          <h1 className="greeting__date">みんなの本棚</h1>
          <p className="greeting__sub">いま書かれている途中の本と、書き終えた本。</p>
        </section>
        {mine.length > 0 && (
          <>
            <h2 className="section-title">続きを楽しみにしている</h2>
            <Bookshelf works={mine} />
            <h2 className="section-title">
              すべて<small>新しく公開された順</small>
            </h2>
          </>
        )}
        {shelf &&
          (shelf.works.length ? <Bookshelf works={shelf.works} /> : <p className="empty-note">公開された作品は、まだありません</p>)}
        {failed ? (
          <button type="button" className="btn btn--ghost btn--block" style={{ marginTop: "1rem" }} onClick={() => load(shelf?.next_offset ?? 0)}>
            ひらけませんでした。もう一度
          </button>
        ) : !shelf ? (
          <Loading />
        ) : (
          shelf.next_offset !== null && (
            <button type="button" className="btn btn--ghost btn--block" style={{ marginTop: "1rem" }} onClick={() => load(shelf.next_offset!)}>
              さらに見る
            </button>
          )
        )}
      </main>
    </Shell>
  );
}
