// Read-only export for Workflow scripts:
//   node src/export-snapshot.ts            -> prints the snapshot JSON
//   node src/export-snapshot.ts --write    -> also writes ~/.local/state/orca-bot-tabs/snapshot.json
// It only runs read commands (bot list/chats/item list, worktree ps, worker-list); it never sends.
import { fileURLToPath } from 'node:url'
import { collectBoard } from './collector.ts'
import { buildSnapshot, writeSnapshotAtomic } from './snapshot.ts'

export async function exportSnapshot(options: { write?: boolean; file?: string } = {}) {
  const board = await collectBoard()
  if (options.write) writeSnapshotAtomic(board, options.file)
  return buildSnapshot(board)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const fileArg = process.argv.indexOf('--file')
  exportSnapshot({
    write: process.argv.includes('--write') || fileArg > 0,
    file: fileArg > 0 ? process.argv[fileArg + 1] : undefined
  }).then(
    (snapshot) => process.stdout.write(`${JSON.stringify(snapshot, null, 2)}\n`),
    (err) => {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`)
      process.exitCode = 1
    }
  )
}
