// Runs the local `orca` CLI (execFile, no shell) with a concurrency cap and a timeout.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'

export type OrcaRunner = (args: string[]) => Promise<string>

const MAX_CONCURRENT = 4
const TIMEOUT_MS = 20_000

/** Where to look for the CLI, best first. Only paths that exist are tried, then bare `orca`. */
export function cliCandidates(env: Record<string, string | undefined>, resourcesPath?: string, platform = process.platform): string[] {
  const home = env.HOME || env.USERPROFILE || homedir()
  if (platform === 'win32') {
    const localApp = env.LOCALAPPDATA
    return [
      env.ORCA_CLI_COMMAND,
      resourcesPath ? `${resourcesPath}\\bin\\orca.exe` : undefined,
      localApp ? `${localApp}\\Programs\\orca\\resources\\bin\\orca.exe` : undefined,
      `${home}\\.local\\bin\\orca.exe`
    ].filter((p): p is string => !!p)
  }
  return [
    env.ORCA_CLI_COMMAND,
    '/Applications/Orca.app/Contents/Resources/bin/orca',
    `${home}/Applications/Orca.app/Contents/Resources/bin/orca`,
    resourcesPath ? `${resourcesPath}/bin/orca` : undefined,
    '/opt/homebrew/bin/orca',
    '/usr/local/bin/orca',
    `${home}/.local/bin/orca`
  ].filter((p): p is string => !!p)
}

let resolvedCli: string | null = null

function cliPath(): string {
  if (resolvedCli) return resolvedCli
  const proc = process as unknown as { resourcesPath?: string }
  resolvedCli = cliCandidates(process.env, proc.resourcesPath).find((p) => existsSync(p)) ?? 'orca'
  return resolvedCli
}

let active = 0
const queue: (() => void)[] = []

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((resolve) => queue.push(resolve))
  active++
  try {
    return await fn()
  } finally {
    active--
    queue.shift()?.()
  }
}

const execRunner: OrcaRunner = (args) =>
  withSlot(
    () =>
      new Promise<string>((resolve, reject) => {
        execFile(
          cliPath(),
          args,
          { shell: false, timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
          (err, stdout, stderr) => {
            // `--json` failures still print a JSON envelope on stdout; let the caller read it.
            if (err && !String(stdout).trim()) reject(new Error(`${err.message}${stderr ? `: ${String(stderr).trim()}` : ''}`))
            else resolve(String(stdout))
          }
        )
      })
  )

let runner: OrcaRunner = execRunner

/** Tests swap the CLI for a fake; `null` restores the real one. */
export function setOrcaRunner(next: OrcaRunner | null): void {
  runner = next ?? execRunner
}

/** Runs `orca <args> --json` and returns `result`, throwing the CLI's own error message. */
export async function orcaJson<T = unknown>(args: string[]): Promise<T> {
  const out = await runner([...args, '--json'])
  let parsed: { ok?: boolean; result?: unknown; error?: { code?: string; message?: string } }
  try {
    parsed = JSON.parse(out)
  } catch {
    throw new Error(`orca ${args.slice(0, 3).join(' ')}: 非 JSON 输出`)
  }
  if (parsed.ok === false) throw new Error(`orca ${args.slice(0, 3).join(' ')}: ${parsed.error?.message ?? parsed.error?.code ?? 'failed'}`)
  return parsed.result as T
}
