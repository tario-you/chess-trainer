import { create } from 'zustand'
import Dexie, { type EntityTable } from 'dexie'
import { db, SYNC_TABLES, type SyncRow, type SyncTable } from '../db/db'
import { observeStamp } from '../db/stamp'
import type { Glicko } from '../features/puzzles/glicko'
import { readBackupRows } from './backup'
import { mergeRow } from './merge'

/**
 * Progress kept in a private GitHub repository of the user's own, by the Mac app (mac/progress.swift): one file
 * per table, a row a line, in one commit per sync. The app reaches GitHub through the `gh` the user is signed in
 * with, so no token is stored or seen here. Each side's rows merge as they do between two devices.
 */
interface Reply {
  /** the HTTP status; 0 when gh is missing, signed out or offline */
  status: number
  body: string
}
/** Everything in one question: the newest commit and, unless this device has it already, the files in it. */
type Request = { all: string; names: readonly string[] } | { connect: true } | { method: string; path: string; body?: string }
interface Bridge {
  postMessage(m: Request): Promise<Reply>
}

const bridge = (): Bridge | undefined => (globalThis as { webkit?: { messageHandlers?: { progress?: Bridge } } }).webkit?.messageHandlers?.progress

export const githubConfigured = !!bridge()

interface GithubState {
  /** "owner/name" once it is known */
  repo: string | null
  /** false on a phone without a key of its own: it saves through the Mac app near it (ios/Mac.swift) */
  key: boolean
  syncing: boolean
  lastSync: number | null
  error: string | null
  /** nothing of theirs has ever come in here: what this device shows would read as their progress, and is not */
  arriving: boolean
  /** bumped when rows from GitHub changed what is saved here: a screen that keeps its own copy reads it again */
  pulled: number
}

const STATE_KEY = 'oc-github'
/** they chose to start on this phone before it had their progress */
const ALONE = 'oc-alone'
export function startAlone() {
  localStorage.setItem(ALONE, '1')
  useGithub.setState({ arriving: false })
}
/** The commit this device last matched, and a fingerprint of each file in it. */
interface Kept {
  head: string | null
  files: Partial<Record<SyncTable, string>>
  at: number | null
}

function kept(): Kept {
  try {
    const k = JSON.parse(localStorage.getItem(STATE_KEY) ?? '') as Kept
    if (typeof k === 'object' && k && typeof k.files === 'object') return k
  } catch {
    /* nothing kept yet */
  }
  return { head: null, files: {}, at: null }
}

export const useGithub = create<GithubState>(() => ({ repo: null, key: true, syncing: false, lastSync: kept().at, error: null, arriving: githubConfigured && !kept().at && !localStorage.getItem(ALONE), pulled: 0 }))

const table = (name: SyncTable) => db[name] as unknown as EntityTable<SyncRow, 'id'>
const file = (name: SyncTable) => `${name}.json`

/** A table as its file: one row a line in a steady order, so a commit shows only what changed. */
export function fileOf(rows: SyncRow[]): string {
  const lines = rows.toSorted((a, b) => (a.id < b.id ? -1 : 1)).map((r) => JSON.stringify(r))
  return `[\n${lines.join(',\n')}\n]\n`
}

/** A short fingerprint of a file (FNV-1a over two halves): only ever compared with this device's own. */
export function fingerprint(text: string): string {
  let a = 0x811c9dc5
  let b = 0x01000193
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193)
    b = Math.imul(b ^ (c + i), 0x85ebca6b)
  }
  return `${text.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`
}

class GithubError extends Error {}

async function call(method: string, path: string, body?: unknown, allow: number[] = []): Promise<Reply> {
  const r = await bridge()!.postMessage({ method, path, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  if ((r.status < 200 || r.status > 299) && !allow.includes(r.status)) throw new GithubError(r.status ? `GitHub ${r.status}` : r.body || 'offline')
  return r
}
const json = <T>(r: Reply) => JSON.parse(r.body) as T

/** What a commit says: the numbers a person would look for. */
async function headline(): Promise<string> {
  const rating = ((await db.kv.get('puzzleRating'))?.value as Glicko | undefined)?.rating
  const tries = await db.puzzleAttempts.filter((a) => !a.deleted).count()
  // of the two apps that save here only the phone's has a touch screen
  return `${tries} puzzles${rating ? `, rated ${Math.round(rating)}` : ''}${navigator.maxTouchPoints ? ', from the phone' : ''}`
}

interface All {
  repo: string
  branch: string
  key?: boolean
  head: string | null
  /** the text of each file at `head`; none of them when this device named that commit */
  files: Partial<Record<SyncTable, string>>
}

/** Merges the files of a commit into this device. */
async function pull(files: All['files']) {
  // a file that isn't ours, or was edited by hand into something else, changes nothing here
  const remote = SYNC_TABLES.map((name) => [name, files[name] ? readBackupRows(name, JSON.parse(files[name])) : []] as const)
  let changed = 0
  await db.transaction('rw', SYNC_TABLES.map(table), async () => {
    for (const [name, rows] of remote) {
      if (!rows.length) continue
      const local = await table(name).bulkGet(rows.map((r) => r.id))
      const keep = rows.flatMap((r, i) => mergeRow(name, local[i], r) ?? [])
      if (keep.length) await table(name).bulkPut(keep)
      changed += keep.length
    }
  })
  if (changed) useGithub.setState((s) => ({ pulled: s.pulled + 1 }))
  for (const [, rows] of remote) for (const r of rows) observeStamp(r.updatedAt)
}

/** Brings this device and the repository together: first theirs into ours, then ours into a commit. */
export async function syncGithub(): Promise<void> {
  // another device can commit between our reading and our writing: then theirs is merged first
  for (let tries = 0; tries < 4; tries++) {
    const last = kept()
    const r = await bridge()!.postMessage({ all: last.head ?? '', names: SYNC_TABLES })
    if (r.status !== 200) {
      if (r.body === NOT_CONNECTED) useGithub.setState({ key: false })
      throw new GithubError(r.body || 'offline')
    }
    const { repo, branch, key = true, head, files: theirs } = json<All>(r)
    useGithub.setState({ repo, key })
    if (head && head !== last.head) await pull(theirs)
    // on screen before anything of this device is sent
    useGithub.setState({ arriving: false })
    const files = { ...(head && head === last.head ? last.files : {}) }
    const changed: { path: string; mode: string; type: string; content: string }[] = []
    for (const name of SYNC_TABLES) {
      const rows = await table(name).toArray()
      const content = fileOf(rows)
      const print = fingerprint(content)
      if (files[name] === print) continue
      files[name] = print
      changed.push({ path: file(name), mode: '100644', type: 'blob', content })
    }
    const done = (sha: string | null) => {
      const at = Date.now()
      localStorage.setItem(STATE_KEY, JSON.stringify({ head: sha, files, at } satisfies Kept))
      useGithub.setState({ lastSync: at })
    }
    if (!changed.length) return done(head)
    const parent = head && json<{ tree: { sha: string } }>(await call('GET', `git/commits/${head}`)).tree.sha
    const tree = json<{ sha: string }>(await call('POST', 'git/trees', { ...(parent ? { base_tree: parent } : {}), tree: changed })).sha
    // the same files as they stand there already
    if (parent === tree) return done(head)
    const sha = json<{ sha: string }>(await call('POST', 'git/commits', { message: await headline(), tree, parents: head ? [head] : [] })).sha
    const set = head
      ? await call('PATCH', `git/refs/heads/${branch}`, { sha, force: false }, [409, 422])
      : await call('POST', 'git/refs', { ref: `refs/heads/${branch}`, sha }, [409, 422])
    if (set.status < 300) return done(sha)
  }
  throw new GithubError('busy')
}

let running: Promise<void> | null = null
let dirty = false

/** The phone has no Mac near it and no key for GitHub; its app takes one (ios/GitHubKey.swift). */
export const NOT_CONNECTED = 'not connected'
export const connectGithub = () => void bridge()?.postMessage({ connect: true })

/** Syncs now; while a sync is on its way, once more after it when something changed meanwhile. */
export function syncGithubNow(): Promise<void> {
  if (!githubConfigured) return Promise.resolve()
  if (running) return running.then(() => (dirty && !useGithub.getState().error ? syncGithubNow() : undefined))
  dirty = false
  running = (async () => {
    useGithub.setState({ syncing: true, error: null })
    try {
      await syncGithub()
    } catch (e) {
      dirty = true
      useGithub.setState({ error: e instanceof Error ? e.message : String(e) })
      // a Mac without GitHub is a place to train like any other; a phone says what it waits for (ui/Arriving.tsx)
      if (!navigator.maxTouchPoints) useGithub.setState({ arriving: false })
    } finally {
      running = null
      useGithub.setState({ syncing: false })
    }
  })()
  return running
}

/** a pause this long after the last change, and never later than this after the first */
const QUIET = 8_000
const LONGEST = 45_000
/** after a failure, and after more of them in a row: the first is mostly one bad moment of the Wi-Fi */
const RETRY = [3_000, 10_000, 60_000]

/** Keeps the repository up to date on its own: at the start, soon after every change, and as the app closes. */
export function startGithubSync(): () => void {
  if (!githubConfigured) return () => {}
  let timer = 0
  let first = 0
  let failed = 0
  const plan = (ms: number) => {
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      first = 0
      void syncGithubNow().then(() => {
        failed = useGithub.getState().error ? failed + 1 : 0
        if (failed) plan(RETRY[Math.min(failed, RETRY.length) - 1])
      })
    }, ms)
  }
  const onChange = (parts: Record<string, unknown>) => {
    if (!Object.keys(parts).some((p) => SYNC_TABLES.some((t) => p.startsWith(`idb://${db.name}/${t}/`)))) return
    // the rows a sync itself brings in need no sync of their own, but cost nothing: it finds nothing to send
    dirty = true
    first ||= Date.now()
    plan(Math.max(0, Math.min(QUIET, first + LONGEST - Date.now())))
  }
  Dexie.on('storagemutated', onChange)
  const online = () => plan(0)
  window.addEventListener('online', online)
  // back at this device: what the other one played meanwhile comes in first
  const back = () => document.visibilityState === 'visible' && Date.now() - (useGithub.getState().lastSync ?? 0) > 5_000 && plan(0)
  window.addEventListener('focus', back)
  document.addEventListener('visibilitychange', back)
  // the app asks for this before it quits
  const flush = async () => {
    if (running || dirty) await syncGithubNow()
  }
  const app = window as { flushProgress?: () => Promise<void>; syncProgress?: () => void }
  app.flushProgress = flush
  app.syncProgress = online
  plan(1_500)
  return () => {
    clearTimeout(timer)
    Dexie.on('storagemutated').unsubscribe(onChange)
    window.removeEventListener('online', online)
    window.removeEventListener('focus', back)
    document.removeEventListener('visibilitychange', back)
    delete app.flushProgress
    delete app.syncProgress
  }
}
