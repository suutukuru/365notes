"use client";

import { useEffect, useState } from "react";
import { Bookshelf } from "@/components/Bookshelf";
import { Shell } from "@/components/Masthead";
import { api, type PublicWork } from "@/lib/api";
import { useSession } from "@/lib/session";
import Link from "next/link";
import { Cover } from "@/components/Cover";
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
          (shelf.works.length ? <Bookshelf works={shelf.works} /> : <EmptyShelf writing={status === "authenticated"} />)}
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

/** まだ一冊もないとき：並んだときの見本と、次にできること */
function EmptyShelf({ writing }: { writing: boolean }) {
  return (
    <>
      <p className="small">公開された作品は、まだありません。だれかが公開すると、こんなふうに並び、表紙を押すと読めます。</p>
      <ul className="works works--sample" aria-label="並び方の見本">
        <li>
          <span className="work">
            <Cover id="sample" title="本の題" />
            <span className="work__body">
              <span className="work__title">本の題（見本）</span>
              <span className="work__sub">書き手の名前</span>
              <span className="work__synopsis">ここに、あらすじが入ります。</span>
              <span className="work__meta">第3回まで・1,200字</span>
            </span>
          </span>
        </li>
      </ul>
      <Link href="/" className="btn btn--primary btn--block">
        {writing ? "自分の本の続きを書く" : "自分の本を書きはじめる"}
      </Link>
      <p className="field__hint">{writing ? "書く画面の「公開する」を押したところだけが、ここから読まれます。" : "書いたものは、自分で公開するまで、ここには並びません。"}</p>
    </>
  );
}
