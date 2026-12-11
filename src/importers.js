/**
 * Skill importers: files (base64), ZIP archive, host folder, Git repository.
 *
 * All sources funnel into one shape: a list of skill candidates, each a map of
 * {relPath: Buffer} plus a suggested skill name. The plan phase compares
 * candidates against the existing skills root (same-name conflict, identical
 * content, changed files); the run phase applies per-candidate resolutions
 * (overwrite / rename / skip) and writes into the skills root.
 *
 * ZIP and tar.gz parsing are implemented here with node:zlib only — the plugin
 * has zero external dependencies.
 *
 * @module dsh-skill-library/src/importers
 */

import { promises as fs } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { basename, join, resolve } from 'node:path'
import { gunzipSync, inflateRawSync } from 'node:zlib'
import { get as httpsGet } from 'node:https'

import { findSkillDirs, safeJoin, validateSkillName } from './library.js'
import { parseFrontmatter, getString, setString, serializeFrontmatter } from './frontmatter.js'

const MAX_UPLOAD_BYTES = 200 * 1024 * 1024 // decoded payload cap
const MAX_ZIP_ENTRIES = 5000
const DEFAULT_DOWNLOAD_TIMEOUT_MS = 120_000

/** Decode a base64 string to Buffer with a size cap. */
export function decodeBase64(base64, cap = MAX_UPLOAD_BYTES) {
  const text = String(base64 ?? '').replace(/\s+/g, '')
  const buffer = Buffer.from(text, 'base64')
  if (buffer.length === 0) throw Object.assign(new Error('empty-payload'), { code: 'empty-payload' })
  if (buffer.length > cap) throw Object.assign(new Error('too-large'), { code: 'too-large' })
  return buffer
}

/* ─────────────────────────── ZIP reading ─────────────────────────── */

/**
 * Parse a ZIP archive into a {relPath: Buffer} map. Stored (0) and deflate (8)
 * entries are supported; zip-slip paths are rejected.
 */
export function readZip(buffer) {
  const eocd = findEocd(buffer)
  if (eocd < 0) throw Object.assign(new Error('not-a-zip'), { code: 'not-a-zip' })
  const total = buffer.readUInt16LE(eocd + 10)
  let offset = buffer.readUInt32LE(eocd + 16)
  const files = new Map()
  for (let i = 0; i < total && i < MAX_ZIP_ENTRIES; i += 1) {
    if (offset + 46 > buffer.length) break
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break // not a central directory entry
    const method = buffer.readUInt16LE(offset + 10)
    const compressedSize = buffer.readUInt32LE(offset + 20)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localOffset = buffer.readUInt32LE(offset + 42)
    const nameBuf = buffer.subarray(offset + 46, offset + 46 + nameLength)
    const name = sanitizeZipName(nameBuf.toString('utf8'))
    offset += 46 + nameLength + extraLength + commentLength
    if (!name || name.endsWith('/')) continue
    // Local header: name/extra lengths may differ from the central directory.
    if (localOffset + 30 > buffer.length) continue
    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) continue
    const localNameLength = buffer.readUInt16LE(localOffset + 26)
    const localExtraLength = buffer.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    const dataEnd = dataStart + compressedSize
    if (dataEnd > buffer.length) continue
    const data = buffer.subarray(dataStart, dataEnd)
    let content
    if (method === 0) content = Buffer.from(data)
    else if (method === 8) {
      try {
        content = inflateRawSync(data)
      } catch {
        continue // corrupt entry — skip
      }
    } else continue // unsupported compression
    files.set(name, content)
  }
  if (files.size === 0) throw Object.assign(new Error('zip-empty'), { code: 'zip-empty' })
  return files
}

function findEocd(buffer) {
  const min = Math.max(0, buffer.length - 66_000)
  for (let i = buffer.length - 22; i >= min; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) return i
  }
  return -1
}

function sanitizeZipName(name) {
  const normalized = String(name ?? '').replace(/\\/g, '/')
  const parts = []
  for (const part of normalized.split('/')) {
    if (part.length === 0 || part === '.' || part === '..') continue
    if (/^[A-Za-z]:/.test(part)) continue
    parts.push(part)
  }
  return parts.join('/')
}

/* ─────────────────────────── tar.gz reading ─────────────────────────── */

/** Parse a gzip-compressed tar into a {relPath: Buffer} map. */
export function readTarGz(buffer) {
  let tar
  try {
    tar = gunzipSync(buffer, { maxOutputLength: 512 * 1024 * 1024 })
  } catch {
    throw Object.assign(new Error('not-gzip'), { code: 'not-gzip' })
  }
  const files = new Map()
  let longName = null
  let offset = 0
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512)
    // Two consecutive zero blocks mark the end.
    if (header.every((byte) => byte === 0)) break
    const nameField = header.subarray(0, 100).toString('utf8').replace(/\0.*$/s, '')
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/s, '')
    const typeFlag = String.fromCharCode(header[156] ?? 48)
    const sizeRaw = header.subarray(124, 136).toString('utf8').replace(/\0.*$/s, '').trim()
    const size = sizeRaw.length > 0 ? parseInt(sizeRaw, 8) || 0 : 0
    const dataStart = offset + 512
    const dataEnd = Math.min(dataStart + size, tar.length)
    const data = tar.subarray(dataStart, dataEnd)
    offset = dataStart + Math.ceil(size / 512) * 512
    if (typeFlag === 'L') {
      longName = data.toString('utf8').replace(/\0.*$/s, '')
      continue
    }
    let name = longName ?? nameField
    longName = null
    if (prefix.length > 0) name = `${prefix}/${name}`
    const clean = sanitizeZipName(name)
    if (!clean || clean.endsWith('/')) continue
    if (typeFlag === '0' || typeFlag === '\0' || typeFlag === 'x') {
      files.set(clean, Buffer.from(data))
    }
  }
  if (files.size === 0) throw Object.assign(new Error('tar-empty'), { code: 'tar-empty' })
  return files
}

/* ─────────────────────────── candidate grouping ─────────────────────────── */

/**
 * Group a {relPath: Buffer} map into skill candidates.
 * A candidate = directory containing SKILL.md (deepest wins per subtree);
 * a SKILL.md at the map root makes the whole map one candidate named ""
 * (resolved from frontmatter by the caller).
 *
 * When no SKILL.md exists anywhere, loose .md files are accepted as standalone
 * skills (single-file import): each becomes its own candidate named after the
 * file (frontmatter `name` wins), with missing frontmatter synthesized so the
 * host registry recognizes it right away.
 */
export function groupCandidates(fileMap) {
  const skillDirs = new Map() // dirPrefix ('' allowed) → {name hint, files}
  for (const rel of fileMap.keys()) {
    if (basename(rel) !== 'SKILL.md') continue
    const dir = rel.slice(0, rel.length - basename(rel).length).replace(/\/$/, '')
    skillDirs.set(dir, true)
  }
  const candidates = []
  for (const dir of skillDirs.keys()) {
    const prefix = dir.length > 0 ? `${dir}/` : ''
    const files = new Map()
    for (const [rel, buffer] of fileMap) {
      if (prefix.length === 0 || rel.startsWith(prefix)) {
        files.set(rel.slice(prefix.length), buffer)
      }
    }
    if (!files.has('SKILL.md')) continue
    // A candidate must not contain a deeper SKILL.md (that becomes its own
    // candidate; drop this one to avoid nesting duplicates).
    const nested = [...skillDirs.keys()].some((other) => other !== dir && other.startsWith(prefix))
    if (nested) continue
    const hint = dir.length > 0 ? basename(dir) : ''
    candidates.push({ hint, files })
  }
  if (candidates.length === 0) {
    return singleMarkdownCandidates(fileMap)
  }
  // Candidate name: frontmatter `name` when readable, else directory hint.
  for (const candidate of candidates) {
    const parsed = parseFrontmatter(candidate.files.get('SKILL.md').toString('utf8'))
    const fmName = parsed.found ? getString(parsed.items, 'name') : undefined
    candidate.name = fmName && fmName.length > 0 ? fmName : candidate.hint
  }
  return candidates
}

const MD_EXTENSION = /\.(md|markdown)$/i

/** True when the relative path looks like a standalone markdown file. */
function isMarkdownRel(rel) {
  return MD_EXTENSION.test(String(rel ?? ''))
}

/**
 * Fallback grouping for maps without any SKILL.md: every loose .md file becomes
 * one standalone skill candidate. Frontmatter `name`/`description` are filled
 * in when missing (description from the first meaningful body line) so the
 * imported skill is registry-valid immediately; existing frontmatter is never
 * reformatted beyond adding the missing keys.
 */
function singleMarkdownCandidates(fileMap) {
  const candidates = []
  for (const [rel, buffer] of fileMap) {
    if (!isMarkdownRel(rel)) continue
    const hint = basename(rel).replace(MD_EXTENSION, '')
    if (hint.length === 0) continue // e.g. a file literally named ".md"
    const text = buffer.toString('utf8')
    const parsed = parseFrontmatter(text)
    const synthesized = !parsed.found
    const items = synthesized ? [] : parsed.items
    const name = parsed.found ? getString(items, 'name') : undefined
    const description = parsed.found ? getString(items, 'description') : undefined
    let patched = false
    if (!name || name.length === 0) {
      setString(items, 'name', hint)
      patched = true
    }
    if (!description || description.length === 0) {
      setString(items, 'description', summarizeBody(parsed.body) || hint)
      patched = true
    }
    const content = synthesized || patched
      ? Buffer.from(serializeFrontmatter(items, parsed.body), 'utf8')
      : buffer
    candidates.push({ hint, name: (name && name.length > 0 ? name : hint), files: new Map([['SKILL.md', content]]) })
  }
  if (candidates.length === 0) {
    throw Object.assign(new Error('no-skill-md'), { code: 'no-skill-md' })
  }
  return candidates
}

/**
 * Best-effort one-line description from the markdown body. Prefers the first
 * real paragraph (a non-heading, non-empty line); falls back to the first
 * heading when the file has no body text. Markdown markers are stripped and
 * the result is capped at 160 chars.
 */
function summarizeBody(body) {
  let heading = ''
  for (const line of String(body ?? '').split('\n')) {
    const trimmed = line.trim()
    if (trimmed.length === 0) continue
    const isHeading = /^#{1,6}\s/.test(trimmed)
    const text = trimmed.replace(/^\s*(?:#{1,6}\s*|[-*+]\s+|\d+[.)]\s*|>\s*)?/, '').trim()
    if (text.length === 0) continue
    if (!isHeading) return capDesc(text) // first paragraph wins
    if (!heading) heading = text
  }
  return capDesc(heading)
}

function capDesc(text) {
  return text.length > 160 ? `${text.slice(0, 157)}...` : text
}

/* ─────────────────────────── source readers ─────────────────────────── */

/** Read uploaded files ({path, contentBase64}[]) into a file map. */
export function readUploadedFiles(files) {
  const map = new Map()
  for (const item of files ?? []) {
    const rel = sanitizeZipName(String(item?.path ?? ''))
    if (!rel) continue
    map.set(rel, decodeBase64(item.contentBase64))
  }
  if (map.size === 0) throw Object.assign(new Error('empty-payload'), { code: 'empty-payload' })
  return map
}

/** Read a host folder (or a single .md file): find skill dirs and slurp files. */
export async function readHostFolder(folderPath) {
  const root = resolve(String(folderPath ?? ''))
  let stat
  try {
    stat = await fs.stat(root)
  } catch {
    throw Object.assign(new Error('folder-not-found'), { code: 'folder-not-found' })
  }
  if (!stat.isDirectory()) {
    // A single markdown file is a valid import source, same as the upload channel.
    if (stat.isFile() && isMarkdownRel(root)) {
      const buffer = await fs.readFile(root)
      return singleMarkdownCandidates(new Map([[basename(root), buffer]]))
    }
    throw Object.assign(new Error('not-a-folder'), { code: 'not-a-folder' })
  }
  const dirs = await findSkillDirs(root, 1)
  if (dirs.length === 0) throw Object.assign(new Error('no-skill-md'), { code: 'no-skill-md' })
  const candidates = []
  for (const dir of dirs) {
    const files = new Map()
    await slurpDir(dir, dir, files)
    if (!files.has('SKILL.md')) continue
    const parsed = parseFrontmatter(files.get('SKILL.md').toString('utf8'))
    const fmName = parsed.found ? getString(parsed.items, 'name') : undefined
    candidates.push({ hint: basename(dir), name: fmName && fmName.length > 0 ? fmName : basename(dir), files })
  }
  if (candidates.length === 0) throw Object.assign(new Error('no-skill-md'), { code: 'no-skill-md' })
  return candidates
}

async function slurpDir(rootDir, current, files, prefix = '') {
  const { readdir } = fs
  let entries
  try {
    entries = await readdir(current, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.well-known') continue
    if (entry.name === 'node_modules' || entry.name === '.git') continue
    const full = join(current, entry.name)
    const rel = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) await slurpDir(rootDir, full, files, rel)
    else if (entry.isFile()) {
      try {
        files.set(rel, await fs.readFile(full))
      } catch {
        /* skip unreadable */
      }
    }
  }
}

/** Download a Git repository tarball and group candidates. */
export async function readGitRepo(url, options = {}) {
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_DOWNLOAD_TIMEOUT_MS
  const mirrorPrefix = typeof options.mirrorPrefix === 'string' ? options.mirrorPrefix.trim() : ''
  const parsed = parseGitUrl(url, mirrorPrefix)
  if (!parsed) throw Object.assign(new Error('unsupported-git-url'), { code: 'unsupported-git-url' })
  const buffer = await downloadBuffer(parsed.archiveUrl, timeoutMs)
  const fileMap = readTarGz(buffer)
  return groupCandidates(fileMap)
}

/** Expand owner/repo or github/gitlab URLs into {archiveUrl}. */
export function parseGitUrl(raw, mirrorPrefix = '') {
  let text = String(raw ?? '').trim()
  if (text.length === 0) return null
  let ref = 'HEAD'
  const hashIndex = text.indexOf('#')
  if (hashIndex >= 0) {
    ref = text.slice(hashIndex + 1).trim() || 'HEAD'
    text = text.slice(0, hashIndex).trim()
  }
  text = text.replace(/\.git$/i, '').replace(/\/+$/, '')
  const shorthand = text.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/)
  const github = text.match(/^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)/i)
  const gitlab = text.match(/^https?:\/\/([^/]+)\/(.+?)\/?$/i)
  let owner = ''
  let repo = ''
  let host = 'github'
  let hostBase = ''
  if (github) {
    owner = github[1]
    repo = github[2]
  } else if (shorthand) {
    owner = shorthand[1]
    repo = shorthand[2]
  } else if (gitlab && /gitlab/i.test(gitlab[1])) {
    host = 'gitlab'
    hostBase = `https://${gitlab[1]}`
    const parts = gitlab[2].split('/').filter(Boolean)
    repo = parts[parts.length - 1]
    owner = parts.slice(0, -1).join('/')
  } else {
    return null
  }
  if (!owner || !repo) return null
  const mirror = mirrorPrefix.length > 0 ? mirrorPrefix.replace(/\/+$/, '') : ''
  let archiveUrl
  if (host === 'github') {
    archiveUrl = `${mirror}https://codeload.github.com/${owner}/${repo}/tar.gz/${ref}`
  } else {
    archiveUrl = `${hostBase}/-/archive/${ref}/${repo}-${ref}.tar.gz`
  }
  return { owner, repo, ref, archiveUrl }
}

/** HTTPS GET with redirect following and a hard timeout. */
function downloadBuffer(url, timeoutMs) {
  return new Promise((resolvePromise, rejectPromise) => {
    let settled = false
    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) rejectPromise(error)
      else resolvePromise(value)
    }
    const timer = setTimeout(() => finish(Object.assign(new Error('download-timeout'), { code: 'download-timeout' })), timeoutMs)
    const seen = new Set()
    const fetchOnce = (target, redirects) => {
      let parsed
      try {
        parsed = new URL(target)
      } catch {
        finish(Object.assign(new Error('bad-url'), { code: 'bad-url' }))
        return
      }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        finish(Object.assign(new Error('unsupported-protocol'), { code: 'unsupported-protocol' }))
        return
      }
      const request = httpsGet(
        parsed,
        { headers: { 'user-agent': 'dsh-skill-library/0.1', accept: '*/*' } },
        (response) => {
          const status = response.statusCode ?? 0
          if (status >= 300 && status < 400 && response.headers.location) {
            response.resume()
            if (redirects >= 5 || seen.has(response.headers.location)) {
              finish(Object.assign(new Error('too-many-redirects'), { code: 'too-many-redirects' }))
              return
            }
            seen.add(target)
            fetchOnce(new URL(response.headers.location, target).toString(), redirects + 1)
            return
          }
          if (status !== 200) {
            response.resume()
            finish(Object.assign(new Error(`download-failed:${status}`), { code: 'download-failed' }))
            return
          }
          const chunks = []
          let size = 0
          response.on('data', (chunk) => {
            size += chunk.length
            if (size > MAX_UPLOAD_BYTES) {
              response.destroy()
              finish(Object.assign(new Error('too-large'), { code: 'too-large' }))
              return
            }
            chunks.push(chunk)
          })
          response.on('end', () => finish(null, Buffer.concat(chunks)))
          response.on('error', (error) => finish(error))
        },
      )
      request.on('error', (error) => finish(error))
      request.on('timeout', () => {
        request.destroy()
        finish(Object.assign(new Error('download-timeout'), { code: 'download-timeout' }))
      })
    }
    fetchOnce(url, 0)
  })
}

/* ─────────────────────────── planning & running ─────────────────────────── */

/**
 * Compare candidates against the existing skills root.
 * @returns {Promise<Array>} plan entries:
 *   {name, suggestedName, fileCount, totalSize, conflict:'none'|'exists'|'identical',
 *    existingDescription?, changedFiles?, missingFiles?, identicalFiles?}
 */
export async function planCandidates({ candidates, skillsDir }) {
  const existingNames = new Set(await listExistingSkillDirs(skillsDir))
  const plan = []
  for (const candidate of candidates) {
    const name = candidate.name && candidate.name.length > 0 ? candidate.name : candidate.hint
    const checked = validateSkillName(name)
    const suggestedName = checked.ok ? checked.name : (checked.name ?? '')
    const entry = {
      name,
      suggestedName: suggestedName || name,
      fileCount: candidate.files.size,
      totalSize: [...candidate.files.values()].reduce((sum, buf) => sum + buf.length, 0),
      conflict: 'none',
    }
    if (existingNames.has(entry.suggestedName) || (checked.ok && existingNames.has(checked.name))) {
      const existingDir = join(skillsDir, checked.ok ? checked.name : entry.suggestedName)
      const comparison = await compareWithExisting(existingDir, candidate.files)
      entry.conflict = comparison.identical ? 'identical' : 'exists'
      entry.existingDescription = comparison.existingDescription
      entry.changedFiles = comparison.changedFiles
      entry.missingFiles = comparison.missingFiles
      entry.identicalFiles = comparison.identicalFiles
    }
    plan.push(entry)
  }
  return plan
}

async function listExistingSkillDirs(skillsDir) {
  try {
    const entries = await fs.readdir(skillsDir, { withFileTypes: true })
    return entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules').map((entry) => entry.name)
  } catch {
    return []
  }
}

/** Diff an incoming file map against an existing skill directory. */
export async function compareWithExisting(existingDir, incomingFiles) {
  const existingFiles = new Map()
  await slurpDir(existingDir, existingDir, existingFiles)
  const incomingHashes = new Map()
  for (const [rel, buffer] of incomingFiles) {
    incomingHashes.set(rel, createHash('sha256').update(buffer).digest('hex'))
  }
  const changedFiles = []
  const missingFiles = []
  let identicalFiles = 0
  for (const [rel, hash] of incomingHashes) {
    const existingBuffer = existingFiles.get(rel)
    if (!existingBuffer) {
      missingFiles.push(rel) // new file
      continue
    }
    const existingHash = createHash('sha256').update(existingBuffer).digest('hex')
    if (existingHash === hash) identicalFiles += 1
    else changedFiles.push(rel)
  }
  for (const rel of existingFiles.keys()) {
    if (!incomingHashes.has(rel)) missingFiles.push(rel)
  }
  let existingDescription = ''
  try {
    const parsed = parseFrontmatter((existingFiles.get('SKILL.md') ?? Buffer.from('')).toString('utf8'))
    existingDescription = parsed.found ? (getString(parsed.items, 'description') ?? '') : ''
  } catch {
    /* ignore */
  }
  return {
    identical: changedFiles.length === 0 && missingFiles.length === 0 && identicalFiles > 0,
    changedFiles: changedFiles.slice(0, 20),
    missingFiles: missingFiles.slice(0, 20),
    identicalFiles,
    existingDescription,
  }
}

/**
 * Apply resolutions and write candidates into the skills root.
 * @param {{candidates: Array, skillsDir: string, resolutions?: object, source?: object}} options
 *   resolutions: {candidateName: 'overwrite'|'rename'|'skip'}; missing → skip on
 *   conflict, install on no conflict.
 * @returns {Promise<{imported: string[], renamed: Array<{from: string, to: string}>, skipped: string[]}>}
 */
export async function runImport({ candidates, skillsDir, resolutions = {}, source = null }) {
  await fs.mkdir(skillsDir, { recursive: true })
  const imported = []
  const renamed = []
  const skipped = []
  for (const candidate of candidates) {
    const name = candidate.name && candidate.name.length > 0 ? candidate.name : candidate.hint
    const checked = validateSkillName(name)
    const baseName = checked.ok ? checked.name : name
    const resolution = resolutions[name] ?? resolutions[baseName] ?? 'skip'
    let targetName = baseName
    const targetDir = join(skillsDir, targetName)
    let exists = false
    try {
      await fs.access(targetDir)
      exists = true
    } catch {
      /* free */
    }
    if (exists) {
      if (resolution === 'overwrite') {
        await fs.rm(targetDir, { recursive: true, force: true })
      } else if (resolution === 'rename') {
        let suffix = 2
        do {
          targetName = `${baseName}-${suffix}`
          suffix += 1
        } while (await dirExists(join(skillsDir, targetName)))
        renamed.push({ from: baseName, to: targetName })
      } else {
        skipped.push(baseName)
        continue
      }
    }
    await writeCandidate(join(skillsDir, targetName), candidate.files, targetName !== baseName ? targetName : null)
    imported.push(targetName)
  }
  return { imported, renamed, skipped }
}

async function dirExists(dir) {
  try {
    await fs.access(dir)
    return true
  } catch {
    return false
  }
}

/** Write a candidate's files into `targetDir`; optionally rewrite frontmatter name. */
async function writeCandidate(targetDir, files, renameTo) {
  for (const [rel, buffer] of files) {
    const target = safeJoin(targetDir, rel)
    if (!target) continue
    const { mkdir } = await import('node:fs/promises')
    await mkdir(join(target, '..'), { recursive: true })
    await fs.writeFile(target, buffer)
  }
  if (renameTo) {
    const skillMd = join(targetDir, 'SKILL.md')
    try {
      const text = await fs.readFile(skillMd, 'utf8')
      const parsed = parseFrontmatter(text)
      if (parsed.found) {
        const { setString, serializeFrontmatter } = await import('./frontmatter.js')
        setString(parsed.items, 'name', renameTo)
        await fs.writeFile(skillMd, serializeFrontmatter(parsed.items, parsed.body), 'utf8')
      }
    } catch {
      /* best effort */
    }
  }
}

/** Spawn git clone (fallback path); resolves with the clone directory. */
export function gitClone(url, destDir, timeoutMs = DEFAULT_DOWNLOAD_TIMEOUT_MS, proxy = '') {
  return new Promise((resolvePromise, rejectPromise) => {
    const env = { ...process.env }
    if (proxy.length > 0) {
      env.HTTP_PROXY = proxy
      env.HTTPS_PROXY = proxy
    }
    execFile(
      'git',
      ['clone', '--depth', '1', url, destDir],
      { timeout: timeoutMs, env },
      (error, stdout, stderr) => {
        if (error) rejectPromise(Object.assign(new Error(`git-clone-failed: ${String(stderr || error.message).slice(0, 200)}`), { code: 'git-clone-failed' }))
        else resolvePromise(destDir)
      },
    )
  })
}
