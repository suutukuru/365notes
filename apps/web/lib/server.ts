/** 画面のサーバ側から、ログインなしで公開の API を読む（だれにでも見えるものだけが返る） */
export async function publicApi<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${process.env.API_ORIGIN ?? "http://127.0.0.1:8787"}${path}`, { cache: "no-store", signal: AbortSignal.timeout(2000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null; // 読めなくても、画面は出す
  }
}
