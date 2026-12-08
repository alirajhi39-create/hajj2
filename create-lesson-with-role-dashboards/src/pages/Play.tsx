import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { nav, Confetti } from "../components/common";
import { STATIONS } from "../data";
import { useStore, actions, sectionLabel, type Play as PlayT } from "../store";
import { decodeComp, seededShuffle, joinUrl, pull, TOPIC_COMP, type CompCfg } from "../sync";
import { sfx } from "../sound";
import { PrintSheet, StatBox, th, td } from "../components/PrintSheet";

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

/* --------- Quiz runner on the student's device --------- */
function QuizRunner({ cfg, playerName, onFinish }: { cfg: CompCfg; playerName: string; onFinish: (score: number, correct: number, total: number) => void }) {
  const qs = useMemo(() => seededShuffle(buildPool(), cfg.seed).slice(0, cfg.count), [cfg.seed, cfg.count]);
  const [i, setI] = useState(0);
  const [left, setLeft] = useState(cfg.time);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [correct, setCorrect] = useState(0);
  const q = qs[i];
  const revealed = picked !== null || left <= 0;

  useEffect(() => { setLeft(cfg.time); setPicked(null); }, [i, cfg.time]);
  useEffect(() => {
    if (revealed) return;
    const t = setInterval(() => setLeft((l) => { if (l <= 1) { sfx.wrong(); return 0; } return l - 1; }), 1000);
    return () => clearInterval(t);
  }, [revealed, i]);

  const choose = (oi: number) => {
    if (revealed) return;
    setPicked(oi);
    const ok = oi === q.correct;
    ok ? sfx.correct() : sfx.wrong();
    if (ok) { setScore((s) => s + 10 + left); setCorrect((c) => c + 1); }
  };
  const next = () => { if (i + 1 >= qs.length) onFinish(score, correct, qs.length); else setI(i + 1); };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <span className="chip">سؤال {i + 1} / {qs.length}</span>
        <span className="chip">🙋 {playerName} • ⭐ {score}</span>
        <span className={`grid h-16 w-16 place-items-center rounded-full border-4 text-2xl font-black ${left <= 5 ? "animate-pulse border-rose-400 text-rose-600" : "border-r-green text-r-green"}`}>{left}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-r-gold transition-all duration-1000" style={{ width: `${(left / cfg.time) * 100}%` }} /></div>
      <h2 className="rounded-2xl bg-r-mint p-5 text-center text-xl font-black leading-relaxed text-r-deep sm:text-2xl">{q.q}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {q.options.map((o, oi) => {
          const ok = revealed && oi === q.correct;
          const bad = picked === oi && oi !== q.correct;
          return <button key={oi} onClick={() => choose(oi)} className={`cursor-pointer rounded-2xl border-2 px-4 py-4 text-lg font-black transition ${ok ? "border-emerald-500 bg-emerald-50 text-emerald-800" : bad ? "animate-shake border-rose-400 bg-rose-50 text-rose-700" : "border-emerald-100 bg-white text-slate-700 hover:border-r-green"}`}>{o}</button>;
        })}
      </div>
      {revealed && (
        <div className="text-center">
          <p className={`mb-3 text-lg font-black ${picked === q.correct ? "text-emerald-700" : "text-rose-600"}`}>{picked === q.correct ? "🎉 إجابة صحيحة!" : left <= 0 && picked === null ? "⏰ انتهى الوقت!" : "❌ إجابة غير صحيحة"}</p>
          <button className="btn-gold px-10" onClick={next}>{i + 1 >= qs.length ? "🏁 النتيجة" : "السؤال التالي ←"}</button>
        </div>
      )}
    </div>
  );
}

/* --------- /play : student joins by code from any device --------- */
export default function Play() {
  const students = useStore((s) => s.students);
  const currentId = useStore((s) => s.currentId);
  const me = students.find((s) => s.id === currentId);
  const initial = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("code") ?? "";
  const [code, setCode] = useState(initial);
  const [name, setName] = useState(me?.name ?? "");
  const group = 0;
  const [err, setErr] = useState("");
  const [cfg, setCfg] = useState<CompCfg | null>(null);
  const [result, setResult] = useState<{ score: number; correct: number; total: number } | null>(null);
  const preview = decodeComp(code.trim());
  const roster = preview ? students.filter((s) => s.section === preview.section) : [];

  const join = () => {
    const c = decodeComp(code.trim());
    if (!c) { setErr("الرمز غير صحيح — اطلب الرمز من معلمك 🔑"); sfx.wrong(); return; }
    if (name.trim().length < 2) { setErr("اكتب اسمك أولاً ✍️"); sfx.wrong(); return; }
    setErr(""); setCfg(c); setResult(null); sfx.correct();
    actions.sendPlay(code.trim(), { pid: myPid(), name: name.trim(), group, score: 0, correct: 0, total: c.count, done: false, at: Date.now() });
  };
  const finish = (score: number, correct: number, total: number) => {
    setResult({ score, correct, total }); sfx.win();
    actions.sendPlay(code.trim(), { pid: myPid(), name: name.trim(), group, score, correct, total, done: true, at: Date.now() });
  };

  return (
    <div className="mx-auto max-w-3xl fade-up">
      <section className="card p-6 sm:p-10">
        {!cfg && (
          <div className="text-center">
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
          </div>
        )}
        {cfg && !result && (
          <>
            <h2 className="mb-4 text-center text-xl font-black text-r-deep">🏆 مسابقة حج بيت الله الحرام <span className="text-sm text-slate-400">({modeLabel(cfg)}{cfg.mode === "section" ? ` • ${sectionLabel(cfg.section)}` : ""})</span></h2>
            <QuizRunner cfg={cfg} playerName={name.trim()} onFinish={finish} />
          </>
        )}
        {cfg && result && <Result code={code.trim()} cfg={cfg} res={result} name={name.trim()} onAgain={() => { setResult(null); setCfg(null); }} />}
      </section>
    </div>
  );
}

function Result({ code, cfg, res, name, onAgain }: { code: string; cfg: CompCfg; res: { score: number; correct: number; total: number }; name: string; onAgain: () => void }) {
  const [board, setBoard] = useState<PlayT[] | null>(null);
  const load = () => {
    pull([TOPIC_COMP]).then((ms) => {
      const map = new Map<string, PlayT>();
      ms.forEach((m) => { if (m.k === "play" && m.code === code) { const p = m.p as PlayT; const o = map.get(p.pid); if (!o || (p.done && !o.done) || (p.done === o.done && p.at > o.at)) map.set(p.pid, p); } });
      setBoard([...map.values()].filter((p) => p.done).sort((a, b) => b.score - a.score));
    }).catch(() => setBoard([]));
  };
  useEffect(() => { const t = setTimeout(load, 1500); return () => clearTimeout(t); }, []); // eslint-disable-line
  return (
    <div className="text-center">
      <Confetti count={40} />
      <div className="text-6xl">🎉</div>
      <h2 className="mt-2 text-2xl font-black text-r-deep">أحسنت يا {name}! نتيجتك: {res.score} نقطة</h2>
      <p className="font-bold text-slate-500">إجابات صحيحة: {res.correct} من {res.total} • تم إرسال نتيجتك إلى المعلم ✅</p>
      <h3 className="mt-6 font-black text-r-deep">🏅 لوحة المتصدرين {cfg.mode === "section" && `— ${sectionLabel(cfg.section)}`}</h3>
      {board === null ? <p className="mt-2 font-bold text-slate-400">جارٍ التحميل...</p> : (
        <ol className="mx-auto mt-2 max-w-sm space-y-2">
          {board.slice(0, 10).map((p, i) => <li key={p.pid} className="flex justify-between rounded-xl bg-r-mint px-4 py-2 font-black text-r-deep"><span>{["🥇", "🥈", "🥉"][i] ?? i + 1} {p.name}</span><span>{p.score}</span></li>)}
          {!board.length && <li className="font-bold text-slate-400">لا توجد نتائج بعد</li>}
        </ol>
      )}
      <div className="mt-5 flex flex-wrap justify-center gap-3"><button className="btn-ghost" onClick={load}>🔄 تحديث اللوحة</button><button className="btn-primary" onClick={onAgain}>↩ مسابقة أخرى</button><button className="btn-ghost" onClick={() => nav("/")}>🏠 الرئيسية</button></div>
    </div>
  );
}

/* --------- /comp/:code : teacher live screen (projector) --------- */
export function CompetitionScreen({ code }: { code: string }) {
  const comps = useStore((s) => s.competitions);
  const sync = useStore((s) => s.sync);
  const comp = comps.find((c) => c.code === code);
  const cfg = decodeComp(code);
  const [qr, setQr] = useState("");
  const [final, setFinal] = useState(false);
  const [report, setReport] = useState(false);
  useEffect(() => { QRCode.toDataURL(joinUrl(code), { margin: 1, width: 360, color: { dark: "#0b4f3f" } }).then(setQr).catch(() => {}); }, [code]);
  if (!cfg) return <div className="card p-8 text-center font-black text-rose-600">رمز المسابقة غير صالح. <button className="btn-ghost mr-2" onClick={() => nav("/teacher")}>رجوع</button></div>;

  const plays = [...(comp?.plays ?? [])].sort((a, b) => Number(b.done) - Number(a.done) || b.score - a.score);
  const done = plays.filter((p) => p.done);
  const winner = done.length ? (done.length > 1 && done[0].score === done[1].score ? null : done[0].name) : null;

  return (
    <div className="mx-auto max-w-5xl space-y-5 fade-up">
      <section className="card grid items-center gap-6 p-6 md:grid-cols-[1fr_auto]">
        <div className="text-center md:text-right">
          <p className="font-bold text-slate-500">ادخل من جهازك إلى «🏆 المسابقة» واكتب الرمز:</p>
          <p className="text-6xl font-black tracking-[0.25em] text-r-green sm:text-7xl" dir="ltr">{code}</p>
          <h1 className="mt-2 text-2xl font-black text-r-deep">🏆 {comp?.name ?? "مسابقة حج بيت الله الحرام"}</h1>
          <p className="font-bold text-slate-500">{modeLabel(cfg)} • {sectionLabel(cfg.section)} • {cfg.count} أسئلة • {cfg.time} ث لكل سؤال</p>
          <p className="mt-2 break-all text-xs font-bold text-slate-400" dir="ltr">{joinUrl(code)}</p>
          <span className={`mt-3 inline-block rounded-full px-3 py-1 text-xs font-black ${sync === "live" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{sync === "live" ? "🟢 متصل — النتائج تصل مباشرة من الأجهزة" : "🟡 جارٍ الاتصال..."}</span>
        </div>
        {qr && <img src={qr} alt="رمز QR للدخول إلى المسابقة" className="mx-auto h-48 w-48 rounded-2xl border-4 border-r-gold bg-white p-1 sm:h-56 sm:w-56" />}
      </section>

      <section className="card p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-black text-r-deep">📱 المتسابقون ({plays.length}) — أنهى {done.length}</h2>
          <div className="flex gap-2">
            <button className="btn-gold" disabled={!done.length} onClick={() => { setFinal(true); sfx.win(); }}>🏁 إعلان النتائج</button>
            <button className="btn-ghost" disabled={!plays.length} onClick={() => setReport(true)}>📄 تقرير المسابقة PDF</button>
            <button className="btn-ghost" onClick={() => nav("/teacher")}>→ لوحة المعلم</button>
          </div>
        </div>
        {!plays.length && <p className="p-6 text-center font-bold text-slate-400">بانتظار انضمام الطلاب من أجهزتهم... ⏳</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          {plays.map((p, i) => (
            <div key={p.pid} className={`flex items-center gap-3 rounded-2xl border-2 p-3 ${p.done ? "border-emerald-200 bg-emerald-50/60" : "border-amber-200 bg-amber-50/60"}`}>
              <span className="text-2xl">{p.done ? ["🥇", "🥈", "🥉"][i] ?? "✅" : "⏳"}</span>
              <div className="flex-1"><p className="font-black text-r-deep">{p.name}</p><p className="text-xs font-bold text-slate-500">{p.done ? `${p.correct}/${p.total} صحيحة` : "يلعب الآن..."}</p></div>
              <span className="text-2xl font-black text-r-gold-dark">{p.done ? p.score : "—"}</span>
            </div>
          ))}
        </div>
      </section>

      {final && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4" onClick={() => setFinal(false)}>
          <Confetti />
          <div className="card animate-pop max-w-lg p-8 text-center" onClick={(e) => e.stopPropagation()}>
            <div className="text-7xl">🏆</div>
            <h2 className="mt-2 text-3xl font-black text-r-deep">{winner ? `الفائز: ${winner} 🎉` : "تعادل! أحسنتم جميعاً 🤝"}</h2>
            <ol className="mt-3 space-y-1">{done.slice(0, cfg.mode === "section" ? 5 : 3).map((p, i) => <li key={p.pid} className="font-black text-r-deep">{["🥇", "🥈", "🥉"][i] ?? `${i + 1}.`} {p.name} — {p.score}</li>)}</ol>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button className="btn-gold" onClick={() => { setFinal(false); setReport(true); }}>📄 تقرير النتائج PDF</button>
              <button className="btn-primary" onClick={() => setFinal(false)}>إغلاق</button>
            </div>
          </div>
        </div>
      )}
      {report && (() => {
        const avg = done.length ? Math.round(done.reduce((a, p) => a + p.score, 0) / done.length) : 0;
        const acc = done.length ? Math.round((done.reduce((a, p) => a + p.correct / Math.max(1, p.total), 0) / done.length) * 100) : 0;
        return (
          <PrintSheet title={`تقرير نتائج المسابقة: ${comp?.name ?? "مسابقة حج بيت الله الحرام"}`} subtitle={`الرمز ${code} • ${modeLabel(cfg)} • ${sectionLabel(cfg.section)} • ${cfg.count} أسئلة • ${cfg.time} ث لكل سؤال${comp ? ` • ${new Date(comp.createdAt).toLocaleString("ar-SA", { dateStyle: "medium", timeStyle: "short" })}` : ""}`} onClose={() => setReport(false)}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <StatBox label="المشاركون" value={plays.length} />
              <StatBox label="أنهوا المسابقة" value={done.length} />
              <StatBox label="متوسط النقاط" value={avg} />
              <StatBox label="متوسط الإجابات الصحيحة" value={`${acc}%`} />
              <StatBox label={cfg.mode === "pvp" ? "الفائز" : "المركز الأول"} value={winner ?? (done.length ? "تعادل" : "—")} />
            </div>
            <h2 className="mb-2 mt-6 text-lg font-black text-r-deep">ترتيب المشاركين</h2>
            <table className="w-full border-collapse text-sm">
              <thead><tr>{["الترتيب", "اسم المشارك", "الإجابات الصحيحة", "نسبة الصواب", "النقاط", "الحالة"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
              <tbody>{plays.map((p, i) => (
                <tr key={p.pid} className="font-bold even:bg-r-mint/30">
                  <td className={td}>{p.done ? (["🥇", "🥈", "🥉"][i] ?? i + 1) : "—"}</td>
                  <td className={`${td} text-right`}>{p.name}</td>
                  <td className={td}>{p.done ? `${p.correct} / ${p.total}` : "—"}</td>
                  <td className={td}>{p.done ? `${Math.round((p.correct / Math.max(1, p.total)) * 100)}%` : "—"}</td>
                  <td className={td}>{p.done ? p.score : "—"}</td>
                  <td className={td}>{p.done ? "أنهى ✅" : "لم يُكمل"}</td>
                </tr>
              ))}</tbody>
            </table>
            <p className="mt-3 text-xs font-bold text-slate-500">طريقة الاحتساب: 10 نقاط لكل إجابة صحيحة + الثواني المتبقية من زمن السؤال.</p>
          </PrintSheet>
        );
      })()}
    </div>
  );
}
