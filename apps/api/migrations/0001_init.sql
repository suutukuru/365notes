-- ============================================================
-- 認証（Better Auth が使うテーブル）
-- ============================================================
CREATE TABLE "user" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL UNIQUE,
  "emailVerified" INTEGER NOT NULL DEFAULT 0,
  "image" TEXT,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL
);

CREATE TABLE "session" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "expiresAt" DATE NOT NULL,
  "token" TEXT NOT NULL UNIQUE,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
);
CREATE INDEX "session_userId_idx" ON "session"("userId");

CREATE TABLE "account" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "accountId" TEXT NOT NULL,
  "providerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "accessToken" TEXT,
  "refreshToken" TEXT,
  "idToken" TEXT,
  "accessTokenExpiresAt" DATE,
  "refreshTokenExpiresAt" DATE,
  "scope" TEXT,
  "password" TEXT,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL
);
CREATE INDEX "account_userId_idx" ON "account"("userId");

CREATE TABLE "verification" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "identifier" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "expiresAt" DATE NOT NULL,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL
);
CREATE INDEX "verification_identifier_idx" ON "verification"("identifier");

-- ============================================================
-- アプリ
-- ============================================================

-- プロフィール（auth の user と 1:1）。handle = ユーザーID、display_name = 表示名
CREATE TABLE profiles (
  user_id           TEXT PRIMARY KEY NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  handle            TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name      TEXT NOT NULL,
  bio               TEXT NOT NULL DEFAULT '',
  avatar_key        TEXT,
  timezone          TEXT NOT NULL DEFAULT 'Asia/Tokyo',
  default_direction TEXT NOT NULL DEFAULT 'horizontal'
                    CHECK (default_direction IN ('vertical', 'horizontal')),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);

-- 年単位の本。1ユーザー1年1冊を DB で保証する
CREATE TABLE books (
  id         TEXT PRIMARY KEY NOT NULL,
  user_id    TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  year       INTEGER NOT NULL,
  title      TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, year)
);

-- 綴じられた投稿（1日1つ）
CREATE TABLE entries (
  id                TEXT PRIMARY KEY NOT NULL,
  book_id           TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  user_id           TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  entry_date        TEXT NOT NULL,          -- 投稿対象日 YYYY-MM-DD
  content           TEXT NOT NULL,
  char_count        INTEGER NOT NULL,
  visibility        TEXT NOT NULL DEFAULT 'private'
                    CHECK (visibility IN ('public', 'private')),
  writing_direction TEXT NOT NULL DEFAULT 'horizontal'
                    CHECK (writing_direction IN ('vertical', 'horizontal')),
  revision          INTEGER NOT NULL DEFAULT 1, -- 楽観ロック（端末間の競合検出）
  rand              REAL NOT NULL,              -- ランダム抽選用 [0,1)
  created_at        TEXT NOT NULL,              -- 初めて綴じた日時 UTC（不変）
  recorded_date     TEXT NOT NULL,              -- created_at を書き手の現地日付にしたもの（不変）
  recorded_tz       TEXT NOT NULL,              -- recorded_date を確定したタイムゾーン
  updated_at        TEXT NOT NULL,
  published_at      TEXT,                       -- 最後にひらいた日時（外部には出さない）
  UNIQUE (book_id, entry_date),
  UNIQUE (user_id, entry_date)
);
CREATE INDEX entries_public_by_date ON entries(entry_date) WHERE visibility = 'public';
CREATE INDEX entries_public_by_rand ON entries(rand) WHERE visibility = 'public';
CREATE INDEX entries_public_by_user ON entries(user_id, entry_date) WHERE visibility = 'public';

-- 自動保存中の原稿。公開系のクエリからは決して参照しない
CREATE TABLE entry_drafts (
  user_id           TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  entry_date        TEXT NOT NULL,
  content           TEXT NOT NULL,
  writing_direction TEXT NOT NULL CHECK (writing_direction IN ('vertical', 'horizontal')),
  base_revision     INTEGER NOT NULL,  -- どの版の entries をもとに書いているか（0 = 新規）
  draft_revision    INTEGER NOT NULL,  -- 下書き自体の版（端末間の競合検出）
  updated_at        TEXT NOT NULL,
  PRIMARY KEY (user_id, entry_date)
);
