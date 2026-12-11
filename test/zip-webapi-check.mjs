/**
 * ZIP import check through the real web-api path:
 * builds a ZIP in memory (stored, method 0), base64-encodes it exactly like
 * client.js bodyOf(), then calls SkillsManagerApi.candidatesFromBody({source:'zip'}).
 *   node test/zip-webapi-check.mjs
 */
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

const base = 'F:/soft/AI-Project/dsh/dsh-skills-manager/src/'
const { SkillsManagerApi } = await import(pathToFileURL(base + 'web-api.js').href)
const { buildZip } = await import(pathToFileURL('F:/soft/AI-Project/dsh/dsh-skills-manager/test/zip-build.mjs').href)

// ---- dummy store: candidatesFromBody never touches it ----
const api = new SkillsManagerApi({ store: { read: async () => ({}), update: async (fn) => fn({}) } })

let passed = 0
const check = async (label, fn) => {
  try {
    await fn()
    passed += 1
    console.log(`ok   ${label}`)
  } catch (error) {
    console.error(`FAIL ${label}: ${error.message}`)
    process.exitCode = 1
  }
}

// 1. ZIP with a skill directory (SKILL.md + reference file)
await check('zip with skill dir groups into one candidate', async () => {
  const zip = buildZip([
    { name: 'zipped-skill/SKILL.md', data: Buffer.from('---\nname: zipped-skill\ndescription: A skill from a ZIP.\n---\n\n# Body\n', 'utf8') },
    { name: 'zipped-skill/references/note.md', data: Buffer.from('note\n', 'utf8') },
  ])
  const groups = await api.candidatesFromBody({
    source: 'zip',
    files: [{ path: 'zipped-skill.zip', contentBase64: zip.toString('base64') }],
  })
  assert.equal(groups.length, 1)
  assert.equal(groups[0].name, 'zipped-skill')
  assert.equal(groups[0].files.has('SKILL.md'), true)
  assert.equal(groups[0].files.has('references/note.md'), true)
})

// 2. ZIP with a bare SKILL.md at the root → single-candidate fallback
await check('zip with bare SKILL.md becomes one candidate', async () => {
  const zip = buildZip([
    { name: 'SKILL.md', data: Buffer.from('---\nname: root-skill\ndescription: Root skill.\n---\n', 'utf8') },
  ])
  const groups = await api.candidatesFromBody({
    source: 'zip',
    files: [{ path: 'loose.zip', contentBase64: zip.toString('base64') }],
  })
  assert.equal(groups.length, 1)
  assert.equal(groups[0].name, 'root-skill')
})

// 3. ZIP with only loose .md files → each becomes its own candidate (v1.0.1 fallback)
await check('zip with loose .md files falls back to single-md candidates', async () => {
  const zip = buildZip([
    { name: 'alpha.md', data: Buffer.from('# Alpha\n\nFirst paragraph.\n', 'utf8') },
    { name: 'beta.md', data: Buffer.from('no frontmatter here\n', 'utf8') },
  ])
  const groups = await api.candidatesFromBody({
    source: 'zip',
    files: [{ path: 'loose-md.zip', contentBase64: zip.toString('base64') }],
  })
  const names = groups.map((g) => g.name).sort()
  assert.deepEqual(names, ['alpha', 'beta'])
})

// 4. Non-ZIP payload → not-a-zip error propagates (preview shows a real message)
await check('non-zip buffer throws not-a-zip', async () => {
  const junk = Buffer.from('this is not a zip file at all')
  await assert.rejects(
    api.candidatesFromBody({
      source: 'zip',
      files: [{ path: 'fake.zip', contentBase64: junk.toString('base64') }],
    }),
    (error) => error.code === 'not-a-zip',
  )
})

// 5. Regression: regular upload path still works (single .md, source 'upload')
await check('single .md upload still groups (regression)', async () => {
  const groups = await api.candidatesFromBody({
    source: 'upload',
    files: [{ path: 'plain.md', contentBase64: Buffer.from('# Plain\n\nBody text.\n', 'utf8').toString('base64') }],
  })
  assert.equal(groups.length, 1)
  assert.equal(groups[0].name, 'plain')
})

console.log(process.exitCode ? 'ZIP WEBAPI CHECK FAILED' : `ZIP WEBAPI CHECK OK (${passed}/5)`)