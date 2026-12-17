// Single-line geometric lettering in a 100-unit cap height.
const letters: Record<string, [number, string]> = {
  A: [88, 'M5 100L35 5H53L83 100 M17 64H71'],
  B: [77, 'M6 50H41C79 50 79 5 41 5H6V95H44C83 95 83 50 41 50'],
  C: [82, 'M76 31C71 14 61 5 42 5C17 5 6 24 6 50S17 95 42 95Q69 95 76 69'],
  D: [80, 'M6 5H33Q74 5 74 50Q74 95 33 95H6Z'],
  E: [69, 'M68 5H6V95H69M7 50H61'],
  F: [68, 'M68 5H6V100M6 50H60'],
  G: [84, 'M76 31C71 14 61 5 42 5C17 5 6 24 6 50S17 95 42 95Q68 95 75 69L77 55H44M78 55V100'],
  H: [80, 'M6 0V100M74 0V100M6 50H74'],
  I: [54, 'M1 5H53M27 6V94M1 95H53'],
  K: [80, 'M6 0V100M76 3L6 67M34 42L76 97'],
  L: [66, 'M6 0V95H66'],
  M: [103, 'M6 100V5H18L49 94H54L85 5H97V100'],
  N: [82, 'M6 100V5H15L67 95H76V0'],
  O: [88, 'M44 5C18 5 6 25 6 50S18 95 44 95S82 75 82 50S70 5 44 5Z'],
  P: [76, 'M6 100V5H40C80 5 80 56 40 56H6'],
  R: [77, 'M6 100V5H42C80 5 80 51 42 51H6M41 51C70 51 69 56 69 100'],
  S: [75, 'M65 30Q63 5 37 5C-3 5 -2 43 32 47L45 50C82 55 76 95 37 95Q7 95 5 69'],
  T: [77, 'M0 5H77M38.5 5V100'],
  U: [81, 'M6 0V60Q6 95 40.5 95T75 60V0'],
  V: [84, 'M5 0L35 95H49L79 0'],
  W: [113, 'M5 0L24 95H32L53 6H60L81 95H89L108 0'],
}
export function DisplayWord({ word }: { word: string }) {
  if (Array.from(word).some((letter) => !letters[letter])) {
    return (
      <span className="fleet-word" aria-hidden="true">
        {word}
      </span>
    )
  }
  let x = 0
  const glyphs = Array.from(word, (letter, i) => {
    const [width, d] = letters[letter]
    const position = x
    x += width + 12
    return <path d={d} key={i} transform={`translate(${position} 0)`} />
  })
  return (
    <svg viewBox={`0 0 ${x - 12} 100`} fill="none" stroke="currentColor" strokeWidth="9.6" aria-hidden="true">
      {glyphs}
    </svg>
  )
}
