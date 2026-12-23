"use client";

import { useEffect, useState } from "react";
import { api, ApiError, type OwnWork } from "@/lib/api";
import { Gate } from "./Gate";
import type { Spot } from "@/lib/works";
import { MyBook } from "./MyBook";
import { Loading } from "./Loading";

/** 自分の作品を ID で開く。day があればその日の頁を、なければ表紙から今日の頁を */
export function OpenWork({ id, spot }: { id: string; spot?: Spot }) {
  return <Gate>{({ userId, profile }) => <Load id={id}>{(work) => <MyBook userId={userId} profile={profile} work={work} start={spot} />}</Load>}</Gate>;
}

export function Load({ id, children }: { id: string; children: (w: OwnWork) => React.ReactNode }) {
  const [work, setWork] = useState<OwnWork | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ work: OwnWork }>("GET", `/api/me/works/${id}`)
      .then((r) => setWork(r.work))
      .catch((e) => setError(e instanceof ApiError && e.status === 404 ? "この作品は見つかりませんでした" : "ひらけませんでした。読み込み直してください"));
  }, [id]);
  if (error) return <p className="empty-note">{error}</p>;
  if (!work) return <Loading />;
  return <>{children(work)}</>;
}
