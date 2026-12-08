import { useState } from "react";
import KaabaArt from "../components/Kaaba";
import { nav, Modal } from "../components/common";
import { LESSON, STATIONS } from "../data";
import { useStore, actions, firstUndone, isFinished } from "../store";

const chips = [
  ["🕋", "معنى حج بيت الله الحرام"], ["📖", "دليل وجوب الحج"], ["❤️", "الإخلاص والمتابعة"],
  ["⭐", "فضل الحج المبرور"], ["🤝", "اجتماع المسلمين وتعارفهم"], ["🇸🇦", "برنامج خدمة ضيوف الرحمن ٢٠٣٠"],
];
const features = [
  ["🔍", "اكتشف", "بطاقات شرح مبسطة لمعنى الحج وآية آل عمران وحديث الحج المبرور"],
  ["🎮", "العب", "تركيب التعريف والآية، سحب وإفلات الكلمات، وصح أم خطأ"],
  ["🇸🇦", "رؤية ٢٠٣٠", "نشاط برنامج خدمة ضيوف الرحمن وجهود المملكة في خدمة الحرمين"],
  ["🏆", "احصل على الشهادة", "شهادة «بطل حج بيت الله الحرام» قابلة للطباعة والحفظ"],
];
const kindLabel = { mcq: "اختيار من متعدد", read: "شرح تعليمي", order: "ترتيب بالسحب والإفلات", fill: "إكمال الفراغات", tf: "صح أم خطأ" } as const;

export default function Home() {
  const currentId = useStore((s) => s.currentId);
  const students = useStore((s) => s.students);
  const cur = students.find((s) => s.id === currentId);
  const [preview, setPreview] = useState<number | null>(null);
  const pst = preview != null ? STATIONS[preview] : null;

  const openStation = (i: number) => {
    if (cur && (cur.results[STATIONS[i].id]?.done || i <= firstUndone(cur))) { actions.goTo(cur.id, i); nav("/journey"); }
    else setPreview(i);
  };

  return (
    <div className="space-y-8 fade-up">
      <section className="card relative overflow-hidden p-6 sm:p-10">
        <div className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full bg-r-gold/10" />
        <div className="pointer-events-none absolute -bottom-20 -right-16 h-64 w-64 rounded-full bg-r-green/10" />
        <div className="relative grid items-center gap-8 lg:grid-cols-2">
          <div className="space-y-5 text-center lg:text-right">
            <span className="inline-flex items-center gap-2 rounded-full bg-r-mint px-4 py-1.5 text-sm font-black text-r-deep">📘 الدرس {LESSON.lessonNo} • {LESSON.grade} • ص {LESSON.pages}</span>
            <h1 className="ayah text-5xl font-bold leading-tight text-r-deep sm:text-6xl lg:text-7xl">{LESSON.title}</h1>
            <p className="text-lg font-bold leading-loose text-slate-600 sm:text-xl">
              رحلة تعليمية تفاعلية من <span className="rounded-lg bg-r-gold/20 px-2 text-r-gold-dark">12 محطة</span>: اكتشف، العب، فكّر، وأجب… ثم احصل على شهادة <span className="font-black text-r-green">«{LESSON.hero}»</span>!
            </p>
            <div className="flex flex-wrap justify-center gap-2 lg:justify-start">
              {chips.map(([i, t]) => <span key={t} className="chip px-3 py-1.5 text-sm"><span className="text-lg">{i}</span> {t}</span>)}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2 lg:justify-start">
              <button type="button" className="btn-primary px-8 py-4 text-xl" onClick={() => nav("/student")}>🚀 دخول الطالب وبدء الرحلة</button>
              {cur && (
                <button type="button" className="btn-gold px-5 py-3 text-base" onClick={() => nav(isFinished(cur) ? "/certificate" : "/journey")}>
                  ▶️ متابعة رحلة {cur.name} ({isFinished(cur) ? "الشهادة" : `المحطة ${cur.current + 1}`})
                </button>
              )}
              <button type="button" className="btn-ghost px-5 py-3 text-base" onClick={() => nav("/play")}>📱 دخول المسابقة بالرمز</button>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-md">
            <KaabaArt className="animate-float h-auto w-full rounded-[2rem] shadow-xl shadow-emerald-900/10" />
            <div className="absolute -bottom-4 left-1/2 w-[92%] -translate-x-1/2 rounded-2xl border border-r-gold/50 bg-white/95 px-3 py-2 text-center shadow-lg">
              <p className="ayah text-lg font-bold text-r-deep sm:text-xl">﴿وَلِلَّهِ عَلَى النَّاسِ حِجُّ الْبَيْتِ مَنِ اسْتَطَاعَ إِلَيْهِ سَبِيلًا﴾</p>
            </div>
            <span className="absolute -right-2 -top-3 text-3xl">✨</span>
            <span className="absolute -left-2 top-10 text-2xl">⭐</span>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {features.map(([i, t, d]) => (
          <div key={t} className="card p-5 text-center transition hover:-translate-y-1">
            <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-r-mint text-3xl">{i}</div>
            <h3 className="text-lg font-black text-r-deep">{t}</h3>
            <p className="mt-1 text-sm font-bold leading-relaxed text-slate-500">{d}</p>
          </div>
        ))}
      </section>

      <section className="card p-6 sm:p-8">
        <h2 className="mb-6 text-center text-2xl font-black text-r-deep sm:text-3xl">🗺️ خريطة المحطات الاثنتي عشرة (ص ٣٧ – ٣٩)</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {STATIONS.map((s, i) => {
            const done = cur?.results[s.id]?.done;
            return (
              <button key={s.id} onClick={() => openStation(i)} className={`group relative cursor-pointer rounded-2xl border-2 p-4 text-center transition hover:-translate-y-1 hover:shadow-lg ${done ? "border-emerald-400 bg-emerald-50" : "border-emerald-100 bg-white hover:border-r-green"}`}>
                <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-r-green text-sm font-black text-white">{s.id}</span>
                {done && <span className="absolute left-2 top-2 text-lg">✅</span>}
                <div className="my-2 text-4xl transition group-hover:scale-110">{s.icon}</div>
                <p className="min-h-[2.75rem] text-sm font-black leading-snug text-r-deep">{s.title}</p>
                <span className="mt-2 inline-block rounded-full bg-r-gold/20 px-3 py-0.5 text-xs font-black text-r-gold-dark">{s.points} نقاط</span>
              </button>
            );
          })}
        </div>
      </section>

      <Modal open={pst != null} onClose={() => setPreview(null)} title={pst ? `${pst.icon} المحطة ${pst.id}: ${pst.title}` : ""}>
        {pst && (
          <div className="space-y-4 text-center">
            <div className="flex flex-wrap justify-center gap-2">
              <span className="chip">🎯 {kindLabel[pst.kind]}</span>
              <span className="chip">⭐ {pst.points} نقاط</span>
            </div>
            <p className="font-bold text-slate-600">{cur ? "أكمل المحطات السابقة أولاً لفتح هذه المحطة 🔒" : "سجّل دخولك كطالب لتبدأ الرحلة وتفتح المحطات بالترتيب."}</p>
            <button className="btn-primary" onClick={() => { setPreview(null); if (cur) actions.goTo(cur.id, Math.min(firstUndone(cur), STATIONS.length - 1)); nav(cur ? "/journey" : "/student"); }}>{cur ? `▶️ متابعة من المحطة ${firstUndone(cur) + 1}` : "🚀 دخول الطالب"}</button>
          </div>
        )}
      </Modal>
    </div>
  );
}
