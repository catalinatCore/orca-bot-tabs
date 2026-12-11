// Bot Tabs panel: quiet monochrome sidebar with custom icon/color groups, cross-group drag-and-drop,
// recent-activity filtering, inline message preview, one-click confirmation and direct tab focus.
import type {
  ActionResult,
  BoardResponse,
  BotBoard,
  DensityMode,
  FilterMode,
  NeedsYouItem,
  PrefsPatch,
  RecentWindowMins,
  Tab,
  TabGroup
} from '../src/protocol.ts'
import {
  DEFAULT_GROUP_ID,
  activityAt,
  answerKey,
  applyPatch,
  botPrefs,
  cleanSnippet,
  deleteGroupFromList,
  flattenGroupOrder,
  isRecentActive,
  isUnread,
  moveGroupInList,
  moveTabInGroups,
  relativeTime,
  resolveBotGroups,
  sortByRecent
} from '../src/model.ts'
import { GROUP_COLORS, GROUP_ICON_KEYS, svgIcon } from './icons.ts'
import { renderMarkdown } from './markdown.ts'
import { CSS as STYLES } from './style.ts'

const QUICK_REPLIES = ['放行', '收到', '先看细节', '继续推进']
const RECENT_WINDOWS: readonly [RecentWindowMins, string][] = [
  [60, '1 小时内'],
  [180, '3 小时内'],
  [1440, '今天']
]
const LONG_TEXT = 500

type GroupDraft = { name: string; icon: string; color: string }

let data: BoardResponse | null = null
let loadError = ''
let query = ''
let openChat: string | null = null
let showHistory = false
let refreshing = false
let flash: { ok: boolean; message: string } | null = null
let flashTimer: ReturnType<typeof setTimeout> | undefined
let drag: { bot: string; id: string } | null = null

let addingGroup = false
let editingGroupId: string | null = null
let newGroupDraft: GroupDraft = { name: '', icon: 'zap', color: '#d8a35d' }
let editGroupDraft: GroupDraft = { name: '', icon: 'none', color: '' }

const drafts = new Map<string, string>()
const choices = new Map<string, string[]>()
const notes = new Map<string, string>()
const receipts = new Map<string, { ok: boolean; message: string }>()
const busy = new Set<string>()
const expanded = new Set<string>()

// ---------- DOM helpers ----------

type Child = Node | string | null | false | undefined

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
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
  // Orca's plugin.request bridge validates strict JSON (no `undefined` object properties).
  if (input === undefined) return (await orca.plugin.request(name as never)) as T
  const payload = JSON.parse(JSON.stringify(input))
  return (await orca.plugin.request(name as never, payload as never)) as T
}

function showFlash(result: { ok: boolean; message: string }): void {
  flash = result
  clearTimeout(flashTimer)
  flashTimer = setTimeout(() => {
    flash = null
    render()
  }, 3000)
  render()
}

function openUrl(url: string): void {
  void orca.shell?.openExternal(url).catch((e: unknown) => showFlash({ ok: false, message: errText(e) }))
}

function matches(tab: Tab, q: string): boolean {
  const hay = [tab.title, tab.lastSaid, tab.lastAsked, ...tab.needsYouItems.flatMap((i) => [i.title, i.question?.gist])]
  return hay.some((s) => s?.toLowerCase().includes(q))
}

function currentBot(): BotBoard | null {
  const bots = data?.board?.bots ?? []
  const selected = data?.prefs.selectedBot
  return bots.find((b) => b.name === selected) ?? bots[0] ?? null
}

function activeNeeds(tab: Tab): NeedsYouItem[] {
  const answered = data?.prefs.answeredItems ?? {}
  return tab.needsYouItems.filter((it) => !answered[answerKey(it.number, it.question?.eventId)])
}

function tabStats(tabs: Tab[], now = Date.now()) {
  const p = data!.prefs
  let needs = 0
  let unread = 0
  let pending = 0
  let recent = 0
  for (const t of tabs) {
    const tNeeds = activeNeeds(t).length
    const tUnread = isUnread(t, p)
    needs += tNeeds
    if (tUnread) unread++
    if (tNeeds > 0 || t.failed || tUnread) pending++
    if (isRecentActive(t, p.recentWindowMins, now)) recent++
  }
  return { needs, unread, pending, recent, total: tabs.length }
}

function currentGroups(bot: BotBoard): TabGroup[] {
  return resolveBotGroups(bot.tabs, botPrefs(data!.prefs, bot.name), data!.collapseAutomations)
}

// ---------- worker actions ----------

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

function saveBotGroups(botName: string, groups: TabGroup[]): void {
  void patchPrefs({ bot: botName, groups, order: flattenGroupOrder(groups) })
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

function openTab(bot: string, chatId: string, opts?: { fromRow?: boolean }): void {
  const wasOpen = openChat === chatId
  void act(`open:${chatId}`, 'tab.open', { bot, chatId }, (r) => {
    if (opts?.fromRow && r.focused === false) {
      openChat = wasOpen ? null : chatId
      if (wasOpen) return
    }
    showFlash(r)
  })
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
    ...(note ? { customNote: note } : {})
  })
}

function dropTab(bot: BotBoard, toGroupId: string, targetTabId: string | null, after: boolean): void {
  if (!drag || drag.bot !== bot.name || !data) return
  const draggedId = drag.id
  drag = null
  const next = moveTabInGroups(currentGroups(bot), draggedId, toGroupId, targetTabId, after)
  saveBotGroups(bot.name, next)
}

// ---------- rendering: top ----------

function renderTop(): HTMLElement {
  const bots = data?.board?.bots ?? []
  const p = data?.prefs
  const sel = currentBot()
  const allBotsMode = p?.viewMode === 'all'
  const recentMode = p?.filterMode === 'recent'
  const now = Date.now()

  const allTabs = bots.flatMap((b) => b.tabs)
  const allStats = data ? tabStats(allTabs, now) : { needs: 0, unread: 0, pending: 0, recent: 0, total: 0 }
  const activeStats = allBotsMode ? allStats : sel && data ? tabStats(sel.tabs, now) : allStats

  const navBadge = (st: ReturnType<typeof tabStats>) => {
    if (recentMode) return st.recent ? h('span', { class: 'active-cnt' }, String(st.recent)) : null
    if (st.needs) return h('span', { class: 'dot-num' }, String(st.needs))
    if (st.unread) return h('span', { class: 'dot-soft' })
    return null
  }

  const botNav = h(
    'div',
    { class: 'bot-nav' },
    h(
      'button',
      {
        class: `bot-tab${allBotsMode ? ' active' : ''}`,
        title: '跨全部 Bot 查看活跃或待处理 Tab',
        onClick: () => {
          addingGroup = false
          editingGroupId = null
          void patchPrefs({ viewMode: 'all' })
        }
      },
      h('span', {}, '全部'),
      navBadge(allStats)
    ),
    bots.length ? h('span', { class: 'bot-sep' }) : null,
    ...bots.map((b) => {
      const st = tabStats(b.tabs, now)
      return h(
        'button',
        {
          class: `bot-tab${!allBotsMode && sel?.name === b.name ? ' active' : ''}`,
          title: `${b.name}${b.paused ? '（已暂停）' : ''}：待拍板 ${st.needs}，未读 ${st.unread}，活跃 ${st.recent}`,
          onClick: () => {
            addingGroup = false
            editingGroupId = null
            void patchPrefs({ selectedBot: b.name, viewMode: 'bot' })
          }
        },
        h('span', { class: b.paused ? 'paused' : '' }, b.name),
        navBadge(st)
      )
    })
  )

  const errors = data?.board?.errors ?? []
  const generatedAt = data?.board?.generatedAt ?? null
  const toolbar = h(
    'div',
    { class: 'toolbar' },
    h(
      'div',
      { class: 'search-wrap' },
      h('span', { class: 'search-icon' }, svgIcon('search')),
      h('input', {
        class: 'search-input',
        type: 'search',
        placeholder: '搜索 Tab 或消息…',
        value: query,
        'data-focus': 'search',
        onInput: (e: Event) => {
          query = (e.target as HTMLInputElement).value
          render()
        }
      })
    ),
    !allBotsMode && sel
      ? h(
          'button',
          {
            class: `tool-btn${addingGroup ? ' on' : ''}`,
            title: '新建自定义分组',
            onClick: () => {
              addingGroup = !addingGroup
              editingGroupId = null
              newGroupDraft = { name: '', icon: 'zap', color: '#d8a35d' }
              render()
              const inp = document.querySelector<HTMLInputElement>('[data-focus="ge-name"]')
              inp?.focus()
            }
          },
          svgIcon('plus'),
          h('span', {}, '分组')
        )
      : null,
    h(
      'button',
      { class: 'tool-btn', title: '立即刷新', onClick: () => void load(true) },
      h('span', { class: refreshing ? 'spin' : '' }, svgIcon('refresh'))
    ),
    generatedAt
      ? h('span', { class: 'meta', 'data-at': String(generatedAt), title: new Date(generatedAt).toLocaleString() }, relativeTime(generatedAt, now))
      : null,
    errors.length ? h('span', { class: 'meta errors', title: errors.join('\n') }, `⚠${errors.length}`) : null
  )

  const filterMode: FilterMode = p?.filterMode ?? 'all'
  const density: DensityMode = p?.density ?? 'comfort'
  const filterBtn = (mode: FilterMode, label: string, count: number) =>
    h(
      'button',
      {
        class: filterMode === mode ? 'on' : '',
        onClick: () => {
          if (mode === 'recent') {
            addingGroup = false
            editingGroupId = null
          }
          void patchPrefs({ filterMode: mode })
        }
      },
      label,
      h('span', { class: 'cnt' }, String(count))
    )

  const subbar = h(
    'div',
    { class: 'subbar' },
    h(
      'div',
      { class: 'seg' },
      filterBtn('all', '全部', activeStats.total),
      filterBtn('recent', '最近活跃', activeStats.recent),
      filterBtn('pending', '待处理', activeStats.pending)
    ),
    h(
      'div',
      { class: 'seg' },
      h('button', { class: density === 'comfort' ? 'on' : '', onClick: () => void patchPrefs({ density: 'comfort' }) }, '舒适'),
      h('button', { class: density === 'compact' ? 'on' : '', onClick: () => void patchPrefs({ density: 'compact' }) }, '紧凑')
    )
  )

  const recentBar =
    filterMode === 'recent'
      ? h(
          'div',
          { class: 'recent-bar' },
          h('span', {}, '按最近活跃排序 · 隐藏静默项'),
          h(
            'div',
            { class: 'win-btns' },
            ...RECENT_WINDOWS.map(([mins, label]) =>
              h(
                'button',
                {
                  class: `win-btn${(p?.recentWindowMins ?? 60) === mins ? ' on' : ''}`,
                  onClick: () => void patchPrefs({ recentWindowMins: mins })
                },
                label
              )
            )
          )
        )
      : null

  return h(
    'div',
    { class: 'top' },
    botNav,
    toolbar,
    subbar,
    recentBar,
    flash ? h('div', { class: `flash${flash.ok ? '' : ' err'}` }, flash.message) : null,
    loadError ? h('div', { class: 'flash err' }, loadError) : null
  )
}

// ---------- rendering: group editor ----------

function renderGroupEditor(bot: BotBoard, mode: 'new' | 'edit', groups: TabGroup[], target?: TabGroup): HTMLElement {
  const draft = mode === 'new' ? newGroupDraft : editGroupDraft
  const idx = target ? groups.findIndex((g) => g.id === target.id) : -1
  const preview = h('span', { class: 'ge-preview', style: draft.color ? `color:${draft.color}` : 'color:var(--bt-muted)' })
  const pSvg = draft.icon && draft.icon !== 'none' ? svgIcon(draft.icon) : null
  preview.append(pSvg ?? '无')

  const persistEdit = () => {
    if (mode !== 'edit' || !target) return
    const next = groups.map((g) =>
      g.id === target.id ? { ...g, name: draft.name.trim() || g.name, icon: draft.icon, color: draft.color } : g
    )
    saveBotGroups(bot.name, next)
  }

  const commit = () => {
    if (mode === 'new') {
      const name = draft.name.trim()
      if (!name) return showFlash({ ok: false, message: '先输入分组名称' })
      const created: TabGroup = {
        id: `g-${Date.now().toString(36)}`,
        name,
        icon: draft.icon === 'none' ? '' : draft.icon,
        color: draft.color,
        collapsed: false,
        tabIds: []
      }
      // Insert before automation group if it sits at the end.
      const autoIdx = groups.findIndex((g) => g.id === 'automation')
      const next = [...groups]
      if (autoIdx >= 0) next.splice(autoIdx, 0, created)
      else next.push(created)
      addingGroup = false
      saveBotGroups(bot.name, next)
      showFlash({ ok: true, message: `已创建分组「${name}」，可拖入 Tab` })
    } else {
      persistEdit()
      editingGroupId = null
      render()
    }
  }

  const colorLabel = GROUP_COLORS.find((c) => c.id === draft.color)?.label ?? '默认中性'

  return h(
    'div',
    { class: 'group-editor' },
    h(
      'div',
      { class: 'ge-row' },
      preview,
      h('input', {
        class: 'ge-input',
        type: 'text',
        placeholder: mode === 'new' ? '分组名称，如：前端 / 后端 / 运维' : '分组名称',
        value: draft.name,
        'data-focus': 'ge-name',
        onInput: (e: Event) => {
          draft.name = (e.target as HTMLInputElement).value
          if (mode === 'edit' && target && draft.name.trim()) {
            const nameEl = document.querySelector(`.group[data-group="${target.id}"] .group-name`)
            if (nameEl) nameEl.textContent = draft.name.trim()
          }
        },
        onKeyDown: (e: KeyboardEvent) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          } else if (e.key === 'Escape') {
            addingGroup = false
            editingGroupId = null
            render()
          }
        }
      })
    ),
    h(
      'div',
      {},
      h('div', { class: 'ge-label' }, h('span', {}, '分组文字与图标颜色'), h('span', {}, colorLabel)),
      h(
        'div',
        { class: 'color-grid' },
        ...GROUP_COLORS.map((c) =>
          h(
            'button',
            {
              class: `swatch${c.id ? '' : ' none'}${draft.color === c.id ? ' on' : ''}`,
              title: c.label,
              style: c.hex ? `background:${c.hex}` : '',
              onClick: () => {
                draft.color = c.id
                if (mode === 'edit') persistEdit()
                else render()
              }
            },
            c.id ? '' : '∅'
          )
        )
      )
    ),
    h(
      'div',
      {},
      h('div', { class: 'ge-label' }, h('span', {}, '分组小图标')),
      h(
        'div',
        { class: 'icon-grid' },
        ...GROUP_ICON_KEYS.map((k) => {
          const selected = (draft.icon || 'none') === k
          return h(
            'button',
            {
              class: `ipick${selected ? ' on' : ''}`,
              title: k === 'none' ? '无图标' : k,
              style: selected && draft.color ? `color:${draft.color}` : '',
              onClick: () => {
                draft.icon = k === 'none' ? '' : k
                if (mode === 'edit') persistEdit()
                else render()
              }
            },
            k === 'none' ? '无' : svgIcon(k)
          )
        })
      )
    ),
    h(
      'div',
      { class: 'ge-foot' },
      h(
        'div',
        { class: 'ge-move' },
        mode === 'edit' && target
          ? h(
              'button',
              {
                class: 'btn-ghost',
                disabled: idx <= 0,
                onClick: () => saveBotGroups(bot.name, moveGroupInList(groups, target.id, -1))
              },
              '↑ 上移'
            )
          : h('span', { class: 'meta' }, '创建后可直接拖入 Tab'),
        mode === 'edit' && target
          ? h(
              'button',
              {
                class: 'btn-ghost',
                disabled: idx < 0 || idx >= groups.length - 1,
                onClick: () => saveBotGroups(bot.name, moveGroupInList(groups, target.id, 1))
              },
              '↓ 下移'
            )
          : null
      ),
      h(
        'div',
        { class: 'btn-group' },
        h(
          'button',
          {
            class: 'btn-ghost',
            onClick: () => {
              addingGroup = false
              editingGroupId = null
              render()
            }
          },
          '关闭'
        ),
        h('button', { class: 'btn-primary', onClick: commit }, mode === 'new' ? '创建' : '完成')
      )
    )
  )
}

// ---------- rendering: tab card & drawer ----------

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
        class: 'text-action',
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
  const decisions = item.question?.decisions ?? []
  let picked = choices.get(key)
  if (!picked && decisions.length) {
    // Pre-select recommended choice gently so confirming is effortless while still requiring explicit Confirm click.
    picked = decisions.map((d) => d.replies.find((r) => r.recommended)?.label ?? '')
    choices.set(key, picked)
  }
  const curPicked = picked ?? []
  const receipt = answered && !receipts.get(key)?.ok ? { ok: true, message: '已发送确认，等待 Bot 处理 ✓' } : receipts.get(key)

  return h(
    'div',
    { class: 'decision-card' },
    h('div', { class: 'decision-head' }, h('span', { class: 'decision-num' }, `#${item.number}`), h('span', {}, item.title)),
    item.links.length
      ? h('div', { class: 'link-row' }, ...item.links.map((u) => h('button', { class: 'link-chip', title: u, onClick: () => openUrl(u) }, `${linkLabel(u)} ↗`)))
      : null,
    item.question?.text ? longText(`q:${key}`, item.question.text) : null,
    ...decisions.map((d, di) =>
      h(
        'div',
        {},
        d.question ? h('div', { class: 'decision-q' }, d.question) : null,
        h(
          'div',
          { class: 'opt-list' },
          ...d.replies.map((r) => {
            const selected = curPicked[di] === r.label
            return h(
              'button',
              {
                class: `opt-item${selected ? ' selected' : ''}`,
                disabled: answered,
                onClick: () => {
                  const next = [...curPicked]
                  next[di] = selected ? '' : r.label
                  choices.set(key, next)
                  receipts.delete(key)
                  render()
                }
              },
              h('span', { class: 'opt-left' }, h('span', { class: 'radio' }), h('span', {}, r.label)),
              r.recommended ? h('span', { class: 'rec-tag' }, '推荐') : null
            )
          })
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
      { class: 'btn-row' },
      h(
        'div',
        { class: 'btn-group' },
        h(
          'button',
          { class: 'btn-primary', disabled: answered || busy.has(key), onClick: () => sendAnswer(bot, tab, item) },
          busy.has(key) ? '发送中…' : answered ? '已发送确认 ✓' : '确认并发送'
        ),
        receipt ? h('span', { class: `receipt${receipt.ok ? '' : ' err'}` }, receipt.message) : null
      ),
      h('button', { class: 'btn-ghost', onClick: () => openTab(bot, tab.chatId) }, '跳转原 Tab ↗')
    )
  )
}

function drawer(bot: string, tab: Tab): HTMLElement {
  const replyKey = `reply:${tab.chatId}`
  const receipt = receipts.get(replyKey)
  const unread = isUnread(tab, data!.prefs)
  const at = activityAt(tab)
  return h(
    'div',
    { class: 'drawer' },
    ...tab.needsYouItems.map((item) => needsBlock(bot, tab, item)),
    tab.lastSaid
      ? h(
          'div',
          { class: 'msg-box' },
          h('div', { class: 'msg-label' }, h('span', {}, '最新回复'), at ? h('span', {}, relativeTime(at)) : null),
          longText(`said:${tab.chatId}`, tab.lastSaid)
        )
      : null,
    tab.lastAsked
      ? h('details', { class: 'msg-box' }, h('summary', {}, '最近输入 / 触发消息'), longText(`asked:${tab.chatId}`, tab.lastAsked))
      : null,
    h(
      'div',
      { class: 'reply-box' },
      h(
        'div',
        { class: 'quick-chips' },
        ...QUICK_REPLIES.map((q) =>
          h(
            'button',
            {
              class: 'qchip',
              onClick: () => {
                drafts.set(replyKey, q)
                render()
                document.querySelector<HTMLTextAreaElement>(`[data-focus="${replyKey}"]`)?.focus()
              }
            },
            q
          )
        )
      ),
      h('textarea', {
        class: 'reply',
        rows: '2',
        placeholder: '直接回复此 Tab（⌘/Ctrl+Enter 发送）',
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
        { class: 'btn-row' },
        h(
          'div',
          { class: 'btn-group' },
          h('button', { class: 'btn-primary', disabled: busy.has(replyKey), onClick: () => sendReply(bot, tab) }, busy.has(replyKey) ? '发送中…' : '发送'),
          unread
            ? h('button', { class: 'text-action', onClick: () => void act(`ack:${tab.chatId}`, 'tab.ackUnread', { chatId: tab.chatId, at: Date.now() }) }, '标为已阅')
            : null,
          receipt ? h('span', { class: `receipt${receipt.ok ? '' : ' err'}` }, receipt.message) : null
        ),
        h('button', { class: 'text-action', onClick: () => openTab(bot, tab.chatId) }, '打开 Tab ↗')
      )
    )
  )
}

type CardOpts = { bot: BotBoard; groupId: string; draggable: boolean; showBot?: boolean; history?: boolean }

function tabCard(tab: Tab, o: CardOpts): HTMLElement {
  const p = data!.prefs
  const isOpen = openChat === tab.chatId
  const needs = activeNeeds(tab)
  const unread = isUnread(tab, p)
  const at = activityAt(tab)
  const hot = at > 0 && Date.now() - at <= p.recentWindowMins * 60_000
  const dotCls = needs.length ? 'needs' : tab.working ? 'working' : unread ? 'unread' : 'quiet'
  const wrapCls = [
    'tab-wrap',
    isOpen && 'open',
    needs.length && 'is-needs',
    unread && 'is-unread',
    p.lastFocusedChatId === tab.chatId && 'is-focused',
    o.history && 'hist'
  ]
    .filter(Boolean)
    .join(' ')

  const snippet =
    cleanSnippet(needs[0]?.question?.gist || needs[0]?.title || null) ||
    cleanSnippet(tab.lastSaid) ||
    cleanSnippet(tab.lastAsked)

  const wrap = h('div', { class: wrapCls, 'data-id': tab.chatId })
  const grip = o.draggable
    ? h(
        'span',
        {
          class: 'drag-grip',
          draggable: 'true',
          title: '拖动排序或跨组移动',
          onDragStart: (e: DragEvent) => {
            drag = { bot: o.bot.name, id: tab.chatId }
            e.dataTransfer?.setData('text/plain', tab.chatId)
            if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer?.setDragImage(wrap, 16, 16)
            wrap.classList.add('dragging')
          },
          onDragEnd: () => {
            drag = null
            document.querySelectorAll('.dragging,.drop-before,.drop-after,.drop-group').forEach((n) =>
              n.classList.remove('dragging', 'drop-before', 'drop-after', 'drop-group')
            )
            render()
          }
        },
        '⋮⋮'
      )
    : null

  if (o.draggable) {
    wrap.addEventListener('dragover', (e) => {
      if (!drag || drag.bot !== o.bot.name || drag.id === tab.chatId) return
      e.preventDefault()
      const r = wrap.getBoundingClientRect()
      const after = e.clientY > r.top + r.height / 2
      document.querySelectorAll('.drop-before,.drop-after,.drop-group').forEach((n) =>
        n.classList.remove('drop-before', 'drop-after', 'drop-group')
      )
      wrap.classList.add(after ? 'drop-after' : 'drop-before')
    })
    wrap.addEventListener('dragleave', (e) => {
      if (e.relatedTarget && wrap.contains(e.relatedTarget as Node)) return
      wrap.classList.remove('drop-before', 'drop-after')
    })
    wrap.addEventListener('drop', (e) => {
      if (!drag || drag.bot !== o.bot.name || drag.id === tab.chatId) return
      e.preventDefault()
      e.stopPropagation()
      const r = wrap.getBoundingClientRect()
      const after = e.clientY > r.top + r.height / 2
      document.querySelectorAll('.drop-before,.drop-after,.drop-group').forEach((n) =>
        n.classList.remove('drop-before', 'drop-after', 'drop-group')
      )
      dropTab(o.bot, o.groupId, tab.chatId, after)
    })
  }

  const toggleDrawer = (e: Event) => {
    e.stopPropagation()
    openChat = isOpen ? null : tab.chatId
    render()
  }

  const clickRow = (e: Event) => {
    const t = e.target as HTMLElement | null
    if (t?.closest('button') || t?.closest('.drag-grip')) return
    openTab(o.bot.name, tab.chatId, { fromRow: true })
  }

  const row = h(
    'div',
    { class: 'tab-row', title: o.history ? '点击拉回并跳转该对话；点右侧箭头预览' : '点击跳转该对话；点右侧箭头预览', onClick: clickRow },
    h('div', { class: 'left-slot' }, h('span', { class: `status-dot ${dotCls}` }), grip),
    h(
      'div',
      { class: 'tab-body' },
      h(
        'div',
        { class: 'tab-line1' },
        o.showBot ? h('span', { class: 'pill-bot' }, o.bot.name) : null,
        h('span', { class: 'tab-title', title: tab.title }, tab.title),
        tab.home ? h('span', { class: 'pill-tag' }, 'Home') : null,
        tab.failed ? h('span', { class: 'pill-tag' }, '失败') : null,
        tab.activeWorkers ? h('span', { class: 'pill-tag', title: `${tab.activeWorkers} 个子 Worker 运行中` }, `⚙ ${tab.activeWorkers}`) : null,
        needs.length
          ? h(
              'button',
              { class: 'pill-needs', title: '展开待拍板事项并确认', onClick: toggleDrawer },
              needs.length > 1 ? `待拍板 ${needs.length}` : '待拍板'
            )
          : null,
        h(
          'div',
          { class: 'tab-right' },
          at ? h('span', { class: `tab-time${hot ? ' hot' : ''}`, 'data-at': String(at) }, relativeTime(at)) : null,
          h(
            'span',
            { class: `row-actions${isOpen ? ' always' : ''}` },
            h(
              'button',
              {
                class: `icon-xs preview-chev${isOpen ? ' open' : ''}`,
                title: isOpen ? '收起预览' : '展开预览与快捷回复',
                onClick: toggleDrawer
              },
              svgIcon('chev')
            )
          )
        )
      ),
      snippet ? h('div', { class: 'tab-snippet' }, snippet) : null
    )
  )

  wrap.append(row)
  if (isOpen) wrap.append(drawer(o.bot.name, tab))
  return wrap
}

// ---------- rendering: list views ----------

function renderGroupedBot(bot: BotBoard): HTMLElement[] {
  const p = data!.prefs
  const q = query.trim().toLowerCase()
  const groups = currentGroups(bot)
  const byId = new Map(bot.tabs.map((t) => [t.chatId, t]))
  const out: HTMLElement[] = []

  if (addingGroup) out.push(renderGroupEditor(bot, 'new', groups))

  const filterTab = (t: Tab) => {
    if (p.filterMode === 'pending' && activeNeeds(t).length === 0 && !t.failed && !isUnread(t, p)) return false
    if (q && !matches(t, q)) return false
    return true
  }

  const wrapGroups = h('div', { class: 'groups' })
  for (const g of groups) {
    const memberTabs = g.tabIds.map((id) => byId.get(id)).filter((t): t is Tab => !!t)
    const visibleTabs = memberTabs.filter(filterTab)
    const isEditing = editingGroupId === g.id
    const collapsed = g.collapsed && !q && p.filterMode !== 'pending' && !isEditing
    const gNeeds = memberTabs.reduce((n, t) => n + activeNeeds(t).length, 0)

    const groupEl = h('div', {
      class: `group${collapsed ? ' collapsed' : ''}${isEditing ? ' editing' : ''}`,
      'data-group': g.id,
      style: g.color ? `--g-color:${g.color}` : ''
    })

    const bindDropZone = (zone: HTMLElement) => {
      zone.addEventListener('dragover', (e) => {
        if (!drag || drag.bot !== bot.name) return
        e.preventDefault()
        document.querySelectorAll('.drop-before,.drop-after,.drop-group').forEach((n) =>
          n.classList.remove('drop-before', 'drop-after', 'drop-group')
        )
        groupEl.classList.add('drop-group')
      })
      zone.addEventListener('dragleave', (e) => {
        if (e.relatedTarget && groupEl.contains(e.relatedTarget as Node)) return
        groupEl.classList.remove('drop-group')
      })
      zone.addEventListener('drop', (e) => {
        if (!drag || drag.bot !== bot.name) return
        e.preventDefault()
        e.stopPropagation()
        groupEl.classList.remove('drop-group')
        dropTab(bot, g.id, null, true)
      })
    }

    const head = h(
      'div',
      { class: 'group-head' },
      h(
        'div',
        {
          class: 'group-left',
          onClick: () => {
            const next = groups.map((x) => (x.id === g.id ? { ...x, collapsed: !x.collapsed } : x))
            saveBotGroups(bot.name, next)
          }
        },
        svgIcon('chev', 'chev'),
        g.icon && g.icon !== 'none' ? h('span', { class: 'g-ico' }, svgIcon(g.icon)) : null,
        h('span', { class: 'group-name' }, g.name),
        h('span', { class: 'group-count' }, String(visibleTabs.length)),
        collapsed && gNeeds ? h('span', { class: 'group-pending' }, `待拍板 ${gNeeds}`) : null
      ),
      h(
        'div',
        { class: 'group-ops' },
        h(
          'button',
          {
            class: 'icon-xs',
            title: '编辑分组名称、图标与颜色',
            onClick: (e: Event) => {
              e.stopPropagation()
              if (editingGroupId === g.id) {
                editingGroupId = null
              } else {
                addingGroup = false
                editingGroupId = g.id
                editGroupDraft = { name: g.name, icon: g.icon || '', color: g.color || '' }
              }
              render()
            }
          },
          svgIcon('edit')
        ),
        g.id !== DEFAULT_GROUP_ID
          ? h(
              'button',
              {
                class: 'icon-xs',
                title: '删除分组（Tab 退回「默认」）',
                onClick: (e: Event) => {
                  e.stopPropagation()
                  if (editingGroupId === g.id) editingGroupId = null
                  saveBotGroups(bot.name, deleteGroupFromList(groups, g.id))
                  showFlash({ ok: true, message: `已删除「${g.name}」，Tab 已退回「默认」` })
                }
              },
              '×'
            )
          : null
      )
    )
    bindDropZone(head)
    groupEl.append(head)

    if (isEditing) groupEl.append(renderGroupEditor(bot, 'edit', groups, g))

    const body = h('div', { class: 'group-list' })
    if (visibleTabs.length === 0) {
      const emptyBox = h('div', { class: 'group-empty' }, q || p.filterMode === 'pending' ? '无匹配 Tab' : '把 Tab 拖到这里')
      bindDropZone(emptyBox)
      body.append(emptyBox)
    } else {
      for (const tab of visibleTabs) body.append(tabCard(tab, { bot, groupId: g.id, draggable: true }))
    }
    groupEl.append(body)
    wrapGroups.append(groupEl)
  }

  // Optional recent history section (collapsed unless searching or toggled)
  const history = q ? bot.recentHistory.filter((t) => matches(t, q)) : bot.recentHistory
  if (history.length && p.filterMode !== 'pending') {
    const hOpen = showHistory || !!q
    const hGroup = h(
      'div',
      { class: `group${hOpen ? '' : ' collapsed'}` },
      h(
        'div',
        { class: 'group-head' },
        h(
          'div',
          {
            class: 'group-left',
            onClick: () => {
              showHistory = !showHistory
              render()
            }
          },
          svgIcon('chev', 'chev'),
          h('span', { class: 'group-name' }, '最近历史对话'),
          h('span', { class: 'group-count' }, String(history.length))
        )
      ),
      h('div', { class: 'group-list no-drag' }, ...history.map((t) => tabCard(t, { bot, groupId: 'history', draggable: false, history: true })))
    )
    wrapGroups.append(hGroup)
  }

  out.push(wrapGroups)
  return out
}

function renderFlatRecentOrAll(): HTMLElement[] {
  const p = data!.prefs
  const bots = data!.board!.bots
  const q = query.trim().toLowerCase()
  const now = Date.now()
  const targetBots = p.viewMode === 'all' ? bots : currentBot() ? [currentBot()!] : []

  const pairs: { bot: BotBoard; tab: Tab }[] = []
  for (const bot of targetBots) {
    for (const tab of bot.tabs) {
      if (p.filterMode === 'recent' && !isRecentActive(tab, p.recentWindowMins, now)) continue
      if (p.filterMode === 'pending' && activeNeeds(tab).length === 0 && !tab.failed && !isUnread(tab, p)) continue
      if (q && !matches(tab, q)) continue
      pairs.push({ bot, tab })
    }
  }

  const orderedTabs = sortByRecent(pairs.map((x) => x.tab))
  const botOf = new Map(pairs.map((x) => [x.tab.chatId, x.bot]))

  if (orderedTabs.length === 0) {
    const msg =
      p.filterMode === 'recent'
        ? '该时间窗内没有活跃的 Tab'
        : p.filterMode === 'pending'
          ? '清爽：没有待拍板、未读或失败的 Tab'
          : '没有匹配的 Tab'
    return [h('div', { class: 'empty' }, msg)]
  }

  const showBot = p.viewMode === 'all'
  return [
    h(
      'div',
      { class: 'groups no-drag' },
      ...orderedTabs.map((tab) => tabCard(tab, { bot: botOf.get(tab.chatId)!, groupId: 'flat', draggable: false, showBot }))
    )
  ]
}

function renderList(): HTMLElement {
  const list = h('div', { class: 'list' })
  if (!data?.board) {
    list.append(h('div', { class: 'empty' }, loadError || (refreshing ? '正在读取 Bot 与对话…' : '暂无数据')))
    return list
  }
  const p = data.prefs
  if (p.viewMode === 'all' || p.filterMode === 'recent') {
    list.append(...renderFlatRecentOrAll())
  } else {
    const bot = currentBot()
    if (bot) list.append(...renderGroupedBot(bot))
    else list.append(h('div', { class: 'empty' }, '没有找到任何 Bot'))
  }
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

  app.className = data?.prefs.density === 'compact' ? 'compact' : ''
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

setInterval(() => {
  const now = Date.now()
  document.querySelectorAll<HTMLElement>('[data-at]').forEach((n) => {
    n.textContent = relativeTime(Number(n.dataset.at), now)
  })
}, 30_000)

void load()
