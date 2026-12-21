/**
 * Cloudflare D1 と同じ形の小さな置き換え（sql.js の上に載せる）。
 * お試し版で、本番と同じ API のコード（apps/api/src/routes）をブラウザの中で動かすために使う。
 */
import type { Database } from "sql.js";

type Arg = string | number | null | boolean | undefined;
const norm = (v: Arg) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v);
const isWrite = (sql: string) => !/^\s*(SELECT|WITH)\b/i.test(sql);

class Stmt {
  constructor(
    private db: Database,
    private onWrite: () => void,
    readonly sql: string,
    readonly args: Arg[] = [],
  ) {}
  bind(...args: Arg[]) {
    return new Stmt(this.db, this.onWrite, this.sql, args);
  }
  /** 行をすべて読み、変更件数も返す（batch からも使う） */
  exec(notify = true) {
    const st = this.db.prepare(this.sql);
    try {
      st.bind(this.args.map(norm) as never);
      const rows: Record<string, unknown>[] = [];
      while (st.step()) rows.push(st.getAsObject() as Record<string, unknown>);
      const write = isWrite(this.sql);
      const changes = write ? this.db.getRowsModified() : 0;
      if (write && notify) this.onWrite();
      return { results: rows, success: true as const, meta: { changes, last_row_id: 0, rows_read: rows.length } };
    } finally {
      st.free();
    }
  }
  async first<T = Record<string, unknown>>(col?: string): Promise<T | null> {
    const r = this.exec().results[0];
    if (!r) return null;
    return (col ? (r as Record<string, unknown>)[col] : r) as T;
  }
  async all<T = Record<string, unknown>>() {
    return this.exec() as unknown as { results: T[]; success: true; meta: { changes: number } };
  }
  async run() {
    return this.exec();
  }
}

export function d1(db: Database, onWrite: () => void) {
  return {
    prepare(sql: string) {
      return new Stmt(db, onWrite, sql);
    },
    async batch(stmts: Stmt[]) {
      db.exec("BEGIN");
      try {
        const out = stmts.map((s) => s.exec(false));
        db.exec("COMMIT");
        if (stmts.some((s) => isWrite(s.sql))) onWrite();
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
