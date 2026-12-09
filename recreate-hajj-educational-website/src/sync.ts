/**
 * Cross-device sync over ntfy.sh (free, CORS-enabled pub/sub with 12h message cache).
 * Append-only event log → no write conflicts between many student devices.
 */
const BASE = "https://ntfy.sh";
const NS = "alaroos-hajj-l8-k7q2x9";
export const TOPIC_PROGRESS = `${NS}-progress`; // student progress snapshots
export const TOPIC_ROSTER = `${NS}-roster`; // class roster published by teacher
export const TOPIC_COMP = `${NS}-comp`; // competitions & plays

export type RemoteMsg = { k: string; [key: string]: unknown };

/* ---------- backend selection: Neon (via /api on Vercel) if available, else ntfy.sh ---------- */
export type Backend = "neon" | "ntfy";
let backend: Backend = "ntfy";
export const getBackend = () => backend;
export const backendReady: Promise<Backend> = (async () => {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch("/api/health", { signal: ctl.signal, cache: "no-store" });
    clearTimeout(t);
    const j = await r.json();
    if (r.ok && j.ok) backend = "neon";
  } catch { /* static hosting → ntfy */ }
  return backend;
})();
let clockOffset = 0; // serverNow - clientNow (neon)
const serverToLocal = (t: number) => t - clockOffset;
async function apiEvents(topics: string[], since: number) {
  const r = await fetch(`/api/events?topics=${topics.join(",")}&since=${since}`, { cache: "no-store" });
  if (!r.ok) throw new Error(String(r.status));
  const j = (await r.json()) as { events: { id: number; topic: string; t: number; body: RemoteMsg }[]; now: number };
  clockOffset = j.now - Date.now();
  return j.events;
}
async function apiPost(topic: string, body: RemoteMsg, rk?: string) {
  const r = await fetch("/api/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ topic, body, rk }) });
  if (!r.ok) throw new Error(String(r.status));
}
/** Poll an event log (neon). Re-reads a small overlap window and de-duplicates by id. */
function pollLoop(topics: string[], interval: () => number, onEvent: (e: { id: number; t: number; body: RemoteMsg }, live: boolean) => void, onStatus?: (s: SyncStatus) => void) {
  let closed = false; let last = 0; let first = true;
  const seen = new Set<number>();
  const tick = async () => {
    if (closed) return;
    try {
      const evs = await apiEvents(topics, Math.max(0, last - 30));
      evs.forEach((e) => { if (seen.has(e.id)) return; seen.add(e.id); if (e.id > last) last = e.id; onEvent(e, !first); });
      first = false;
      onStatus?.("live");
    } catch { onStatus?.("error"); }
    if (!closed) setTimeout(tick, document.hidden ? Math.max(interval(), 10000) : interval());
  };
  onStatus?.("connecting");
  tick();
  return () => { closed = true; };
}

/* ---------- publish with retry queue ---------- */
const QKEY = "hajj-sync-queue-v1";
let queue: { topic: string; body: string }[] = (() => { try { return JSON.parse(localStorage.getItem(QKEY) || "[]"); } catch { return []; } })();
let flushing = false;
const saveQ = () => { try { localStorage.setItem(QKEY, JSON.stringify(queue.slice(-50))); } catch { /* */ } };

async function flush() {
  if (flushing || !queue.length) return;
  flushing = true;
  try {
    while (queue.length) {
      const m = queue[0];
      if ((await backendReady) === "neon") {
        const body = JSON.parse(m.body) as RemoteMsg & { rk?: string };
        await apiPost(m.topic, body, body.rk);
      } else {
        const r = await fetch(`${BASE}/${m.topic}`, { method: "POST", body: m.body });
        if (!r.ok) throw new Error(String(r.status));
      }
      queue.shift(); saveQ();
    }
  } catch { setTimeout(flush, backend === "neon" ? 5000 : 15000); } finally { flushing = false; }
}
export function publish(topic: string, msg: RemoteMsg, replaceKey?: string) {
  const body = JSON.stringify(msg);
  // coalesce: keep only the latest pending snapshot for the same key
  if (replaceKey) queue = queue.filter((q) => !q.body.includes(`"rk":"${replaceKey}"`));
  queue.push({ topic, body: replaceKey ? JSON.stringify({ ...msg, rk: replaceKey }) : body });
  saveQ(); flush();
}
window.addEventListener("online", () => flush());
setTimeout(flush, 2000);

function parse(line: string): RemoteMsg | null {
  try {
    const ev = JSON.parse(line);
    if (ev.event !== "message" || !ev.message) return null;
    const m = JSON.parse(ev.message);
    return m && typeof m === "object" && m.k ? m : null;
  } catch { return null; }
}

/* ---------- one-shot fetch of cached messages ---------- */
export async function pull(topics: string[]): Promise<RemoteMsg[]> {
  if ((await backendReady) === "neon") return (await apiEvents(topics, 0)).map((e) => e.body).filter((m) => m && m.k);
  const r = await fetch(`${BASE}/${topics.join(",")}/json?poll=1&since=all`);
  if (!r.ok) throw new Error(String(r.status));
  const txt = await r.text();
  return txt.split("\n").map(parse).filter((x): x is RemoteMsg => !!x);
}

/* ---------- live subscription (teacher) ---------- */
export type SyncStatus = "off" | "connecting" | "live" | "error";
export function subscribe(topics: string[], onMsg: (m: RemoteMsg) => void, onStatus: (s: SyncStatus) => void) {
  let stop: (() => void) | null = null; let closed = false;
  onStatus("connecting");
  backendReady.then((b) => {
    if (closed) return;
    if (b === "neon") { stop = pollLoop(topics, () => 4000, (e) => { if (e.body?.k) onMsg(e.body); }, onStatus); return; }
    const es = new EventSource(`${BASE}/${topics.join(",")}/sse?since=all`);
    es.onopen = () => onStatus("live");
    es.onmessage = (e) => { const m = parse(e.data); if (m) onMsg(m); };
    es.onerror = () => onStatus(es.readyState === EventSource.CLOSED ? "error" : "connecting");
    stop = () => es.close();
  });
  return () => { closed = true; stop?.(); onStatus("off"); };
}

/* ---------- competition code: config encoded in 6 digits (no server lookup needed) ---------- */
export const COUNTS = [3, 5, 7, 10];
export const TIMES = [5, 10, 15, 20, 25, 30, 35, 40, 50, 60];
const check = (d: number[]) => d.reduce((a, x, i) => a + x * (i + 3), 0) % 10;
export type CompCfg = { mode: "pvp" | "section"; section: "أ" | "ب"; count: number; time: number; seed: number };
export function encodeComp(c: Omit<CompCfg, "seed">): string {
  const ci = Math.max(0, COUNTS.indexOf(c.count));
  const ti = TIMES.reduce((b, t, i) => (Math.abs(t - c.time) < Math.abs(TIMES[b] - c.time) ? i : b), 0);
  const d = [ci * 2 + (c.mode === "section" ? 1 : 0), ti, (c.section === "ب" ? 5 : 0) + Math.floor(Math.random() * 5), Math.floor(Math.random() * 10), Math.floor(Math.random() * 10)];
  return [...d, check(d)].join("");
}
export function decodeComp(code: string): CompCfg | null {
  if (!/^\d{6}$/.test(code)) return null;
  const d = code.split("").map(Number);
  if (check(d.slice(0, 5)) !== d[5] || d[0] > 7) return null;
  return { mode: d[0] % 2 ? "section" : "pvp", count: COUNTS[Math.floor(d[0] / 2)], time: TIMES[d[1]], section: d[2] >= 5 ? "ب" : "أ", seed: +code };
}
export function seededShuffle<T>(a: T[], seed: number): T[] {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
export const joinUrl = (code: string) => `${location.origin}${location.pathname}#/play?code=${code}`;

/* ---------- per-competition live channel (history first, then live stream) ---------- */
export const compTopic = (code: string) => `${NS}-race-${code}`;
/** _tl = event time expressed in THIS device's clock (used to synchronise the race) */
export type ChanMsg = RemoteMsg & { _t: number; _live: boolean; _tl: number };
export function openChannel(topic: string, onMsg: (m: ChanMsg) => void, onStatus?: (s: SyncStatus) => void) {
  let closed = false;
  let es: EventSource | null = null;
  const seen = new Set<string>();
  const handle = (line: string, live: boolean) => {
    try {
      const ev = JSON.parse(line);
      if (ev.event !== "message" || !ev.message || seen.has(ev.id)) return ev.id as string | undefined;
      seen.add(ev.id);
      const m = JSON.parse(ev.message);
      if (m && m.k) onMsg({ ...m, _t: ev.time * 1000, _live: live, _tl: live ? Date.now() : ev.time * 1000 });
      return ev.id as string;
    } catch { return undefined; }
  };
  onStatus?.("connecting");
  let stopPoll: (() => void) | null = null;
  (async () => {
    if ((await backendReady) === "neon") {
      if (closed) return;
      stopPoll = pollLoop([topic], () => 1000, (e, live) => {
        if (e.body?.k) onMsg({ ...e.body, _t: e.t, _live: live, _tl: serverToLocal(e.t) });
      }, onStatus);
      return;
    }
    let last = "all";
    for (let i = 0; i < 3 && !closed; i++) {
      try {
        const r = await fetch(`${BASE}/${topic}/json?poll=1&since=all`);
        const txt = await r.text();
        txt.split("\n").filter(Boolean).forEach((l) => { const id = handle(l, false); if (id) last = id; });
        break;
      } catch { await new Promise((res) => setTimeout(res, 1500)); }
    }
    if (closed) return;
    es = new EventSource(`${BASE}/${topic}/sse?since=${last}`);
    es.onopen = () => onStatus?.("live");
    es.onmessage = (e) => handle(e.data, true);
    es.onerror = () => onStatus?.(es && es.readyState === EventSource.CLOSED ? "error" : "connecting");
  })();
  return () => { closed = true; es?.close(); stopPoll?.(); };
}
export async function sendRace(code: string, msg: RemoteMsg) {
  try {
    if ((await backendReady) === "neon") await apiPost(compTopic(code), msg);
    else { const r = await fetch(`${BASE}/${compTopic(code)}`, { method: "POST", body: JSON.stringify(msg) }); if (!r.ok) throw new Error(); }
  } catch { publish(compTopic(code), msg); }
}
/* race timing (seconds) */
export const RACE_COUNTDOWN = 4;
export const RACE_REVEAL = 3;

/* ---------- teacher audio pack (one attachment containing all uploaded sounds) ---------- */
export const TOPIC_AUDIO = `${NS}-audio`;
export const AUDIO_PACK_LIMIT = 14.5 * 1024 * 1024;
export async function uploadAudioPack(map: Record<string, string>): Promise<{ ok: boolean; size: number; v: number }> {
  const v = Date.now();
  const body = JSON.stringify({ v, audio: map });
  const size = new Blob([body]).size;
  if (size > AUDIO_PACK_LIMIT) return { ok: false, size, v };
  try {
    const r = await fetch(`${BASE}/${TOPIC_AUDIO}`, {
      method: "PUT",
      body,
      headers: { Filename: `audio-pack-${v}.json`, Message: JSON.stringify({ k: "audiopack", v, n: Object.keys(map).length }) },
    });
    return { ok: r.ok, size, v };
  } catch { return { ok: false, size, v }; }
}
/** Latest available pack on the server (attachments live ~3h, messages ~12h). */
export async function latestAudioPack(): Promise<{ v: number; url: string; expires: number } | null> {
  const r = await fetch(`${BASE}/${TOPIC_AUDIO}/json?poll=1&since=all`);
  if (!r.ok) return null;
  let best: { v: number; url: string; expires: number } | null = null;
  (await r.text()).split("\n").filter(Boolean).forEach((line) => {
    try {
      const ev = JSON.parse(line);
      const m = JSON.parse(ev.message || "{}");
      if (m.k !== "audiopack" || !ev.attachment?.url) return;
      if (ev.attachment.expires && ev.attachment.expires * 1000 < Date.now()) return;
      if (!best || m.v > best.v) best = { v: m.v, url: ev.attachment.url, expires: (ev.attachment.expires ?? 0) * 1000 };
    } catch { /* */ }
  });
  return best;
}
export async function downloadAudioPack(url: string): Promise<{ v: number; audio: Record<string, string> } | null> {
  try { const r = await fetch(url); if (!r.ok) return null; return await r.json(); } catch { return null; }
}

/* ---------- Neon audio storage (permanent, per file) ---------- */
export const NEON_AUDIO_LIMIT = 4.2 * 1024 * 1024; // Vercel request body limit is 4.5MB
export async function neonAudioList(): Promise<{ key: string; v: number; size: number }[]> {
  const r = await fetch("/api/audio", { cache: "no-store" });
  if (!r.ok) throw new Error(String(r.status));
  return (await r.json()).items;
}
export async function neonAudioGet(key: string): Promise<{ data: string; v: number } | null> {
  const r = await fetch(`/api/audio?key=${encodeURIComponent(key)}`, { cache: "no-store" });
  return r.ok ? r.json() : null;
}
export async function neonAudioPut(key: string, data: string, pass: string): Promise<{ ok: boolean; status: number }> {
  if (data.length > NEON_AUDIO_LIMIT) return { ok: false, status: 413 };
  try {
    const r = await fetch("/api/audio", { method: "PUT", headers: { "content-type": "application/json", "x-teacher-pass": pass }, body: JSON.stringify({ key, data }) });
    return { ok: r.ok, status: r.status };
  } catch { return { ok: false, status: 0 }; }
}
export async function neonAudioDelete(key: string, pass: string) {
  try { const r = await fetch(`/api/audio?key=${encodeURIComponent(key)}`, { method: "DELETE", headers: { "x-teacher-pass": pass } }); return r.ok; } catch { return false; }
}
