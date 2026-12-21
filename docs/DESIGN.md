# 365notes 設計書（v0.1）

> 「自分の一年を一冊の本にする。そして、誰かの一年を読む。」

この文書は要件定義をもとに、システム構成・データベース・画面遷移・主要コンポーネントを具体化したものです。
**未確定事項（§8）は勝手に確定させず、暫定値として「設定値1か所で差し替えられる形」で実装し、選択肢とメリット・デメリットを併記しています。**

---

## 1. デザインの世界観

「デジタルの日記アプリ」ではなく「手元にある和綴じの本」に近づける。

| 要素 | 方針 |
| --- | --- |
| 紙 | 生成り（きなり）色の地。ごく薄い紙の繊維テクスチャ（CSSのみ、画像なし）。純白は使わない |
| 墨 | 文字は真っ黒ではなく墨色 `#2b2722`。補助文字は薄墨 |
| 差し色 | 朱（`#b4462f`）のみ。印鑑・栞・押印のように「しるし」としてだけ使う |
| 書体 | 本文は明朝体（暫定：Shippori Mincho）。UIも明朝を基本とし、ゴシックは使わない |
| 線 | 罫線は細く、薄墨。ボックスやカードの影は使わない（紙は浮かない） |
| 動き | 最小限。ページ送りは紙が「めくれる」ではなく「すっと替わる」程度 |
| 言葉 | 「投稿」ではなく「綴る」、「保存」ではなく「綴じる」、「公開」は「ひらく」/「とじる」など、本の語彙に寄せる（UI文言のみ。内部名は英語） |

避けるもの：角丸カードの並ぶダッシュボード、ハートやカウンタ、通知バッジ、無限スクロールのタイムライン。

---

## 2. システム構成

```
┌──────────── ブラウザ（スマホ最優先） ────────────┐
│  Next.js (App Router, React 19)                 │
│   ・執筆画面：textarea ベースの専用エディタ        │
│   ・読書画面：実測ベースのページ分割レンダラ        │
│   ・未送信の文章は localStorage に即時退避          │
└────────────┬────────────────────────────────────┘
             │ 同一オリジン /api/*（Cookieセッション）
┌────────────▼────────────────────────────────────┐
│  Cloudflare Workers（Hono）  apps/api             │
│   ・認証（Better Auth：暫定 メール+パスワード）     │
│   ・認可（公開/非公開はすべてここで判定）            │
│   ・D1 へのアクセスはここだけ                        │
└────────────┬────────────────────────────────────┘
             │
        Cloudflare D1（SQLite）      R2（画像：将来） KV（必要時）
```

### 判断理由

* **API を Next.js から分離**：公開/非公開の認可ロジックを 1 か所（Worker）に閉じ込め、テストを Workers 実ランタイム（`@cloudflare/vitest-pool-workers`）で行うため。フロントは表示に徹し、非公開データを一切受け取らない。
* **同一オリジン**：本番は同一ドメインで `/api/*` を Worker にルーティング、開発時は Next.js の rewrites で中継。Cookie を `SameSite=Lax; HttpOnly; Secure` にでき、CORS を開けずに済む。
* **フロントのデプロイ**：Next.js は `@opennextjs/cloudflare` で Workers 上にデプロイ可能（フェーズ2で設定）。

### リポジトリ構成

```
apps/
  api/   Hono + D1。migrations/, src/, test/
  web/   Next.js。app/, components/, lib/
docs/    本書
```

---

## 3. データベース設計（D1 / SQLite）

```sql
-- 認証（Better Auth が管理）: user, session, account, verification
-- アプリのプロフィールは auth の user と 1:1 で分離する
profiles (
  user_id        TEXT PRIMARY KEY  -- = auth user.id
  handle         TEXT UNIQUE NOT NULL  -- ユーザーID（URLに出る。英数と_、3-20字、小文字で一意）
  display_name   TEXT NOT NULL         -- 表示名（自由、実名不要）
  bio            TEXT
  avatar_key     TEXT                  -- R2 のキー（将来）
  timezone       TEXT NOT NULL DEFAULT 'Asia/Tokyo'  -- 「当日」の判定に使う
  default_direction TEXT NOT NULL DEFAULT 'horizontal'
  created_at, updated_at
)

books (
  id         TEXT PRIMARY KEY      -- ランダムID
  user_id    TEXT NOT NULL
  year       INTEGER NOT NULL
  title      TEXT                  -- 将来：本に題をつける
  created_at
  UNIQUE (user_id, year)           -- 1ユーザー1年1冊を DB で保証
)

entries (
  id                TEXT PRIMARY KEY     -- ランダムID（連番にしない＝件数を推測させない）
  book_id           TEXT NOT NULL
  user_id           TEXT NOT NULL        -- 非正規化（同日検索・ランダム抽選を速くする）
  entry_date        TEXT NOT NULL        -- 投稿対象日 'YYYY-MM-DD'
  content           TEXT NOT NULL
  char_count        INTEGER NOT NULL
  visibility        TEXT NOT NULL DEFAULT 'private'  CHECK IN ('public','private')
  writing_direction TEXT NOT NULL DEFAULT 'horizontal' CHECK IN ('vertical','horizontal')
  created_at        TEXT NOT NULL        -- 実際に初めて綴じた日時（UTC, 不変）
  recorded_date     TEXT NOT NULL        -- created_at を本人のタイムゾーンで日付化（不変）
  updated_at        TEXT NOT NULL
  published_at      TEXT                 -- 最後にひらいた日時（将来の「新着」等に備える）
  UNIQUE (book_id, entry_date)          -- 1日1投稿
)
INDEX (visibility, entry_date)          -- 同じ日の他人の文章
INDEX (user_id, entry_date)

entry_drafts (                          -- 自動保存の作業中原稿
  user_id           TEXT NOT NULL
  entry_date        TEXT NOT NULL
  content           TEXT NOT NULL
  writing_direction TEXT NOT NULL
  updated_at        TEXT NOT NULL
  PRIMARY KEY (user_id, entry_date)
)
```

### 設計上のポイント

* **後日記録**：`recorded_date != entry_date` のときに「◯月◯日 記録」と表示。`recorded_date` は作成時に本人のタイムゾーンで確定し、編集で変わらない。UTC の日付で比較すると日本時間の朝に書いた日記が「前日の記録」になるため、タイムゾーン付きで確定させる。
* **下書きと本文を分ける（重要）**：自動保存は `entry_drafts` にだけ書く。「綴じる」で `entries` に反映。
  公開済みの文章を推敲している途中の文が、読者に見えてしまう事故を構造的に防ぐ。`entry_drafts` は公開系 API から一切参照しない。
* **未来の日付は不可**（暫定）：日記の性質上、本人のタイムゾーンでの「今日」まで。
* **本は遅延作成**：その年に初めて綴じたときに `books` を作る。他人から見える「本の一覧」は**公開投稿が1つ以上ある年だけ**を返す（非公開だけの年があることも悟らせない）。

---

## 4. 認可ルール（サーバー側で必ず判定）

| リクエスト | 自分 | 他人 / 未ログイン |
| --- | --- | --- |
| 本の年一覧 | すべて | 公開投稿のある年のみ |
| カレンダー（年） | 全投稿の日付（＋公開/非公開の区別、下書きの有無） | 公開投稿の日付のみ |
| 投稿本文 | 公開・非公開とも | 公開のみ。非公開・存在しないは**同じ 404** |
| 前後の投稿 | すべての投稿の中で前後 | 公開投稿の中で前後 |
| 同じ日の文章 | 他人の公開投稿のみ（自分は除外） | 公開投稿のみ |
| ランダム | 他人の公開投稿のみ | 公開投稿のみ |
| 下書き | 本人のみ | 一切不可 |

* 他人向けのクエリは**必ず SQL に `visibility = 'public'` を含める**（取得後にフィルタしない）。件数・日付・ID すべてが公開集合からのみ導出されるようにする。
* 他人向けの投稿は `handle + 日付` で参照し、内部 ID は露出させない。
* 認可は `viewerId === ownerId` の 1 関数に集約し、テストで網羅する。

---

## 5. API 設計（`/api`）

| Method | Path | 内容 |
| --- | --- | --- |
| * | `/api/auth/*` | Better Auth |
| GET | `/api/me` | 自分のプロフィール（未作成なら `profile: null`） |
| PUT | `/api/me/profile` | プロフィール作成・更新（handle, display_name, bio, timezone, default_direction） |
| GET | `/api/me/books` | 自分の本（年）一覧と各年の投稿数 |
| GET | `/api/me/calendar/:year` | 自分の年間カレンダー |
| GET | `/api/me/entries/:date` | 自分の投稿＋下書き |
| PUT | `/api/me/drafts/:date` | 下書きの自動保存 |
| DELETE | `/api/me/drafts/:date` | 下書きの破棄 |
| PUT | `/api/me/entries/:date` | 綴じる（作成／更新）。下書きは削除 |
| PATCH | `/api/me/entries/:date/visibility` | ひらく／とじる |
| DELETE | `/api/me/entries/:date` | 削除（将来の確認ダイアログ前提） |
| GET | `/api/users/:handle` | 公開プロフィール＋公開本の年一覧 |
| GET | `/api/users/:handle/calendar/:year` | 公開投稿のある日付 |
| GET | `/api/users/:handle/entries/:date` | 公開投稿本文＋前後の公開投稿の日付 |
| GET | `/api/days/:date` | 同じ日に書かれた他人の公開投稿（抜粋） |
| GET | `/api/random` | ランダムな公開投稿 |

`/api/users/:handle/...` は、閲覧者が本人なら非公開も返す（自分の本を「読む」画面を共通化するため）。

---

## 6. 画面遷移

```
            ┌──────────── ホーム（書斎） ────────────┐
            │ 今日を綴る / 本棚（年の背表紙）/ 出会い    │
            └──┬─────────┬───────────┬──────────┬───┘
               │         │           │          │
          執筆画面   カレンダー   ランダム    同じ日の文章
          /write/    /book/[y]    /random    /day/[date]
          [date]        │           │          │
               │        ▼           ▼          ▼
               └──→ 読書画面  /@[handle]/[date] ◀───────┐
                     │  前後の投稿へ                       │
                     ▼                                    │
               作者の本 /@[handle]（公開プロフィール・本棚）──┤
                     │                                    │
                     ▼                                    │
               作者のカレンダー /@[handle]/year/[y] ────────┘
```

| 画面 | パス | 備考 |
| --- | --- | --- |
| ホーム | `/` | 未ログイン時は紹介＋ランダムな一節 |
| マイページ | `/me` | プロフィール編集・本棚 |
| カレンダー | `/book/[year]` | 自分の一年。月単位、横スワイプで月送り |
| 執筆 | `/write/[date]` | 対象日はURLで決まる（過去日に書ける） |
| 読書 | `/@[handle]/[date]` | 自分の投稿もこの画面で読む |
| 他ユーザー | `/@[handle]` | 公開プロフィール・公開本の一覧 |
| 他ユーザーのカレンダー | `/@[handle]/year/[year]` | |
| ランダム | `/random` | |
| 同じ日 | `/day/[date]` | |
| ログイン | `/login` | |

---

## 7. 主要コンポーネント

### 7.1 エディタ（最重要）

「万年筆で日記帳に書く」感覚を、スマホの文字入力の現実と両立させる。

* **素の `<textarea>` を土台にする**（contenteditable は IME・日本語入力・iOS で不安定になりやすいため）。装飾機能を持たない日記にはプレーンテキストで十分で、データも将来に渡って扱いやすい。
* **縦書き**：`writing-mode: vertical-rl` の textarea。横に伸びていくので、最新の行（左端）へ自動で追従する。
* **紙面**：罫線（横書きは横罫、縦書きは縦罫）を CSS グラデーションで描き、行送りと完全に一致させる。
* **余計なものを出さない**：書いている間はヘッダ・フッタが薄くなる（入力が止まると戻る）。
* **自動保存（3 層）**
  1. キー入力ごとに `localStorage` へ即時退避（オフライン・タブを閉じても消えない）
  2. 入力が 1.5 秒止まったら `PUT /api/me/drafts/:date`（下書き）
  3. 「綴じる」で本文へ反映
  `visibilitychange`/`pagehide` 時にも退避・送信。起動時は「サーバ下書き」「端末の退避」「本文」の新しいものを採用。
* **状態表示**：「端末に保存」「下書き保存済み」「綴じてあります」を小さく文字で。文字数は常に下部に。
* **IME 配慮**：変換中（`compositionstart`〜`end`）は保存しない。
* キーボード表示時に紙面が隠れないよう `visualViewport` に追従。

### 7.2 読書（ページ分割レンダラ）

* 画面の実寸を測り、**同じ書体・字詰めの不可視要素に文字を流し込んで、はみ出す直前で切る**（二分探索）。CSS 段組に頼らないので縦書きでもページ数が確定し、ページ番号が出せる。
* **禁則**：句読点・閉じ括弧などがページ頭に来る場合は前ページに追い込む／ずらす。
* **ページ順**：縦書きは右→左（和書と同じ。左スワイプ＝次）、横書きは左→右。
* 1 画面 1 ページ。画面の左右タップ・スワイプ・キーボードで送る。最後のページの後に「奥付」（日付・記録日・作者・前後の投稿・同じ日の文章）。

### 7.3 カレンダー

* 月ごとの暦。投稿のある日に**朱の点（印）**。自分の暦では、非公開は朱の輪郭、公開は朱の塗り、下書きのみは薄墨の点。
* 年の切り替え（本棚）、月のスワイプ。

---

## 8. 未確定事項：選択肢と暫定値

暫定値はすべて `apps/web/lib/config.ts` / `apps/api/src/config.ts` に集約し、差し替えを容易にしています。

| # | 項目 | 選択肢 | メリット / デメリット | 暫定 |
| --- | --- | --- | --- | --- |
| 1 | 文字数上限 | A. 無制限 / B. 4,000字 / C. 20,000字 | A: 自由だが巨大データ・悪用リスク。B: 日記として自然だが長文派を締め出す。C: 安全弁として十分大きい | **C（安全弁）** |
| 2 | 執筆レイアウト | A. 全画面紙面 / B. 上部に日付・下部にツール | A が集中しやすい。ツールは自動で薄くする | **A＋入力中フェード** |
| 3 | デフォルト文字方向 | A. 横書き / B. 縦書き / C. ユーザー設定 | 縦書きは世界観に合うが、スマホの縦書き入力は端末差が大きい | **C（初期値は横書き）** |
| 4 | フォント | 明朝（Shippori Mincho / Zen Old Mincho / Noto Serif JP） | Shippori は本文の品が良い。Noto は字種が最も広い | **Shippori Mincho** |
| 5 | 文字サイズ・行間 | 固定 / 3段階 / 自由 | 段階式はページ数の再計算が必要 | **固定（設定は将来）** |
| 6 | ページ分割 | A. CSS 段組 / B. 実測分割 | A は軽いが縦書きで不安定・ページ数不明。B は正確 | **B** |
| 7 | ページ送り | なし / フェード / めくり | めくりは重くテンプレ感が出やすい | **短いフェード＋わずかな移動** |
| 8 | 前後投稿の移動 | 同じ本の中 / 年をまたぐ | 年をまたげば一年の「続き」が読める | **年をまたいで同じ作者の前後** |
| 9 | 同日一覧の表示 | 抜粋リスト / 1件ずつ | 抜粋は選べる、1件ずつは偶然性が高い | **冒頭3行の抜粋リスト（毎回シャッフル）** |
| 10 | ランダム抽選 | 一様 / 最近重視 | 一様は「普段出会わない」に合う | **公開投稿から一様、自分は除外** |
| 11 | フォロー等 | なし / 栞（非公開ブックマーク）のみ | 競争を避けるなら「本人にしか見えない栞」が相性良い | **MVPではなし** |
| 12 | 画像 | MVP / 後日 | R2 と容量・モデレーションの検討が必要 | **後日** |
| 13 | 認証 | Better Auth / Auth.js / Cloudflare Access / 自前 | Better Auth は Workers+D1 で動き、Google/Apple/メール・Turnstile を揃えやすい | **Better Auth（メール+パスワードのみ有効）** |
| 14 | エクスポート | テキスト / JSON / PDF（本の体裁） | テキスト・JSON は容易、PDF は印刷用に魅力 | **後日（JSONから）** |

---

## 9. 実装の優先順位

**フェーズ1（コア体験）**——本リポジトリで実装
1. API：スキーマ、認証、自分の本・投稿・下書き、他人の公開本、同じ日、ランダム、認可テスト
2. Web：世界観の基盤（色・書体・紙）、ホーム、カレンダー、エディタ、読書、他ユーザー、同じ日、ランダム、ログイン、プロフィール

**フェーズ2**：Cloudflare への本番デプロイ設定、Turnstile、Google/Apple ログイン、表示設定（文字サイズ・行間）、エクスポート

**フェーズ3**：画像、栞、PDF 書き出し
