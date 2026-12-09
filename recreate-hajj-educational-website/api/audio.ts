import { sql, init, json, teacherOk } from "./_db.js";

/** GET /api/audio → list {key, v}; GET /api/audio?key=st-1 → {key, data, v} */
export async function GET(req: Request) {
  await init();
  const key = new URL(req.url).searchParams.get("key");
  if (key) {
    const rows = await sql`SELECT key, data, (extract(epoch from updated_at) * 1000)::bigint AS v FROM audio WHERE key = ${key}`;
    if (!rows.length) return json({ error: "not found" }, 404);
    return json({ key: rows[0].key, data: rows[0].data, v: Number(rows[0].v) });
  }
  const rows = await sql`SELECT key, (extract(epoch from updated_at) * 1000)::bigint AS v, length(data) AS size FROM audio ORDER BY key`;
  return json({ items: rows.map((r) => ({ key: r.key, v: Number(r.v), size: Number(r.size) })) });
}

/** PUT /api/audio {key, data}  (teacher only) */
export async function PUT(req: Request) {
  if (!teacherOk(req)) return json({ error: "unauthorized" }, 401);
  await init();
  let p: { key?: string; data?: string };
  try { p = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  if (!p.key || !/^[a-z0-9:_-]{1,60}$/i.test(p.key) || typeof p.data !== "string" || !p.data.startsWith("data:")) return json({ error: "bad request" }, 400);
  const rows = await sql`INSERT INTO audio (key, data) VALUES (${p.key}, ${p.data})
    ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()
    RETURNING (extract(epoch from updated_at) * 1000)::bigint AS v`;
  return json({ ok: true, v: Number(rows[0].v) });
}

/** DELETE /api/audio?key=st-1  (teacher only) */
export async function DELETE(req: Request) {
  if (!teacherOk(req)) return json({ error: "unauthorized" }, 401);
  await init();
  const key = new URL(req.url).searchParams.get("key");
  if (!key) return json({ error: "bad request" }, 400);
  await sql`DELETE FROM audio WHERE key = ${key}`;
  return json({ ok: true });
}
