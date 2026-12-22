-- 運営が公開を止めた作品（書き手の visibility とは別に持つ。書き手が公開に切りかえても出ない）
ALTER TABLE works ADD COLUMN suspended_at TEXT;

-- 通報。だれが知らせたかは、同じ人の重なりを防ぐためだけに持ち、書き手にも管理の画面にも出さない
CREATE TABLE reports (
  id          TEXT PRIMARY KEY NOT NULL,
  work_id     TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  day         INTEGER,                    -- NULL＝作品ぜんたい
  reporter_id TEXT REFERENCES "user"("id") ON DELETE SET NULL,
  reason      TEXT NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL,
  closed_at   TEXT                        -- 見終わった時刻
);
CREATE UNIQUE INDEX reports_open ON reports (work_id, reporter_id) WHERE closed_at IS NULL;
CREATE INDEX reports_reporter ON reports (reporter_id, created_at);

-- 退会した人のユーザーID。なりすましを防ぐため、もとの文字は残さず、照らし合わせる印だけを持つ
CREATE TABLE retired_handles (
  handle_hash TEXT PRIMARY KEY NOT NULL
);
