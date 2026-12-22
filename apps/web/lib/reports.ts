/** 通報の理由（サーバの REASONS と同じ並び） */
export const REASONS = [
  ["rights", "ほかの人の権利を侵している（無断転載など）"],
  ["harassment", "嫌がらせ・差別・個人情報"],
  ["minor", "児童の性的な搾取にあたる"],
  ["illegal", "そのほか、法令に反する"],
  ["spam", "宣伝や勧誘だけのもの"],
  ["other", "そのほか"],
] as const;
export const reasonLabel = (r: string) => REASONS.find(([k]) => k === r)?.[1] ?? r;
