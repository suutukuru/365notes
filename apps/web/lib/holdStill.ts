/**
 * 書く画面で、画面ごと指でずれるのを止める（iOS）。
 * 画面がずれると、書く紙はそれを追いかけて位置を直すので、指と反対に動いて見える。
 *
 * - 文や設定の紙のように送れるもの「以外」（上の帯・道具・下のタブなど）：いつも、どの向きにも動かさない。
 *   指の最初のわずかな動きで見のがすと、そのあとは止められなくなるので、向きを見ずに止める
 * - 送れるものの上：キーボードが出ているあいだ、もうその向きに送れないときだけ止める
 *
 * 文の送り・二本指の拡大はそのまま。CSS の touch-action（.is-editing）と二重に止めている
 */
export function holdStill(keyboard: () => boolean): () => void {
  let from: { x: number; y: number } | null = null;
  const start = (e: TouchEvent) => {
    from = e.touches.length === 1 ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null;
  };
  const move = (e: TouchEvent) => {
    if (!from || !e.cancelable || e.touches.length !== 1 || (window.visualViewport?.scale ?? 1) > 1.01) return;
    const dx = e.touches[0]!.clientX - from.x;
    const dy = e.touches[0]!.clientY - from.y;
    const target = e.target as Element;
    if (!target.closest(SCROLLS)) return e.preventDefault();
    if (!keyboard() || !dy || Math.abs(dx) > Math.abs(dy)) return;
    if (!scrolls(target, dy)) e.preventDefault();
  };
  document.addEventListener("touchstart", start, { passive: true });
  document.addEventListener("touchmove", move, { passive: false });
  return () => {
    document.removeEventListener("touchstart", start);
    document.removeEventListener("touchmove", move);
  };
}

/** 中身を送れるもの：書く紙と、上に重ねて出す紙（設定・履歴・公開の確かめなど） */
const SCROLLS = "textarea, .sheet, .menu";

/** さわったところか、それを包むもののどれかが、指の向き（dy > 0 は下へ）に送れるか */
function scrolls(target: Element | null, dy: number): boolean {
  for (let el = target; el && el !== document.body; el = el.parentElement) {
    const room = el.scrollHeight - el.clientHeight;
    if (room <= 1 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    if (dy > 0 ? el.scrollTop > 0 : el.scrollTop < room - 1) return true;
  }
  return false;
}
