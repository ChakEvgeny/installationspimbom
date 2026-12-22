// Hero picture: a tap with a drop and a light bulb, the two trades of the site.
export default function HeroArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 260" className={className} role="img" aria-label="">
      <rect width="320" height="260" rx="28" fill="#20242c" />
      {/* pipe and tap */}
      <g fill="none" stroke="#5aa2ff" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round">
        <path d="M24 78 H104 V118" />
        <path d="M84 118 H124" />
      </g>
      <rect x="92" y="52" width="24" height="14" rx="5" fill="#5aa2ff" />
      <path d="M104 142 c-14 20 -20 30 -20 40 a20 20 0 0 0 40 0 c0 -10 -6 -20 -20 -40z" fill="#5aa2ff" />
      {/* wire and bulb */}
      <path d="M296 40 H226 V84" fill="none" stroke="#f2a900" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="2 14" />
      <rect x="210" y="84" width="32" height="20" rx="4" fill="#f2a900" />
      <path d="M226 104 c-30 0 -46 22 -46 46 c0 26 20 36 24 54 h44 c4 -18 24 -28 24 -54 c0 -24 -16 -46 -46 -46z" fill="#f2a900" />
      <path d="M232 132 l-18 30 h16 l-8 26 l22 -34 h-16z" fill="#20242c" />
      <rect x="208" y="210" width="36" height="10" rx="5" fill="#f2a900" />
    </svg>
  );
}
