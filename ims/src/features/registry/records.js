import { editRecord, showRecord } from './record-actions.js'
import { companies } from './resources/companies.js'
import { devices } from './resources/devices.js'
import { sites } from './resources/sites.js'
import { vehicles } from './resources/vehicles.js'

// Global search can open these resources before their list pages are loaded.
const searchable = { companies, vehicles, sites, devices }

export function resourceDetail(k, row, c) {
  showRecord(searchable[k], row, c)
}

export function editSite(r, c) {
  editRecord(sites, r, c)
}
