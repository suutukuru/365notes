/**
 * 暫定値（docs/DESIGN.md §8）。仕様が確定したらここだけを変える。
 */
export const CONFIG = {
  /** #1 一日の文字数上限：暫定の安全弁 */
  maxEntryChars: 20_000,
  /** 結合文字の連続などで文字数上限をすり抜けられないよう、UTF-16 の長さにも上限を置く */
  maxEntryCodeUnits: 80_000,
  /** 鍵を足す・消す、復旧コードを作るとき、何分以内の確かめ直しを求めるか */
  freshMinutes: 10,
  /** 作品の題・あらすじの長さ */
  maxTitleChars: 40,
  maxSynopsisChars: 400,
  /** 日付と結びつけない作品の、回の数の上限 */
  maxParts: 999,
  /** 1人が作れる作品の数（悪用への安全弁） */
  maxWorksPerUser: 50,
  /** 前の文：何分おきに残すか・何字減ったらすぐ残すか・一日の頁ごとにいくつまで残すか */
  versionEveryMinutes: 10,
  versionShrinkChars: 50,
  maxVersionsPerPart: 50,
  /** 復元で一度に送れる日数 */
  maxRestoreParts: 60,
  /** 通報：添える言葉の長さと、1人が一日に送れる数 */
  maxReportNoteChars: 400,
  /** 運営から書き手へのひとこと */
  maxNoticeChars: 400,
  maxReportsPerDay: 20,
  /** 公開中の文に何字書き足して出したら、本棚の前へ出すか */
  bumpChars: 100,
  /** みんなの本棚：1回に返す件数 */
  shelfLimit: 30,
  /** 目次に出す書き出しの文字数 */
  openingChars: 40,
  handlePattern: /^[a-z0-9_]{3,20}$/,
  maxDisplayNameChars: 40,
  maxBioChars: 400,
} as const;
