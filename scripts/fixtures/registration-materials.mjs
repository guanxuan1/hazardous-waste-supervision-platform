import { crc32, deflateSync } from 'node:zlib'

// Valid, deterministic demonstration files exercise the same screening path as browser uploads.
export function samplePdf(label) {
  const pages = ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 180 100] /Resources <<>> /Contents 4 0 R >>',
    '<< /Length 18 >>\nstream\n10 10 150 70 re S\nendstream']
  let content='%PDF-1.4\n% '+Buffer.from(label).toString('hex')+'\n'
  const offsets = []
  for (const [i, data] of pages.entries()) {
    offsets.push(content.length)
    content+=(i+1)+' 0 obj\n'+data+'\nendobj\n'
  }
  const xref = content.length
  content+='xref\n0 5\n0000000000 65535 f \n'
  for (const offset of offsets) content+=String(offset).padStart(10,'0')+' 00000 n \n'
  return Buffer.from(content+'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF')
}
export const sampleData = purpose => 'data:application/pdf;base64,' + samplePdf(purpose).toString('base64')
export function registrationProofs() {
  return {licenseName:'license.pdf',license:sampleData('business licence'),authorizationName:'authorization.pdf',authorization:sampleData('delegation')}
}
export async function fillRegistrationProofs(field) {
  for (const key of ['license','authorization']) {
    await field(key).setInputFiles({name:key+'.pdf',mimeType:'application/pdf',buffer:samplePdf(key.repeat(500))})
  }
}
export function siteProof(replaced = false) {
  const number = n => { const buf=Buffer.alloc(4);buf.writeUInt32BE(n);return buf }
  const chunk = (type, bytes) => {
    const part=Buffer.concat([Buffer.from(type),bytes])
    return Buffer.concat([number(bytes.length),part,number(crc32(part))])
  }
  const pixels = Buffer.alloc(33*32)
  for(let row=0;row<32;row++) for(let col=0;col<32;col++)
    pixels[row*33+col+1]=replaced && row>=10 && row<=13 && col>=16 && col<=21 ? 0 : col*8
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([number(32),number(32),Buffer.from([8,0,0,0,0])])),
    chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))])
}
export const sitePng = 'data:image/png;base64,' + siteProof().toString('base64')
