/**
 * ZIP import check: reads a .zip through src/importers.js and groups candidates.
 *   node test/zip-check.mjs <path/to/archive.zip>
 */
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const zipPath = process.argv[2]
if (!zipPath) {
  console.error('usage: node test/zip-check.mjs <archive.zip>')
  process.exit(2)
}

const importers = await import(pathToFileURL('F:/soft/AI-Project/dsh/dsh-skills-manager/src/importers.js').href)
const buffer = await readFile(zipPath)
const fileMap = importers.readZip(buffer)
const candidates = importers.groupCandidates(fileMap)

console.log(`files: ${[...fileMap.keys()].join(', ')}`)
for (const candidate of candidates) {
  console.log(`candidate name=${candidate.name} hint=${candidate.hint} files=${[...candidate.files.keys()].join('|')}`)
}
const ok = candidates.length === 1 && candidates[0].name === 'zipped-skill' && candidates[0].files.has('references/note.md')
console.log(ok ? 'ZIP OK' : 'ZIP FAIL')
process.exit(ok ? 0 : 1)