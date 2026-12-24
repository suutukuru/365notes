import { CONFIG } from "../config";
import { newId } from "./ids";

/** 大事な操作（鍵を足す・消す、復旧コードを作る）の前に、確かめ直してあるか */
export const isFresh = (since: Date | string | number) => Date.now() - new Date(since).getTime() < CONFIG.freshMinutes * 60_000;

/** 登録してあるか（パスキーか、外のサービスのログインを持つか）。持たない利用者がゲスト */
export const REGISTERED = (userId: string) =>
  `(EXISTS (SELECT 1 FROM passkey k WHERE k."userId" = ${userId}) OR EXISTS (SELECT 1 FROM account ac WHERE ac."userId" = ${userId}))`;

/** ゲストのまま、もうだれも開けなくなった利用者（ログインの記録が切れている）。?now = 今の時刻 */
export const LAPSED_GUEST = (userId: string, now: string) =>
  `(NOT ${REGISTERED(userId)} AND NOT EXISTS (SELECT 1 FROM session se WHERE se."userId" = ${userId} AND se."expiresAt" > ${now}))`;

export const isRegistered = async (db: D1Database, userId: string) => !!(await db.prepare(`SELECT ${REGISTERED("?1")} AS r`).bind(userId).first<{ r: number }>())!.r;

/** 名前を決めるまでの仮のユーザーID。自分では選べず、公開のページも持たない */
const GUEST_HANDLE = "guest_";
export const isNamed = (handle: string) => !handle.startsWith(GUEST_HANDLE);
const guestHandle = () => GUEST_HANDLE + randomText("0123456789abcdefghjkmnpqrstvwxyz", 12);

export const guestProfile = (db: D1Database, userId: string, timezone: string, now: string) =>
  db
    .prepare(`INSERT INTO profiles (user_id, handle, display_name, bio, timezone, default_direction, created_at, updated_at) VALUES (?, ?, '名無し', '', ?, 'horizontal', ?, ?)
              RETURNING handle, display_name, bio, timezone, default_direction`)
    .bind(userId, guestHandle(), timezone, now, now);

/** 何も書かないまま開けなくなったゲストを片づける（作品のある人は残す） */
export const sweepEmptyGuests = (db: D1Database, now: string) =>
  db
    .prepare(
      `DELETE FROM "user" WHERE id IN (SELECT u.id FROM "user" u
        WHERE ${LAPSED_GUEST("u.id", "?1")} AND u."createdAt" < ?2 AND EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = u.id AND p.handle LIKE '${GUEST_HANDLE}%')
          AND NOT EXISTS (SELECT 1 FROM works w WHERE w.user_id = u.id) LIMIT 50)`,
    )
    .bind(now, new Date(Date.parse(now) - 86_400_000).toISOString());

/** ゲストが、前に登録したほうで入り直したとき：書いた本を移し、ゲストの利用者を消す */
export async function adoptGuest(db: D1Database, guestId: string, userId: string) {
  if (guestId === userId || (await isRegistered(db, guestId))) return;
  await db.batch([
    db.prepare(`UPDATE works SET user_id = ? WHERE user_id = ? AND written > 0`).bind(userId, guestId),
    db.prepare(`DELETE FROM "user" WHERE id = ?`).bind(guestId),
  ]);
}

// ------------------------------------------------------------ 復旧コード

/** 読みまちがえやすい字（I L O U）を除いた32字。20字で100ビットになり、総当たりはできない */
const CODE_LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 20;

function randomText(letters: string, n: number) {
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => letters[b % 32]).join("");
}

/** 打ち込まれたコードをそろえる：全角・小文字・区切り・まちがえやすい字。形が違えば null */
export function readCode(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 100) return null;
  const s = v.normalize("NFKC").toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return s.length === CODE_LENGTH && [...s].every((c) => CODE_LETTERS.includes(c)) ? s : null;
}

const hashCode = async (code: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`365notes:recovery:${code}`)))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** 新しいコードを作る。控えたと確かめるまで、前のコードは残す */
export async function issueCode(db: D1Database, userId: string): Promise<string> {
  const code = randomText(CODE_LETTERS, CODE_LENGTH);
  await db.batch([
    db.prepare(`DELETE FROM recovery_codes WHERE user_id = ? AND confirmed_at IS NULL`).bind(userId),
    db.prepare(`INSERT INTO recovery_codes (code_hash, user_id, created_at) VALUES (?, ?, ?)`).bind(await hashCode(code), userId, new Date().toISOString()),
  ]);
  return code.match(/.{4}/g)!.join("-");
}

/** 控えた：このコードだけを残す */
export async function confirmCode(db: D1Database, userId: string, code: string): Promise<boolean> {
  const hash = await hashCode(code);
  const [r] = await db.batch([
    db.prepare(`UPDATE recovery_codes SET confirmed_at = COALESCE(confirmed_at, ?) WHERE code_hash = ? AND user_id = ?`).bind(new Date().toISOString(), hash, userId),
    db.prepare(`DELETE FROM recovery_codes WHERE user_id = ?1 AND code_hash <> ?2 AND EXISTS (SELECT 1 FROM recovery_codes WHERE user_id = ?1 AND code_hash = ?2)`).bind(userId, hash),
  ]);
  return r!.meta.changes > 0;
}

export const userOfCode = async (db: D1Database, code: string) =>
  (await db.prepare(`SELECT user_id FROM recovery_codes WHERE code_hash = ?`).bind(await hashCode(code)).first<{ user_id: string }>())?.user_id ?? null;

export const placeholderEmail = () => `${newId()}@guest.invalid`;
