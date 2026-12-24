/** 本番の Worker が、はじめに自分で行う移行。ファイルを足したら、ここにも足す（足し忘れは scripts/deploy.mjs が止める） */
import m0001 from "../../migrations/0001_init.sql";
import m0002 from "../../migrations/0002_entry_tombstones.sql";
import m0003 from "../../migrations/0003_works.sql";
import m0004 from "../../migrations/0004_typesetting.sql";
import m0005 from "../../migrations/0005_part_versions.sql";
import m0006 from "../../migrations/0006_reports.sql";
import m0007 from "../../migrations/0007_departed.sql";
import m0008 from "../../migrations/0008_notices.sql";
import m0009 from "../../migrations/0009_untied.sql";
import m0010 from "../../migrations/0010_passkeys.sql";
import m0011 from "../../migrations/0011_writing_days.sql";
import m0012 from "../../migrations/0012_covers.sql";

export const MIGRATIONS = [
  { name: "0001_init.sql", sql: m0001 },
  { name: "0002_entry_tombstones.sql", sql: m0002 },
  { name: "0003_works.sql", sql: m0003 },
  { name: "0004_typesetting.sql", sql: m0004 },
  { name: "0005_part_versions.sql", sql: m0005 },
  { name: "0006_reports.sql", sql: m0006 },
  { name: "0007_departed.sql", sql: m0007 },
  { name: "0008_notices.sql", sql: m0008 },
  { name: "0009_untied.sql", sql: m0009 },
  { name: "0010_passkeys.sql", sql: m0010 },
  { name: "0011_writing_days.sql", sql: m0011 },
  { name: "0012_covers.sql", sql: m0012 },
];
