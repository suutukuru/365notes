/** 推測できないランダムID（連番にしない） */
export function newId(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

/**
 * 圏外で始めた作品の番号。端末が決めた鍵と書き手から作るので、
 * 何度送り直しても一冊のままで、ほかの人の作品の番号とは重ならない（端末側の同じ計算は apps/web/lib/newWorks.ts）
 */
export async function workIdFor(userId: string, key: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${userId}:${key}`));
  return [...new Uint8Array(h).subarray(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
