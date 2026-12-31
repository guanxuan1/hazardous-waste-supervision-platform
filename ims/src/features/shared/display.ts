/** Names shown in the interface omit the demo marker while source records keep it intact. */
export function displayName(value: unknown): string {
  return typeof value === 'string' ? value.replace(/[（(]模拟[）)]$/, '') : value == null ? '' : String(value)
}
