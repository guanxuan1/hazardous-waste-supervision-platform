import type { View } from '../../supervision/operations'
import { ArchiveGallery } from '../ArchiveGallery'

export default function RegistryPage({ context }: View) {
  return <ArchiveGallery data={context.data} />
}
