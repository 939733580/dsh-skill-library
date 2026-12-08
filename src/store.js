/**
 * Durable state document for dsh-skill-library.
 *
 * File: `$DSH_HOME/dsh-skill-library/state.json` (or `config.file` when set).
 * Holds everything the manager remembers about skills that the skill files
 * themselves cannot carry: categories, tags, import origin, trash index.
 *
 * Writes are atomic (tmp file + rename) and serialized through a promise
 * chain so concurrent route handlers cannot interleave.
 *
 * @module dsh-skill-library/src/store
 */

import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const STATE_VERSION = 1
export const STATE_DIR_NAME = 'dsh-skill-library'
export const STATE_FILE_NAME = 'state.json'
export const LEDGER_FILE_NAME = 'usage.jsonl'
export const TRASH_DIR_NAME = 'trash'

/** Resolve $DSH_HOME the same way the host does. */
export function dshHome() {
  const fromEnv = process.env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv.trim().length > 0) return fromEnv.trim()
  return join(homedir(), '.dsh')
}

/** Default state directory: $DSH_HOME/dsh-skill-library. */
export function managerDir() {
  return join(dshHome(), STATE_DIR_NAME)
}

/** Default state file path. */
export function statePath() {
  return join(managerDir(), STATE_FILE_NAME)
}

/** Default usage ledger path. */
export function ledgerPath() {
  return join(managerDir(), LEDGER_FILE_NAME)
}

/** Default trash directory. */
export function trashDir() {
  return join(managerDir(), TRASH_DIR_NAME)
}

export function defaultState() {
  return {
    version: STATE_VERSION,
    settings: { skillsDir: '' },
    categories: [], // [{id, name, order}]
    categoryOf: {}, // {skillName: categoryId}
    tags: {}, // {skillName: [tag, ...]}
    origin: {}, // {skillName: {kind, label, url, subdir, importedAt, contentHash}}
    trash: [], // [{id, name, dirName, movedAt, note}]
  }
}

let idCounter = 0
export function newId(prefix) {
  idCounter += 1
  const stamp = Date.now().toString(36)
  const rand = Math.random().toString(36).slice(2, 8)
  return `${prefix}-${stamp}${idCounter.toString(36)}${rand}`
}

/** Normalize an untrusted raw document into the stored shape (missing → default). */
export function normalizeState(raw) {
  const base = defaultState()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base
  const out = { ...base }
  out.version = STATE_VERSION
  if (raw.settings && typeof raw.settings === 'object') {
    out.settings.skillsDir = typeof raw.settings.skillsDir === 'string' ? raw.settings.skillsDir : ''
  }
  if (Array.isArray(raw.categories)) {
    out.categories = raw.categories
      .filter((item) => item && typeof item === 'object' && typeof item.id === 'string')
      .map((item, index) => ({
        id: item.id,
        name: typeof item.name === 'string' && item.name.trim().length > 0 ? item.name.trim().slice(0, 40) : `分类${index + 1}`,
        order: Number.isFinite(item.order) ? item.order : index,
      }))
      .sort((a, b) => a.order - b.order)
  }
  if (raw.categoryOf && typeof raw.categoryOf === 'object') {
    const valid = new Set(out.categories.map((item) => item.id))
    for (const [name, id] of Object.entries(raw.categoryOf)) {
      if (typeof name === 'string' && typeof id === 'string' && valid.has(id)) out.categoryOf[name] = id
    }
  }
  if (raw.tags && typeof raw.tags === 'object') {
    for (const [name, list] of Object.entries(raw.tags)) {
      if (typeof name !== 'string' || !Array.isArray(list)) continue
      const clean = [...new Set(list.filter((tag) => typeof tag === 'string' && tag.trim().length > 0).map((tag) => tag.trim().slice(0, 24)))].slice(0, 12)
      if (clean.length > 0) out.tags[name] = clean
    }
  }
  if (raw.origin && typeof raw.origin === 'object') {
    for (const [name, info] of Object.entries(raw.origin)) {
      if (typeof name !== 'string' || !info || typeof info !== 'object') continue
      out.origin[name] = {
        kind: typeof info.kind === 'string' ? info.kind : 'unknown',
        label: typeof info.label === 'string' ? info.label : '',
        url: typeof info.url === 'string' ? info.url : '',
        subdir: typeof info.subdir === 'string' ? info.subdir : '',
        importedAt: typeof info.importedAt === 'string' ? info.importedAt : '',
        contentHash: typeof info.contentHash === 'string' ? info.contentHash : '',
      }
    }
  }
  if (Array.isArray(raw.trash)) {
    out.trash = raw.trash
      .filter((item) => item && typeof item === 'object' && typeof item.id === 'string' && typeof item.dirName === 'string')
      .map((item) => ({
        id: item.id,
        name: typeof item.name === 'string' ? item.name : '',
        dirName: item.dirName,
        movedAt: typeof item.movedAt === 'string' ? item.movedAt : '',
        note: typeof item.note === 'string' ? item.note : '',
      }))
  }
  return out
}

export class StateStore {
  /**
   * @param {{file?: string, logger?: {warn?: Function}}} [options]
   */
  constructor(options = {}) {
    this.file = typeof options.file === 'string' && options.file.trim().length > 0 ? options.file.trim() : statePath()
    this.logger = options.logger ?? undefined
    this._queue = Promise.resolve()
  }

  /** Read the state file; missing/corrupt → defaults (corruption is logged + backed up). */
  async read() {
    let raw
    try {
      raw = await fs.readFile(this.file, 'utf8')
    } catch (error) {
      if (error && error.code === 'ENOENT') return defaultState()
      this.logger?.warn?.(`[skill-library] cannot read state file: ${error?.message ?? error}`)
      return defaultState()
    }
    try {
      return normalizeState(JSON.parse(raw))
    } catch (error) {
      this.logger?.warn?.(`[skill-library] state file unreadable (${error?.message ?? error}); backing up and resetting`)
      try {
        await fs.copyFile(this.file, `${this.file}.corrupt-${Date.now()}`)
      } catch {
        /* best effort */
      }
      return defaultState()
    }
  }

  /**
   * Serialize + atomically write a mutator's result.
   * @param {(state: object) => object|void} mutator - pure-ish update; may mutate in place.
   * @returns {Promise<object>} the written state.
   */
  async update(mutator) {
    const run = async () => {
      const current = await this.read()
      const next = mutator(current) ?? current
      const normalized = normalizeState(next)
      await fs.mkdir(dirname(this.file), { recursive: true })
      const tmp = `${this.file}.tmp-${process.pid}-${Date.now()}`
      await fs.writeFile(tmp, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8')
      await fs.rename(tmp, this.file)
      return normalized
    }
    const result = this._queue.then(run, run)
    // Keep the chain alive even if this update rejects.
    this._queue = result.then(() => undefined, () => undefined)
    return result
  }
}
