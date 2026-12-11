// Worker tests: the orca CLI is faked through setOrcaRunner, the host through mockHost.
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import * as main from './worker.ts'
import { setOrcaRunner } from './cli.ts'
import { ID, fakeCli, needsItem, rawData } from './testdata.ts'
import type { ActionResult, BoardResponse, Prefs } from './protocol.ts'

let worker: TestWorker | undefined
afterEach(async () => {
  await worker?.deactivate()
  worker = undefined
  setOrcaRunner(null)
})

async function start(opts: { storage?: Record<string, unknown>; itemShow?: (n: number) => unknown } = {}) {
  const calls: string[][] = []
  setOrcaRunner(fakeCli(rawData(), calls, opts.itemShow))
  const host = mockHost({
    storage: (opts.storage ?? {}) as never,
    settings: { writeGlobalSnapshot: false, pollIntervalSeconds: 600, collapseAutomations: true }
  })
  worker = await mountWorker(main, { host })
  return { worker, host, calls }
}

const sends = (calls: string[][]) => calls.filter((c) => c[0] === 'agent' && c[1] === 'send')
const storedPrefs = (host: ReturnType<typeof mockHost>) => host.data().storage.prefs as unknown as Prefs

test('board.get returns the aggregated board, default prefs and the status bar count', async () => {
  const { worker, host } = await start()
  const r = (await worker.request('board.get')) as BoardResponse
  assert.equal(r.board?.bots.length, 2)
  assert.equal(r.board?.summary.totalNeedsYou, 2)
  assert.equal(r.prefs.sortMode, 'manual')
  assert.equal(r.collapseAutomations, true)
  const bar = host.callsOf('statusBar.update').at(-1) as { id: string; text: string; tone: string }
  assert.deepEqual([bar.id, bar.text, bar.tone], ['attention', '待拍板 2 · 未读 1', 'danger'])
  assert.deepEqual(worker.refusals, [])
})

test('prefs.update persists per-bot drag order, groups, pins and modes', async () => {
  const { worker, host } = await start()
  await worker.request('prefs.update', { bot: 'Bot CTO', order: [ID.auto, ID.home, ID.mounted] })
  await worker.request('prefs.update', { bot: 'Bot CTO', pinned: [ID.mounted] })
  await worker.request('prefs.update', {
    bot: 'Bot CTO',
    groups: [{ id: 'backend', name: '后端', icon: 'server', color: '#7aa2f7', collapsed: false, tabIds: [ID.mounted] }]
  })
  await worker.request('prefs.update', { bot: 'Bot Ops', folded: ['x'] })
  const r = (await worker.request('prefs.update', {
    sortMode: 'attention',
    viewMode: 'all',
    filterMode: 'recent',
    recentWindowMins: 180,
    density: 'compact',
    selectedBot: 'Bot Ops'
  })) as ActionResult
  assert.equal(r.ok, true)
  const p = storedPrefs(host)
  assert.deepEqual(p.bots['Bot CTO'], {
    order: [ID.auto, ID.home, ID.mounted],
    pinned: [ID.mounted],
    folded: [],
    unfolded: [],
    groups: [{ id: 'backend', name: '后端', icon: 'server', color: '#7aa2f7', collapsed: false, tabIds: [ID.mounted] }]
  })
  assert.deepEqual(p.bots['Bot Ops']!.folded, ['x'])
  assert.deepEqual(
    [p.sortMode, p.viewMode, p.filterMode, p.recentWindowMins, p.density, p.selectedBot],
    ['attention', 'all', 'recent', 180, 'compact', 'Bot Ops']
  )
})

test('prefs survive a worker restart', async () => {
  const first = await start()
  await first.worker.request('prefs.update', { bot: 'Bot CTO', order: [ID.mounted, ID.home] })
  const saved = first.host.data().storage
  await first.worker.deactivate()
  const { worker: again } = await start({ storage: saved })
  const r = (await again.request('board.get')) as BoardResponse
  assert.deepEqual(r.prefs.bots['Bot CTO']!.order, [ID.mounted, ID.home])
})

test('tab.open focuses the chat through the CLI and records focus and ack', async () => {
  const { worker, host, calls } = await start()
  const r = (await worker.request('tab.open', { bot: 'Bot CTO', chatId: ID.mounted })) as ActionResult
  assert.equal(r.ok, true)
  assert.equal(r.focused, true)
  assert.deepEqual(
    calls.find((c) => c[0] === 'bot' && c[2] === 'open'),
    ['bot', 'chats', 'open', ID.mounted, '--bot', 'Bot CTO', '--focus', '--json']
  )
  const p = storedPrefs(host)
  assert.equal(p.lastFocusedChatId, ID.mounted)
  assert.ok(p.ackedUnreadAt[ID.mounted]! >= 5000)
  assert.deepEqual(sends(calls), [], 'opening never sends a message')
})

test('tab.sendReply sends cleaned text to the chat session and clears its unread', async () => {
  const { worker, host, calls } = await start()
  const r = (await worker.request('tab.sendReply', { bot: 'Bot CTO', chatId: ID.mounted, text: '  放行\u0007 ' })) as ActionResult
  assert.equal(r.ok, true)
  assert.deepEqual(sends(calls), [['agent', 'send', '--id', `orca_session_id:${ID.mounted}`, '--text', '放行', '--json']])
  assert.ok(storedPrefs(host).ackedUnreadAt[ID.mounted])

  const empty = (await worker.request('tab.sendReply', { bot: 'Bot CTO', chatId: ID.mounted, text: ' \u0000 ' })) as ActionResult
  assert.equal(empty.ok, false)
  const bad = (await worker.request('tab.sendReply', { bot: 'Bot CTO', chatId: 'x; rm -rf', text: 'hi' })) as ActionResult
  assert.equal(bad.ok, false)
  assert.equal(sends(calls).length, 1)
})

test('tab.sendReply refuses a second send to the same chat while one is in flight', async () => {
  const { worker, calls } = await start()
  const base = fakeCli(rawData(), calls)
  let release: () => void = () => {}
  setOrcaRunner(async (args) => {
    if (args[0] === 'agent') await new Promise<void>((r) => (release = r))
    return base(args)
  })
  const first = worker.request('tab.sendReply', { bot: 'Bot CTO', chatId: ID.mounted, text: '收到' })
  await new Promise((r) => setTimeout(r, 10))
  const second = (await worker.request('tab.sendReply', { bot: 'Bot CTO', chatId: ID.mounted, text: '收到' })) as ActionResult
  assert.equal(second.ok, false)
  release()
  assert.equal(((await first) as ActionResult).ok, true)
  assert.equal(sends(calls).length, 1)
})

const answer = (extra: Record<string, unknown> = {}) => ({
  bot: 'Bot CTO',
  chatId: ID.home,
  itemNumber: 5,
  expectedVersion: 3,
  expectedEventId: 'e5',
  answers: [{ question: '是否合并上线？', answer: '上线（推荐）' }],
  ...extra
})

test('item.answer checks the item first, sends one clear approval and refuses a duplicate', async () => {
  const { worker, host, calls } = await start()
  const r = (await worker.request('item.answer', answer({ customNote: '先灰度' }))) as ActionResult
  assert.equal(r.ok, true, r.message)
  assert.equal(r.message, '已发送确认，等待 Bot 处理')
  const show = calls.findIndex((c) => c.join(' ') === 'bot item show 5 --json')
  const send = calls.findIndex((c) => c[0] === 'agent')
  assert.ok(show >= 0 && show < send, 'optimistic check runs before the send')
  const sent = sends(calls)[0]!
  assert.deepEqual(sent.slice(0, 5), ['agent', 'send', '--id', `orca_session_id:${ID.home}`, '--text'])
  assert.match(sent[5]!, /^\[Item #5\] 事项 5/)
  assert.match(sent[5]!, /→ 上线（推荐）/)
  assert.match(sent[5]!, /补充意见：先灰度/)
  assert.ok(storedPrefs(host).answeredItems['5:e5'])

  const again = (await worker.request('item.answer', answer())) as ActionResult
  assert.equal(again.ok, false)
  assert.equal(sends(calls).length, 1, 'no second send for the same question')
})

test('item.answer refuses a stale question or an item no longer needing you', async () => {
  let shown: unknown = { item: needsItem(5, ID.home, { question: { eventId: 'e99', text: '新问题', gist: '', decisions: [] } }) }
  const { worker, calls } = await start({ itemShow: () => shown })
  const stale = (await worker.request('item.answer', answer())) as ActionResult
  assert.equal(stale.ok, false)
  assert.match(stale.message, /提问已更新/)

  shown = { item: { ...needsItem(5, ID.home), status: 'waiting' } }
  const moved = (await worker.request('item.answer', answer())) as ActionResult
  assert.equal(moved.ok, false)
  assert.match(moved.message, /不在待拍板/)

  const none = (await worker.request('item.answer', answer({ answers: [] }))) as ActionResult
  assert.equal(none.ok, false)
  assert.deepEqual(sends(calls), [])
})

test('tab.ackUnread acknowledges until newer activity and updates the status bar', async () => {
  const { worker, host } = await start()
  await worker.request('board.get')
  await worker.request('tab.ackUnread', { chatId: ID.mounted, at: 5000 })
  assert.equal(storedPrefs(host).ackedUnreadAt[ID.mounted], 5000)
  const bar = host.callsOf('statusBar.update').at(-1) as { text: string }
  assert.equal(bar.text, '待拍板 2 · 未读 0')
})

test('agent and workspace events trigger a debounced refresh that is pushed to panels', async () => {
  const { worker, calls } = await start()
  await worker.request('board.get')
  const before = calls.filter((c) => c[0] === 'worktree').length
  await worker.emit('agent.status.changed', { workspaceId: null, paneKey: 'p', state: 'working', receivedAt: 1 })
  await worker.emit('workspace.changed', { context: null })
  await new Promise((r) => setTimeout(r, 700))
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(calls.filter((c) => c[0] === 'worktree').length, before + 1, 'two events, one refresh')
  assert.ok(worker.posts.some((p) => p.event === 'board.changed'))
})

test('open command shows exactly this plugin panel, looking up its key once', async () => {
  const { worker, calls } = await start()
  assert.equal(await worker.command('open'), 'Bot Tabs 已打开')
  await worker.command('open')
  assert.equal(calls.filter((c) => c[0] === 'plugin' && c[1] === 'list').length, 1)
  const opens = calls.filter((c) => c[0] === 'plugin' && c[1] === 'open')
  assert.deepEqual(opens, [
    ['plugin', 'open', 'catalinatCore.bot-tabs', '--panel', 'tabs', '--json'],
    ['plugin', 'open', 'catalinatCore.bot-tabs', '--panel', 'tabs', '--json']
  ])
})

test('open command falls back to the local plugin key', async () => {
  const { worker, calls } = await start()
  const base = fakeCli(rawData(), calls)
  setOrcaRunner(async (args) => (args[1] === 'list' && args[0] === 'plugin' ? JSON.stringify({ ok: true, result: { plugins: [] } }) : base(args)))
  await worker.command('open')
  assert.deepEqual(calls.filter((c) => c[1] === 'open' && c[0] === 'plugin').at(-1), ['plugin', 'open', 'local.bot-tabs', '--panel', 'tabs', '--json'])
})

test('refresh command reports the totals', async () => {
  const { worker } = await start()
  const out = await worker.command('refresh')
  assert.match(String(out), /待拍板 2，未读 1，1 个数据源出错/)
})

test('paired-server bots forward --environment on collect, open, sendReply and item.answer', async () => {
  const remoteRaw = rawData()
  remoteRaw.bots[0] = { ...remoteRaw.bots[0]!, server: { on: 'dev-server' } }
  const calls: string[][] = []
  setOrcaRunner(fakeCli(remoteRaw, calls))
  const host = mockHost({
    storage: {} as never,
    settings: { writeGlobalSnapshot: false, pollIntervalSeconds: 600, collapseAutomations: true }
  })
  worker = await mountWorker(main, { host })
  const b = (await worker.request('board.get')) as BoardResponse
  assert.equal(b.board?.bots[0]?.environment, 'dev-server')
  assert.ok(calls.some((c) => c[0] === 'bot' && c[1] === 'chats' && c.includes('--environment') && c.includes('dev-server')))
  assert.ok(calls.some((c) => c[0] === 'worktree' && c[1] === 'ps' && c.includes('--environment') && c.includes('dev-server')))

  await worker.request('tab.open', { bot: 'Bot CTO', chatId: ID.mounted })
  assert.ok(calls.some((c) => c[0] === 'bot' && c[2] === 'open' && c.includes('--environment') && c.includes('dev-server')))

  await worker.request('tab.sendReply', { bot: 'Bot CTO', chatId: ID.mounted, text: '放行' })
  assert.ok(calls.some((c) => c[0] === 'agent' && c[1] === 'send' && c.includes('--environment') && c.includes('dev-server')))

  await worker.request('item.answer', answer())
  assert.ok(calls.some((c) => c[0] === 'bot' && c[2] === 'show' && c.includes('--environment') && c.includes('dev-server')))
})

test('tab.open falls back to workspace.open when paired host returns focused:false', async () => {
  const remoteRaw = rawData()
  remoteRaw.bots[0] = { ...remoteRaw.bots[0]!, server: { on: 'dev-server' } }
  const calls: string[][] = []
  const base = fakeCli(remoteRaw, calls)
  setOrcaRunner(async (args) =>
    args[0] === 'bot' && args[2] === 'open' ? JSON.stringify({ ok: true, result: { opened: true, focused: false } }) : base(args)
  )
  const host = mockHost({
    storage: {} as never,
    settings: { writeGlobalSnapshot: false, pollIntervalSeconds: 600, collapseAutomations: true },
    results: { 'workspace.open': { opened: true } }
  })
  worker = await mountWorker(main, { host })
  await worker.request('board.get')
  const r = (await worker.request('tab.open', { bot: 'Bot CTO', chatId: ID.mounted })) as ActionResult
  assert.equal(r.ok, true)
  assert.equal(r.focused, false)
  assert.match(r.message, /已切到 Bot CTO/)
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'folder:bot-cto-home' }])
  assert.deepEqual(worker.refusals, [])
})
