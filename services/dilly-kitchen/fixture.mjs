// Local test adapter. Never imported by the Worker.
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
export function fixture() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(readFileSync("./drizzle/0000_counter.sql", "utf8"));
  const bucket = new Map();
  return {
    KITCHEN_OWNER_EMAIL: "owner@example.test",
    DB: {
      prepare(query) {
        const stmt = sql.prepare(query);
        return {
          bind(...values) {
            return {
              first() {
                return stmt.get(...values);
              },
              run() {
                return { meta: stmt.run(...values) };
              },
              all() {
                return { results: stmt.all(...values) };
              },
            };
          },
        };
      },
    },
    BUCKET: {
      async put(key, body, { httpMetadata }) {
        const data = await new Response(body).arrayBuffer();
        bucket.set(key, {
          body: data,
          size: data.byteLength,
          writeHttpMetadata(h) {
            h.set("content-type", httpMetadata.contentType);
          },
        });
      },
      get(key) {
        return bucket.get(key);
      },
    },
  };
}
