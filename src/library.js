/**
 * Skill library scanning and file operations.
 *
 * Skills live as directories under the user skill root (`$DSH_HOME/skills` by
 * default), each with a SKILL.md carrying YAML frontmatter. This module:
 * - scans the root into a rich skill list for the panel;
 * - reads/writes individual files inside a skill directory (path-confined);
 * - toggles model/user invocation via the canonical frontmatter keys;
 * - creates, renames, deletes (to trash), restores and purges skills.
 *
 * @module dsh-skill-library/src/library
 */

import { promises as fs, constants } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, join, normalize, resolve, sep } from 'node:path'

import { dshHome, newId, trashDir } from './store.js'
import {
  buildSkillDocument,
  getBoolean,
  parseFrontmatter,
  removeKey,
  serializeFrontmatter,
  setBoolean,
  getString,
  toMap,
} from './frontmatter.js'

const MAX_FILES_PER_SKILL = 400
const SKIP_DIRS = new Set(['.git', 'node_modules', '__pycache__', '.venv', '.dsh'])

/** Resolve the effective skills root (config override → $DSH_HOME/skills). */
export function resolveSkillsDir(configured) {
  if (typeof configured === 'string' && configured.trim().length > 0) return resolve(configured.trim())
  return join(dshHome(), 'skills')
}

/** Reject unsafe skill names (no path separators, no leading dot, sane length). */
export function validateSkillName(name) {
  const value = String(name ?? '').trim()
  if (value.length === 0) return { ok: false, error: 'name-required' }
  if (value.length > 80) return { ok: false, error: 'name-too-long' }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)) return { ok: false, error: 'name-invalid' }
  return { ok: true, name: value }
}

/** Confine a relative path inside `root`; returns the absolute path or null. */
export function safeJoin(root, relPath) {
  const value = String(relPath ?? '').replace(/\\/g, '/')
  if (value.length === 0) return null
  if (value.startsWith('/') || /^[A-Za-z]:/.test(value)) return null
  const normalized = normalize(value)
  if (normalized.split('/').some((part) => part === '..')) return null
  const target = resolve(root, normalized)
  const rootResolved = resolve(root)
  if (target !== rootResolved && !target.startsWith(rootResolved + sep)) return null
  return target
}

/** Recursive file listing with limits. Returns [{rel, size, mtime}] sorted by rel. */
export async function listFiles(dir, rootForRel = dir) {
  const out = []
  let truncated = false
  const walk = async (current, prefix) => {
    if (out.length >= MAX_FILES_PER_SKILL) {
      truncated = true
      return
    }
    let entries
    try {
      entries = await fs.readdir(current, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (out.length >= MAX_FILES_PER_SKILL) {
        truncated = true
        return
      }
      if (entry.name.startsWith('.') && entry.name !== '.well-known') continue
      if (SKIP_DIRS.has(entry.name)) continue
      const full = join(current, entry.name)
      const rel = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        await walk(full, rel)
      } else if (entry.isFile()) {
        try {
          const stat = await fs.stat(full)
          out.push({ rel, size: stat.size, mtime: stat.mtimeMs })
        } catch {
          /* vanished mid-scan */
        }
      }
    }
  }
  await walk(dir, '')
  return { files: out, truncated }
}

/**
 * Scan the skills root.
 * @param {{skillsDir: string, state: object, stats?: object, categoryOf?: object}} options
 * @returns {Promise<{skills: Array, skillsDir: string, errors: Array}>}
 */
export async function scanSkills({ skillsDir, state, stats = {} }) {
  let entries
  try {
    entries = await fs.readdir(skillsDir, { withFileTypes: true })
  } catch (error) {
    if (error && error.code === 'ENOENT') return { skills: [], skillsDir, errors: [] }
    throw error
  }
  const skills = []
  const errors = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
    const dir = join(skillsDir, entry.name)
    try {
      const skill = await inspectSkillDir(dir, entry.name, skillsDir, state, stats)
      if (skill) skills.push(skill)
    } catch (error) {
      errors.push({ name: entry.name, message: String(error?.message ?? error) })
    }
  }
  // Order by the DISPLAY name (frontmatter `name`, falling back to the directory
  // name) so the list matches what the user reads. Sorting by directory name made
  // entries look scrambled whenever the two differed (e.g. skills-*-master-<hash>).
  skills.sort((a, b) =>
    String(a.name || '').localeCompare(String(b.name || ''), 'en', { sensitivity: 'base' })
    || String(a.dirName || '').localeCompare(String(b.dirName || '')),
  )
  return { skills, skillsDir, errors }
}

/** Inspect one skill directory; null when it holds no SKILL.md (not a skill). */
async function inspectSkillDir(dir, dirName, skillsDir, state, stats) {
  const skillMdPath = join(dir, 'SKILL.md')
  let hasSkillMd = false
  try {
    await fs.access(skillMdPath, constants.F_OK)
    hasSkillMd = true
  } catch {
    /* no SKILL.md */
  }
  if (!hasSkillMd) return null

  const text = await fs.readFile(skillMdPath, 'utf8')
  const parsed = parseFrontmatter(text)
  const frontmatterIssue = analyzeFrontmatter(parsed)
  const map = toMap(parsed.items)
  const fmName = getString(parsed.items, 'name')
  const name = fmName && fmName.length > 0 ? fmName : dirName
  const description = getString(parsed.items, 'description') ?? ''
  const whenToUse = getString(parsed.items, 'whenToUse') ?? ''
  const disableModel = getBoolean(parsed.items, 'disable-model-invocation')
  const userInvocableRaw = getBoolean(parsed.items, 'user-invocable')
  const modelInvocable = disableModel !== true
  const userInvocable = userInvocableRaw !== false

  const { files, truncated } = await listFiles(dir)
  let dirStat
  try {
    dirStat = await fs.stat(dir)
  } catch {
    dirStat = { mtimeMs: 0 }
  }
  const totalSize = files.reduce((sum, file) => sum + file.size, 0)
  const stat = stats?.[name] ?? stats?.[dirName] ?? {}
  return {
    name,
    dirName,
    path: dir,
    description,
    whenToUse,
    modelInvocable,
    userInvocable,
    frontmatterIssue,
    fileCount: files.length,
    filesTruncated: truncated,
    totalSize,
    mtime: dirStat.mtimeMs ?? 0,
    files,
    category: state?.categoryOf?.[name] ?? state?.categoryOf?.[dirName] ?? null,
    tags: state?.tags?.[name] ?? state?.tags?.[dirName] ?? [],
    origin: state?.origin?.[name] ?? state?.origin?.[dirName] ?? null,
    stats: { calls: stat.calls ?? 0, failures: stat.failures ?? 0, lastUsed: stat.lastUsed ?? null },
  }
}

/** Classify frontmatter problems that make the registry ignore the skill. */
function analyzeFrontmatter(parsed) {
  if (!parsed.found) return parsed.error ?? 'missing-frontmatter'
  const map = toMap(parsed.items)
  for (const legacy of ['modelInvocable', 'userInvocable', 'disableModelInvocation']) {
    if (map.has(legacy)) return `legacy-key:${legacy}`
  }
  const name = getString(parsed.items, 'name')
  const description = getString(parsed.items, 'description')
  if (!name || name.length === 0) return 'missing-name'
  if (!description || description.length === 0) return 'missing-description'
  return null
}

/** Read one file inside a skill directory. */
export async function readSkillFile({ skillsDir, name, relPath }) {
  const dir = resolve(join(skillsDir, name))
  const target = safeJoin(dir, relPath && relPath.length > 0 ? relPath : 'SKILL.md')
  if (!target) throw Object.assign(new Error('unsafe-path'), { code: 'unsafe-path' })
  const content = await fs.readFile(target, 'utf8')
  const stat = await fs.stat(target)
  return { content, size: stat.size, mtime: stat.mtimeMs }
}

/** Write one file inside a skill directory (creates parents; refuses outside). */
export async function writeSkillFile({ skillsDir, name, relPath, content }) {
  const dir = resolve(join(skillsDir, name))
  const target = safeJoin(dir, relPath && relPath.length > 0 ? relPath : 'SKILL.md')
  if (!target) throw Object.assign(new Error('unsafe-path'), { code: 'unsafe-path' })
  const { mkdir } = await import('node:fs/promises')
  await mkdir(dirnameOf(target), { recursive: true })
  await fs.writeFile(target, String(content ?? ''), 'utf8')
  const stat = await fs.stat(target)
  return { size: stat.size, mtime: stat.mtimeMs }
}

function dirnameOf(p) {
  const index = p.lastIndexOf(sep)
  return index <= 0 ? p : p.slice(0, index)
}

/**
 * Toggle model/user invocation by rewriting SKILL.md frontmatter.
 * Enabling removes the canonical key (registry default), disabling writes it.
 */
export async function toggleSkillInvocation({ skillsDir, name, modelInvocable, userInvocable }) {
  const dir = resolve(join(skillsDir, name))
  const target = join(dir, 'SKILL.md')
  const text = await fs.readFile(target, 'utf8')
  const parsed = parseFrontmatter(text)
  if (!parsed.found) throw Object.assign(new Error('no-frontmatter'), { code: 'no-frontmatter' })
  const items = parsed.items
  // Migrate legacy camelCase keys first: otherwise the toggle would add the
  // canonical key next to the retained legacy one and the registry would keep
  // ignoring the skill.
  const legacyDisable = getBoolean(items, 'disableModelInvocation')
  const legacyModel = getBoolean(items, 'modelInvocable')
  const legacyUser = getBoolean(items, 'userInvocable')
  if (legacyDisable !== undefined) setBoolean(items, 'disable-model-invocation', legacyDisable ? true : undefined)
  else if (legacyModel !== undefined) setBoolean(items, 'disable-model-invocation', legacyModel ? undefined : true)
  if (legacyUser !== undefined) setBoolean(items, 'user-invocable', legacyUser ? undefined : false)
  removeKey(items, 'disableModelInvocation')
  removeKey(items, 'modelInvocable')
  removeKey(items, 'userInvocable')
  if (typeof modelInvocable === 'boolean') {
    setBoolean(items, 'disable-model-invocation', modelInvocable ? undefined : true)
  }
  if (typeof userInvocable === 'boolean') {
    setBoolean(items, 'user-invocable', userInvocable ? undefined : false)
  }
  const next = serializeFrontmatter(items, parsed.body)
  await fs.writeFile(target, next, 'utf8')
  return { modelInvocable: modelInvocable ?? getBoolean(items, 'disable-model-invocation') !== true, userInvocable: userInvocable ?? getBoolean(items, 'user-invocable') !== false }
}

/** Create a new skill directory with a starter SKILL.md. */
export async function createSkill({ skillsDir, name, description, content }) {
  const checked = validateSkillName(name)
  if (!checked.ok) throw Object.assign(new Error(checked.error), { code: checked.error })
  const dir = join(skillsDir, checked.name)
  try {
    await fs.access(dir)
    throw Object.assign(new Error('exists'), { code: 'exists' })
  } catch (error) {
    if (error && error.code === 'exists') throw error
    /* ENOENT → free to create */
  }
  await fs.mkdir(dir, { recursive: false })
  const document = buildSkillDocument(checked.name, description ?? '', content)
  await fs.writeFile(join(dir, 'SKILL.md'), document, 'utf8')
  return { name: checked.name, path: dir }
}

/** Rename a skill directory (frontmatter `name` is updated to match). */
export async function renameSkill({ skillsDir, name, newName, state }) {
  const checked = validateSkillName(newName)
  if (!checked.ok) throw Object.assign(new Error(checked.error), { code: checked.error })
  const from = resolve(join(skillsDir, name))
  const to = resolve(join(skillsDir, checked.name))
  if (from === to) return { name }
  try {
    await fs.access(to)
    throw Object.assign(new Error('exists'), { code: 'exists' })
  } catch (error) {
    if (error && error.code === 'exists') throw error
  }
  // Update frontmatter name first so the directory rename cannot leave a
  // skill whose frontmatter points at the old name.
  const skillMd = join(from, 'SKILL.md')
  try {
    const text = await fs.readFile(skillMd, 'utf8')
    const parsed = parseFrontmatter(text)
    if (parsed.found) {
      const { setString } = await import('./frontmatter.js')
      setString(parsed.items, 'name', checked.name)
      await fs.writeFile(skillMd, serializeFrontmatter(parsed.items, parsed.body), 'utf8')
    }
  } catch {
    /* rename the directory even if SKILL.md is unreadable */
  }
  await fs.rename(from, to)
  return { name: checked.name }
}

/** Move a skill directory into the trash; returns the trash entry. */
export async function deleteSkillToTrash({ skillsDir, name }) {
  const dir = resolve(join(skillsDir, name))
  const rootResolved = resolve(skillsDir)
  if (dir === rootResolved || !dir.startsWith(rootResolved + sep)) {
    throw Object.assign(new Error('unsafe-path'), { code: 'unsafe-path' })
  }
  try {
    await fs.access(dir)
  } catch {
    throw Object.assign(new Error('not-found'), { code: 'not-found' })
  }
  const tDir = trashDir()
  await fs.mkdir(tDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const dirName = `${stamp}-${name}`
  const target = join(tDir, dirName)
  await fs.rename(dir, target)
  return { id: newId('tr'), name, dirName, movedAt: new Date().toISOString(), note: '' }
}

/** Restore a trashed skill directory back into the skills root. */
export async function restoreFromTrash({ skillsDir, entry }) {
  const source = join(trashDir(), entry.dirName)
  const target = resolve(join(skillsDir, entry.name))
  try {
    await fs.access(source)
  } catch {
    throw Object.assign(new Error('trash-missing'), { code: 'trash-missing' })
  }
  try {
    await fs.access(target)
    throw Object.assign(new Error('exists'), { code: 'exists' })
  } catch (error) {
    if (error && error.code === 'exists') throw error
  }
  await fs.mkdir(resolve(skillsDir), { recursive: true })
  await fs.rename(source, target)
  return { name: entry.name }
}

/** Permanently delete a trashed skill directory. */
export async function purgeFromTrash({ entry }) {
  const source = resolve(join(trashDir(), entry.dirName))
  const tRoot = resolve(trashDir())
  if (source === tRoot || !source.startsWith(tRoot + sep)) {
    throw Object.assign(new Error('unsafe-path'), { code: 'unsafe-path' })
  }
  await fs.rm(source, { recursive: true, force: true })
  return { ok: true }
}

/** Trash entries whose directories no longer exist (for cleanup display). */
export async function pruneMissingTrash(state) {
  const tDir = trashDir()
  const alive = []
  for (const entry of state.trash ?? []) {
    try {
      await fs.access(join(tDir, entry.dirName))
      alive.push(entry)
    } catch {
      /* dropped */
    }
  }
  return alive
}

/** SHA-256 over a directory's sorted file hashes (origin change detection). */
export async function hashDirectory(dir) {
  const hash = createHash('sha256')
  const { files } = await listFiles(dir)
  for (const file of files) {
    hash.update(file.rel)
    try {
      const buf = await fs.readFile(join(dir, file.rel))
      hash.update(createHash('sha256').update(buf).digest())
    } catch {
      hash.update('missing')
    }
  }
  return hash.digest('hex')
}

/** List directories under `root` (depth ≤ maxDepth) that contain SKILL.md. */
export async function findSkillDirs(root, maxDepth = 2) {
  const found = []
  const walk = async (dir, depth) => {
    let entries
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    let hasSkillMd = false
    for (const entry of entries) {
      if (entry.isFile() && entry.name === 'SKILL.md') hasSkillMd = true
    }
    if (hasSkillMd && depth > 0) {
      found.push(dir)
      return // do not descend into a skill directory
    }
    if (depth <= 0) return
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
      await walk(join(dir, entry.name), depth - 1)
    }
  }
  // Also treat `root` itself as a candidate when depth allows.
  await walk(root, maxDepth + 1)
  return found
}
