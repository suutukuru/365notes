-- 組みの決まり（作品ごと）と、頁の頭に刷るもの（作品の決まり＋頁ごとの上書き）
--   heading：day = 第N日 / day_date = 第N日と日付 / date = 日付 / none = 何も刷らない
ALTER TABLE works ADD COLUMN heading TEXT NOT NULL DEFAULT 'day' CHECK (heading IN ('day', 'day_date', 'date', 'none'));
-- 改行を段落とみなし、行頭を一字下げて組むか（会話文などは下げない）
ALTER TABLE works ADD COLUMN indent INTEGER NOT NULL DEFAULT 1 CHECK (indent IN (0, 1));
-- 空行：literal = 書いたとおりに空ける / paragraph = 一つ目は段落の区切りとみなして空けない
ALTER TABLE works ADD COLUMN blank_lines TEXT NOT NULL DEFAULT 'literal' CHECK (blank_lines IN ('literal', 'paragraph'));
-- NULL = 作品の決まりどおり
ALTER TABLE parts ADD COLUMN heading TEXT CHECK (heading IN ('day', 'day_date', 'date', 'none'));
