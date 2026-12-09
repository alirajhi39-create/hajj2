import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
export const sql = neon(url);
export const hasDb = !!url;

let ready: Promise<void> | null = null;
/** Creates tables automatically on first use. */
export function init(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS events (
        id BIGSERIAL PRIMARY KEY,
        topic TEXT NOT NULL,
        rk TEXT,
        body JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS events_topic_rk ON events(topic, rk) WHERE rk IS NOT NULL`;
      await sql`CREATE INDEX IF NOT EXISTS events_topic_id ON events(topic, id)`;
      await sql`CREATE TABLE IF NOT EXISTS audio (
        key TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
export const teacherOk = (req: Request) => req.headers.get("x-teacher-pass") === (process.env.TEACHER_PASSWORD || "139613");
export const TOPIC_RE = /^[a-z0-9-]{3,80}$/;
