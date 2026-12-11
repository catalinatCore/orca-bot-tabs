import { assert, test } from 'orca/testing'
import { aggregate } from './collector.ts'
import {
  AUTO_GROUP_ID,
  DEFAULT_GROUP_ID,
  answerBody,
  applyPatch,
  botPrefs,
  cleanSnippet,
  cleanText,
  defaultPrefs,
  deleteGroupFromList,
  isFolded,
  isRecentActive,
  isUnread,
  moveGroupInList,
  moveInOrder,
  moveTabInGroups,
  normalizePrefs,
  orderTabs,
  resolveBotGroups,
  sortByAttention,
  sortByRecent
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

test('groups: default and automation groups resolve cleanly; critical automations float up', () => {
  const all = tabs().map((t) => (t.chatId === ID.auto ? { ...t, failed: false } : t))
  const bp = botPrefs(defaultPrefs(), 'Bot CTO')
  const groups = resolveBotGroups(all, bp, true)
  assert.deepEqual(groups.map((g) => g.id), [DEFAULT_GROUP_ID, AUTO_GROUP_ID])
  assert.deepEqual(groups[0]!.tabIds, [ID.home, ID.mounted, ID.needsNotMounted])
  assert.deepEqual(groups[1]!.tabIds, [ID.auto])
  assert.equal(groups[1]!.collapsed, true)

  // Failed automation floats back into default instead of hiding inside collapsed automation group.
  const failedAuto = tabs()
  const withAlert = resolveBotGroups(failedAuto, bp, true)
  assert.equal(withAlert.length, 1)
  assert.ok(withAlert[0]!.tabIds.includes(ID.auto))
})

test('groups: cross-group drag, reorder and delete preserve every tab safely', () => {
  const base = [
    { id: DEFAULT_GROUP_ID, name: '默认', icon: 'inbox', color: '', collapsed: false, tabIds: ['a', 'b'] },
    { id: 'backend', name: '后端', icon: 'server', color: '#7aa2f7', collapsed: true, tabIds: ['c'] },
    { id: 'frontend', name: '前端', icon: 'layout', color: '#a98df0', collapsed: false, tabIds: ['d'] }
  ]
  const moved = moveTabInGroups(base, 'a', 'backend', 'c', true)
  assert.deepEqual(moved[0]!.tabIds, ['b'])
  assert.deepEqual(moved[1]!.tabIds, ['c', 'a'])
  assert.equal(moved[1]!.collapsed, false, 'dropping into a collapsed group expands it')

  const reordered = moveGroupInList(moved, 'frontend', -1)
  assert.deepEqual(reordered.map((g) => g.id), [DEFAULT_GROUP_ID, 'frontend', 'backend'])

  const afterDel = deleteGroupFromList(reordered, 'backend')
  assert.deepEqual(afterDel.map((g) => g.id), [DEFAULT_GROUP_ID, 'frontend'])
  assert.deepEqual(afterDel[0]!.tabIds, ['b', 'c', 'a'])

  // Built-in default group cannot be deleted.
  assert.equal(deleteGroupFromList(afterDel, DEFAULT_GROUP_ID).length, 2)
})

test('recent active filter and sort keep working tabs, live workers and tabs inside the time window', () => {
  const now = 10_000_000
  const base = { ...tabs()[0]!, activeWorkers: 0 }
  const workingOld = { ...base, chatId: 'w', working: true, lastActivityAt: now - 5 * 3600_000, updatedAt: null }
  const workerOld = { ...base, chatId: 'wk', working: false, activeWorkers: 1, lastActivityAt: now - 5 * 3600_000, updatedAt: null }
  const fresh = { ...base, chatId: 'f', working: false, lastActivityAt: now - 20 * 60_000, updatedAt: null }
  const stale = { ...base, chatId: 's', working: false, lastActivityAt: now - 120 * 60_000, updatedAt: null }
  assert.equal(isRecentActive(workingOld, 60, now), true)
  assert.equal(isRecentActive(workerOld, 60, now), true)
  assert.equal(isRecentActive(fresh, 60, now), true)
  assert.equal(isRecentActive(stale, 60, now), false)
  assert.equal(isRecentActive(stale, 180, now), true)
  assert.deepEqual(sortByRecent([stale, fresh, workingOld]).map((t) => t.chatId), ['w', 'f', 's'])
})

test('cleanSnippet strips markdown, noisy leading emojis and orchestration headers', () => {
  assert.equal(cleanSnippet('### 🚀 `AI-153` 已合并部署上线'), 'AI-153 已合并部署上线')
  assert.equal(cleanSnippet('──── From: ORCA_SESSION_ID:abc ────\n实际正文内容'), '实际正文内容')
  assert.equal(cleanSnippet('### ✅ [PR #10](https://example.com) 验证通过'), 'PR #10 验证通过')
})

test('unread acks hold until newer activity', () => {
  const tab = tabs().find((t) => t.chatId === ID.mounted)!
  const p = defaultPrefs()
  assert.equal(isUnread(tab, p), true)
  assert.equal(isUnread(tab, { ...p, ackedUnreadAt: { [ID.mounted]: 5000 } }), false)
  assert.equal(isUnread({ ...tab, updatedAt: 6000 }, { ...p, ackedUnreadAt: { [ID.mounted]: 5000 } }), true)
})

test('prefs normalize junk and patch per bot including groups and filter settings', () => {
  const p = normalizePrefs({
    sortMode: 'weird',
    filterMode: 'recent',
    recentWindowMins: 180,
    density: 'compact',
    bots: {
      X: {
        order: ['a', 3],
        groups: [{ id: 'backend', name: '后端', icon: 'server', color: '#7aa2f7', collapsed: false, tabIds: ['a', 'a'] }, { id: 'bad', color: 'javascript:x' }]
      }
    },
    ackedUnreadAt: { a: 1, b: 'x' }
  })
  assert.equal(p.sortMode, 'manual')
  assert.equal(p.filterMode, 'recent')
  assert.equal(p.recentWindowMins, 180)
  assert.equal(p.density, 'compact')
  assert.deepEqual(p.bots.X, {
    order: ['a'],
    pinned: [],
    folded: [],
    unfolded: [],
    groups: [
      { id: 'backend', name: '后端', icon: 'server', color: '#7aa2f7', collapsed: false, tabIds: ['a'] },
      { id: 'bad', name: 'bad', icon: '', color: '', collapsed: false, tabIds: [] }
    ]
  })
  assert.deepEqual(p.ackedUnreadAt, { a: 1 })
  const next = applyPatch(p, {
    bot: 'Y',
    pinned: ['t'],
    sortMode: 'attention',
    viewMode: 'all',
    filterMode: 'pending',
    recentWindowMins: 1440,
    density: 'comfort',
    selectedBot: 'Y'
  })
  assert.deepEqual(next.bots.Y, { order: [], pinned: ['t'], folded: [], unfolded: [], groups: [] })
  assert.equal(next.sortMode, 'attention')
  assert.equal(next.viewMode, 'all')
  assert.equal(next.filterMode, 'pending')
  assert.equal(next.recentWindowMins, 1440)
  assert.equal(next.density, 'comfort')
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
