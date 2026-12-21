"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PublicReader } from "@/components/PublicReader";
import { api, type PublicEntry } from "@/lib/api";

export default function UserEntryPage() {
  const { handle, date } = useParams<{ handle: string; date: string }>();
  const h = decodeURIComponent(handle);
  const [data, setData] = useState<{ entry: PublicEntry; prev: string | null; next: string | null } | null | "none">(null);
  useEffect(() => {
    setData(null);
    api("GET", `/api/users/${encodeURIComponent(h)}/entries/${date}`).then(setData).catch(() => setData("none"));
  }, [h, date]);
  if (data === null) return <div className="loading">ひらいています</div>;
  if (data === "none") return <p className="empty-note">この頁は見つかりませんでした</p>;
  return <PublicReader key={date} entry={data.entry} prev={data.prev} next={data.next} backHref={`/@${h}/year/${date.slice(0, 4)}`} backLabel="暦" />;
}
