import type { Direction } from "./config";

/**
 * 端末内の退避領域（localStorage）。
 * キー入力ごとに即時保存し、通信できなくても・タブを閉じても文章が消えないようにする。
 * キーにユーザーIDを含め、ログアウト時に自分の分を消す（共有端末対策）。
 */
export interface LocalDraft {
  content: string;
  direction: Direction;
  /** どの版の本文をもとに書いているか（0 = 新規） */
  baseRevision: number;
  /** サーバ下書きのどの版の続きか（0 = サーバに下書きなし） */
  baseDraftRevision: number;
  /** サーバに送っていない変更があるか */
  dirty: boolean;
  savedAt: number;
}

const PREFIX = "365notes:draft:";
const key = (userId: string, date: string) => `${PREFIX}${userId}:${date}`;

export function loadLocal(userId: string, date: string): LocalDraft | null {
  try {
    const raw = localStorage.getItem(key(userId, date));
    return raw ? (JSON.parse(raw) as LocalDraft) : null;
  } catch {
    return null;
  }
}

export function saveLocal(userId: string, date: string, d: LocalDraft): boolean {
  try {
    localStorage.setItem(key(userId, date), JSON.stringify(d));
    return true;
  } catch {
    return false; // 容量超過・プライベートモード等
  }
}

export function clearLocal(userId: string, date: string) {
  try {
    localStorage.removeItem(key(userId, date));
  } catch {}
}

/** 退避した原稿が content と同じときだけ消す（別に開き直した同じ日の新しい退避を消さないため） */
export function clearLocalIf(userId: string, date: string, content: string) {
  const cur = loadLocal(userId, date);
  if (!cur || cur.content === content) clearLocal(userId, date);
}

/** ログアウト時：この端末に残る自分の原稿をすべて消す */
export function clearAllLocal(userId?: string) {
  try {
    const p = userId ? `${PREFIX}${userId}:` : PREFIX;
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(p)) localStorage.removeItem(k);
    }
  } catch {}
}
