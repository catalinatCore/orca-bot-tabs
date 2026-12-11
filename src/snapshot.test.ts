import { assert, test } from 'orca/testing'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aggregate } from './collector.ts'
import { buildSnapshot, writeSnapshotAtomic } from './snapshot.ts'
import { ID, rawData } from './testdata.ts'

test('snapshot schema: version, summary, bots with tabs and history, errors; long text clipped', () => {
  const raw = rawData()
  raw.chats['Bot CTO']![1]!.lastAsked = 'x'.repeat(5000)
  const snap = buildSnapshot(aggregate(raw, Date.UTC(2026, 11, 12)))
  assert.equal(snap.version, 1)
  assert.equal(snap.generatedAt, '2026-12-12T00:00:00.000Z')
  assert.equal(snap.summary.totalNeedsYou, 2)
  const cto = snap.bots[0]!
  assert.deepEqual(Object.keys(cto), ['id', 'name', 'agent', 'needsYouCount', 'unreadCount', 'workingCount', 'activeWorkers', 'failedCount', 'tabs', 'recentHistory'])
  const mounted = cto.tabs.find((t) => t.chatId === ID.mounted)!
  assert.equal(mounted.lastAsked!.length, 281)
  assert.deepEqual(cto.tabs.find((t) => t.home)!.needsYouItems.map((i) => [i.number, i.eventId]), [[5, 'e5']])
  assert.deepEqual(cto.recentHistory.map((t) => t.chatId), [ID.history])
  assert.deepEqual(snap.errors, ['Bot Ops chats: boom'])
})

test('atomic write: replaces the file through a temp file and leaves no temp behind', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-tabs-'))
  try {
    const file = join(dir, 'nested', 'snapshot.json')
    writeSnapshotAtomic(aggregate(rawData()), file)
    writeFileSync(file, 'old')
    writeSnapshotAtomic(aggregate(rawData()), file)
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(parsed.version, 1)
    assert.deepEqual(readdirSync(join(dir, 'nested')), ['snapshot.json'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
