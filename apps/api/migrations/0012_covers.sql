-- 表紙の形と色（「label-ai」など）。空なら、おまかせ（題の札に、作品ごとに決まる色）。写真は端末の中だけに置き、ここには持たない
ALTER TABLE works ADD COLUMN cover TEXT NOT NULL DEFAULT '';
