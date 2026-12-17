export function saveBlob(name, data, type = 'text/plain;charset=utf-8') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export function csv(title, rows) {
  const encode = (x) =>
    '"' +
    String(x ?? '')
      .replace(/^\s*[+=@-]/, "'$&")
      .replaceAll('"', '""') +
    '"'
  saveBlob(
    title + '.csv',
    '\ufeff' + rows.map((row) => row.map(encode).join(',')).join('\r\n'),
    'text/csv;charset=utf-8',
  )
}
