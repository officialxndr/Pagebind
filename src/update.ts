// Newer versions of the Windows app. The check and the download happen on the Windows side: src-tauri/src/update.rs.
import { useSyncExternalStore } from 'react'
import { inDesktop, prefs } from './config'

export interface Update { /** The newer version, if there is one. */ to?: string; news: string[]; doing?: 'look' | 'get'; /** When it last found nothing newer. */ fine?: boolean; wrong?: string }
let now: Update = { news: [] }
const heard = new Set<() => void>(), set = (u: Partial<Update>) => { now = { ...now, ...u }; for (const f of heard) f() }
const native = (cmd: string) => (window as any).__TAURI_INTERNALS__.invoke(cmd)
export const useUpdate = () => useSyncExternalStore(f => { heard.add(f); return () => heard.delete(f) }, () => now)

/** `asked`: someone pressed the button, so say it when the check fails. */
export async function look(asked = false) {
  if (now.doing) return
  set({ doing: 'look', wrong: undefined })
  try { const [to, text] = await native('update_look') ?? []; set({ to, news: String(text ?? '').split('\n').map(l => l.replace(/^[-*]\s*/, '').trim()).filter(Boolean), fine: !to, doing: undefined }) }
  catch { set({ doing: undefined, wrong: asked ? 'Could not check for updates. See if you are online, then try again.' : undefined }) }
}
export async function get() {
  if (now.doing) return
  set({ doing: 'get', wrong: undefined })
  try { await native('update_get') } catch { set({ doing: undefined, wrong: 'The update did not work. Nothing has changed, so you can try again.' }) }
}
/** Looks soon after the app opens, and once a day while it stays open. */
export function watch() {
  if (!inDesktop) return
  const go = () => { if (prefs().update !== false) void look() }
  setTimeout(go, 4000); setInterval(go, 864e5)
}
