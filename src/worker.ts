// Bot Tabs worker: polls the orca CLI, keeps the board and prefs, answers the panel, sends
// replies/approvals into bot chats, keeps the status bar count and writes the global snapshot.
import type { JsonValue, OrcaWorkerApi } from 'orca/worker'
import { orcaJson } from './cli.ts'
import { collectBoard } from './collector.ts'
import { writeSnapshotAtomic } from './snapshot.ts'
import {
  ANSWER_TTL_MS,
  activityAt,
  answerBody,
  answerKey,
  applyPatch,
  cleanText,
  isUnread,
  normalizePrefs
} from './model.ts'
import type { ActionResult, Board, BoardResponse, Prefs, Tab } from './protocol.ts'

const PREFS_KEY = 'prefs'
const PLUGIN_SUFFIX = '.bot-tabs'
const EVENT_DEBOUNCE_MS = 500
const AFTER_SEND_MS = 800
const MAX_POST_BYTES = 240_000

type Settings = { pollIntervalSeconds: number; collapseAutomations: boolean; writeGlobalSnapshot: boolean }

let timers: ReturnType<typeof setTimeout>[] = []
let stopped = false

export function deactivate(): void {
  stopped = true
  for (const t of timers) clearTimeout(t)
  timers = []
}

export default function activate(orca: OrcaWorkerApi): void {
  stopped = false
  let board: Board | null = null
  let prefs: Prefs | null = null
  let inflight: Promise<Board> | null = null
  let again = false
  let debounce: ReturnType<typeof setTimeout> | null = null
  let poll: ReturnType<typeof setTimeout> | null = null
  const locks = new Set<string>()

  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(fn, ms)
    ;(t as { unref?: () => void }).unref?.()
    timers.push(t)
    return t
  }

  async function settings(): Promise<Settings> {
    const s = await orca.settings.get().catch(() => ({}) as Record<string, JsonValue>)
    const poll = Number(s.pollIntervalSeconds)
    return {
      pollIntervalSeconds: Number.isFinite(poll) && poll >= 5 ? poll : 15,
      collapseAutomations: s.collapseAutomations !== false,
      writeGlobalSnapshot: s.writeGlobalSnapshot !== false
    }
  }

  async function getPrefs(): Promise<Prefs> {
    if (!prefs) prefs = normalizePrefs(await orca.storage.get(PREFS_KEY))
    return prefs
  }

  async function savePrefs(next: Prefs): Promise<Prefs> {
    prefs = next
    await orca.storage.set(PREFS_KEY, next as unknown as JsonValue)
    return next
  }

  async function response(): Promise<BoardResponse> {
    return {
      board,
      prefs: await getPrefs(),
      collapseAutomations: (await settings()).collapseAutomations,
      refreshing: inflight !== null
    }
  }

  async function broadcast(): Promise<void> {
    const r = await response()
    // Posts are capped at 256 KiB; a panel that gets no board asks for it.
    orca.panels.post('board.changed', JSON.stringify(r).length > MAX_POST_BYTES ? { ...r, board: null } : r)
  }

  async function updateStatusBar(): Promise<void> {
    if (!board) return
    const p = await getPrefs()
    const needs = board.summary.totalNeedsYou
    const unread = board.bots.reduce((n, b) => n + b.tabs.filter((t) => isUnread(t, p)).length, 0)
    const text = needs || unread ? `待拍板 ${needs} · 未读 ${unread}` : 'Bot Tabs'
    const tone = needs ? 'danger' : unread ? 'warning' : 'neutral'
    const tooltip = `Bot Tabs：待拍板 ${needs}，未读 ${unread}，运行中 ${board.summary.totalWorking}，子 Worker ${board.summary.totalActiveWorkers}`
    await orca.host.call('statusBar.update', { id: 'attention', text, tone, tooltip }).catch(() => undefined)
  }

  async function runRefresh(): Promise<Board> {
    const next = await collectBoard()
    const s = await settings()
    if (s.writeGlobalSnapshot) {
      try {
        writeSnapshotAtomic(next)
      } catch (err) {
        next.errors.push(`snapshot: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    board = next
    await updateStatusBar()
    return next
  }

  /** One refresh at a time; a request during one runs once more after it. */
  function refresh(): Promise<Board> {
    if (inflight) {
      again = true
      return inflight
    }
    inflight = runRefresh().finally(() => {
      inflight = null
      void broadcast()
      if (again && !stopped) {
        again = false
        void refresh().catch((e) => orca.log(`refresh failed: ${e}`))
      }
    })
    return inflight
  }

  function scheduleRefresh(ms: number): void {
    if (debounce) clearTimeout(debounce)
    debounce = later(() => void refresh().catch((e) => orca.log(`refresh failed: ${e}`)), ms)
  }

  async function schedulePoll(): Promise<void> {
    if (poll) clearTimeout(poll)
    if (stopped) return
    const { pollIntervalSeconds } = await settings()
    poll = later(() => {
      void refresh()
        .catch((e) => orca.log(`refresh failed: ${e}`))
        .finally(() => void schedulePoll())
    }, pollIntervalSeconds * 1000)
  }

  function envOf(bot: string): string | null {
    return board?.bots.find((x) => x.name === bot)?.environment ?? null
  }

  const onEnv = (args: string[], bot: string): string[] => {
    const env = envOf(bot)
    return env ? [...args, '--environment', env] : args
  }

  function findTab(bot: string, chatId: string): Tab | undefined {
    const b = board?.bots.find((x) => x.name === bot)
    return b?.tabs.find((t) => t.chatId === chatId) ?? b?.recentHistory.find((t) => t.chatId === chatId)
  }

  async function ack(chatId: string, at: number): Promise<Prefs> {
    const p = await getPrefs()
    const acked = { ...p.ackedUnreadAt, [chatId]: at }
    return savePrefs({ ...p, ackedUnreadAt: acked })
  }

  async function locked(key: string, fn: () => Promise<ActionResult>): Promise<ActionResult> {
    if (locks.has(key)) return { ok: false, message: '上一条还在发送中，请稍候' }
    locks.add(key)
    try {
      return await fn()
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) }
    } finally {
      locks.delete(key)
    }
  }

  const ids = (bot: unknown, chatId: unknown): { bot: string; chatId: string } | null =>
    typeof bot === 'string' && bot && typeof chatId === 'string' && /^[\w-]+$/.test(chatId) ? { bot, chatId } : null

  // ---------- panel requests ----------

  orca.panels.handle('board.get', async () => {
    if (!board) await refresh().catch((e) => orca.log(`refresh failed: ${e}`))
    return response()
  })

  orca.panels.handle('board.refresh', async () => {
    await refresh().catch((e) => orca.log(`refresh failed: ${e}`))
    return response()
  })

  async function resolveBotWorkspaceId(botName: string): Promise<string | null> {
    const known = board?.bots.find((x) => x.name === botName)?.workspaceId
    if (known) return known
    const listed = await orca.host.call('workspace.list').catch(() => ({ workspaces: [] }))
    const slug = botName.toLowerCase().replace(/\s+/g, '-')
    const match = listed.workspaces.find(
      (w) => w.kind === 'folder' && (w.name === botName || w.path.split(/[\\/]/).pop()?.toLowerCase() === slug)
    )
    return match?.id ?? null
  }

  orca.panels.handle('tab.open', async (input) => {
    const t = ids(input?.bot, input?.chatId)
    if (!t) return { ok: false, message: '缺少 bot 或 chatId' }
    return locked(`open:${t.chatId}`, async () => {
      const opened = await orcaJson<{ focused?: boolean }>(
        onEnv(['bot', 'chats', 'open', t.chatId, '--bot', t.bot, '--focus'], t.bot)
      ).catch(() => ({ focused: false }))
      const tab = findTab(t.bot, t.chatId)
      const p = await ack(t.chatId, Math.max(Date.now(), tab ? activityAt(tab) : 0))
      const next = await savePrefs({ ...p, lastFocusedChatId: t.chatId })
      void updateStatusBar()
      scheduleRefresh(AFTER_SEND_MS)

      if (opened?.focused === true) {
        return { ok: true, focused: true, message: '已跳转到该 Tab', prefs: next }
      }

      // Paired-server bots return focused:false because Orca refuses to move a paired client's
      // window remotely. Fall back to opening the bot's own folder workspace locally in this window.
      const workspaceId = await resolveBotWorkspaceId(t.bot)
      if (workspaceId) {
        const switched = await orca.host
          .call('workspace.open', { workspaceId })
          .then(() => true)
          .catch(() => false)
        if (switched) {
          return {
            ok: true,
            focused: false,
            message: `已切到 ${t.bot} 并展开预览（配对端暂受 Orca 限制未能直切子 Tab）`,
            prefs: next
          }
        }
      }
      return {
        ok: false,
        focused: false,
        message: '已展开预览（配对端暂受 Orca 限制未能自动跳转）',
        prefs: next
      }
    })
  })

  orca.panels.handle('tab.sendReply', async (input) => {
    const t = ids(input?.bot, input?.chatId)
    const text = cleanText(input?.text)
    if (!t) return { ok: false, message: '缺少 bot 或 chatId' }
    if (!text) return { ok: false, message: '内容为空' }
    return locked(`chat:${t.chatId}`, async () => {
      await orcaJson(onEnv(['agent', 'send', '--id', `orca_session_id:${t.chatId}`, '--text', text], t.bot))
      const next = await ack(t.chatId, Date.now())
      void updateStatusBar()
      scheduleRefresh(AFTER_SEND_MS)
      return { ok: true, message: '已发送', prefs: next }
    })
  })

  orca.panels.handle('item.answer', async (input) => {
    const t = ids(input?.bot, input?.chatId)
    const number = Number(input?.itemNumber)
    if (!t || !Number.isInteger(number)) return { ok: false, message: '缺少 bot、chatId 或事项编号' }
    const answers = (Array.isArray(input?.answers) ? input.answers : [])
      .map((a) => ({ question: cleanText(a?.question), answer: cleanText(a?.answer) }))
      .filter((a) => a.answer)
    const note = cleanText(input?.customNote)
    if (!answers.length && !note) return { ok: false, message: '请先选择选项或填写意见' }
    const key = answerKey(number, input?.expectedEventId)

    // One answer per item at a time, and per question event ever.
    return locked(`chat:${t.chatId}`, () =>
      locked(`item:${number}`, async () => {
        if ((await getPrefs()).answeredItems[key]) return { ok: false, message: '这条提问已提交过批复，等待 Bot 处理' }
        const shown = await orcaJson<{ item?: { title?: string; status?: string; version?: number; question?: { eventId?: string | null } | null } }>(
          onEnv(['bot', 'item', 'show', String(number)], t.bot)
        )
        const item = shown.item
        if (!item || item.status !== 'needs_you') return { ok: false, message: `事项 #${number} 已不在待拍板状态，已刷新` }
        const eventId = item.question?.eventId ?? null
        const stale =
          (input.expectedEventId && eventId !== input.expectedEventId) ||
          (!input.expectedEventId && input.expectedVersion != null && item.version !== input.expectedVersion)
        if (stale) {
          scheduleRefresh(0)
          return { ok: false, message: `事项 #${number} 的提问已更新，请看新问题后再批复` }
        }
        const body = answerBody({ number, title: item.title ?? '' }, answers, note)
        await orcaJson(onEnv(['agent', 'send', '--id', `orca_session_id:${t.chatId}`, '--text', body], t.bot))
        const p = await getPrefs()
        const now = Date.now()
        const answered: Record<string, number> = { [key]: now }
        for (const [k, at] of Object.entries(p.answeredItems)) if (now - at < ANSWER_TTL_MS) answered[k] = at
        const next = await savePrefs({ ...p, answeredItems: answered })
        void broadcast()
        scheduleRefresh(AFTER_SEND_MS)
        return { ok: true, message: '已发送确认，等待 Bot 处理', prefs: next }
      })
    )
  })

  orca.panels.handle('tab.ackUnread', async (input) => {
    const chatId = typeof input?.chatId === 'string' ? input.chatId : ''
    if (!chatId) return { ok: false, message: '缺少 chatId' }
    const next = await ack(chatId, typeof input?.at === 'number' ? input.at : Date.now())
    void updateStatusBar()
    void broadcast()
    return { ok: true, message: '已标为已阅', prefs: next }
  })

  orca.panels.handle('prefs.update', async (input) => {
    const next = await savePrefs(applyPatch(await getPrefs(), input ?? {}))
    return { ok: true, message: '已保存', prefs: next }
  })

  // ---------- commands, events, settings ----------

  // Shows exactly this panel (sidebar.right.toggle would close a sidebar showing another panel).
  let pluginKey: string | null = null
  orca.commands.register('open', async () => {
    if (!pluginKey) {
      const list = await orcaJson<{ plugins?: { pluginKey?: string }[] }>(['plugin', 'list']).catch(() => null)
      pluginKey = list?.plugins?.find((p) => p.pluginKey?.endsWith(PLUGIN_SUFFIX))?.pluginKey ?? `local${PLUGIN_SUFFIX}`
    }
    await orcaJson(['plugin', 'open', pluginKey, '--panel', 'tabs'])
    return 'Bot Tabs 已打开'
  })

  orca.commands.register('refresh', async () => {
    const b = await refresh()
    return `Bot Tabs 已刷新：待拍板 ${b.summary.totalNeedsYou}，未读 ${b.summary.totalUnread}${b.errors.length ? `，${b.errors.length} 个数据源出错` : ''}`
  })

  orca.events.on('agent.status.changed', () => scheduleRefresh(EVENT_DEBOUNCE_MS))
  orca.events.on('workspace.changed', () => scheduleRefresh(EVENT_DEBOUNCE_MS))
  orca.settings.onDidChange(() => {
    void schedulePoll()
    void broadcast()
  })

  void refresh()
    .catch((e) => orca.log(`refresh failed: ${e}`))
    .finally(() => void schedulePoll())
}
