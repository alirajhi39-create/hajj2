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
      const r = await fetch(`${BASE}/${m.topic}`, { method: "POST", body: m.body });
      if (!r.ok) throw new Error(String(r.status));
      queue.shift(); saveQ();
    }
  } catch { setTimeout(flush, 15000); } finally { flushing = false; }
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
  const r = await fetch(`${BASE}/${topics.join(",")}/json?poll=1&since=all`);
  if (!r.ok) throw new Error(String(r.status));
  const txt = await r.text();
  return txt.split("\n").map(parse).filter((x): x is RemoteMsg => !!x);
}

/* ---------- live subscription (teacher) ---------- */
export type SyncStatus = "off" | "connecting" | "live" | "error";
export function subscribe(topics: string[], onMsg: (m: RemoteMsg) => void, onStatus: (s: SyncStatus) => void) {
  onStatus("connecting");
  const es = new EventSource(`${BASE}/${topics.join(",")}/sse?since=all`);
  es.onopen = () => onStatus("live");
  es.onmessage = (e) => { const m = parse(e.data); if (m) onMsg(m); };
  es.onerror = () => onStatus(es.readyState === EventSource.CLOSED ? "error" : "connecting");
  return () => { es.close(); onStatus("off"); };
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
export type ChanMsg = RemoteMsg & { _t: number; _live: boolean };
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
      if (m && m.k) onMsg({ ...m, _t: ev.time * 1000, _live: live });
      return ev.id as string;
    } catch { return undefined; }
  };
  onStatus?.("connecting");
  (async () => {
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
  return () => { closed = true; es?.close(); };
}
export function sendRace(code: string, msg: RemoteMsg) {
  return fetch(`${BASE}/${compTopic(code)}`, { method: "POST", body: JSON.stringify(msg) }).catch(() => publish(compTopic(code), msg));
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
