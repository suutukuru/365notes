/** ホーム画面から、アプリのように開いているか */
export const installed = () => !!(navigator as { standalone?: boolean }).standalone || matchMedia("(display-mode: standalone)").matches;

/** LINE や X など、アプリの中のブラウザか。顔や指紋の鍵が使えず、ほかのブラウザとも記録が分かれる */
export function insideApp(): "line" | "other" | null {
  const ua = navigator.userAgent;
  if (/\bLine\//.test(ua)) return "line";
  // ホーム画面から開いたものは、アプリの中ではない
  if (installed()) return null;
  if (/FBAN|FBAV|FB_IAB|Instagram|Twitter|TikTok|musical_ly|BytedanceWebview|MicroMessenger|KAKAOTALK|Threads|Barcelona/i.test(ua)) return "other";
  if (/; wv\)/.test(ua)) return "other";
  return /iPhone|iPad|iPod/.test(ua) && !/Safari\//.test(ua) ? "other" : null;
}

export const isApple = () => /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
