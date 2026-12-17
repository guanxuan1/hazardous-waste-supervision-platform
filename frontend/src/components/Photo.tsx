import { useState } from 'react'

export function Photo({ image, focal, active }: { image: string; focal: number; active: boolean }) {
  const [missing, setMissing] = useState(false)
  return missing ? null : (
    <img
      alt=""
      draggable={false}
      loading="lazy"
      className={active ? 'photo active' : 'photo'}
      src={'/assets/' + image + '.png'}
      style={{ objectPosition: focal + '% center' }}
      onError={() => setMissing(true)}
    />
  )
}
