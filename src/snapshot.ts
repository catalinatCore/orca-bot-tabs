// The global snapshot Workflow reads: a trimmed Board, written atomically.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Board, Tab } from './protocol.ts'

export const SNAPSHOT_VERSION = 1

export function defaultSnapshotPath(): string {
  return join(homedir(), '.local', 'state', 'orca-bot-tabs', 'snapshot.json')
}

function clip(text: string | null, max: number): string | null {
  if (!text) return text
  return text.length > max ? `${text.slice(0, max)}…` : text
}

function slimTab(t: Tab) {
  return {
    chatId: t.chatId,
    title: t.title,
    home: t.home,
    automation: t.automation,
    mounted: t.mounted,
    state: t.state,
    unread: t.unread,
    working: t.working,
    failed: t.failed,
    lastActivityAt: t.lastActivityAt,
    updatedAt: t.updatedAt,
    openItemsCount: t.openItemsCount,
    activeWorkers: t.activeWorkers,
    lastAsked: clip(t.lastAsked, 280),
    lastSaid: clip(t.lastSaid, 280),
    needsYouItems: t.needsYouItems.map((i) => ({
      uid: i.uid,
      number: i.number,
      title: i.title,
      version: i.version,
      eventId: i.question?.eventId ?? null,
      gist: clip(i.question?.gist ?? null, 400),
      decisions: i.question?.decisions ?? [],
      links: i.links
    }))
  }
}

export function buildSnapshot(board: Board) {
  return {
    version: SNAPSHOT_VERSION,
    generatedAt: new Date(board.generatedAt).toISOString(),
    summary: board.summary,
    bots: board.bots.map((b) => ({
      id: b.id,
      name: b.name,
      agent: b.agent,
      needsYouCount: b.needsYouCount,
      unreadCount: b.unreadCount,
      workingCount: b.workingCount,
      activeWorkers: b.activeWorkers,
      failedCount: b.failedCount,
      tabs: b.tabs.map(slimTab),
      recentHistory: b.recentHistory.map((t) => ({
        chatId: t.chatId,
        title: t.title,
        lastActivityAt: t.lastActivityAt,
        lastSaid: clip(t.lastSaid, 160)
      }))
    })),
    errors: board.errors
  }
}

/** Writes beside the target then renames, so a reader never sees half a file. */
export function writeSnapshotAtomic(board: Board, file = defaultSnapshotPath()): string {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  writeFileSync(tmp, `${JSON.stringify(buildSnapshot(board), null, 2)}\n`)
  renameSync(tmp, file)
  return file
}
