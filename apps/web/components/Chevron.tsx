/** めくる・送るの矢印。文字の ‹ › は細くて見落とすので、線で描く */
export function Chevron({ left }: { left: boolean }) {
  return (
    <svg className="chevron" viewBox="0 0 24 24" aria-hidden>
      <path d={left ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}
