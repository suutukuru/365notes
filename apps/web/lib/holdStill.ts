/**
 * キーボードが出ているあいだ、画面ごと指でずれるのを止める（iOS）。
 * 画面がずれると、書く紙はそれを追いかけて位置を直すので、指と反対に動いて見える。
 * 止めるのは「中身がその向きにもう動かないところ」だけ。文の送り・横の動き・二本指の拡大はそのまま
 */
export function holdStill(active: () => boolean): () => void {
  let from: { x: number; y: number } | null = null;
  const start = (e: TouchEvent) => {
    from = e.touches.length === 1 ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null;
  };
  const move = (e: TouchEvent) => {
    if (!from || !e.cancelable || e.touches.length !== 1 || !active() || (window.visualViewport?.scale ?? 1) > 1.01) return;
    const dy = e.touches[0]!.clientY - from.y;
    if (!dy || Math.abs(e.touches[0]!.clientX - from.x) > Math.abs(dy)) return;
    if (!scrolls(e.target as Element, dy)) e.preventDefault();
  };
  document.addEventListener("touchstart", start, { passive: true });
  document.addEventListener("touchmove", move, { passive: false });
  return () => {
    document.removeEventListener("touchstart", start);
    document.removeEventListener("touchmove", move);
  };
}

/** さわったところか、それを包むもののどれかが、指の向き（dy > 0 は下へ）に送れるか */
function scrolls(target: Element | null, dy: number): boolean {
  for (let el = target; el && el !== document.body; el = el.parentElement) {
    const room = el.scrollHeight - el.clientHeight;
    if (room <= 1 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    if (dy > 0 ? el.scrollTop > 0 : el.scrollTop < room - 1) return true;
  }
  return false;
}
