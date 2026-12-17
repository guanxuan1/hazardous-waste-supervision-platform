const paths = {
  arr: <path d="M4 12h16m-7-7 7 7-7 7" />,
  launch: <path d="M5 19 19 5M6 5h13v13" />,
  layer: <path d="M2 8 12 3 22 8 12 13 2 8Zm0 4 10 5 10-5M2 16l10 5 10-5" />,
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
