import { readTile } from '../../analysis/components/dongguanTiles.js'
import { esc } from '../../../components/operations/ui.js'

// The local Dongguan demo tiles and simulated routes share the projection in build-dongguan-detail.py.
// Origin estimated from the route samples. These points must not be treated as survey coordinates.
const center = [113.88568,22.900715]
export function locationEditor(editor) {
  const { address, longitude, latitude } = editor.elements
  const panel = document.createElement('details')
  panel.className = 'ww-group ww-map'
  panel.innerHTML = '<summary>地图选点 · 东莞模拟底图</summary>' +
    '<canvas width="1000" height="740" aria-label="模拟位置，亦可直接填写经纬度"></canvas>' +
    '<small>点击设置模拟位置，键盘可直接填写经纬度。位置仅作示意，未接入地址解析。© OpenStreetMap contributors · ODbL</small>'
  address.parentElement.after(panel)
  const canvas = panel.querySelector('canvas')
  const ctx = canvas.getContext('2d')
  let tiles
  function draw() {
    if (!tiles) return
    ctx.fillStyle = '#13363d'
    ctx.fillRect(0,0,1000,740)
    ctx.strokeStyle = '#58958e'
    for (const t of tiles) {
      if (t.kind === 'district' || t.kind === 'city') ctx.stroke(t.path)
    }
    ctx.font = '19px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#a7cfc7'
    for (const t of tiles) if (t.kind === 'town') ctx.fillText(t.name, t.x0, t.y0)
    if (longitude.value && latitude.value) {
      ctx.beginPath()
      ctx.arc(500+(Number(longitude.value)-center[0])*1220,370-(Number(latitude.value)-center[1])*1324,10,0,Math.PI*2)
      ctx.fillStyle = '#ffe681'
      ctx.fill()
    }
  }
  longitude.oninput = latitude.oninput = draw
  panel.ontoggle = async () => {
    if (!panel.open || tiles) return
    try { tiles = await readTile('city'); draw() }
    catch { panel.querySelector('small').textContent = '本地底图未加载，请直接填写坐标。' }
  }
  canvas.onclick = e => {
    if (!tiles) return
    const box = canvas.getBoundingClientRect()
    longitude.value = (center[0] + ((e.clientX-box.left)/box.width*1000-500)/1220).toFixed(6)
    latitude.value = (center[1] - ((e.clientY-box.top)/box.height*740-370)/1324).toFixed(6)
    draw()
  }
}

export function industryEditor(editor,data) {
  const field = editor.elements.industry
  const names = new Set(['电子科技','检测技术','表面处理','医药研发','精密制造','材料检测',
    ...data.companies.map(r=>r.industry).filter(Boolean)])
  const selector = document.createElement('details')
  selector.className = 'ww-group'
  selector.innerHTML = '<summary>选择行业 · 可多选或在上方补充</summary><div class="ww-checks">' +
    [...names].map(name => '<label><input type="checkbox" value="' + esc(name) + '">' + esc(name) + '</label>').join('') + '</div>'
  field.parentElement.after(selector)
  const values = () => new Set(field.value.split(/[、，,]/).map(s => s.trim()).filter(Boolean))
  const sync = () => selector.querySelectorAll('input').forEach(box => { box.checked = values().has(box.value) })
  selector.onchange = e => {
    const selected = values()
    if (e.target.checked) selected.add(e.target.value)
    else selected.delete(e.target.value)
    field.value = [...selected].join('、')
  }
  field.addEventListener('input',sync)
  sync()
}
