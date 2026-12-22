import { OperationPage } from '../../../components/operations/OperationPage'
import type { View } from '../../supervision/operations'
import { ArchiveGallery } from '../ArchiveGallery'
import { isGallery } from '../archives'
import registryRecords from '../registry-records.js'

export default function RegistryPage({ context }: View) {
  if (isGallery(context)) return <ArchiveGallery data={context.data} />
  return <OperationPage context={context} render={registryRecords} />
}
