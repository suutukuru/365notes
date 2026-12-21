"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Masthead } from "@/components/Masthead";
import { Shelf, type ShelfBook } from "@/components/Shelf";
import { api } from "@/lib/api";

/** 他の人の本棚（公開投稿のある年だけ） */
export default function UserPage() {
  const { handle } = useParams<{ handle: string }>();
  const h = decodeURIComponent(handle);
  const [data, setData] = useState<{ user: { handle: string; display_name: string; bio: string }; books: ShelfBook[] } | null | "none">(null);
  useEffect(() => {
    api("GET", `/api/users/${encodeURIComponent(h)}`).then(setData).catch(() => setData("none"));
  }, [h]);

  return (
    <>
      <Masthead />
      <main className="page fade-in">
        {data === null ? (
          <div className="loading">ひらいています</div>
        ) : data === "none" ? (
          <p className="empty-note">この本は見つかりませんでした</p>
        ) : (
          <>
            <div className="profile-head">
              <h1 className="profile-head__name">{data.user.display_name}</h1>
              <span className="profile-head__handle">@{data.user.handle}</span>
              {data.user.bio && <p className="profile-head__bio">{data.user.bio}</p>}
            </div>
            <h2 className="rubric">本棚</h2>
            {data.books.length ? (
              <Shelf books={data.books} hrefFor={(y) => `/@${data.user.handle}/year/${y}`} />
            ) : (
              <p className="empty-note">ひらかれた日は、まだありません</p>
            )}
            <p style={{ marginTop: "2rem" }}>
              <Link href="/random" className="text-btn small">
                ほかの誰かの一頁へ
              </Link>
            </p>
          </>
        )}
      </main>
    </>
  );
}
