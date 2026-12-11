import { afterEach, assert, test } from 'orca/testing'
import { setOrcaRunner } from './cli.ts'
import { aggregate, collectRaw, isAutomation } from './collector.ts'
import { ID, fakeCli, needsItem, rawData } from './testdata.ts'

afterEach(() => setOrcaRunner(null))

test('active tabs: Home, mounted+listed panes and needs-you chats; children and unlisted left out', () => {
  const board = aggregate(rawData(), 10_000)
  const cto = board.bots.find((b) => b.name === 'Bot CTO')!
  assert.deepEqual(
    cto.tabs.map((t) => t.chatId),
    [ID.home, ID.mounted, ID.auto, ID.needsNotMounted]
  )
  assert.ok(!cto.tabs.some((t) => t.chatId === ID.child || t.chatId === ID.unlisted || t.chatId === ID.workerSession))
  assert.ok(!cto.recentHistory.some((t) => t.chatId === ID.child), 'child session is not history either')
  assert.deepEqual(cto.recentHistory.map((t) => t.chatId), [ID.history])
})

test('merges ps status with chat details', () => {
  const cto = aggregate(rawData()).bots[0]!
  const mounted = cto.tabs.find((t) => t.chatId === ID.mounted)!
  assert.equal(mounted.title, 'Android 客户端', 'chat title wins over the pane title')
  assert.equal(mounted.unread, true)
  assert.equal(mounted.working, true)
  assert.equal(mounted.mounted, true)
  assert.equal(mounted.lastSaid, '完整的最新回复\n第二行', 'full pane reply beats the truncated chat preview')
  assert.equal(mounted.lastAsked, '修一下')
  const auto = cto.tabs.find((t) => t.chatId === ID.auto)!
  assert.equal(auto.failed, true)
  assert.equal(auto.automation, true)
  assert.equal(cto.tabs.find((t) => t.chatId === ID.home)!.home, true)
})

test('items: needs-you on a closed chat and items of inactive chats go to Home; closed items ignored', () => {
  const cto = aggregate(rawData()).bots[0]!
  const home = cto.tabs.find((t) => t.home)!
  assert.deepEqual(home.needsYouItems.map((i) => i.number), [5])
  assert.equal(home.openItemsCount, 2, '#5 (closed chat) and #7 (waiting on a history chat); #8 is done')
  const own = cto.tabs.find((t) => t.chatId === ID.needsNotMounted)!
  assert.deepEqual(own.needsYouItems.map((i) => i.number), [6])
  assert.equal(own.automation, true, 'title matches "run 12"')

  const item = home.needsYouItems[0]!
  assert.equal(item.question?.eventId, 'e5')
  assert.equal(item.version, 3)
  assert.deepEqual(item.question?.decisions[0]?.replies.map((r) => r.recommended), [true, false])
  assert.deepEqual(item.links, ['https://github.com/acme/web/pull/1', 'https://linear.app/acme/issue/WEB-1/x'])
})

test('active workers counted per tab by item dispatch links and coordinator session', () => {
  const cto = aggregate(rawData()).bots[0]!
  assert.equal(cto.tabs.find((t) => t.chatId === ID.needsNotMounted)!.activeWorkers, 1)
  assert.equal(cto.tabs.find((t) => t.home)!.activeWorkers, 1)
  assert.equal(cto.activeWorkers, 2)
})

test('summary totals and per-source errors', () => {
  const board = aggregate(rawData())
  assert.deepEqual(board.summary, {
    totalBots: 2,
    totalNeedsYou: 2,
    totalUnread: 1,
    totalWorking: 1,
    totalActiveWorkers: 2,
    totalFailed: 1
  })
  assert.deepEqual(board.bots[1]!.tabs, [])
  assert.deepEqual(board.errors, ['Bot Ops chats: boom'])
})

test('collectRaw degrades: one failing source is an error, the rest still load', async () => {
  const calls: string[][] = []
  setOrcaRunner(fakeCli(rawData(), calls))
  const raw = await collectRaw()
  assert.equal(raw.bots.length, 2)
  assert.equal(raw.chats['Bot Ops'], null)
  assert.ok(raw.errors.some((e) => e.startsWith('Bot Ops chats')))
  assert.ok(calls.every((c) => c[c.length - 1] === '--json'))
  assert.ok(calls.some((c) => c.join(' ') === 'bot item list --bot Bot CTO --limit 100 --json'))
  assert.ok(!calls.some((c) => c[0] === 'agent' || c.join(' ').startsWith('bot chats open')), 'collection never sends')
})

test('item list follows nextCursor up to 5 pages', async () => {
  const calls: string[][] = []
  setOrcaRunner(async (args) => {
    calls.push(args)
    if (args[0] === 'bot' && args[1] === 'list') return JSON.stringify({ ok: true, result: { bots: [{ id: 'b', name: 'B' }] } })
    if (args[1] === 'item') return JSON.stringify({ ok: true, result: { items: [], page: { nextCursor: 'next' } } })
    return JSON.stringify({ ok: true, result: {} })
  })
  await collectRaw()
  assert.equal(calls.filter((c) => c[1] === 'item').length, 5)
})

test('a normal project chat marked kind=automation by Orca is not an automation tab', () => {
  const raw = rawData()
  raw.items['Bot CTO']!.push({ ...needsItem(9, ID.mounted), status: 'waiting', chat: { id: ID.mounted, kind: 'automation', title: 'Online' } })
  const tab = aggregate(raw).bots[0]!.tabs.find((t) => t.chatId === ID.mounted)!
  assert.equal(tab.automation, false)
})

test('automation detection stays simple', () => {
  assert.equal(isAutomation('落地行为取证哨兵（固定·勿关）'), true)
  assert.equal(isAutomation('nightly run 42'), true)
  assert.equal(isAutomation('Online'), false)
  assert.equal(isAutomation('Android'), false)
  assert.equal(isAutomation('rerun 3 later'), false)
})
