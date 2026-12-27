import { resolveVoltages } from '../voltageGraph.js'
import { supportsLogic } from '../logicVoltage.js'
import sharp from 'sharp'
import { documentLimits } from '../model.js'

const ink = '#111827', accent = '#1d4ed8', border = '#d1d5db'
const color = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : null
const coordinate = value => Number.isFinite(value) ? Math.max(-1e6, Math.min(1e6, value)) : 0
export function escapeMarkup(value) {
  return String(value).replace(/[\x00-\x1f]/g, ' ').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}
function text(x, y, content, size, max, weight = 500, fill = ink, anchor = 'start', italic = false) {
  const chars = Array.from(String(content).slice(0, max * 2 + 1))
  const label = chars.length > max ? chars.slice(0, max - 1).join('') + '…' : chars.join('')
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-weight="${weight}" font-size="${size}" fill="${fill}" font-style="${italic ? 'italic' : 'normal'}">${escapeMarkup(label)}</text>`
}
function cube(x, y, size, stroke = accent) {
  return `<g transform="translate(${x} ${y}) scale(${size / 40})" fill="none" stroke="${stroke}" stroke-width="3.6" stroke-linejoin="round">
    <path d="M20 2 37 11V29L20 38 3 29V11Z M3 11 20 20 37 11 M20 20V38"/></g>`
}
function layout(node, graph) {
  const { block, annotation } = node
  const keys = new Set(node.visibleProperties || [])
  const props = Object.entries(block.properties || {}).filter(([key]) => keys.has(key) && !['notes','url','urls'].includes(key))
  const top = 86 + (props.length ? 12 + props.length * 22 : 0)
  const ports = new Map(block.ports.map((port, i) => [port.id, { ...port, reading: graph.port(node.id, port.id), y: top + 16 + i * 32 }]))
  return { block, annotation, props, ports, top, x: coordinate(node.position.x), y: coordinate(node.position.y),
    width: annotation?.width || 220, height: annotation?.height || top + ports.size * 32 }
}
function hardware(node, image, detail) {
  const { height, block, ports, props, top } = node
  const bg = color(block.color) || '#f3f4f6'
  const [r,g,b] = bg.match(/\w\w/g).map(v => parseInt(v, 16))
  const fg = r * .299 + g * .587 + b * .114 < 142 ? '#ffffff' : ink
  let svg = `<rect width="220" height="${height}" rx="12" fill="#fff" stroke="${border}" stroke-width="1.6"/>
    <path d="M0 52V12Q0 0 12 0H208Q220 0 220 12V52Z" fill="${bg}"/>`
  svg += image ? `<image x="10" y="10" width="32" height="32" xlink:href="${image}"/>` : cube(13,14,24,block.color ? fg : accent)
  svg += text(49,32,block.name,15,17,700,fg)
  if (!detail) return svg
  svg += text(12,74,block.model || block.function,12,27,500,'#4b5563')
  props.forEach(([k,v],i) => {
    const y = 105 + i * 22
    svg += text(12,y,k,12,12) + text(208,y,typeof v === 'string' ? v : JSON.stringify(v),12,13,700,ink,'end')
  })
  for (const port of ports.values()) {
    const { y, direction, protocol } = port
    svg += `<path d="M0 ${y - 16}h220" stroke="${border}"/>` + text(110,y+4,port.label,12,10,600,ink,'middle')
    for (const side of [0,220]) {
      if (side ? direction === 'in' : direction === 'out') continue
      svg += `<circle cx="${side}" cy="${y}" r="5" fill="${color(port.color) || accent}" stroke="white" stroke-width="1.5"/>`
      const range = port.voltageRange
      const power = port.protocol.trim() === 'POWER'
      const reading = power ? port.reading.power : port.reading.logic
      const inherited = power ? port.voltage === undefined : !!port.logicVoltageFrom
      const marker = port.reading.fault ? '⚠' : port.reading.unverified ? '?' : port.reading.mismatch ? '≠' : port.reading.incomplete ? '⚠'
        : reading.status === 'cycle' ? '↻' : reading.status === 'conflict' ? '⇄'
        : reading.status === 'range' ? '⚠' : inherited && reading.value !== undefined ? '↳' : ''
      const voltage = reading.value !== undefined ? marker + reading.value + ' V'
        : marker || (power && !side && range ? `${range.min}–${range.max} V` : power || supportsLogic(port) ? '? V' : '')
      const x = side ? 208 : 12, anchor = side ? 'end' : 'start'
      svg += text(x, voltage ? y-2 : y+4, protocol, 10, 7, 700, accent, anchor)
      if (voltage) svg += text(x, y+10, voltage, voltage.length > 8 ? 8 : 10, 12, 600, ink, anchor)
    }
  }
  return svg
}
function annotation({ annotation: a, width, height }, image, index) {
  if (a.kind === 'image') return image ? `<image width="${width}" height="${height}" xlink:href="${image}"/>` :
    `<rect width="${width}" height="${height}" fill="#f4f5f7" rx="6"/>`
  const font = a.fontSize, limit = Math.max(1, Math.floor(width / (font * .58)))
  const anchor = a.align === 'center' ? 'middle' : a.align === 'right' ? 'end' : 'start'
  const x = anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0
  const lines = []
  for (let line of a.text.split('\n')) {
    while (line.length > limit) {
      const cut = line.lastIndexOf(' ', limit) > 0 ? line.lastIndexOf(' ', limit) : limit
      lines.push(line.slice(0,cut))
      line = line.slice(cut).trimStart()
    }
    lines.push(line)
  }
  const rows = lines.slice(0,Math.ceil(height / (font * 1.25))).map((line,i) =>
    text(x,font * (1 + i * 1.25),line,font,limit,a.fontWeight,color(a.color) || ink,anchor,a.italic))
  return `<clipPath id="note${index}"><rect width="${width}" height="${height}"/></clipPath><g clip-path="url(#note${index})">${rows.join('')}</g>`
}

// Resolve only authorized local gallery content. Never pass arbitrary URLs or SVG from YAML to the renderer.
async function pictures(nodes, load, scale) {
  const result = new Map()
  let pixels = 0
  // Resolve large annotations before icons when the same image occurs at different sizes.
  const area = n => n.annotation ? n.width * n.height : 0
  for (const node of [...nodes].sort((a,b) => area(b) - area(a))) {
    const match = /^\/api\/images\/([a-f0-9-]{36})\/content$/.exec(node.block.image)
    if (!match || result.has(match[1])) continue
    const width = node.annotation ? Math.max(1,Math.min(1100,Math.ceil(node.width * scale))) : 64
    const height = node.annotation ? Math.max(1,Math.min(500,Math.ceil(node.height * scale))) : 64
    if (result.size >= 24 || pixels + width * height > 2000000) continue
    pixels += width * height
    result.set(match[1], null)
    try {
      const { data, mime } = await load(match[1])
      if (!['image/png','image/jpeg','image/webp'].includes(mime)) continue
      const png = await sharp(data, { limitInputPixels: documentLimits.imagePixels }).resize(width,height,{ fit: 'inside' }).png().timeout({ seconds: 2 }).toBuffer()
      result.set(match[1], 'data:image/png;base64,' + png.toString('base64'))
    } catch (err) {
      if (err.status !== 404) throw err
    }
  }
  return result
}

export async function renderDiagram(doc, load) {
  const graph = resolveVoltages(doc)
  const nodes = new Map(doc.nodes.map(n => [n.id, layout(n, graph)]))
  const list = [...nodes.values()]
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  function include(x,y) {
    left = Math.min(left,x)
    right = Math.max(right,x)
    top = Math.min(top,y)
    bottom = Math.max(bottom,y)
  }
  for (const n of list) {
    include(n.x,n.y)
    include(n.x+n.width,n.y+n.height)
  }
  const wires = []
  for (const edge of doc.edges) {
    const a = nodes.get(edge.source), b = nodes.get(edge.target)
    const out = a?.ports.get(edge.sourcePort), input = b?.ports.get(edge.targetPort)
    if (!out || !input) continue
    const x1 = a.x+a.width, y1 = a.y+out.y, x2 = b.x, y2 = b.y+input.y
    const x = coordinate(edge.route?.x ?? (x1+x2)/2), y = coordinate(edge.route?.y ?? y2), end = coordinate(edge.route?.targetX ?? x2)
    include(x,y)
    include(end,y)
    const status = graph.edges.get(edge.id)?.status
    const pending = status === 'unverified' || status === 'unknown' || status === 'incomplete'
    const fault = status && status !== 'resolved' && !pending
    const stroke = fault ? '#be2433' : pending ? '#a35b04' : color(out.color) || color(input.color) || accent
    const dash = fault ? '7 3' : pending ? '2 4' : 'none'
    wires.push(`<path d="M${x1} ${y1}H${x}V${y}H${end}V${y2}H${x2}" fill="none" stroke="${stroke}" stroke-dasharray="${dash}" stroke-linejoin="round"/>`)
  }
  const scale = list.length ? Math.min(2,1090/(right-left),455/(bottom-top)) : 1
  const images = await pictures(list,load,scale)
  const detail = scale >= .28 && list.reduce((n,b) => n+b.ports.size,0) <= 1500
  // Bound the SVG input even when a large photo is duplicated hundreds of times.
  let remaining = 6_000_000
  const blocks = list.map((node,i) => {
    const data = images.get(node.block.image?.split('/')[3])
    const image = data && data.length <= remaining ? data : null
    if (image) remaining -= image.length
    return `<g transform="translate(${node.x} ${node.y})">${node.annotation ? annotation(node,image,i) : hardware(node,image,detail)}</g>`
  })
  const diagram = list.length ? `<g transform="translate(600 369) scale(${scale}) translate(${-(left+right)/2} ${-(top+bottom)/2})">
    <g stroke-width="${Math.max(2.5,1.5/scale)}">${wires.join('')}</g>${blocks.join('')}</g>` : cube(524,285,152)
  const titleSize = Math.min(38, Math.floor(920 / Math.max(1, Array.from(doc.name).slice(0,44)
    .reduce((sum,c) => sum + (/[MW@]|[^\u0000-\u00ff]/.test(c) ? 1.1 : /[A-Z]/.test(c) ? .82 : .66), 0))))
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630" font-family="DejaVu Sans, sans-serif">
    <defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="12" cy="12" r="1.35" fill="#d1d5db"/></pattern></defs>
    <rect width="1200" height="630" fill="#ffffff"/><rect y="104" width="1200" height="526" fill="url(#grid)"/>
    <rect width="1200" height="104" fill="white"/><path d="M0 104H1200" stroke="${border}" stroke-width="2"/>
    ${text(45,66,doc.name,titleSize,44,700)}
    ${cube(1005,30,44)}${text(1061,64,'Sugar',32,5,700)}
    ${diagram}</svg>`
  return sharp(Buffer.from(svg)).png({ palette: true, colours: 192, effort: 3 }).timeout({ seconds: 5 }).toBuffer()
}
