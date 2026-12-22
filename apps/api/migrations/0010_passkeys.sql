-- パスキーと復旧コード。メールアドレスもパスワードも預からない。
-- ゲスト（登録せずに書いている人）は、パスキーをまだ持たない利用者のこと。別の印は持たない

CREATE TABLE "passkey" (
  "id"           TEXT PRIMARY KEY NOT NULL,
  "name"         TEXT,
  "publicKey"    TEXT NOT NULL,
  "userId"       TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "credentialID" TEXT NOT NULL UNIQUE,
  "counter"      INTEGER NOT NULL,
  "deviceType"   TEXT NOT NULL,
  "backedUp"     INTEGER NOT NULL,
  "transports"   TEXT,
  "createdAt"    DATE,
  "aaguid"       TEXT
);
CREATE INDEX "passkey_userId_idx" ON "passkey"("userId");

-- 復旧コード。もとの文字には戻せない形だけを持つ。
-- 作り直したとき、控えたと確かめる（confirmed_at）までは、前のコードも使える
CREATE TABLE recovery_codes (
  code_hash    TEXT PRIMARY KEY NOT NULL,
  user_id      TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  created_at   TEXT NOT NULL,
  confirmed_at TEXT
);
CREATE INDEX recovery_codes_by_user ON recovery_codes (user_id);

-- 接続元のアドレスとブラウザの種類は、もう残さない
UPDATE "session" SET "ipAddress" = NULL, "userAgent" = NULL;
