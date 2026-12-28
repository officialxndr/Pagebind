// Everything for the iPhone and iPad app. Needs a Mac with Xcode. docs/ios.md explains the steps.
//   npm run ios:setup        once, and again after changing the icon or the app's settings
//   npm run ios:run          on a simulator or a phone, as it would be installed
//   npm run ios:dev          the same, but changes to the code show at once
//   npm run ios:testflight   builds it and sends it to TestFlight. With -- --no-upload it only builds.
// With -- --dry it only says what it would do.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline/promises'

process.chdir(path.join(import.meta.dirname, '..'))
const [what = '', ...rest] = process.argv.slice(2), dry = rest.includes('--dry'), args = rest.filter(a => !['--dry', '--no-upload'].includes(a)), ENV = '.env.ios', GEN = 'src-tauri/gen/apple'
const stop = m => { console.error('\n' + m + '\n'); process.exit(1) }
if (!['setup', 'run', 'dev', 'testflight'].includes(what)) stop('Use one of: npm run ios:setup, ios:run, ios:dev, ios:testflight')
if (process.platform !== 'darwin' && !dry) stop('The iPhone app can only be built on a Mac.')
if (fs.existsSync(ENV)) process.loadEnvFile(ENV)
const run = (cmd, a, o = {}) => { console.log('›', cmd, a.join(' ')); if (dry) return; const r = spawnSync(cmd, a, { stdio: 'inherit', ...o }); if (r.error || r.status) stop(`This did not work: ${cmd} ${a.slice(0, 4).join(' ')}. What went wrong is written above.`) }
const ask = (cmd, a) => { const r = spawnSync(cmd, a, { encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : '' }
// By way of npm, so that Xcode later starts the same tool.
const tauri = (...a) => run('npm', ['run', 'tauri', '--', 'ios', ...a])

function tools() {
  if (dry) return
  if (!ask('xcodebuild', ['-version'])) stop('Xcode is missing or not set up. Install it from the App Store, open it once, then run:\n  sudo xcode-select -s /Applications/Xcode.app && sudo xcodebuild -license accept')
  if (!ask('rustup', ['--version'])) stop('Rust is missing. Install it from https://rustup.rs, open a new terminal window, then try again.')
  if (!ask('brew', ['--version'])) stop('Homebrew is missing. Install it from https://brew.sh, open a new terminal window, then try again.')
}
async function team() {
  let id = process.env.APPLE_DEVELOPMENT_TEAM
  if (!id && !dry) {
    if (!process.stdin.isTTY) stop(`Put your Apple team ID in ${ENV}, as: APPLE_DEVELOPMENT_TEAM=ABCDE12345`)
    const r = createInterface({ input: process.stdin, output: process.stdout }); id = (await r.question('Your Apple team ID, ten letters and digits. It is on developer.apple.com/account under Membership details: ')).trim().toUpperCase(); r.close()
    if (/^[A-Z0-9]{10}$/.test(id)) { fs.appendFileSync(ENV, `APPLE_DEVELOPMENT_TEAM=${id}\n`); console.log(`Saved in ${ENV}, which stays on this Mac.`) }
  }
  if (!dry && !/^[A-Z0-9]{10}$/.test(id)) stop('That does not look like a team ID. It has ten letters and digits.')
  process.env.APPLE_DEVELOPMENT_TEAM = id ?? 'ABCDE12345'
}
async function setup() {
  tools(); await team()
  run('rustup', ['target', 'add', 'aarch64-apple-ios', process.arch === 'arm64' ? 'aarch64-apple-ios-sim' : 'x86_64-apple-ios'])
  if (!fs.existsSync('node_modules/@tauri-apps/cli')) run('npm', ['ci'])
  tauri('init')
  if (dry) return console.log(`› copy the icon and the privacy file into ${GEN}`)
  const icons = path.join(GEN, 'Assets.xcassets/AppIcon.appiconset'), app = fs.readdirSync(GEN).find(f => f.endsWith('_iOS')); if (!app || !fs.existsSync(icons)) stop(`${GEN} does not look as expected. Move that folder away and run this again.`)
  for (const f of fs.readdirSync('src-tauri/icons/ios')) fs.copyFileSync(path.join('src-tauri/icons/ios', f), path.join(icons, f))
  fs.copyFileSync('src-tauri/ios/PrivacyInfo.xcprivacy', path.join(GEN, app, 'PrivacyInfo.xcprivacy'))
  run('xcodegen', ['generate', '--spec', 'project.yml'], { cwd: GEN }) // so that Xcode knows about the new file
  console.log('\nReady. Next: npm run ios:run to try it, or npm run ios:testflight to send it.')
}
async function ready() { if (!dry && !fs.existsSync(GEN)) await setup(); else { tools(); await team() } }

if (what === 'setup') await setup()
if (what === 'run' || what === 'dev') { await ready(); tauri(what, ...args) }
if (what === 'testflight') {
  await ready()
  // TestFlight wants a higher number for every build of a version. The time always is.
  const number = new Date().toISOString().replace(/\D/g, '').slice(0, 12), began = Date.now()
  tauri('build', '--export-method', 'app-store-connect', '--config', JSON.stringify({ bundle: { iOS: { bundleVersion: number } } }), ...args)
  const find = d => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap(f => f.isDirectory() ? f.name.endsWith('.xcarchive') ? [] : find(path.join(d, f.name)) : f.name.endsWith('.ipa') ? [path.join(d, f.name)] : []) : []
  const ipa = dry ? `${GEN}/build/arm64/Pagebind.ipa` : find(path.join(GEN, 'build')).filter(f => fs.statSync(f).mtimeMs >= began - 2000).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]
  if (!ipa) stop('The build finished, but there is no .ipa file. What happened is written above.')
  console.log(`\nBuilt ${ipa}, build ${number}.`)
  const { ASC_KEY_ID: key, ASC_ISSUER_ID: issuer } = process.env, places = ['private_keys', ...['private_keys', '.private_keys', '.appstoreconnect/private_keys'].map(d => path.join(os.homedir(), d))]
  if (rest.includes('--no-upload')) console.log('Not sent, as you asked.')
  else if (key && issuer) {
    if (!dry && !places.some(d => fs.existsSync(path.join(d, `AuthKey_${key}.p8`)))) stop(`The key file AuthKey_${key}.p8 is not in ~/.appstoreconnect/private_keys. Put it there, then run this again.`)
    run('xcrun', ['altool', '--upload-app', '--type', 'ios', '--file', ipa, '--apiKey', key, '--apiIssuer', issuer]); console.log('\nSent. It shows up in TestFlight once Apple has looked it over, often within half an hour.')
  } else if (dry || spawnSync('open', ['-a', 'Transporter', ipa]).status === 0) console.log('Transporter is open with the build in it. Press Deliver to send it to TestFlight.')
  else console.log('To send it, install Transporter from the Mac App Store and drag that file on to it. Or add an App Store Connect key, as docs/ios.md explains, and this sends it by itself.')
}
