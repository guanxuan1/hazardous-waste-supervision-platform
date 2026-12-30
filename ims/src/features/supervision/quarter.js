const format=n=>n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:9})
export function totalsFor(rows) {
  const groups=new Map(), seen=new Set()
  for(const r of rows) {
    const line=JSON.stringify([r.companyId,r.lineNo])
    if (seen.has(line)) continue
    seen.add(line)
    const key=JSON.stringify([r.quarter,r.companyId,r.process,r.waterType])
    const g=groups.get(key)||{...r,count:0,low:0,high:0,missing:0}
    g.count++
    if (r.minT==null||r.maxT==null) g.missing++
    else { g.low+=r.minT; g.high+=r.maxT }
    groups.set(key,g)
  }
  return [...groups.values()].map(g=>({...g,range:g.missing?'待补齐 '+g.missing+' 条':format(g.low)+' 至 '+format(g.high)}))
}
