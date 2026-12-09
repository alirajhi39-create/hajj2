import { useEffect, useState } from "react";
import { nav, Confetti } from "../components/common";
import { FINAL_QUIZ } from "../data";
import { useStore, actions, isFinished } from "../store";
import { sfx, stopSpeak } from "../sound";
import { ListenBtn } from "../components/activities";
import { shuffleQ } from "../utils/shuffle";

export default function FinalQuiz() {
  const currentId = useStore((s) => s.currentId);
  const students = useStore((s) => s.students);
  const st = students.find((s) => s.id === currentId);
  const [ans, setAns] = useState<number[]>(() => FINAL_QUIZ.map(() => -1)); // stored as ORIGINAL option index
  const [qs, setQs] = useState(() => FINAL_QUIZ.map((q) => shuffleQ(q)));
  const [submitted, setSubmitted] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => { if (!st) nav("/student"); else if (!isFinished(st)) nav("/journey"); }, []); // eslint-disable-line
  if (!st) return null;
  const score = FINAL_QUIZ.filter((q, i) => ans[i] === q.correct).length;
  const prev = st.final;

  const submit = () => {
    if (ans.some((a) => a < 0)) { setErr("أجب عن جميع الأسئلة أولاً ✍️"); sfx.wrong(); return; }
    stopSpeak(); setSubmitted(true); setErr("");
    actions.saveFinal(st.id, score, FINAL_QUIZ.length, ans);
    score >= 4 ? sfx.win() : sfx.correct();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 fade-up">
      {submitted && score >= 4 && <Confetti count={50} />}
      <section className="card overflow-hidden">
        <div className="flex items-center gap-3 bg-gradient-to-l from-r-gold-dark to-r-gold px-6 py-5 text-r-deep">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/40 text-3xl">📝</span>
          <div>
            <h1 className="text-2xl font-black">التقويم الختامي</h1>
            <p className="text-sm font-bold">{st.name} • {FINAL_QUIZ.length} أسئلة من تقويم الدرس (ص 39)</p>
          </div>
        </div>
        {submitted ? (
          <div className="animate-pop p-6 text-center">
            <div className="text-6xl">{score === FINAL_QUIZ.length ? "🏆" : score >= 3 ? "🌟" : "💪"}</div>
            <h2 className="mt-2 text-3xl font-black text-r-deep">نتيجتك: {score} من {FINAL_QUIZ.length}</h2>
            <p className="mt-1 text-lg font-bold text-slate-600">{score === FINAL_QUIZ.length ? "ممتاز! أتقنت الدرس كاملاً" : score >= 3 ? "أحسنت! راجع الإجابات المصححة بالأسفل" : "راجع الدرس ثم حاول مرة أخرى"}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button className="btn-gold px-8" onClick={() => nav("/certificate")}>🎓 عرض الشهادة</button>
              <button className="btn-ghost" onClick={() => { setAns(FINAL_QUIZ.map(() => -1)); setQs(FINAL_QUIZ.map((q) => shuffleQ(q))); setSubmitted(false); }}>🔄 إعادة التقويم</button>
            </div>
          </div>
        ) : (
          <p className="px-6 pt-5 font-bold text-slate-600">اقرأ كل سؤال واختر الإجابة الصحيحة، ثم اضغط «تسليم التقويم». {prev && <span className="text-r-green">(نتيجتك السابقة: {prev.score}/{prev.total})</span>}</p>
        )}
        <div className="space-y-4 p-6">
          {qs.map((q, qi) => (
            <div key={qi} className="rounded-2xl border-2 border-emerald-100 bg-white p-4">
              <div className="mb-3 flex items-start justify-between gap-2">
                <h3 className="text-lg font-black text-r-deep"><span className="ml-2 inline-grid h-8 w-8 place-items-center rounded-full bg-r-gold text-base text-r-deep">{qi + 1}</span>{q.q}</h3>
                <ListenBtn compact text={`${q.q} ${q.options.join("، ")}`} k={`final-q${qi}`} />
              </div>
              <div className="grid gap-2">
                {q.options.map((o, oi) => {
                  const sel = ans[qi] === q.perm[oi];
                  const ok = submitted && oi === q.correct;
                  const bad = submitted && sel && oi !== q.correct;
                  return (
                    <button key={oi} disabled={submitted} onClick={() => { const b = [...ans]; b[qi] = q.perm[oi]; setAns(b); sfx.click(); setErr(""); }}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 text-right font-bold transition ${ok ? "border-emerald-500 bg-emerald-50 text-emerald-800" : bad ? "border-rose-400 bg-rose-50 text-rose-700" : sel ? "border-r-green bg-r-mint text-r-deep" : "border-slate-100 bg-slate-50 text-slate-700 hover:border-r-green"}`}>
                      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 text-xs ${sel || ok ? "border-r-green bg-r-green text-white" : "border-slate-300"}`}>{ok ? "✓" : bad ? "✗" : sel ? "●" : ""}</span>
                      <span className={o.startsWith("﴿") ? "ayah text-xl" : ""}>{o}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {!submitted && (
            <div className="text-center">
              {err && <p className="animate-shake mb-3 font-bold text-rose-600">{err}</p>}
              <button className="btn-primary px-12 py-4 text-xl" onClick={submit}>📤 تسليم التقويم</button>
              <button className="btn-ghost mr-3" onClick={() => nav("/certificate")}>تخطٍّ إلى الشهادة</button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
