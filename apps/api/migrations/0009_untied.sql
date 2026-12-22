-- 日付との結びつき。1＝第N日は暦の一日 / 0＝日付とは関係なく、第1回・第2回…と書いていく
ALTER TABLE works ADD COLUMN dated INTEGER NOT NULL DEFAULT 1;
-- 書き終えた時刻。NULL＝書いている途中（いつでも書きはじめに戻せる）
ALTER TABLE works ADD COLUMN finished_at TEXT;

-- 数え直さないための控え。parts が変わるたびに、下の仕掛けが合わせる
ALTER TABLE works ADD COLUMN written INTEGER NOT NULL DEFAULT 0;
ALTER TABLE works ADD COLUMN chars INTEGER NOT NULL DEFAULT 0;
ALTER TABLE works ADD COLUMN released INTEGER NOT NULL DEFAULT 0;
ALTER TABLE works ADD COLUMN released_chars INTEGER NOT NULL DEFAULT 0;
ALTER TABLE works ADD COLUMN released_last INTEGER NOT NULL DEFAULT 0;
ALTER TABLE works ADD COLUMN released_new TEXT NOT NULL DEFAULT '';

UPDATE works SET
  written        = (SELECT COUNT(*) FROM parts p WHERE p.work_id = works.id AND p.content <> ''),
  chars          = (SELECT COALESCE(SUM(p.char_count), 0) FROM parts p WHERE p.work_id = works.id),
  released       = (SELECT COUNT(*) FROM parts p WHERE p.work_id = works.id AND p.released_content IS NOT NULL),
  released_chars = (SELECT COALESCE(SUM(p.released_chars), 0) FROM parts p WHERE p.work_id = works.id),
  released_last  = (SELECT COALESCE(MAX(p.day), 0) FROM parts p WHERE p.work_id = works.id AND p.released_content IS NOT NULL),
  released_new   = (SELECT COALESCE(MAX(p.released_at), '') FROM parts p WHERE p.work_id = works.id AND p.released_content IS NOT NULL);

CREATE INDEX works_shelf ON works (released_new DESC, id) WHERE visibility = 'public' AND suspended_at IS NULL AND released > 0;

CREATE TRIGGER parts_count_insert AFTER INSERT ON parts BEGIN
  UPDATE works SET
    written = written + (NEW.content <> ''),
    chars = chars + NEW.char_count,
    released = released + (NEW.released_content IS NOT NULL),
    released_chars = released_chars + COALESCE(NEW.released_chars, 0),
    released_last = MAX(released_last, CASE WHEN NEW.released_content IS NULL THEN 0 ELSE NEW.day END),
    released_new = MAX(released_new, CASE WHEN NEW.released_content IS NULL THEN '' ELSE COALESCE(NEW.released_at, '') END)
  WHERE id = NEW.work_id;
END;

CREATE TRIGGER parts_count_delete AFTER DELETE ON parts BEGIN
  UPDATE works SET
    written = written - (OLD.content <> ''),
    chars = chars - OLD.char_count,
    released = released - (OLD.released_content IS NOT NULL),
    released_chars = released_chars - COALESCE(OLD.released_chars, 0)
  WHERE id = OLD.work_id;
  UPDATE works SET
    released_last = (SELECT COALESCE(MAX(p.day), 0) FROM parts p WHERE p.work_id = OLD.work_id AND p.released_content IS NOT NULL),
    released_new = (SELECT COALESCE(MAX(p.released_at), '') FROM parts p WHERE p.work_id = OLD.work_id AND p.released_content IS NOT NULL)
  WHERE id = OLD.work_id AND OLD.released_content IS NOT NULL;
END;

CREATE TRIGGER parts_count_update AFTER UPDATE OF content, char_count, released_content, released_chars ON parts BEGIN
  UPDATE works SET
    written = written + (NEW.content <> '') - (OLD.content <> ''),
    chars = chars + NEW.char_count - OLD.char_count,
    released = released + (NEW.released_content IS NOT NULL) - (OLD.released_content IS NOT NULL),
    released_chars = released_chars + COALESCE(NEW.released_chars, 0) - COALESCE(OLD.released_chars, 0),
    released_last = MAX(released_last, CASE WHEN NEW.released_content IS NULL THEN 0 ELSE NEW.day END),
    released_new = MAX(released_new, CASE WHEN NEW.released_content IS NULL THEN '' ELSE COALESCE(NEW.released_at, '') END)
  WHERE id = NEW.work_id;
  UPDATE works SET
    released_last = (SELECT COALESCE(MAX(p.day), 0) FROM parts p WHERE p.work_id = NEW.work_id AND p.released_content IS NOT NULL),
    released_new = (SELECT COALESCE(MAX(p.released_at), '') FROM parts p WHERE p.work_id = NEW.work_id AND p.released_content IS NOT NULL)
  WHERE id = NEW.work_id AND OLD.released_content IS NOT NULL AND NEW.released_content IS NULL;
END;
