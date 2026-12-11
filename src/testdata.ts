// Fixtures shaped like the real `orca ... --json` results, shared by the tests.
import type { RawData, RawItem, RawPane } from './collector.ts'

export const ID = {
  home: '11111111-1111-4111-8111-111111111111',
  mounted: '22222222-2222-4222-8222-222222222222',
  auto: '33333333-3333-4333-8333-333333333333',
  closedWithItem: '44444444-4444-4444-8444-444444444444',
  needsNotMounted: '55555555-5555-4555-8555-555555555555',
  history: '66666666-6666-4666-8666-666666666666',
  child: '77777777-7777-4777-8777-777777777777',
  unlisted: '88888888-8888-4888-8888-888888888888',
  workerSession: '99999999-9999-4999-8999-999999999999'
}

const pane = (id: string, extra: Partial<RawPane> = {}): RawPane => ({
  paneKey: `structured-agent-session-${id}:pane`,
  orcaSessionId: id,
  parentPaneKey: null,
  state: 'done',
  updatedAt: 1000,
  lastAssistantMessage: null,
  children: [],
  activity: { listed: true, unread: false, status: 'done', title: null },
  ...extra
})

export const needsItem = (number: number, chatId: string, extra: Partial<RawItem> = {}): RawItem => ({
  uid: `uid-${number}`,
  number,
  title: `事项 ${number}`,
  status: 'needs_you',
  version: 3,
  chat: { id: chatId, kind: 'chat', title: null },
  question: {
    eventId: `e${number}`,
    text: `**是否上线** #${number}？`,
    gist: `是否上线 #${number}`,
    decisions: [{ question: '是否合并上线？', replies: [{ label: '上线（推荐）', recommended: true }, { label: '暂缓', recommended: false }] }]
  },
  links: [
    { kind: 'pr', ref: 'acme/web#1', pr: { url: 'https://github.com/acme/web/pull/1' } },
    { kind: 'file', ref: 'url:https://linear.app/acme/issue/WEB-1/x' },
    { kind: 'file', ref: 'file:/tmp/local.txt' }
  ],
  ...extra
})

export function rawData(): RawData {
  return {
    bots: [
      { id: 'bot-cto', name: 'Bot CTO', agent: 'claude', paused: false },
      { id: 'bot-ops', name: 'Bot Ops', agent: 'codex', paused: false }
    ],
    worktrees: [
      {
        worktreeId: 'folder:bot-cto-home',
        path: '/Users/me/.orca/bots/bot-1-hydrogen',
        bot: 'Bot CTO',
        displayName: 'Bot CTO',
        agents: [
          pane(ID.home, { activity: { listed: true, unread: false, status: 'done', title: 'CTO Home' } }),
          pane(ID.mounted, {
            state: 'working',
            updatedAt: 5000,
            lastAssistantMessage: '完整的最新回复\n第二行',
            activity: { listed: true, unread: true, status: 'working', title: 'Android' }
          }),
          pane(ID.auto, { activity: { listed: true, unread: false, status: 'failed', title: '巡检（固定·勿关）' } }),
          pane(ID.child, { parentPaneKey: `structured-agent-session-${ID.mounted}:pane` }),
          pane(ID.unlisted, { activity: { listed: false, unread: true, status: null, title: null } })
        ]
      },
      // A worker worktree also names the bot; it must not be read as the bot's tab bar.
      { path: '/Users/me/orca/workspaces/web/feature', bot: 'Bot CTO', displayName: 'feature', agents: [pane(ID.workerSession)] }
    ],
    chats: {
      'Bot CTO': [
        { id: ID.home, title: 'CTO Home', home: true, closed: false, lastActivityAt: 4000, lastAsked: '你好', lastSaid: '在' },
        { id: ID.mounted, title: 'Android 客户端', home: false, closed: false, lastActivityAt: 4500, lastAsked: '修一下', lastSaid: '截断的回复' },
        { id: ID.auto, title: '巡检（固定·勿关）', home: false, closed: false, lastActivityAt: 100 },
        { id: ID.closedWithItem, title: '已关闭的对话', home: false, closed: true, lastActivityAt: 50 },
        { id: ID.needsNotMounted, title: 'Online run 12', home: false, closed: false, lastActivityAt: 3000 },
        { id: ID.history, title: '老对话', home: false, closed: false, lastActivityAt: 2000, lastSaid: '早先的结论' },
        { id: ID.child, title: '子会话', home: false, closed: false, lastActivityAt: 9000 }
      ],
      'Bot Ops': null
    },
    items: {
      'Bot CTO': [
        { ...needsItem(7, ID.history), status: 'waiting', question: null },
        needsItem(5, ID.closedWithItem),
        needsItem(6, ID.needsNotMounted, {
          links: [{ kind: 'dispatch', ref: 'ctx_origin', latest: 'ctx_active', pr: { url: 'https://github.com/acme/web/pull/2' } }]
        }),
        { ...needsItem(8, ID.home), status: 'done' }
      ],
      'Bot Ops': []
    },
    workers: [
      { dispatchId: 'ctx_active', projection: { outcome: 'in_progress' } },
      { dispatchId: 'ctx_origin', projection: { outcome: 'succeeded' } },
      { dispatchId: 'ctx_other', coordinatedFrom: { session: `orca_session_id:${ID.home}` }, projection: { outcome: 'in_progress' } }
    ],
    errors: ['Bot Ops chats: boom']
  }
}

/** A fake `orca` CLI over the fixture; records every call. */
export function fakeCli(raw: RawData, calls: string[][], itemShow: (n: number) => unknown = (n) => ({ item: needsItem(n, ID.home) })) {
  const ok = (result: unknown) => JSON.stringify({ ok: true, result })
  return async (args: string[]): Promise<string> => {
    calls.push(args)
    const cmd = args.slice(0, 3).join(' ')
    const bot = args[args.indexOf('--bot') + 1] ?? ''
    if (cmd.startsWith('bot list')) return ok({ bots: raw.bots })
    if (cmd.startsWith('worktree ps')) return ok({ worktrees: raw.worktrees })
    if (cmd.startsWith('orchestration worker-list')) return ok({ workers: raw.workers })
    if (cmd === 'bot chats open') return ok({ opened: true, focused: true })
    if (cmd.startsWith('bot chats')) {
      const chats = raw.chats[bot]
      return chats ? ok({ chats }) : JSON.stringify({ ok: false, error: { message: 'boom' } })
    }
    if (cmd === 'bot item list') return ok({ items: raw.items[bot] ?? [] })
    if (cmd === 'bot item show') return ok(itemShow(Number(args[3])))
    if (cmd.startsWith('agent send')) return ok({ accepted: true, requestId: 'req_1' })
    if (cmd.startsWith('plugin list')) return ok({ plugins: [{ pluginKey: 'stablyai.chat-board' }, { pluginKey: 'catalinatCore.bot-tabs' }] })
    if (cmd.startsWith('plugin open')) return ok({ opened: true })
    throw new Error(`unexpected orca ${args.join(' ')}`)
  }
}
