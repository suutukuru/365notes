-- 運営から書き手への知らせ。作品が消えても残るよう、題を写しておく
CREATE TABLE notices (
  id         TEXT PRIMARY KEY NOT NULL,
  user_id    TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('hidden', 'shown', 'deleted', 'message')),
  title      TEXT NOT NULL,
  message    TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  read_at    TEXT
);
CREATE INDEX notices_by_user ON notices (user_id, created_at);

-- 書き手が退会した時刻（運営が、残っている作品を片づけるときの目安）
ALTER TABLE works ADD COLUMN departed_at TEXT;
