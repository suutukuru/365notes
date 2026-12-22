"use client";

import { useState } from "react";
import { shareWork } from "@/lib/share";

/** 作品のリンクを送る */
export function ShareLink({ work, author, className = "text-btn" }: { work: { id: string; title: string }; author?: string; className?: string }) {
  const [note, setNote] = useState("");
  return (
    <>
      <button type="button" className={className} onClick={async () => setNote(await shareWork(work, author))}>
        リンクを送る
      </button>
      {note && (
        <p className="field__hint" role="status">
          {note}
        </p>
      )}
    </>
  );
}
