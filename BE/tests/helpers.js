import { readFileSync } from "node:fs";

const { DatabaseSync } = process.getBuiltinModule("node:sqlite");

/** D1 tiruan di atas SQLite asli, cukup untuk menjalankan query store sungguhan. */
export function createFakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../db/schema.d1.sql", import.meta.url), "utf8"));
  const plain = (row) => (row ? { ...row } : null);
  const prepare = (sql, args = []) => {
    const values = args.map((value) => (typeof value === "boolean" ? Number(value) : value));
    return {
      bind: (...next) => prepare(sql, next),
      first: async () => plain(db.prepare(sql).get(...values)),
      all: async () => ({ results: db.prepare(sql).all(...values).map(plain) }),
      run: async () => db.prepare(sql).run(...values),
    };
  };
  return {
    prepare,
    async batch(statements) {
      db.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

export const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
