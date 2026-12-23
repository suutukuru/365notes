"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Bookshelf } from "@/components/Bookshelf";
import { Shell } from "@/components/Masthead";
import { api, type PublicWork } from "@/lib/api";
import { Loading } from "@/components/Loading";

type Data = { user: { handle: string; display_name: string; bio: string }; works: PublicWork[] };

/** 書き手のページ：公開中の作品だけが並ぶ */
export default function UserPage() {
  const { handle } = useParams<{ handle: string }>();
  const h = decodeURIComponent(handle);
  const [data, setData] = useState<Data | null | "none">(null);
  useEffect(() => {
    api<Data>("GET", `/api/users/${encodeURIComponent(h)}`).then(setData).catch(() => setData("none"));
  }, [h]);

  return (
    <Shell>
      <main className="page fade-in">
        {data === null ? (
          <Loading />
        ) : data === "none" ? (
          <p className="empty-note">この書き手は見つかりませんでした</p>
        ) : (
          <>
            <div className="profile-head">
              <span className="avatar">{Array.from(data.user.display_name)[0]}</span>
              <h1 className="profile-head__name">{data.user.display_name}</h1>
              <span className="profile-head__handle">@{data.user.handle}</span>
              {data.user.bio && <p className="profile-head__bio">{data.user.bio}</p>}
            </div>
            <h2 className="section-title">作品</h2>
            {data.works.length ? <Bookshelf works={data.works} showAuthor={false} /> : <p className="empty-note">公開された作品は、まだありません</p>}
          </>
        )}
      </main>
    </Shell>
  );
}
