import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import QRCode from "qrcode";
import { nav, Confetti } from "../components/common";
import { STATIONS } from "../data";
import { useStore, actions, sectionLabel, type Play as PlayT } from "../store";
import { decodeComp, seededShuffle, joinUrl, openChannel, compTopic, sendRace, RACE_COUNTDOWN, RACE_REVEAL, type CompCfg, type ChanMsg, type SyncStatus } from "../sync";
import { sfx } from "../sound";
import { PrintSheet, StatBox, th, td } from "../components/PrintSheet";
import { shuffleQ, seededRng } from "../utils/shuffle";

/* ======================= shared helpers ======================= */
type Q = { q: string; options: string[]; correct: number };
export function buildPool(): Q[] {
  const out: Q[] = [];
  STATIONS.forEach((s) => {
    if (s.kind === "mcq") s.questions.forEach((q) => out.push(q));
    if (s.kind === "tf") s.statements.forEach((t) => out.push({ q: `صح أم خطأ: ${t.s}`, options: ["صح", "خطأ"], correct: t.a ? 0 : 1 }));
  });
  return out;
}
const modeLabel = (cfg: { mode: string }) => (cfg.mode === "pvp" ? "طالب ضد طالب" : "منافسة شعبة كاملة");
const pidKey = "hajj-player-id";
const myPid = () => { let p = localStorage.getItem(pidKey); if (!p) { p = Math.random().toString(36).slice(2, 10); localStorage.setItem(pidKey, p); } return p; };
const raceQuestions = (cfg: CompCfg, round: number) => {
  const rnd = seededRng(cfg.seed * 31 + round * 104729);
  return seededShuffle(buildPool(), cfg.seed + round * 7919).slice(0, cfg.count).map((q) => shuffleQ(q, rnd));
};
function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!active) return; const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t); }, [active]);
  return now;
}
type Clock = { phase: "countdown" | "answer" | "reveal" | "over"; q: number; left: number; count: number };
function clockOf(s: RaceState, cfg: CompCfg, now: number): Clock | null {
  if (s.phase !== "running" || !s.start) return null;
  if (s.ended) return { phase: "over", q: cfg.count - 1, left: 0, count: 0 };
  if (s.qi < 0) return { phase: "countdown", q: 0, left: cfg.time, count: Math.max(1, Math.ceil(RACE_COUNTDOWN - (now - s.start) / 1000)) };
  if (s.revealed) return { phase: "reveal", q: s.qi, left: 0, count: 0 };
  return { phase: "answer", q: s.qi, left: Math.max(0, Math.ceil(cfg.time - (now - (s.qStart ?? now)) / 1000)), count: 0 };
}

/* ======================= race channel state ======================= */
type BoardRow = [string, string, number, number]; // pid, name, score, correct
type Board = { top: BoardRow[]; dnf: [string, string][]; total: number };
type RaceState = {
  name?: string; round: number; phase: "lobby" | "running" | "results"; start: number | null; startLive: boolean;
  plays: Record<string, PlayT>; board: Board | null;
  qi: number; qStart: number | null; revealed: boolean; revealAt: number | null; ended: boolean; endAt: number | null;
  answered: Record<string, string[]>; // "round:qi" -> pids
};
const fresh = { qi: -1, qStart: null, revealed: false, revealAt: null, ended: false, endAt: null };
const init: RaceState = { round: 1, phase: "lobby", start: null, startLive: false, plays: {}, board: null, answered: {}, ...fresh };

function reducer(s: RaceState, m: ChanMsg): RaceState {
  switch (m.k) {
    case "info": return { ...s, name: String(m.name ?? "") };
    case "play": {
      const p = m.p as PlayT; const key = `${p.round ?? 1}:${p.pid}`; const old = s.plays[key];
      if (old && ((old.done && !p.done) || old.at > p.at)) return s;
      return { ...s, plays: { ...s.plays, [key]: p } };
    }
    case "start": return { ...s, ...fresh, round: Number(m.round) || 1, phase: "running", start: m._live ? Date.now() : m._t, startLive: m._live, board: null };
    case "q": return Number(m.round) === s.round && s.phase === "running" && Number(m.i) > s.qi ? { ...s, qi: Number(m.i), qStart: m._live ? Date.now() : m._t, revealed: false, revealAt: null } : s;
    case "ans": {
      if (Number(m.round) !== s.round) return s;
      const key = `${s.round}:${m.i}`; const list = s.answered[key] ?? [];
      return list.includes(String(m.pid)) ? s : { ...s, answered: { ...s.answered, [key]: [...list, String(m.pid)] } };
    }
    case "reveal": return Number(m.round) === s.round && Number(m.i) === s.qi && !s.revealed ? { ...s, revealed: true, revealAt: m._live ? Date.now() : m._t } : s;
    case "end": return Number(m.round) === s.round && s.phase === "running" ? { ...s, ended: true, endAt: m._live ? Date.now() : m._t } : s;
    case "results": return Number(m.round) >= s.round ? { ...s, round: Number(m.round), phase: "results", board: m.board as Board } : s;
    case "lobby": return Number(m.round) >= s.round ? { ...s, ...fresh, round: Number(m.round), phase: "lobby", start: null, startLive: false, board: null } : s;
    default: return s;
  }
}
function useRace(code: string | null) {
  const [state, dispatch] = useReducer(reducer, init);
  const [status, setStatus] = useState<SyncStatus>("off");
  useEffect(() => {
    if (!code) return;
    return openChannel(compTopic(code), dispatch, setStatus);
  }, [code]);
  const roundPlays = Object.values(state.plays).filter((p) => (p.round ?? 1) === state.round);
  return { state, status, roundPlays };
}
function computeBoard(plays: PlayT[], total: number): Board {
  const done = plays.filter((p) => p.done).sort((a, b) => b.score - a.score || b.correct - a.correct || a.at - b.at);
  return { top: done.map((p) => [p.pid, p.name, p.score, p.correct]), dnf: plays.filter((p) => !p.done).map((p) => [p.pid, p.name]), total };
}

/* ======================= podium (teacher + students) ======================= */
function Podium({ board, me }: { board: Board; me?: string }) {
  const [a, b, c] = board.top;
  const rest = board.top.slice(3);
  const col = (r: BoardRow | undefined, place: number, h: string, color: string) => (
    <div className="flex flex-1 flex-col items-center justify-end">
      {r ? (
        <>
          <div className={`text-4xl sm:text-5xl ${place === 1 ? "animate-float" : ""}`}>{["🥇", "🥈", "🥉"][place - 1]}</div>
          <p className={`mt-1 max-w-full truncate px-1 text-center text-base font-black sm:text-lg ${r[0] === me ? "rounded-lg bg-r-gold/30 px-2 text-r-deep" : "text-r-deep"}`}>{r[1]}{r[0] === me && " (أنت)"}</p>
          <p className="text-sm font-black text-r-gold-dark">{r[2]} نقطة • {r[3]}/{board.total}</p>
        </>
      ) : <div className="text-3xl opacity-20">—</div>}
      <div className={`mt-2 grid w-full place-items-center rounded-t-2xl ${h} ${color} text-4xl font-black text-white shadow-inner`}>{place}</div>
    </div>
  );
  return (
    <div>
      <div className="mx-auto flex max-w-xl items-end gap-2 sm:gap-4">
        {col(b, 2, "h-24 sm:h-28", "bg-gradient-to-b from-slate-300 to-slate-500")}
        {col(a, 1, "h-36 sm:h-40", "bg-gradient-to-b from-amber-300 to-r-gold-dark")}
        {col(c, 3, "h-16 sm:h-20", "bg-gradient-to-b from-orange-300 to-orange-600")}
      </div>
      <div className="h-2 rounded-full bg-r-deep/80" />
      {rest.length > 0 && (
        <div className="mt-5 space-y-2">
          {rest.map((r, i) => (
            <div key={r[0]} className={`flex items-center gap-3 rounded-xl border-2 px-4 py-2 font-black ${r[0] === me ? "border-r-gold bg-r-gold/15" : "border-emerald-100 bg-white"}`}>
              <span className="grid h-8 w-8 place-items-center rounded-full bg-r-mint text-r-deep">{i + 4}</span>
              <span className="flex-1 text-r-deep">{r[1]}{r[0] === me && " (أنت)"}</span>
              <span className="text-sm text-slate-500">{r[3]}/{board.total} صحيحة</span>
              <span className="w-16 text-left text-r-gold-dark">{r[2]}</span>
            </div>
          ))}
        </div>
      )}
      {board.dnf.length > 0 && <p className="mt-3 text-center text-sm font-bold text-slate-400">لم يُكمل: {board.dnf.map((d) => d[1]).join("، ")}</p>}
    </div>
  );
}

/* ======================= question card ======================= */
function QuestionCard({ q, clock, cfg, picked, onPick, index }: { q: Q; clock: Clock; cfg: CompCfg; picked?: number; onPick?: (i: number) => void; index: number }) {
  const reveal = clock.phase === "reveal" || clock.phase === "over";
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <span className="chip">سؤال {index + 1} / {cfg.count}</span>
        <span className={`grid h-16 w-16 place-items-center rounded-full border-4 text-2xl font-black ${reveal ? "border-slate-200 text-slate-400" : clock.left <= 5 ? "animate-pulse border-rose-400 text-rose-600" : "border-r-green text-r-green"}`}>{reveal ? "⏸" : clock.left}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-r-gold transition-all duration-200" style={{ width: `${reveal ? 0 : (clock.left / cfg.time) * 100}%` }} /></div>
      <h2 className="rounded-2xl bg-r-mint p-5 text-center text-xl font-black leading-relaxed text-r-deep sm:text-2xl">{q.q}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {q.options.map((o, oi) => {
          const ok = reveal && oi === q.correct;
          const bad = reveal && picked === oi && oi !== q.correct;
          const sel = !reveal && picked === oi;
          return (
            <button key={oi} disabled={!onPick || picked !== undefined || reveal} onClick={() => onPick?.(oi)}
              className={`rounded-2xl border-2 px-4 py-4 text-lg font-black transition ${onPick && picked === undefined && !reveal ? "cursor-pointer hover:border-r-green" : ""} ${ok ? "border-emerald-500 bg-emerald-50 text-emerald-800" : bad ? "border-rose-400 bg-rose-50 text-rose-700" : sel ? "border-r-gold bg-r-gold/20 text-r-deep" : "border-emerald-100 bg-white text-slate-700"}`}>
              {o}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ======================= /play : student device ======================= */
export default function Play() {
  const students = useStore((s) => s.students);
  const currentId = useStore((s) => s.currentId);
  const me = students.find((s) => s.id === currentId);
  const initial = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("code") ?? "";
  const [code, setCode] = useState(initial);
  const [name, setName] = useState(me?.name ?? "");
  const [err, setErr] = useState("");
  const [joined, setJoined] = useState<string | null>(null);
  const preview = decodeComp(code.trim());
  const roster = preview ? students.filter((s) => s.section === preview.section) : [];

  const join = () => {
    const c = decodeComp(code.trim());
    if (!c) { setErr("الرمز غير صحيح — اطلب الرمز من معلمك 🔑"); sfx.wrong(); return; }
    if (name.trim().length < 2) { setErr("اكتب اسمك أولاً ✍️"); sfx.wrong(); return; }
    setErr(""); setJoined(code.trim()); sfx.correct();
  };

  if (joined) return <StudentRace code={joined} cfg={decodeComp(joined)!} name={name.trim()} onLeave={() => setJoined(null)} />;

  return (
    <div className="mx-auto max-w-3xl fade-up">
      <section className="card p-6 text-center sm:p-10">
        <div className="text-6xl">🏆</div>
        <h1 className="mt-2 text-2xl font-black text-r-deep sm:text-3xl">دخول المسابقة بالرمز</h1>
        <p className="mt-1 font-bold text-slate-500">اكتب الرمز المكوّن من 6 أرقام الظاهر على شاشة المعلم، أو امسح رمز QR بجهازك 📱</p>
        <input className="input mx-auto mt-5 max-w-xs text-center text-3xl tracking-[0.35em]" maxLength={6} inputMode="numeric" value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "")); setErr(""); }} placeholder="000000" />
        {preview && <p className="mt-2 text-sm font-black text-emerald-700">✓ {modeLabel(preview)} • {sectionLabel(preview.section)} • {preview.count} أسئلة • {preview.time} ث</p>}
        <input className="input mx-auto mt-3 max-w-xs text-center" value={name} onChange={(e) => setName(e.target.value)} placeholder="اسمك" />
        {roster.length > 0 && (
          <div className="mx-auto mt-3 flex max-w-lg flex-wrap justify-center gap-2">
            {roster.map((s) => <button key={s.id} onClick={() => setName(s.name)} className={`cursor-pointer rounded-full border-2 px-3 py-1 text-sm font-black ${name === s.name ? "border-r-gold bg-r-gold/20" : "border-emerald-100 bg-r-mint/60 text-r-deep"}`}>🙋 {s.name}</button>)}
          </div>
        )}
        {err && <p className="animate-shake mt-3 font-bold text-rose-600">{err}</p>}
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <button className="btn-primary px-10" onClick={join}>🚀 دخول</button>
          <button className="btn-ghost" onClick={() => nav("/")}>→ رجوع</button>
        </div>
      </section>
    </div>
  );
}

function StudentRace({ code, cfg, name, onLeave }: { code: string; cfg: CompCfg; name: string; onLeave: () => void }) {
  const pid = useMemo(myPid, []);
  const { state, status, roundPlays } = useRace(code);
  const now = useNow(state.phase === "running");
  const clock = state.startLive ? clockOf(state, cfg, now) : null;
  const qs = useMemo(() => raceQuestions(cfg, state.round), [cfg, state.round]);
  const [answers, setAnswers] = useState<Record<number, { oi: number; left: number }>>({});
  const joinedRounds = useRef(new Set<number>());
  const sentFinal = useRef(new Set<number>());
  const iJoined = roundPlays.some((p) => p.pid === pid) || joinedRounds.current.has(state.round);

  // join the current round while it is in the lobby
  useEffect(() => {
    if (status !== "live" || state.phase !== "lobby" || joinedRounds.current.has(state.round)) return;
    joinedRounds.current.add(state.round);
    setAnswers({});
    actions.sendPlay(code, { pid, round: state.round, name, group: 0, score: 0, correct: 0, total: cfg.count, done: false, at: Date.now() });
  }, [status, state.phase, state.round]); // eslint-disable-line

  // countdown beeps
  useEffect(() => { if (clock?.phase === "countdown") sfx.click(); }, [clock?.count]); // eslint-disable-line
  // race over → send my result once
  useEffect(() => {
    if (clock?.phase !== "over" || sentFinal.current.has(state.round) || !iJoined) return;
    sentFinal.current.add(state.round);
    let score = 0, correct = 0;
    qs.forEach((q, i) => { const a = answers[i]; if (a && a.oi === q.correct) { correct++; score += 10 + a.left; } });
    actions.sendPlay(code, { pid, round: state.round, name, group: 0, score, correct, total: cfg.count, done: true, at: Date.now() });
  }, [clock?.phase]); // eslint-disable-line
  useEffect(() => { if (state.phase === "results") sfx.win(); }, [state.phase]);

  const pick = (oi: number) => {
    if (!clock || clock.phase !== "answer" || clock.left <= 0 || answers[clock.q]) return;
    setAnswers((a) => ({ ...a, [clock.q]: { oi, left: clock.left } }));
    sendRace(code, { k: "ans", round: state.round, i: clock.q, pid });
    oi === qs[clock.q].correct ? sfx.correct() : sfx.wrong();
  };
  const myScore = qs.reduce((s, q, i) => (answers[i] && answers[i].oi === q.correct && (clock?.phase === "over" || (clock && (i < clock.q || clock.phase === "reveal"))) ? s + 10 + answers[i].left : s), 0);
  const myRank = state.board ? state.board.top.findIndex((r) => r[0] === pid) + 1 : 0;

  return (
    <div className="mx-auto max-w-3xl fade-up">
      <section className="card p-6 sm:p-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-black text-r-deep">🏆 {state.name || "مسابقة حج بيت الله الحرام"}</h2>
          <div className="flex items-center gap-2">
            <span className="chip">🙋 {name}</span>
            <span className={`h-3 w-3 rounded-full ${status === "live" ? "bg-emerald-500" : "animate-pulse bg-amber-400"}`} title={status === "live" ? "متصل" : "جارٍ الاتصال"} />
          </div>
        </div>

        {status !== "live" && state.phase === "lobby" && <p className="p-8 text-center font-bold text-slate-500">⏳ جارٍ الاتصال بالمسابقة...</p>}

        {status === "live" && state.phase === "lobby" && (
          <div className="py-6 text-center">
            <div className="text-6xl animate-float">⏳</div>
            <h3 className="mt-3 text-2xl font-black text-r-deep">أنت في غرفة الانتظار</h3>
            <p className="mt-1 font-bold text-slate-500">سيبدأ السباق لجميع الطلاب في وقت واحد عندما يضغط المعلم «ابدأ السباق»</p>
            <p className="mt-5 font-black text-r-green">👥 المنضمّون ({roundPlays.length})</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">{roundPlays.map((p) => <span key={p.pid} className={`chip ${p.pid === pid ? "border-r-gold bg-r-gold/20" : ""}`}>{p.name}</span>)}</div>
          </div>
        )}

        {state.phase === "running" && (!state.startLive || !iJoined) && (
          <div className="py-8 text-center">
            <div className="text-6xl">🏃</div>
            <h3 className="mt-3 text-xl font-black text-r-deep">السباق جارٍ الآن</h3>
            <p className="mt-1 font-bold text-slate-500">انتظر حتى تظهر النتائج، ثم انضم للجولة القادمة.</p>
          </div>
        )}

        {state.phase === "running" && state.startLive && iJoined && clock && (
          clock.phase === "countdown" ? (
            <div className="py-10 text-center">
              <p className="text-xl font-black text-slate-500">استعد! يبدأ السباق خلال</p>
              <p key={clock.count} className="animate-pop text-9xl font-black text-r-green">{clock.count}</p>
            </div>
          ) : clock.phase === "over" ? (
            <div className="py-8 text-center">
              <div className="text-6xl">🏁</div>
              <h3 className="mt-3 text-2xl font-black text-r-deep">انتهيت! نقاطك: {myScore}</h3>
              <p className="mt-1 font-bold text-slate-500">بانتظار انتهاء جميع الطلاب وإعلان النتائج... ({roundPlays.filter((p) => p.done).length}/{roundPlays.length})</p>
            </div>
          ) : (
            <>
              <div className="mb-3 text-left"><span className="chip border-r-gold/60 text-r-gold-dark">⭐ {myScore}</span></div>
              <QuestionCard q={qs[clock.q]} clock={clock} cfg={cfg} index={clock.q} picked={answers[clock.q]?.oi} onPick={clock.left > 0 ? pick : undefined} />
              {clock.phase === "answer" && (answers[clock.q] || clock.left <= 0) && <p className="mt-4 text-center font-black text-r-green">{answers[clock.q] ? "✓ تم تسجيل إجابتك" : "⏰ انتهى الوقت"} — بانتظار بقية الطلاب ({(state.answered[`${state.round}:${clock.q}`] ?? []).length}/{roundPlays.length})</p>}
              {clock.phase === "reveal" && <p className={`mt-4 text-center text-lg font-black ${answers[clock.q]?.oi === qs[clock.q].correct ? "text-emerald-700" : "text-rose-600"}`}>{answers[clock.q] ? (answers[clock.q].oi === qs[clock.q].correct ? `🎉 إجابة صحيحة! +${10 + answers[clock.q].left}` : "❌ إجابة غير صحيحة") : "⏰ انتهى الوقت!"}</p>}
            </>
          )
        )}

        {state.phase === "results" && state.board && (
          <div className="text-center">
            {myRank > 0 && myRank <= 3 && <Confetti count={60} />}
            <h3 className="text-2xl font-black text-r-deep">🏆 النتائج النهائية</h3>
            {myRank > 0 ? <p className="mt-1 text-lg font-black text-r-gold-dark">ترتيبك: {myRank} من {state.board.top.length}</p> : <p className="mt-1 font-bold text-slate-500">لم تشارك في هذه الجولة</p>}
            <div className="mt-6"><Podium board={state.board} me={pid} /></div>
            <p className="mt-5 text-sm font-bold text-slate-400">ستنضم تلقائياً إلى الجولة القادمة عندما يبدأها المعلم.</p>
          </div>
        )}

        <div className="mt-6 text-center"><button className="btn-ghost px-4 py-2 text-sm" onClick={onLeave}>← خروج من المسابقة</button></div>
      </section>
    </div>
  );
}

/* ======================= /comp/:code : teacher live screen ======================= */
export function CompetitionScreen({ code }: { code: string }) {
  const comps = useStore((s) => s.competitions);
  const comp = comps.find((c) => c.code === code);
  const cfg = decodeComp(code);
  const { state, status, roundPlays } = useRace(cfg ? code : null);
  const now = useNow(state.phase === "running");
  const clock = cfg ? clockOf(state, cfg, now) : null;
  const sent = useRef(new Set<string>());
  const once = (key: string, msg: Record<string, unknown> & { k: string }) => { if (sent.current.has(key)) return; sent.current.add(key); sendRace(code, msg); };
  const qs = useMemo(() => (cfg ? raceQuestions(cfg, state.round) : []), [code, state.round]); // eslint-disable-line
  const [qr, setQr] = useState("");
  const [report, setReport] = useState(false);
  const [starting, setStarting] = useState(false);
  const published = useRef(new Set<number>());

  useEffect(() => { QRCode.toDataURL(joinUrl(code), { margin: 1, width: 360, color: { dark: "#0b4f3f" } }).then(setQr).catch(() => {}); }, [code]);
  // mirror plays into the teacher store (dashboard / reports)
  useEffect(() => { roundPlays.forEach((p) => actions.mergePlay(code, p)); }, [roundPlays.length, roundPlays.filter((p) => p.done).length]); // eslint-disable-line
  useEffect(() => { if (state.phase !== "running") setStarting(false); else setStarting(false); }, [state.phase]);
  useEffect(() => { if (state.phase === "results") sfx.win(); }, [state.phase]);

  // auto-announce results when everyone has finished (or after a grace period)
  const doneCount = roundPlays.filter((p) => p.done).length;
  const announce = () => {
    if (!cfg || published.current.has(state.round)) return;
    published.current.add(state.round);
    sendRace(code, { k: "results", round: state.round, board: computeBoard(roundPlays, cfg.count) });
  };
  // race driver: the teacher screen moves everyone to the next question
  const answeredNow = state.qi >= 0 ? (state.answered[`${state.round}:${state.qi}`] ?? []) : [];
  const allAnswered = roundPlays.length > 0 && roundPlays.every((p) => answeredNow.includes(p.pid));
  useEffect(() => {
    if (state.phase !== "running" || !state.start || !cfg) return;
    const r = state.round; const t = Date.now();
    if (state.ended) {
      const all = roundPlays.length > 0 && roundPlays.every((p) => p.done);
      if (all || t >= (state.endAt ?? t) + 8000) announce();
    } else if (state.qi < 0) {
      if (t >= state.start + RACE_COUNTDOWN * 1000) once(`${r}:q:0`, { k: "q", round: r, i: 0 });
    } else if (!state.revealed) {
      if (allAnswered || t >= (state.qStart ?? t) + cfg.time * 1000 + 800) once(`${r}:rv:${state.qi}`, { k: "reveal", round: r, i: state.qi });
    } else if (t >= (state.revealAt ?? t) + RACE_REVEAL * 1000) {
      if (state.qi + 1 < cfg.count) once(`${r}:q:${state.qi + 1}`, { k: "q", round: r, i: state.qi + 1 });
      else once(`${r}:end`, { k: "end", round: r });
    }
  }, [now, allAnswered, doneCount]); // eslint-disable-line

  if (!cfg) return <div className="card p-8 text-center font-black text-rose-600">رمز المسابقة غير صالح. <button className="btn-ghost mr-2" onClick={() => nav("/teacher")}>رجوع</button></div>;

  const start = () => { setStarting(true); sfx.click(); sendRace(code, { k: "start", round: state.round }); };
  const newRound = () => { sendRace(code, { k: "lobby", round: state.round + 1 }); };
  const board = state.board ?? computeBoard(roundPlays, cfg.count);
  const title = comp?.name ?? state.name ?? "مسابقة حج بيت الله الحرام";

  return (
    <div className="mx-auto max-w-5xl space-y-5 fade-up">
      <section className="card grid items-center gap-6 p-6 md:grid-cols-[1fr_auto]">
        <div className="text-center md:text-right">
          <p className="font-bold text-slate-500">ادخل من جهازك إلى «🏆 المسابقة» واكتب الرمز:</p>
          <p className="text-6xl font-black tracking-[0.25em] text-r-green sm:text-7xl" dir="ltr">{code}</p>
          <h1 className="mt-2 text-2xl font-black text-r-deep">🏆 {title} <span className="text-base text-slate-400">— الجولة {state.round}</span></h1>
          <p className="font-bold text-slate-500">{modeLabel(cfg)} • {sectionLabel(cfg.section)} • {cfg.count} أسئلة • {cfg.time} ث لكل سؤال</p>
          <span className={`mt-3 inline-block rounded-full px-3 py-1 text-xs font-black ${status === "live" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{status === "live" ? "🟢 متصل بأجهزة الطلاب" : "🟡 جارٍ الاتصال..."}</span>
        </div>
        {qr && state.phase === "lobby" && <img src={qr} alt="رمز QR للدخول إلى المسابقة" className="mx-auto h-48 w-48 rounded-2xl border-4 border-r-gold bg-white p-1 sm:h-56 sm:w-56" />}
      </section>

      {/* LOBBY */}
      {state.phase === "lobby" && (
        <section className="card p-6 text-center">
          <h2 className="text-xl font-black text-r-deep">👥 غرفة الانتظار — انضم {roundPlays.length} {cfg.mode === "pvp" ? "متسابق" : "طالب"}</h2>
          {cfg.mode === "pvp" && roundPlays.length > 2 && <p className="mt-1 text-sm font-bold text-amber-700">تنبيه: مسابقة «طالب ضد طالب» مخصصة لطالبين، وقد انضم {roundPlays.length}.</p>}
          <div className="mt-4 flex min-h-12 flex-wrap justify-center gap-2">
            {roundPlays.map((p) => <span key={p.pid} className="animate-pop rounded-full border-2 border-emerald-200 bg-r-mint px-4 py-1.5 font-black text-r-deep">🙋 {p.name}</span>)}
            {!roundPlays.length && <p className="font-bold text-slate-400">بانتظار انضمام الطلاب من أجهزتهم... ⏳</p>}
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button className="btn-primary px-12 py-4 text-xl" disabled={!roundPlays.length || starting || status !== "live"} onClick={start}>{starting ? "⏳ جارٍ البدء..." : "▶️ ابدأ السباق للجميع"}</button>
            <button className="btn-ghost" onClick={() => nav("/teacher")}>→ لوحة المعلم</button>
          </div>
        </section>
      )}

      {/* RUNNING */}
      {state.phase === "running" && clock && (
        <section className="card p-6">
          {clock.phase === "countdown" ? (
            <div className="py-8 text-center"><p className="text-xl font-black text-slate-500">يبدأ السباق خلال</p><p key={clock.count} className="animate-pop text-9xl font-black text-r-green">{clock.count}</p></div>
          ) : clock.phase === "over" ? (
            <div className="py-8 text-center">
              <div className="text-6xl">🏁</div>
              <h2 className="mt-2 text-2xl font-black text-r-deep">انتهت الأسئلة — جارٍ جمع النتائج ({doneCount}/{roundPlays.length})</h2>
              <p className="font-bold text-slate-500">تظهر النتائج تلقائياً عند وصول إجابات جميع الطلاب</p>
            </div>
          ) : (
            <>
              <QuestionCard q={qs[clock.q]} clock={clock} cfg={cfg} index={clock.q} />
              <div className="mt-4 text-center">
                <span className={`inline-block rounded-full px-4 py-2 font-black ${allAnswered ? "bg-emerald-100 text-emerald-800" : "bg-r-mint text-r-deep"}`}>
                  {clock.phase === "reveal" ? (clock.q + 1 < cfg.count ? "⏭ ينتقل الجميع للسؤال التالي..." : "🏁 السؤال الأخير...") : `✍️ أجاب ${answeredNow.length} من ${roundPlays.length}${allAnswered ? " — أجاب الجميع ✓" : ""}`}
                </span>
                {clock.phase === "answer" && <button className="btn-ghost mr-2 px-3 py-1.5 text-sm" onClick={() => once(`${state.round}:rv:${state.qi}`, { k: "reveal", round: state.round, i: state.qi })}>⏭ التالي الآن</button>}
              </div>
            </>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-emerald-100 pt-4">
            <span className="font-black text-r-deep">👥 المتسابقون: {roundPlays.length} • أنهى: {doneCount}</span>
            <button className="btn-gold" onClick={announce}>🏁 إعلان النتائج الآن</button>
          </div>
        </section>
      )}

      {/* RESULTS */}
      {state.phase === "results" && (
        <section className="card p-6">
          <Confetti count={70} />
          <h2 className="mb-6 text-center text-3xl font-black text-r-deep">🏆 النتائج النهائية — الجولة {state.round}</h2>
          <Podium board={board} />
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button className="btn-gold" onClick={() => setReport(true)}>📄 تقرير النتائج PDF</button>
            <button className="btn-primary" onClick={newRound}>🔄 جولة جديدة</button>
            <button className="btn-ghost" onClick={() => nav("/teacher")}>→ لوحة المعلم</button>
          </div>
        </section>
      )}

      {report && (() => {
        const ranked = board.top;
        const avg = ranked.length ? Math.round(ranked.reduce((a, r) => a + r[2], 0) / ranked.length) : 0;
        const acc = ranked.length ? Math.round((ranked.reduce((a, r) => a + r[3], 0) / (ranked.length * cfg.count)) * 100) : 0;
        return (
          <PrintSheet title={`تقرير نتائج المسابقة: ${title}`} subtitle={`الرمز ${code} • الجولة ${state.round} • ${modeLabel(cfg)} • ${sectionLabel(cfg.section)} • ${cfg.count} أسئلة • ${cfg.time} ث لكل سؤال`} onClose={() => setReport(false)}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <StatBox label="المشاركون" value={ranked.length + board.dnf.length} />
              <StatBox label="أنهوا السباق" value={ranked.length} />
              <StatBox label="متوسط النقاط" value={avg} />
              <StatBox label="متوسط الإجابات الصحيحة" value={`${acc}%`} />
              <StatBox label="المركز الأول" value={ranked[0]?.[1] ?? "—"} />
            </div>
            <h2 className="mb-2 mt-6 text-lg font-black text-r-deep">🏅 الثلاثة الأوائل</h2>
            <div className="grid grid-cols-3 gap-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="rounded-2xl border-2 border-r-gold/50 bg-r-sand p-3 text-center">
                  <div className="text-3xl">{["🥇", "🥈", "🥉"][i]}</div>
                  <p className="font-black text-r-deep">{ranked[i]?.[1] ?? "—"}</p>
                  <p className="text-sm font-bold text-r-gold-dark">{ranked[i] ? `${ranked[i][2]} نقطة • ${ranked[i][3]}/${cfg.count}` : ""}</p>
                </div>
              ))}
            </div>
            <h2 className="mb-2 mt-6 text-lg font-black text-r-deep">ترتيب جميع المشاركين</h2>
            <table className="w-full border-collapse text-sm">
              <thead><tr>{["الترتيب", "اسم المشارك", "الإجابات الصحيحة", "نسبة الصواب", "النقاط"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
              <tbody>
                {ranked.map((r, i) => (
                  <tr key={r[0]} className="font-bold even:bg-r-mint/30">
                    <td className={td}>{["🥇", "🥈", "🥉"][i] ?? i + 1}</td><td className={`${td} text-right`}>{r[1]}</td>
                    <td className={td}>{r[3]} / {cfg.count}</td><td className={td}>{Math.round((r[3] / cfg.count) * 100)}%</td><td className={td}>{r[2]}</td>
                  </tr>
                ))}
                {board.dnf.map((d) => <tr key={d[0]} className="font-bold text-slate-400"><td className={td}>—</td><td className={`${td} text-right`}>{d[1]}</td><td className={td} colSpan={3}>لم يُكمل</td></tr>)}
              </tbody>
            </table>
            <p className="mt-3 text-xs font-bold text-slate-500">طريقة الاحتساب: 10 نقاط لكل إجابة صحيحة + الثواني المتبقية لحظة الإجابة. السباق متزامن لجميع الطلاب.</p>
          </PrintSheet>
        );
      })()}
    </div>
  );
}
