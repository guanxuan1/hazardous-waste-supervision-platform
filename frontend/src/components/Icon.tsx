const paths = {
  factory: <path d="M3 21V10l6 3V9l6 3 1-9h4l1 18H3Zm4-4h1m3 0h1m3 0h1" />,
  recovery: <path d="M3 10a9 9 0 0 1 15-5l2 2m0-5v5h-5m6 7a9 9 0 0 1-15 5l-2-2m0 5v-5h5m0-5 2 2 4-4" />,
  shield: <path d="m12 2 8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5l8-3Zm-4 9 3 3 5-5" />,
  center: <path d="M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z" />,
  arr: <path d="M4 12h16m-7-7 7 7-7 7" />,
  launch: <path d="M5 19 19 5M6 5h13v13" />,
  account: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  close: <path d="M6 6l12 12M6 18 18 6" />,
  search: (
    <>
      <circle cx="10.4" cy="10.3" r="6.9" />
      <path d="m16 16 5 5" />
    </>
  ),
}

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {paths[name]}
    </svg>
  )
}
