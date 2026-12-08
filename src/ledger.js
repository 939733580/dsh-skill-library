/**
 * Skill usage ledger.
 *
 * Every time the `skill` tool runs (the model or the user loading a skill
 * body), a `tools/result` event fires with the skill name. This module appends
 * one JSONL line per invocation to `$DSH_HOME/dsh-skill-library/usage.jsonl`
 * and aggregates them for the panel's statistics view.
 *
 * @module dsh-skill-library/src/ledger
 */

import { promises as fs } from 'node:fs'
import { dirname } from 'node:path'

import { ledgerPath } from './store.js'

const RECENT_LIMIT = 100
const READ_MAX_BYTES = 32 * 1024 * 1024

export function createLedger({ ctx, logger } = {}) {
  const file = ledgerPath()
  let writeQueue = Promise.resolve()

  const record = (entry) => {
    writeQueue = writeQueue.then(
      async () => {
        try {
          await fs.mkdir(dirname(file), { recursive: true })
          await fs.appendFile(file, `${JSON.stringify(entry)}\n`, 'utf8')
        } catch (error) {
          logger?.warn?.(`[skill-library] ledger append failed: ${error?.message ?? error}`)
        }
      },
      async () => {
        /* keep chain alive */
      },
    )
  }

  // The native `skill` tool loads a skill body; its result event is the
  // invocation signal. exec.arguments.name carries the skill name.
  const onResult = (exec, result) => {
    try {
      if (!exec || exec.name !== 'skill') return
      const skill = exec.arguments && typeof exec.arguments.name === 'string' ? exec.arguments.name.trim() : ''
      if (skill.length === 0) return
      const ok = !(result && result.isError)
      const entry = { ts: new Date().toISOString(), skill, ok }
      if (!ok) {
        const message = result?.error?.message ?? result?.error
        entry.error = typeof message === 'string' ? message.slice(0, 200) : 'error'
      }
      record(entry)
    } catch {
      /* never let bookkeeping break a session */
    }
  }

  let disposed = false
  if (ctx && typeof ctx.on === 'function') {
    const off = ctx.on('tools/result', onResult)
    disposed = () => {
      if (typeof off === 'function') off()
    }
  }

  return {
    file,
    dispose: () => {
      if (!disposed) return
      disposed()
      disposed = true
    },
    /** Aggregate: per-skill {calls, failures, lastUsed} + recent events. */
    async summarize() {
      const { perSkill, recent } = await readEvents(file)
      return { perSkill, recent }
    },
    /** Truncate the ledger (keeps the file, empties content). */
    async clear() {
      try {
        await fs.mkdir(dirname(file), { recursive: true })
        await fs.writeFile(file, '', 'utf8')
      } catch (error) {
        if (error && error.code !== 'ENOENT') throw error
      }
      return { ok: true }
    },
  }
}

/** Read the JSONL ledger and build aggregates. */
export async function readEvents(file) {
  const perSkill = new Map()
  const recent = []
  let text
  try {
    const stat = await fs.stat(file)
    if (stat.size === 0) return { perSkill: {}, recent }
    const handle = await fs.open(file, 'r')
    try {
      const buffer = Buffer.alloc(Math.min(stat.size, READ_MAX_BYTES))
      await handle.read(buffer, 0, buffer.length, Math.max(0, stat.size - buffer.length))
      text = buffer.toString('utf8')
    } finally {
      await handle.close()
    }
  } catch {
    return { perSkill: {}, recent }
  }
  const lines = text.split('\n')
  // When truncated, the first line may be partial — drop it.
  const start = lines[0]?.startsWith('{') ? 0 : 1
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i].trim()
    if (line.length === 0) continue
    let entry
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    if (!entry || typeof entry.skill !== 'string') continue
    const current = perSkill.get(entry.skill) ?? { calls: 0, failures: 0, lastUsed: null }
    current.calls += 1
    if (entry.ok === false) current.failures += 1
    if (typeof entry.ts === 'string' && (!current.lastUsed || entry.ts > current.lastUsed)) current.lastUsed = entry.ts
    perSkill.set(entry.skill, current)
    recent.push({ ts: typeof entry.ts === 'string' ? entry.ts : '', skill: entry.skill, ok: entry.ok !== false, error: typeof entry.error === 'string' ? entry.error : '' })
  }
  recent.sort((a, b) => (b.ts || '').localeCompare(a.ts || ''))
  const out = {}
  for (const [skill, value] of perSkill) out[skill] = value
  return { perSkill: out, recent: recent.slice(0, RECENT_LIMIT) }
}
