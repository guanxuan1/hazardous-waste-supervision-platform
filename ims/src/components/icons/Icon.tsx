import { createElement } from 'react'
import paths from './paths.json'

const shapes: Record<string, unknown[][]> = paths
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      className="glyph"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.75}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {(shapes[name] || shapes.Circle).map(([tag, props], index) =>
        typeof tag === 'string' && props && typeof props === 'object'
          ? createElement(tag, { ...props, key: index })
          : null,
      )}
    </svg>
  )
}
