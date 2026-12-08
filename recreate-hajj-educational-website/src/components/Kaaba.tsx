export default function KaabaArt({ className = "" }: { className?: string }) {
  const stars = [[70, 65, 9], [145, 42, 7.6], [235, 82, 6.3], [335, 44, 9], [465, 52, 8], [575, 42, 7], [665, 68, 8.5], [735, 52, 7.6], [65, 175, 5.8], [740, 185, 6.7]];
  const arches = [179, 234, 289, 479, 534, 589];
  const pilgrims = Array.from({ length: 22 }, (_, i) => {
    const a = (i / 22) * Math.PI * 2;
    return { x: 400 + Math.cos(a) * 190, y: 470 + Math.sin(a) * 42, c: i % 3 === 0 ? "#f8fafc" : i % 3 === 1 ? "#e2e8f0" : "#ffffff" };
  });
  return (
    <svg viewBox="0 0 800 560" className={className} role="img" aria-label="رسم توضيحي للكعبة المشرفة والمسجد الحرام بمكة المكرمة وضيوف الرحمن" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="hajj-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#fffdf7" /><stop offset="55%" stopColor="#fff4d4" /><stop offset="100%" stopColor="#e6f6f3" /></linearGradient>
        <linearGradient id="hajj-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#ffe082" /><stop offset="100%" stopColor="#c99312" /></linearGradient>
        <linearGradient id="hajj-green" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2ca58d" /><stop offset="100%" stopColor="#0f766e" /></linearGradient>
        <linearGradient id="hajj-deep" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#136f63" /><stop offset="100%" stopColor="#0b4f3f" /></linearGradient>
        <linearGradient id="kaaba-black" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#262930" /><stop offset="100%" stopColor="#111317" /></linearGradient>
        <radialGradient id="mataf-glow" cx="50%" cy="62%" r="48%"><stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" /><stop offset="100%" stopColor="#d1fae5" stopOpacity="0.45" /></radialGradient>
      </defs>
      <rect width="800" height="560" rx="40" fill="url(#hajj-sky)" />
      <circle cx="660" cy="115" r="56" fill="#fde68a" opacity="0.45" />
      <path d="M652 72 A42 42 0 1 0 652 156 A46 46 0 0 1 652 72 Z" fill="url(#hajj-gold)" />
      {stars.map(([x, y, r], i) => (
        <path key={i} d={`M${x} ${y - r} L${x + r * 0.3} ${y - r * 0.3} L${x + r} ${y} L${x + r * 0.3} ${y + r * 0.3} L${x} ${y + r} L${x - r * 0.3} ${y + r * 0.3} L${x - r} ${y} L${x - r * 0.3} ${y - r * 0.3} Z`} fill="#d4a017">
          <animate attributeName="opacity" values="0.35;1;0.35" dur="2.6s" begin={`${(i % 5) * 0.45}s`} repeatCount="indefinite" />
        </path>
      ))}
      <path d="M0 370 Q130 295 265 355 T545 345 T800 365 L800 440 L0 440 Z" fill="#cbd5e1" opacity="0.35" />
      <path d="M60 390 Q200 320 340 380 T670 360 T800 390 L800 450 L0 450 Z" fill="#99f6e4" opacity="0.35" />
      {[115, 645].map((x) => (
        <g key={x}>
          <rect x={x} y="148" width="40" height="245" rx="8" fill="url(#hajj-green)" />
          <rect x={x - 4} y="218" width="48" height="12" rx="4" fill="url(#hajj-gold)" />
          <rect x={x - 4} y="292" width="48" height="12" rx="4" fill="url(#hajj-gold)" />
          <path d={`M${x - 2} 152 Q${x + 20} 102 ${x + 42} 152 Z`} fill="url(#hajj-deep)" />
          <line x1={x + 20} y1="92" x2={x + 20} y2="112" stroke="#b8860b" strokeWidth="3.5" />
          <circle cx={x + 20} cy="88" r="5" fill="#d4a017" />
          <rect x={x + 13} y="172" width="14" height="28" rx="7" fill="#fef3c7" />
          <rect x={x + 13} y="246" width="14" height="28" rx="7" fill="#fef3c7" />
        </g>
      ))}
      {[205, 575].map((x) => (
        <g key={x}>
          <rect x={x} y="210" width="26" height="125" rx="6" fill="url(#hajj-green)" />
          <rect x={x - 3} y="262" width="32" height="9" rx="3" fill="url(#hajj-gold)" />
          <path d={`M${x - 1} 213 Q${x + 13} 180 ${x + 27} 213 Z`} fill="url(#hajj-deep)" />
          <circle cx={x + 13} cy="176" r="4" fill="#d4a017" />
        </g>
      ))}
      <rect x="165" y="328" width="470" height="72" rx="12" fill="#ffffff" stroke="#a7f3d0" strokeWidth="2" />
      {arches.map((x) => (
        <g key={x}>
          <path d={`M${x} 398 V362 A16 16 0 0 1 ${x + 32} 362 V398 Z`} fill="#ecfdf5" stroke="#0f766e" strokeWidth="2" />
          <path d={`M${x + 2} 328 A14 14 0 0 1 ${x + 30} 328 Z`} fill="url(#hajj-gold)" />
        </g>
      ))}
      <ellipse cx="400" cy="470" rx="260" ry="68" fill="url(#mataf-glow)" stroke="#a7f3d0" strokeWidth="2" />
      <ellipse cx="400" cy="470" rx="190" ry="42" fill="none" stroke="#99f6e4" strokeWidth="2" strokeDasharray="6 8">
        <animateTransform attributeName="transform" type="rotate" from="0 400 470" to="-360 400 470" dur="40s" repeatCount="indefinite" />
      </ellipse>
      {/* Kaaba */}
      <g>
        <path d="M330 300 L470 300 L500 280 L360 280 Z" fill="#3a3f48" />
        <path d="M470 300 L500 280 L500 440 L470 462 Z" fill="#17191d" />
        <rect x="330" y="300" width="140" height="162" fill="url(#kaaba-black)" />
        <rect x="330" y="330" width="140" height="16" fill="url(#hajj-gold)" />
        <path d="M470 330 L500 310 L500 324 L470 346 Z" fill="#a67c0d" />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <circle key={i} cx={342 + i * 19} cy="338" r="3" fill="#7a5a00" opacity="0.6" />)}
        <rect x="420" y="380" width="28" height="56" rx="3" fill="url(#hajj-gold)" />
        <rect x="425" y="386" width="18" height="44" rx="2" fill="none" stroke="#7a5a00" strokeWidth="1.5" />
        <circle cx="340" cy="430" r="6" fill="#c0c0c0" stroke="#d4a017" strokeWidth="2" />
      </g>
      {pilgrims.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y - 12} r="5" fill="#f1c27d" />
          <rect x={p.x - 5} y={p.y - 7} width="10" height="16" rx="4" fill={p.c} stroke="#cbd5e1" strokeWidth="0.8" />
        </g>
      ))}
      <text x="400" y="545" textAnchor="middle" fontFamily="Amiri, serif" fontSize="26" fontWeight="700" fill="#0b4f3f">لَبَّيْكَ اللَّهُمَّ لَبَّيْكَ</text>
    </svg>
  );
}
