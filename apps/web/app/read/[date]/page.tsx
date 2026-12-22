"use client";

import { useParams } from "next/navigation";
import { RedirectTo } from "@/lib/Redirect";

/** 書く画面と読む画面は本の頁（/d/日付）にまとめた。以前の道はそこへ送る */
export default function Page() {
  const { date } = useParams<{ date: string }>();
  return <RedirectTo href={`/d/${date}`} />;
}
