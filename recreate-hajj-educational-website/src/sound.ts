import { getState, getAudioMap } from "./store";

let ctx: AudioContext | null = null;
function ac() {
  if (!ctx) ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  return ctx;
}
function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine") {
  const s = getState();
  const c = ac();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type; o.frequency.value = freq;
  const v = 0.25 * s.settings.volume;
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(Math.max(v, 0.001), c.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start); o.stop(c.currentTime + start + dur + 0.05);
}
function playCustom(key: string) {
  const url = getAudioMap()[key];
  if (!url) return false;
  const a = new Audio(url);
  a.volume = getState().settings.volume;
  a.play().catch(() => {});
  return true;
}
const can = () => { const s = getState(); return !s.muted && s.settings.sfx; };

export const sfx = {
  correct() { if (!can()) return; if (playCustom("sfx-correct")) return; tone(660, 0, 0.15); tone(880, 0.12, 0.22); },
  wrong() { if (!can()) return; if (playCustom("sfx-wrong")) return; tone(220, 0, 0.25, "triangle"); tone(180, 0.2, 0.3, "triangle"); },
  click() { if (!can()) return; tone(520, 0, 0.06, "square"); },
  win() { if (!can()) return; if (playCustom("sfx-win")) return; [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.14, 0.3)); },
  test() { const s = getState(); if (s.muted) return; [523, 659, 784].forEach((f, i) => tone(f, i * 0.12, 0.2)); },
};

export function speak(text: string, stationKey?: string) {
  const s = getState();
  if (s.muted) return;
  if (stationKey && playCustom(stationKey)) return;
  if (!s.settings.tts || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "ar-SA"; u.rate = s.settings.rate; u.volume = s.settings.volume;
  const v = window.speechSynthesis.getVoices().find((x) => x.lang.startsWith("ar"));
  if (v) u.voice = v;
  window.speechSynthesis.speak(u);
}
export function stopSpeak() { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); }
