import { assert, test } from 'orca/testing'
import { aggregate } from './collector.ts'
import {
  answerBody,
  applyPatch,
  botPrefs,
  cleanText,
  defaultPrefs,
  isFolded,
  isUnread,
  moveInOrder,
  normalizePrefs,
  orderTabs,
  sortByAttention
} from './model.ts'
import { ID, rawData } from './testdata.ts'

const tabs = () => aggregate(rawData()).bots[0]!.tabs

test('drag reorder: before and after a target, no-ops stay put', () => {
  const full = ['a', 'b', 'c', 'd']
  assert.deepEqual(moveInOrder(full, 'd', 'b', false), ['a', 'd', 'b', 'c'])
  assert.deepEqual(moveInOrder(full, 'a', 'c', true), ['b', 'c', 'a', 'd'])
  assert.deepEqual(moveInOrder(full, 'b', 'b', true), full)
  assert.deepEqual(moveInOrder(full, 'b', 'zz', true), full)
})

test('manual order first, unknown (new) tabs keep Orca order after it', () => {
  const ordered = orderTabs(tabs(), [ID.needsNotMounted, ID.home])
  assert.deepEqual(ordered.map((t) => t.chatId), [ID.needsNotMounted, ID.home, ID.mounted, ID.auto])
})

test('attention sort puts needs-you, failed, unread first and keeps ties stable', () => {
  const sorted = sortByAttention(tabs(), defaultPrefs())
  assert.deepEqual(sorted.map((t) => t.chatId), [ID.home, ID.needsNotMounted, ID.auto, ID.mounted])
})

test('folding: automations collapse unless unfolded; needs-you or failed always float up', () => {
  const all = tabs()
  const auto = { ...all.find((t) => t.chatId === ID.auto)!, failed: false }
  const bp = botPrefs(defaultPrefs(), 'Bot CTO')
  assert.equal(isFolded(auto, bp, true), true)
  assert.equal(isFolded(auto, bp, false), false)
  assert.equal(isFolded(auto, { ...bp, unfolded: [ID.auto] }, true), false)
  assert.equal(isFolded({ ...auto, failed: true }, bp, true), false)
  const needs = all.find((t) => t.chatId === ID.needsNotMounted)!
  assert.equal(isFolded(needs, { ...bp, folded: [ID.needsNotMounted] }, true), false)
  const mounted = all.find((t) => t.chatId === ID.mounted)!
  assert.equal(isFolded(mounted, { ...bp, folded: [ID.mounted] }, true), true)
})

test('unread acks hold until newer activity', () => {
  const tab = tabs().find((t) => t.chatId === ID.mounted)!
  const p = defaultPrefs()
  assert.equal(isUnread(tab, p), true)
  assert.equal(isUnread(tab, { ...p, ackedUnreadAt: { [ID.mounted]: 5000 } }), false)
  assert.equal(isUnread({ ...tab, updatedAt: 6000 }, { ...p, ackedUnreadAt: { [ID.mounted]: 5000 } }), true)
})

test('prefs normalize junk and patch per bot', () => {
  const p = normalizePrefs({ sortMode: 'weird', bots: { X: { order: ['a', 3] } }, ackedUnreadAt: { a: 1, b: 'x' } })
  assert.equal(p.sortMode, 'manual')
  assert.deepEqual(p.bots.X, { order: ['a'], pinned: [], folded: [], unfolded: [] })
  assert.deepEqual(p.ackedUnreadAt, { a: 1 })
  const next = applyPatch(p, { bot: 'Y', pinned: ['t'], sortMode: 'attention', viewMode: 'all', selectedBot: 'Y' })
  assert.deepEqual(next.bots.Y, { order: [], pinned: ['t'], folded: [], unfolded: [] })
  assert.equal(next.sortMode, 'attention')
  assert.equal(next.viewMode, 'all')
  assert.equal(next.selectedBot, 'Y')
  assert.deepEqual(next.bots.X, p.bots.X)
})

test('answer body names the item, each decision and the note; control chars dropped', () => {
  const body = answerBody({ number: 12, title: '上线' }, [{ question: '是否合并？', answer: '合并\u0007' }], '注意灰度')
  assert.match(body, /^\[Item #12\] 上线/)
  assert.match(body, /1\. 是否合并？\n {3}→ 合并\n/)
  assert.match(body, /补充意见：注意灰度/)
  assert.match(body, /请按此批复推进，并同步更新该事项状态。$/)
  assert.equal(cleanText(' a\u0000b\nc '), 'ab\nc')
})
