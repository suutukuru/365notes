/**
 * 端末内の退避領域（localStorage）。
 * キー入力ごとに即時保存し、通信できなくても・タブを閉じても文章が消えないようにする。
 * キーにユーザーIDを含め、ログアウト時に自分の分を消す（共有端末対策）。
 */
import { forgetKept } from "./kept";
export interface LocalDraft {
  content: string;
  /** どの版の文をもとに書いているか（0 = 新規） */
  baseRevision: number;
  /** サーバに送っていない変更があるか */
  dirty: boolean;
  savedAt: number;
  /** 送ったが、届いたか分からない文。サーバの文がこれなら、別の端末ではなく自分が送ったもの */
  sent?: string[];
}

/** サーバは改行をそろえ、末尾の空白・改行を落として持つ */
const stored = (t: string) => t.replace(/\r\n?/g, "\n").trimEnd();
/** 返事を受け取れなかっただけの、自分の保存か */
export const isOwnSave = (server: { content: string } | null | undefined, sent: string[] | undefined): boolean => !!server?.content && !!sent?.some((t) => stored(t) === server.content);

const PREFIX = "365notes:draft:";
/** page = 作品ID:日番号 */
const key = (userId: string, page: string) => `${PREFIX}${userId}:${page}`;

export function loadLocal(userId: string, page: string): LocalDraft | null {
  try {
    const raw = localStorage.getItem(key(userId, page));
    return raw ? (JSON.parse(raw) as LocalDraft) : null;
  } catch {
    return null;
  }
}

export function saveLocal(userId: string, page: string, d: LocalDraft): boolean {
  try {
    localStorage.setItem(key(userId, page), JSON.stringify(d));
    return true;
  } catch {
    return false; // 容量超過・プライベートモード等
  }
}

export function clearLocal(userId: string, page: string) {
  try {
    localStorage.removeItem(key(userId, page));
  } catch {}
}

/** 退避した原稿が content と同じときだけ消す（別に開き直した同じ日の新しい退避を消さないため） */
export function clearLocalIf(userId: string, page: string, content: string) {
  const cur = loadLocal(userId, page);
  if (!cur || cur.content === content) clearLocal(userId, page);
}

/** まだサーバに送れていない頁（作品ID:日番号） */
export function dirtyPages(userId: string): string[] {
  const p = `${PREFIX}${userId}:`;
  const out: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const page = localStorage.key(i)?.startsWith(p) ? localStorage.key(i)!.slice(p.length) : "";
      if (/^[^:]+:\d+$/.test(page) && loadLocal(userId, page)?.dirty) out.push(page);
    }
  } catch {}
  return out;
}

/** ログアウト時：この端末に残る自分の原稿をすべて消す */
export function clearAllLocal(userId?: string) {
  forgetKept();
  try {
    const ps = [PREFIX, "365notes:new-work:"].map((p) => (userId ? `${p}${userId}:` : p));
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && ps.some((p) => k.startsWith(p))) localStorage.removeItem(k);
    }
  } catch {}
}
