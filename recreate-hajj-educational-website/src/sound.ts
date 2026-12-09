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
/* ---------- voice channel: only ONE narration / recitation at a time ---------- */
let voiceAudio: HTMLAudioElement | null = null;
let voiceKey: string | null = null;
const voiceListeners = new Set<(k: string | null) => void>();
const setVoiceKey = (k: string | null) => { voiceKey = k; voiceListeners.forEach((l) => l(k)); };
export const onVoiceChange = (l: (k: string | null) => void) => { voiceListeners.add(l); return () => { voiceListeners.delete(l); }; };
export const currentVoice = () => voiceKey;

/** Stop any narration (uploaded/recorded audio or text-to-speech). */
export function stopSpeak() {
  if (voiceAudio) { voiceAudio.onended = null; voiceAudio.pause(); voiceAudio.src = ""; voiceAudio = null; }
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  if (voiceKey !== null) setVoiceKey(null);
}
function playVoiceUrl(url: string, key: string) {
  stopSpeak();
  const a = new Audio(url);
  a.volume = getState().settings.volume;
  a.onended = () => { if (voiceAudio === a) { voiceAudio = null; setVoiceKey(null); } };
  voiceAudio = a;
  setVoiceKey(key);
  a.play().catch(() => { if (voiceAudio === a) { voiceAudio = null; setVoiceKey(null); } });
}
/** Teacher preview of an uploaded / recorded file (same single channel). */
export function previewAudio(url: string, key: string) {
  if (voiceKey === key) { stopSpeak(); return; }
  playVoiceUrl(url, key);
}

/* ---------- effects channel: a new effect replaces the previous one ---------- */
let fxAudio: HTMLAudioElement | null = null;
function playCustom(key: string) {
  const url = getAudioMap()[key];
  if (!url) return false;
  if (fxAudio) fxAudio.pause();
  const a = new Audio(url);
  a.volume = getState().settings.volume;
  fxAudio = a;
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

/** Play narration for a key. Pressing the same button again stops it; any other sound stops the previous one. */
export function speak(text: string, stationKey?: string) {
  const s = getState();
  const key = stationKey ?? `tts:${text.slice(0, 40)}`;
  if (voiceKey === key) { stopSpeak(); return; } // toggle
  stopSpeak();
  if (s.muted) return;
  const url = stationKey ? getAudioMap()[stationKey] : undefined;
  if (url) { playVoiceUrl(url, key); return; }
  if (!s.settings.tts || !("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "ar-SA"; u.rate = s.settings.rate; u.volume = s.settings.volume;
  const v = window.speechSynthesis.getVoices().find((x) => x.lang.startsWith("ar"));
  if (v) u.voice = v;
  u.onend = u.onerror = () => { if (voiceKey === key) setVoiceKey(null); };
  setVoiceKey(key);
  window.speechSynthesis.speak(u);
}

// stop narration whenever the page/route changes or the tab is hidden
window.addEventListener("hashchange", () => stopSpeak());
document.addEventListener("visibilitychange", () => { if (document.hidden) stopSpeak(); });
