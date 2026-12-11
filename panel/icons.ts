// Crisp linear SVG icons and a restrained low-saturation color palette for custom group headers.

export type GroupColorOption = { id: string; label: string; hex: string }

export const GROUP_COLORS: readonly GroupColorOption[] = [
  { id: '', label: '默认中性', hex: '' },
  { id: '#7aa2f7', label: '雾蓝', hex: '#7aa2f7' },
  { id: '#6cc494', label: '松绿', hex: '#6cc494' },
  { id: '#d8a35d', label: '暖琥珀', hex: '#d8a35d' },
  { id: '#a98df0', label: '淡紫', hex: '#a98df0' },
  { id: '#dc7c8d', label: '柔玫', hex: '#dc7c8d' },
  { id: '#5bb4bf', label: '青灰', hex: '#5bb4bf' },
  { id: '#b8a389', label: '暖沙', hex: '#b8a389' }
]

export const GROUP_ICON_KEYS = [
  'none',
  'inbox',
  'folder',
  'server',
  'phone',
  'layout',
  'cpu',
  'globe',
  'shield',
  'zap',
  'terminal',
  'star',
  'layers',
  'bot'
] as const

type SvgSpec = { paths?: string[]; rects?: [number, number, number, number, number?][]; circles?: [number, number, number, boolean?][] }

const SPECS: Record<string, SvgSpec> = {
  search: { circles: [[7, 7, 4.5]], paths: ['M10.5 10.5L14 14'] },
  plus: { paths: ['M8 3.5v9M3.5 8h9'] },
  chev: { paths: ['M4.5 6.25L8 9.75l3.5-3.5'] },
  edit: { paths: ['M11.3 2.7a1.4 1.4 0 0 1 2 2L5.8 12.2 3 13l.8-2.8 7.5-7.5Z'] },
  refresh: { paths: ['M13 8a5 5 0 1 1-1.3-3.4M13 2.8v2.7h-2.7'] },
  inbox: { paths: ['M2.5 9.2 4 3.5h8l1.5 5.7v3.3a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V9.2Z', 'M2.5 9.2h3.2l1 1.6h2.6l1-1.6h3.2'] },
  folder: { paths: ['M2.2 4.5A1.3 1.3 0 0 1 3.5 3.2h2.7l1.3 1.5h5a1.3 1.3 0 0 1 1.3 1.3v5.5a1.3 1.3 0 0 1-1.3 1.3h-9a1.3 1.3 0 0 1-1.3-1.3V4.5Z'] },
  server: { rects: [[2.5, 2.5, 11, 4.5, 1.2], [2.5, 9, 11, 4.5, 1.2]], circles: [[5, 4.75, 0.6, true], [5, 11.25, 0.6, true]] },
  phone: { rects: [[4.5, 2, 7, 12, 1.5]], paths: ['M7 11.5h2'] },
  layout: { rects: [[2.3, 2.8, 11.4, 10.4, 1.5]], paths: ['M2.3 6.2h11.4M6.5 6.2v7'] },
  cpu: { rects: [[4.5, 4.5, 7, 7, 1.2]], paths: ['M6.5 2v2.5M9.5 2v2.5M6.5 11.5V14M9.5 11.5V14M2 6.5h2.5M2 9.5h2.5M11.5 6.5H14M11.5 9.5H14'] },
  globe: { circles: [[8, 8, 5.6]], paths: ['M2.6 8h10.8', 'M8 2.4c1.6 1.5 2.4 3.4 2.4 5.6S9.6 12.1 8 13.6C6.4 12.1 5.6 10.2 5.6 8S6.4 3.9 8 2.4Z'] },
  shield: { paths: ['M8 2.2 13 4.2v3.6c0 3-2 4.9-5 6-3-1.1-5-3-5-6V4.2L8 2.2Z'] },
  zap: { paths: ['M9 2 3.8 9h4L7 14l5.2-7h-4L9 2Z'] },
  terminal: { paths: ['m3 5 3 3-3 3M8 11h5'] },
  star: { paths: ['m8 2.3 1.7 3.5 3.8.5-2.8 2.7.7 3.8L8 11l-3.4 1.8.7-3.8L2.5 6.3l3.8-.5L8 2.3Z'] },
  layers: { paths: ['m8 2.5 5.5 3L8 8.5l-5.5-3 5.5-3Z', 'm2.5 8 5.5 3 5.5-3', 'm2.5 10.5 5.5 3 5.5-3'] },
  bot: { rects: [[3, 4.5, 10, 8, 2]], paths: ['M8 2v2.5'], circles: [[6.2, 8.3, 0.7, true], [9.8, 8.3, 0.7, true]] }
}

const NS = 'http://www.w3.org/2000/svg'

/** Builds a clean inline SVG element via DOM nodes (zero innerHTML). */
export function svgIcon(name: string, className = ''): SVGSVGElement | null {
  const spec = SPECS[name]
  if (!spec) return null
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', '0 0 16 16')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.5')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  if (className) svg.setAttribute('class', className)
  for (const d of spec.paths ?? []) {
    const p = document.createElementNS(NS, 'path')
    p.setAttribute('d', d)
    svg.append(p)
  }
  for (const [x, y, w, h, rx] of spec.rects ?? []) {
    const r = document.createElementNS(NS, 'rect')
    r.setAttribute('x', String(x))
    r.setAttribute('y', String(y))
    r.setAttribute('width', String(w))
    r.setAttribute('height', String(h))
    if (rx) r.setAttribute('rx', String(rx))
    svg.append(r)
  }
  for (const [cx, cy, r, filled] of spec.circles ?? []) {
    const c = document.createElementNS(NS, 'circle')
    c.setAttribute('cx', String(cx))
    c.setAttribute('cy', String(cy))
    c.setAttribute('r', String(r))
    if (filled) {
      c.setAttribute('fill', 'currentColor')
      c.setAttribute('stroke', 'none')
    }
    svg.append(c)
  }
  return svg
}
