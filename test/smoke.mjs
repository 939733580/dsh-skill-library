/**
 * Smoke test for the dsh-skills-manager host API.
 * Runs against a throwaway $DSH_HOME; no network, no GUI.
 *   node smoke.mjs
 */
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = await mkdtemp(join(tmpdir(), 'sm-skills-'))
process.env.DSH_HOME = join(root, 'home')
const skillsRoot = join(process.env.DSH_HOME, 'skills')
await mkdir(skillsRoot, { recursive: true })

const mod = pathToFileURL('F:/soft/AI-Project/dsh/dsh-skills-manager/src/web-api.js').href
const { SkillsManagerApi } = await import(mod)
const { StateStore } = await import(pathToFileURL('F:/soft/AI-Project/dsh/dsh-skills-manager/src/store.js').href)
const { buildZip } = await import(pathToFileURL('F:/soft/AI-Project/dsh/dsh-skills-manager/test/zip-build.mjs').href)

const store = new StateStore({})
const api = new SkillsManagerApi({ store, logger: console })

let failures = 0
function check(label, condition, detail) {
  if (condition) {
    console.log(`PASS ${label}`)
  } else {
    failures += 1
    console.log(`FAIL ${label}${detail === undefined ? '' : ` :: ${JSON.stringify(detail).slice(0, 400)}`}`)
  }
}

function post(path, body) {
  return new Request(`http://local${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}
function get(path) {
  return new Request(`http://local${path}`, { method: 'GET' })
}
async function expectError(label, promise, code) {
  try {
    await promise
    check(label, false, 'no error thrown')
  } catch (error) {
    check(label, error.code === code, { code: error.code, message: error.message })
  }
}

// ------------------------------------------------------------------ fixtures
await mkdir(join(skillsRoot, 'alpha', 'references'), { recursive: true })
await writeFile(join(skillsRoot, 'alpha', 'SKILL.md'), [
  '---',
  'name: alpha',
  'description: Alpha skill for smoke testing',
  'modelInvocable: true',
  'userInvocable: true',
  '---',
  '',
  '# Alpha',
  '',
  'Body line one.',
].join('\n'))
await writeFile(join(skillsRoot, 'alpha', 'references', 'notes.md'), '# Notes\n')
await mkdir(join(skillsRoot, 'beta'), { recursive: true })
await writeFile(join(skillsRoot, 'beta', 'SKILL.md'), [
  '---',
  'name: beta',
  'description: Beta uses a legacy key',
  'disableModelInvocation: true',
  '---',
  '',
  'Beta body.',
].join('\n'))

// ------------------------------------------------------------------- board
let board = await api.snapshot()
check('snapshot lists both skills', board.skills.length === 2, board.skills.map((s) => s.name))
check('snapshot resolves skillsDir', board.skillsDir === skillsRoot, board.skillsDir)
const alpha = board.skills.find((s) => s.name === 'alpha')
check('alpha frontmatter parsed', alpha.description === 'Alpha skill for smoke testing', alpha)
check('beta legacy key flagged', board.skills.find((s) => s.name === 'beta').frontmatterIssue === 'legacy-key:disableModelInvocation')

// ------------------------------------------------------------------ create
const created = await api.createSkillRoute(post('/skill/create', { name: 'gamma', description: 'Gamma skill' }))
check('createSkill writes folder', created.name === 'gamma', created)
await expectError('createSkill rejects duplicates', api.createSkillRoute(post('/skill/create', { name: 'gamma' })), 'exists')
await expectError('createSkill rejects bad names', api.createSkillRoute(post('/skill/create', { name: '../evil' })), 'name-invalid')
await expectError('readSkill rejects traversal', api.readSkill(get('/skill?name=alpha&path=../../x'), new URL('http://local/skill?name=alpha&path=../../x')), 'unsafe-path')

// -------------------------------------------------------------------- read
const file = await api.readSkill(get('/skill?name=alpha&path=SKILL.md'), new URL('http://local/skill?name=alpha&path=SKILL.md'))
check('readSkill returns content', file.content.includes('Body line one.'), file.content.slice(0, 40))

// ------------------------------------------------------------------- write
await api.writeSkill(post('/skill/write', { name: 'alpha', path: 'SKILL.md', content: `${file.content}\nEdited line.` }))
const reread = await api.readSkill(get('/skill?name=alpha&path=SKILL.md'), new URL('http://local/skill?name=alpha&path=SKILL.md'))
check('writeSkill persists', reread.content.includes('Edited line.'))
await api.writeSkill(post('/skill/write', { name: 'alpha', path: 'references/added.md', content: 'added\n' }))
const added = await api.readSkill(get('/skill?name=alpha&path=references/added.md'), new URL('http://local/skill?name=alpha&path=references/added.md'))
check('writeSkill can add a file inside the skill', added.content === 'added\n', added.content)
await expectError('writeSkill blocks traversal', api.writeSkill(post('/skill/write', { name: 'alpha', path: '../escape.md', content: 'x' })), 'unsafe-path')

// ------------------------------------------------------------------ toggle
const toggled = await api.toggleSkill(post('/skill/toggle', { name: 'beta', userInvocable: false }))
check('toggleSkill reports state', toggled.userInvocable === false, toggled)
const betaText = await readFile(join(skillsRoot, 'beta', 'SKILL.md'), 'utf8')
check('toggleSkill rewrote frontmatter', /user-invocable:\s*false/.test(betaText), betaText)
check('toggleSkill dropped legacy key', !betaText.includes('disableModelInvocation'), betaText)

// --------------------------------------------------------------- categories
const cats = await api.setCategories(post('/categories/save', { categories: [{ name: 'Writing' }, { name: 'Review' }] }))
check('setCategories assigns ids', cats.categories.length === 2 && cats.categories[0].id.startsWith('cat'), cats.categories)
const writing = cats.categories[0].id
await api.setSkillMeta(post('/skill/meta', { name: 'alpha', category: writing, tags: ['review', 'review', '  '] }))
board = await api.snapshot()
const tagged = board.skills.find((s) => s.name === 'alpha')
check('meta stored on the skill', tagged.category === writing && tagged.tags.length === 1, { category: tagged.category, tags: tagged.tags })
await expectError('meta rejects unknown category', api.setSkillMeta(post('/skill/meta', { name: 'alpha', category: 'cat_nope' })), 'bad-meta')
const review = cats.categories[1].id
const shrunk = await api.setCategories(post('/categories/save', { categories: [{ id: review, name: 'Review' }] }))
check('removed category is stripped from the list', shrunk.categories.length === 1 && shrunk.categories[0].id === review, shrunk.categories)
board = await api.snapshot()
check('category assignment dropped with the group', !board.skills.find((s) => s.name === 'alpha').category, board.skills.find((s) => s.name === 'alpha').category)

// ------------------------------------------------------------------- import
const uploadFiles = [
  { path: 'alpha/SKILL.md', contentBase64: Buffer.from('---\nname: alpha\ndescription: Imported alpha\n---\n\nImported body.\n').toString('base64') },
  { path: 'delta/SKILL.md', contentBase64: Buffer.from('---\nname: delta\ndescription: Delta imported\n---\n\nDelta body.\n').toString('base64') },
  { path: 'delta/scripts/run.js', contentBase64: Buffer.from('console.log(1)\n').toString('base64') },
]
const preview = await api.previewImport(post('/import/preview', { files: uploadFiles }))
const byName = Object.fromEntries(preview.candidates.map((c) => [c.name, c]))
check('preview finds both candidates', preview.candidates.length === 2, preview.candidates.map((c) => c.name))
check('preview flags the existing name', byName.alpha && byName.alpha.conflict === 'exists', byName.alpha && byName.alpha.conflict)
check('preview flags a fresh skill', byName.delta && byName.delta.conflict === 'none', byName.delta && byName.delta.conflict)

const zipBuffer = buildZip(uploadFiles.map((item) => ({
  name: item.path,
  data: Buffer.from(item.contentBase64, 'base64'),
})))
const commit = await api.commitImport(post('/import/commit', {
  files: [{ path: 'smoke.zip', contentBase64: zipBuffer.toString('base64') }],
  resolutions: { alpha: 'rename' },
  source: 'zip',
  label: 'smoke.zip',
}))
check('commit imports the fresh skill', commit.imported.includes('delta'), commit)
check('commit renames the conflicting one', commit.renamed.some((item) => item.to === 'alpha-2'), commit.renamed)
const alpha2 = await readFile(join(skillsRoot, 'alpha-2', 'SKILL.md'), 'utf8')
check('rename rewrote the frontmatter name', alpha2.includes('name: alpha-2'), alpha2.split('\n').slice(0, 4))
board = await api.snapshot()
check('imported skill carries its origin', board.skills.some((s) => s.name === 'delta' && s.origin && s.origin.kind === 'zip'), board.skills.find((s) => s.name === 'delta')?.origin)

// ------------------------------------------------- single loose .md import
const soloFiles = [
  { path: 'my-solo-skill.md', contentBase64: Buffer.from('# Solo Skill\n\nA standalone markdown skill file.\n').toString('base64') },
  { path: 'readme.txt', contentBase64: Buffer.from('not a skill\n').toString('base64') },
]
const soloPreview = await api.previewImport(post('/import/preview', { files: soloFiles }))
check('single .md file becomes a candidate', soloPreview.candidates.length === 1 && soloPreview.candidates[0].name === 'my-solo-skill', soloPreview.candidates.map((c) => c.name))
const soloCommit = await api.commitImport(post('/import/commit', { files: soloFiles }))
check('single .md file imports', soloCommit.imported.includes('my-solo-skill'), soloCommit)
const soloText = await readFile(join(skillsRoot, 'my-solo-skill', 'SKILL.md'), 'utf8')
check('frontmatter synthesized with name+description', /name:\s*my-solo-skill/.test(soloText) && /description:\s*A standalone markdown skill file\./.test(soloText), soloText.slice(0, 240))
check('original body preserved', soloText.includes('# Solo Skill'), soloText.slice(0, 240))

const fmNameFiles = [
  { path: 'named.md', contentBase64: Buffer.from('---\nname: fancy-name\ndescription: From frontmatter\n---\n\nBody.\n').toString('base64') },
]
const fmPreview = await api.previewImport(post('/import/preview', { files: fmNameFiles }))
check('frontmatter name wins over filename', fmPreview.candidates.length === 1 && fmPreview.candidates[0].name === 'fancy-name', fmPreview.candidates.map((c) => c.name))

await expectError(
  'non-md upload still rejected',
  api.previewImport(post('/import/preview', { files: [{ path: 'x.txt', contentBase64: Buffer.from('hi').toString('base64') }] })),
  'no-skill-md',
)

const soloPathFile = join(root, 'path-solo.md')
await writeFile(soloPathFile, '# Path Solo\n\nVia host path.\n')
const pathPreview = await api.previewImport(post('/import/preview', { path: soloPathFile }))
check('host path accepts a single .md file', pathPreview.candidates.length === 1 && pathPreview.candidates[0].name === 'path-solo', pathPreview.candidates.map((c) => c.name))
await expectError('host path rejects a non-md file', api.previewImport(post('/import/preview', { path: join(skillsRoot, 'delta', 'scripts', 'run.js') })), 'not-a-folder')

// ------------------------------------------------------------------ rename
await api.renameSkillRoute(post('/skill/rename', { name: 'delta', newName: 'delta-renamed' }))
board = await api.snapshot()
check('rename moves the folder', board.skills.some((s) => s.name === 'delta-renamed'), board.skills.map((s) => s.name))

// ------------------------------------------------------------------- trash
const trashed = await api.trashSkill(post('/skill/trash', { name: 'gamma' }))
check('trash returns an entry', trashed.entry && trashed.entry.id, trashed)
board = await api.snapshot()
check('board hides the trashed skill', !board.skills.some((s) => s.name === 'gamma'), board.skills.map((s) => s.name))
check('trash lists the entry', board.trash.length === 1, board.trash)
await api.restoreSkill(post('/trash/restore', { id: board.trash[0].id }))
board = await api.snapshot()
check('restore brings the skill back', board.skills.some((s) => s.name === 'gamma') && board.trash.length === 0, board.trash)
const again = await api.trashSkill(post('/skill/trash', { name: 'gamma' }))
await api.purgeSkill(post('/trash/purge', { id: again.entry.id }))
board = await api.snapshot()
check('purge empties the trash', board.trash.length === 0)
check('purged folder is gone', !board.skills.some((s) => s.name === 'gamma'))

// ---------------------------------------------------------------- settings
const other = join(root, 'other-skills')
await mkdir(join(other, 'omega'), { recursive: true })
await writeFile(join(other, 'omega', 'SKILL.md'), '---\nname: omega\ndescription: Elsewhere\n---\n')
await api.saveSettings(post('/settings/save', { skillsDir: other }))
board = await api.snapshot()
check('settings.skillsDir takes effect', board.skillsDir === other && board.skills.length === 1 && board.skills[0].name === 'omega', { dir: board.skillsDir, names: board.skills.map((s) => s.name) })
await api.saveSettings(post('/settings/save', { skillsDir: '' }))
board = await api.snapshot()
check('blank settings falls back to $DSH_HOME/skills', board.skillsDir === skillsRoot, board.skillsDir)

// ------------------------------------------------------------------- usage
const usage = await api.getUsage()
check('usage works without a ledger', usage && usage.perSkill !== undefined, usage)
const cleared = await api.clearUsage()
check('usage/clear returns ok', cleared.ok === true, cleared)

await rm(root, { recursive: true, force: true })
console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURE(S)`)
process.exit(failures === 0 ? 0 : 1)