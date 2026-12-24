/** 退会した人の作品の持ち主（migrations/0007_departed.sql） */
export const DEPARTED = "departed";

/** 作品を、反応・通報・前の文ごと消す。だれが消してよいかは、呼ぶ側で確かめる */
export const deletingWork = (db: D1Database, id: string) => [
  ...["cheers", "reports", "writing_days", "part_versions", "part_tombstones", "parts"].map((t) => db.prepare(`DELETE FROM ${t} WHERE work_id = ?`).bind(id)),
  db.prepare(`DELETE FROM works WHERE id = ?`).bind(id),
];
