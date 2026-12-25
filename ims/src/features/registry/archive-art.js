// Inline artwork inherits the record palette. IDs must be unique across mounted pages.
let sequence = 0
function illustration(paths, kind = '') {
  const id = 'dossier-art-' + ++sequence
  return `<svg viewBox="0 0 180 118" class="dossier-art ${kind}" aria-hidden="true" fill="none" stroke-linejoin="round" stroke-linecap="round">
    <defs>
      <linearGradient id="${id}" x2="0" y2="1">
        <stop stop-color="currentColor"/><stop offset=".21" stop-color="#ecfbff"/>
        <stop offset=".45" stop-color="currentColor"/><stop offset=".83" stop-color="#263154"/>
        <stop offset="1" stop-color="currentColor" stop-opacity=".7"/>
      </linearGradient>
      <linearGradient id="${id}-glass" x2=".9" y2="1">
        <stop stop-color="currentColor" stop-opacity=".65"/><stop offset=".46" stop-color="#182344"/>
        <stop offset="1" stop-color="currentColor" stop-opacity=".3"/>
      </linearGradient>
    </defs>
    ${paths.replaceAll('@metal', 'url(#' + id + ')').replaceAll('@glass', 'url(#' + id + '-glass)')}
  </svg>`
}

const waterSymbols = {
  有机废水: '<path d="M73 54l12-7 12 7v14l-12 7-12-7zM97 54l11-6M97 68l11 6"/><circle cx="109" cy="47" r="3"/><circle cx="109" cy="75" r="3"/>',
  酸碱废水: '<text x="90" y="70" font-size="25" font-weight="600" text-anchor="middle" stroke="none" fill="currentColor">pH</text>',
  重金属类废水: '<path d="M72 52l18-9 18 9v19l-18 9-18-9zM72 52l18 9 18-9M90 61v19M81 48l18 9v18"/>',
  含油废水: '<path d="M90 42q-18 21 0 23 18-2 0-23zM70 71q5-4 10 0t10 0 10 0 10 0M76 78h28"/>',
  其他: '<circle cx="76" cy="62" r="3"/><circle cx="90" cy="62" r="3"/><circle cx="104" cy="62" r="3"/>',
}

export function waterArt(category) {
  return illustration(`
    <ellipse cx="90" cy="94" rx="71" ry="15" stroke="currentColor" opacity=".25"/>
    <ellipse cx="90" cy="94" rx="51" ry="9" stroke="@metal" opacity=".8"/>
    <path d="M90 5C80 22 54 42 54 61a36 36 0 0 0 72 0C126 42 100 22 90 5Z" fill="@glass" stroke="@metal" stroke-width="2"/>
    <path d="M61 58Q63 46 80 28" stroke="white" stroke-width="3" opacity=".6"/>
    <g stroke="currentColor" stroke-width="2">${waterSymbols[category]}</g>`)
}

export function tanker() {
  const wheels = [38, 61, 143].map(x => `<g transform="translate(${x} 88)">
    <circle r="11" fill="#0a1024" stroke="#8893b0" stroke-width="1.6"/>
    <circle r="7" fill="@metal"/><circle r="4" fill="#263454" stroke="#a4c2e9"/>
    <circle r="2" fill="#d9f6ff"/></g>`).join('')
  return illustration(`
    <path d="M3 101H174M15 106H70M87 106H131" stroke="currentColor" opacity=".4"/>
    <path d="M11 78H165V89H11Z" fill="#222d49" stroke="#768db9"/>
    <rect x="31" y="28" width="65" height="5" rx="2" fill="@metal"/>
    <rect x="17" y="33" width="99" height="47" rx="18" fill="@metal" stroke="#deeefe"/>
    <path d="M18 58H115" stroke="#142544" stroke-width="8"/>
    <path d="M18 58H115" stroke="currentColor" stroke-width="3"/>
    <path d="M36 34V79M95 34V79" stroke="#192340" stroke-width="4"/>
    <path d="M37 34V79M96 34V79" stroke="#c9fbff"/>
    <path d="M68 47L79 58 68 69 57 58Z" fill="#142544" stroke="white"/>
    <path d="M68 51Q58 63 68 64Q78 63 68 51" fill="currentColor"/>
    <path d="M120 81V37Q120 33 124 33H148L159 42 169 66V83H157Q144 64 129 83Z" fill="@metal" stroke="#d1efff"/>
    <path d="M127 42H155L163 61H127Z" fill="#172943" stroke="#edfaff"/>
    <path d="M143 43L131 60H140L152 43Z" fill="currentColor" opacity=".38"/>
    <path d="M149 43V61M130 67H137M154 67H165M157 71H167M126 41V77" stroke="#273659" stroke-width="2"/>
    <path d="M159 77H168" stroke="white" stroke-width="3"/><rect x="158" y="83" width="13" height="6" rx="2" fill="@metal"/>
    <path d="M12 83H22" stroke="#ffad93" stroke-width="4"/>
    <rect x="78" y="82" width="31" height="9" rx="2" fill="@metal"/>${wheels}`, 'fleet-art')
}

export function badge() {
  return illustration(`<g transform="rotate(9 90 62)">
    <rect x="53" y="15" width="84" height="98" rx="10" stroke="currentColor" fill="@glass"/>
    <rect x="49" y="12" width="84" height="98" rx="10" stroke="#e2ddff" fill="#20203c"/>
    <rect x="49" y="12" width="84" height="98" rx="10" fill="@glass"/>
    <path d="M76 22H105" stroke="#090f21" stroke-width="6"/>
    <rect x="84" y="1" width="14" height="23" rx="4" fill="@metal" stroke="#e1e7ff"/>
    <circle cx="91" cy="57" r="25" fill="#10132a" stroke="currentColor"/>
    <circle cx="91" cy="49" r="10" fill="@metal"/>
    <path d="M72 72C76 56 106 56 110 72Q91 89 72 72" fill="@metal"/>
    <path d="M64 91H118M75 98H107" stroke="currentColor" stroke-width="3"/>
    </g>`)
}

export function instrument(value, unit) {
  if (unit !== '%' || value == null || value === '' || !Number.isFinite(+value)) {
    return illustration(`
      <path d="M7 66H173" stroke="currentColor" stroke-width="15" opacity=".46"/>
      <path d="M19 49V82M161 49V82" stroke="#a4cefd" stroke-width="6"/>
      <circle cx="90" cy="60" r="52" fill="@metal" stroke="#cceaff"/>
      <circle cx="90" cy="60" r="45" fill="#101a31" stroke="currentColor" stroke-width="2"/>
      <rect x="57" y="45" width="66" height="28" rx="4" fill="@glass" stroke="currentColor"/>
      <path d="M65 52V66M75 52V66M85 52V66M95 52V66M105 52V66M115 52V66" stroke="#e3f7ff" stroke-width="3"/>
      <path d="M75 84H105M80 33H100" stroke="currentColor" stroke-width="3"/>`)
  }
  const fill = Math.max(0, Math.min(100, +value))
  return illustration(`
    <g transform="translate(90 66)">
      <circle r="57" fill="@glass" stroke="currentColor"/>
      <circle r="51" fill="#0c1327" stroke="#accbfd"/>
      <g transform="rotate(140)">
        <circle r="43" stroke="#31415a" stroke-width="6" pathLength="100" stroke-dasharray="72.22 100"/>
        <circle r="43" stroke="currentColor" stroke-width="6" pathLength="100" stroke-dasharray="${fill * 0.7222} 100"/>
        <circle r="34" stroke="#d6faff" stroke-width="5" pathLength="360" stroke-dasharray="1 9" stroke-linecap="butt"/>
      </g>
      <path transform="rotate(${140 + 2.6 * fill})" d="M-8 -3L40 0 -8 3Z" fill="#ffffff"/>
      <circle r="7" fill="@metal"/><circle r="3" fill="#151e35"/>
      <text y="26" text-anchor="middle" fill="currentColor" font-size="14">%</text>
    </g>`)
}

export function containerArt(packaging) {
  if (/箱/.test(packaging)) return illustration(`
    <path d="M21 36L88 10 159 36 92 62Z" fill="currentColor" fill-opacity=".6" stroke="#f5ffff"/>
    <path d="M21 36L92 62V111L21 84Z" fill="@glass" stroke="currentColor"/>
    <path d="M159 36L92 62V111L159 84Z" fill="#263653" stroke="currentColor"/>
    <path d="M22 46L92 72 158 46M56 23L126 49V97M56 97V49L124 23" stroke="#dbfaff" stroke-width="3"/>`)
  if (!/桶/.test(packaging)) return illustration(`
    <path d="M90 5L145 33V87L90 114 35 87V33Z" fill="@glass" stroke="currentColor" stroke-width="2"/>
    <path d="M90 22L129 42 90 62 51 42Z M51 42V80L90 99 129 80V42M90 62V99" stroke="#e9faff" stroke-width="3"/>`)
  return illustration(`
    <ellipse cx="90" cy="102" rx="54" ry="11" fill="currentColor" opacity=".12"/>
    <g transform="rotate(90 90 60)"><rect x="48" y="19" width="86" height="82" fill="@metal"/></g>
    <ellipse cx="90" cy="18" rx="41" ry="11" fill="@glass" stroke="#f5feff" stroke-width="2"/>
    <ellipse cx="110" cy="17" rx="7" ry="3" fill="#18243b" stroke="currentColor"/>
    ${[40,78,101].map(y=>`<path d="M48 ${y}q42 21 84 0" stroke="#152341" stroke-width="6"/>
    <path d="M48 ${y-2}q42 21 84 0" stroke="#eafcff" stroke-width="2"/>`).join('')}
    <path d="M90 51L105 66 90 81 75 66Z" fill="#152339" stroke="white" stroke-width="1.5"/>
    <path d="M90 56Q77 72 90 74Q103 72 90 56" fill="currentColor"/>`)
}

export function glassware() {
  return illustration(`
    <path d="M21 106H163M46 110H148" stroke="currentColor" opacity=".5"/>
    <path d="M41 32H97M48 32V88Q47 111 69 104H91Q105 103 103 90V32" stroke="#d7f3ff" stroke-width="2" fill="@glass"/>
    <path d="M49 69Q62 75 77 69T102 69V93Q102 103 92 103H60Q49 103 49 93Z" fill="@metal"/>
    <path d="M58 47H74M58 56H67M58 65H74M58 74H67M58 83H74" stroke="#f0ffff" stroke-width="2"/>
    <path d="M110 11H136M116 12V52L88 94Q83 105 97 105H150Q163 105 157 94L130 52V12" fill="@glass" stroke="#defcff" stroke-width="2"/>
    <path d="M92 94L107 70Q115 75 123 71T140 71L155 96Q159 103 149 103H96Q86 103 92 94" fill="@metal"/>
    <path d="M121 20V53L98 90" stroke="#fff" stroke-opacity=".6" stroke-width="3"/>
    <circle cx="118" cy="86" r="4" stroke="white"/><circle cx="127" cy="62" r="3" fill="currentColor"/>
    <circle cx="87" cy="58" r="4" stroke="currentColor"/><circle cx="80" cy="20" r="4" stroke="currentColor"/>`)
}
