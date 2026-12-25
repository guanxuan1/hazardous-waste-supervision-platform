// A single host lives alongside the current workspace, including the fullscreen dispatch screen.
export const waterHubEvent = 'workspace:water'
export type WaterTarget = { kind: string; id?: string; group?: string }

export function openWaterHub(kind: string, id?: string, group?: string) {
  window.dispatchEvent(new CustomEvent<WaterTarget>(waterHubEvent, { detail: { kind, id, group } }))
}
