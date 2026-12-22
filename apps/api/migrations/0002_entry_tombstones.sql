-- 消した頁の最後の版番号。同じ日にもう一度書いたとき、版番号を続きから振るために使う。
-- （1 から振り直すと、別の端末に残っていた古い版番号が新しい頁と一致し、上書き・削除してしまう）
CREATE TABLE entry_tombstones (
  user_id       TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  entry_date    TEXT NOT NULL,
  last_revision INTEGER NOT NULL,
  PRIMARY KEY (user_id, entry_date)
);
