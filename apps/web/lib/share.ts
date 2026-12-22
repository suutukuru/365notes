"use client";

import { copyText } from "./files";
import { workTitle } from "./works";

/** お試し版の中の作品は、ほかの人が開けるリンクを持たない */
export const canShare = process.env.NEXT_PUBLIC_DEMO !== "1";

/** 作品のリンクを送る：スマホでは送り先を選ぶ画面、なければ写す。返すのは画面に出す知らせ */
export async function shareWork(work: { id: string; title: string }, author?: string): Promise<string> {
  if (!canShare) return "お試し版の作品は、リンクを送れません";
  const url = `${location.origin}/read/${work.id}`;
  if (window.matchMedia("(pointer: coarse)").matches && navigator.share) {
    try {
      await navigator.share({ title: `『${workTitle(work)}』${author ? ` ${author}` : ""}`, url });
      return "";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "";
    }
  }
  return (await copyText(url)) ? "リンクを写しました。送りたいところに貼り付けてください" : `リンク：${url}`;
}
