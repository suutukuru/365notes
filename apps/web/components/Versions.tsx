"use client";

import { useEffect, useState } from "react";

export interface Version {
  revision: number;
  char_count: number;
  saved_at: string;
  opening: string;
}

const when = (iso: string) => new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** 前の文：この日の、書き直す前の文を見て、選んで戻す */
export function VersionSheet({
  list,
  read,
  onPick,
  onClose,
}: {
  list: () => Promise<Version[] | undefined>;
  read: (revision: number) => Promise<string | undefined>;
  onPick: (text: string) => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState<Version[] | null | "failed">(null);
  const [open, setOpen] = useState<{ v: Version; text: string | null | "failed" } | null>(null);
  useEffect(() => {
    let alive = true;
    void list().then((r) => alive && setItems(r ?? "failed"));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const show = async (v: Version) => {
    setOpen({ v, text: null });
    const text = await read(v.revision);
    setOpen((o) => (o?.v === v ? { v, text: text ?? "failed" } : o));
  };
  const offline = <p className="empty-note">いまは見られません。つながっているところで、もう一度開いてください。</p>;
  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="versions-title" onClick={onClose}>
      <div className="sheet sheet--versions" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__bar">
          {open ? (
            <button type="button" className="text-btn" onClick={() => setOpen(null)}>
              ‹ もどる
            </button>
          ) : (
            <h2 id="versions-title" className="sheet__title">
              履歴
            </h2>
          )}
          <button type="button" className="text-btn" onClick={onClose}>
            閉じる
          </button>
        </div>
        <div className="sheet__scroll">
          {open ? (
            <>
              <p id="versions-title" className="versions__when">
                {when(open.v.saved_at)}の文・{open.v.char_count.toLocaleString()}字
              </p>
              {open.text === "failed" ? offline : <div className="versions__text">{open.text ?? ""}</div>}
            </>
          ) : items === "failed" ? (
            offline
          ) : !items ? null : items.length ? (
            <ul className="versions">
              {items.map((v) => (
                <li key={v.revision}>
                  <button type="button" onClick={() => void show(v)}>
                    <span>
                      {when(v.saved_at)}
                      <small>{v.char_count.toLocaleString()}字</small>
                    </span>
                    <span className="versions__opening">{v.opening.replace(/\s+/g, " ").trim()}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-note">まだありません。書き直していくと、10分ほどの間をおいて、前の文がここに残り、選んで戻せます。</p>
          )}
        </div>
        {open && typeof open.text === "string" && open.text !== "failed" && (
          <div className="sheet__actions versions__foot">
            <button type="button" className="btn btn--primary btn--block" onClick={() => onPick(open.text as string)}>
              この文に戻す
            </button>
            <p className="muted small">いまの文も「履歴」に残るので、あとから戻せます。</p>
          </div>
        )}
      </div>
    </div>
  );
}
