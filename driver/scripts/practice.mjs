import {mkdirSync, writeFileSync} from 'node:fs'
import {driverPreview} from './bundle.mjs'

const dir = new URL('../.preview/', import.meta.url)
mkdirSync(dir, {recursive:true})
writeFileSync(new URL('driver-practice.html', dir), driverPreview())
console.log('双击 driver/.preview/driver-practice.html 可打开王磊的收运任务。')
