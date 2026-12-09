import { useEffect, useState } from "react";
import { nav, Confetti } from "../components/common";
import { STATIONS, TOTAL_POINTS } from "../data";
import { useStore, actions, totalPoints, progressPct, doneCount, firstUndone, type Student } from "../store";
import { MCQActivity, OrderActivity, FillActivity, TFActivity, ReadActivity } from "../components/activities";
import { sfx, stopSpeak } from "../sound";

export function ProgressBar({ st }: { st: Student }) {
  const idx = Math.min(st.current, STATIONS.length - 1);
  const pts = totalPoints(st);
  const pct = progressPct(st);
  return (
    <div className="card sticky top-[76px] z-30 p-4 no-print">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-black sm:text-base">
        <span className="text-r-deep">🙋 {st.name}</span>
        <span className="chip">📍 المحطة {idx + 1} من {STATIONS.length}</span>
        <span className="chip border-r-gold/60 text-r-gold-dark">⭐ {pts} / {TOTAL_POINTS} نقطة</span>
        <span className="chip">📈 {pct}%</span>
      </div>
      <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-gradient-to-l from-r-gold via-emerald-400 to-r-green transition-all duration-700" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-3 flex justify-between gap-1 overflow-x-auto pb-1">
        {STATIONS.map((s, i) => {
          const done = st.results[s.id]?.done;
          const isCur = i === idx && st.current < STATIONS.length;
          const unlocked = done || i <= firstUndone(st);
          return (
            <button key={s.id} title={`${s.id}. ${s.title}`} disabled={!unlocked} onClick={() => actions.goTo(st.id, i)}
              className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 text-base transition sm:h-10 sm:w-10 sm:text-lg ${isCur ? "scale-110 border-r-gold bg-r-gold/20 shadow-md" : done ? "cursor-pointer border-emerald-400 bg-emerald-50" : unlocked ? "cursor-pointer border-emerald-200 bg-white" : "border-slate-200 bg-slate-50 opacity-40 grayscale"}`}>
              {s.icon}
              {done && <span className="absolute -bottom-1 -left-1 grid h-4 w-4 place-items-center rounded-full bg-emerald-500 text-[10px] text-white">✓</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function Journey() {
  const currentId = useStore((s) => s.currentId);
  const students = useStore((s) => s.students);
  const st = students.find((s) => s.id === currentId);
  const [celebrate, setCelebrate] = useState<{ pts: number; id: number } | null>(null);
  useEffect(() => { setCelebrate(null); }, [st?.current]);

  useEffect(() => { if (!st) nav("/student"); }, [st]);
  useEffect(() => { stopSpeak(); window.scrollTo({ top: 0, behavior: "smooth" }); }, [st?.current]);
  if (!st) return null;
  if (st.current >= STATIONS.length) {
    return (
      <div className="space-y-6">
        <ProgressBar st={st} />
        <div className="card p-8 text-center">
          <div className="text-6xl">🏆</div>
          <h2 className="mt-3 text-2xl font-black text-r-deep">أتممت جميع المحطات!</h2>
          <button className="btn-gold mt-5" onClick={() => nav("/certificate")}>🎓 عرض الشهادة</button>
        </div>
      </div>
    );
  }
  const idx = st.current;
  const station = STATIONS[idx];
  const res = st.results[station.id];

  const onDone = (points: number, correct: number, total: number) => {
    stopSpeak();
    if (!res?.done) actions.completeStation(st.id, station.id, points, correct, total);
    sfx.win();
    setCelebrate({ pts: res?.done ? res.points : points, id: station.id });
  };
  const next = () => {
    setCelebrate(null);
    const fresh = students.find((x) => x.id === st.id);
    const allDone = doneCount(fresh) >= STATIONS.length;
    if (allDone && (idx === STATIONS.length - 1 || !fresh)) { nav(fresh?.final ? "/certificate" : "/final"); return; }
    if (allDone) { actions.goTo(st.id, idx + 1); return; }
    const nxt = idx + 1 < STATIONS.length && !fresh?.results[STATIONS[idx + 1].id]?.done ? idx + 1 : firstUndone(fresh!);
    actions.goTo(st.id, Math.min(nxt, STATIONS.length - 1));
  };
  const props = { onDone, onAttempt: () => actions.recordAttempt(st.id, station.id) };

  return (
    <div className="space-y-6 fade-up">
      <ProgressBar st={st} />
      <section key={station.id} className="card fade-up overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 bg-gradient-to-l from-r-green to-r-deep px-5 py-4 text-white sm:px-8">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/15 text-3xl">{station.icon}</span>
          <div className="flex-1">
            <p className="text-sm font-bold text-emerald-100">المحطة {station.id} من {STATIONS.length}</p>
            <h2 className="text-xl font-black sm:text-2xl">{station.title}</h2>
          </div>
          <span className="rounded-full bg-r-gold px-4 py-1.5 text-sm font-black text-r-deep">⭐ {station.points} نقاط</span>
        </div>
        <div className="p-5 sm:p-8">
          {res?.done && !celebrate && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-3 font-black text-emerald-800">
              <span>✅ أنجزت هذه المحطة وحصلت على {res.points} من {station.points} نقاط</span>
              <button className="btn-primary px-4 py-2 text-sm" onClick={next}>المحطة التالية ←</button>
            </div>
          )}
          {celebrate ? (
            <div className="animate-pop py-8 text-center">
              <Confetti count={35} />
              <div className="text-7xl">🎉</div>
              <h3 className="mt-3 text-3xl font-black text-r-deep">أحسنت يا {st.name}!</h3>
              <p className="mt-2 text-xl font-bold text-slate-600">أتممت المحطة {station.id} وحصلت على <span className="text-r-gold-dark">{celebrate.pts}</span> من {station.points} نقاط ⭐</p>
              <div className="mt-2 flex justify-center gap-1 text-3xl">{Array.from({ length: 3 }, (_, i) => <span key={i} className={i < Math.ceil((celebrate.pts / station.points) * 3) ? "" : "opacity-20 grayscale"}>⭐</span>)}</div>
              <button className="btn-gold mt-6 px-10 py-4 text-xl" onClick={next}>{idx === STATIONS.length - 1 ? "📝 التقويم الختامي ثم الشهادة" : "المحطة التالية ←"}</button>
            </div>
          ) : (
            <div key={`${station.id}-${st.attempts}`}>
              {station.kind === "mcq" && <MCQActivity st={station} {...props} />}
              {station.kind === "order" && <OrderActivity st={station} {...props} />}
              {station.kind === "fill" && <FillActivity st={station} {...props} />}
              {station.kind === "tf" && <TFActivity st={station} {...props} />}
              {station.kind === "read" && <ReadActivity st={station} {...props} />}
            </div>
          )}
        </div>
      </section>
      <div className="no-print flex flex-wrap justify-between gap-3">
        <button className="btn-ghost" disabled={idx === 0} onClick={() => actions.goTo(st.id, idx - 1)}>→ المحطة السابقة</button>
        <button className="btn-ghost" onClick={() => nav("/")}>🏠 الرئيسية</button>
        <button className="btn-ghost" disabled={!res?.done} onClick={next}>المحطة التالية ←</button>
      </div>
    </div>
  );
}
