import { useEffect } from "react";
import { Header, useRoute } from "./components/common";
import { useStore, actions, pullTeacherAudio, keepAudioShared } from "./store";
import { subscribe, TOPIC_PROGRESS, TOPIC_ROSTER, TOPIC_COMP } from "./sync";
import Home from "./pages/Home";
import StudentLogin from "./pages/StudentLogin";
import Journey from "./pages/Journey";
import Certificate from "./pages/Certificate";
import FinalQuiz from "./pages/FinalQuiz";
import Teacher from "./pages/Teacher";
import Play, { CompetitionScreen } from "./pages/Play";

export default function App() {
  const route = useRoute();
  const teacher = useStore((s) => s.teacherAuthed);
  // Teacher device: live subscription to all student devices
  useEffect(() => {
    if (!teacher) return;
    actions.refreshShared();
    return subscribe([TOPIC_PROGRESS, TOPIC_COMP], actions.handleRemote, actions.setSync);
  }, [teacher]);
  // Student devices: download the teacher's uploaded sounds (kept permanently once downloaded)
  useEffect(() => {
    pullTeacherAudio();
    const onVis = () => { if (!document.hidden) pullTeacherAudio(); };
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(pullTeacherAudio, 10 * 60 * 1000);
    return () => { document.removeEventListener("visibilitychange", onVis); clearInterval(t); };
  }, []);
  // Teacher device: keep the audio pack alive on the server while logged in
  useEffect(() => { if (!teacher) return; keepAudioShared(); const t = setInterval(keepAudioShared, 20 * 60 * 1000); return () => clearInterval(t); }, [teacher]);
  // Every device: learn the class roster once on load
  useEffect(() => {
    import("./sync").then(({ pull }) => pull([TOPIC_ROSTER]).then((ms) => { const r = ms.filter((m) => m.k === "roster").pop(); if (r) actions.handleRemote(r); const sc = ms.filter((m) => m.k === "school").pop(); if (sc) actions.handleRemote(sc); }).catch(() => {}));
  }, []);
  let page;
  if (route.startsWith("/student")) page = <StudentLogin />;
  else if (route.startsWith("/journey")) page = <Journey />;
  else if (route.startsWith("/certificate")) page = <Certificate />;
  else if (route.startsWith("/final")) page = <FinalQuiz />;
  else if (route.startsWith("/teacher")) page = <Teacher />;
  else if (route.startsWith("/play")) page = <Play />;
  else if (route.startsWith("/comp/")) page = <CompetitionScreen key={route} code={route.split("/")[2].split("?")[0]} />;
  else page = <Home />;

  return (
    <div dir="rtl" className="min-h-screen bg-gradient-to-b from-r-cream via-[#f6fbf8] to-r-sand/60">
      <Header />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:py-10">{page}</main>
      <footer className="no-print pb-8 text-center text-sm font-bold text-slate-400">
        🕋 الدراسات الإسلامية – التوحيد • الصف الثالث الابتدائي • الدرس 8: حج بيت الله الحرام (ص 37–39)
      </footer>
    </div>
  );
}
