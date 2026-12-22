import Link from "next/link";
import type { TocPart } from "@/lib/api";
import { unitOf } from "@/lib/dates";
import { excerptText } from "@/lib/typeset";
import { spotPath, type Spot } from "@/lib/works";

export const hasHeadings = (parts: TocPart[]) => parts.some((p) => p.headings.length > 0);

/** 目次。by="headings" は書き手が文の中に置いた見出し、"parts" は一日（一回）ごとの書き出し */
export function Toc<P extends TocPart>({ parts, by, dated, hrefFor, mark }: { parts: P[]; by: "headings" | "parts"; dated: number; hrefFor: (spot: string) => string; mark?: (p: P) => React.ReactNode }) {
  const row = (spot: Spot, label: string, text: string, p?: P) => (
    <li key={`${spot.day}-${spot.at}`}>
      <Link href={hrefFor(spotPath(spot))} className="toc__row">
        {label && <span className="toc__day">{label}</span>}
        <span className="toc__opening">{text}</span>
        {p && mark?.(p)}
      </Link>
    </li>
  );
  return (
    <ol className={`toc toc--${by}`}>
      {by === "headings"
        ? parts.flatMap((p) => p.headings.map((h) => row({ day: p.day, at: h.at }, "", excerptText(h.text))))
        : parts.map((p) => row({ day: p.day, at: 0 }, `第${p.day}${unitOf({ dated })}`, excerptText(p.opening).trim().split("\n")[0] || "（空の頁）", p))}
    </ol>
  );
}
