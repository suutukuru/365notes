-- 書き直す前の文。まちがって消したときに戻せるように残す（本人にだけ見せる）。
-- part が消えても残すので、parts ではなく works にひもづける。
CREATE TABLE part_versions (
  work_id    TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  day        INTEGER NOT NULL,
  revision   INTEGER NOT NULL,
  content    TEXT NOT NULL,
  char_count INTEGER NOT NULL,
  saved_at   TEXT NOT NULL,               -- この文を最後に保存した時刻
  PRIMARY KEY (work_id, day, revision)
);
