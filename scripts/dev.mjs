// Server and web app together, both reloading as files change.
import { spawn } from 'node:child_process'
const run = c => spawn(c, { shell: true, stdio: 'inherit' })
run('node scripts/build-server.mjs && node --watch dist/server/server.mjs'); run('npx vite')
