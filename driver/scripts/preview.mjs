import { writeFileSync } from 'node:fs'
import { driverPreview } from './bundle.mjs'

writeFileSync(new URL('../preview.html', import.meta.url), driverPreview(true))
console.log('已生成独立离线预览 preview.html')
