"use client";

import { useCallback, useEffect, useState } from "react";
import { Shell } from "@/components/Masthead";
import { PublicReader } from "@/components/PublicReader";
import { api, type PublicEntry } from "@/lib/api";

/** 偶然の一頁：公開投稿から一様に一つ */
export default function RandomPage() {
  const [entry, setEntry] = useState<PublicEntry | null | "none">(null);
  const draw = useCallback(() => {
    setEntry(null);
    api<{ entry: PublicEntry | null }>("GET", "/api/random")
      .then((r) => setEntry(r.entry ?? "none"))
      .catch(() => setEntry("none"));
  }, []);
  useEffect(draw, [draw]);

  if (entry === null) return <div className="loading">頁をさがしています</div>;
  if (entry === "none") {
    return (
      <Shell>
        <p className="empty-note">まだ、公開された頁がありません</p>
      </Shell>
    );
  }
  return (
    <PublicReader
      key={`${entry.author.handle}/${entry.date}`}
      entry={entry}
      prev={null}
      next={null}
      backHref="/discover"
      backLabel="読む"
      extra={
        <button type="button" className="btn btn--primary" onClick={draw}>
          もう一頁、偶然に
        </button>
      }
    />
  );
}
