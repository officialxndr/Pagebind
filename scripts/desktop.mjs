// Builds the installer. Where the key for updates is known, as on GitHub, it is signed so that the app accepts it as an update. The compiler writes full folder paths into the program, so the home and project folders are shortened first.
import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'

const flags = [`--remap-path-prefix=${homedir()}=~`, `--remap-path-prefix=${process.cwd()}=pagebind`].join('\x1f')
const sign = process.env.TAURI_SIGNING_PRIVATE_KEY ? ['--config', JSON.stringify({ bundle: { createUpdaterArtifacts: true } })] : []
const { status } = spawnSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', 'build', ...sign, ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: flags } })
process.exit(status ?? 1)
