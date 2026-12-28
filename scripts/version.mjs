// The version is written in several files. `npm run bump 0.24.0` changes them all; without a number it checks that they agree and prints it.
import { readFileSync, writeFileSync } from 'node:fs'

const V = String.raw`(\d+\.\d+\.\d+)`
const places = [
  ['package.json', `^  "version": "${V}"`],
  ['package-lock.json', `^  "version": "${V}"`],
  ['package-lock.json', `^      "name": "pagebind",\\n      "version": "${V}"`],
  ['src-tauri/Cargo.toml', `^version = "${V}"`],
  ['src-tauri/Cargo.lock', `^name = "pagebind"\\nversion = "${V}"`],
  ['src-tauri/tauri.conf.json', `^  "version": "${V}"`],
  ['deploy/home-assistant/config.yaml', `^version: "${V}"`],
  ['deploy/home-assistant/Dockerfile', `io\\.hass\\.version="${V}"`],
  ['deploy/home-assistant/Dockerfile', `^ARG BUILD_VERSION="${V}"`],
  ['server/server.ts', `^const VERSION = '${V}'`],
]
const next = process.argv[2], found = new Set()
if (next && !/^\d+\.\d+\.\d+$/.test(next)) { console.error('Give a version like 0.24.0'); process.exit(1) }
for (const [file, rule] of places) {
  const text = readFileSync(file, 'utf8'), hit = text.match(new RegExp(rule, 'm'))
  if (!hit) { console.error(`No version found in ${file}`); process.exit(1) }
  if (next) writeFileSync(file, text.slice(0, hit.index) + hit[0].replace(hit[1], next) + text.slice(hit.index + hit[0].length))
  found.add(next ?? hit[1])
}
if (found.size > 1) { console.error(`The versions do not agree: ${[...found].join(', ')}. Run: npm run bump <version>`); process.exit(1) }
console.log([...found][0])
