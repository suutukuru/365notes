import Link from "next/link";
import type { TocPart } from "@/lib/api";
import { excerptText } from "@/lib/typeset";

/** 目次：第N日と、その日の書き出し */
export function Toc<P extends TocPart>({ parts, hrefFor, mark }: { parts: P[]; hrefFor: (day: number) => string; mark?: (p: P) => React.ReactNode }) {
  return (
    <ol className="toc">
      {parts.map((p) => (
        <li key={p.day}>
          <Link href={hrefFor(p.day)} className="toc__row">
            <span className="toc__day">第{p.day}日</span>
            <span className="toc__opening">{excerptText(p.opening).trim().split("\n")[0] || "（空の頁）"}</span>
            {mark?.(p)}
          </Link>
        </li>
      ))}
    </ol>
  );
}
