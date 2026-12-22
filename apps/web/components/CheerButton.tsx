"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { useNeedsRegistration } from "@/lib/register";
import { useSession } from "@/lib/session";

export type Cheer = { cheers: number; cheered: boolean };

/** 「続きを楽しみにしてる」。人数はみんなに見える（暫定）。書き手本人には数だけを見せる */
export function CheerButton({ workId, authorHandle, over = false, value, onChange }: { workId: string; /** 完結した作品・退会した書き手の作品 */ over?: boolean; authorHandle: string | null; value: Cheer; onChange: (c: Cheer) => void }) {
  const { profile } = useSession();
  const registered = useNeedsRegistration();
  const path = usePathname();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const others = value.cheers - (value.cheered ? 1 : 0);
  const count = value.cheered
    ? others > 0
      ? `あなたと、ほか${others}人が楽しみにしています`
      : "書き手に届きました"
    : value.cheers > 0
      ? `${value.cheers}人が続きを楽しみにしています`
      : null;

  const press = async () => {
    if (!registered({ to: path, why: "「続きを楽しみにしてる」を届けるには、登録が要ります。終わると、元の作品に戻ります。", cheer: workId }, false)) return;
    setBusy(true);
    setFailed(false);
    try {
      onChange(await api<Cheer>(value.cheered ? "DELETE" : "PUT", `/api/me/cheers/${workId}`));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (over) return null; // もう続きは出ない
  return (
    <div className="cheer">
      {profile?.handle !== authorHandle && (
        <button type="button" className={`cheer__btn ${value.cheered ? "is-on" : ""}`} aria-pressed={value.cheered} disabled={busy} onClick={press}>
          <span className="cheer__mark" aria-hidden />
          続きを楽しみにしてる
        </button>
      )}
      {(failed || count) && <span className="cheer__count">{failed ? "届けられませんでした。もう一度お試しください" : count}</span>}
    </div>
  );
}
