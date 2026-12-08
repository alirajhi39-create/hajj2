export type QLike = { q: string; options: string[]; correct: number };
export type ShuffledQ<T extends QLike> = T & { perm: number[] };

function permute(n: number, rnd: () => number, avoidIdentity = true): number[] {
  const base = Array.from({ length: n }, (_, i) => i);
  for (let t = 0; t < 10; t++) {
    const p = [...base];
    for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    if (!avoidIdentity || n < 2 || p.some((v, i) => v !== i)) return p;
  }
  return base.reverse();
}
const isTrueFalse = (o: string[]) => o.length === 2 && o[0] === "صح" && o[1] === "خطأ";

/** Shuffle answer choices; `perm[displayIndex] = originalIndex`. True/False keeps its natural order. */
export function shuffleQ<T extends QLike>(q: T, rnd: () => number = Math.random): ShuffledQ<T> {
  const perm = isTrueFalse(q.options) ? [0, 1] : permute(q.options.length, rnd);
  return { ...q, options: perm.map((i) => q.options[i]), correct: perm.indexOf(q.correct), perm };
}

/** Deterministic RNG so every device shows the same order. */
export function seededRng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
