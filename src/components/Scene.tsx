import { useId } from 'react'

export function Scene() {
  const raw = useId()
  const uid = raw.replace(/[^a-zA-Z0-9_-]/g, '')
  const sky = `sky-${uid}`
  const sun = `sun-${uid}`
  const wall = `wall-${uid}`
  const wallDark = `wallDark-${uid}`
  const haze = `haze-${uid}`
  const vignette = `vig-${uid}`

  return (
    <svg
      className="scene-svg"
      viewBox="0 0 900 1200"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label="Golden hour photo of a mosque minaret"
    >
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#160812" />
          <stop offset="0.3" stopColor="#571d23" />
          <stop offset="0.55" stopColor="#b3452a" />
          <stop offset="0.78" stopColor="#ef8f4f" />
          <stop offset="0.93" stopColor="#ffd08c" />
          <stop offset="1" stopColor="#ffe9c4" />
        </linearGradient>
        <radialGradient id={sun} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fff6dc" stopOpacity="0.95" />
          <stop offset="0.32" stopColor="#ffd493" stopOpacity="0.55" />
          <stop offset="0.7" stopColor="#ffab61" stopOpacity="0.18" />
          <stop offset="1" stopColor="#ff9a4d" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={wall} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#f7e8d2" />
          <stop offset="0.55" stopColor="#ecd3b6" />
          <stop offset="1" stopColor="#c79a75" />
        </linearGradient>
        <linearGradient id={wallDark} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#d9b898" />
          <stop offset="1" stopColor="#a87b5b" />
        </linearGradient>
        <linearGradient id={haze} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffc98e" stopOpacity="0" />
          <stop offset="0.6" stopColor="#ffd7a8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffbf7e" stopOpacity="0.15" />
        </linearGradient>
        <radialGradient id={vignette} cx="0.5" cy="0.46" r="0.78">
          <stop offset="0.55" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#120507" stopOpacity="0.55" />
        </radialGradient>
      </defs>

      <rect width="900" height="1200" fill={`url(#${sky})`} />
      <circle cx="626" cy="342" r="260" fill={`url(#${sun})`} />
      <circle cx="626" cy="342" r="62" fill="#fff6dd" opacity="0.98" />

      {/* soft cloud bands */}
      <g opacity="0.3" fill="#ffd9ab">
        <ellipse cx="230" cy="300" rx="180" ry="16" />
        <ellipse cx="620" cy="220" rx="150" ry="11" />
        <ellipse cx="740" cy="430" rx="170" ry="14" />
      </g>

      {/* distant skyline */}
      <g fill="#6b2f2b" opacity="0.5">
        <rect x="0" y="722" width="120" height="110" />
        <rect x="118" y="748" width="90" height="84" />
        <rect x="700" y="738" width="130" height="94" />
        <rect x="820" y="712" width="80" height="120" />
        <path d="M150 748h40l-20-38z" />
        <path d="M760 738h46l-23-40z" />
      </g>

      <rect x="0" y="700" width="900" height="220" fill={`url(#${haze})`} />

      {/* palms left */}
      <g fill="#3a1a18" opacity="0.9">
        <path d="M120 860c10-90 6-160-6-236l14-2c12 78 16 150 8 238z" />
        <path d="M126 618c-42-34-78-38-112-30 26-24 74-16 116 18z" />
        <path d="M128 616c-18-48-46-74-80-86 34-2 74 26 92 78z" />
        <path d="M130 618c24-40 58-56 96-54-30-18-74-2-104 44z" />
        <path d="M132 622c46-10 82 4 108 32-36-6-76-4-112-14z" />
      </g>
      {/* palms right */}
      <g fill="#3a1a18" opacity="0.82">
        <path d="M800 880c-8-92-4-164 8-240l-14-2c-14 80-18 152-10 242z" />
        <path d="M802 640c40-36 78-40 112-32-26-24-74-14-116 20z" />
        <path d="M800 638c16-50 46-76 80-88-34-2-74 26-92 78z" />
        <path d="M798 640c-26-40-60-54-98-52 30-18 74 0 104 44z" />
        <path d="M796 644c-46-10-82 4-108 32 36-6 76-4 112-14z" />
      </g>

      {/* mosque main building */}
      <g stroke="#7c4a34" strokeOpacity="0.35" strokeWidth="2">
        <rect x="196" y="640" width="508" height="240" fill={`url(#${wall})`} />
        <rect x="196" y="640" width="508" height="18" fill="#fdf3e3" opacity="0.7" />
        <path d="M236 640c0-74 60-134 134-134s134 60 134 134z" fill={`url(#${wall})`} />
        <path d="M504 640c0-54 44-98 98-98s98 44 98 98z" fill={`url(#${wallDark})`} />
        <path d="M370 506c0-14 12-26 26-26s26 12 26 26" fill="none" stroke="#e8cfae" strokeWidth="8" />
        <circle cx="396" cy="472" r="9" fill="#f7e8d2" />
        <path d="M396 462c-8-10-4-18 0-24 4 6 8 14 0 24z" fill="#f7e8d2" />
        {/* arches */}
        <g fill="#6b2f24" opacity="0.62" stroke="none">
          <path d="M252 880V760c0-26 20-46 46-46s46 20 46 46v120z" />
          <path d="M360 880V760c0-26 20-46 46-46s46 20 46 46v120z" />
          <path d="M468 880V760c0-26 20-46 46-46s46 20 46 46v120z" />
          <path d="M576 880V760c0-26 20-46 46-46s46 20 46 46v120z" />
        </g>
        <g fill="#ffe2b0" opacity="0.38" stroke="none">
          <path d="M262 880V762c0-20 16-36 36-36s36 16 36 36v118z" />
          <path d="M370 880V762c0-20 16-36 36-36s36 16 36 36v118z" />
          <path d="M478 880V762c0-20 16-36 36-36s36 16 36 36v118z" />
          <path d="M586 880V762c0-20 16-36 36-36s36 16 36 36v118z" />
        </g>
      </g>

      {/* minaret */}
      <g stroke="#7c4a34" strokeOpacity="0.4" strokeWidth="2">
        <rect x="424" y="300" width="84" height="420" fill={`url(#${wall})`} />
        <rect x="488" y="300" width="20" height="420" fill="#a87b5b" opacity="0.35" stroke="none" />
        <rect x="424" y="300" width="14" height="420" fill="#fff4e2" opacity="0.5" stroke="none" />
        <rect x="410" y="360" width="112" height="16" rx="6" fill="#fdf3e3" />
        <rect x="410" y="470" width="112" height="16" rx="6" fill="#fdf3e3" />
        <rect x="410" y="580" width="112" height="16" rx="6" fill="#fdf3e3" />
        <rect x="404" y="300" width="124" height="14" rx="6" fill="#f3ddc0" />
        <path d="M424 300c0-42 18-64 42-64s42 22 42 64z" fill={`url(#${wallDark})`} />
        <rect x="458" y="218" width="8" height="26" fill="#e8cfae" />
        <path d="M462 196c-10 12-6 22 0 28 6-6 10-16 0-28z" fill="#fdf3e3" />
        <g fill="#6b2f24" opacity="0.6" stroke="none">
          <rect x="450" y="386" width="32" height="54" rx="16" />
          <rect x="450" y="496" width="32" height="54" rx="16" />
        </g>
        <rect x="430" y="700" width="72" height="20" rx="8" fill="#f3ddc0" />
      </g>

      {/* foreground rooftops */}
      <g fill="#2a1012">
        <path d="M0 1010 900 940v260H0z" />
        <path d="M0 1070c120-26 220-30 330-14v144H0z" opacity="0.85" />
        <path d="M520 1044c130-24 250-20 380 4v152H520z" opacity="0.8" />
      </g>
      <g fill="#ffbd7a" opacity="0.5">
        <rect x="96" y="1082" width="26" height="18" rx="3" />
        <rect x="150" y="1096" width="18" height="14" rx="3" />
        <rect x="690" y="1064" width="24" height="16" rx="3" />
        <rect x="748" y="1078" width="16" height="12" rx="3" />
      </g>

      {/* birds */}
      <g fill="none" stroke="#3a1a18" strokeWidth="3" opacity="0.55" strokeLinecap="round">
        <path d="M300 392c8-8 14-8 22 0" />
        <path d="M334 372c7-7 12-7 19 0" />
        <path d="M268 420c6-6 11-6 17 0" />
      </g>

      <rect width="900" height="1200" fill={`url(#${vignette})`} />
    </svg>
  )
}
