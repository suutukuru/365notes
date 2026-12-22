-- ============================================================
-- 日記（年ごとの本）から、365日かけて書く作品へ
--   books → works（作品。1人が何冊でも同時に書ける）
--   entries + entry_drafts → parts（第N日の分。出すまで他人には読まれない）
-- ============================================================

CREATE TABLE works (
  id                TEXT PRIMARY KEY NOT NULL,   -- 推測できないランダムID（URLに出る）
  user_id           TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  title             TEXT NOT NULL DEFAULT '',    -- 空 = 無題
  synopsis          TEXT NOT NULL DEFAULT '',
  start_date        TEXT NOT NULL,               -- 第1日 YYYY-MM-DD（作ったあとは変えない）
  days              INTEGER NOT NULL,            -- 365（暦の一年で閏年なら 366）
  writing_direction TEXT NOT NULL DEFAULT 'vertical' CHECK (writing_direction IN ('vertical', 'horizontal')),
  visibility        TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public', 'private')),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX works_by_user ON works(user_id, created_at);
CREATE INDEX works_public ON works(id) WHERE visibility = 'public';

-- content は書き手の手元の文。読者に見えるのは released_content だけ（出したときの写し）。
-- 出したあとの推敲は、もう一度出すまで読者には見えない。
CREATE TABLE parts (
  work_id          TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  day              INTEGER NOT NULL,             -- 第N日（1 から）
  content          TEXT NOT NULL,
  char_count       INTEGER NOT NULL,
  revision         INTEGER NOT NULL DEFAULT 1,   -- 楽観ロック（端末間の競合検出）
  released_content TEXT,                         -- NULL = まだ出していない
  released_chars   INTEGER,
  released_at      TEXT,                         -- はじめて出した日時（外部には出さない）
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  PRIMARY KEY (work_id, day)
);
CREATE INDEX parts_released ON parts(work_id, day) WHERE released_content IS NOT NULL;

-- 消した頁の最後の版番号（同じ日を書き直したとき、続きから振る）
CREATE TABLE part_tombstones (
  work_id       TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  day           INTEGER NOT NULL,
  last_revision INTEGER NOT NULL,
  PRIMARY KEY (work_id, day)
);

-- 「続きを楽しみにしてる」。1人1作品に1つ
CREATE TABLE cheers (
  work_id    TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (work_id, user_id)
);
CREATE INDEX cheers_by_user ON cheers(user_id, created_at);

-- ------------------------------------------------------------ これまでの本を作品として引き継ぐ
INSERT INTO works (id, user_id, title, synopsis, start_date, days, writing_direction, visibility, created_at, updated_at)
SELECT b.id, b.user_id, COALESCE(b.title, b.year || '年の本'), '', b.year || '-01-01',
       CAST(julianday((b.year + 1) || '-01-01') - julianday(b.year || '-01-01') AS INTEGER),
       COALESCE((SELECT p.default_direction FROM profiles p WHERE p.user_id = b.user_id), 'horizontal'),
       CASE WHEN EXISTS (SELECT 1 FROM entries e WHERE e.book_id = b.id AND e.visibility = 'public') THEN 'public' ELSE 'private' END,
       b.created_at, b.created_at
  FROM books b;

-- 下書きだけがあって本がまだない年
INSERT INTO works (id, user_id, title, synopsis, start_date, days, writing_direction, visibility, created_at, updated_at)
SELECT lower(hex(randomblob(16))), d.user_id, d.y || '年の本', '', d.y || '-01-01',
       CAST(julianday((d.y + 1) || '-01-01') - julianday(d.y || '-01-01') AS INTEGER),
       COALESCE((SELECT p.default_direction FROM profiles p WHERE p.user_id = d.user_id), 'horizontal'),
       'private', d.at, d.at
  FROM (SELECT user_id, CAST(substr(entry_date, 1, 4) AS INTEGER) AS y, MIN(updated_at) AS at FROM entry_drafts GROUP BY user_id, y) d
 WHERE NOT EXISTS (SELECT 1 FROM books b WHERE b.user_id = d.user_id AND b.year = d.y);

INSERT INTO parts (work_id, day, content, char_count, revision, released_content, released_chars, released_at, created_at, updated_at)
SELECT e.book_id, CAST(julianday(e.entry_date) - julianday(substr(e.entry_date, 1, 4) || '-01-01') AS INTEGER) + 1,
       e.content, e.char_count, e.revision,
       CASE WHEN e.visibility = 'public' THEN e.content END,
       CASE WHEN e.visibility = 'public' THEN e.char_count END,
       CASE WHEN e.visibility = 'public' THEN COALESCE(e.published_at, e.updated_at) END,
       e.created_at, e.updated_at
  FROM entries e;

-- 書きかけのうち、いまの頁より古い版をもとにしたもの（別の端末に残っていた下書き）は、
-- 新しい文を上書きしないように別の表に取っておく（画面には出さない）
CREATE TABLE legacy_drafts (
  user_id    TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  entry_date TEXT NOT NULL,
  content    TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, entry_date)
);
INSERT INTO legacy_drafts (user_id, entry_date, content, updated_at)
SELECT d.user_id, d.entry_date, d.content, d.updated_at
  FROM entry_drafts d JOIN entries e ON e.user_id = d.user_id AND e.entry_date = d.entry_date
 WHERE d.base_revision <> e.revision AND d.content <> e.content AND trim(d.content, ' ' || char(9, 10, 13, 12288)) <> '';

-- 残りの書きかけは手元の文に。出してある文（released_content）は変えない
INSERT INTO parts (work_id, day, content, char_count, revision, created_at, updated_at)
SELECT w.id, CAST(julianday(d.entry_date) - julianday(w.start_date) AS INTEGER) + 1,
       d.content, length(d.content), 1, d.updated_at, d.updated_at
  FROM entry_drafts d JOIN works w ON w.user_id = d.user_id AND w.start_date = substr(d.entry_date, 1, 4) || '-01-01'
 WHERE trim(d.content, ' ' || char(9, 10, 13, 12288)) <> ''
   AND NOT EXISTS (SELECT 1 FROM entries e WHERE e.user_id = d.user_id AND e.entry_date = d.entry_date AND e.revision <> d.base_revision)
ON CONFLICT (work_id, day) DO UPDATE
   SET content = excluded.content, char_count = excluded.char_count, revision = parts.revision + 1, updated_at = excluded.updated_at;

INSERT INTO part_tombstones (work_id, day, last_revision)
SELECT w.id, CAST(julianday(t.entry_date) - julianday(w.start_date) AS INTEGER) + 1, t.last_revision
  FROM entry_tombstones t JOIN works w ON w.user_id = t.user_id AND w.start_date = substr(t.entry_date, 1, 4) || '-01-01';

DROP TABLE entry_tombstones;
DROP TABLE entry_drafts;
DROP TABLE entries;
DROP TABLE books;
