import { platformTable } from '../platform-table.js'
import { messages } from '../resources.js'

export default function MessagesPage(context) {
  return platformTable(context, messages)
}
