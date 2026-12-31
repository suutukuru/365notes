import Link from "next/link";
import type { TocPart } from "@/lib/api";
import { excerptText } from "@/lib/typeset";
import { spotPath, type Spot } from "@/lib/works";

/**
 * 目次。書いた順に一つに並べ、書き手が見出しを置いたところは見出しで、置いていないところは書きはじめで出す。
 * 一日が一頁の作品だけ、第何日かを添える
 */
export function Toc<P extends TocPart>({ parts, dated, hrefFor, mark }: { parts: P[]; dated: number; hrefFor: (spot: string) => string; mark?: (p: P) => React.ReactNode }) {
  const row = (p: P, spot: Spot, text: string, first: boolean, headed: boolean) => (
    <li key={`${spot.day}-${spot.at}`}>
      <Link href={hrefFor(spotPath(spot))} className={`toc__row ${headed ? "is-headed" : ""}`}>
        {!!dated && <span className="toc__day">{first ? `第${p.day}日` : ""}</span>}
        <span className="toc__opening">{text}</span>
        {first && mark?.(p)}
      </Link>
    </li>
  );
  return (
    <ol className="toc">
      {parts.flatMap((p) =>
        p.headings.length
          ? p.headings.map((h, i) => row(p, { day: p.day, at: h.at }, excerptText(h.text), i === 0, true))
          : [row(p, { day: p.day, at: 0 }, excerptText(p.opening).trim().split("\n")[0] || "（空のページ）", true, false)],
      )}
    </ol>
  );
}
