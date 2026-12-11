// Collects every bot's tabs from the `orca` CLI and folds them into one Board.
// `collectRaw` only reads; `aggregate` is pure so tests drive it with fixtures.
import { orcaJson } from './cli.ts'
import type { Board, BotBoard, Decision, NeedsYouItem, Tab, TabState } from './protocol.ts'

// ---------- raw CLI shapes (only the fields used) ----------

export type RawBot = { id: string; name: string; agent?: string | null; paused?: boolean; server?: { on?: string | null } | null }
export type RawChat = {
  id: string
  title?: string | null
  home?: boolean
  closed?: boolean
  kind?: string | null
  lastActivityAt?: number | null
  lastAsked?: string | null
  lastSaid?: string | null
}
export type RawPane = {
  paneKey: string
  orcaSessionId?: string | null
  parentPaneKey?: string | null
  children?: unknown[]
  state?: TabState
  conversationName?: string | null
  lastAssistantMessage?: string | null
  prompt?: string | null
  updatedAt?: number | null
  activity?: { listed?: boolean; unread?: boolean; status?: string | null; title?: string | null } | null
}
export type RawWorktree = { worktreeId?: string | null; path: string; bot?: string | null; displayName?: string | null; agents?: RawPane[] }
export type RawLink = { kind?: string; ref?: string; latest?: string | null; pr?: { url?: string } | null }
export type RawItem = {
  uid: string
  number: number
  title: string
  status: string
  version?: number | null
  chat?: { id: string; title?: string | null; kind?: string | null } | null
  question?: {
    eventId?: string | null
    text?: string | null
    gist?: string | null
    decisions?: { question?: string; replies?: { label?: string; recommended?: boolean }[] }[]
  } | null
  links?: RawLink[]
}
export type RawWorker = { dispatchId: string; coordinatedFrom?: unknown; projection?: { outcome?: string } | null }

export type RawData = {
  bots: RawBot[]
  worktrees: RawWorktree[] | null
  chats: Record<string, RawChat[] | null>
  items: Record<string, RawItem[] | null>
  workers: RawWorker[] | null
  errors: string[]
}

const CHAT_PANE = 'structured-agent-session-'
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const CLOSED = new Set(['done', 'canceled', 'cancelled'])
const HISTORY_LIMIT = 25
const ITEM_PAGES = 5

// ---------- helpers ----------

function chatIdOfPane(p: RawPane): string | null {
  if (p.orcaSessionId) return p.orcaSessionId
  if (!p.paneKey.startsWith(CHAT_PANE)) return null
  return p.paneKey.slice(CHAT_PANE.length).split(':')[0] || null
}

/** Every UUID mentioned anywhere in a value: how child panes and workers name sessions. */
function uuidsIn(value: unknown): string[] {
  if (value == null) return []
  return (JSON.stringify(value).match(UUID) ?? []).map((s) => s.toLowerCase())
}

/** By title only: Orca also marks ordinary project chats that once ran an automation as `kind: automation`. */
export function isAutomation(title: string): boolean {
  return title.includes('固定·勿关') || /\brun \d+\b/i.test(title)
}

function itemLinks(links: RawLink[] | undefined): string[] {
  const out = new Set<string>()
  for (const l of links ?? []) {
    const url = l.pr?.url ?? (l.ref?.startsWith('url:') ? l.ref.slice(4) : null)
    if (url && /^https?:\/\//i.test(url)) out.add(url)
  }
  return [...out]
}

function toNeedsYou(it: RawItem): NeedsYouItem {
  const q = it.question
  const decisions: Decision[] = (q?.decisions ?? []).map((d) => ({
    question: d.question ?? '',
    replies: (d.replies ?? []).map((r) => ({ label: r.label ?? '', recommended: r.recommended === true }))
  }))
  return {
    uid: it.uid,
    number: it.number,
    title: it.title,
    status: it.status,
    version: it.version ?? null,
    chat: it.chat ? { id: it.chat.id, title: it.chat.title ?? null, kind: it.chat.kind ?? null } : null,
    question: q ? { eventId: q.eventId ?? null, text: q.text ?? '', gist: q.gist ?? '', decisions } : null,
    links: itemLinks(it.links)
  }
}

function emptyTab(chatId: string, title: string): Tab {
  return {
    chatId,
    title,
    home: false,
    automation: false,
    mounted: false,
    state: null,
    unread: false,
    working: false,
    failed: false,
    lastActivityAt: null,
    updatedAt: null,
    lastAsked: null,
    lastSaid: null,
    openItemsCount: 0,
    needsYouItems: [],
    activeWorkers: 0
  }
}

function findWorktree(bot: RawBot, worktrees: RawWorktree[]): RawWorktree | undefined {
  // Worker worktrees carry `bot` too; only the bot's own folder holds its chat tabs.
  const homes = worktrees.filter((w) => /[\\/]\.orca[\\/]bots[\\/]/.test(w.path))
  const slug = bot.name.toLowerCase().replace(/\s+/g, '-')
  return (
    homes.find((w) => w.bot === bot.name) ??
    homes.find((w) => w.displayName === bot.name || w.path.split(/[\\/]/).pop() === slug)
  )
}

// ---------- aggregation ----------

export function aggregate(raw: RawData, now = Date.now()): Board {
  const worktrees = raw.worktrees ?? []

  // Child panes (subagents, worker sub-sessions) never show as tabs.
  const excluded = new Set<string>()
  for (const w of worktrees) {
    for (const p of w.agents ?? []) {
      const id = chatIdOfPane(p)
      if (p.parentPaneKey && id) excluded.add(id)
      for (const child of uuidsIn(p.children)) excluded.add(child)
    }
  }

  // Active workers, keyed by the dispatch ids that items link to.
  const activeWorkers = (raw.workers ?? []).filter((w) => w.projection?.outcome === 'in_progress')

  const bots: BotBoard[] = raw.bots.map((bot) => {
    const wt = findWorktree(bot, worktrees)
    const panes = (wt?.agents ?? []).filter((p) => !p.parentPaneKey)
    const chats = (raw.chats[bot.name] ?? []).filter((c) => !excluded.has(c.id))
    const chatById = new Map(chats.map((c) => [c.id, c]))
    // needs_you first, so a chat that earns a tab gets its other items too.
    const items = (raw.items[bot.name] ?? [])
      .filter((it) => !CLOSED.has(it.status))
      .sort((a, b) => Number(b.status === 'needs_you') - Number(a.status === 'needs_you'))

    const tabs = new Map<string, Tab>()
    const tabFor = (chatId: string, fallbackTitle: string): Tab => {
      let tab = tabs.get(chatId)
      if (!tab) {
        const chat = chatById.get(chatId)
        tab = emptyTab(chatId, chat?.title || fallbackTitle)
        if (chat) {
          tab.home = chat.home === true
          tab.lastActivityAt = chat.lastActivityAt ?? null
          tab.lastAsked = chat.lastAsked ?? null
          tab.lastSaid = chat.lastSaid ?? null
        }
        tabs.set(chatId, tab)
      }
      return tab
    }

    // 1. Home chat.
    const homeChat = chats.find((c) => c.home && !c.closed)
    if (homeChat) tabFor(homeChat.id, 'Home')

    // 2. Mounted, listed chat panes.
    for (const p of panes) {
      const id = chatIdOfPane(p)
      if (!id || excluded.has(id) || p.activity?.listed === false || chatById.get(id)?.closed) continue
      const tab = tabFor(id, p.activity?.title || p.conversationName || id.slice(0, 8))
      const status = p.activity?.status ?? null
      tab.mounted = true
      tab.state = p.state ?? null
      tab.unread = p.activity?.unread === true
      tab.working = p.state === 'working' || status === 'working'
      tab.failed = status === 'failed'
      tab.updatedAt = p.updatedAt ?? null
      if (p.lastAssistantMessage) tab.lastSaid = p.lastAssistantMessage
      if (!tab.lastAsked && p.prompt) tab.lastAsked = p.prompt
    }

    // 3. Open items: to their own open chat, else to Home (never dropped).
    const home = homeChat ? tabs.get(homeChat.id) : undefined
    const chatByDispatch = new Map<string, string>()
    for (const it of items) {
      const chatId = it.chat?.id
      const ownOpen = !!chatId && chatById.has(chatId) && !chatById.get(chatId)!.closed
      const target =
        (chatId && tabs.get(chatId)) ||
        (ownOpen && it.status === 'needs_you' ? tabFor(chatId!, it.chat?.title || chatId!) : undefined) ||
        home ||
        tabFor(chatId ?? `item-${it.number}`, it.chat?.title || `#${it.number}`)
      target.openItemsCount++
      if (it.status === 'needs_you') target.needsYouItems.push(toNeedsYou(it))
      for (const l of it.links ?? []) {
        if (l.kind !== 'dispatch') continue
        if (l.ref) chatByDispatch.set(l.ref, target.chatId)
        if (l.latest) chatByDispatch.set(l.latest, target.chatId)
      }
    }

    // 4. Workers per tab: by the item that links their dispatch, or a session they name.
    for (const w of activeWorkers) {
      const chatId = chatByDispatch.get(w.dispatchId) ?? uuidsIn(w.coordinatedFrom).find((id) => tabs.has(id))
      const tab = chatId ? tabs.get(chatId) : undefined
      if (tab) tab.activeWorkers++
    }

    for (const tab of tabs.values()) tab.automation = !tab.home && isAutomation(tab.title)

    const recentHistory = chats
      .filter((c) => !c.closed && !tabs.has(c.id))
      .sort((a, b) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0))
      .slice(0, HISTORY_LIMIT)
      .map((c) => {
        const t = emptyTab(c.id, c.title || c.id.slice(0, 8))
        t.lastActivityAt = c.lastActivityAt ?? null
        t.lastAsked = c.lastAsked ?? null
        t.lastSaid = c.lastSaid ?? null
        t.automation = isAutomation(t.title)
        return t
      })

    const list = [...tabs.values()]
    return {
      id: bot.id,
      name: bot.name,
      agent: bot.agent ?? null,
      paused: bot.paused === true,
      environment: typeof bot.server?.on === 'string' && bot.server.on ? bot.server.on : null,
      workspaceId: typeof wt?.worktreeId === 'string' && wt.worktreeId ? wt.worktreeId : null,
      needsYouCount: list.reduce((n, t) => n + t.needsYouItems.length, 0),
      unreadCount: list.filter((t) => t.unread).length,
      workingCount: list.filter((t) => t.working).length,
      activeWorkers: list.reduce((n, t) => n + t.activeWorkers, 0),
      failedCount: list.filter((t) => t.failed).length,
      tabs: list,
      recentHistory
    }
  })

  return {
    generatedAt: now,
    summary: {
      totalBots: bots.length,
      totalNeedsYou: bots.reduce((n, b) => n + b.needsYouCount, 0),
      totalUnread: bots.reduce((n, b) => n + b.unreadCount, 0),
      totalWorking: bots.reduce((n, b) => n + b.workingCount, 0),
      totalActiveWorkers: bots.reduce((n, b) => n + b.activeWorkers, 0),
      totalFailed: bots.reduce((n, b) => n + b.failedCount, 0)
    },
    bots,
    errors: raw.errors
  }
}

// ---------- collection ----------

async function source<T>(label: string, errors: string[], fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn()
  } catch (err) {
    errors.push(`${label}: ${err instanceof Error ? err.message : String(err)}`)
    return null
  }
}

const onEnv = (args: string[], environment: string | null): string[] =>
  environment ? [...args, '--environment', environment] : args

async function listItems(bot: string, environment: string | null): Promise<RawItem[]> {
  const out: RawItem[] = []
  let cursor: string | null = null
  for (let page = 0; page < ITEM_PAGES; page++) {
    const args = onEnv(['bot', 'item', 'list', '--bot', bot, '--limit', '100', ...(cursor ? ['--cursor', cursor] : [])], environment)
    const r: { items?: RawItem[]; nextCursor?: string | null; page?: { nextCursor?: string | null } } = await orcaJson(args)
    out.push(...(r.items ?? []))
    cursor = r.nextCursor ?? r.page?.nextCursor ?? null
    if (!cursor) break
  }
  return out
}

/** Reads every source (local + paired servers); one failing source is reported in `errors` and the rest still load. */
export async function collectRaw(): Promise<RawData> {
  const errors: string[] = []
  const [botList, ps, wl] = await Promise.all([
    source('bot list', errors, () => orcaJson<{ bots?: RawBot[] }>(['bot', 'list'])),
    source('worktree ps', errors, () => orcaJson<{ worktrees?: RawWorktree[] }>(['worktree', 'ps'])),
    source('worker-list', errors, () =>
      orcaJson<{ workers?: RawWorker[] }>(['orchestration', 'worker-list', '--limit', '100', '--full'])
    )
  ])
  const bots = botList?.bots ?? []
  const remoteEnvs = [...new Set(bots.map((b) => (typeof b.server?.on === 'string' && b.server.on ? b.server.on : null)).filter((e): e is string => !!e))]
  const worktrees: RawWorktree[] = [...(ps?.worktrees ?? [])]
  const workers: RawWorker[] = [...(wl?.workers ?? [])]
  const chats: RawData['chats'] = {}
  const items: RawData['items'] = {}

  await Promise.all([
    ...remoteEnvs.flatMap((env) => [
      source(`worktree ps (${env})`, errors, () => orcaJson<{ worktrees?: RawWorktree[] }>(onEnv(['worktree', 'ps'], env))).then(
        (r) => void (r?.worktrees && worktrees.push(...r.worktrees))
      ),
      source(`worker-list (${env})`, errors, () =>
        orcaJson<{ workers?: RawWorker[] }>(onEnv(['orchestration', 'worker-list', '--limit', '100', '--full'], env))
      ).then((r) => void (r?.workers && workers.push(...r.workers)))
    ]),
    ...bots.flatMap((b) => {
      const env = typeof b.server?.on === 'string' && b.server.on ? b.server.on : null
      return [
        source(`${b.name} chats`, errors, () => orcaJson<{ chats?: RawChat[] }>(onEnv(['bot', 'chats', '--bot', b.name], env))).then(
          (r) => void (chats[b.name] = r?.chats ?? null)
        ),
        source(`${b.name} items`, errors, () => listItems(b.name, env)).then((r) => void (items[b.name] = r))
      ]
    })
  ])
  return {
    bots,
    worktrees: ps || remoteEnvs.length ? worktrees : null,
    chats,
    items,
    workers: wl || remoteEnvs.length ? workers : null,
    errors
  }
}

export async function collectBoard(): Promise<Board> {
  return aggregate(await collectRaw())
}
