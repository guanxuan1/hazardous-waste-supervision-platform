import { strToU8, zipSync } from 'fflate'
import { type Cell, title, note } from './declaration'
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const escapeXML = (v: string) =>
  v
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
function paragraph(text: string, size = 20, bold = false, center = false) {
  const body = escapeXML(text)
    .split('\n')
    .map((v) => '<w:t xml:space="preserve">' + v + '</w:t>')
    .join('<w:br/>')
  return `<w:p><w:pPr><w:spacing w:before="80" w:after="80" w:line="320" w:lineRule="auto"/><w:jc w:val="${center ? 'center' : 'left'}"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:eastAsia="Microsoft YaHei"/>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr>${body}</w:r></w:p>`
}
export function makeDocx({ rows, source }: { rows: Cell[][]; source: string }) {
  const borders = ['top', 'bottom', 'left', 'right', 'insideH', 'insideV']
    .map((s) => '<w:' + s + ' w:val="single" w:sz="6" w:color="364941"/>')
    .join('')
  const body = rows
    .map(
      (row) =>
        '<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="750"/></w:trPr>' +
        row
          .map(
            (c) =>
              `<w:tc><w:tcPr><w:tcW w:w="${c.span * 2440}" w:type="dxa"/><w:gridSpan w:val="${c.span}"/><w:shd w:fill="E1EDD9"/><w:vAlign w:val="center"/></w:tcPr>${paragraph(c.text, 20, c.label)}</w:tc>`,
          )
          .join('') +
        '</w:tr>',
    )
    .join('')
  const document =
    xml +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraph(title, 30, true, true)}
    <w:tbl><w:tblPr><w:tblW w:w="9760" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr>
      <w:tblGrid>${'<w:gridCol w:w="2440"/>'.repeat(4)}</w:tblGrid>${body}</w:tbl>
    ${paragraph(note)}${paragraph(source, 18)}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:left="1073" w:right="1073" w:bottom="1200" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>`
  return zipSync({
    '[Content_Types].xml': strToU8(
      xml +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    '_rels/.rels': strToU8(
      xml +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    'word/document.xml': strToU8(document),
  })
}
