// Bot Tabs panel: a vertical, drag-sortable list of each bot's chat tabs with badges, an inline
// preview / approval drawer and quick replies. Data and every action go through the worker.
import type { ActionResult, BoardResponse, BotBoard, NeedsYouItem, PrefsPatch, Tab } from '../src/protocol.ts'
import {
  answerKey,
  applyPatch,
  botPrefs,
  isFolded,
  isUnread,
  moveInOrder,
  orderTabs,
  relativeTime,
  sortByAttention,
  toggle
} from '../src/model.ts'
import { renderMarkdown } from './markdown.ts'
import { CSS as STYLES } from './style.ts'

const QUICK_REPLIES = ['收到', '放行', '先看细节', '继续推进']
const LONG_TEXT = 500

let data: BoardResponse | null = null
let loadError = ''
let query = ''
let openChat: string | null = null
let showFolded = false
let showHistory = false
let refreshing = false
let flash: { ok: boolean; message: string } | null = null
let flashTimer: ReturnType<typeof setTimeout> | undefined
let drag: { bot: string; section: string; id: string } | null = null
const drafts = new Map<string, string>()
const choices = new Map<string, string[]>()
const notes = new Map<string, string>()
const receipts = new Map<string, { ok: boolean; message: string }>()
const busy = new Set<string>()
const expanded = new Set<string>()

// ---------- helpers ----------

type Child = Node | string | null | false | undefined

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener)
    else if (k === 'class') el.className = String(v)
    else if (k === 'value') (el as HTMLInputElement).value = String(v)
    else if (k === 'disabled') (el as HTMLButtonElement).disabled = true
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const c of children) if (c != null && c !== false) el.append(c)
  return el
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

async function call<T>(name: string, input?: unknown): Promise<T> {
  return (await orca.plugin.request(name as never, input as never)) as T
}

function showFlash(result: { ok: boolean; message: string }): void {
  flash = result
  clearTimeout(flashTimer)
  flashTimer = setTimeout(() => {
    flash = null
    render()
  }, 3500)
  render()
}

function openUrl(url: string): void {
  void orca.shell?.openExternal(url).catch((e: unknown) => showFlash({ ok: false, message: errText(e) }))
}

/** First meaningful line of a reply, Markdown marks stripped. */
function firstLine(text: string | null): string {
  if (!text) return ''
  for (const raw of text.split('\n')) {
    const line = raw.replace(/[#>*`|]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[\s─—-]+|[\s─—-]+$/g, '').trim()
    if (line.length > 1) return line
  }
  return ''
}

function matches(tab: Tab, q: string): boolean {
  const hay = [tab.title, tab.lastSaid, tab.lastAsked, ...tab.needsYouItems.flatMap((i) => [i.title, i.question?.gist])]
  return hay.some((s) => s?.toLowerCase().includes(q))
}

function currentBot(): BotBoard | null {
  const bots = data?.board?.bots ?? []
  const selected = data?.prefs.selectedBot
  return bots.find((b) => b.name === selected) ?? bots.find((b) => b.name === 'Bot CTO') ?? bots[0] ?? null
}

function unreadCount(bot: BotBoard): number {
  return data ? bot.tabs.filter((t) => isUnread(t, data!.prefs)).length : 0
}

// ---------- actions ----------

async function load(force = false): Promise<void> {
  refreshing = true
  render()
  try {
    data = await call<BoardResponse>(force ? 'board.refresh' : 'board.get')
    loadError = ''
  } catch (e) {
    loadError = errText(e)
  } finally {
    refreshing = false
    render()
  }
}

async function patchPrefs(patch: PrefsPatch): Promise<void> {
  if (!data) return
  data = { ...data, prefs: applyPatch(data.prefs, patch) }
  render()
  try {
    const r = await call<ActionResult>('prefs.update', patch)
    if (r.prefs && data) data = { ...data, prefs: r.prefs }
  } catch (e) {
    showFlash({ ok: false, message: errText(e) })
  }
}

async function act(key: string, name: string, input: unknown, after?: (r: ActionResult) => void): Promise<void> {
  if (busy.has(key)) return
  busy.add(key)
  render()
  try {
    const r = await call<ActionResult>(name, input)
    if (r.prefs && data) data = { ...data, prefs: r.prefs }
    receipts.set(key, r)
    after?.(r)
  } catch (e) {
    receipts.set(key, { ok: false, message: errText(e) })
  } finally {
    busy.delete(key)
    render()
  }
}

function openTab(bot: string, chatId: string): void {
  void act(`open:${chatId}`, 'tab.open', { bot, chatId }, (r) => showFlash(r))
}

function sendReply(bot: string, tab: Tab): void {
  const key = `reply:${tab.chatId}`
  const text = (drafts.get(key) ?? '').trim()
  if (!text) return showFlash({ ok: false, message: '先输入要发送的内容' })
  void act(key, 'tab.sendReply', { bot, chatId: tab.chatId, text }, (r) => {
    if (r.ok) drafts.delete(key)
  })
}

function sendAnswer(bot: string, tab: Tab, item: NeedsYouItem): void {
  const key = answerKey(item.number, item.question?.eventId)
  const picked = choices.get(key) ?? []
  const decisions = item.question?.decisions ?? []
  const answers = decisions.map((d, i) => ({ question: d.question, answer: picked[i] ?? '' })).filter((a) => a.answer)
  const note = (notes.get(key) ?? '').trim()
  if (answers.length < decisions.length && !note) {
    receipts.set(key, { ok: false, message: decisions.length ? '每个问题都要选一个选项（或写补充说明）' : '请填写批复意见' })
    return render()
  }
  void act(key, 'item.answer', {
    bot,
    chatId: tab.chatId,
    itemNumber: item.number,
    expectedVersion: item.version,
    expectedEventId: item.question?.eventId ?? null,
    answers,
    customNote: note || undefined
  })
}

function dropOn(bot: BotBoard, targetId: string, after: boolean): void {
  if (!drag || !data) return
  const full = orderTabs(bot.tabs, botPrefs(data.prefs, bot.name).order).map((t) => t.chatId)
  const order = moveInOrder(full, drag.id, targetId, after)
  drag = null
  void patchPrefs({ bot: bot.name, order })
}

// ---------- rendering ----------

function renderTop(): HTMLElement {
  const bots = data?.board?.bots ?? []
  const p = data?.prefs
  const sel = currentBot()
  const allMode = p?.viewMode === 'all'
  const counter = (needs: number, unread: number) =>
    needs ? h('span', { class: 'count red' }, String(needs)) : unread ? h('span', { class: 'count orange' }, String(unread)) : null

  const totalNeeds = bots.reduce((n, b) => n + b.needsYouCount, 0)
  const totalUnread = bots.reduce((n, b) => n + unreadCount(b), 0)
  const pills = h(
    'div',
    { class: 'pills' },
    ...bots.map((b) =>
      h(
        'button',
        {
          class: `pill${!allMode && sel?.name === b.name ? ' on' : ''}`,
          title: `${b.name}${b.paused ? '（已暂停）' : ''}：待拍板 ${b.needsYouCount}，未读 ${unreadCount(b)}，运行中 ${b.workingCount}`,
          onClick: () => void patchPrefs({ selectedBot: b.name, viewMode: 'bot' })
        },
        h('span', { class: b.paused ? 'paused' : '' }, b.name),
        counter(b.needsYouCount, unreadCount(b))
      )
    ),
    h(
      'button',
      { class: `pill${allMode ? ' on' : ''}`, title: '所有 Bot 里待拍板 / 未读 / 失败的 Tab', onClick: () => void patchPrefs({ viewMode: 'all' }) },
      '全站待办',
      counter(totalNeeds, totalUnread)
    )
  )

  const errors = data?.board?.errors ?? []
  const generatedAt = data?.board?.generatedAt ?? null
  const toolbar = h(
    'div',
    { class: 'toolbar' },
    h('input', {
      class: 'search',
      type: 'search',
      placeholder: '搜索标题 / 消息 / 事项',
      value: query,
      'data-focus': 'search',
      onInput: (e: Event) => {
        query = (e.target as HTMLInputElement).value
        render()
      }
    }),
    h(
      'button',
      {
        class: `tbtn${p?.sortMode === 'attention' ? ' on' : ''}`,
        title: '手动序：按你拖拽的顺序，绝不乱跳；待办优先：待拍板 / 失败 / 未读排前面',
        onClick: () => void patchPrefs({ sortMode: p?.sortMode === 'attention' ? 'manual' : 'attention' })
      },
      p?.sortMode === 'attention' ? '待办优先' : '手动序'
    ),
    h('button', { class: 'tbtn', title: '立即刷新', onClick: () => void load(true) }, h('span', { class: refreshing ? 'spin' : '' }, '⟳')),
    generatedAt ? h('span', { class: 'meta', 'data-at': String(generatedAt), title: new Date(generatedAt).toLocaleString() }, relativeTime(generatedAt)) : null,
    errors.length ? h('span', { class: 'meta errors', title: errors.join('\n') }, `⚠${errors.length}`) : null
  )
  return h(
    'div',
    { class: 'top' },
    pills,
    toolbar,
    flash ? h('div', { class: `receipt ${flash.ok ? 'ok' : 'err'}` }, flash.message) : null,
    loadError ? h('div', { class: 'receipt err' }, loadError) : null
  )
}

function badges(tab: Tab, botName?: string): HTMLElement[] {
  const p = data!.prefs
  const out: HTMLElement[] = []
  if (botName) out.push(h('span', { class: 'badge b-bot' }, botName))
  if (tab.needsYouItems.length) out.push(h('span', { class: 'badge b-needs' }, `待拍板 ${tab.needsYouItems.length}`))
  if (tab.failed) out.push(h('span', { class: 'badge b-fail' }, '失败'))
  if (isUnread(tab, p)) out.push(h('span', { class: 'badge b-unread' }, '未读'))
  if (tab.working) out.push(h('span', { class: 'badge b-work' }, '运行中'))
  else if ((tab.state === 'waiting' || tab.state === 'blocked') && !tab.needsYouItems.length) out.push(h('span', { class: 'badge b-wait' }, '等你'))
  if (tab.activeWorkers) out.push(h('span', { class: 'badge b-workers', title: `${tab.activeWorkers} 个受管 Worker 运行中` }, `⚙ ${tab.activeWorkers}`))
  return out
}

function clearDropMarks(): void {
  document.querySelectorAll('.drop-before,.drop-after').forEach((n) => n.classList.remove('drop-before', 'drop-after'))
}

type CardOptions = { bot: BotBoard; section: string; draggable: boolean; showBot?: boolean; history?: boolean }

function card(tab: Tab, o: CardOptions): HTMLElement {
  const p = data!.prefs
  const bp = botPrefs(p, o.bot.name)
  const isOpen = openChat === tab.chatId
  const unread = isUnread(tab, p)
  const cls = ['card', isOpen && 'open', tab.needsYouItems.length && 'needs', unread && 'unread', p.lastFocusedChatId === tab.chatId && 'focused', o.history && 'hist']
  const toggleOpen = () => {
    openChat = isOpen ? null : tab.chatId
    render()
  }
  const preview = tab.needsYouItems[0]?.question?.gist || tab.needsYouItems[0]?.title || firstLine(tab.lastSaid) || firstLine(tab.lastAsked)

  const el = h('div', { class: cls.filter(Boolean).join(' '), 'data-id': tab.chatId })
  const handle = h(
    'span',
    {
      class: `handle${o.draggable ? '' : ' off'}`,
      draggable: o.draggable ? 'true' : null,
      title: o.draggable ? '拖动排序' : p.sortMode === 'attention' ? '「待办优先」模式下不可拖拽' : '',
      onDragStart: (e: DragEvent) => {
        drag = { bot: o.bot.name, section: o.section, id: tab.chatId }
        e.dataTransfer?.setData('text/plain', tab.chatId)
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer?.setDragImage(el, 12, 12)
        el.classList.add('dragging')
      },
      onDragEnd: () => {
        drag = null
        render()
      }
    },
    '⋮⋮'
  )
  if (o.draggable) {
    el.addEventListener('dragover', (e) => {
      if (!drag || drag.bot !== o.bot.name || drag.section !== o.section || drag.id === tab.chatId) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const after = e.clientY > r.top + r.height / 2
      clearDropMarks()
      el.classList.add(after ? 'drop-after' : 'drop-before')
    })
    el.addEventListener('dragleave', (e) => {
      // Moving onto the card's own children also fires dragleave; keep the line then.
      if (e.relatedTarget && el.contains(e.relatedTarget as Node)) return
      el.classList.remove('drop-before', 'drop-after')
    })
    el.addEventListener('drop', (e) => {
      if (!drag || drag.bot !== o.bot.name || drag.section !== o.section) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      clearDropMarks()
      dropOn(o.bot, tab.chatId, e.clientY > r.top + r.height / 2)
    })
  }

  const folded = isFolded(tab, bp, data!.collapseAutomations)
  const acts = h(
    'span',
    { class: 'acts' },
    h(
      'button',
      {
        class: 'ibtn',
        title: o.history ? '拉回 Tab 栏并聚焦' : '跳转到此 Tab',
        disabled: busy.has(`open:${tab.chatId}`),
        onClick: () => openTab(o.bot.name, tab.chatId)
      },
      '↗'
    ),
    o.history
      ? null
      : h(
          'button',
          {
            class: `ibtn${bp.pinned.includes(tab.chatId) ? ' on' : ''}`,
            title: bp.pinned.includes(tab.chatId) ? '取消置顶' : '置顶',
            onClick: () => void patchPrefs({ bot: o.bot.name, pinned: toggle(bp.pinned, tab.chatId) })
          },
          bp.pinned.includes(tab.chatId) ? '★' : '☆'
        ),
    o.history
      ? null
      : h(
          'button',
          {
            class: 'ibtn',
            title: folded ? '移出折叠区' : '收进折叠区',
            onClick: () =>
              void patchPrefs(
                folded
                  ? { bot: o.bot.name, folded: bp.folded.filter((x) => x !== tab.chatId), unfolded: [...new Set([...bp.unfolded, tab.chatId])] }
                  : { bot: o.bot.name, folded: [...new Set([...bp.folded, tab.chatId])], unfolded: bp.unfolded.filter((x) => x !== tab.chatId) }
              )
          },
          folded ? '▴' : '▾'
        )
  )

  el.append(
    h(
      'div',
      { class: 'row1' },
      handle,
      h('span', { class: 'title', title: tab.title, onClick: toggleOpen }, tab.title, tab.home ? h('span', { class: 'home-tag' }, 'Home') : null),
      tab.lastActivityAt || tab.updatedAt
        ? h('span', { class: 'ago', 'data-at': String(Math.max(tab.lastActivityAt ?? 0, tab.updatedAt ?? 0)) }, relativeTime(Math.max(tab.lastActivityAt ?? 0, tab.updatedAt ?? 0)))
        : null,
      acts
    ),
    h('div', { class: 'row2', onClick: toggleOpen }, ...badges(tab, o.showBot ? o.bot.name : undefined), h('span', { class: 'preview' }, preview))
  )
  if (isOpen) el.append(drawer(o.bot.name, tab))
  return el
}

function longText(key: string, text: string): HTMLElement {
  const md = renderMarkdown(text, openUrl)
  const long = text.length > LONG_TEXT || text.split('\n').length > 10
  if (!long) return md
  const full = expanded.has(key)
  if (!full) md.classList.add('clamp')
  return h(
    'div',
    {},
    md,
    h(
      'button',
      {
        class: 'link',
        onClick: () => {
          if (full) expanded.delete(key)
          else expanded.add(key)
          render()
        }
      },
      full ? '收起' : '展开全文'
    )
  )
}

function linkLabel(url: string): string {
  const pr = /github\.com\/[^/]+\/([^/]+)\/pull\/(\d+)/.exec(url)
  if (pr) return `PR ${pr[1]}#${pr[2]}`
  const linear = /linear\.app\/[^/]+\/issue\/([A-Z]+-\d+)/.exec(url)
  if (linear) return linear[1]!
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

function needsBlock(bot: string, tab: Tab, item: NeedsYouItem): HTMLElement {
  const key = answerKey(item.number, item.question?.eventId)
  const answered = !!data!.prefs.answeredItems[key]
  const picked = choices.get(key) ?? []
  const receipt = answered && !receipts.get(key)?.ok ? { ok: true, message: '✓ 已发送确认，等待 Bot 处理' } : receipts.get(key)
  const decisions = item.question?.decisions ?? []

  return h(
    'div',
    { class: 'block' },
    h('h4', {}, h('span', { class: 'num' }, `#${item.number}`), h('span', {}, item.title)),
    item.links.length
      ? h('div', { class: 'links' }, ...item.links.map((u) => h('button', { class: 'link', title: u, onClick: () => openUrl(u) }, `${linkLabel(u)} ↗`)))
      : null,
    item.question?.text ? longText(`q:${key}`, item.question.text) : null,
    ...decisions.map((d, di) =>
      h(
        'div',
        { class: 'decision' },
        d.question ? h('div', { class: 'dq' }, d.question) : null,
        h(
          'div',
          { class: 'opts' },
          ...d.replies.map((r) =>
            h(
              'button',
              {
                class: `opt${r.recommended ? ' rec' : ''}${picked[di] === r.label ? ' sel' : ''}`,
                disabled: answered,
                onClick: () => {
                  const next = [...picked]
                  next[di] = picked[di] === r.label ? '' : r.label
                  choices.set(key, next)
                  receipts.delete(key)
                  render()
                }
              },
              h('span', {}, r.label),
              r.recommended ? h('span', { class: 'tag' }, '推荐') : null
            )
          )
        )
      )
    ),
    h('textarea', {
      class: 'note',
      rows: '2',
      placeholder: decisions.length ? '补充说明（选填）' : '批复意见',
      value: notes.get(key) ?? '',
      'data-focus': `note:${key}`,
      disabled: answered,
      onInput: (e: Event) => notes.set(key, (e.target as HTMLTextAreaElement).value)
    }),
    h(
      'div',
      { class: 'btns' },
      h(
        'button',
        { class: 'btn danger', disabled: answered || busy.has(key), onClick: () => sendAnswer(bot, tab, item) },
        busy.has(key) ? '发送中…' : '确认发送'
      ),
      receipt ? h('span', { class: `receipt ${receipt.ok ? 'ok' : 'err'}` }, receipt.message) : null
    )
  )
}

function drawer(bot: string, tab: Tab): HTMLElement {
  const replyKey = `reply:${tab.chatId}`
  const receipt = receipts.get(replyKey)
  const unread = isUnread(tab, data!.prefs)
  return h(
    'div',
    { class: 'drawer' },
    ...tab.needsYouItems.map((item) => needsBlock(bot, tab, item)),
    tab.lastSaid
      ? h('div', { class: 'block' }, h('div', { class: 'blabel' }, h('span', {}, 'Tab 最新回复')), longText(`said:${tab.chatId}`, tab.lastSaid))
      : null,
    tab.lastAsked ? h('details', { class: 'block' }, h('summary', {}, '最近输入 / 触发消息'), longText(`asked:${tab.chatId}`, tab.lastAsked)) : null,
    h(
      'div',
      { class: 'block' },
      h(
        'div',
        { class: 'chips' },
        ...QUICK_REPLIES.map((q) =>
          h(
            'button',
            {
              class: 'chip',
              onClick: () => {
                drafts.set(replyKey, q)
                render()
              }
            },
            q
          )
        )
      ),
      h('textarea', {
        class: 'reply',
        rows: '2',
        placeholder: '快速回复（⌘/Ctrl+Enter 发送）',
        value: drafts.get(replyKey) ?? '',
        'data-focus': replyKey,
        onInput: (e: Event) => drafts.set(replyKey, (e.target as HTMLTextAreaElement).value),
        onKeyDown: (e: KeyboardEvent) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            sendReply(bot, tab)
          }
        }
      }),
      h(
        'div',
        { class: 'btns' },
        h('button', { class: 'btn primary', disabled: busy.has(replyKey), onClick: () => sendReply(bot, tab) }, busy.has(replyKey) ? '发送中…' : '发送'),
        h('button', { class: 'btn', onClick: () => openTab(bot, tab.chatId) }, '跳转 Tab ↗'),
        unread
          ? h('button', { class: 'btn', onClick: () => void act(`ack:${tab.chatId}`, 'tab.ackUnread', { chatId: tab.chatId, at: Date.now() }) }, '标为已阅')
          : null,
        receipt ? h('span', { class: `receipt ${receipt.ok ? 'ok' : 'err'}` }, receipt.message) : null
      )
    )
  )
}

function section(title: string, cards: HTMLElement[], toggleOpen?: { open: boolean; onToggle: () => void }): HTMLElement | null {
  if (!cards.length && !toggleOpen) return null
  const head = h(
    'div',
    { class: `shead${toggleOpen ? ' toggle' : ''}`, onClick: toggleOpen?.onToggle },
    toggleOpen ? (toggleOpen.open ? '▾ ' : '▸ ') : null,
    title
  )
  return h('div', { class: 'section' }, head, ...(toggleOpen && !toggleOpen.open ? [] : cards))
}

function renderBot(bot: BotBoard): HTMLElement[] {
  const p = data!.prefs
  const bp = botPrefs(p, bot.name)
  const q = query.trim().toLowerCase()
  let tabs = orderTabs(bot.tabs, bp.order)
  if (p.sortMode === 'attention') tabs = sortByAttention(tabs, p)
  if (q) tabs = tabs.filter((t) => matches(t, q))
  const canDrag = p.sortMode === 'manual'
  const make = (sectionId: string) => (t: Tab) => card(t, { bot, section: sectionId, draggable: canDrag })

  const pinned = tabs.filter((t) => bp.pinned.includes(t.chatId))
  const rest = tabs.filter((t) => !bp.pinned.includes(t.chatId))
  const folded = rest.filter((t) => isFolded(t, bp, data!.collapseAutomations))
  const active = rest.filter((t) => !isFolded(t, bp, data!.collapseAutomations))
  const history = q ? bot.recentHistory.filter((t) => matches(t, q)) : bot.recentHistory
  const historyOpen = showHistory || !!q

  const out = [
    section(`置顶 · ${pinned.length}`, pinned.map(make('pinned'))),
    section(`活跃 Tab · ${active.length}`, active.map(make('active'))),
    folded.length
      ? section(`自动化 / 已折叠 · ${folded.length}`, folded.map(make('folded')), {
          open: showFolded || !!q,
          onToggle: () => {
            showFolded = !showFolded
            render()
          }
        })
      : null,
    history.length
      ? section(
          `最近历史对话 · ${history.length}`,
          history.map((t) => card(t, { bot, section: 'history', draggable: false, history: true })),
          {
            open: historyOpen,
            onToggle: () => {
              showHistory = !showHistory
              render()
            }
          }
        )
      : null
  ].filter((x): x is HTMLElement => !!x)
  if (!pinned.length && !active.length && !folded.length && !history.length) {
    out.push(h('div', { class: 'empty' }, q ? '没有匹配的 Tab' : '这个 Bot 暂无活跃 Tab'))
  }
  return out
}

function renderAll(): HTMLElement[] {
  const p = data!.prefs
  const q = query.trim().toLowerCase()
  const out: HTMLElement[] = []
  for (const bot of data!.board!.bots) {
    const tabs = sortByAttention(
      bot.tabs.filter((t) => (t.needsYouItems.length || t.failed || isUnread(t, p)) && (!q || matches(t, q))),
      p
    )
    const s = section(
      `${bot.name} · 待拍板 ${bot.needsYouCount} · 未读 ${unreadCount(bot)}`,
      tabs.map((t) => card(t, { bot, section: 'all', draggable: false }))
    )
    if (s) out.push(s)
  }
  if (!out.length) out.push(h('div', { class: 'empty' }, q ? '没有匹配的待办' : '全站清爽：没有待拍板、未读或失败的 Tab'))
  return out
}

function renderList(): HTMLElement {
  const list = h('div', { class: 'list' })
  if (!data?.board) {
    list.append(h('div', { class: 'empty' }, loadError || (refreshing ? '正在读取 Bot 与对话…' : '暂无数据')))
    return list
  }
  const bot = currentBot()
  if (data.prefs.viewMode === 'all') list.append(...renderAll())
  else if (bot) list.append(...renderBot(bot))
  else list.append(h('div', { class: 'empty' }, '没有找到任何 Bot'))
  return list
}

function render(): void {
  if (drag) return
  const app = document.getElementById('app')
  if (!app) return
  const active = document.activeElement as (HTMLElement & { selectionStart?: number | null; selectionEnd?: number | null }) | null
  const focusKey = active?.dataset?.focus
  const selection = focusKey ? [active!.selectionStart ?? null, active!.selectionEnd ?? null] : null
  const scroll = app.querySelector('.list')?.scrollTop ?? 0

  app.replaceChildren(renderTop(), renderList())

  const list = app.querySelector('.list')
  if (list) list.scrollTop = scroll
  if (focusKey) {
    const el = Array.from(app.querySelectorAll<HTMLInputElement>('[data-focus]')).find((n) => n.dataset.focus === focusKey)
    if (el) {
      el.focus()
      if (selection && selection[0] != null) el.setSelectionRange(selection[0], selection[1] ?? selection[0])
    }
  }
}

// ---------- start ----------

const style = document.createElement('style')
style.textContent = STYLES
document.head.append(style)
document.body.append(h('div', { id: 'app' }))

orca.plugin.on('board.changed', (next) => {
  if (!next.board) return void load()
  data = next
  render()
})
orca.on('theme', () => render())

// Relative times tick in place; no full redraw.
setInterval(() => {
  document.querySelectorAll<HTMLElement>('[data-at]').forEach((n) => {
    n.textContent = relativeTime(Number(n.dataset.at))
  })
}, 30_000)

void load()
