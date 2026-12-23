"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { shouldSuggestKeeping } from "@/lib/entry";
import { useSession } from "@/lib/session";

/** 登録せずに書いている人へ、いつも小さく出しておくひとこと */
export function GuestNote() {
  const { guest } = useSession();
  if (!guest) return null;
  return (
    <p className="guest-note">
      <span>未登録なので、このブラウザでだけ開けます</span>
      <Link href="/keep" className="inline-link">
        登録する
      </Link>
    </p>
  );
}

/** 3回目に続きを開いたとき、一度だけ勧める */
export function KeepSuggestion({ written }: { written: number }) {
  const { guest } = useSession();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (guest && written > 0 && shouldSuggestKeeping()) setOpen(true);
    // 開いたときに一度だけ見る
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guest]);
  if (!open) return null;
  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="keep-title" onClick={() => setOpen(false)}>
      <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
        <h2 id="keep-title" className="sheet__title">
          登録して、この本を残しませんか
        </h2>
        <p className="muted small">いまは、この端末のこのブラウザでだけ開けます。Face IDや指紋で登録しておくと、データを消したり端末を替えたりしても、続きを書けます。メールアドレスもパスワードも要りません。</p>
        <div className="sheet__actions">
          <Link href="/keep" className="btn btn--primary">
            登録する
          </Link>
          <button type="button" className="btn btn--ghost" onClick={() => setOpen(false)}>
            いまは書く
          </button>
        </div>
      </div>
    </div>
  );
}
