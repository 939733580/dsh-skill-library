/**
 * Minimal YAML frontmatter reader/writer for SKILL.md files.
 *
 * The host registry (dsh-skill-filesystem) parses SKILL.md frontmatter with a
 * real YAML parser and REQUIRES `name` + `description`. It also rejects the
 * legacy invocation keys (`modelInvocable`, `userInvocable`,
 * `disableModelInvocation`) with a hard error that makes the whole skill get
 * ignored — this module only ever reads/writes the canonical keys:
 *
 *   disable-model-invocation: <bool>   (default false → modelInvocable true)
 *   user-invocable: <bool>             (default true  → userInvocable true)
 *
 * The writer preserves document order, unknown keys and raw lines (comments,
 * blank lines) so editing a skill through this plugin never reformats or
 * drops anything the user had.
 *
 * @module dsh-skill-library/src/frontmatter
 */

const FENCE = '---'

/**
 * Parse a document's frontmatter.
 *
 * @param {string} text - full file text.
 * @returns {{found: boolean, items: Array<{type: 'pair'|'raw', key?: string, value?: string, raw?: string}>, body: string, error?: string}}
 *   `items` keeps pairs and raw (comment/blank/unparsable) lines in document
 *   order. `body` is everything after the closing fence.
 */
export function parseFrontmatter(text) {
  const source = String(text ?? '')
  const normalized = source.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')
  // The fence must be the very first line; tolerate a UTF-8 BOM.
  let start = 0
  if (lines[0] && lines[0].charCodeAt(0) === 0xfeff) {
    lines[0] = lines[0].slice(1)
  }
  if ((lines[0] ?? '').trim() !== FENCE) {
    return { found: false, items: [], body: source, error: 'missing-frontmatter' }
  }
  let end = -1
  for (let i = 1; i < lines.length; i += 1) {
    const trimmed = lines[i].trim()
    if (trimmed === FENCE || trimmed === '...') {
      end = i
      break
    }
  }
  if (end === -1) {
    return { found: false, items: [], body: source, error: 'unterminated-frontmatter' }
  }
  const items = []
  for (let i = 1; i < end; i += 1) {
    const line = lines[i]
    const parsed = parsePairLine(line)
    if (parsed) items.push(parsed)
    else items.push({ type: 'raw', raw: line })
  }
  const body = lines.slice(end + 1).join('\n')
  return { found: true, items, body }
}

/** Parse one `key: value` line; null when the line is not a pair. */
function parsePairLine(line) {
  const trimmed = line.trim()
  if (trimmed.length === 0 || trimmed.startsWith('#')) return null
  const colon = trimmed.indexOf(':')
  if (colon <= 0) return null
  const key = trimmed.slice(0, colon).trim()
  if (!/^[A-Za-z0-9_-]+$/.test(key)) return null
  const rawValue = trimmed.slice(colon + 1).trim()
  return { type: 'pair', key, value: rawValue }
}

/**
 * Flat key→rawValue map from parsed items (last wins).
 * @param {Array} items - items from parseFrontmatter.
 */
export function toMap(items) {
  const map = new Map()
  for (const item of items ?? []) {
    if (item.type === 'pair') map.set(item.key, item.value)
  }
  return map
}

/** Read a boolean frontmatter key (accepts true/false, quoted, case-insensitive). */
export function getBoolean(items, key) {
  const raw = toMap(items).get(key)
  if (raw === undefined) return undefined
  const unquoted = unquote(raw)
  const lower = unquoted.toLowerCase()
  if (lower === 'true') return true
  if (lower === 'false') return false
  return undefined
}

/** Read a string frontmatter key (quotes stripped). */
export function getString(items, key) {
  const raw = toMap(items).get(key)
  if (raw === undefined) return undefined
  return unquote(raw)
}

/** Drop every pair with the given key from frontmatter items (in place). */
export function removeKey(items, key) {
  const list = Array.isArray(items) ? items : []
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const item = list[index]
    if (item && item.type === 'pair' && item.key === key) list.splice(index, 1)
  }
  return list
}

function unquote(value) {
  const trimmed = String(value).trim()
  if (trimmed.length >= 2) {
    const first = trimmed[0]
    const last = trimmed[trimmed.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      const inner = trimmed.slice(1, -1)
      return first === '"' ? inner.replace(/\\(.)/g, '$1') : inner.replace(/''/g, "'")
    }
  }
  return trimmed
}

/**
 * Set (or clear, when value === undefined) a boolean pair, preserving order:
 * existing pair is replaced in place; a new pair is appended before any
 * trailing raw lines only when there are none, else appended at the end.
 */
export function setBoolean(items, key, value) {
  const existing = items.find((item) => item.type === 'pair' && item.key === key)
  if (value === undefined || value === null) {
    if (existing) {
      const index = items.indexOf(existing)
      items.splice(index, 1)
    }
    return items
  }
  const pair = { type: 'pair', key, value: value ? 'true' : 'false' }
  if (existing) {
    existing.key = key
    existing.value = pair.value
    return items
  }
  items.push(pair)
  return items
}

/** Set (or clear) a string pair, same in-place semantics as setBoolean. */
export function setString(items, key, value) {
  if (value === undefined || value === null || String(value).length === 0) {
    return setBoolean(items, key, undefined)
  }
  const existing = items.find((item) => item.type === 'pair' && item.key === key)
  const pair = { type: 'pair', key, value: quoteIfNeeded(String(value)) }
  if (existing) {
    existing.key = key
    existing.value = pair.value
    return items
  }
  items.push(pair)
  return items
}

/** Quote a string value when YAML would otherwise misread it. */
export function quoteIfNeeded(value) {
  const trimmed = value.trim()
  if (trimmed.length === 0) return '""'
  const needsQuote =
    /[:#]\s|\s#|^\s|\s$|[\n"'\[\]{},&*!|>%@`]/.test(trimmed) ||
    /^(true|false|yes|no|on|off|null|~|-?\d+(\.\d+)?)$/i.test(trimmed)
  if (!needsQuote) return trimmed
  return `"${trimmed.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`
}

/**
 * Serialize items back to a full document (fence + pairs/raw + fence + body).
 * @param {Array} items - items from parseFrontmatter (mutated by set* helpers).
 * @param {string} body - document body after the closing fence.
 */
export function serializeFrontmatter(items, body) {
  const lines = [FENCE]
  for (const item of items) {
    if (item.type === 'pair') lines.push(`${item.key}: ${item.value}`)
    else lines.push(String(item.raw ?? ''))
  }
  lines.push(FENCE)
  const bodyText = String(body ?? '')
  if (bodyText.length > 0 && !bodyText.startsWith('\n')) lines.push('')
  lines.push(bodyText)
  let text = lines.join('\n')
  // Ensure the file ends with exactly one newline.
  text = text.replace(/\n+$/, '') + '\n'
  return text
}

/**
 * Build a fresh SKILL.md text for a newly created skill.
 * @param {string} name - skill name (frontmatter `name`).
 * @param {string} description - one-line description (frontmatter `description`).
 * @param {string} [bodyMarkdown] - optional body; defaults to a starter template.
 */
export function buildSkillDocument(name, description, bodyMarkdown) {
  const items = [
    { type: 'pair', key: 'name', value: quoteIfNeeded(String(name)) },
    { type: 'pair', key: 'description', value: quoteIfNeeded(String(description ?? '')) },
  ]
  const body =
    bodyMarkdown && String(bodyMarkdown).trim().length > 0
      ? String(bodyMarkdown)
      : `# ${name}\n\n${String(description ?? '').trim()}\n`
  return serializeFrontmatter(items, body.startsWith('\n') ? body : `\n${body}`)
}
