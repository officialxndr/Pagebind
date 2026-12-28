import { createRoot } from 'react-dom/client'
import { App } from './App'
import { apply } from './appearance'
import { applyPrefs, call, config, inDesktop, inPanel, prefs, setConfig } from './config'
import { loadPageStates } from './local'
import { journal } from './journal'
import { connect, disconnect, open, spaces, sweep } from './space'
import { settled, startTabs } from './tabs'
import { watch } from './update'
import { startPhone } from './phone'
import './styles.css'
import './phone.css'

apply(); applyPrefs(); startPhone()
// The Windows app has no tabs: web links go to the default browser.
if (inDesktop) { const own = window.open.bind(window); window.open = (u, ...more) => { const url = String(u ?? ''); if (!/^(https?|mailto|tel):/.test(url)) return own(u, ...more); void (window as any).__TAURI_INTERNALS__.invoke('plugin:opener|open_url', { url }); return null } }
const link = new URLSearchParams(location.search).get('p')
async function boot() {
  if (link) { const { Public } = await import('./Public'); return createRoot(document.getElementById('root')!).render(<Public token={link} />) }
  await loadPageStates()
  const url = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '')
  // Home Assistant can give the panel a new path, so a hosted app always uses the address it was opened from.
  if (config.hosted && config.server && config.server.url !== url) setConfig({ server: { ...config.server, url } })
  if (!inDesktop && !config.hosted) {
    try { if ((await call('GET', 'info', undefined, { url, token: '' })).app === 'homeleaf') setConfig({ hosted: true }) } catch { /* no server here: work locally */ }
  }
  await Promise.all(config.spaces.map(s => open(s.id)))
  const fresh = location.hash.length < 3; startTabs()
  // Opened without a certain page in mind: go where the settings say.
  const first = config.spaces.find(s => config.last?.startsWith(s.id)) ?? config.spaces[0], start = prefs().start
  if (fresh && start && first) { const s = spaces.get(first.id)!, to = start !== 'today' ? start : s.readOnly ? 'home' : journal(s); history.replaceState(history.state, '', `#/${first.id}/${to}`); settled() }
  createRoot(document.getElementById('root')!).render(<App />)
  watch(); void connect(); void sweep().catch(() => {})
}
void boot()
if (!link) addEventListener('online', () => void connect())
// A phone puts the app to sleep in the background, and its line to the server is dead when it wakes.
let slept = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) slept = Date.now(); else if (!link && config.server && slept && Date.now() - slept > 30_000) void connect() })
addEventListener('pagehide', e => { if (!e.persisted) disconnect() })
// A file dropped where nothing takes it must not replace the app with that file.
for (const t of ['dragover', 'drop'] as const) addEventListener(t, e => { if (!e.defaultPrevented && e.dataTransfer?.types.includes('Files')) e.preventDefault() })
void navigator.storage?.persist?.()
if (import.meta.env.PROD && !inDesktop && !inPanel && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {})
