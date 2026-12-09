import { init, json, hasDb } from "./_db.js";

export async function GET() {
  if (!hasDb) return json({ ok: false, error: "DATABASE_URL is not set" }, 500);
  try { await init(); return json({ ok: true, db: "neon", now: Date.now() }); }
  catch (e) { return json({ ok: false, error: String(e) }, 500); }
}
