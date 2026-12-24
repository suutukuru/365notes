-- 何日に、何字ふえたか（本人にだけ見せる）。文を保存するたびに、前の文との字数の差を、書いた日に足す。
-- 減らした日は負の数になる。date は書き手の時間帯での日付
CREATE TABLE writing_days (
  work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  date    TEXT NOT NULL,
  chars   INTEGER NOT NULL,
  PRIMARY KEY (work_id, date)
);

-- これまでの分は、書き直す前の文が残っているところから割り出す（日本時間の日付で）
INSERT INTO writing_days (work_id, date, chars)
SELECT work_id, date(at, '+9 hours'), SUM(added) FROM (
  SELECT work_id, at, chars - COALESCE(LAG(chars) OVER (PARTITION BY work_id, day ORDER BY revision), 0) AS added FROM (
    SELECT v.work_id, v.day, v.revision, v.char_count AS chars, v.saved_at AS at
      FROM part_versions v JOIN parts p ON p.work_id = v.work_id AND p.day = v.day AND v.revision < p.revision
    UNION ALL
    SELECT work_id, day, revision, char_count, updated_at FROM parts
  )
) GROUP BY 1, 2;
