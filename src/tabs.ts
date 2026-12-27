import { useSyncExternalStore } from 'react'
import { inDesktop, inPanel, newId } from './config'

/** Several pages open at once. The browser's own history runs through all of them, so Back also returns to the tab it was in. */
export interface Tab { id: string; /** Where it is: "#/space/page". */ at: string }
const KEY = 'homeleaf-tabs', OK = /^#\/[\w-]+(\/[\w-]*)*$/
/** An app window of its own, without a browser's buttons, tabs and keys. */
export const ownWindow = inDesktop || matchMedia('(display-mode: standalone)').matches
let state: { tabs: Tab[]; here: string } = { tabs: [], here: '' }, closed: { at: string; i: number }[] = []
const subs = new Set<() => void>(), scrolls = new Map<string, number>(); let want = 0
export const useTabs = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => state)
const main = () => document.querySelector('.main'), find = (id: string) => state.tabs.find(t => t.id === id), pageOf = (at = '') => at.split('/').slice(0, 3).join('/')
function save(p: Partial<typeof state>) {
  state = { ...state, ...p }
  // Each browser tab keeps its own set. The last one used is what the app opens with next time.
  try { const s = JSON.stringify(state); sessionStorage.setItem(KEY, s); localStorage.setItem(KEY, s) } catch { /* a full store only means they are not remembered */ }
  subs.forEach(f => f())
}
const stamp = (hash?: string) => history.replaceState({ ...history.state, tab: state.here }, '', hash)

export function startTabs() {
  let s: any; const hash = location.hash.length > 2 ? location.hash : ''
  try { s = JSON.parse(sessionStorage.getItem(KEY) ?? (hash ? null : localStorage.getItem(KEY)) ?? 'null') } catch { /* start afresh */ }
  const tabs: Tab[] = (Array.isArray(s?.tabs) ? s.tabs : []).filter((t: any) => typeof t?.id === 'string' && OK.test(t.at)).map((t: Tab) => ({ id: t.id, at: t.at }))
  if (!tabs.length) tabs.push({ id: newId(), at: hash })
  const here = [history.state?.tab, s?.here].find(i => tabs.some(t => t.id === i)) ?? tabs[0].id
  state = { tabs: tabs.map(t => t.id === here && hash ? { ...t, at: hash } : t), here }
  stamp(find(here)!.at || undefined); save({})
  addEventListener('hashchange', moved)
  // Ctrl and the middle button open a link in a new tab. A browser does that by itself, in a tab of its own.
  if (ownWindow || inPanel) for (const t of ['click', 'auxclick'] as const) addEventListener(t, e => {
    const a = (e.target as Element).closest?.('a[href^="#/"]'); if (!a || !(t === 'click' ? e.ctrlKey || e.metaKey : e.button === 1)) return
    e.preventDefault(); e.stopPropagation(); openTab(a.getAttribute('href')!, e.shiftKey)
  }, true)
}
function moved() {
  const old = find(state.here), to = history.state?.tab, back = !!find(to), at = location.hash
  if (old) scrolls.set(old.id + old.at, main()?.scrollTop ?? 0)
  const here = back ? to : state.here
  save({ here, tabs: state.tabs.map(t => t.id === here ? { ...t, at } : t) }); if (!back) stamp()
  want = back ? scrolls.get(here + at) ?? 0 : 0
  if (old && old.id !== here && pageOf(old.at) === pageOf(at)) settle()
}
/** The address was put right without a move, for a page that is gone or the first one shown. */
export const settled = () => { if (find(state.here)?.at !== location.hash) save({ tabs: state.tabs.map(t => t.id === state.here ? { ...t, at: location.hash } : t) }) }
/** Scroll a page that was just shown to where it was left. Its text takes a moment to arrive. */
export function settle() {
  const top = want; want = 0; main()?.scrollTo(0, top); if (!top) return
  let n = 0; const stop = () => { clearInterval(t); for (const k of ['wheel', 'pointerdown', 'keydown', 'hashchange']) removeEventListener(k, stop) }
  const t = setInterval(() => { const m = main(); if (!m || n++ > 25) return stop(); m.scrollTop = top; if (n > 4 && Math.abs(m.scrollTop - top) < 2) stop() }, 60)
  for (const k of ['wheel', 'pointerdown', 'keydown', 'hashchange']) addEventListener(k, stop, { passive: true })
}
export function showTab(id: string) {
  const t = find(id); if (!t || id === state.here) return
  history.pushState({ tab: id }, '', t.at || '#/'); dispatchEvent(new HashChangeEvent('hashchange'))
}
export const stepTab = (d: number) => { const l = state.tabs, i = l.findIndex(t => t.id === state.here); showTab(l[(i + d + l.length) % l.length].id) }
export const nthTab = (n: number) => { const t = n === 9 ? state.tabs.at(-1) : state.tabs[n - 1]; if (t) showTab(t.id) }
/** Opens beside the tab in use, after any others opened from it. */
export function openTab(at: string, show = true, i = state.tabs.findIndex(t => t.id === state.here) + 1) {
  const id = newId(), tabs = [...state.tabs]; tabs.splice(i, 0, { id, at }); save({ tabs }); if (show) showTab(id)
}
export const blankTab = (space: string) => openTab(`#/${space}/new`, true, state.tabs.length)
export function closeTab(id: string) {
  const i = state.tabs.findIndex(t => t.id === id); if (i < 0 || state.tabs.length < 2) return
  closed = [...closed, { at: state.tabs[i].at, i }].slice(-20); const tabs = state.tabs.filter(t => t.id !== id); save({ tabs })
  if (state.here === id) showTab((tabs[i] ?? tabs[i - 1]).id)
}
export const closeOthers = (id: string) => { showTab(id); for (const t of state.tabs) if (t.id !== id) closeTab(t.id) }
export const canReopen = () => closed.length > 0
export const reopenTab = () => { const c = closed.pop(); if (c) openTab(c.at, true, Math.min(c.i, state.tabs.length)) }
export function moveTab(id: string, to: string, after: boolean) {
  const t = find(id); if (!t || id === to) return
  const tabs = state.tabs.filter(x => x !== t); tabs.splice(tabs.findIndex(x => x.id === to) + (after ? 1 : 0), 0, t); save({ tabs })
}
/** Tabs of spaces this device no longer has go away. */
export const keepTabs = (spaces: string[]) => { const tabs = state.tabs.filter(t => t.id === state.here || spaces.includes(t.at.split('/')[1])); if (tabs.length < state.tabs.length) save({ tabs }) }
/** Was this asked for with Ctrl held down? */
export const wantsTab = () => { const e = window.event; return innerWidth > 760 && (e instanceof MouseEvent && e.type === 'click' || e instanceof KeyboardEvent && e.type === 'keydown' && e.key === 'Enter') && (e.ctrlKey || e.metaKey) }
