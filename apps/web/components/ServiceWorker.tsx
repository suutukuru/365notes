"use client";

import { useEffect } from "react";
import { enableOffline } from "@/lib/offline";

// 最初の読み込みから控えられるよう、画面が動き出す前に入れておく
if (typeof window !== "undefined" && process.env.NODE_ENV === "production") enableOffline();

/** 圏外でも開けるようにする（public/sw.js） */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    // はじめて開いた画面の書体は、控えの係が動き出す前に読み込まれている。もう一度通して控えてもらう
    const fonts = setTimeout(async () => {
      await navigator.serviceWorker.ready;
      for (const r of performance.getEntriesByType("resource")) if (/\/_next\/static\/.*\.woff2$/.test(r.name)) await fetch(r.name).catch(() => {});
    }, 6000);
    // 書いた文の控えが、端末の都合で消されにくいように頼む
    void navigator.storage?.persist?.().catch(() => false);
    return () => clearTimeout(fonts);
  }, []);
  return null;
}
