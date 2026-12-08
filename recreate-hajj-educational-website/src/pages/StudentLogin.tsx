import { useState } from "react";
import { nav } from "../components/common";
import { useStore, actions, isFinished } from "../store";
import { sfx } from "../sound";

export default function StudentLogin() {
  const students = useStore((s) => s.students);
  const settings = useStore((s) => s.settings);
  const [section, setSection] = useState<"أ" | "ب">("أ");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const list = students.filter((s) => s.section === section && (!name.trim() || s.name.includes(name.trim())));

  const start = () => {
    if (name.trim().length < 2) { setErr("فضلاً اكتب اسمك (حرفان على الأقل) ✍️"); sfx.wrong(); return; }
    const id = actions.login(name, section);
    sfx.correct();
    const st = students.find((s) => s.id === id);
    nav(isFinished(st) ? "/certificate" : "/journey");
  };

  return (
    <div className="mx-auto max-w-2xl fade-up">
      <section className="card relative overflow-hidden p-6 text-center sm:p-10">
        <div className="pointer-events-none absolute -left-12 -top-12 h-40 w-40 rounded-full bg-r-gold/10" />
        <div className="mx-auto mb-3 grid h-20 w-20 place-items-center rounded-3xl bg-r-mint text-5xl">🧕🏻</div>
        <h1 className="text-2xl font-black text-r-deep sm:text-3xl">لوحة دخول الطالب — من بطلنا اليوم؟ 🌟</h1>
        <p className="mt-2 font-bold leading-relaxed text-slate-500">اختر فصلك واكتب اسمك (أو اختره من القائمة) لتبدأ الرحلة وتحفظ نتيجتك للمعلم.</p>

        <div className="mt-6 text-right">
          <label className="mb-2 block font-black text-r-deep">🏫 اختر الشعبة</label>
          <div className="grid grid-cols-2 gap-3">
            {(["أ", "ب"] as const).map((s) => (
              <button key={s} onClick={() => { setSection(s); sfx.click(); }} className={`cursor-pointer rounded-2xl border-2 px-4 py-4 text-lg font-black transition ${section === s ? "border-r-green bg-r-green text-white shadow-lg" : "border-emerald-200 bg-white text-r-deep hover:bg-r-mint"}`}>
                {s === "أ" ? settings.sectionA : settings.sectionB} {section === s && "✓"}
              </button>
            ))}
          </div>

          <label className="mb-2 mt-5 block font-black text-r-deep">✍️ اسم الطالب</label>
          <input className="input text-lg" value={name} onChange={(e) => { setName(e.target.value); setErr(""); }} onKeyDown={(e) => e.key === "Enter" && start()} placeholder="اكتب اسمك هنا..." />
          {err && <p className="animate-shake mt-2 font-bold text-rose-600">{err}</p>}

          {list.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-sm font-black text-slate-500">👥 الطلاب المسجلون في {section === "أ" ? settings.sectionA : settings.sectionB}:</p>
              <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                {list.map((s) => (
                  <button key={s.id} onClick={() => { setName(s.name); sfx.click(); }} className={`cursor-pointer rounded-full border-2 px-4 py-1.5 text-sm font-black transition ${name === s.name ? "border-r-gold bg-r-gold/20 text-r-gold-dark" : "border-emerald-100 bg-r-mint/60 text-r-deep hover:border-r-green"}`}>
                    🙋 {s.name}{isFinished(s) ? " 🏆" : s.startedAt ? ` • م${s.current + 1}` : ""}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button className="btn-primary px-10 py-4 text-xl" onClick={start}>🚀 هيا نبدأ الرحلة!</button>
          <button className="btn-ghost px-6 py-3" onClick={() => nav("/")}>→ رجوع</button>
        </div>
      </section>
    </div>
  );
}
