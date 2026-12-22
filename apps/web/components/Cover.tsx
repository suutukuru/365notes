import { coverColor, workTitle } from "@/lib/works";

/** 本の表紙（題簽つき） */
export function Cover({ id, title }: { id: string; title: string }) {
  return (
    <span className="cover" style={{ "--c": coverColor(id) } as React.CSSProperties} aria-hidden>
      <span className="cover__label">{workTitle({ title })}</span>
    </span>
  );
}
