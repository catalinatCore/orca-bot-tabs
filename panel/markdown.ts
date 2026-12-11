// A small Markdown subset rendered straight to DOM nodes (textContent only, never innerHTML).
// Links open through `onLink` and only for http(s) URLs; anything else stays plain text.

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>()（）\]，。、]+)/g

export function safeUrl(url: string): string | null {
  return /^https?:\/\//i.test(url) ? url : null
}

function inline(text: string, onLink: (url: string) => void): Node[] {
  const out: Node[] = []
  let last = 0
  for (const m of text.matchAll(INLINE)) {
    if (m.index! > last) out.push(document.createTextNode(text.slice(last, m.index)))
    if (m[1]) {
      const c = document.createElement('code')
      c.textContent = m[1].slice(1, -1)
      out.push(c)
    } else if (m[2]) {
      const b = document.createElement('strong')
      b.textContent = m[2].slice(2, -2)
      out.push(b)
    } else {
      const label = m[3] ?? m[5]!
      const url = safeUrl(m[4] ?? m[5]!)
      if (url) {
        const a = document.createElement('a')
        a.textContent = label
        a.title = url
        a.addEventListener('click', (e) => {
          e.preventDefault()
          e.stopPropagation()
          onLink(url)
        })
        out.push(a)
      } else out.push(document.createTextNode(label))
    }
    last = m.index! + m[0].length
  }
  if (last < text.length) out.push(document.createTextNode(text.slice(last)))
  return out
}

export function renderMarkdown(text: string, onLink: (url: string) => void): HTMLElement {
  const root = document.createElement('div')
  root.className = 'md'
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  let para: string[] = []
  let list: HTMLElement | null = null

  const flushPara = () => {
    if (!para.length) return
    const p = document.createElement('p')
    para.forEach((l, i) => {
      if (i) p.append(document.createElement('br'))
      p.append(...inline(l, onLink))
    })
    root.append(p)
    para = []
  }
  const endList = () => (list = null)

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (line.trim().startsWith('```')) {
      flushPara()
      endList()
      const code: string[] = []
      while (++i < lines.length && !lines[i]!.trim().startsWith('```')) code.push(lines[i]!)
      const pre = document.createElement('pre')
      pre.textContent = code.join('\n')
      root.append(pre)
      continue
    }
    const item = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/.exec(line)
    if (item) {
      flushPara()
      const tag = item[1] ? 'OL' : 'UL'
      if (!list || list.tagName !== tag) {
        list = document.createElement(tag.toLowerCase())
        root.append(list)
      }
      const li = document.createElement('li')
      li.append(...inline(item[2]!, onLink))
      list.append(li)
      continue
    }
    if (!line.trim()) {
      flushPara()
      endList()
      continue
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line)
    const quote = /^>\s?(.*)$/.exec(line)
    if (heading || quote) {
      flushPara()
      endList()
      const el = document.createElement(heading ? 'div' : 'blockquote')
      if (heading) el.className = 'h'
      el.append(...inline((heading ?? quote)![1]!, onLink))
      root.append(el)
      continue
    }
    endList()
    para.push(line.trim())
  }
  flushPara()
  return root
}
