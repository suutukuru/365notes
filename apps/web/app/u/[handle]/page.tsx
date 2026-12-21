"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Shell } from "@/components/Masthead";
import { SectionTitle } from "@/components/SectionTitle";
import { Shelf, type ShelfBook } from "@/components/Shelf";
import { api, type PublicEntry } from "@/lib/api";
import { monthDay } from "@/lib/dates";

/** 他の人の本棚（公開投稿のある年だけ） */
export default function UserPage() {
  const { handle } = useParams<{ handle: string }>();
  const h = decodeURIComponent(handle);
  const [data, setData] = useState<{ user: { handle: string; display_name: string; bio: string }; books: ShelfBook[] } | null | "none">(null);
  const [recent, setRecent] = useState<PublicEntry[]>([]);
  useEffect(() => {
    api("GET", `/api/users/${encodeURIComponent(h)}`).then(setData).catch(() => setData("none"));
    api<{ entries: PublicEntry[] }>("GET", `/api/users/${encodeURIComponent(h)}/recent`)
      .then((r) => setRecent(r.entries))
      .catch(() => setRecent([]));
  }, [h]);

  return (
    <Shell>
      <main className="page fade-in">
        {data === null ? (
          <div className="loading">ひらいています</div>
        ) : data === "none" ? (
          <p className="empty-note">この本は見つかりませんでした</p>
        ) : (
          <>
            <div className="profile-head">
              <span className="avatar">{Array.from(data.user.display_name)[0]}</span>
              <h1 className="profile-head__name">{data.user.display_name}</h1>
              <span className="profile-head__handle">@{data.user.handle}</span>
              {data.user.bio && <p className="profile-head__bio">{data.user.bio}</p>}
            </div>
            <SectionTitle en="BOOKSHELF" aside={<small>公開した日のある年</small>}>本棚</SectionTitle>
            {data.books.length ? (
              <Shelf books={data.books} hrefFor={(y) => `/@${data.user.handle}/year/${y}`} />
            ) : (
              <p className="empty-note">公開された日は、まだありません</p>
            )}
            {recent.length > 0 && (
              <>
                <SectionTitle en="RECENT PAGES">最近の頁</SectionTitle>
                <div className="excerpts">
                  {recent.map((e) => (
                    <Link key={e.date} href={`/@${e.author.handle}/${e.date}`} className="excerpt">
                      <p className="excerpt__text">{e.content.replace(/\n{2,}/g, "\n")}</p>
                      <span className="excerpt__by">
                        {e.date.slice(0, 4)}年{monthDay(e.date)}
                        {e.writing_direction === "vertical" && <span className="excerpt__dir">縦書き</span>}
                        <span className="faint" style={{ marginLeft: "auto" }}>
                          {e.char_count.toLocaleString()}字
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>
              </>
            )}
            <Link href="/random" className="btn btn--ghost btn--block" style={{ marginTop: "1.6rem" }}>
              ほかの誰かの一頁へ
            </Link>
          </>
        )}
      </main>
    </Shell>
  );
}
