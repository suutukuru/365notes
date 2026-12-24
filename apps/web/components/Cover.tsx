import { coverOf, useCoverPhoto } from "@/lib/cover";
import { workTitle } from "@/lib/works";

/** 本の表紙。形と色は作品ごと。mine（自分の本）なら、この端末で選んだ写真があればそれを使う */
export function Cover({ mine = false, ...work }: { id: string; title: string; cover?: string; mine?: boolean }) {
  const face = useCoverFace(work, mine);
  return (
    <span className={`cover ${face.className}`} style={face.style} aria-hidden>
      <span className="cover__label">{workTitle(work)}</span>
    </span>
  );
}

/** 表紙の見かけ。開く演出の表紙にも使う */
export function useCoverFace(work: { id: string; cover?: string }, mine: boolean): { className: string; style: React.CSSProperties } {
  const photo = useCoverPhoto(work.id, mine);
  const { style, color } = coverOf(work);
  const c = { "--c": `var(--iro-${color})` } as React.CSSProperties;
  return photo ? { className: `is-photo ${photo.label ? "" : "is-bare"}`, style: { ...c, "--photo": `url("${photo.url}")` } as React.CSSProperties } : { className: `is-${style}`, style: c };
}
