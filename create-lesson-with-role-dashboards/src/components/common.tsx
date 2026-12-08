import { useEffect, useState, type ReactNode } from "react";
import { LESSON, BOOK_PAGES } from "../data";
import { useStore, actions } from "../store";
import { stopSpeak } from "../sound";

/* ---------------- hash router ---------------- */
export function useRoute() {
  const [r, setR] = useState(() => window.location.hash.replace(/^#/, "") || "/");
  useEffect(() => {
    const f = () => { setR(window.location.hash.replace(/^#/, "") || "/"); window.scrollTo({ top: 0 }); };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  return r;
}
export const nav = (p: string) => { window.location.hash = p; };

/* ---------------- modal ---------------- */
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const f = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="no-print fixed inset-0 z-50 grid place-items-center bg-black/55 p-3 backdrop-blur-sm" onClick={onClose}>
      <div className={`card animate-pop max-h-[92vh] w-full overflow-y-auto p-5 sm:p-7 ${wide ? "max-w-4xl" : "max-w-xl"}`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <h3 className="text-xl font-black text-r-deep sm:text-2xl">{title}</h3>
          <button className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full bg-slate-100 text-xl font-black text-slate-600 hover:bg-rose-100 hover:text-rose-600" onClick={onClose} aria-label="إغلاق">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ---------------- confetti ---------------- */
export function Confetti({ count = 60 }: { count?: number }) {
  const [items] = useState(() =>
    Array.from({ length: count }, (_, i) => ({
      i, left: Math.random() * 100, delay: Math.random() * 1.5, dur: 2.5 + Math.random() * 2.5,
      ch: ["⭐", "✨", "🌟", "🎉", "💛", "🟢"][i % 6], size: 14 + Math.random() * 18,
    })),
  );
  const [show, setShow] = useState(true);
  useEffect(() => { const t = setTimeout(() => setShow(false), 6000); return () => clearTimeout(t); }, []);
  if (!show) return null;
  return (
    <>
      {items.map((c) => (
        <span key={c.i} className="confetti no-print" style={{ left: `${c.left}%`, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`, fontSize: c.size }}>{c.ch}</span>
      ))}
    </>
  );
}

/* ---------------- school logo ---------------- */
export function Logo({ size = "h-12 w-12 text-2xl" }: { size?: string }) {
  return <div className={`grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-r-green to-r-deep text-white shadow-lg shadow-emerald-900/20 ${size}`}>🕋</div>;
}

/* ---------------- book modal ---------------- */
export function BookModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [p, setP] = useState(0);
  const pg = BOOK_PAGES[p];
  return (
    <Modal open={open} onClose={onClose} title={`📖 نصوص الكتاب المدرسي — ص ${LESSON.pages}`} wide>
      <div className="mb-4 flex flex-wrap gap-2">
        {BOOK_PAGES.map((b, i) => (
          <button key={b.page} onClick={() => setP(i)} className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-black ${i === p ? "bg-r-green text-white" : "bg-r-mint text-r-deep"}`}>صفحة {b.page}</button>
        ))}
      </div>
      <div className="rounded-3xl border-2 border-r-gold/50 bg-r-sand p-5">
        <div className="mb-4 flex items-center gap-3 rounded-2xl bg-teal-600 px-4 py-2 text-white">
          <span className="text-3xl font-black">{LESSON.lessonNo}</span>
          <h4 className="ayah text-xl font-bold sm:text-2xl">{pg.title}</h4>
          <span className="mr-auto rounded-full bg-white/20 px-3 py-0.5 text-sm font-bold">ص {pg.page}</span>
        </div>
        <div className="space-y-3">
          {pg.blocks.map((b, i) => (
            <div key={i} className="rounded-2xl border border-emerald-100 bg-white p-4 leading-loose">
              {b.h && <p className="font-black text-rose-700">{b.h}</p>}
              <p className="text-lg font-bold text-slate-700">{b.t}</p>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- header ---------------- */
export function Header() {
  const muted = useStore((s) => s.muted);
  const settings = useStore((s) => s.settings);
  const [book, setBook] = useState(false);
  return (
    <header className="no-print sticky top-0 z-40 border-b border-emerald-100 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <button type="button" onClick={() => nav("/")} className="flex cursor-pointer items-center gap-3 text-right">
          <Logo />
          <div className="leading-tight">
            <p className="text-base font-black text-r-deep sm:text-lg">🕌 {settings.school}</p>
            <p className="text-xs font-bold text-slate-500 sm:text-sm">{settings.subject} • الدرس {LESSON.lessonNo}</p>
          </div>
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-ghost px-3 py-2 text-xs sm:text-sm" onClick={() => setBook(true)} title="عرض نصوص الكتاب المدرسي ص 37–39">📖 الكتاب</button>
          <button type="button" className="btn-ghost px-3 py-2 text-xs sm:text-sm" onClick={() => nav("/play")} title="الانضمام إلى المسابقة المباشرة بالرمز">🏆 المسابقة</button>
          <button type="button" className="btn-ghost px-3 py-2 text-xl" onClick={() => { actions.toggleMute(); stopSpeak(); }} aria-label={muted ? "تشغيل الصوت" : "كتم الصوت"} title={muted ? "تشغيل الصوت" : "كتم الصوت"}>{muted ? "🔇" : "🔊"}</button>
          <button type="button" className="btn-gold px-4 py-2 text-sm sm:text-base" onClick={() => nav("/teacher")}>👨‍🏫 دخول المعلم</button>
        </div>
      </div>
      <BookModal open={book} onClose={() => setBook(false)} />
    </header>
  );
}

export function fmtTime(ms: number) {
  if (!ms || ms < 0) return "—";
  const s = Math.round(ms / 1000);
  const m = Math.floor(s / 60);
  return m > 0 ? `${m} د ${s % 60} ث` : `${s} ث`;
}
export function fmtDate(t?: number) {
  if (!t) return "—";
  return new Date(t).toLocaleString("ar-SA", { dateStyle: "medium", timeStyle: "short" });
}
