/**
 * KrishiHub SVG Logo
 * Tractor + wheat stalks + satellite + orbital arc + gradient "KrishiHub" text
 * Matches the brand design: dark green Krishi, amber Hub, gold wheat, green tractor.
 *
 * Usage:
 *   <KrishiHubLogo size={120} />           — just the icon
 *   <KrishiHubLogo size={120} showText />  — icon + "KrishiHub" text below
 */

interface KrishiHubLogoProps {
  size?: number;
  showText?: boolean;
  className?: string;
}

export default function KrishiHubLogo({ size = 80, showText = false, className = '' }: KrishiHubLogoProps) {
  const s = size;
  return (
    <div className={`inline-flex flex-col items-center gap-1 ${className}`}>
      <svg
        width={s}
        height={s}
        viewBox="0 0 200 200"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Main gradient — green to gold */}
          <linearGradient id="khGrad1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1a6b2e" />
            <stop offset="50%" stopColor="#2e8b4a" />
            <stop offset="100%" stopColor="#d4a017" />
          </linearGradient>
          {/* Wheat gradient — gold */}
          <linearGradient id="khWheat" x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#c8860a" />
            <stop offset="100%" stopColor="#f0c040" />
          </linearGradient>
          {/* Tractor fill */}
          <linearGradient id="khTractor" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1d6b35" />
            <stop offset="100%" stopColor="#2a9b50" />
          </linearGradient>
          {/* Arc gradient */}
          <linearGradient id="khArc" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#f0c040" />
            <stop offset="100%" stopColor="#2e8b4a" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* ── Orbital arc (top-right, like in the logo) ── */}
        <path
          d="M 55 155 Q 100 20 165 45"
          stroke="url(#khArc)"
          strokeWidth="4"
          strokeLinecap="round"
          fill="none"
          opacity="0.85"
        />

        {/* ── Satellite (top-right) ── */}
        <g transform="translate(152, 32) rotate(35)">
          {/* Satellite body */}
          <rect x="-8" y="-5" width="16" height="10" rx="2" fill="#1d6b35" />
          {/* Solar panels */}
          <rect x="-22" y="-3" width="12" height="6" rx="1" fill="#2e8b4a" />
          <rect x="10" y="-3" width="12" height="6" rx="1" fill="#2e8b4a" />
          {/* Antenna */}
          <line x1="0" y1="-5" x2="0" y2="-12" stroke="#f0c040" strokeWidth="1.5" />
          <circle cx="0" cy="-13" r="2" fill="#f0c040" />
        </g>

        {/* ── WiFi / signal waves above tractor ── */}
        <g transform="translate(100, 72)" stroke="#2e8b4a" strokeLinecap="round" fill="none">
          <path d="M -14 0 Q 0 -16 14 0" strokeWidth="3" opacity="0.5" />
          <path d="M -9 0 Q 0 -10 9 0" strokeWidth="3" opacity="0.75" />
          <circle cx="0" cy="0" r="3" fill="#2e8b4a" />
        </g>

        {/* ── Green rolling hills / field ── */}
        <path
          d="M 20 148 Q 55 128 90 138 Q 120 148 155 132 Q 175 125 185 130 L 185 170 L 20 170 Z"
          fill="#1a6b2e"
          opacity="0.3"
        />
        <path
          d="M 15 155 Q 50 140 90 148 Q 125 156 165 142 Q 178 138 190 143 L 190 175 L 15 175 Z"
          fill="#2e8b4a"
          opacity="0.5"
        />

        {/* ── Tractor body ── */}
        <g transform="translate(72, 90)">
          {/* Cabin */}
          <rect x="18" y="0" width="26" height="20" rx="3" fill="url(#khTractor)" />
          <rect x="22" y="3" width="18" height="12" rx="2" fill="#a8d8b4" opacity="0.5" />
          {/* Hood */}
          <rect x="8" y="8" width="18" height="12" rx="2" fill="url(#khTractor)" />
          {/* Exhaust pipe */}
          <rect x="6" y="2" width="4" height="10" rx="2" fill="#1a5a2a" />
          <circle cx="8" cy="2" r="2.5" fill="#2e8b4a" />
          {/* Body bottom */}
          <rect x="4" y="18" width="46" height="10" rx="3" fill="#1d6b35" />
          {/* Large rear wheel */}
          <circle cx="14" cy="38" r="16" fill="#1a3a22" />
          <circle cx="14" cy="38" r="11" fill="#2e8b4a" />
          <circle cx="14" cy="38" r="4" fill="#1a3a22" />
          {/* Tyre treads rear */}
          {[0,45,90,135,180,225,270,315].map((deg, i) => (
            <line
              key={i}
              x1={14 + 7 * Math.cos(deg * Math.PI / 180)}
              y1={38 + 7 * Math.sin(deg * Math.PI / 180)}
              x2={14 + 11 * Math.cos(deg * Math.PI / 180)}
              y2={38 + 11 * Math.sin(deg * Math.PI / 180)}
              stroke="#1a3a22"
              strokeWidth="2"
            />
          ))}
          {/* Small front wheel */}
          <circle cx="44" cy="38" r="10" fill="#1a3a22" />
          <circle cx="44" cy="38" r="6.5" fill="#2e8b4a" />
          <circle cx="44" cy="38" r="2.5" fill="#1a3a22" />
        </g>

        {/* ── Wheat stalk left ── */}
        <g transform="translate(32, 60)">
          {/* Stem */}
          <path d="M 12 100 Q 10 70 12 40 Q 14 10 10 0" stroke="url(#khWheat)" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          {/* Leaf */}
          <path d="M 12 70 Q 0 60 4 50 Q 10 58 12 70" fill="#c8860a" opacity="0.7" />
          {/* Grain heads */}
          {[-20,-14,-8,-2,4,10].map((y, i) => (
            <ellipse key={i} cx={10 + (i % 2 === 0 ? -4 : 4)} cy={y + 20} rx="4" ry="6" fill="url(#khWheat)" />
          ))}
        </g>

        {/* ── Outer decorative circle ── */}
        <circle cx="100" cy="100" r="92" stroke="url(#khGrad1)" strokeWidth="3" fill="none" opacity="0.4" />
        <circle cx="100" cy="100" r="88" stroke="url(#khGrad1)" strokeWidth="1" fill="none" opacity="0.2" />
      </svg>

      {/* Optional text label */}
      {showText && (
        <div style={{ fontSize: size * 0.22, fontWeight: 900, lineHeight: 1, letterSpacing: '-0.02em' }}>
          <span style={{ color: '#1a6b2e' }}>Krishi</span>
          <span style={{ color: '#d4a017' }}>Hub</span>
        </div>
      )}
    </div>
  );
}
