import { strToU8, zipSync } from 'fflate'

const ns = 'http://schemas.openxmlformats.org/'
const doc = ns + 'officeDocument/2006/relationships'
const rels = ns + 'package/2006/relationships'
const main = ns + 'spreadsheetml/2006/main'
const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
const xml = value => strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + value)
const relationship = (type,target) => xml('<Relationships xmlns="' + rels + '"><Relationship Id="rId1" Type="' +
  doc + '/' + type + '" Target="' + target + '"/></Relationships>')

// Inline strings keep document numbers and leading zeros intact. Never interpret a cell as a formula.
function cell(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return '<c><v>' + value + '</v></c>'
  const safe = String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'')
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  return '<c t="inlineStr"><is><t xml:space="preserve">' + safe + '</t></is></c>'
}

export function workbook(rows) {
  const data = rows.map(row => '<row>' + row.map(cell).join('') + '</row>').join('')
  return zipSync({
    '[Content_Types].xml':xml('<Types xmlns="' + ns + 'package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="' + mime + 'sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="' + mime + 'worksheet+xml"/></Types>'),
    '_rels/.rels':relationship('officeDocument','xl/workbook.xml'),
    'xl/workbook.xml':xml('<workbook xmlns="' + main + '" xmlns:r="' + doc +
      '"><sheets><sheet name="废水台账" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels':relationship('worksheet','worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml':xml('<worksheet xmlns="' + main + '"><sheetViews><sheetView workbookViewId="0">' +
      '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<cols><col min="1" max="' + rows[0].length + '" width="25" customWidth="1"/></cols><sheetData>' +
      data + '</sheetData></worksheet>'),
  })
}
