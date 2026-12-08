/**
 * Render check for client.js without a browser.
 *
 * Provides a tiny React stand-in (createElement + hooks that return their
 * initial values) and walks the element tree, calling every component
 * function once. That is enough to catch undefined identifiers, bad prop
 * shapes and broken JSX in the panel — not React's state machine.
 *
 * It also exercises the `@` menu source: the registrations it must produce,
 * how a query narrows the list, and what picking a row inserts.
 *
 *   node test/render-check.mjs
 */
import { readFile } from 'node:fs/promises'

// ------------------------------------------------------------------ React shim

let pendingOverrides = null // initial values for the next top-level component, in hook order
let activeOverrides = null
let hookIndex = 0

const ReactShim = {
  createElement(type, props, ...children) {
    const merged = { ...(props || {}) }
    if (children.length === 1) merged.children = children[0]
    else if (children.length > 1) merged.children = children
    return { type, props: merged }
  },
  useState(initial) {
    const index = hookIndex
    hookIndex += 1
    const value = activeOverrides && index < activeOverrides.length ? activeOverrides[index] : initial
    return [value, () => {}]
  },
  useEffect() {},
  useMemo(factory) {
    return factory()
  },
  useCallback(fn) {
    return fn
  },
  useRef(initial) {
    return { current: initial }
  },
}

// Overrides belong to the outermost component only; children see real initials.
function callComponent(component, props) {
  hookIndex = 0
  const previous = activeOverrides
  activeOverrides = pendingOverrides
  pendingOverrides = null
  try {
    return component(props)
  } finally {
    activeOverrides = previous
  }
}

// ------------------------------------------------------------------- module load

let factory = null
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      factory = definition.factory
    },
  },
  addEventListener() {},
  removeEventListener() {},
  setTimeout,
  clearTimeout,
}

const source = await readFile('F:/soft/AI-Project/dsh/dsh-skills-manager/client.js', 'utf8')
// eslint-disable-next-line no-new-func
new Function('window', source)(globalThis.window)

if (typeof factory !== 'function') {
  console.error('FAIL client.js did not register a module factory')
  process.exit(1)
}

const moduleExports = factory((name) => {
  if (name === 'react') return ReactShim
  throw new Error(`unexpected require(${name})`)
})

// ------------------------------------------------------------------- slots ctx

const registered = []
const sources = []
const ctx = {
  slots: {
    inject(owner, install) {
      install()
    },
    register(options, component) {
      registered.push({ options, component })
      return () => {}
    },
  },
  effect(install) {
    const dispose = install()
    return typeof dispose === 'function' ? dispose : () => {}
  },
  get(name) {
    if (name !== 'inputTriggers') return undefined
    return {
      registerSource(source) {
        sources.push(source)
        return () => {}
      },
    }
  },
}

moduleExports.apply(ctx)

const sidebar = registered.find((entry) => entry.options.name === 'sidebar.panellist')
const main = registered.find((entry) => entry.options.name === 'main')
if (!sidebar || !main) {
  console.error(`FAIL expected sidebar.panellist + main registrations, got ${JSON.stringify(registered.map((r) => r.options.name))}`)
  process.exit(1)
}
if (sidebar.options.id !== main.options.key) {
  console.error('FAIL the sidebar id and the main key must match, or the entry opens nothing')
  process.exit(1)
}
console.log('PASS registers sidebar.panellist + main')

if (sources.length !== 1 || sources[0].trigger !== '@') {
  console.error(`FAIL expected one @ trigger source, got ${JSON.stringify(sources.map((s) => s.trigger))}`)
  process.exit(1)
}
console.log('PASS registers the @ skill source')

// The main slot renders a thin wrapper around Panel; the fixture-dependent
// unwrap happens once the board exists (below).
let component = null

// ------------------------------------------------------------------- fixtures

const skill = {
  name: 'alpha',
  dirName: 'alpha',
  path: 'C:/home/skills/alpha',
  description: 'Alpha skill',
  whenToUse: '',
  modelInvocable: true,
  userInvocable: false,
  frontmatterIssue: null,
  fileCount: 2,
  filesTruncated: false,
  totalSize: 120,
  mtime: 0,
  files: [
    { rel: 'SKILL.md', size: 100, mtime: 0 },
    { rel: 'references/note.md', size: 20, mtime: 0 },
  ],
  category: 'cat-1',
  tags: ['review'],
  origin: { kind: 'zip', label: 'pack.zip' },
  stats: { calls: 3, failures: 0, lastUsed: new Date().toISOString() },
}
const board = {
  ok: true,
  skillsDir: 'C:/home/skills',
  skills: [skill, { ...skill, name: 'beta', dirName: 'beta', description: 'Beta skill', category: null, tags: [] }],
  errors: [],
  categories: [{ id: 'cat-1', name: 'Writing', order: 0 }],
  settings: { skillsDir: '' },
  trash: [{ id: 'trash-1', name: 'gamma', dirName: 'gamma', movedAt: new Date().toISOString(), note: '' }],
  perSkill: { alpha: { calls: 3, failures: 0, lastUsed: new Date().toISOString() } },
  recent: [],
  version: 1,
}

// --------------------------------------------------------------------- render

// Unwrap the main-slot wrapper so the hook overrides below land on Panel itself.
pendingOverrides = [board, false, '', '', 'skills', '', '', '__all', false, false]
const slotElement = callComponent(main.component, {})
pendingOverrides = null
component = slotElement && slotElement.type ? slotElement.type : main.component

function render(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(render).join('')
  if (!node || typeof node !== 'object' || !('type' in node)) return ''
  const props = node.props || {}
  if (typeof node.type === 'function') return render(callComponent(node.type, props))
  return render(props.children)
}

function report(label, error) {
  console.error(`FAIL ${label} — ${error && error.stack ? error.stack.split('\n').slice(0, 3).join(' | ') : error}`)
  process.exitCode = 1
}

function check(label, initial, needles) {
  pendingOverrides = initial
  try {
    const text = render(ReactShim.createElement(component)),
      missing = (needles || []).filter((needle) => !text.includes(needle))
    if (text.trim().length === 0) {
      report(label, 'rendered nothing')
      return
    }
    if (missing.length > 0) {
      report(label, `missing ${JSON.stringify(missing)} in: ${text.slice(0, 300)}`)
      return
    }
    console.log(`PASS ${label}`)
  } catch (error) {
    report(label, error)
  } finally {
    pendingOverrides = null
  }
}

// Panel hook order: board, loading, error, notice, tab, selected, query,
// categoryFilter, creating, refreshing, then refs/effects/memos.
check('renders the skills page with a selection', [board, false, '', '', 'skills', 'alpha', '', '__all', false, false], [
  'alpha',
  'SKILL.md',
  'references/note.md',
])
check('renders the import tab', [board, false, '', '', 'import', '', '', '__all', false, false], ['ZIP', 'Git'])
check('renders the trash tab', [board, false, '', '', 'trash', '', '', '__all', false, false], ['gamma'])
check('renders the settings tab', [board, false, '', '', 'settings', '', '', '__all', false, false], [])

// Loading state: only the placeholder is rendered, no board data.
check('renders the loading state', [null, true, '', '', 'skills', '', '', '__all', false, false], [])

// ------------------------------------------------------------------ @ menu source

// Stubbed late so the render checks above keep their own asynchronous failures.
globalThis.fetch = async () => {
  const payload = JSON.parse(JSON.stringify(board))
  payload.skills = payload.skills.map((entry) => ({ ...entry, userInvocable: true }))
  return { ok: true, status: 200, json: async () => payload }
}

const mentionSource = sources[0]
const narrowed = await mentionSource.candidates({}, { query: 'alp' })
if (!Array.isArray(narrowed) || narrowed.length !== 1 || narrowed[0].value !== 'alpha') {
  console.error(`FAIL @ candidates did not narrow to alpha: ${JSON.stringify(narrowed)}`)
  process.exitCode = 1
} else {
  console.log('PASS @ candidates narrow by query')
}

const everything = await mentionSource.candidates({}, { query: '' })
if (everything.length !== 2) {
  console.error(`FAIL @ candidates should list every invocable skill: ${JSON.stringify(everything.map((row) => row.name))}`)
  process.exitCode = 1
} else {
  console.log('PASS @ candidates list every invocable skill')
}

if (everything.some((row) => row.value === undefined)) {
  console.error('FAIL every @ row needs a value the pick handler can read back')
  process.exitCode = 1
}

const picked = mentionSource.onPick({ candidate: { value: 'alpha' } })
if (!picked || typeof picked.text !== 'string' || !picked.text.includes('alpha')) {
  console.error(`FAIL @ onPick should insert an instruction naming the skill: ${JSON.stringify(picked)}`)
  process.exitCode = 1
} else {
  console.log('PASS @ onPick inserts an instruction')
}

const hidden = mentionSource.onPick({ candidate: {} })
if (hidden !== undefined) {
  console.error('FAIL @ onPick without a value must insert nothing')
  process.exitCode = 1
}

console.log(process.exitCode ? 'RENDER CHECKS FAILED' : 'RENDER OK')