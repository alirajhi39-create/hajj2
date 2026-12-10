import { useEffect, useRef } from "react";
import { printNode } from "../utils/printNode";
import { nav, Confetti, Logo, fmtTime } from "../components/common";
import { LESSON, STATIONS, TOTAL_POINTS } from "../data";
import { useStore, actions, totalPoints, doneCount, progressPct, sectionLabel, type Student, type Settings } from "../store";
import { sfx } from "../sound";

export function CertificateCard({ st, settings }: { st: Student; settings: Settings }) {
  const pts = totalPoints(st);
  const date = new Date(st.finishedAt ?? Date.now()).toLocaleDateString("ar-SA", { year: "numeric", month: "long", day: "numeric" });
  return (
    <div className="print-area relative mx-auto max-w-4xl rounded-[2rem] bg-gradient-to-br from-amber-300 via-yellow-100 to-amber-500 p-3 shadow-2xl" style={{ breakInside: "avoid" }}>
      <div className="relative rounded-[1.6rem] border-4 border-double border-r-gold-dark bg-[#fffaf0] px-6 py-8 text-center sm:px-12">
        {/* corner ornaments */}
        {["right-3 top-3", "left-3 top-3", "right-3 bottom-3", "left-3 bottom-3"].map((p) => (
          <span key={p} className={`absolute ${p} text-3xl text-r-gold`}>۞</span>
        ))}
        <div className="pointer-events-none absolute inset-4 rounded-2xl border-2 border-dashed border-r-gold/50" />
        <div className="relative">
          <div className="flex items-center justify-center gap-3">
            <Logo size="h-14 w-14 text-3xl" />
            <div className="text-right leading-tight">
              <p className="text-lg font-black text-r-deep">{settings.school}</p>
              <p className="text-xs font-bold text-slate-500">{settings.subject} • {settings.grade}</p>
            </div>
          </div>
          <h2 className="ayah mt-4 text-5xl font-bold text-r-gold-dark sm:text-6xl">شهادة تقدير</h2>
          <div className="mx-auto mt-2 h-1 w-40 rounded-full bg-gradient-to-l from-transparent via-r-gold to-transparent" />
          <p className="mt-5 text-lg font-bold text-slate-600">تشهد إدارة المدرسة بأن الطالب/ة:</p>
          <p className="ayah my-2 text-4xl font-bold text-r-deep sm:text-5xl">{st.name}</p>
          <p className="text-sm font-bold text-slate-500">{sectionLabel(st.section)}</p>
          <p className="mx-auto mt-3 max-w-2xl text-lg font-bold leading-loose text-slate-700">
            قد أتم بنجاح رحلة درس <b className="text-r-green">{LESSON.plainTitle}</b>، بمحطاتها الاثنتي عشرة، وحصل على الدرجة المستحقة <b className="text-r-gold-dark">{pts}</b> من {TOTAL_POINTS} نقطة.
          </p>
          <div className="mx-auto mt-4 inline-flex items-center gap-2 rounded-full bg-gradient-to-l from-r-green to-r-deep px-6 py-2 text-xl font-black text-white shadow-lg">🏆 {LESSON.hero}</div>
          <div className="mt-3 text-3xl tracking-widest">⭐⭐⭐⭐⭐</div>
          <div className="mt-6 grid grid-cols-3 items-end gap-4 text-sm font-bold text-slate-600">
            <div><p className="text-xs text-slate-400">تاريخ الإنجاز</p><p className="border-t-2 border-r-gold/40 pt-1 font-black text-r-deep">{date}</p></div>
            <div className="grid place-items-center">
              <div className="grid h-20 w-20 place-items-center rounded-full border-4 border-r-gold bg-gradient-to-br from-amber-200 to-amber-400 text-3xl shadow-inner">🏅</div>
            </div>
            <div>
              <p className="text-xs text-slate-400">معلم المادة</p>
              <p className="border-b-2 border-r-gold/40 pb-1 font-black text-r-deep">{settings.teacher}</p>
              <div className="mt-1 flex h-16 items-center justify-center">
                {settings.signature
                  ? <img src={settings.signature} alt="توقيع المعلم" className="max-h-16 max-w-[11rem] object-contain" style={{ mixBlendMode: "multiply" }} />
                  : <span className="text-slate-300">..................</span>}
              </div>
              <p className="text-xs text-slate-400">التوقيع</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Certificate() {
  const currentId = useStore((s) => s.currentId);
  const students = useStore((s) => s.students);
  const settings = useStore((s) => s.settings);
  const st = students.find((s) => s.id === currentId);
  useEffect(() => { if (!st) nav("/student"); else sfx.win(); }, []); // eslint-disable-line
  const certRef = useRef<HTMLDivElement>(null);
  if (!st) return null;
  const done = doneCount(st);
  const pts = totalPoints(st);
  const finished = done >= STATIONS.length;
  const elapsed = (st.finishedAt ?? Date.now()) - (st.startedAt ?? Date.now());

  return (
    <div className="space-y-8 fade-up">
      {finished && <Confetti count={80} />}
      <section className="card no-print relative overflow-hidden p-6 text-center sm:p-10">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-r-gold/10 to-transparent" />
        <div className="relative">
          <div className="text-6xl">🏆✨</div>
          <h1 className="mt-3 text-3xl font-black text-r-deep sm:text-4xl">{finished ? `مبارك يا ${st.name}! أتممت الرحلة 🎉` : `يا ${st.name}، تبقّت لك ${STATIONS.length - done} محطات`}</h1>
          <p className="mt-2 text-lg font-bold text-slate-600">{finished ? "أصبحت الآن بطلاً في حج بيت الله الحرام — فخورون بك جداً." : "أكمل جميع المحطات لتحصل على الشهادة."}</p>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[["⭐", "مجموع النقاط", `${pts} / ${TOTAL_POINTS}`], ["📈", "نسبة الإنجاز", `${progressPct(st)}%`], ["✅", "المحطات المنجزة", `${done} / ${STATIONS.length}`], ["⏱️", "الوقت المستغرق", fmtTime(elapsed)], ["🙋", "اسم الطالب", st.name]].map(([i, l, v]) => (
              <div key={l} className="rounded-2xl border-2 border-emerald-100 bg-white p-4">
                <div className="text-2xl">{i}</div><p className="text-xs font-bold text-slate-500">{l}</p><p className="mt-1 text-lg font-black text-r-deep">{v}</p>
              </div>
            ))}
          </div>
          {!finished && <button className="btn-primary mt-6" onClick={() => nav("/journey")}>▶️ أكمل الرحلة</button>}
        </div>
      </section>

      {finished && (
        <div className="card no-print flex flex-wrap items-center justify-between gap-3 border-2 border-r-gold/50 bg-r-sand p-5">
          <div className="flex items-center gap-3">
            <span className="text-4xl">📝</span>
            <div>
              <p className="text-lg font-black text-r-deep">التقويم الختامي</p>
              <p className="font-bold text-slate-600">{st.final ? `نتيجتك: ${st.final.score} من ${st.final.total}` : "لم تؤدِّ التقويم الختامي بعد — 5 أسئلة سريعة"}</p>
            </div>
          </div>
          <button className={st.final ? "btn-ghost" : "btn-gold"} onClick={() => nav("/final")}>{st.final ? "🔄 إعادة التقويم" : "✍️ ابدأ التقويم الختامي"}</button>
        </div>
      )}

      {finished && (
        <>
          <div ref={certRef}><CertificateCard st={st} settings={settings} /></div>
          <div className="no-print flex flex-wrap justify-center gap-3">
            <button className="btn-gold px-8" onClick={() => certRef.current && printNode(certRef.current, { landscape: true, title: `شهادة تقدير - ${st.name}` })}>🖨️ طباعة الشهادة / حفظ PDF</button>
            <button className="btn-primary px-8" onClick={() => { actions.newJourney(st.id); nav("/journey"); }}>🔄 رحلة جديدة</button>
            <button className="btn-ghost" onClick={() => { actions.logout(); nav("/"); }}>🏠 خروج</button>
          </div>
        </>
      )}

      <section className="card no-print p-5 sm:p-8">
        <h2 className="mb-4 text-xl font-black text-r-deep sm:text-2xl">📊 ملخص أدائك في المحطات الاثنتي عشرة</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {STATIONS.map((s) => {
            const r = st.results[s.id];
            return (
              <div key={s.id} className={`flex items-center gap-3 rounded-2xl border-2 p-3 ${r?.done ? "border-emerald-200 bg-emerald-50/60" : "border-slate-200 bg-slate-50"}`}>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-2xl">{s.icon}</span>
                <div className="flex-1">
                  <p className="text-sm font-black text-r-deep">{s.id}. {s.title}</p>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-white"><div className="h-full bg-r-green" style={{ width: `${((r?.points ?? 0) / s.points) * 100}%` }} /></div>
                </div>
                <span className="text-sm font-black text-r-gold-dark">{r?.points ?? 0}/{s.points}</span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
