// Pure helpers shared by the worker and the panel: prefs, ordering, folding, unread acks.
import type { BotPrefs, NeedsYouItem, Prefs, PrefsPatch, SortMode, Tab, ViewMode } from './protocol.ts'

export const ANSWER_TTL_MS = 7 * 24 * 3600 * 1000

export function defaultPrefs(): Prefs {
  return {
    selectedBot: null,
    viewMode: 'bot',
    sortMode: 'manual',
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

/** Whatever storage held, as a complete Prefs. */
export function normalizePrefs(raw: unknown): Prefs {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const bots: Record<string, BotPrefs> = {}
  if (p.bots && typeof p.bots === 'object') {
    for (const [name, b] of Object.entries(p.bots as Record<string, Record<string, unknown>>)) {
      bots[name] = { order: strings(b?.order), pinned: strings(b?.pinned), folded: strings(b?.folded), unfolded: strings(b?.unfolded) }
    }
  }
  return {
    selectedBot: typeof p.selectedBot === 'string' ? p.selectedBot : null,
    viewMode: p.viewMode === 'all' ? 'all' : 'bot',
    sortMode: p.sortMode === 'attention' ? 'attention' : 'manual',
    bots,
    ackedUnreadAt: numbers(p.ackedUnreadAt),
    lastFocusedChatId: typeof p.lastFocusedChatId === 'string' ? p.lastFocusedChatId : null,
    answeredItems: numbers(p.answeredItems)
  }
}

export function botPrefs(prefs: Prefs, bot: string): BotPrefs {
  return prefs.bots[bot] ?? { order: [], pinned: [], folded: [], unfolded: [] }
}

export function applyPatch(prefs: Prefs, patch: PrefsPatch): Prefs {
  const next: Prefs = { ...prefs, bots: { ...prefs.bots } }
  if (patch.selectedBot !== undefined) next.selectedBot = patch.selectedBot
  if (patch.viewMode === 'bot' || patch.viewMode === 'all') next.viewMode = patch.viewMode as ViewMode
  if (patch.sortMode === 'manual' || patch.sortMode === 'attention') next.sortMode = patch.sortMode as SortMode
  if (patch.bot) {
    const b = { ...botPrefs(prefs, patch.bot) }
    if (patch.order) b.order = strings(patch.order)
    if (patch.pinned) b.pinned = strings(patch.pinned)
    if (patch.folded) b.folded = strings(patch.folded)
    if (patch.unfolded) b.unfolded = strings(patch.unfolded)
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
