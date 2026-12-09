import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Station } from "../data";
import { sfx, speak, onVoiceChange, currentVoice } from "../sound";
import { shuffleQ } from "../utils/shuffle";

export type DoneFn = (points: number, correct: number, total: number) => void;
type P<K extends Station["kind"]> = { st: Extract<Station, { kind: K }>; onDone: DoneFn; onAttempt: () => void };

const penal = (pts: number, wrong: number) => Math.round(pts * (wrong === 0 ? 1 : wrong === 1 ? 0.7 : 0.4));

export function Feedback({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <div className={`animate-pop mt-4 rounded-2xl border-2 p-4 text-center text-lg font-black ${ok ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-700"}`}>
      {children}
    </div>
  );
}

export function useVoiceKey() {
  const [k, setK] = useState(currentVoice());
  useEffect(() => onVoiceChange(setK), []);
  return k;
}
export function ListenBtn({ text, k, compact }: { text: string; k: string; compact?: boolean }) {
  const playing = useVoiceKey() === k;
  return (
    <button className={`btn-ghost shrink-0 px-3 py-1.5 text-sm ${playing ? "animate-pulse border-r-gold bg-r-gold/20" : ""}`} onClick={() => speak(text, k)} title={playing ? "إيقاف" : "استماع"}>
      {playing ? "⏹ إيقاف" : compact ? "🔊" : "🔊 استماع"}
    </button>
  );
}

function shuffle<T>(a: T[], avoidSame = true): T[] {
  const orig = JSON.stringify(a);
  for (let t = 0; t < 20; t++) {
    const b = [...a];
    for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
    if (!avoidSame || JSON.stringify(b) !== orig) return b;
  }
  return [...a].reverse();
}

/* ======================= MCQ ======================= */
export function MCQActivity({ st, onDone, onAttempt }: P<"mcq">) {
  const per = st.points / st.questions.length;
  const [questions] = useState(() => st.questions.map((q) => shuffleQ(q)));
  const [state, setState] = useState(() => st.questions.map(() => ({ picked: -1, wrongs: [] as number[], solved: false, firstOk: false })));
  const pick = (qi: number, oi: number) => {
    const s = state[qi];
    if (s.solved || s.wrongs.includes(oi)) return;
    const ok = oi === questions[qi].correct;
    ok ? sfx.correct() : sfx.wrong();
    if (!ok) onAttempt();
    const next = state.map((x, i) => (i === qi ? { picked: oi, wrongs: ok ? x.wrongs : [...x.wrongs, oi], solved: ok, firstOk: ok && x.wrongs.length === 0 } : x));
    setState(next);
    if (next.every((x) => x.solved)) {
      const correct = next.filter((x) => x.firstOk).length;
      setTimeout(() => onDone(Math.round(correct * per), correct, st.questions.length), 700);
    }
  };
  return (
    <div className="space-y-5">
      {st.intro && (
        <div className="rounded-2xl border-2 border-r-gold/40 bg-r-sand p-5 text-lg font-bold leading-loose text-slate-700">
          <div className="mb-2 flex items-center justify-between gap-2"><span className="font-black text-r-gold-dark">📖 اقرأ</span><ListenBtn text={st.intro} k={`st-${st.id}`} /></div>
          {st.intro}
        </div>
      )}
      {questions.map((q, qi) => (
        <div key={qi} className="rounded-2xl border-2 border-emerald-100 bg-white p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <h3 className="text-lg font-black text-r-deep sm:text-xl">{st.questions.length > 1 && <span className="ml-2 inline-grid h-8 w-8 place-items-center rounded-full bg-r-green text-base text-white">{qi + 1}</span>}{q.q}</h3>
            <ListenBtn text={`${q.q} ${q.options.join("، ")}`} k={`st-${st.id}-q${qi}`} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {q.options.map((o, oi) => {
              const s = state[qi];
              const isOk = s.solved && oi === q.correct;
              const isWrong = s.wrongs.includes(oi);
              return (
                <button key={oi} onClick={() => pick(qi, oi)} disabled={s.solved && !isOk}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 py-3.5 text-right text-lg font-black transition ${isOk ? "animate-pop border-emerald-500 bg-emerald-50 text-emerald-800" : isWrong ? "animate-shake border-rose-400 bg-rose-50 text-rose-700 line-through" : "border-emerald-100 bg-r-mint/40 text-slate-700 hover:border-r-green hover:bg-r-mint"}`}>
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 text-sm ${isOk ? "border-emerald-500 bg-emerald-500 text-white" : isWrong ? "border-rose-400 bg-rose-400 text-white" : "border-emerald-300 bg-white text-r-green"}`}>{isOk ? "✓" : isWrong ? "✗" : "ابجد"[oi]}</span>
                  {o}
                </button>
              );
            })}
          </div>
          {state[qi].solved && <Feedback ok>🎉 أحسنت! إجابة صحيحة {state[qi].firstOk ? `(+${Math.round(per)} نقاط)` : "(بعد المحاولة)"}</Feedback>}
          {!state[qi].solved && state[qi].wrongs.length > 0 && <Feedback ok={false}>❌ إجابة غير صحيحة، حاول مرة أخرى 💪</Feedback>}
        </div>
      ))}
    </div>
  );
}

/* ======================= ORDER (drag & drop) ======================= */
export function OrderActivity({ st, onDone, onAttempt }: P<"order">) {
  const [items, setItems] = useState(() => shuffle(st.items));
  const [drag, setDrag] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [wrong, setWrong] = useState(0);
  const [checked, setChecked] = useState<boolean[] | null>(null);
  const [solved, setSolved] = useState(false);

  const move = (from: number, to: number) => {
    if (from === to || solved) return;
    const b = [...items];
    const [x] = b.splice(from, 1);
    b.splice(to, 0, x);
    setItems(b); setChecked(null); sfx.click();
  };
  const tap = (i: number) => {
    if (solved) return;
    if (sel === null) setSel(i);
    else { if (sel !== i) { const b = [...items]; [b[sel], b[i]] = [b[i], b[sel]]; setItems(b); setChecked(null); sfx.click(); } setSel(null); }
  };
  const check = () => {
    const res = items.map((x, i) => x === st.items[i]);
    setChecked(res);
    if (res.every(Boolean)) { setSolved(true); sfx.correct(); setTimeout(() => onDone(penal(st.points, wrong), 1, 1), 1200); }
    else { setWrong((w) => w + 1); onAttempt(); sfx.wrong(); }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3 rounded-2xl bg-r-mint p-4">
        <p className="text-lg font-black text-r-deep">🧩 {st.prompt}</p>
        <ListenBtn text={st.prompt} k={`st-${st.id}`} />
      </div>
      <p className="text-center text-sm font-bold text-slate-500">اسحب البطاقة وأفلتها في مكانها، أو اضغط على بطاقتين لتبديل مكانهما 👆</p>
      <div className="rounded-3xl border-2 border-dashed border-emerald-200 bg-r-mint/30 p-4">
        {st.fixed && (
          <div className="mb-3 rounded-2xl border-2 border-r-gold/50 bg-r-sand px-4 py-3 text-center">
            <span className="ayah text-2xl font-bold text-r-deep sm:text-3xl">﴿{st.fixed}﴾</span>
            <span className="mr-2 rounded-full bg-r-gold/20 px-2 py-0.5 text-xs font-black text-r-gold-dark">ثابتة</span>
          </div>
        )}
        <div className={`grid gap-3 ${st.items.length === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}>
          {items.map((it, i) => {
            const c = checked?.[i];
            return (
              <div key={it} className="flex flex-col items-center gap-1">
                <span className="text-xs font-black text-slate-400">الخانة {i + 1}</span>
                <div draggable={!solved}
                  onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); if (drag !== null) move(drag, i); setDrag(null); }}
                  onDragEnd={() => setDrag(null)}
                  onClick={() => tap(i)}
                  className={`flex min-h-20 w-full cursor-grab select-none items-center justify-center rounded-2xl border-2 px-3 py-4 text-center text-lg font-black shadow-sm transition active:cursor-grabbing ${st.fixed ? "ayah text-2xl" : ""} ${solved ? "border-emerald-500 bg-emerald-50 text-emerald-800" : c === true ? "border-emerald-400 bg-emerald-50 text-emerald-800" : c === false ? "animate-shake border-rose-400 bg-rose-50 text-rose-700" : sel === i ? "scale-105 border-r-gold bg-r-gold/20 text-r-deep" : drag === i ? "opacity-50" : "border-emerald-200 bg-white text-r-deep hover:border-r-green"}`}>
                  <span className="ml-2 text-slate-300">⋮⋮</span>{it}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {!solved && <div className="text-center"><button className="btn-primary px-10" onClick={check}>✔️ تحقق من الترتيب</button></div>}
      {solved && <Feedback ok>🎉 {st.success}</Feedback>}
      {!solved && checked && <Feedback ok={false}>❌ الترتيب غير صحيح بعد — البطاقات الخضراء في مكانها الصحيح، أعد ترتيب الحمراء 💪</Feedback>}
    </div>
  );
}

/* ======================= FILL BLANKS (tap a word → it drops into the blank) ======================= */
export function FillActivity({ st, onDone, onAttempt }: P<"fill">) {
  const blanks = useMemo(() => st.segments.flat().filter((x): x is { blank: number; answer: string } => typeof x !== "string"), [st]);
  const [words] = useState(() => shuffle(st.words, true));
  const [fill, setFill] = useState<(string | null)[]>(() => blanks.map(() => null));
  const [misses, setMisses] = useState<number[]>(() => blanks.map(() => 0));
  const [bad, setBad] = useState<{ w: string; i: number } | null>(null);
  const [dropped, setDropped] = useState<number | null>(null);
  const current = fill.findIndex((f) => !f);
  const solved = current < 0;
  const used = (w: string) => fill.includes(w);
  const per = st.points / blanks.length;

  const tap = (w: string) => {
    if (solved || used(w) || bad) return;
    const i = current;
    if (w === blanks[i].answer) {
      const next = [...fill]; next[i] = w;
      setFill(next); setDropped(i); sfx.correct();
      if (next.every(Boolean)) {
        const pts = Math.round(blanks.reduce((a, _, k) => a + (misses[k] === 0 ? per : misses[k] === 1 ? per / 2 : 0), 0));
        const firstTry = misses.filter((m) => m === 0).length;
        setTimeout(() => onDone(pts, firstTry, blanks.length), 1300);
      }
    } else {
      setBad({ w, i }); sfx.wrong(); onAttempt();
      setMisses((m) => m.map((x, k) => (k === i ? x + 1 : x)));
      setTimeout(() => setBad(null), 900);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3 rounded-2xl bg-r-mint p-4">
        <p className="text-lg font-black text-r-deep">✍️ {st.prompt}</p>
        <ListenBtn text={st.prompt} k={`st-${st.id}`} />
      </div>

      {/* sentences with blanks */}
      <div className="space-y-4 rounded-2xl border-2 border-emerald-100 bg-white p-5">
        {st.segments.map((line, li) => (
          <p key={li} className="text-lg font-bold leading-[3.4rem] text-slate-700 sm:text-xl">
            {line.map((seg, si) => {
              if (typeof seg === "string") return <span key={si}>{seg}</span>;
              const i = seg.blank;
              const isCur = i === current;
              const isBad = bad?.i === i;
              return (
                <span key={si} className="relative mx-1 inline-block align-middle">
                  {isCur && !isBad && <span className="absolute -top-6 left-1/2 -translate-x-1/2 animate-bounce text-lg">👇</span>}
                  <span className={`inline-flex min-w-28 items-center justify-center rounded-xl border-2 px-3 py-0.5 font-black transition ${fill[i] ? `border-solid border-emerald-500 bg-emerald-50 text-emerald-800 ${dropped === i ? "drop-in" : ""}` : isBad ? "drop-in animate-shake border-solid border-rose-400 bg-rose-50 text-rose-700" : isCur ? "border-dashed border-r-gold bg-r-gold/15 text-r-gold-dark ring-4 ring-r-gold/20" : "border-dashed border-slate-300 bg-slate-50 text-slate-300"}`}>
                    {fill[i] ?? (isBad ? bad!.w : "______")}
                    {fill[i] && <span className="mr-1 text-sm">✓</span>}
                  </span>
                </span>
              );
            })}
          </p>
        ))}
      </div>

      {/* word bank */}
      {!solved && (
        <>
          <p className="text-center font-black text-r-deep">👆 اضغط على الكلمة المناسبة للفراغ رقم {current + 1} من {blanks.length}</p>
          <div className="flex flex-wrap justify-center gap-3 rounded-2xl border-2 border-dashed border-r-gold/50 bg-r-sand p-4">
            {words.map((w) => {
              const u = used(w);
              const isBad = bad?.w === w;
              return (
                <button key={w} onClick={() => tap(w)} disabled={u || !!bad}
                  className={`rounded-2xl border-2 px-5 py-3 text-lg font-black shadow-sm transition ${u ? "invisible" : isBad ? "animate-shake border-rose-400 bg-rose-50 text-rose-600" : "cursor-pointer border-r-gold bg-white text-r-deep hover:-translate-y-1 hover:bg-r-gold/20 active:scale-95"}`}>
                  {w}
                </button>
              );
            })}
          </div>
        </>
      )}
      {bad && <Feedback ok={false}>❌ «{bad.w}» ليست الكلمة المناسبة لهذا الفراغ — جرّب كلمة أخرى 💪</Feedback>}
      {solved && <Feedback ok>🎉 ممتاز! أكملت جميع الفراغات بشكل صحيح.</Feedback>}
    </div>
  );
}

/* ======================= TRUE / FALSE ======================= */
export function TFActivity({ st, onDone, onAttempt }: P<"tf">) {
  const [ans, setAns] = useState<(boolean | null)[]>(() => st.statements.map(() => null));
  const [checked, setChecked] = useState(false);
  const per = st.points / st.statements.length;
  const correct = st.statements.filter((s, i) => ans[i] === s.a).length;
  const check = () => {
    if (ans.some((a) => a === null)) { sfx.wrong(); return alert("أجب عن جميع العبارات أولاً ✅❌"); }
    setChecked(true); onAttempt();
    correct === st.statements.length ? sfx.correct() : sfx.wrong();
  };
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 rounded-2xl bg-r-mint p-4">
        <p className="text-lg font-black text-r-deep">✅ {st.prompt}</p>
        <ListenBtn text={st.statements.map((s) => s.s).join(" . ")} k={`st-${st.id}`} />
      </div>
      {st.statements.map((s, i) => {
        const ok = checked && ans[i] === s.a;
        const bad = checked && ans[i] !== s.a;
        return (
          <div key={i} className={`flex flex-col gap-3 rounded-2xl border-2 p-4 sm:flex-row sm:items-center ${ok ? "border-emerald-400 bg-emerald-50" : bad ? "border-rose-300 bg-rose-50" : "border-emerald-100 bg-white"}`}>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-r-green font-black text-white">{i + 1}</span>
            <p className="flex-1 text-lg font-bold text-slate-700">{s.s}{bad && <span className="mr-2 text-sm font-black text-rose-600">(الصواب: {s.a ? "صح" : "خطأ"})</span>}</p>
            <div className="flex gap-2">
              {[true, false].map((v) => (
                <button key={String(v)} disabled={checked} onClick={() => { const b = [...ans]; b[i] = v; setAns(b); sfx.click(); }}
                  className={`cursor-pointer rounded-xl border-2 px-5 py-2 font-black transition ${ans[i] === v ? (v ? "border-emerald-500 bg-emerald-500 text-white" : "border-rose-500 bg-rose-500 text-white") : "border-slate-200 bg-white text-slate-600 hover:border-r-green"}`}>
                  {v ? "✔ صح" : "✖ خطأ"}
                </button>
              ))}
            </div>
          </div>
        );
      })}
      {!checked && <div className="text-center"><button className="btn-primary px-10" onClick={check}>✔️ تحقق من الإجابات</button></div>}
      {checked && (
        <>
          <Feedback ok={correct >= 3}>{correct === st.statements.length ? "🎉 رائع! جميع إجاباتك صحيحة" : `أجبت إجابة صحيحة عن ${correct} من ${st.statements.length} عبارات`} (+{Math.round(correct * per)} نقاط)</Feedback>
          <div className="text-center"><button className="btn-gold px-10" onClick={() => onDone(Math.round(correct * per), correct, st.statements.length)}>متابعة ←</button></div>
        </>
      )}
    </div>
  );
}

/* ======================= READ CONTENT ======================= */
function Box({ children, tone = "mint" }: { children: ReactNode; tone?: "mint" | "sand" | "white" }) {
  const t = tone === "sand" ? "border-r-gold/40 bg-r-sand" : tone === "white" ? "border-emerald-100 bg-white" : "border-emerald-100 bg-r-mint/60";
  return <div className={`rounded-2xl border-2 p-5 ${t}`}>{children}</div>;
}
const H = ({ children }: { children: ReactNode }) => <h3 className="mb-3 text-xl font-black text-r-deep">{children}</h3>;

export function ReadActivity({ st, onDone }: P<"read">) {
  let body: ReactNode = null;
  let tts = "";
  if (st.variant === "meaning") {
    tts = "معنى حج بيت الله الحرام: التوجه إلى مكة المكرمة في أشهر الحج لأداء المناسك تقرباً إلى الله.";
    body = (
      <>
        <Box tone="sand"><p className="text-center text-xl font-black leading-loose text-r-deep sm:text-2xl">🕋 التوجه إلى مكة المكرمة في أشهر الحج لأداء المناسك تقرباً إلى الله.</p></Box>
        <Box>
          <H>🔎 نفهم أركان التعريف الأربعة:</H>
          <div className="grid gap-3 sm:grid-cols-2">
            {[["📍", "إلى أين؟", "التوجه إلى مكة المكرمة."], ["🗓️", "متى؟", "في أشهر الحج."], ["🚶", "ماذا نفعل؟", "أداء المناسك (كالطواف والسعي والوقوف بعرفة)."], ["🤲", "لماذا؟", "تقرباً إلى الله تعالى."]].map(([i, q, a]) => (
              <div key={q} className="rounded-2xl border border-emerald-100 bg-white p-4"><p className="font-black text-r-green">{i} {q}</p><p className="mt-1 text-lg font-bold text-slate-700">{a}</p></div>
            ))}
          </div>
        </Box>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[["🕋", "مكة المكرمة"], ["🌙", "أشهر الحج"], ["🧎", "أداء المناسك"], ["🤲", "تقرباً إلى الله"]].map(([i, t], n) => (
            <div key={t} className="relative rounded-2xl border-2 border-r-gold/50 bg-white p-4 text-center shadow-sm">
              <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-r-gold text-sm font-black text-r-deep">{n + 1}</span>
              <div className="text-4xl">{i}</div><p className="mt-2 font-black text-r-deep">{t}</p>
            </div>
          ))}
        </div>
      </>
    );
  } else if (st.variant === "evidence") {
    tts = "الدليل على وجوب الحج: قال الله تعالى: ولله على الناس حج البيت من استطاع إليه سبيلا. فرض الله تعالى الحج على كل مسلم مستطيع مرة واحدة في العمر.";
    body = (
      <>
        <Box tone="sand">
          <p className="text-center font-black text-r-gold-dark">قال الله تعالى:</p>
          <p className="ayah my-3 text-center text-3xl font-bold leading-loose text-r-deep sm:text-4xl">﴿وَلِلَّهِ عَلَى النَّاسِ حِجُّ الْبَيْتِ مَنِ اسْتَطَاعَ إِلَيْهِ سَبِيلًا﴾</p>
          <p className="text-center text-sm font-black text-slate-500">سورة آل عمران، الآية 97</p>
        </Box>
        <Box><H>💡 معنى الآية:</H><p className="text-lg font-bold leading-loose text-slate-700">أي: من قدر على الوصول إلى بيت الله الحرام بصحته وماله وأمن طريقه.</p></Box>
        <Box tone="white"><p className="text-center text-lg font-black text-r-green">📌 فرض الله تعالى الحج على كل مسلم مستطيع مرة واحدة في العمر.</p></Box>
      </>
    );
  } else if (st.variant === "virtue") {
    tts = "فضل الحج: الحج المبرور جزاؤه دخول الجنة. قال رسول الله صلى الله عليه وسلم: والحج المبرور ليس له جزاء إلا الجنة.";
    body = (
      <>
        <Box tone="white"><p className="text-center text-xl font-black text-r-deep sm:text-2xl">🌟 الحج المبرور جزاؤه دخول الجنة.</p></Box>
        <Box tone="sand">
          <p className="text-center font-black text-r-gold-dark">قال رسول الله ﷺ:</p>
          <p className="ayah my-3 text-center text-3xl font-bold leading-loose text-r-deep">«والحج المبرور ليس له جزاء إلا الجنة»</p>
        </Box>
        <Box>
          <H>❓ ما معنى الحج المبرور؟</H>
          <ul className="space-y-3">
            {[["✅", "هو الحج المقبول الذي لا يخالطه إثم ولا معصية."], ["❤️", "أداء الحج بالإخلاص لله تعالى ومتابعة سنة النبي ﷺ."], ["🌴", "ثوابه العظيم: دخول الجنة بفضل الله ورحمته."]].map(([i, t]) => (
              <li key={t} className="flex items-start gap-3 rounded-xl bg-white p-3 text-lg font-bold text-slate-700"><span>{i}</span>{t}</li>
            ))}
          </ul>
        </Box>
      </>
    );
  } else {
    tts = "الحج عبادة يجب فيها الإخلاص لله تعالى، والمتابعة لسنة النبي صلى الله عليه وسلم. خذوا عني مناسككم. الحج فيه اجتماع المسلمين من كل مكان وتعارفهم وتعاونهم وتوادهم.";
    body = (
      <>
        <Box>
          <H>📋 شروط قبول عبادة الحج</H>
          <p className="text-lg font-bold leading-loose text-slate-700">الحج عبادة يجب فيها <b className="text-r-green">الإخلاص</b> لله تعالى، و<b className="text-r-green">المتابعة</b> لسنة النبي ﷺ.</p>
        </Box>
        <div className="grid gap-4 md:grid-cols-2">
          <Box tone="white"><H>❤️ الإخلاص</H><p className="text-lg font-bold leading-loose text-slate-700">أن يؤدي المسلم العبادة لوجه الله وحده لا رياء ولا سمعة.</p></Box>
          <Box tone="white"><H>👣 المتابعة</H><p className="text-lg font-bold leading-loose text-slate-700">أن يؤدي مناسك الحج كما أدّاها النبي ﷺ حين قال:</p><p className="ayah mt-2 text-center text-2xl font-bold text-r-deep">«خذوا عني مناسككم»</p></Box>
        </div>
        <div className="flex items-center gap-4 rounded-2xl border-2 border-r-gold/60 bg-gradient-to-l from-amber-100 to-r-sand p-5">
          <span className="ayah shrink-0 rounded-2xl border-2 border-r-gold bg-white px-4 py-2 text-2xl font-bold text-r-gold-dark">إضاءة</span>
          <p className="text-lg font-black leading-loose text-amber-900">🤝 الحج فيه اجتماع المسلمين من كل مكان وتعارفهم وتعاونهم وتوادهم.</p>
        </div>
      </>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><ListenBtn text={tts} k={`st-${st.id}`} /></div>
      {body}
      <div className="pt-2 text-center"><button className="btn-primary px-10 py-4" onClick={() => { sfx.correct(); onDone(st.points, 1, 1); }}>✅ قرأت وفهمت — أتمم المحطة</button></div>
    </div>
  );
}
