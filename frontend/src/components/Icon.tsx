const paths = {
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
