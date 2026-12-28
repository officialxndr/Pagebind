// What a touch screen needs: room for the keyboard, buttons that answer a finger, and a way back.
import { inPhone } from './config'
import { go } from './ui'

export const isPhone = () => innerWidth <= 760
export const byTouch = () => matchMedia('(hover: none)').matches

/** Looks meant for a mouse resting on something stay stuck after a tap. On a touch screen they show while a finger is down instead. */
function pressed(rules: CSSRuleList) {
  for (const r of rules as unknown as (CSSStyleRule & { cssRules?: CSSRuleList })[]) {
    if (r.selectorText?.includes(':hover')) r.selectorText = r.selectorText.replaceAll(':hover', ':active')
    if (r.cssRules?.length) pressed(r.cssRules)
  }
}
const restyle = (s?: CSSStyleSheet | null) => { try { if (s) pressed(s.cssRules) } catch { /* a style sheet from elsewhere */ } }

/** How many pages back this person can go within the app. A phone's app window has no button of its own for that. */
let depth: number = history.state?.depth ?? 0
export const goBack = (space: string, parent?: string | null) => { if (depth > 0) history.back(); else go(space, parent ?? 'home') }

export function startPhone() {
  addEventListener('hashchange', () => { const d = history.state?.depth; if (typeof d === 'number') depth = d; else history.replaceState({ ...history.state, depth: ++depth }, '') })
  if (byTouch()) {
    for (const s of document.styleSheets) restyle(s)
    document.addEventListener('load', e => { const l = e.target; if (l instanceof HTMLLinkElement && l.rel === 'stylesheet') restyle(l.sheet) }, true)
    document.addEventListener('touchstart', () => {}, { passive: true }) // without this, iPhones do not show a button as pressed
  }
  // In the installed app the web view does not swipe back by itself, as Safari does.
  if (inPhone) document.addEventListener('touchstart', e => {
    const { clientX: x, clientY: y } = e.touches[0]; if (x > 22 || e.touches.length > 1 || depth < 1 || document.querySelector('.pop,dialog[open],.side-open')) return
    const end = (u: TouchEvent) => { document.removeEventListener('touchend', end); document.removeEventListener('touchcancel', end); const t = u.changedTouches[0]; if (u.type === 'touchend' && t.clientX - x > 70 && Math.abs(t.clientY - y) < 70) history.back() }
    document.addEventListener('touchend', end); document.addEventListener('touchcancel', end)
  }, { passive: true })
  // iPhones lay the keyboard over the page and only tell how much is left to see.
  const v = window.visualViewport; if (!v) return
  const fit = () => { const kb = v.scale > 1.05 ? 0 : Math.round(innerHeight - v.height - v.offsetTop); document.documentElement.style.setProperty('--kb', (kb > 60 ? kb : 0) + 'px') }
  v.addEventListener('resize', fit); v.addEventListener('scroll', fit); fit()
}
