// The panel <-> worker contract and the aggregated board shape, shared by panel/ and src/.

export type TabState = 'working' | 'waiting' | 'blocked' | 'done'

export type DecisionReply = { label: string; recommended: boolean }
export type Decision = { question: string; replies: DecisionReply[] }
export type ItemQuestion = { eventId: string | null; text: string; gist: string; decisions: Decision[] }

/** An open `needs_you` item with everything the panel needs to answer it. */
export type NeedsYouItem = {
  uid: string
  number: number
  title: string
  status: string
  version: number | null
  chat: { id: string; title: string | null; kind: string | null } | null
  question: ItemQuestion | null
  /** PR / http(s) URLs linked to the item. */
  links: string[]
}

/** One bot conversation tab, merged from `worktree ps`, `bot chats` and `bot item list`. */
export type Tab = {
  chatId: string
  title: string
  home: boolean
  automation: boolean
  /** Currently mounted in the bot's tab bar (`worktree ps`). */
  mounted: boolean
  state: TabState | null
  unread: boolean
  working: boolean
  failed: boolean
  lastActivityAt: number | null
  updatedAt: number | null
  lastAsked: string | null
  lastSaid: string | null
  openItemsCount: number
  needsYouItems: NeedsYouItem[]
  activeWorkers: number
}

export type BotBoard = {
  id: string
  name: string
  agent: string | null
  paused: boolean
  /** Paired server name (`--environment`) when this bot lives on a remote Orca host, else null. */
  environment?: string | null
  /** Bot's folder workspace id (`folder:<id>`), used as fallback to switch window via `workspace.open`. */
  workspaceId?: string | null
  needsYouCount: number
  unreadCount: number
  workingCount: number
  activeWorkers: number
  failedCount: number
  tabs: Tab[]
  recentHistory: Tab[]
}

export type BoardSummary = {
  totalBots: number
  totalNeedsYou: number
  totalUnread: number
  totalWorking: number
  totalActiveWorkers: number
  totalFailed: number
}

export type Board = {
  generatedAt: number
  summary: BoardSummary
  bots: BotBoard[]
  errors: string[]
}

/** A user-configurable visual group of tabs inside one bot. */
export type TabGroup = {
  id: string
  name: string
  icon: string
  color: string
  collapsed: boolean
  tabIds: string[]
}

/** Per-bot layout the person controls. */
export type BotPrefs = {
  order: string[]
  pinned: string[]
  /** Manually folded tabs (legacy compat). */
  folded: string[]
  /** Automation tabs the person chose to keep out of the folded section (legacy compat). */
  unfolded: string[]
  /** Ordered groups with custom icon, soft title color and member tab ids. */
  groups: TabGroup[]
}

export type SortMode = 'manual' | 'attention'
export type ViewMode = 'bot' | 'all'
export type FilterMode = 'all' | 'recent' | 'pending'
export type DensityMode = 'comfort' | 'compact'
export type RecentWindowMins = 60 | 180 | 1440

export type Prefs = {
  selectedBot: string | null
  viewMode: ViewMode
  sortMode: SortMode
  filterMode: FilterMode
  recentWindowMins: RecentWindowMins
  density: DensityMode
  bots: Record<string, BotPrefs>
  /** chatId -> activity time the person acknowledged in this panel. */
  ackedUnreadAt: Record<string, number>
  lastFocusedChatId: string | null
  /** `${itemNumber}:${eventId}` -> when the answer was sent. */
  answeredItems: Record<string, number>
}

export type BoardResponse = {
  board: Board | null
  prefs: Prefs
  collapseAutomations: boolean
  refreshing: boolean
}

export type PrefsPatch = {
  selectedBot?: string | null
  viewMode?: ViewMode
  sortMode?: SortMode
  filterMode?: FilterMode
  recentWindowMins?: RecentWindowMins
  density?: DensityMode
  /** With `bot`: replaces that bot's fields that are given. */
  bot?: string
  order?: string[]
  pinned?: string[]
  folded?: string[]
  unfolded?: string[]
  groups?: TabGroup[]
}

export type ItemAnswerInput = {
  bot: string
  chatId: string
  itemNumber: number
  expectedVersion?: number | null
  expectedEventId?: string | null
  /** One chosen label (or free text) per decision, in order. */
  answers: { question: string; answer: string }[]
  customNote?: string
}

export type ActionResult = { ok: boolean; message: string; prefs?: Prefs; focused?: boolean }

declare module 'orca' {
  interface PluginRequests {
    'board.get': { output: BoardResponse }
    'board.refresh': { output: BoardResponse }
    'tab.open': { input: { bot: string; chatId: string }; output: ActionResult }
    'tab.sendReply': { input: { bot: string; chatId: string; text: string }; output: ActionResult }
    'item.answer': { input: ItemAnswerInput; output: ActionResult }
    'tab.ackUnread': { input: { chatId: string; at?: number }; output: ActionResult }
    'prefs.update': { input: PrefsPatch; output: ActionResult }
  }
  interface PluginPanelEvents {
    'board.changed': BoardResponse
  }
}
