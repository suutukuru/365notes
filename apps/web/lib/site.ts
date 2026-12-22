/** サービスの名前（仮） */
export const SITE_NAME = "365日かけて完成させる小説/エッセイ";
/** ホーム画面のアイコンの下など、長い名前が入らないところ */
export const SITE_SHORT = "365日かけて";

/**
 * 規約などに載せること。まだ決まっていないものは null（画面には「準備中」と出る）。
 * 決まったらここだけを変える。
 */
export const OPERATOR: string | null = null;
/** 問い合わせ先のメールアドレス */
export const CONTACT_EMAIL: string | null = null;
/** 利用規約・プライバシーポリシーを確定した日（例：2027年1月1日） */
export const TERMS_DATE: string | null = null;

/** ヘッダーのメニューに並べるページ */
export const INFO_PAGES = [
  ["/about", "このサイトについて"],
  ["/help", "使い方・よくある質問"],
  ["/terms", "利用規約"],
  ["/privacy", "プライバシーポリシー"],
  ["/contact", "お問い合わせ"],
] as const;
