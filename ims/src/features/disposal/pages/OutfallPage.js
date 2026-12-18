import { waterDesk } from '../../shared/water/desk.js'
export default function OutfallPage(c) {
  return waterDesk(c, ['pickup', 'outlet', 'quality'])
}
