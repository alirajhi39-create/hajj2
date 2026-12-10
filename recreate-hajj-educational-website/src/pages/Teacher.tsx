import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { nav, Modal, fmtTime, fmtDate } from "../components/common";
import { STATIONS, STRATEGIES, TOTAL_POINTS, LESSON, FINAL_QUIZ } from "../data";
import { PrintSheet, StatBox, th, td } from "../components/PrintSheet";
import { audioReady, shareAudio, keepAudioShared, onShareStatus, audioFileLimit, type AudioShareStatus } from "../store";
import { prepareSignature } from "../utils/image";
import { printNode } from "../utils/printNode";
import { allAttempts, attemptPoints, attemptDone, attemptCount, makeBackup, parseBackup, importBackup, type StationResult, type Backup } from "../store";
import { useStore, actions, totalPoints, doneCount, progressPct, isFinished, sectionLabel, getAudioMap, setAudio, type Student, type Settings } from "../store";
import { sfx, speak, previewAudio, stopSpeak } from "../sound";
import { useVoiceKey } from "../components/activities";
import { pull, TOPIC_PROGRESS, TOPIC_COMP, COUNTS, TIMES, getBackend } from "../sync";
import { CertificateCard } from "./Certificate";

type Sec = "all" | "أ" | "ب";

function Collapse({ title, children, defaultOpen = false }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="card overflow-hidden">
      <button className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 text-right text-lg font-black text-r-deep hover:bg-r-mint/40 sm:px-7" onClick={() => setOpen(!open)}>
        <span>{title}</span><span className={`transition ${open ? "rotate-180" : ""}`}>▼</span>
      </button>
      {open && <div className="border-t border-emerald-100 p-5 sm:p-7">{children}</div>}
    </section>
  );
}

function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const statusOf = (s: Student) => (isFinished(s) ? ["مكتمل 🏆", "bg-emerald-100 text-emerald-800"] : s.startedAt ? ["قيد التقدم ⏳", "bg-amber-100 text-amber-800"] : ["لم يبدأ", "bg-slate-100 text-slate-500"]);

/* ======================= LOGIN ======================= */
function TeacherLogin() {
  const settings = useStore((s) => s.settings);
  const [pw, setPw] = useState("");
  const [err, setErr] = useState(false);
  const go = () => { if (pw === settings.password) { actions.setTeacher(true); sfx.correct(); } else { setErr(true); sfx.wrong(); } };
  return (
    <div className="mx-auto max-w-md fade-up">
      <section className="card p-8 text-center">
        <div className="text-6xl">👨‍🏫</div>
        <h1 className="mt-2 text-2xl font-black text-r-deep">دخول المعلم</h1>
        <p className="mt-1 font-bold text-slate-500">أدخل الرمز السري للوصول إلى لوحة المعلم</p>
        <input type="password" className="input mt-5 text-center text-2xl tracking-widest" value={pw} onChange={(e) => { setPw(e.target.value); setErr(false); }} onKeyDown={(e) => e.key === "Enter" && go()} placeholder="••••" autoFocus />
        {err && <p className="animate-shake mt-2 font-bold text-rose-600">الرمز السري غير صحيح</p>}
        <div className="mt-5 flex justify-center gap-3"><button className="btn-gold px-10" onClick={go}>🔓 دخول</button><button className="btn-ghost" onClick={() => nav("/")}>→ رجوع</button></div>
      </section>
    </div>
  );
}

/* ======================= COMPETITION MODAL ======================= */
function CompetitionModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useStore((s) => s.settings);
  const [mode, setMode] = useState<"pvp" | "section">("pvp");
  const [section, setSection] = useState<"أ" | "ب">("أ");
  const [name, setName] = useState("مسابقة حج بيت الله الحرام");
  const [count, setCount] = useState(10);
  const [time, setTime] = useState(settings.quizTime);
  useEffect(() => { if (open) setTime(TIMES.reduce((b, t) => (Math.abs(t - settings.quizTime) < Math.abs(b - settings.quizTime) ? t : b), TIMES[0])); }, [open, settings.quizTime]);
  const create = () => {
    const c = actions.createCompetition({ name: name.trim() || "مسابقة", mode, section, count, time });
    sfx.win(); onClose(); nav(`/comp/${c.code}`);
  };
  const opt = (active: boolean) => `cursor-pointer rounded-2xl border-2 p-4 text-center font-black transition ${active ? "border-r-green bg-r-green text-white shadow-lg" : "border-emerald-200 bg-white text-r-deep hover:bg-r-mint"}`;
  return (
    <Modal open={open} onClose={onClose} title="🏆 تحديد نوع التحدي للمسابقة وإعداد المسابقة">
      <div className="space-y-5">
        <div>
          <p className="mb-2 font-black text-r-deep">نوع المشاركة</p>
          <div className="grid grid-cols-2 gap-3">
            <button className={opt(mode === "pvp")} onClick={() => setMode("pvp")}><div className="text-3xl">🤺</div>طالب ضد طالب</button>
            <button className={opt(mode === "section")} onClick={() => setMode("section")}><div className="text-3xl">👥</div>منافسة شعبة كاملة</button>
          </div>
        </div>
        <div>
          <p className="mb-2 font-black text-r-deep">الشعبة المخصصة للمسابقة</p>
          <div className="grid grid-cols-2 gap-3">
            {(["أ", "ب"] as const).map((s) => <button key={s} className={opt(section === s)} onClick={() => setSection(s)}>{s === "أ" ? settings.sectionA : settings.sectionB}</button>)}
          </div>
        </div>
        <div><label className="mb-2 block font-black text-r-deep">اسم المسابقة</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div>
          <label className="mb-2 block font-black text-r-deep">عدد أسئلة المسابقة</label>
          <select className="input" value={count} onChange={(e) => setCount(+e.target.value)}>{COUNTS.map((n) => <option key={n} value={n}>{n} أسئلة</option>)}</select>
        </div>
        <div>
          <label className="mb-2 flex justify-between font-black text-r-deep"><span>زمن كل سؤال</span><span className="text-r-gold-dark">{time} ثانية</span></label>
          <input type="range" min={0} max={TIMES.length - 1} step={1} value={Math.max(0, TIMES.indexOf(time))} onChange={(e) => setTime(TIMES[+e.target.value])} className="w-full accent-teal-700" />
        </div>
        <div className="flex flex-wrap gap-3 pt-2">
          <button className="btn-primary flex-1" onClick={create}>🔑 إنشاء الرمز وفتح شاشة المسابقة</button>
          <button className="btn-ghost" onClick={onClose}>إلغاء</button>
          <button className="btn-red" onClick={onClose}>✕ إغلاق</button>
        </div>
      </div>
    </Modal>
  );
}

/* ======================= DRAW MODAL ======================= */
function DrawModal({ open, onClose, students }: { open: boolean; onClose: () => void; students: Student[] }) {
  const [name, setName] = useState<string | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [used, setUsed] = useState<string[]>([]);
  const spin = () => {
    const pool = students.filter((s) => !used.includes(s.id));
    if (!pool.length) { setUsed([]); return; }
    setSpinning(true);
    let n = 0;
    const t = setInterval(() => {
      const p = pool[Math.floor(Math.random() * pool.length)];
      setName(p.name); sfx.click(); n++;
      if (n > 18) { clearInterval(t); setSpinning(false); setUsed((u) => [...u, p.id]); sfx.win(); }
    }, 90);
  };
  return (
    <Modal open={open} onClose={onClose} title="🎲 مسابقة بالقرعة — اختيار طالب عشوائياً">
      <div className="text-center">
        <div className={`mx-auto grid h-40 place-items-center rounded-3xl border-4 border-dashed border-r-gold bg-r-sand text-4xl font-black text-r-deep ${spinning ? "" : name ? "animate-pop" : ""}`}>{name ?? "🎲"}</div>
        <p className="mt-3 text-sm font-bold text-slate-500">تم اختيار {used.length} من {students.length} طالباً (لا يتكرر الطالب حتى يُختار الجميع)</p>
        <div className="mt-4 flex justify-center gap-3">
          <button className="btn-gold px-10" disabled={spinning || !students.length} onClick={spin}>🎲 اسحب القرعة</button>
          <button className="btn-ghost" onClick={() => { setUsed([]); setName(null); }}>↺ إعادة</button>
        </div>
      </div>
    </Modal>
  );
}

/* ======================= AUDIO ROW ======================= */
function AudioRow({ k, label }: { k: string; label: string }) {
  const [has, setHas] = useState(() => !!getAudioMap()[k]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { audioReady.then(() => setHas(!!getAudioMap()[k])); }, [k]);
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const playingKey = useVoiceKey();
  const save = (blob: Blob) => {
    const r = new FileReader();
    setBusy(true);
    r.onload = async () => {
      const limit = await audioFileLimit();
      if ((r.result as string).length > limit) { setBusy(false); alert(`حجم الملف كبير على قاعدة البيانات (الحد نحو ${Math.floor((limit * 0.74) / 1024 / 1024 * 10) / 10} ميجابايت للملف). اختر ملفاً أقصر أو بجودة أقل (MP3 أو M4A).`); return; }
      stopSpeak();
      const ok = await setAudio(k, r.result as string);
      setBusy(false);
      if (!ok) alert("تعذّر حفظ الملف في المتصفح. تأكد من عدم استخدام التصفح الخاص (Incognito) ثم حاول مرة أخرى.");
      setHas(ok || !!getAudioMap()[k]);
      if (ok) shareAudio(1500, k);
    };
    r.onerror = () => { setBusy(false); alert("تعذّرت قراءة الملف الصوتي."); };
    r.readAsDataURL(blob);
  };
  const record = async () => {
    if (rec) { rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => chunks.push(e.data);
      mr.onstop = () => { save(new Blob(chunks, { type: mr.mimeType })); stream.getTracks().forEach((t) => t.stop()); setRec(null); };
      mr.start(); setRec(mr);
    } catch { alert("تعذّر الوصول إلى الميكروفون. تأكد من منح الإذن للمتصفح."); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-100 bg-white p-3">
      <span className="flex-1 text-sm font-black text-r-deep">{label} {busy ? <span className="text-amber-600">⏳ جارٍ الحفظ...</span> : has && <span className="text-emerald-600">✓ مخصص</span>}</span>
      <input ref={fileRef} type="file" accept="audio/*" className="hidden" onChange={(e) => e.target.files?.[0] && save(e.target.files[0])} />
      <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => fileRef.current?.click()}>📁 رفع ملف</button>
      <button className={`${rec ? "btn-red animate-pulse" : "btn-ghost"} px-3 py-1.5 text-xs`} onClick={record}>{rec ? "⏹ إيقاف" : "🎙️ تسجيل"}</button>
      {has && <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => previewAudio(getAudioMap()[k], `preview:${k}`)}>{playingKey === `preview:${k}` ? "⏹" : "▶️"}</button>}
      {has && <button className="btn-ghost px-3 py-1.5 text-xs" onClick={async () => { stopSpeak(); await setAudio(k, null); setHas(false); shareAudio(1500, k); }}>🗑️</button>}
    </div>
  );
}

/* ======================= SETTINGS ======================= */
function SettingsPanel() {
  const settings = useStore((s) => s.settings);
  const [f, setF] = useState<Settings>(settings);
  const [saved, setSaved] = useState(false);
  useEffect(() => setF(settings), [settings]);
  const up = <K extends keyof Settings>(k: K, v: Settings[K]) => setF((x) => ({ ...x, [k]: v }));
  const Toggle = ({ k, label }: { k: "sfx" | "tts"; label: string }) => (
    <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-emerald-100 bg-white p-3 font-black text-r-deep">
      {label}
      <button type="button" onClick={() => up(k, !f[k])} className={`relative h-7 w-14 rounded-full transition ${f[k] ? "bg-r-green" : "bg-slate-300"}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${f[k] ? "right-1" : "right-8"}`} /></button>
    </label>
  );
  const field = (k: keyof Settings, label: string, type = "text") => (
    <div><label className="mb-1 block text-sm font-black text-r-deep">{label}</label><input type={type} className="input" value={String(f[k])} onChange={(e) => up(k, e.target.value as never)} /></div>
  );
  return (
    <div className="space-y-6">
      <div>
        <h4 className="mb-3 font-black text-r-green">🔊 إعدادات المؤثرات الصوتية والقراءة</h4>
        <div className="grid gap-3 md:grid-cols-2">
          <Toggle k="sfx" label="🎵 المؤثرات الصوتية" />
          <div className="flex items-center gap-2"><div className="flex-1"><Toggle k="tts" label="🗣️ القراءة الصوتية" /></div><button className="btn-ghost px-3 py-3 text-sm" onClick={() => speak("الدليل على وجوب الحج: قال الله تعالى: ولله على الناس حج البيت من استطاع إليه سبيلا")}>🔊 استماع</button></div>
          <div className="rounded-2xl border border-emerald-100 bg-white p-3"><label className="flex justify-between text-sm font-black text-r-deep"><span>مستوى الصوت</span><span>{Math.round(f.volume * 100)}%</span></label><input type="range" min={0} max={1} step={0.05} value={f.volume} onChange={(e) => up("volume", +e.target.value)} className="w-full accent-teal-700" /></div>
          <div className="rounded-2xl border border-emerald-100 bg-white p-3"><label className="flex justify-between text-sm font-black text-r-deep"><span>سرعة القراءة</span><span>{f.rate.toFixed(2)}×</span></label><input type="range" min={0.5} max={1.5} step={0.05} value={f.rate} onChange={(e) => up("rate", +e.target.value)} className="w-full accent-teal-700" /></div>
          <div className="rounded-2xl border border-emerald-100 bg-white p-3 md:col-span-2"><label className="flex justify-between text-sm font-black text-r-deep"><span>زمن سؤال المسابقة</span><span>{f.quizTime} ثانية</span></label><input type="range" min={5} max={60} step={5} value={f.quizTime} onChange={(e) => up("quizTime", +e.target.value)} className="w-full accent-teal-700" /></div>
        </div>
      </div>
      <div>
        <h4 className="mb-3 font-black text-r-green">🏫 بيانات المدرسة والشهادات والفصول والرمز السري</h4>
        <div className="grid gap-3 md:grid-cols-2">
          {field("school", "اسم المدرسة")}{field("grade", "الصف")}{field("subject", "المادة")}{field("teacher", "اسم المعلم (يظهر في الشهادة)")}
          {field("sectionA", "اسم الشعبة الأولى")}{field("sectionB", "اسم الشعبة الثانية")}{field("password", "الرمز السري للمعلم", "password")}
        </div>
        <SignatureUpload />
      </div>
      <div className="flex flex-wrap gap-3">
        <button className="btn-primary" onClick={() => { actions.saveSettings({ ...f, volume: +f.volume, rate: +f.rate, quizTime: +f.quizTime }); setSaved(true); sfx.correct(); setTimeout(() => setSaved(false), 2000); }}>💾 حفظ جميع الإعدادات</button>
        <button className="btn-ghost" onClick={() => sfx.test()}>🔔 تجربة الصوت</button>
        {saved && <span className="animate-pop self-center font-black text-emerald-700">✓ تم الحفظ</span>}
      </div>
    </div>
  );
}

/* ======================= BACKUP / RESTORE ======================= */
function BackupModal({ open, onClose, flash }: { open: boolean; onClose: () => void; flash: (m: string) => void }) {
  const students = useStore((s) => s.students);
  const [withAudio, setWithAudio] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ b: Backup; name: string } | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [optSettings, setOptSettings] = useState(true);
  const [optAudio, setOptAudio] = useState(true);
  const [err, setErr] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  const doExport = async () => {
    setBusy(true);
    const b = await makeBackup(withAudio);
    download(`نسخة-احتياطية-درس-الحج-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(b), "application/json");
    localStorage.setItem("hajj-last-backup", String(Date.now()));
    setBusy(false); flash("✓ تم حفظ النسخة الاحتياطية على جهازك");
  };
  const onFile = async (f?: File) => {
    if (!f) return;
    setErr(""); setPending(null);
    try { const b = parseBackup(await f.text()); setPending({ b, name: f.name }); setOptAudio(!!b.audio); setOptSettings(!!b.settings); }
    catch (e) { setErr(`⚠️ تعذّرت قراءة الملف: ${e instanceof Error ? e.message : "صيغة غير صحيحة"}`); }
    if (ref.current) ref.current.value = "";
  };
  const doImport = async () => {
    if (!pending) return;
    if (mode === "replace" && !confirm("سيتم استبدال جميع بيانات الطلاب الحالية ببيانات الملف. هل أنت متأكد؟")) return;
    setBusy(true);
    try {
      const r = await importBackup(pending.b, mode, { settings: optSettings, audio: optAudio });
      sfx.win(); flash(`✓ تم استيراد ${r.imported} طالب — الإجمالي الآن ${r.students}`);
      setPending(null); onClose();
    } catch { setErr("⚠️ حدث خطأ أثناء الاستيراد"); }
    setBusy(false);
  };
  const last = Number(localStorage.getItem("hajj-last-backup") || 0);
  const p = pending?.b;
  const attemptsIn = p ? p.students.reduce((a, x) => a + (x.history?.length ?? 0) + (x.startedAt ? 1 : 0), 0) : 0;
  const matches = p ? p.students.filter((x) => students.some((y) => y.id === x.id || (y.name.trim() === x.name.trim() && y.section === x.section))).length : 0;

  return (
    <Modal open={open} onClose={onClose} title="💾 النسخة الاحتياطية — تصدير واستيراد نتائج الطلاب" wide>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border-2 border-emerald-100 bg-r-mint/40 p-4">
          <h4 className="mb-1 text-lg font-black text-r-deep">📤 تصدير نسخة احتياطية</h4>
          <p className="mb-3 text-sm font-bold text-slate-600">يحفظ ملفاً على جهازك يحتوي: جميع الطلاب ({students.length}) بكل محاولاتهم ونتائج التقويم، وإعدادات المدرسة والتوقيع، والمسابقات.</p>
          <label className="mb-3 flex cursor-pointer items-center gap-2 text-sm font-black text-r-deep"><input type="checkbox" className="h-4 w-4 accent-teal-700" checked={withAudio} onChange={(e) => setWithAudio(e.target.checked)} />تضمين الأصوات المرفوعة ({Object.keys(getAudioMap()).length}) — يكبر حجم الملف</label>
          <button className="btn-primary w-full" disabled={busy} onClick={doExport}>{busy ? "⏳ جارٍ التجهيز..." : "📤 تنزيل النسخة الاحتياطية"}</button>
          <p className="mt-2 text-xs font-bold text-slate-500">آخر نسخة احتياطية: {last ? fmtDate(last) : "لم تُحفظ بعد"}</p>
        </div>

        <div className="rounded-2xl border-2 border-r-gold/50 bg-r-sand/60 p-4">
          <h4 className="mb-1 text-lg font-black text-r-deep">📥 استيراد / استرجاع</h4>
          <p className="mb-3 text-sm font-bold text-slate-600">اختر ملف نسخة احتياطية أو ملف «تصدير نتائج الطلاب» السابق (JSON).</p>
          <input ref={ref} type="file" accept=".json,application/json" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          <button className="btn-gold w-full" disabled={busy} onClick={() => ref.current?.click()}>📁 اختيار ملف</button>
          {err && <p className="animate-shake mt-2 text-sm font-black text-rose-600">{err}</p>}
        </div>
      </div>

      {p && (
        <div className="animate-pop mt-4 space-y-3 rounded-2xl border-2 border-emerald-200 bg-white p-4">
          <p className="font-black text-r-deep">📄 {pending!.name}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[["الطلاب في الملف", p.students.length], ["المحاولات", attemptsIn], ["موجودون حالياً", matches], ["تاريخ النسخة", p.exportedAt ? new Date(p.exportedAt).toLocaleDateString("ar-SA") : "—"]].map(([l, v]) => (
              <div key={String(l)} className="rounded-xl bg-r-mint p-2 text-center"><p className="text-xs font-bold text-slate-500">{l}</p><p className="font-black text-r-deep">{v}</p></div>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <button onClick={() => setMode("merge")} className={`cursor-pointer rounded-2xl border-2 p-3 text-right ${mode === "merge" ? "border-r-green bg-r-mint" : "border-slate-200"}`}>
              <p className="font-black text-r-deep">🔀 دمج مع البيانات الحالية (مستحسن)</p>
              <p className="text-xs font-bold text-slate-500">يضيف الطلاب الجدد، ويدمج محاولات الطلاب الموجودين دون حذف شيء.</p>
            </button>
            <button onClick={() => setMode("replace")} className={`cursor-pointer rounded-2xl border-2 p-3 text-right ${mode === "replace" ? "border-rose-400 bg-rose-50" : "border-slate-200"}`}>
              <p className="font-black text-rose-700">♻️ استبدال كامل</p>
              <p className="text-xs font-bold text-slate-500">يحذف بيانات الطلاب الحالية ويضع بيانات الملف مكانها.</p>
            </button>
          </div>
          <div className="flex flex-wrap gap-4 text-sm font-black text-r-deep">
            {p.settings && <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-teal-700" checked={optSettings} onChange={(e) => setOptSettings(e.target.checked)} />استرجاع بيانات المدرسة والتوقيع</label>}
            {p.audio && <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-teal-700" checked={optAudio} onChange={(e) => setOptAudio(e.target.checked)} />استرجاع الأصوات ({Object.keys(p.audio).length})</label>}
          </div>
          <div className="flex gap-2">
            <button className="btn-primary" disabled={busy} onClick={doImport}>{busy ? "⏳ جارٍ الاستيراد..." : "📥 استيراد الآن"}</button>
            <button className="btn-ghost" onClick={() => setPending(null)}>إلغاء</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ======================= AUDIO SHARE STATUS ======================= */
function AudioShareBar() {
  const [st, setSt] = useState<AudioShareStatus>({ state: "idle" });
  useEffect(() => onShareStatus(setSt), []);
  useEffect(() => { keepAudioShared(); const t = setInterval(keepAudioShared, 20 * 60 * 1000); return () => clearInterval(t); }, []);
  const mb = (n?: number) => (n ? `${(n / 1024 / 1024).toFixed(1)} م.ب` : "");
  const label =
    st.state === "uploading" ? `⏳ جارٍ إرسال الأصوات (${st.count ?? 0}) إلى أجهزة الطلاب...` :
    st.state === "unauthorized" ? "🔴 رفضت قاعدة البيانات الحفظ: كلمة مرور المعلم في الإعدادات لا تطابق TEACHER_PASSWORD على Vercel" :
    st.state === "ok" ? `🟢 ${st.backend === "neon" ? "الأصوات محفوظة في قاعدة بيانات Neon ومتاحة لأجهزة الطلاب" : "الأصوات متاحة لأجهزة الطلاب"} — آخر حفظ ${st.at ? new Date(st.at).toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" }) : ""} ${mb(st.size)}` :
    st.state === "toolarge" ? (st.backend === "neon" ? "🔴 أحد الملفات أكبر من حد قاعدة البيانات (~3 م.ب للملف) — اختر ملفاً أقصر" : `🔴 حجم الأصوات ${mb(st.size)} أكبر من الحد (14.5 م.ب) — احذف أو اختصر بعض الملفات`) :
    st.state === "error" ? "🔴 تعذّر الإرسال — تحقق من الإنترنت ثم اضغط «إرسال الآن»" : "⚪ لم تُرسل الأصوات بعد";
  return (
    <div className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-3 ${st.state === "ok" ? "border-emerald-200 bg-emerald-50" : st.state === "uploading" ? "border-amber-200 bg-amber-50" : st.state === "idle" ? "border-slate-200 bg-slate-50" : "border-rose-200 bg-rose-50"}`}>
      <div>
        <p className="text-sm font-black text-r-deep">{label}</p>
        <p className="text-xs font-bold text-slate-500">{st.backend === "neon" ? "تُحفظ الأصوات تلقائياً في قاعدة البيانات بعد كل رفع أو تسجيل أو حذف، وتصل لأجهزة الطلاب دائماً." : "تُرسل الأصوات تلقائياً بعد كل رفع أو تسجيل أو حذف، وتُحفظ على جهاز كل طالب بعد تحميلها. أبقِ لوحة المعلم مفتوحة أثناء الحصة ليُعاد إرسالها كل ساعتين ونصف."}</p>
      </div>
      <button className="btn-primary px-4 py-2 text-sm" disabled={st.state === "uploading"} onClick={() => { const ks = Object.keys(getAudioMap()); if (ks.length) ks.forEach((k) => shareAudio(0, k)); else shareAudio(0); }}>📤 إرسال الآن لأجهزة الطلاب</button>
    </div>
  );
}

/* ======================= SIGNATURE ======================= */
function SignatureUpload() {
  const settings = useStore((s) => s.settings);
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const onFile = async (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) { setMsg("⚠️ اختر ملف صورة (PNG أو JPG)"); return; }
    setBusy(true); setMsg("");
    try {
      const { full, small } = await prepareSignature(f);
      actions.saveSettings({ signature: full, signatureSmall: small || undefined });
      setMsg(small ? "✓ تم حفظ التوقيع وإرساله لأجهزة الطلاب" : "✓ تم حفظ التوقيع (يظهر في شهادات جهاز المعلم)");
      sfx.correct();
    } catch { setMsg("⚠️ تعذّرت قراءة الصورة"); }
    setBusy(false);
    if (ref.current) ref.current.value = "";
  };
  return (
    <div className="mt-4 rounded-2xl border-2 border-dashed border-r-gold/50 bg-r-sand/60 p-4">
      <p className="mb-1 font-black text-r-deep">✍️ صورة توقيع المعلم (تظهر على الشهادة)</p>
      <p className="mb-3 text-xs font-bold text-slate-500">صوّر توقيعك بقلم داكن على ورقة بيضاء. يتم قص الهوامش وتنظيف الخلفية تلقائياً.</p>
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid h-24 w-64 place-items-center overflow-hidden rounded-xl border-2 border-emerald-100 bg-[#fffaf0]">
          {settings.signature ? <img src={settings.signature} alt="توقيع المعلم" className="max-h-20 max-w-[15rem] object-contain" style={{ mixBlendMode: "multiply" }} /> : <span className="text-sm font-bold text-slate-400">لا يوجد توقيع</span>}
        </div>
        <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        <button className="btn-ghost px-4 py-2 text-sm" disabled={busy} onClick={() => ref.current?.click()}>{busy ? "⏳ جارٍ المعالجة..." : settings.signature ? "🔄 تغيير التوقيع" : "📁 رفع صورة التوقيع"}</button>
        {settings.signature && <button className="btn-ghost px-4 py-2 text-sm" onClick={() => { actions.saveSettings({ signature: undefined, signatureSmall: undefined }); setMsg("تم حذف التوقيع"); }}>🗑️ حذف</button>}
      </div>
      {msg && <p className="mt-2 text-sm font-black text-emerald-700">{msg}</p>}
    </div>
  );
}

/* ======================= STUDENT REPORT ======================= */
type AttemptRow = ReturnType<typeof allAttempts>[number];

function AttemptDetails({ a }: { a: AttemptRow }) {
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="bg-r-green text-white"><th className="p-2">المحطة</th><th className="p-2">النقاط</th><th className="p-2">الصحيحة</th><th className="p-2">المحاولات</th><th className="p-2">الحالة</th></tr></thead>
          <tbody>
            {STATIONS.map((s) => { const r = a.results[s.id]; return (
              <tr key={s.id} className="border-b border-emerald-50 text-center font-bold"><td className="p-2 text-right">{s.icon} {s.id}. {s.title}</td><td className="p-2">{r?.points ?? 0}/{s.points}</td><td className="p-2">{r ? `${r.correct}/${r.total}` : "—"}</td><td className="p-2">{r?.attempts ?? 0}</td><td className="p-2">{r?.done ? "✅" : "⏳"}</td></tr>
            ); })}
          </tbody>
        </table>
      </div>
      {a.final && (
        <div className="overflow-x-auto">
          <p className="mb-2 font-black text-r-deep">📝 التقويم الختامي: {a.final.score}/{a.final.total}</p>
          {a.final.answers?.length > 0 && (
            <table className="w-full text-sm">
              <tbody>{FINAL_QUIZ.map((q, qi) => { const ans = a.final!.answers?.[qi]; return (
                <tr key={qi} className="border-b border-emerald-50 font-bold"><td className="p-2">{qi + 1}. {q.q}</td><td className="p-2">{ans != null && ans >= 0 ? q.options[ans] : "—"}</td><td className="p-2 text-center">{ans === q.correct ? "✅" : ans != null && ans >= 0 ? "❌" : "—"}</td></tr>
              ); })}</tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

function EditAttemptModal({ st, a, onClose }: { st: Student; a: AttemptRow; onClose: () => void }) {
  const [rows, setRows] = useState(() => STATIONS.map((s) => ({ points: a.results[s.id]?.points ?? 0, done: !!a.results[s.id]?.done })));
  const [final, setFinal] = useState<number | "">(a.final ? a.final.score : "");
  const total = rows.reduce((x, r) => x + (Number(r.points) || 0), 0);
  const save = () => {
    const results: Record<number, StationResult> = {};
    STATIONS.forEach((s, i) => {
      const old = a.results[s.id];
      const pts = Math.max(0, Math.min(s.points, Math.round(Number(rows[i].points) || 0)));
      if (!old && !rows[i].done && pts === 0) return;
      results[s.id] = { points: pts, correct: old?.correct ?? 0, total: old?.total ?? 0, attempts: old?.attempts ?? 0, done: rows[i].done, at: old?.at ?? Date.now() };
    });
    const fin = final === "" ? undefined : { score: Number(final), total: FINAL_QUIZ.length, at: a.final?.at ?? Date.now(), answers: a.final?.answers ?? [] };
    actions.editAttempt(st.id, a.id, results, fin);
    sfx.correct(); onClose();
  };
  return (
    <Modal open onClose={onClose} title={`✏️ تعديل المحاولة ${a.n} — ${st.name}`} wide>
      <div className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-2">
          {STATIONS.map((s, i) => (
            <div key={s.id} className={`flex items-center gap-2 rounded-xl border-2 p-2 ${rows[i].done ? "border-emerald-200 bg-emerald-50/50" : "border-slate-100"}`}>
              <span className="flex-1 text-sm font-black text-r-deep">{s.icon} {s.id}. {s.title}</span>
              <input type="number" min={0} max={s.points} value={rows[i].points} onChange={(e) => setRows((r) => r.map((x, k) => (k === i ? { ...x, points: e.target.value === "" ? 0 : Math.max(0, Math.min(s.points, +e.target.value)) } : x)))} className="input w-20 px-2 py-1 text-center" />
              <span className="text-xs font-bold text-slate-400">/ {s.points}</span>
              <label className="flex cursor-pointer items-center gap-1 text-xs font-black text-emerald-700"><input type="checkbox" className="accent-teal-700" checked={rows[i].done} onChange={(e) => setRows((r) => r.map((x, k) => (k === i ? { ...x, done: e.target.checked } : x)))} />منجزة</label>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-emerald-100 bg-r-mint/40 p-3">
          <span className="font-black text-r-deep">📌 الحالة:</span>
          <span className={`rounded-full px-3 py-1 text-sm font-black ${rows.every((r) => r.done) ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{rows.every((r) => r.done) ? "مكتمل 🏆" : `قيد التقدم (${rows.filter((r) => r.done).length}/12)`}</span>
          <button className="btn-ghost px-3 py-1.5 text-sm" onClick={() => setRows((r) => r.map((x) => ({ ...x, done: true })))}>✅ تعيين الكل منجزة (مكتمل)</button>
          <button className="btn-ghost px-3 py-1.5 text-sm" onClick={() => setRows((r) => r.map((x, i) => (x.done ? x : { points: STATIONS[i].points, done: true })))}>⭐ إكمال غير المنجز بالدرجة الكاملة</button>
          <button className="btn-ghost px-3 py-1.5 text-sm" onClick={() => setRows((r) => r.map((x) => ({ ...x, done: false })))}>↩ قيد التقدم</button>
        </div>
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-r-sand p-3">
          <span className="font-black text-r-deep">📝 التقويم الختامي:</span>
          <select className="input w-48 py-2" value={final} onChange={(e) => setFinal(e.target.value === "" ? "" : +e.target.value)}>
            <option value="">لم يؤدِّه</option>
            {Array.from({ length: FINAL_QUIZ.length + 1 }, (_, n) => <option key={n} value={n}>{n} / {FINAL_QUIZ.length}</option>)}
          </select>
          <span className="mr-auto font-black text-r-gold-dark">المجموع: {total} / {TOTAL_POINTS}</span>
        </div>
        <div className="flex gap-2">
          <button className="btn-primary" onClick={save}>💾 حفظ التعديل</button>
          <button className="btn-ghost" onClick={onClose}>إلغاء</button>
          <button className="btn-ghost mr-auto" onClick={() => { setRows(STATIONS.map((s) => ({ points: s.points, done: true }))); }}>⭐ الدرجة الكاملة</button>
        </div>
        {a.isCurrent && !isFinished(st) && <p className="text-xs font-bold text-amber-700">ملاحظة: هذه المحاولة ما زالت جارية؛ إذا أكمل الطالب المحطات بعد التعديل فستُحدَّث نتائجه من جهازه.</p>}
      </div>
    </Modal>
  );
}

function StudentReport({ st, editable = false }: { st: Student; editable?: boolean }) {
  const attempts = allAttempts(st);
  const [sel, setSel] = useState<string | null>(attempts.length ? attempts[attempts.length - 1].id : null);
  const [editing, setEditing] = useState<AttemptRow | null>(null);
  const cur = attempts.find((a) => a.id === sel) ?? attempts[attempts.length - 1];
  const best = attempts.reduce<AttemptRow | null>((b, a) => (!b || attemptPoints(a) > attemptPoints(b) ? a : b), null);
  const [finalPick, setFinalPick] = useState<string>(st.final ? String(st.final.score) : "");
  useEffect(() => setFinalPick(st.final ? String(st.final.score) : ""), [st.final?.score]); // eslint-disable-line
  const editCurrent = () => { const a = actions.ensureAttempt(st.id); setSel(a.id); setEditing(a); };
  return (
    <div className="space-y-4">
      {editable && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border-2 border-r-gold/40 bg-r-sand/60 p-3">
          <button className="btn-primary px-4 py-2 text-sm" onClick={editCurrent}>📈 تعديل التقدم</button>
          {!isFinished(st) ? (
            <>
              <button className="btn-ghost px-3 py-2 text-sm" onClick={() => { if (confirm(`تعيين حالة ${st.name} إلى «مكتمل» مع إبقاء النقاط الحالية؟`)) { actions.markComplete(st.id, false); sfx.correct(); } }}>✅ تعيين مكتمل (بالنقاط الحالية)</button>
              <button className="btn-ghost px-3 py-2 text-sm" onClick={() => { if (confirm(`تعيين حالة ${st.name} إلى «مكتمل» ومنح الدرجة الكاملة للمحطات غير المنجزة؟`)) { actions.markComplete(st.id, true); sfx.correct(); } }}>⭐ تعيين مكتمل (بالدرجة الكاملة)</button>
            </>
          ) : <span className="rounded-full bg-emerald-100 px-3 py-1.5 text-sm font-black text-emerald-800">الحالة: مكتمل 🏆</span>}
          <span className="mr-auto flex items-center gap-2">
            <span className="text-sm font-black text-r-deep">📝 التقويم الختامي:</span>
            <select className="input w-32 py-1.5" value={finalPick} onChange={(e) => setFinalPick(e.target.value)}>
              <option value="">لم يؤدِّه</option>
              {Array.from({ length: FINAL_QUIZ.length + 1 }, (_, n) => <option key={n} value={n}>{n} / {FINAL_QUIZ.length}</option>)}
            </select>
            <button className="btn-gold px-3 py-1.5 text-sm" onClick={() => { actions.setFinal(st.id, finalPick === "" ? null : Number(finalPick)); sfx.correct(); }}>{st.final ? "حفظ" : "➕ إضافة"}</button>
          </span>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[["الشعبة", sectionLabel(st.section)], ["عدد المحاولات", String(attempts.length)], ["أفضل نتيجة", best ? `${attemptPoints(best)} / ${TOTAL_POINTS}` : "—"], ["المحاولة الحالية", `${totalPoints(st)} / ${TOTAL_POINTS}`], ["التقويم الختامي", st.final ? `${st.final.score} / ${st.final.total}` : "—"]].map(([l, v]) => (
          <div key={l} className="rounded-2xl bg-r-mint p-3 text-center"><p className="text-xs font-bold text-slate-500">{l}</p><p className="font-black text-r-deep">{v}</p></div>
        ))}
      </div>

      <div>
        <p className="mb-2 font-black text-r-deep">🔁 جميع المحاولات</p>
        {!attempts.length && <p className="rounded-xl bg-slate-50 p-4 text-center font-bold text-slate-400">لم يبدأ الطالب أي محاولة بعد</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            {attempts.length > 0 && <thead><tr className="bg-r-green text-white">{["#", "التاريخ", "النقاط", "المحطات", "التقويم", "المدة", "الحالة", ...(editable ? ["الإجراءات"] : [])].map((h) => <th key={h} className="p-2">{h}</th>)}</tr></thead>}
            <tbody>
              {[...attempts].reverse().map((a) => {
                const pts = attemptPoints(a); const dn = attemptDone(a);
                return (
                  <tr key={a.id} onClick={() => setSel(a.id)} className={`cursor-pointer border-b border-emerald-50 text-center font-bold ${cur?.id === a.id ? "bg-r-gold/15" : "hover:bg-r-mint/40"}`}>
                    <td className="p-2">{a.n}{best?.id === a.id && attempts.length > 1 && " 🏅"}</td>
                    <td className="p-2 text-xs">{fmtDate(a.startedAt)}</td>
                    <td className="p-2 text-r-gold-dark">{pts}/{TOTAL_POINTS}</td>
                    <td className="p-2">{dn}/12</td>
                    <td className="p-2">{a.final ? `${a.final.score}/${a.final.total}` : "—"}</td>
                    <td className="p-2 text-xs">{a.startedAt && (a.finishedAt || a.isCurrent) ? fmtTime((a.finishedAt ?? st.lastActivity ?? 0) - a.startedAt) : "—"}</td>
                    <td className="p-2"><span className={`rounded-full px-2 py-0.5 text-xs ${a.isCurrent ? "bg-sky-100 text-sky-800" : dn >= 12 ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"}`}>{a.isCurrent ? "الحالية" : dn >= 12 ? "مكتملة" : "غير مكتملة"}{a.editedAt ? " ✎" : ""}</span></td>
                    {editable && (
                      <td className="p-2" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-center gap-1">
                          <button title="عرض" className="cursor-pointer rounded-lg bg-r-mint px-2 py-1 hover:bg-emerald-200" onClick={() => setSel(a.id)}>👁️</button>
                          <button title="تعديل" className="cursor-pointer rounded-lg bg-amber-50 px-2 py-1 hover:bg-amber-100" onClick={() => setEditing(a)}>✏️</button>
                          <button title="حذف" className="cursor-pointer rounded-lg bg-rose-50 px-2 py-1 hover:bg-rose-200" onClick={() => { if (confirm(`حذف المحاولة ${a.n} للطالب ${st.name}؟${a.isCurrent ? "\n(ستصبح المحاولة السابقة هي الحالية)" : ""}`)) { actions.deleteAttempt(st.id, a.id); setSel(null); } }}>🗑️</button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {cur && (
        <div className="rounded-2xl border-2 border-emerald-100 p-3">
          <p className="mb-2 font-black text-r-deep">📋 تفاصيل المحاولة {cur.n} {cur.isCurrent && "(الحالية)"}</p>
          <AttemptDetails a={cur} />
        </div>
      )}
      {editing && <EditAttemptModal st={st} a={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

/* ======================= PRINT: CERTIFICATES ======================= */
function PrintOverlay({ students, settings, onClose }: { students: Student[]; settings: Settings; onClose: () => void }) {
  const list = students.filter(isFinished);
  const ref = useRef<HTMLDivElement>(null);
  return createPortal(
    <div className="print-overlay fixed inset-0 z-[100] overflow-y-auto bg-white p-4" dir="rtl">
      <div className="no-print sticky top-0 z-10 mb-4 flex flex-wrap gap-3 rounded-2xl bg-r-mint p-3">
        <button className="btn-gold" disabled={!list.length} onClick={() => ref.current && printNode(ref.current, { landscape: true, title: "شهادات التقدير" })}>🖨️ طباعة / حفظ PDF</button>
        <button className="btn-ghost" onClick={onClose}>✕ إغلاق</button>
        <span className="self-center font-bold text-r-deep">{list.length} شهادة للطلاب المكتملين</span>
      </div>
      {list.length ? <div ref={ref}>{list.map((s) => <div key={s.id} className="mb-8" style={{ pageBreakAfter: "always" }}><CertificateCard st={s} settings={settings} /></div>)}</div>
        : <p className="p-10 text-center text-xl font-black text-slate-500">لا يوجد طلاب أتموا الرحلة بعد.</p>}
    </div>,
    document.body,
  );
}

/* ======================= PRINT: STUDENTS PROGRESS REPORT ======================= */
const level = (pct: number) => (pct >= 90 ? "ممتاز" : pct >= 75 ? "جيد جداً" : pct >= 60 ? "جيد" : pct > 0 ? "يحتاج متابعة" : "—");
function ProgressReport({ students, scope, onClose }: { students: Student[]; scope: string; onClose: () => void }) {
  const started = students.filter((s) => s.startedAt);
  const done = students.filter(isFinished);
  const withFinal = students.filter((s) => s.final);
  const avgPts = started.length ? Math.round(started.reduce((a, s) => a + totalPoints(s), 0) / started.length) : 0;
  const avgFinal = withFinal.length ? (withFinal.reduce((a, s) => a + s.final!.score / s.final!.total, 0) / withFinal.length) * 100 : 0;
  const sorted = [...students].sort((a, b) => totalPoints(b) - totalPoints(a));
  return (
    <PrintSheet title="تقرير تقدم الطلاب" subtitle={`${scope} • عدد الطلاب: ${students.length}`} onClose={onClose} landscape>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        <StatBox label="عدد الطلاب" value={students.length} />
        <StatBox label="بدؤوا الرحلة" value={started.length} />
        <StatBox label="أتموا الرحلة" value={done.length} />
        <StatBox label="متوسط النقاط" value={`${avgPts}/${TOTAL_POINTS}`} />
        <StatBox label="أدّوا التقويم الختامي" value={withFinal.length} />
        <StatBox label="متوسط التقويم الختامي" value={`${Math.round(avgFinal)}%`} />
      </div>
      <h2 className="mb-2 mt-6 text-lg font-black text-r-deep">أولاً: نتائج الطلاب</h2>
      <table className="w-full border-collapse text-xs">
        <thead><tr>{["#", "الاسم", "الشعبة", "النقاط", "النسبة", "المحطات", "التقويم الختامي", "التقدير", "الحالة", "الوقت", ...STATIONS.map((s) => `م${s.id}`)].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody>{sorted.map((s, i) => { const pct = Math.round((totalPoints(s) / TOTAL_POINTS) * 100); return (
          <tr key={s.id} className="font-bold even:bg-r-mint/30">
            <td className={td}>{i + 1}</td><td className={`${td} text-right`}>{s.name}</td><td className={td}>{sectionLabel(s.section)}</td>
            <td className={td}>{totalPoints(s)}</td><td className={td}>{pct}%</td><td className={td}>{doneCount(s)}/12</td>
            <td className={td}>{s.final ? `${s.final.score}/${s.final.total}` : "—"}</td><td className={td}>{level(pct)}</td>
            <td className={td}>{statusOf(s)[0]}</td><td className={td}>{s.startedAt ? fmtTime((s.finishedAt ?? s.lastActivity ?? 0) - s.startedAt) : "—"}</td>
            {STATIONS.map((st) => <td key={st.id} className={td}>{s.results[st.id]?.done ? s.results[st.id].points : "-"}</td>)}
          </tr>
        ); })}
        {!sorted.length && <tr><td colSpan={22} className={td}>لا يوجد طلاب</td></tr>}</tbody>
      </table>
      <h2 className="mb-2 mt-6 text-lg font-black text-r-deep">ثانياً: تحليل أداء المحطات</h2>
      <table className="w-full border-collapse text-xs" style={{ breakInside: "avoid" }}>
        <thead><tr>{["المحطة", "النقاط", "أنجزها", "نسبة الإنجاز", "متوسط النقاط", "المحاولات"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody>{STATIONS.map((st) => {
          const d = started.filter((s) => s.results[st.id]?.done);
          const avg = d.length ? (d.reduce((a, s) => a + s.results[st.id].points, 0) / d.length).toFixed(1) : "—";
          const at = students.reduce((a, s) => a + (s.results[st.id]?.attempts ?? 0), 0);
          return <tr key={st.id} className="font-bold even:bg-r-mint/30"><td className={`${td} text-right`}>{st.icon} {st.id}. {st.title}</td><td className={td}>{st.points}</td><td className={td}>{d.length}</td><td className={td}>{started.length ? Math.round((d.length / started.length) * 100) : 0}%</td><td className={td}>{avg}</td><td className={td}>{at}</td></tr>;
        })}</tbody>
      </table>
      <h2 className="mb-2 mt-6 text-lg font-black text-r-deep">ثالثاً: تحليل التقويم الختامي</h2>
      <table className="w-full border-collapse text-xs" style={{ breakInside: "avoid" }}>
        <thead><tr>{["السؤال", "أجاب", "إجابات صحيحة", "نسبة الصواب"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody>{FINAL_QUIZ.map((q, qi) => {
          const ok = withFinal.filter((s) => s.final!.answers?.[qi] === q.correct).length;
          return <tr key={qi} className="font-bold even:bg-r-mint/30"><td className={`${td} text-right`}>{qi + 1}. {q.q}</td><td className={td}>{withFinal.length}</td><td className={td}>{ok}</td><td className={td}>{withFinal.length ? Math.round((ok / withFinal.length) * 100) : 0}%</td></tr>;
        })}</tbody>
      </table>
    </PrintSheet>
  );
}

/* ======================= PRINT: SINGLE STUDENT ======================= */
function StudentPrint({ st, onClose }: { st: Student; onClose: () => void }) {
  return (
    <PrintSheet title={`تقرير الطالب: ${st.name}`} subtitle={sectionLabel(st.section)} onClose={onClose}>
      <StudentReport st={st} />
    </PrintSheet>
  );
}

/* ======================= DASHBOARD ======================= */
export default function Teacher() {
  const authed = useStore((s) => s.teacherAuthed);
  if (!authed) return <TeacherLogin />;
  return <Dashboard />;
}

function Dashboard() {
  const students = useStore((s) => s.students);
  const settings = useStore((s) => s.settings);
  const comps = useStore((s) => s.competitions);
  const sync = useStore((s) => s.sync);
  const lastSync = useStore((s) => s.lastSync);
  const [pulling, setPulling] = useState(false);
  const refresh = async () => {
    setPulling(true);
    try {
      const ms = await pull([TOPIC_PROGRESS, TOPIC_COMP]);
      ms.forEach(actions.handleRemote);
      flash(`✓ تم تحديث البيانات من جميع الأجهزة (${ms.length} تحديث)`);
    } catch { flash("⚠️ تعذّر الاتصال بالخادم — تحقق من الإنترنت"); }
    setPulling(false);
  };
  const [sec, setSec] = useState<Sec>("all");
  const [q, setQ] = useState("");
  const [newName, setNewName] = useState("");
  const [newSec, setNewSec] = useState<"أ" | "ب">("أ");
  const [compOpen, setCompOpen] = useState(false);
  const [drawOpen, setDrawOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [report, setReport] = useState<Student | null>(null);
  const [edit, setEdit] = useState<{ id: string; name: string; section: "أ" | "ب" } | null>(null);
  const [print, setPrint] = useState<"certs" | "results" | null>(null);
  const [printStudent, setPrintStudent] = useState<Student | null>(null);
  const [toast, setToast] = useState("");
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2200); };

  const filtered = students.filter((s) => sec === "all" || s.section === sec);
  const shown = filtered.filter((s) => !q.trim() || s.name.includes(q.trim()));
  const started = filtered.filter((s) => s.startedAt);
  const attempts = filtered.reduce((a, s) => a + Object.values(s.results).reduce((b, r) => b + r.attempts, 0), 0);
  const correct = filtered.reduce((a, s) => a + Object.values(s.results).reduce((b, r) => b + r.correct, 0), 0);
  const completed = filtered.filter(isFinished);
  const avgTime = completed.length ? completed.reduce((a, s) => a + ((s.finishedAt ?? 0) - (s.startedAt ?? 0)), 0) / completed.length : 0;
  const avgPct = started.length ? Math.round(started.reduce((a, s) => a + (totalPoints(s) / TOTAL_POINTS) * 100, 0) / started.length) : 0;

  const exportCSV = () => {
    const head = ["#", "الاسم", "الشعبة", "المحاولات", "النقاط", "من", "التقدم %", "الحالة", "آخر نشاط", "التقويم الختامي", ...STATIONS.map((s) => `المحطة ${s.id}`)];
    const rows = filtered.map((s, i) => [i + 1, s.name, sectionLabel(s.section), attemptCount(s), totalPoints(s), TOTAL_POINTS, progressPct(s), statusOf(s)[0], fmtDate(s.lastActivity), s.final ? `${s.final.score}/${s.final.total}` : "", ...STATIONS.map((st) => s.results[st.id]?.points ?? "")]);
    const csv = "\uFEFF" + [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    download(`نتائج-درس-الحج-${Date.now()}.csv`, csv, "text/csv;charset=utf-8");
    flash("✓ تم تصدير ملف Excel (CSV)");
  };
  const [backupOpen, setBackupOpen] = useState(false);
  const exportJSON = async () => {
    const b = await makeBackup(false);
    download(`نسخة-احتياطية-نتائج-الطلاب-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(b), "application/json");
    flash("✓ تم تصدير نتائج الطلاب (يمكن استيرادها لاحقاً)");
  };
  const addStudent = () => {
    if (newName.trim().length < 2) return flash("اكتب اسم الطالب");
    actions.addStudent(newName.trim(), newSec); setNewName(""); flash("✓ تمت إضافة الطالب");
  };

  const tb = "btn-ghost px-3 py-2 text-xs sm:text-sm";
  return (
    <div className="space-y-6 fade-up">
      {toast && <div className="animate-pop fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-2xl bg-r-deep px-6 py-3 font-black text-white shadow-xl">{toast}</div>}
      <section className="card p-5 sm:p-7">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <span className="text-4xl">👨‍🏫</span>
          <div><h1 className="text-2xl font-black text-r-deep sm:text-3xl">لوحة المعلم — متابعة الطلاب والخيارات</h1><p className="font-bold text-slate-500">{settings.teacher} • {settings.school} • {LESSON.plainTitle}</p></div>
          <span title={lastSync ? `آخر اتصال: ${fmtDate(lastSync)}` : ""} className={`mr-auto rounded-full px-3 py-1.5 text-xs font-black ${sync === "live" ? "bg-emerald-100 text-emerald-800" : sync === "error" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800"}`}>{sync === "live" ? (getBackend() === "neon" ? "🟢 متصل بقاعدة بيانات Neon — حفظ تلقائي" : "🟢 مزامنة مباشرة مع أجهزة الطلاب") : sync === "error" ? "🔴 غير متصل" : "🟡 جارٍ الاتصال..."}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={tb} onClick={() => { actions.publishRoster(); flash("✓ تم حفظ الطلاب ونشر القائمة لأجهزة الطلاب"); }}>💾 حفظ الطلاب</button>
          <button className={tb} disabled={pulling} onClick={refresh}>{pulling ? "⏳ جارٍ التحديث..." : "🔄 تحديث"}</button>
          <button className="btn-gold px-3 py-2 text-xs sm:text-sm" onClick={() => setCompOpen(true)}>🏆 مسابقة للمجموعتين (للسحب)</button>
          <button className={tb} onClick={() => setDrawOpen(true)}>🎲 مسابقة بالقرعة</button>
          <button className={tb} onClick={() => setPrint("certs")}>🎓 تقرير الشهادة PDF</button>
          <button className={tb} onClick={() => setPrint("results")}>📈 تقرير تقدم الطلاب PDF</button>
          <button className={tb} onClick={exportJSON}>📤 تصدير نتائج الطلاب</button>
          <button className={tb} onClick={() => setBackupOpen(true)}>💾 نسخة احتياطية / استيراد</button>
          <button className={tb} onClick={() => setPlanOpen(true)}>📋 خطة الدرس والحلول</button>
          <button className={tb} onClick={exportCSV}>📊 تصدير Excel (CSV)</button>
          <button className="btn-red px-3 py-2 text-xs sm:text-sm" onClick={() => { actions.setTeacher(false); nav("/"); }}>🚪 خروج</button>
        </div>
      </section>

      <section className="card flex flex-wrap items-end gap-3 p-5">
        <div className="flex flex-wrap gap-2">
          {([["all", "الكل"], ["أ", settings.sectionA], ["ب", settings.sectionB]] as [Sec, string][]).map(([k, l]) => (
            <button key={k} onClick={() => setSec(k)} className={`cursor-pointer rounded-full px-5 py-2 font-black transition ${sec === k ? "bg-r-green text-white shadow" : "bg-r-mint text-r-deep hover:bg-emerald-100"}`}>{l} <span className="opacity-70">({k === "all" ? students.length : students.filter((s) => s.section === k).length})</span></button>
          ))}
        </div>
        <div className="mr-auto flex flex-wrap items-center gap-2">
          <input className="input w-48 py-2" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addStudent()} placeholder="اسم الطالب الجديد" />
          <select className="input w-28 py-2" value={newSec} onChange={(e) => setNewSec(e.target.value as "أ" | "ب")}><option value="أ">{settings.sectionA}</option><option value="ب">{settings.sectionB}</option></select>
          <button className="btn-primary px-4 py-2 text-sm" onClick={addStudent}>➕ إضافة طالب للفصل</button>
        </div>
      </section>

      <Collapse title="⚙️ إعدادات الصوت والمسابقات وبيانات المدرسة والشهادات"><SettingsPanel /></Collapse>

      <Collapse title="🎙️ تخصيص الأصوات وتلاوات المعلم">
        <p className="mb-3 font-bold text-slate-500">ارفع ملفاً صوتياً أو سجّل بصوتك ليُستخدم بدلاً من القراءة الآلية عند الضغط على زر الاستماع في كل محطة.</p>
        <AudioShareBar />
        <h4 className="mb-2 font-black text-r-green">📖 تلاوات وأصوات المحطات</h4>
        <div className="space-y-3">{STATIONS.map((s) => (
          <div key={s.id} className="rounded-2xl border-2 border-emerald-100 bg-r-mint/30 p-3">
            <p className="mb-2 text-sm font-black text-r-green">{s.icon} المحطة {s.id}: {s.title}</p>
            <div className="grid gap-2 md:grid-cols-2">
              {!(s.kind === "mcq" && !s.intro) && <AudioRow k={`st-${s.id}`} label={s.kind === "mcq" ? "📖 نص المحطة / المقدمة" : "🔊 صوت المحطة (الشرح والتعليمات)"} />}
              {s.kind === "mcq" && s.questions.map((q, qi) => <AudioRow key={qi} k={`st-${s.id}-q${qi}`} label={`❓ السؤال ${qi + 1}: ${q.q}`} />)}
            </div>
          </div>
        ))}</div>
        <div className="mt-3 rounded-2xl border-2 border-r-gold/40 bg-r-sand/60 p-3">
          <p className="mb-2 text-sm font-black text-r-gold-dark">📝 التقويم الختامي</p>
          <div className="grid gap-2 md:grid-cols-2">{FINAL_QUIZ.map((q, qi) => <AudioRow key={qi} k={`final-q${qi}`} label={`❓ السؤال ${qi + 1}: ${q.q}`} />)}</div>
        </div>
        <h4 className="mb-2 mt-5 font-black text-r-green">🎉 المؤثرات الصوتية التشجيعية</h4>
        <div className="grid gap-2 md:grid-cols-3">
          <AudioRow k="sfx-correct" label="✅ الإجابة الصحيحة" /><AudioRow k="sfx-wrong" label="❌ الإجابة الخاطئة" /><AudioRow k="sfx-win" label="🏆 إتمام المحطة" />
        </div>
      </Collapse>

      <Collapse title={`🧠 استراتيجيات التدريس المقترحة وحلول الكتاب (ص ${LESSON.pages})`}>
        <div className="grid gap-3 md:grid-cols-2">
          {STRATEGIES.map((x) => { const s = STATIONS[x.st - 1]; return (
            <div key={x.st} className="rounded-2xl border border-emerald-100 bg-white p-4">
              <p className="font-black text-r-deep">{s.icon} المحطة {s.id}: {s.title}</p>
              <p className="mt-1 text-sm font-bold text-slate-600">🎯 الاستراتيجية: {x.strategy}</p>
              <p className="mt-1 rounded-xl bg-r-sand p-2 text-sm font-bold text-amber-900">✔ الحل: {x.solution}</p>
            </div>
          ); })}
        </div>
      </Collapse>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {[["👥", "عدد الطلاب", filtered.length], ["🔁", "المحاولات", attempts], ["✅", "الإجابات الصحيحة", correct], ["🏆", "رحلات مكتملة", completed.length], ["⏱️", "متوسط الوقت المستغرق", fmtTime(avgTime)], ["📈", "متوسط النسبة", `${avgPct}%`]].map(([i, l, v]) => (
          <div key={String(l)} className="card p-4 text-center"><div className="text-3xl">{i}</div><p className="mt-1 text-2xl font-black text-r-deep">{v}</p><p className="text-xs font-bold text-slate-500">{l}</p></div>
        ))}
      </section>

      <section className="card p-5 sm:p-7">
        <h2 className="mb-4 text-xl font-black text-r-deep">📊 تحليل أداء المحطات الاثنتي عشرة</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STATIONS.map((s) => {
            const done = started.filter((x) => x.results[s.id]?.done).length;
            const pct = started.length ? Math.round((done / started.length) * 100) : 0;
            const c = filtered.reduce((a, x) => a + (x.results[s.id]?.correct ?? 0), 0);
            const at = filtered.reduce((a, x) => a + (x.results[s.id]?.attempts ?? 0), 0);
            return (
              <div key={s.id} className="rounded-2xl border-2 border-emerald-100 bg-white p-4">
                <div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-full bg-r-green text-sm font-black text-white">{s.id}</span><span className="text-xl">{s.icon}</span><span className="mr-auto text-lg font-black text-r-gold-dark">{pct}%</span></div>
                <p className="mt-2 min-h-10 text-sm font-black text-r-deep">{s.title}</p>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-l from-r-gold to-r-green" style={{ width: `${pct}%` }} /></div>
                <div className="mt-2 flex justify-between text-xs font-bold text-slate-500"><span>✅ صحيحة: {c}</span><span>🔁 محاولات: {at}</span></div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card p-5 sm:p-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-black text-r-deep">📋 سجل الطلاب</h2>
          <input className="input w-64 py-2" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 بحث عن طالب..." />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead><tr className="bg-r-green text-white">{["#", "الاسم", "الشعبة", "المحاولات", "النقاط", "التقدم", "التقويم الختامي", "الحالة", "آخر نشاط", "الإجراءات"].map((h) => <th key={h} className="p-3 first:rounded-tr-xl last:rounded-tl-xl">{h}</th>)}</tr></thead>
            <tbody>
              {shown.map((s, i) => { const [stt, cls] = statusOf(s); return (
                <tr key={s.id} className="border-b border-emerald-50 text-center font-bold hover:bg-r-mint/40">
                  <td className="p-2">{i + 1}</td>
                  <td className="p-2 text-right font-black text-r-deep">{s.name}</td>
                  <td className="p-2">{sectionLabel(s.section)}</td>
                  <td className="p-2"><button className="cursor-pointer rounded-full bg-r-mint px-3 py-0.5 font-black text-r-deep hover:bg-emerald-200" title="عرض جميع المحاولات" onClick={() => setReport(s)}>{attemptCount(s)} 🔁</button></td>
                  <td className="p-2 text-r-gold-dark">{totalPoints(s)}/{TOTAL_POINTS}</td>
                  <td className="p-2"><div className="flex items-center gap-2"><div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-r-green" style={{ width: `${progressPct(s)}%` }} /></div><span className="text-xs">{doneCount(s)}/12</span></div></td>
                  <td className="p-2">{s.final ? <span className="rounded-full bg-r-gold/20 px-2 py-1 text-xs font-black text-r-gold-dark">{s.final.score}/{s.final.total}</span> : "—"}</td>
                  <td className="p-2"><span className={`rounded-full px-2 py-1 text-xs ${cls}`}>{stt}</span></td>
                  <td className="p-2 text-xs text-slate-500">{fmtDate(s.lastActivity)}</td>
                  <td className="p-2"><div className="flex justify-center gap-1">
                    <button title="عرض تقرير الطالب" className="cursor-pointer rounded-lg bg-r-mint px-2 py-1 hover:bg-emerald-200" onClick={() => setReport(s)}>📄</button>
                    <button title="تعديل التقدم والحالة والتقويم الختامي" className="cursor-pointer rounded-lg bg-sky-50 px-2 py-1 hover:bg-sky-100" onClick={() => setReport(s)}>📈</button>
                    <button title="تعديل الاسم والشعبة" className="cursor-pointer rounded-lg bg-amber-50 px-2 py-1 hover:bg-amber-100" onClick={() => setEdit({ id: s.id, name: s.name, section: s.section })}>✏️</button>
                    <button title="حذف" className="cursor-pointer rounded-lg bg-rose-50 px-2 py-1 hover:bg-rose-200" onClick={() => confirm(`حذف الطالب ${s.name}؟`) && actions.deleteStudent(s.id)}>🗑️</button>
                  </div></td>
                </tr>
              ); })}
              {!shown.length && <tr><td colSpan={10} className="p-6 text-center font-bold text-slate-400">لا يوجد طلاب</td></tr>}
            </tbody>
          </table>
        </div>
        {comps.length > 0 && (
          <div className="mt-6">
            <h3 className="mb-2 font-black text-r-deep">🏆 المسابقات المنشأة</h3>
            <div className="flex flex-wrap gap-2">{comps.map((c) => <button key={c.code} className="chip cursor-pointer hover:bg-r-mint" onClick={() => nav(`/comp/${c.code}`)}>🔑 {c.code} • {c.name} • {c.plays.length} مشاركة</button>)}</div>
          </div>
        )}
      </section>

      <BackupModal open={backupOpen} onClose={() => setBackupOpen(false)} flash={flash} />
      <CompetitionModal open={compOpen} onClose={() => setCompOpen(false)} />
      <DrawModal open={drawOpen} onClose={() => setDrawOpen(false)} students={filtered} />
      <Modal open={planOpen} onClose={() => setPlanOpen(false)} title="📋 خطة الدرس والحلول" wide>
        <div className="space-y-3">
          <div className="rounded-2xl bg-r-sand p-4 font-bold leading-loose text-slate-700">
            <p><b className="text-r-deep">الدرس:</b> {LESSON.plainTitle} — {settings.subject} — {settings.grade} — ص {LESSON.pages}</p>
            <p><b className="text-r-deep">الأهداف:</b> أن يعرّف الطالب حج بيت الله الحرام • أن يذكر الدليل على وجوب الحج • أن يبيّن فضل الحج المبرور • أن يستنتج شرطي قبول العبادة (الإخلاص والمتابعة) • أن يعدد جهود المملكة في خدمة ضيوف الرحمن.</p>
            <p><b className="text-r-deep">الزمن:</b> 45 دقيقة (تمهيد 5 • عرض 25 • تقويم ومسابقة 15)</p>
          </div>
          {STRATEGIES.map((x) => <div key={x.st} className="rounded-xl border border-emerald-100 p-3 text-sm font-bold"><span className="text-r-deep">{STATIONS[x.st - 1].icon} {x.st}. {STATIONS[x.st - 1].title}</span> — {x.strategy}<p className="text-emerald-700">✔ {x.solution}</p></div>)}
          <div className="rounded-2xl bg-r-mint p-4 text-sm font-bold leading-loose">
            <p className="font-black text-r-deep">حلول التقويم (ص 39):</p>
            <p>1- التوجه إلى مكة المكرمة في أشهر الحج لأداء المناسك تقرباً إلى الله.</p>
            <p>2- قوله تعالى: ﴿وَلِلَّهِ عَلَى النَّاسِ حِجُّ الْبَيْتِ مَنِ اسْتَطَاعَ إِلَيْهِ سَبِيلًا﴾.</p>
            <p>3- الحج المبرور جزاؤه دخول الجنة / اجتماع المسلمين وتعارفهم وتعاونهم.</p>
          </div>
        </div>
      </Modal>
      <Modal open={!!report} onClose={() => setReport(null)} title={`📄 تقرير الطالب: ${report?.name ?? ""}`} wide>{report && <><StudentReport editable st={students.find((x) => x.id === report.id) ?? report} /><button className="btn-gold mt-4" onClick={() => { setPrintStudent(report); setReport(null); }}>🖨️ تقرير الطالب PDF</button></>}</Modal>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="✏️ تعديل بيانات الطالب">
        {edit && (
          <div className="space-y-3">
            <input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            <select className="input" value={edit.section} onChange={(e) => setEdit({ ...edit, section: e.target.value as "أ" | "ب" })}><option value="أ">{settings.sectionA}</option><option value="ب">{settings.sectionB}</option></select>
            <div className="flex gap-2">
              <button className="btn-primary" onClick={() => { actions.editStudent(edit.id, edit.name.trim() || "طالب", edit.section); setEdit(null); flash("✓ تم التعديل"); }}>💾 حفظ</button>
              <button className="btn-ghost" onClick={() => { const s = students.find((x) => x.id === edit.id); if (s && confirm("تصفير نتائج الطالب؟")) { actions.resetStudent(s.id); setEdit(null); } }}>↺ تصفير النتائج</button>
            </div>
          </div>
        )}
      </Modal>
      {print === "certs" && <PrintOverlay students={filtered} settings={settings} onClose={() => setPrint(null)} />}
      {print === "results" && <ProgressReport students={filtered} scope={sec === "all" ? "جميع الشعب" : sectionLabel(sec)} onClose={() => setPrint(null)} />}
      {printStudent && <StudentPrint st={students.find((x) => x.id === printStudent.id) ?? printStudent} onClose={() => setPrintStudent(null)} />}
    </div>
  );
}
