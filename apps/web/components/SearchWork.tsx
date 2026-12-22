"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { OwnWork } from "@/lib/api";
import { loadWhole, type Whole } from "@/lib/backup";
import { unitOf } from "@/lib/dates";
import { findAll } from "@/lib/typeset";
import { spotPath } from "@/lib/works";

const AROUND = 18;
const MAX = 100;

/** 作品ぜんぶから言葉を探す。書いている途中の文も入る */
export function SearchWork({ userId, work }: { userId: string; work: OwnWork }) {
  const [query, setQuery] = useState("");
  const [whole, setWhole] = useState<Whole | null>(null);
  const [failed, setFailed] = useState(false);
  const asked = useRef(false);
  const load = () => {
    if (asked.current) return;
    asked.current = true;
    setFailed(false);
    loadWhole(userId, work.id)
      .then(setWhole)
      .catch(() => {
        asked.current = false;
        setFailed(true);
      });
  };
  // 変換の途中でも、出ている字でそのまま探す（打つ手が止まってから）
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 200);
    return () => clearTimeout(t);
  }, [query]);
  const hits = useMemo(() => {
    if (!q || !whole) return null;
    const list: { day: number; at: number; before: string; hit: string; after: string }[] = [];
    let total = 0;
    for (const p of whole.parts) {
      const f = findAll(p.content, q);
      total += f.starts.length;
      for (const at of f.starts) {
        if (list.length >= MAX) break;
        const flat = (s: string) => s.replace(/\s+/g, " ");
        const end = at + f.length;
        list.push({
          day: p.day,
          at,
          before: (at > AROUND ? "…" : "") + flat(Array.from(p.content.slice(Math.max(0, at - AROUND * 2), at)).slice(-AROUND).join("")),
          hit: p.content.slice(at, end),
          after: flat(Array.from(p.content.slice(end, end + AROUND * 4)).slice(0, AROUND * 2).join("")),
        });
      }
    }
    return { list, total };
  }, [q, whole]);

  return (
    <div className="search" role="search">
      <input type="search" className="field__input" value={query} onFocus={load} onChange={(e) => (load(), setQuery(e.target.value))} placeholder="この作品の中を探す" aria-label="この作品の中を探す" enterKeyHint="search" />
      {q && (
        <>
          <p className="field__hint" role="status">
            {failed ? "文を読めませんでした。つながっているところで、もう一度お試しください" : !hits ? "探しています" : hits.total ? `${hits.total}か所${hits.total > MAX ? `（はじめの${MAX}か所）` : ""}` : "見つかりませんでした"}
          </p>
          {!!hits?.total && (
            <ol className="toc">
              {hits.list.map((h) => (
                <li key={`${h.day}-${h.at}`}>
                  <Link href={`/w/${work.id}/${spotPath(h)}`} className="toc__row">
                    <span className="toc__day">
                      第{h.day}
                      {unitOf(work)}
                    </span>
                    <span className="search__hit">
                      {h.before}
                      <mark>{h.hit}</mark>
                      {h.after}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}
