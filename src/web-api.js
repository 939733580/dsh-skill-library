/**
 * dsh-skill-library — Host HTTP API for the Skills panel.
 *
 * Every route mounts below `/dsh-skill-library` on the deployment's
 * `webServer` prefix (falling back to exact `connection.fetch` routes). The
 * browser half only ever talks to these routes, so the panel never touches the
 * skills directory or the state file directly.
 *
 * Routes return `{ ok: true, ... }` or throw; the transport maps a thrown
 * error's `code` onto an HTTP status.
 *
 * @module dsh-skill-library/src/web-api
 */

import { join } from 'node:path'

import {
  resolveSkillsDir,
  readSkillFile,
  writeSkillFile,
  toggleSkillInvocation,
  createSkill,
  renameSkill,
  deleteSkillToTrash,
  restoreFromTrash,
  purgeFromTrash,
  pruneMissingTrash,
  scanSkills,
  hashDirectory,
} from './library.js'
import {
  groupCandidates,
  runImport,
  planCandidates,
  readUploadedFiles,
  readGitRepo,
  readHostFolder,
  readZip,
  decodeBase64,
} from './importers.js'
import { newId } from './store.js'

/** Route prefix below the origin root. */
export const ROUTE_PREFIX = '/dsh-skill-library'

const MAX_BODY_BYTES = 96 * 1024 * 1024
const MAX_TAGS_PER_SKILL = 12
const MAX_CATEGORIES = 40
const MAX_NAME_LEN = 40
const MAX_CONTENT_BYTES = 4 * 1024 * 1024

// ------------------------------------------------------------------ helpers

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function fail(code, message, status = 400) {
  return { ok: false, error: { code, message }, status }
}

function statusOf(code) {
  switch (code) {
    case 'exists':
      return 409
    case 'not-found':
    case 'trash-missing':
      return 404
    case 'too-large':
      return 413
    case 'timeout':
    case 'download-timeout':
    case 'network':
      return 504
    case 'unsafe-path':
    case 'name-required':
    case 'name-invalid':
    case 'name-too-long':
    case 'bad-json':
    case 'bad-request':
    case 'no-frontmatter':
    case 'no-skill-md':
    case 'not-a-zip':
    case 'not-gzip':
    case 'zip-empty':
    case 'tar-empty':
    case 'unsupported-git-url':
      return 400
    default:
      return 500
  }
}

async function readJsonBody(request) {
  try {
    const body = await request.json()
    return body && typeof body === 'object' ? body : null
  } catch {
    return null
  }
}

function cleanName(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function cleanTags(list) {
  if (!Array.isArray(list)) return null
  return [...new Set(list.map((tag) => String(tag ?? '').trim()).filter(Boolean))]
    .map((tag) => tag.slice(0, 24))
    .slice(0, MAX_TAGS_PER_SKILL)
}

// --------------------------------------------------------------------- API

export class SkillsManagerApi {
  /**
   * @param {{store: object, ledger?: object, logger?: object}} options
   */
  constructor({ store, ledger = null, logger = null }) {
    this.store = store
    this.ledger = ledger
    this.logger = logger
    this.lastState = null
    // skill name (frontmatter) → directory name, filled by contract:
    // frontmatter `name` may differ from the directory a skill lives in, and
    // every file operation targets the directory.
    this.dirs = null
    this.dirNames = null
  }

  /** Rebuild the name → directory map when a write may have changed it. */
  invalidateIndex() {
    this.dirs = null
    this.dirNames = null
  }

  async index() {
    if (this.dirs !== null) return
    const state = await this.state()
    const skillsDir = resolveSkillsDir(state.settings.skillsDir)
    const scan = await scanSkills({ skillsDir, state })
    this.setIndex(scan.skills)
  }

  setIndex(skills) {
    const dirs = new Map()
    const dirNames = new Set()
    for (const skill of skills) {
      dirs.set(skill.name, skill.dirName)
      if (skill.dirName) dirNames.add(skill.dirName)
    }
    this.dirs = dirs
    this.dirNames = dirNames
  }

  /** Directory name for a skill; falls back to the given name when unknown. */
  async dirOf(name) {
    await this.index()
    return this.dirs.get(name) ?? (this.dirNames.has(name) ? name : name)
  }

  async state() {
    const state = await this.store.read()
    this.lastState = state
    return state
  }

  async withState(mutator) {
    const next = await this.store.update((current) => mutator(current))
    this.lastState = next
    return next
  }

  /** Skills root for the current settings (settings.skillsDir wins). */
  async skillsDir() {
    const state = this.lastState ?? (await this.state())
    return resolveSkillsDir(state.settings.skillsDir)
  }

  async ledgerSummary() {
    if (!this.ledger) return { perSkill: {}, recent: [] }
    try {
      return await this.ledger.summarize()
    } catch (error) {
      this.logger?.warn?.(`[skill-library] ledger read failed: ${error?.message ?? error}`)
      return { perSkill: {}, recent: [] }
    }
  }

  // ------------------------------------------------------------- overview

  async snapshot() {
    const state = await this.state()
    const skillsDir = resolveSkillsDir(state.settings.skillsDir)
    const { perSkill, recent } = await this.ledgerSummary()
    const scan = await scanSkills({ skillsDir, state, stats: perSkill })
    this.setIndex(scan.skills)
    const alive = await pruneMissingTrash(state)
    if (alive.length !== (state.trash ?? []).length) {
      await this.withState((current) => {
        current.trash = alive
        return current
      })
    }
    return {
      ok: true,
      skillsDir,
      skills: scan.skills,
      errors: scan.errors,
      categories: state.categories,
      settings: state.settings,
      trash: alive,
      perSkill,
      recent,
      version: state.version,
    }
  }

  // ---------------------------------------------------------------- skills

  async readSkill(request, url) {
    const name = cleanName(url.searchParams.get('name'))
    if (!name) throw Object.assign(new Error('query parameter "name" is required'), { code: 'name-required' })
    const relPath = url.searchParams.get('path') ?? ''
    const skillsDir = await this.skillsDir()
    const dirName = await this.dirOf(name)
    const file = await readSkillFile({ skillsDir, name: dirName, relPath })
    return { ok: true, name, path: relPath || 'SKILL.md', ...file }
  }

  async writeSkill(request) {
    const body = await readJsonBody(request)
    if (!body) throw Object.assign(new Error('request body must be a JSON object'), { code: 'bad-json' })
    const name = cleanName(body.name)
    if (!name) throw Object.assign(new Error('skill name is required'), { code: 'name-required' })
    const content = String(body.content ?? '')
    if (Buffer.byteLength(content) > MAX_CONTENT_BYTES) {
      throw Object.assign(new Error(`content exceeds ${MAX_CONTENT_BYTES} bytes`), { code: 'too-large' })
    }
    const skillsDir = await this.skillsDir()
    const relPath = typeof body.path === 'string' && body.path.length > 0 ? body.path : 'SKILL.md'
    const dirName = await this.dirOf(name)
    const result = await writeSkillFile({ skillsDir, name: dirName, relPath, content })
    return { ok: true, name, path: relPath, ...result }
  }

  async createSkillRoute(request) {
    const body = await readJsonBody(request)
    if (!body) throw Object.assign(new Error('request body must be a JSON object'), { code: 'bad-json' })
    const skillsDir = await this.skillsDir()
    const created = await createSkill({
      skillsDir,
      name: cleanName(body.name),
      description: typeof body.description === 'string' ? body.description : '',
      content: typeof body.content === 'string' ? body.content : undefined,
    })
    this.invalidateIndex()
    if (typeof body.category === 'string' && body.category.length > 0) {
      await this.withState((state) => {
        if (state.categories.some((item) => item.id === body.category)) state.categoryOf[created.name] = body.category
        return state
      })
    }
    return { ok: true, ...created }
  }

  async renameSkillRoute(request) {
    const body = await readJsonBody(request)
    if (!body) throw Object.assign(new Error('request body must be a JSON object'), { code: 'bad-json' })
    const name = cleanName(body.name)
    const newName = cleanName(body.newName)
    if (!name || !newName) throw Object.assign(new Error('both "name" and "newName" are required'), { code: 'name-required' })
    const skillsDir = await this.skillsDir()
    const fromDir = await this.dirOf(name)
    await renameSkill({ skillsDir, name: fromDir, newName })
    this.invalidateIndex()
    await this.withState((state) => {
      const moved = (map) => {
        if (!map || !Object.prototype.hasOwnProperty.call(map, name)) return
        map[newName] = map[name]
        delete map[name]
      }
      moved(state.categoryOf)
      moved(state.tags)
      moved(state.origin)
      return state
    })
    return { ok: true, name: newName, previous: name }
  }

  async toggleSkill(request) {
    const body = await readJsonBody(request)
    if (!body) throw Object.assign(new Error('request body must be a JSON object'), { code: 'bad-json' })
    const name = cleanName(body.name)
    if (!name) throw Object.assign(new Error('skill name is required'), { code: 'name-required' })
    const skillsDir = await this.skillsDir()
    const dirName = await this.dirOf(name)
    const result = await toggleSkillInvocation({
      skillsDir,
      name: dirName,
      modelInvocable: typeof body.modelInvocable === 'boolean' ? body.modelInvocable : undefined,
      userInvocable: typeof body.userInvocable === 'boolean' ? body.userInvocable : undefined,
    })
    return { ok: true, name, ...result }
  }

  async setSkillMeta(request) {
    const body = await readJsonBody(request)
    if (!body) throw Object.assign(new Error('request body must be a JSON object'), { code: 'bad-json' })
    const name = cleanName(body.name)
    if (!name) throw Object.assign(new Error('skill name is required'), { code: 'name-required' })
    const hasCategory = Object.prototype.hasOwnProperty.call(body, 'category')
    const category = hasCategory ? (typeof body.category === 'string' && body.category.length > 0 ? body.category : null) : undefined
    const tags = cleanTags(body.tags)
    await this.withState((state) => {
      if (category !== undefined) {
        if (category !== null && !state.categories.some((item) => item.id === category)) {
          throw Object.assign(new Error(`unknown category id "${category}"`), { code: 'bad-meta' })
        }
        if (category === null) delete state.categoryOf[name]
        else state.categoryOf[name] = category
      }
      if (tags !== null) {
        if (tags.length === 0) delete state.tags[name]
        else state.tags[name] = tags
      }
      return state
    })
    return { ok: true, name }
  }

  // ------------------------------------------------------------ categories

  async setCategories(request) {
    const body = await readJsonBody(request)
    if (!body || !Array.isArray(body.categories)) {
      throw Object.assign(new Error('body must be { categories: [{ id?, name }] }'), { code: 'bad-json' })
    }
    const incoming = body.categories.slice(0, MAX_CATEGORIES).map((raw, index) => {
      const id = raw && raw.id != null && raw.id !== '' ? String(raw.id) : newId('cat')
      const label = raw && raw.name != null ? String(raw.name).trim().slice(0, MAX_NAME_LEN) : ''
      return { id, name: label || `分组 ${index + 1}`, order: index }
    })
    const seen = new Set()
    for (const item of incoming) {
      if (seen.has(item.id)) {
        throw Object.assign(new Error(`duplicate category id "${item.id}"`), { code: 'bad-json' })
      }
      seen.add(item.id)
    }
    await this.withState((state) => {
      const categoryOf = {}
      for (const [skillName, categoryId] of Object.entries(state.categoryOf)) {
        if (seen.has(categoryId)) categoryOf[skillName] = categoryId
      }
      state.categories = incoming
      state.categoryOf = categoryOf
      return state
    })
    return { ok: true, categories: incoming }
  }

  // ---------------------------------------------------------------- import

  /**
   * Turn an import request body into candidate skill groups.
   * Accepted shapes: `{ files: [{ path, contentBase64 }] }` (file/folder/ZIP
   * upload), `{ url }` (Git archive) or `{ path }` (folder on the host).
   */
  async candidatesFromBody(body) {
    if (Array.isArray(body.files) && body.files.length > 0) {
      if (body.source === 'zip') {
        // Decompress ZIP file(s) first, then group the contents.
        // readZip() sanitizes inner paths (zip-slip safe), so keys are clean.
        const fileMap = new Map()
        for (const item of body.files) {
          if (!item?.contentBase64) continue
          const zipMap = readZip(decodeBase64(item.contentBase64))
          for (const [zipRel, zipBuffer] of zipMap) {
            fileMap.set(zipRel, zipBuffer)
          }
        }
        if (fileMap.size === 0) throw Object.assign(new Error('empty-payload'), { code: 'empty-payload' })
        return groupCandidates(fileMap)
      }
      const fileMap = readUploadedFiles(body.files)
      return groupCandidates(fileMap)
    }
    if (typeof body.url === 'string' && body.url.trim().length > 0) {
      const fileMap = await readGitRepo(body.url.trim())
      return groupCandidates(fileMap)
    }
    if (typeof body.path === 'string' && body.path.trim().length > 0) {
      return readHostFolder(body.path.trim())
    }
    throw Object.assign(new Error('body must carry files[], url or path'), { code: 'bad-request' })
  }

  async previewImport(request) {
    const body = await readJsonBody(request)
    if (!body) throw Object.assign(new Error('request body must be a JSON object'), { code: 'bad-json' })
    const skillsDir = await this.skillsDir()
    const candidates = await this.candidatesFromBody(body)
    const plan = await planCandidates({ candidates, skillsDir })
    return { ok: true, skillsDir, candidates: plan }
  }

  async commitImport(request) {
    const body = await readJsonBody(request)
    if (!body) throw Object.assign(new Error('request body must be a JSON object'), { code: 'bad-json' })
    const skillsDir = await this.skillsDir()
    const candidates = await this.candidatesFromBody(body)
    const source = typeof body.source === 'string' && body.source.length > 0 ? body.source : 'upload'
    const result = await runImport({
      candidates,
      skillsDir,
      resolutions: body.resolutions && typeof body.resolutions === 'object' ? body.resolutions : {},
      source,
    })
    if (result.imported.length > 0) {
      this.invalidateIndex()
      const origin = {}
      for (const name of result.imported) {
        let contentHash = ''
        try {
          contentHash = await hashDirectory(join(skillsDir, name))
        } catch {
          contentHash = ''
        }
        origin[name] = {
          kind: source,
          label: typeof body.label === 'string' ? body.label : '',
          url: typeof body.url === 'string' ? body.url : '',
          subdir: '',
          importedAt: new Date().toISOString(),
          contentHash,
        }
      }
      await this.withState((state) => {
        state.origin = { ...state.origin, ...origin }
        return state
      })
    }
    return { ok: true, ...result }
  }

  // ----------------------------------------------------------------- trash

  async trashSkill(request) {
    const body = await readJsonBody(request)
    if (!body) throw Object.assign(new Error('request body must be a JSON object'), { code: 'bad-json' })
    const name = cleanName(body.name)
    if (!name) throw Object.assign(new Error('skill name is required'), { code: 'name-required' })
    const skillsDir = await this.skillsDir()
    const dirName = await this.dirOf(name)
    const entry = await deleteSkillToTrash({ skillsDir, name: dirName })
    this.invalidateIndex()
    if (typeof body.note === 'string' && body.note.trim().length > 0) entry.note = body.note.trim().slice(0, 200)
    await this.withState((state) => {
      state.trash = (state.trash ?? []).filter((item) => item.dirName !== entry.dirName)
      state.trash.push(entry)
      return state
    })
    return { ok: true, entry }
  }

  async listTrash() {
    const state = await this.state()
    const alive = await pruneMissingTrash(state)
    if (alive.length !== (state.trash ?? []).length) {
      await this.withState((current) => {
        current.trash = alive
        return current
      })
    }
    return { ok: true, entries: alive }
  }

  async restoreSkill(request) {
    const body = await readJsonBody(request)
    if (!body || !body.id) throw Object.assign(new Error('body must be { id }'), { code: 'bad-json' })
    const state = await this.state()
    const entry = (state.trash ?? []).find((item) => item.id === body.id)
    if (!entry) throw Object.assign(new Error(`no trash entry "${body.id}"`), { code: 'trash-missing' })
    const skillsDir = resolveSkillsDir(state.settings.skillsDir)
    const result = await restoreFromTrash({ skillsDir, entry })
    this.invalidateIndex()
    await this.withState((current) => {
      current.trash = (current.trash ?? []).filter((item) => item.id !== entry.id)
      return current
    })
    return { ok: true, ...result }
  }

  async purgeSkill(request) {
    const body = await readJsonBody(request)
    if (!body || !body.id) throw Object.assign(new Error('body must be { id }'), { code: 'bad-json' })
    const state = await this.state()
    const entry = (state.trash ?? []).find((item) => item.id === body.id)
    if (!entry) throw Object.assign(new Error(`no trash entry "${body.id}"`), { code: 'trash-missing' })
    await purgeFromTrash({ entry })
    await this.withState((current) => {
      current.trash = (current.trash ?? []).filter((item) => item.id !== entry.id)
      return current
    })
    return { ok: true }
  }

  // -------------------------------------------------------------- settings

  async getSettings() {
    const state = await this.state()
    return { ok: true, settings: state.settings, skillsDir: resolveSkillsDir(state.settings.skillsDir) }
  }

  async saveSettings(request) {
    const body = await readJsonBody(request)
    if (!body) throw Object.assign(new Error('request body must be a JSON object'), { code: 'bad-json' })
    if (Object.prototype.hasOwnProperty.call(body, 'skillsDir')) {
      const value = typeof body.skillsDir === 'string' ? body.skillsDir.trim() : ''
      await this.withState((state) => {
        state.settings.skillsDir = value
        return state
      })
    }
    const next = await this.state()
    return { ok: true, settings: next.settings, skillsDir: resolveSkillsDir(next.settings.skillsDir) }
  }

  // ----------------------------------------------------------------- usage

  async getUsage() {
    const summary = await this.ledgerSummary()
    return { ok: true, file: this.ledger ? this.ledger.file : null, ...summary }
  }

  async clearUsage() {
    if (this.ledger && typeof this.ledger.clear === 'function') await this.ledger.clear()
    return { ok: true }
  }
}

// ---------------------------------------------------------------- transport

function route(api) {
  return [
    ['', ['GET'], () => api.snapshot()],
    ['/skill', ['GET'], (request, url) => api.readSkill(request, url)],
    ['/skill/write', ['POST'], (request) => api.writeSkill(request)],
    ['/skill/create', ['POST'], (request) => api.createSkillRoute(request)],
    ['/skill/rename', ['POST'], (request) => api.renameSkillRoute(request)],
    ['/skill/toggle', ['POST'], (request) => api.toggleSkill(request)],
    ['/skill/meta', ['POST'], (request) => api.setSkillMeta(request)],
    ['/skill/trash', ['POST'], (request) => api.trashSkill(request)],
    ['/import/preview', ['POST'], (request) => api.previewImport(request)],
    ['/import/commit', ['POST'], (request) => api.commitImport(request)],
    ['/trash', ['GET'], () => api.listTrash()],
    ['/trash/restore', ['POST'], (request) => api.restoreSkill(request)],
    ['/trash/purge', ['POST'], (request) => api.purgeSkill(request)],
    ['/categories/save', ['POST'], (request) => api.setCategories(request)],
    ['/settings', ['GET'], () => api.getSettings()],
    ['/settings/save', ['POST'], (request) => api.saveSettings(request)],
    ['/usage', ['GET'], () => api.getUsage()],
    ['/usage/clear', ['POST'], () => api.clearUsage()],
  ]
}

async function handleRequest(api, routes, request) {
  const url = new URL(request.url ?? '/', 'http://dsh.invalid')
  const method = (request.method ?? 'GET').toUpperCase()
  const match = routes.find(([suffix, methods]) => `${ROUTE_PREFIX}${suffix}` === url.pathname && methods.includes(method))
  if (!match) return json(fail('not-found', `no route for ${method} ${url.pathname}`, 404), 404)
  try {
    const payload = await match[2](request, url)
    if (payload instanceof Response) return payload
    if (!payload || typeof payload !== 'object') return json({ ok: true })
    if (payload.ok === false) return json(payload, payload.status ?? 400)
    return json(payload)
  } catch (error) {
    const code = (error && error.code) || 'internal'
    const message = String((error && error.message) || error)
    return json({ ok: false, error: { code, message } }, statusOf(code))
  }
}

/**
 * Mount the panel API on the plugin context.
 *
 * @param {{ctx: object, api: SkillsManagerApi, logger?: object}} options
 * @returns {boolean} whether a transport was claimed
 */
export function installHttpApi({ ctx, api, logger }) {
  const routes = route(api)
  let mounted = false

  ctx.inject(['webServer', 'connection'], (webCtx) => {
    const webServer = webCtx.get('webServer')
    const connection = webCtx.get('connection')

    if (webServer !== undefined && typeof webServer.register === 'function' && typeof connection?.admit === 'function') {
      // Owned by the plugin context: a webServer restart re-runs this callback
      // and must not leave a route behind.
      ctx.effect(
        () =>
          webServer.register({
            kind: 'prefix',
            path: ROUTE_PREFIX,
            handler: (req, res) => {
              handleNodeRequest(api, routes, connection, req, res).catch((error) => {
                logger?.warn?.(`[skill-library] request failed: ${error?.message ?? error}`)
                if (res.headersSent) {
                  try {
                    res.destroy()
                  } catch {
                    /* already gone */
                  }
                  return
                }
                try {
                  res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
                  res.end(JSON.stringify({ ok: false, error: { code: 'internal', message: 'request failed' } }))
                } catch {
                  /* response closed */
                }
              })
            },
          }),
        'dsh-skill-library.http',
      )
      mounted = true
      logger?.debug?.(`[skill-library] mounted ${routes.length} routes under ${ROUTE_PREFIX} (webServer prefix)`)
      return
    }

    const register = connection?.fetch?.register
    if (typeof register !== 'function') {
      logger?.warn?.('[skill-library] neither webServer nor connection.fetch is available; API not mounted')
      return
    }
    for (const [suffix, methods] of routes) {
      const key = suffix ? `route.${suffix.replace(/^\//, '').replace(/\//g, '.')}` : 'route.overview'
      ctx.effect(
        () =>
          register({
            path: `${ROUTE_PREFIX}${suffix}`,
            methods,
            requestBody: 'buffered',
            fetch: (request) => handleRequest(api, routes, request),
          }),
        `dsh-skill-library.${key}`,
      )
    }
    mounted = true
    logger?.debug?.(`[skill-library] mounted ${routes.length} routes under ${ROUTE_PREFIX} (exact fetch)`)
  })

  return mounted
}

// ------------------------------------------------------------ node bridge

function refuse(res, status) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' })
  res.end(status === 401 ? 'unauthorized' : 'forbidden')
}

function readNodeBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    request.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('request body too large'), { code: 'too-large' }))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => resolve(Buffer.concat(chunks)))
    request.on('error', reject)
  })
}

async function writeNodeResponse(response, res) {
  const headers = {}
  response.headers.forEach((value, key) => {
    headers[key] = value
  })
  res.writeHead(response.status, headers)
  res.end(Buffer.from(await response.arrayBuffer()))
}

async function handleNodeRequest(api, routes, connection, req, res) {
  const admission = typeof connection?.admit === 'function' ? connection.admit(req) : undefined
  if (admission === undefined || admission === null) {
    refuse(res, 401)
    return
  }
  if ('rejection' in admission) {
    refuse(res, admission.rejection === 403 ? 403 : 401)
    return
  }

  const headers = {}
  for (const [key, value] of Object.entries(req.headers ?? {})) {
    if (value !== undefined) headers[key] = Array.isArray(value) ? value.join(', ') : value
  }

  const method = (req.method ?? 'GET').toUpperCase()
  let body
  if (method !== 'GET' && method !== 'HEAD') {
    try {
      body = await readNodeBody(req)
    } catch (error) {
      await writeNodeResponse(
        json(fail('too-large', String(error?.message ?? error), 413), 413),
        res,
      )
      return
    }
  }

  let request
  try {
    request = new Request(`http://dsh.invalid${req.url ?? '/'}`, {
      method,
      headers,
      ...(body && body.length > 0 ? { body } : {}),
    })
  } catch (error) {
    await writeNodeResponse(json(fail('bad-request', String(error?.message ?? error), 400), 400), res)
    return
  }

  await writeNodeResponse(await handleRequest(api, routes, request), res)
}