/** 画面のサーバ側から、ログインなしで公開の API を読む（だれにでも見えるものだけが返る） */
export async function publicApi<T>(path: string): Promise<T | null> {
  try {
    // 本番では、同じ Worker の中の API を直接呼ぶ（worker.ts）
    const inside = (globalThis as { __publicApi?: (path: string) => Promise<Response> }).__publicApi;
    const r = inside ? await inside(path) : await fetch(`${process.env.API_ORIGIN ?? "http://127.0.0.1:8787"}${path}`, { cache: "no-store", signal: AbortSignal.timeout(2000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null; // 読めなくても、画面は出す
  }
}
