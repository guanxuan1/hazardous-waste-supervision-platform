import type { CSSProperties } from 'react'

/** Original diagram is registered to the 1672 × 941 image of the treatment plant. */
export function FacilityDiagram({ style }: { style: CSSProperties }) {
  return (
    <svg style={style} viewBox="0 0 1672 941" fill="none" stroke="currentColor" strokeWidth="1.3">
      <defs>
        <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
          <path d="M0 7V0h7M41 0h7v7m0 34v7h-7M7 48H0v-7" strokeOpacity=".38" />
        </pattern>
      </defs>
      <rect width="1672" height="941" fill="url(#grid)" stroke="none" />
      <g strokeOpacity=".8">
        <ellipse cx="1239" cy="623" rx="424" ry="164" transform="rotate(6 1239 623)" />
        <ellipse cx="1239" cy="623" rx="395" ry="138" transform="rotate(6 1239 623)" />
        <ellipse cx="1239" cy="623" rx="441" ry="180" transform="rotate(6 1239 623)" strokeDasharray="3 8" />
        <path d="M820 567 820 637C824 770 1316 939 1580 797Q1654 761 1658 664M891 667 1521 517L1530 501 893 644Z" />
        <ellipse cx="1111" cy="383" rx="222" ry="49" transform="rotate(2 1111 383)" />
        <ellipse cx="1111" cy="383" rx="237" ry="61" transform="rotate(2 1111 383)" strokeDasharray="3 8" />
        <path d="M890 375 890 406Q891 443 1165 454Q1332 451 1332 415V392M1208 335V295L1314 287 1500 310 1495 360M1209 296 1414 324 1499 311M1414 324V385" />
      </g>
      <g strokeDasharray="7 6" strokeWidth="2" className="traffic">
        <path d="M1675 368 1373 421 1360 457 1230 573 1098 377 922 255 480 255" />
        <path d="M1251 587 1450 737 1559 729 1670 800" />
      </g>
      <g fill="currentColor" stroke="#0d3125" strokeWidth="4">
        <circle cx="1230" cy="573" r="10" />
        <circle cx="1098" cy="377" r="9" />
        <circle cx="1373" cy="421" r="7" />
        <circle cx="922" cy="255" r="6" />
      </g>
    </svg>
  )
}
