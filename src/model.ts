// Pure helpers shared by the worker and the panel: prefs, groups, ordering, filtering, unread acks.
import type {
  BotPrefs,
  DensityMode,
  FilterMode,
  NeedsYouItem,
  Prefs,
  PrefsPatch,
  RecentWindowMins,
  SortMode,
  Tab,
  TabGroup,
  ViewMode
} from './protocol.ts'

export const ANSWER_TTL_MS = 7 * 24 * 3600 * 1000
export const DEFAULT_GROUP_ID = 'default'
export const AUTO_GROUP_ID = 'automation'

export function defaultPrefs(): Prefs {
  return {
    selectedBot: null,
    viewMode: 'bot',
    sortMode: 'manual',
    filterMode: 'all',
    recentWindowMins: 60,
    density: 'comfort',
    bots: {},
    ackedUnreadAt: {},
    lastFocusedChatId: null,
    answeredItems: {}
  }
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const numbers = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {}
  if (v && typeof v === 'object') for (const [k, n] of Object.entries(v)) if (typeof n === 'number') out[k] = n
  return out
}

const VALID_HEX = /^#[0-9a-f]{3,8}$/i

export function normalizeGroups(raw: unknown): TabGroup[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: TabGroup[] = []
  for (const g of raw) {
    if (!g || typeof g !== 'object') continue
    const o = g as Record<string, unknown>
    const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : ''
    if (!id || seen.has(id)) continue
    seen.add(id)
    const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim() : id === DEFAULT_GROUP_ID ? '默认' : id
    const icon = typeof o.icon === 'string' && /^[a-z0-9_-]{0,24}$/i.test(o.icon) ? o.icon : ''
    const color = typeof o.color === 'string' && VALID_HEX.test(o.color.trim()) ? o.color.trim() : ''
    out.push({
      id,
      name,
      icon,
      color,
      collapsed: o.collapsed === true,
      tabIds: [...new Set(strings(o.tabIds))]
    })
  }
  return out
}

const RECENT_WINDOWS = new Set<number>([60, 180, 1440])

/** Whatever storage held, as a complete Prefs. */
export function normalizePrefs(raw: unknown): Prefs {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const bots: Record<string, BotPrefs> = {}
  if (p.bots && typeof p.bots === 'object') {
    for (const [name, b] of Object.entries(p.bots as Record<string, Record<string, unknown>>)) {
      bots[name] = {
        order: strings(b?.order),
        pinned: strings(b?.pinned),
        folded: strings(b?.folded),
        unfolded: strings(b?.unfolded),
        groups: normalizeGroups(b?.groups)
      }
    }
  }
  const filterMode: FilterMode = p.filterMode === 'recent' || p.filterMode === 'pending' ? p.filterMode : 'all'
  const recentWindowMins: RecentWindowMins =
    typeof p.recentWindowMins === 'number' && RECENT_WINDOWS.has(p.recentWindowMins)
      ? (p.recentWindowMins as RecentWindowMins)
      : 60
  const density: DensityMode = p.density === 'compact' ? 'compact' : 'comfort'
  return {
    selectedBot: typeof p.selectedBot === 'string' ? p.selectedBot : null,
    viewMode: p.viewMode === 'all' ? 'all' : 'bot',
    sortMode: p.sortMode === 'attention' ? 'attention' : 'manual',
    filterMode,
    recentWindowMins,
    density,
    bots,
    ackedUnreadAt: numbers(p.ackedUnreadAt),
    lastFocusedChatId: typeof p.lastFocusedChatId === 'string' ? p.lastFocusedChatId : null,
    answeredItems: numbers(p.answeredItems)
  }
}

export function botPrefs(prefs: Prefs, bot: string): BotPrefs {
  return prefs.bots[bot] ?? { order: [], pinned: [], folded: [], unfolded: [], groups: [] }
}

export function applyPatch(prefs: Prefs, patch: PrefsPatch): Prefs {
  const next: Prefs = { ...prefs, bots: { ...prefs.bots } }
  if (patch.selectedBot !== undefined) next.selectedBot = patch.selectedBot
  if (patch.viewMode === 'bot' || patch.viewMode === 'all') next.viewMode = patch.viewMode as ViewMode
  if (patch.sortMode === 'manual' || patch.sortMode === 'attention') next.sortMode = patch.sortMode as SortMode
  if (patch.filterMode === 'all' || patch.filterMode === 'recent' || patch.filterMode === 'pending') {
    next.filterMode = patch.filterMode
  }
  if (typeof patch.recentWindowMins === 'number' && RECENT_WINDOWS.has(patch.recentWindowMins)) {
    next.recentWindowMins = patch.recentWindowMins as RecentWindowMins
  }
  if (patch.density === 'comfort' || patch.density === 'compact') next.density = patch.density
  if (patch.bot) {
    const b = { ...botPrefs(prefs, patch.bot) }
    if (patch.order) b.order = strings(patch.order)
    if (patch.pinned) b.pinned = strings(patch.pinned)
    if (patch.folded) b.folded = strings(patch.folded)
    if (patch.unfolded) b.unfolded = strings(patch.unfolded)
    if (patch.groups) b.groups = normalizeGroups(patch.groups)
    next.bots[patch.bot] = b
  }
  return next
}

/** Newest activity Orca reports for a tab. */
export function activityAt(tab: Tab): number {
  return Math.max(tab.lastActivityAt ?? 0, tab.updatedAt ?? 0)
}

/** Unread, unless acknowledged here after its last activity. */
export function isUnread(tab: Tab, prefs: Prefs): boolean {
  if (!tab.unread) return false
  const acked = prefs.ackedUnreadAt[tab.chatId]
  return acked === undefined || activityAt(tab) > acked
}

/** Active right now (working / live workers) or had activity within the last `windowMins` minutes. */
export function isRecentActive(tab: Tab, windowMins: number, now = Date.now()): boolean {
  if (tab.working || tab.activeWorkers > 0) return true
  const at = activityAt(tab)
  return at > 0 && now - at <= windowMins * 60_000
}

/** Newest activity first, with live working tabs pinned at the very top. */
export function sortByRecent(tabs: Tab[]): Tab[] {
  return tabs
    .map((t, i) => ({ t, i }))
    .sort(
      (a, b) =>
        Number(b.t.working) - Number(a.t.working) ||
        Number(b.t.activeWorkers > 0) - Number(a.t.activeWorkers > 0) ||
        activityAt(b.t) - activityAt(a.t) ||
        a.i - b.i
    )
    .map((x) => x.t)
}

/** Folded: by hand, or an automation while automations collapse; needs-you or failed always float up. */
export function isFolded(tab: Tab, bp: BotPrefs, collapseAutomations: boolean): boolean {
  if (tab.needsYouItems.length > 0 || tab.failed) return false
  if (bp.folded.includes(tab.chatId)) return true
  return collapseAutomations && tab.automation && !bp.unfolded.includes(tab.chatId)
}

/** Tabs in the person's order; tabs it does not name keep Orca's order after them. */
export function orderTabs(tabs: Tab[], order: string[]): Tab[] {
  const rank = new Map(order.map((id, i) => [id, i]))
  return tabs
    .map((t, i) => ({ t, i }))
    .sort((a, b) => (rank.get(a.t.chatId) ?? order.length + a.i) - (rank.get(b.t.chatId) ?? order.length + b.i))
    .map((x) => x.t)
}

export function attentionScore(tab: Tab, prefs: Prefs): number {
  return (tab.needsYouItems.length > 0 ? 8 : 0) + (tab.failed ? 4 : 0) + (isUnread(tab, prefs) ? 2 : 0) + (tab.working ? 1 : 0)
}

/** Stable: equal scores keep the manual order. */
export function sortByAttention(tabs: Tab[], prefs: Prefs): Tab[] {
  return tabs
    .map((t, i) => ({ t, i, s: attentionScore(t, prefs) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.t)
}

/** `full` is every tab id of the bot as currently ordered; moves `dragged` next to `target`. */
export function moveInOrder(full: string[], dragged: string, target: string, after: boolean): string[] {
  if (dragged === target) return full
  const rest = full.filter((id) => id !== dragged)
  const at = rest.indexOf(target)
  if (at < 0) return full
  rest.splice(after ? at + 1 : at, 0, dragged)
  return rest
}

/**
 * Resolves a bot's live tabs into ordered groups.
 * - Guarantees a built-in `default` group so new or unassigned tabs always have a home.
 * - Preserves explicit user groups, icon, soft color and per-group tab order.
 * - Any tab not placed in a group yet lands in `automation` (if it's an automation tab and
 *   collapsing is on, unless it needs-you/failed) or in `default`.
 */
export function resolveBotGroups(tabs: Tab[], bp: BotPrefs, collapseAutomations: boolean): TabGroup[] {
  const ordered = orderTabs(tabs, bp.order)
  const liveIds = new Set(ordered.map((t) => t.chatId))
  const byId = new Map(ordered.map((t) => [t.chatId, t]))

  const groups: TabGroup[] = bp.groups.map((g) => ({ ...g, tabIds: [] }))
  let def = groups.find((g) => g.id === DEFAULT_GROUP_ID)
  if (!def) {
    def = { id: DEFAULT_GROUP_ID, name: '默认', icon: 'inbox', color: '', collapsed: false, tabIds: [] }
    groups.unshift(def)
  }

  // Place tabs already assigned to user groups (keeping only live tabs, no duplicates).
  const placed = new Set<string>()
  for (const saved of bp.groups) {
    const target = groups.find((g) => g.id === saved.id)
    if (!target) continue
    for (const id of saved.tabIds) {
      if (!liveIds.has(id) || placed.has(id)) continue
      const tab = byId.get(id)!
      // Critical automation alerts float out of a collapsed automation group into default.
      if (target.id === AUTO_GROUP_ID && target.collapsed && (tab.needsYouItems.length > 0 || tab.failed)) {
        def.tabIds.push(id)
      } else {
        target.tabIds.push(id)
      }
      placed.add(id)
    }
  }

  // Place remaining (new or ungrouped) live tabs.
  const remaining = ordered.filter((t) => !placed.has(t.chatId))
  let autoGroup = groups.find((g) => g.id === AUTO_GROUP_ID)
  for (const t of remaining) {
    const goAuto = collapseAutomations && t.automation && t.needsYouItems.length === 0 && !t.failed && !bp.unfolded.includes(t.chatId)
    if (goAuto) {
      if (!autoGroup) {
        autoGroup = { id: AUTO_GROUP_ID, name: '自动化', icon: 'cpu', color: '', collapsed: true, tabIds: [] }
        groups.push(autoGroup)
      }
      autoGroup.tabIds.push(t.chatId)
    } else {
      def.tabIds.push(t.chatId)
    }
    placed.add(t.chatId)
  }

  // Respect legacy pinned order at top of default group when no custom groups existed yet.
  if (bp.groups.length === 0 && bp.pinned.length > 0) {
    const pinSet = new Set(bp.pinned)
    def.tabIds = [...def.tabIds.filter((id) => pinSet.has(id)), ...def.tabIds.filter((id) => !pinSet.has(id))]
  }

  return groups
}

/** Moves a tab within a group or across groups; opens the target group if it was collapsed. */
export function moveTabInGroups(
  groups: TabGroup[],
  draggedId: string,
  toGroupId: string,
  targetTabId: string | null,
  after: boolean
): TabGroup[] {
  if (draggedId === targetTabId) return groups
  const next = groups.map((g) => ({ ...g, tabIds: g.tabIds.filter((id) => id !== draggedId) }))
  const target = next.find((g) => g.id === toGroupId)
  if (!target) return groups
  target.collapsed = false
  if (!targetTabId) {
    target.tabIds.push(draggedId)
  } else {
    const idx = target.tabIds.indexOf(targetTabId)
    if (idx < 0) target.tabIds.push(draggedId)
    else target.tabIds.splice(after ? idx + 1 : idx, 0, draggedId)
  }
  return next
}

/** Swaps a group up (-1) or down (+1). */
export function moveGroupInList(groups: TabGroup[], groupId: string, dir: -1 | 1): TabGroup[] {
  const idx = groups.findIndex((g) => g.id === groupId)
  const nextIdx = idx + dir
  if (idx < 0 || nextIdx < 0 || nextIdx >= groups.length) return groups
  const copy = groups.map((g) => ({ ...g, tabIds: [...g.tabIds] }))
  const [item] = copy.splice(idx, 1)
  copy.splice(nextIdx, 0, item!)
  return copy
}

/** Deletes a non-default group and moves its members safely back to `default`. */
export function deleteGroupFromList(groups: TabGroup[], groupId: string): TabGroup[] {
  if (groupId === DEFAULT_GROUP_ID) return groups
  const removed = groups.find((g) => g.id === groupId)
  if (!removed) return groups
  const next = groups.filter((g) => g.id !== groupId).map((g) => ({ ...g, tabIds: [...g.tabIds] }))
  let def = next.find((g) => g.id === DEFAULT_GROUP_ID)
  if (!def) {
    def = { id: DEFAULT_GROUP_ID, name: '默认', icon: 'inbox', color: '', collapsed: false, tabIds: [] }
    next.unshift(def)
  }
  for (const id of removed.tabIds) if (!def.tabIds.includes(id)) def.tabIds.push(id)
  return next
}

/** Flattens group tab ordering into a legacy `order` list too. */
export function flattenGroupOrder(groups: TabGroup[]): string[] {
  return groups.flatMap((g) => g.tabIds)
}

export function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
}

export function answerKey(itemNumber: number, eventId: string | null | undefined): string {
  return `${itemNumber}:${eventId ?? '-'}`
}

/** Drops control characters (keeps newlines and tabs) and trims. */
export function cleanText(text: unknown): string {
  // eslint-disable-next-line no-control-regex
  return typeof text === 'string' ? text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : ''
}

/** First clean human-readable snippet line, stripping markdown, noisy lead emojis and raw mail headers. */
export function cleanSnippet(text: string | null): string {
  if (!text) return ''
  for (const raw of text.split('\n')) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    if (/^[─—-]{2,}\s*From:/i.test(trimmed)) continue
    const line = trimmed
      .replace(/^#{1,6}\s+/, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[`*_>|]/g, '')
      .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/gu, '')
      .replace(/^[\s─—-]+|[\s─—-]+$/g, '')
      .trim()
    if (line.length > 1) return line
  }
  return ''
}

export function answerBody(
  item: Pick<NeedsYouItem, 'number' | 'title'>,
  answers: { question: string; answer: string }[],
  note?: string
): string {
  const lines = [`[Item #${item.number}] ${item.title}`, '', '主人批复：']
  answers.forEach((a, i) => {
    lines.push(`${i + 1}. ${cleanText(a.question) || '决策'}`)
    lines.push(`   → ${cleanText(a.answer)}`)
  })
  const extra = cleanText(note)
  if (extra) lines.push('', `补充意见：${extra}`)
  lines.push('', '请按此批复推进，并同步更新该事项状态。')
  return lines.join('\n')
}

export function relativeTime(ms: number | null, now = Date.now()): string {
  if (!ms) return ''
  const s = Math.max(0, Math.round((now - ms) / 1000))
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  return `${Math.floor(s / 86400)}d`
}
