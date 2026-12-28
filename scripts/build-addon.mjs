// Collects a ready-to-copy Home Assistant app folder in dist/home-assistant/pagebind.
import fs from 'node:fs'
const out = 'dist/home-assistant/pagebind'
if (!fs.existsSync('dist/web/index.html') || !fs.existsSync('dist/server/server.mjs')) { console.error('Run npm run build first.'); process.exit(1) }
fs.rmSync(out, { recursive: true, force: true })
fs.cpSync('deploy/home-assistant', out, { recursive: true })
fs.cpSync('dist/web', out + '/app/web', { recursive: true }); fs.cpSync('dist/server', out + '/app/server', { recursive: true })
const v = JSON.parse(fs.readFileSync('package.json', 'utf8')).version // the label and the settings file must both name this version
for (const f of ['Dockerfile', 'config.yaml']) fs.writeFileSync(`${out}/${f}`, fs.readFileSync(`${out}/${f}`, 'utf8').replace(/(io\.hass\.version=|^version: )"[^"]*"/m, `$1"${v}"`))
// This folder brings its own server, instead of fetching the one from the release.
const df = fs.readFileSync(out + '/Dockerfile', 'utf8'), own = df.replace(/^# The server.*\nARG .*\nRUN mkdir \/app .*$/m, 'COPY app /app')
if (own === df) { console.error('The Dockerfile has changed: see scripts/build-addon.mjs.'); process.exit(1) }
fs.writeFileSync(out + '/Dockerfile', own)
console.log('Ready: copy', out, 'into the local apps folder on Home Assistant.')
