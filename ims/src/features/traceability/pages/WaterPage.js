import { waterDesk } from '../../shared/water/desk.js'
export default function WaterPage(c) {
  return waterDesk(c, ['filing', 'agreement', 'annual', 'monthly', 'pickup'])
}
