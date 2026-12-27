import { build } from 'esbuild'
import path from 'node:path'
// The server works out formulas with the app's own code, but without the parts of the app that need a browser.
const standIn = { name: 'stand-in', setup(b) { b.onResolve({ filter: /^\.\/(config|space)$/ }, a => /[\\/]src[\\/]/.test(a.importer) ? { path: path.resolve('server/stand-in.ts') } : undefined) } }
await build({ entryPoints: ['server/server.ts'], bundle: true, platform: 'node', format: 'esm', target: 'node22', outfile: 'dist/server/server.mjs', banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" }, plugins: [standIn], logLevel: 'info' })
