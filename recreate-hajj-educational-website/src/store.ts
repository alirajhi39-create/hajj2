import { useSyncExternalStore } from "react";
import { STATIONS, LESSON, FINAL_QUIZ } from "./data";
import { getBackend, publish, TOPIC_PROGRESS, TOPIC_ROSTER, TOPIC_COMP, encodeComp, decodeComp, sendRace, type RemoteMsg, type SyncStatus } from "./sync";
import { idbAll, idbSet } from "./idb";
import { uploadAudioPack, latestAudioPack, downloadAudioPack, backendReady, neonAudioList, neonAudioGet, neonAudioPut, neonAudioDelete, NEON_AUDIO_LIMIT } from "./sync";

export type StationResult = { points: number; correct: number; total: number; attempts: number; done: boolean; at: number };
export type Student = {
  id: string;
  name: string;
  section: "أ" | "ب";
  attempts: number; // number of journeys started
  results: Record<number, StationResult>;
  current: number; // index 0..11 (12 = finished)
  startedAt?: number;
  finishedAt?: number;
  lastActivity?: number;
  final?: { score: number; total: number; at: number; answers: number[] };
  attemptId?: string; // id of the current (latest) attempt
  history?: Attempt[]; // previous attempts (oldest first)
};
export type Attempt = { id: string; startedAt?: number; finishedAt?: number; results: Record<number, StationResult>; final?: Student["final"]; editedAt?: number };
export type Settings = {
  school: string; grade: string; subject: string; teacher: string;
  sectionA: string; sectionB: string; password: string;
  sfx: boolean; tts: boolean; volume: number; rate: number; quizTime: number;
  pwV2?: boolean;
  signature?: string; // local, good quality
  signatureSmall?: string; // compact copy sent to student devices
};
export type Competition = {
  code: string; name: string; mode: "pvp" | "section"; section: "أ" | "ب";
  count: number; time: number; createdAt: number;
  plays: Play[];
};
export type Play = { pid: string; round?: number; name: string; group: number; score: number; correct: number; total: number; done: boolean; at: number };
type State = {
  students: Student[];
  settings: Settings;
  currentId: string | null;
  competitions: Competition[];
  muted: boolean;
  teacherAuthed: boolean;
  deleted: Record<string, number>;
  deletedAttempts?: Record<string, number>;
  sync: SyncStatus;
  lastSync?: number;
};

const KEY = "hajj-lesson-v1";
const AUDIO_KEY = "hajj-lesson-audio-v1";

export const defaultSettings: Settings = {
  school: LESSON.school, grade: LESSON.grade, subject: LESSON.subject, teacher: "علي راجحي",
  sectionA: "شعبة أ", sectionB: "شعبة ب", password: "139613",
  sfx: true, tts: true, volume: 0.8, rate: 0.9, quizTime: 20,
};

const uid = () => Math.random().toString(36).slice(2, 9);
const seedNames: [string, "أ" | "ب"][] = [
  ["Ali Rajhi", "أ"], ["محمد أحمد", "أ"], ["عبدالله خالد", "أ"], ["فيصل سعد", "أ"],
  ["سلمان علي", "ب"], ["يوسف حسن", "ب"], ["عمر ناصر", "ب"], ["تركي فهد", "ب"],
];
const newStudent = (name: string, section: "أ" | "ب", id = uid()): Student => ({ id, name, section, attempts: 0, results: {}, current: 0 });

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      const settings = { ...defaultSettings, ...s.settings };
      if (!s.settings?.pwV2) { settings.password = "139613"; }
      return { deleted: {}, ...s, settings: { ...settings, pwV2: true }, teacherAuthed: !!s.teacherAuthed, sync: "off" };
    }
  } catch { /* ignore */ }
  return {
    students: seedNames.map(([n, s], i) => newStudent(n, s, `seed-${i + 1}`)),
    settings: { ...defaultSettings, pwV2: true } as Settings, currentId: null, competitions: [], muted: false, teacherAuthed: false, deleted: {}, sync: "off",
  };
}

let state: State = load();
const listeners = new Set<() => void>();
function persist() {
  try { const { sync: _s, ...rest } = state; void _s; localStorage.setItem(KEY, JSON.stringify(rest)); } catch { /* quota */ }
}
function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  persist();
  listeners.forEach((l) => l());
}
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => sel(state),
  );
}
export const getState = () => state;

export const totalPoints = (st?: Student) => (st ? Object.values(st.results).reduce((a, r) => a + r.points, 0) : 0);
export const doneCount = (st?: Student) => (st ? Object.values(st.results).filter((r) => r.done).length : 0);
export const firstUndone = (st: Student) => { const i = STATIONS.findIndex((s) => !st.results[s.id]?.done); return i < 0 ? STATIONS.length : i; };
export const isFinished = (st?: Student) => !!st && doneCount(st) >= STATIONS.length;
export const attemptPoints = (a?: { results: Record<number, StationResult> }) => (a ? Object.values(a.results).reduce((x, r) => x + r.points, 0) : 0);
export const attemptDone = (a?: { results: Record<number, StationResult> }) => (a ? Object.values(a.results).filter((r) => r.done).length : 0);
export const currentAttempt = (st: Student): Attempt | null =>
  st.startedAt ? { id: st.attemptId ?? `cur-${st.id}`, startedAt: st.startedAt, finishedAt: st.finishedAt, results: st.results, final: st.final } : null;
/** All attempts, oldest first; the last one with isCurrent=true is the live attempt. */
export const allAttempts = (st: Student): (Attempt & { isCurrent: boolean; n: number })[] => {
  const list: (Attempt & { isCurrent: boolean })[] = [...(st.history ?? []).map((a) => ({ ...a, isCurrent: false }))];
  const cur = currentAttempt(st);
  if (cur) list.push({ ...cur, isCurrent: true });
  return list.map((a, i) => ({ ...a, n: i + 1 }));
};
export const attemptCount = (st: Student) => (st.history?.length ?? 0) + (st.startedAt ? 1 : 0);
export const progressPct = (st?: Student) => Math.round((doneCount(st) / STATIONS.length) * 100);
export const sectionLabel = (sec: "أ" | "ب") => (sec === "أ" ? state.settings.sectionA : state.settings.sectionB);

/* ---------- outbound sync (throttled per student) ---------- */
const lastSent: Record<string, number> = {};
const timers: Record<string, ReturnType<typeof setTimeout>> = {};
const THROTTLE = 60000;
function sendStudent(id: string) {
  const st = state.students.find((x) => x.id === id);
  if (!st) return;
  lastSent[id] = Date.now();
  const snap: Student = { ...st, current: 0 };
  if (getBackend() !== "neon") { // ntfy messages are limited to ~4KB → keep only the newest attempts that fit
    let h = st.history ?? [];
    while (h.length && JSON.stringify({ ...snap, history: h }).length > 3600) h = h.slice(1);
    snap.history = h;
  }
  publish(TOPIC_PROGRESS, { k: "progress", s: snap }, `p-${id}`);
}
function syncStudent(id: string, immediate = false) {
  clearTimeout(timers[id]);
  const wait = THROTTLE - (Date.now() - (lastSent[id] ?? 0));
  if (immediate || wait <= 0) sendStudent(id);
  else timers[id] = setTimeout(() => sendStudent(id), wait);
}
let rosterTimer: ReturnType<typeof setTimeout> | undefined;
function publishRoster() {
  clearTimeout(rosterTimer);
  rosterTimer = setTimeout(() => {
    publish(TOPIC_ROSTER, { k: "roster", at: Date.now(), list: state.students.map((x) => [x.id, x.name, x.section]), deleted: Object.keys(state.deleted) }, "roster");
  }, 2500);
}
const SCHOOL_KEYS = ["school", "grade", "subject", "teacher", "sectionA", "sectionB"] as const;
function publishSchool() {
  const st = state.settings;
  const info: Record<string, string> = {};
  SCHOOL_KEYS.forEach((k) => { info[k] = st[k]; });
  publish(TOPIC_ROSTER, { k: "school", at: Date.now(), info, sig: st.signatureSmall ?? "" }, "school");
  try { localStorage.setItem("hajj-school-pub", String(Date.now())); } catch { /* */ }
}
window.addEventListener("pagehide", () => Object.keys(timers).forEach((id) => { clearTimeout(timers[id]); sendStudent(id); }));

export const actions = {
  login(name: string, section: "أ" | "ب") {
    const n = name.trim();
    let st = state.students.find((s) => s.name.trim() === n && s.section === section);
    if (!st) { st = newStudent(n, section); set((s) => ({ students: [...s.students, st!] })); }
    const id = st.id;
    actions.updateStudent(id, (x) => {
      const fresh = !x.startedAt;
      return fresh
        ? { attempts: attemptCount(x) + 1, attemptId: uid(), results: {}, final: undefined, current: 0, startedAt: Date.now(), finishedAt: undefined, lastActivity: Date.now() }
        : { lastActivity: Date.now() };
    });
    set({ currentId: id });
    syncStudent(id, true);
    return id;
  },
  newJourney(id: string) {
    actions.updateStudent(id, (x) => {
      const cur = currentAttempt(x);
      const history = cur ? [...(x.history ?? []), cur] : x.history ?? [];
      return { history, attempts: history.length + 1, attemptId: uid(), results: {}, final: undefined, current: 0, startedAt: Date.now(), finishedAt: undefined, lastActivity: Date.now() };
    });
    syncStudent(id, true);
  },
  logout() { set({ currentId: null }); },
  updateStudent(id: string, fn: (s: Student) => Partial<Student>) {
    set((s) => ({ students: s.students.map((x) => (x.id === id ? { ...x, ...fn(x) } : x)) }));
  },
  recordAttempt(id: string, stationId: number) {
    actions.updateStudent(id, (x) => {
      const r = x.results[stationId] ?? { points: 0, correct: 0, total: 0, attempts: 0, done: false, at: 0 };
      return { results: { ...x.results, [stationId]: { ...r, attempts: r.attempts + 1, at: Date.now() } }, lastActivity: Date.now() };
    });
  },
  completeStation(id: string, stationId: number, points: number, correct: number, total: number) {
    actions.updateStudent(id, (x) => {
      const r = x.results[stationId] ?? { points: 0, correct: 0, total: 0, attempts: 1, done: false, at: 0 };
      const idx = STATIONS.findIndex((s) => s.id === stationId);
      const results = { ...x.results, [stationId]: { ...r, attempts: Math.max(1, r.attempts), points, correct, total, done: true, at: Date.now() } };
      const allDone = STATIONS.every((s) => results[s.id]?.done);
      return {
        results,
        current: idx >= 0 ? x.current : x.current,
        finishedAt: allDone ? x.finishedAt ?? Date.now() : x.finishedAt,
        lastActivity: Date.now(),
      };
    });
    const st = state.students.find((x) => x.id === id);
    syncStudent(id, isFinished(st));
  },
  saveFinal(id: string, score: number, total: number, answers: number[]) {
    actions.updateStudent(id, () => ({ final: { score, total, at: Date.now(), answers }, lastActivity: Date.now() }));
    syncStudent(id, true);
  },
  goTo(id: string, idx: number) { actions.updateStudent(id, () => ({ current: idx })); },
  addStudent(name: string, section: "أ" | "ب") { set((s) => ({ students: [...s.students, newStudent(name, section)] })); publishRoster(); },
  editStudent(id: string, name: string, section: "أ" | "ب") { actions.updateStudent(id, () => ({ name, section, lastActivity: Date.now() })); publishRoster(); },
  resetStudent(id: string) {
    const st = state.students.find((x) => x.id === id);
    if (st) set((s) => ({ deletedAttempts: { ...(s.deletedAttempts ?? {}), ...Object.fromEntries(allAttempts(st).map((a) => [a.id, Date.now()])) } }));
    actions.updateStudent(id, () => ({ results: {}, final: undefined, history: [], attempts: 0, attemptId: undefined, current: 0, startedAt: undefined, finishedAt: undefined, lastActivity: Date.now() }));
    syncStudent(id, true);
  },
  /** Teacher: delete one attempt. Deleting the current attempt restores the previous one (if any). */
  deleteAttempt(id: string, attemptId: string) {
    set((s) => ({ deletedAttempts: { ...(s.deletedAttempts ?? {}), [attemptId]: Date.now() } }));
    actions.updateStudent(id, (x) => {
      const cur = currentAttempt(x);
      if (cur && cur.id === attemptId) {
        const hist = [...(x.history ?? [])];
        const prev = hist.pop();
        return prev
          ? { history: hist, attempts: hist.length + 1, attemptId: prev.id, results: prev.results, final: prev.final, startedAt: prev.startedAt, finishedAt: prev.finishedAt, current: 0, lastActivity: Date.now() }
          : { history: [], attempts: 0, attemptId: undefined, results: {}, final: undefined, startedAt: undefined, finishedAt: undefined, current: 0, lastActivity: Date.now() };
      }
      const history = (x.history ?? []).filter((a) => a.id !== attemptId);
      return { history, attempts: history.length + (x.startedAt ? 1 : 0), lastActivity: Date.now() };
    });
    syncStudent(id, true);
  },
  /** Teacher: make sure the student has a current attempt (creates one if they never started). */
  ensureAttempt(id: string) {
    actions.updateStudent(id, (x) => (x.startedAt ? {} : { startedAt: Date.now(), attemptId: uid(), attempts: (x.history?.length ?? 0) + 1, results: {}, current: 0, lastActivity: Date.now() }));
    return allAttempts(state.students.find((x) => x.id === id)!).slice(-1)[0];
  },
  /** Teacher: mark the current attempt as complete. fullMarks → unfinished stations get full points. */
  markComplete(id: string, fullMarks: boolean) {
    const a = actions.ensureAttempt(id);
    const results: Record<number, StationResult> = {};
    STATIONS.forEach((s) => {
      const r = a.results[s.id];
      results[s.id] = { points: r?.done ? r.points : fullMarks ? s.points : r?.points ?? 0, correct: r?.correct ?? 0, total: r?.total ?? 0, attempts: r?.attempts ?? 0, done: true, at: r?.at ?? Date.now() };
    });
    actions.editAttempt(id, a.id, results, a.final);
  },
  /** Teacher: add / change the final evaluation score of the current attempt. */
  setFinal(id: string, score: number | null) {
    const a = actions.ensureAttempt(id);
    actions.editAttempt(id, a.id, a.results, score === null ? undefined : { score, total: FINAL_QUIZ.length, at: a.final?.at ?? Date.now(), answers: a.final?.answers ?? [] });
  },
  /** Teacher: edit an attempt's station results / final evaluation. */
  editAttempt(id: string, attemptId: string, results: Record<number, StationResult>, final: Student["final"]) {
    actions.updateStudent(id, (x) => {
      const cur = currentAttempt(x);
      const allDone = STATIONS.every((s) => results[s.id]?.done);
      if (cur && cur.id === attemptId) {
        return { results, final, attemptId: cur.id, finishedAt: allDone ? x.finishedAt ?? Date.now() : undefined, lastActivity: Date.now(), history: x.history };
      }
      return {
        history: (x.history ?? []).map((a) => (a.id === attemptId ? { ...a, results, final, editedAt: Date.now(), finishedAt: allDone ? a.finishedAt ?? Date.now() : undefined } : a)),
        lastActivity: Date.now(),
      };
    });
    syncStudent(id, true); // save teacher edits to the database too
  },
  deleteStudent(id: string) { set((s) => ({ students: s.students.filter((x) => x.id !== id), deleted: { ...s.deleted, [id]: Date.now() }, currentId: s.currentId === id ? null : s.currentId })); publishRoster(); },
  publishRoster() { publishRoster(); },
  saveSettings(p: Partial<Settings>) {
    set((s) => ({ settings: { ...s.settings, ...p } }));
    if (state.teacherAuthed) publishSchool();
  },
  /** teacher dashboard opened: re-share roster + school info if the 12h server cache may have expired */
  refreshShared() {
    const last = Number(localStorage.getItem("hajj-school-pub") || 0);
    if (Date.now() - last > 6 * 3600 * 1000) { publishSchool(); publishRoster(); }
  },
  toggleMute() { set((s) => ({ muted: !s.muted })); },
  setTeacher(v: boolean) { set({ teacherAuthed: v }); },
  createCompetition(c: Omit<Competition, "code" | "createdAt" | "plays">) {
    const code = encodeComp(c);
    const cfg = decodeComp(code)!;
    const comp: Competition = { ...c, count: cfg.count, time: cfg.time, code, createdAt: Date.now(), plays: [] };
    set((s) => ({ competitions: [comp, ...s.competitions].slice(0, 20) }));
    publish(TOPIC_COMP, { k: "comp", code, name: comp.name, at: comp.createdAt });
    sendRace(code, { k: "info", name: comp.name });
    return comp;
  },
  /** student device → teacher */
  sendPlay(code: string, p: Play) { sendRace(code, { k: "play", code, p }); },
  mergePlay(code: string, p: Play) {
    set((s) => {
      let comps = s.competitions;
      if (!comps.some((c) => c.code === code)) {
        const cfg = decodeComp(code);
        if (!cfg) return {};
        comps = [{ code, name: "مسابقة حج بيت الله الحرام", mode: cfg.mode, section: cfg.section, count: cfg.count, time: cfg.time, createdAt: p.at, plays: [] }, ...comps];
      }
      return {
        competitions: comps.map((c) => {
          if (c.code !== code) return c;
          const old = c.plays.find((x) => x.pid === p.pid);
          if (old && ((old.round ?? 0) > (p.round ?? 0) || ((old.round ?? 0) === (p.round ?? 0) && ((old.done && !p.done) || old.at > p.at)))) return c;
          return { ...c, plays: [...c.plays.filter((x) => x.pid !== p.pid), p] };
        }),
      };
    });
  },
  setSync(v: SyncStatus) { if (state.sync !== v) set({ sync: v, lastSync: v === "live" ? Date.now() : state.lastSync }); },
  /** apply a message received from the network */
  handleRemote(m: RemoteMsg) {
    if (m.k === "progress" && m.s) {
      const r = m.s as Student;
      if (!r.id || !r.name) return;
      if (state.deleted[r.id] && state.deleted[r.id] >= (r.lastActivity ?? 0)) return;
      set((s) => {
        const byId = s.students.find((x) => x.id === r.id);
        const byName = byId ?? s.students.find((x) => x.name.trim() === r.name.trim() && x.section === r.section && !x.startedAt);
        if (!byName) return { students: [...s.students, { ...r, current: 0 }] };
        const del = s.deletedAttempts ?? {};
        // history: union by attempt id, newest edit wins, deleted attempts ignored
        const hist = new Map<string, Attempt>();
        [...(byName.history ?? []), ...(r.history ?? [])].forEach((a) => {
          if (!a?.id || del[a.id]) return;
          const o = hist.get(a.id);
          if (!o || (a.editedAt ?? 0) > (o.editedAt ?? 0)) hist.set(a.id, a);
        });
        const history = [...hist.values()].filter((a) => a.id !== (r.attemptId ?? byName.attemptId)).sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
        const remoteCurDeleted = !!(r.attemptId && del[r.attemptId]);
        if ((byName.lastActivity ?? 0) > (r.lastActivity ?? 0) || remoteCurDeleted) {
          const h = [...hist.values()].filter((a) => a.id !== byName.attemptId).sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
          return { students: s.students.map((x) => (x.id === byName.id ? { ...x, history: h, attempts: h.length + (x.startedAt ? 1 : 0) } : x)) };
        }
        return { students: s.students.map((x) => (x.id === byName.id ? { ...x, ...r, final: r.final, history, attempts: history.length + (r.startedAt ? 1 : 0), id: x.id, current: x.current } : x)) };
      });
    } else if (m.k === "play" && typeof m.code === "string" && m.p) {
      actions.mergePlay(m.code, m.p as Play);
    } else if (m.k === "comp" && typeof m.code === "string") {
      if (state.competitions.some((c) => c.code === m.code)) return;
      const cfg = decodeComp(m.code);
      if (cfg) set((s) => ({ competitions: [{ code: m.code as string, name: String(m.name ?? "مسابقة"), mode: cfg.mode, section: cfg.section, count: cfg.count, time: cfg.time, createdAt: Number(m.at) || Date.now(), plays: [] }, ...s.competitions].slice(0, 30) }));
    } else if (m.k === "school" && m.info && !state.teacherAuthed) {
      const info = m.info as Partial<Settings>;
      const sig = typeof m.sig === "string" ? m.sig : "";
      set((s) => ({ settings: { ...s.settings, ...info, signature: sig || undefined, signatureSmall: sig || undefined } }));
    } else if (m.k === "roster" && Array.isArray(m.list)) {
      // student devices: learn class list from teacher
      const del = (m.deleted as string[] | undefined) ?? [];
      set((s) => {
        const ids = new Set(s.students.map((x) => x.id));
        const add = (m.list as [string, string, "أ" | "ب"][]).filter(([id]) => !ids.has(id)).map(([id, n, sec]) => newStudent(n, sec, id));
        const list = (m.list as [string, string, "أ" | "ب"][]);
        const students = [...s.students, ...add]
          .filter((x) => !del.includes(x.id) || x.id === s.currentId)
          .map((x) => { const e = list.find((l) => l[0] === x.id); return e && !x.startedAt ? { ...x, name: e[1], section: e[2] } : x; });
        return { students };
      });
    }
  },
  touch() { set({}); },
  reload() { const authed = state.teacherAuthed; const sync = state.sync; state = { ...load(), teacherAuthed: authed, sync }; listeners.forEach((l) => l()); },
};

/* ---------- custom audio storage (IndexedDB, cached in memory for instant playback) ---------- */
let audioCache: Record<string, string> = {};
export const audioReady: Promise<void> = (async () => {
  try {
    const all = await idbAll();
    audioCache = Object.fromEntries(Object.entries(all).filter(([k, v]) => k.startsWith("audio:") && typeof v === "string").map(([k, v]) => [k.slice(6), v as string]));
    // migrate old localStorage audio (if any) then free that space
    const old = localStorage.getItem(AUDIO_KEY);
    if (old) {
      const m = JSON.parse(old) as Record<string, string>;
      for (const [k, v] of Object.entries(m)) { if (!audioCache[k]) { await idbSet(`audio:${k}`, v); audioCache[k] = v; } }
      localStorage.removeItem(AUDIO_KEY);
    }
  } catch { /* IndexedDB unavailable */ }
})();
export function getAudioMap(): Record<string, string> { return audioCache; }
export async function setAudio(key: string, dataUrl: string | null): Promise<boolean> {
  try {
    await idbSet(`audio:${key}`, dataUrl);
    if (dataUrl) audioCache = { ...audioCache, [key]: dataUrl };
    else { const { [key]: _x, ...rest } = audioCache; void _x; audioCache = rest; }
    return true;
  } catch { return false; }
}

/* ---------- distribute teacher audio to student devices ---------- */
const PACK_V = "hajj-audio-pack-v";
const SHARED_AT = "hajj-audio-shared-at";
export type AudioShareStatus = { state: "idle" | "uploading" | "ok" | "error" | "toolarge" | "unauthorized"; at?: number; size?: number; count?: number; backend?: "neon" | "ntfy"; failed?: string[] };
let shareStatus: AudioShareStatus = (() => { const at = Number(localStorage.getItem(SHARED_AT) || 0); return at ? { state: "ok", at } : { state: "idle" }; })();
const shareListeners = new Set<(s: AudioShareStatus) => void>();
const setShare = (s: AudioShareStatus) => { shareStatus = s; shareListeners.forEach((l) => l(s)); };
export const onShareStatus = (l: (s: AudioShareStatus) => void) => { shareListeners.add(l); l(shareStatus); return () => { shareListeners.delete(l); }; };

let shareTimer: ReturnType<typeof setTimeout> | undefined;
const pendingKeys = new Set<string>();
const VERS = "hajj-audio-vers";
const getVers = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(VERS) || "{}"); } catch { return {}; } };
const setVers = (v: Record<string, number>) => { try { localStorage.setItem(VERS, JSON.stringify(v)); } catch { /* */ } };

/** Neon: upload / delete specific keys (or everything missing on the server when keys = null). */
async function neonSync(keys: string[] | null) {
  const map = getAudioMap();
  const pass = state.settings.password;
  let list = keys;
  if (!list) {
    const server = new Set((await neonAudioList()).map((x) => x.key));
    list = Object.keys(map).filter((k) => !server.has(k));
  }
  const failed: string[] = []; let unauthorized = false; let tooLarge = false;
  for (const k of list) {
    if (map[k]) {
      const r = await neonAudioPut(k, map[k], pass);
      if (!r.ok) { failed.push(k); if (r.status === 401) unauthorized = true; if (r.status === 413) tooLarge = true; }
    } else if (!(await neonAudioDelete(k, pass))) failed.push(k);
  }
  const count = Object.keys(map).length;
  if (unauthorized) setShare({ state: "unauthorized", backend: "neon", failed });
  else if (tooLarge) setShare({ state: "toolarge", backend: "neon", failed });
  else if (failed.length) setShare({ state: "error", backend: "neon", failed });
  else { localStorage.setItem(SHARED_AT, String(Date.now())); setShare({ state: "ok", at: Date.now(), count, backend: "neon" }); }
}

/** Teacher: make custom sounds available on every student device (debounced). */
export function shareAudio(delay = 2500, key?: string) {
  if (key) pendingKeys.add(key);
  clearTimeout(shareTimer);
  shareTimer = setTimeout(async () => {
    await audioReady;
    const map = getAudioMap();
    setShare({ state: "uploading", count: Object.keys(map).length });
    if ((await backendReady) === "neon") {
      const keys = pendingKeys.size ? [...pendingKeys] : null;
      pendingKeys.clear();
      try { await neonSync(keys); } catch { setShare({ state: "error", backend: "neon" }); }
      return;
    }
    pendingKeys.clear();
    const r = await uploadAudioPack(map);
    if (r.ok) { localStorage.setItem(SHARED_AT, String(Date.now())); localStorage.setItem(PACK_V, String(r.v)); setShare({ state: "ok", at: Date.now(), size: r.size, count: Object.keys(map).length, backend: "ntfy" }); }
    else setShare({ state: r.size > 14.5 * 1024 * 1024 ? "toolarge" : "error", size: r.size, backend: "ntfy" });
  }, delay);
}
export const audioFileLimit = async () => ((await backendReady) === "neon" ? NEON_AUDIO_LIMIT : 14.5 * 1024 * 1024);
/** Teacher dashboard open: Neon → upload anything missing; ntfy → keep the pack alive (expires ~3h). */
export async function keepAudioShared() {
  await audioReady;
  if (!Object.keys(getAudioMap()).length) return;
  if ((await backendReady) === "neon") { if (Date.now() - Number(localStorage.getItem(SHARED_AT) || 0) > 10 * 60 * 1000) shareAudio(500); return; }
  const at = Number(localStorage.getItem(SHARED_AT) || 0);
  if (Date.now() - at > 2.5 * 3600 * 1000) shareAudio(500);
}

let pulling = false;
/** Student devices: download the newest pack once and keep it permanently in IndexedDB. */
export async function pullTeacherAudio() {
  if (pulling || state.teacherAuthed) return;
  pulling = true;
  try {
    await audioReady;
    if ((await backendReady) === "neon") {
      const items = await neonAudioList();
      const vers = getVers();
      const keys = new Set(items.map((i) => i.key));
      for (const k of Object.keys(getAudioMap())) if (!keys.has(k)) { await setAudio(k, null); delete vers[k]; }
      for (const it of items) {
        if (vers[it.key] === it.v && getAudioMap()[it.key]) continue;
        const f = await neonAudioGet(it.key);
        if (f?.data && (await setAudio(it.key, f.data))) vers[it.key] = f.v;
      }
      setVers(vers);
      return;
    }
    const latest = await latestAudioPack();
    const have = Number(localStorage.getItem(PACK_V) || 0);
    if (!latest || latest.v <= have) return;
    const pack = await downloadAudioPack(latest.url);
    if (!pack || typeof pack.audio !== "object") return;
    for (const k of Object.keys(getAudioMap())) if (!(k in pack.audio)) await setAudio(k, null);
    for (const [k, v] of Object.entries(pack.audio)) if (getAudioMap()[k] !== v) await setAudio(k, v);
    localStorage.setItem(PACK_V, String(pack.v || latest.v));
  } catch { /* offline */ } finally { pulling = false; }
}

/* ---------- backup / restore ---------- */
export type Backup = {
  app: "hajj-lesson"; version: 2; exportedAt: string;
  students: Student[]; settings?: Partial<Settings>; competitions?: Competition[];
  deleted?: Record<string, number>; deletedAttempts?: Record<string, number>;
  audio?: Record<string, string>;
};
export async function makeBackup(includeAudio: boolean): Promise<Backup> {
  await audioReady;
  const { password: _p, ...settings } = state.settings; void _p;
  return {
    app: "hajj-lesson", version: 2, exportedAt: new Date().toISOString(),
    students: state.students, settings, competitions: state.competitions,
    deleted: state.deleted, deletedAttempts: state.deletedAttempts ?? {},
    ...(includeAudio ? { audio: getAudioMap() } : {}),
  };
}
/** Accepts the full backup format and the older "export results" format. */
export function parseBackup(text: string): Backup {
  const j = JSON.parse(text);
  const students = Array.isArray(j) ? j : j?.students;
  if (!Array.isArray(students)) throw new Error("لا يحتوي الملف على بيانات طلاب");
  const clean = students.filter((x: Student) => x && typeof x.id === "string" && typeof x.name === "string" && (x.section === "أ" || x.section === "ب"))
    .map((x: Student) => ({ ...x, results: x.results ?? {}, attempts: Number(x.attempts) || 0, current: 0 }));
  if (!clean.length && students.length) throw new Error("صيغة بيانات الطلاب غير صحيحة");
  return { app: "hajj-lesson", version: 2, exportedAt: j.exportedAt ?? "", students: clean, settings: j.settings, competitions: Array.isArray(j.competitions) ? j.competitions : undefined, deleted: j.deleted, deletedAttempts: j.deletedAttempts, audio: j.audio && typeof j.audio === "object" ? j.audio : undefined };
}

function mergeStudent(a: Student, b: Student): Student {
  const base = (b.lastActivity ?? 0) > (a.lastActivity ?? 0) ? b : a;
  const map = new Map<string, Attempt>();
  const push = (x?: Attempt | null) => { if (!x?.id) return; const o = map.get(x.id); if (!o || (x.editedAt ?? 0) >= (o.editedAt ?? 0)) map.set(x.id, x); };
  [a, b].forEach((st) => { (st.history ?? []).forEach(push); push(currentAttempt(st)); });
  const curId = currentAttempt(base)?.id;
  const history = [...map.values()].filter((x) => x.id !== curId).sort((x, y) => (x.startedAt ?? 0) - (y.startedAt ?? 0));
  return { ...base, id: a.id, history, attempts: history.length + (base.startedAt ? 1 : 0), current: 0 };
}

export async function importBackup(b: Backup, mode: "merge" | "replace", opts: { settings: boolean; audio: boolean }) {
  let students: Student[];
  if (mode === "replace") students = b.students.map((x) => ({ ...x, current: 0 }));
  else {
    students = [...state.students];
    for (const inc of b.students) {
      const i = students.findIndex((x) => x.id === inc.id) >= 0 ? students.findIndex((x) => x.id === inc.id) : students.findIndex((x) => x.name.trim() === inc.name.trim() && x.section === inc.section);
      if (i < 0) students.push({ ...inc, current: 0 }); else students[i] = mergeStudent(students[i], inc);
    }
  }
  const comps = mode === "replace" ? (b.competitions ?? []) : [...state.competitions, ...(b.competitions ?? []).filter((c) => !state.competitions.some((x) => x.code === c.code))];
  // imported students should not be hidden by old deletions
  const deleted = mode === "replace" ? { ...(b.deleted ?? {}) } : { ...state.deleted };
  students.forEach((x) => { delete deleted[x.id]; });
  set((s) => ({
    students, competitions: comps.slice(0, 50), deleted,
    deletedAttempts: mode === "replace" ? { ...(b.deletedAttempts ?? {}) } : s.deletedAttempts,
    currentId: students.some((x) => x.id === s.currentId) ? s.currentId : null,
    settings: opts.settings && b.settings ? { ...s.settings, ...b.settings, password: s.settings.password } : s.settings,
  }));
  if (opts.audio && b.audio) {
    for (const [k, v] of Object.entries(b.audio)) if (typeof v === "string" && v.startsWith("data:")) { await setAudio(k, v); shareAudio(2000, k); }
  }
  // share the restored data with the database / student devices
  publishRoster();
  if (opts.settings && b.settings && state.teacherAuthed) actions.saveSettings({});
  if (getBackend() === "neon") students.forEach((x) => { if (x.startedAt || x.history?.length) sendStudent(x.id); });
  return { students: students.length, imported: b.students.length };
}
