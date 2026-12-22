"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** 以前の道（/write/日付・/read/日付）から、本の頁へ */
export function RedirectTo({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => router.replace(href), [router, href]);
  return <div className="loading">ひらいています</div>;
}
