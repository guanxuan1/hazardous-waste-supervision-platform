import type { modules } from '../content/catalog'
export interface Scene {
  pick: (x: number, y: number) => number
  move: (position: number, immediate?: boolean) => void
  chapter: (value: number, immediate?: boolean) => void
  spin: (radians: number) => void
  dispose: () => void
}
export function mount(
  canvas: HTMLCanvasElement,
  items: typeof modules,
  initial: number,
  chapter: number,
  signal: AbortSignal,
): Promise<Scene | undefined>
