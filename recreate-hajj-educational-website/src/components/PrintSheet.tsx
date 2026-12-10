import { useRef, type ReactNode } from "react";
import { printNode } from "../utils/printNode";
import { createPortal } from "react-dom";
import { useStore } from "../store";
import { LESSON } from "../data";
import { Logo } from "./common";

/** Full-screen printable report. Print → "Save as PDF" in the browser dialog. */
export function PrintSheet({ title, subtitle, onClose, children, landscape }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; landscape?: boolean }) {
  const settings = useStore((s) => s.settings);
  const ref = useRef<HTMLDivElement>(null);
  return createPortal(
    <div className="print-overlay fixed inset-0 z-[100] overflow-y-auto bg-white p-4" dir="rtl">
      <div className="no-print sticky top-0 z-10 mb-4 flex flex-wrap items-center gap-3 rounded-2xl bg-r-mint p-3">
        <button className="btn-gold" onClick={() => ref.current && printNode(ref.current, { landscape, title })}>🖨️ طباعة / حفظ PDF</button>
        <button className="btn-ghost" onClick={onClose}>✕ إغلاق</button>
        <span className="text-sm font-bold text-r-deep">💡 اختر «حفظ بتنسيق PDF» من نافذة الطباعة لحفظ التقرير ملفاً.</span>
      </div>
      <div ref={ref} className="mx-auto max-w-5xl">
        <div className="mb-5 flex items-center gap-4 border-b-4 border-double border-r-gold pb-4">
          <Logo size="h-16 w-16 text-3xl" />
          <div className="flex-1">
            <p className="text-lg font-black text-r-deep">{settings.school}</p>
            <p className="text-sm font-bold text-slate-500">{settings.subject} • {settings.grade} • الدرس {LESSON.lessonNo}: {LESSON.plainTitle}</p>
          </div>
          <div className="text-left text-sm font-bold text-slate-500">
            <p>المعلم: {settings.teacher}</p>
            <p>{new Date().toLocaleDateString("ar-SA", { year: "numeric", month: "long", day: "numeric" })}</p>
          </div>
        </div>
        <h1 className="text-center text-2xl font-black text-r-deep">{title}</h1>
        {subtitle && <p className="mb-4 mt-1 text-center font-bold text-slate-500">{subtitle}</p>}
        <div className="mt-4">{children}</div>
        <div className="mt-10 grid grid-cols-2 gap-8 text-sm font-bold text-slate-600">
          <p className="border-t-2 border-slate-300 pt-2">معلم المادة: {settings.teacher}</p>
          <div className="border-t-2 border-slate-300 pt-2">التوقيع: {settings.signature ? <img src={settings.signature} alt="التوقيع" className="mr-2 inline-block max-h-14 max-w-[10rem] align-middle" style={{ mixBlendMode: "multiply" }} /> : "..................................."}</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function StatBox({ label, value }: { label: string; value: ReactNode }) {
  return <div className="rounded-xl border-2 border-emerald-100 bg-r-mint/40 p-3 text-center"><p className="text-xs font-bold text-slate-500">{label}</p><p className="text-xl font-black text-r-deep">{value}</p></div>;
}
export const th = "border border-emerald-200 bg-r-green p-2 text-white";
export const td = "border border-emerald-100 p-1.5 text-center";
