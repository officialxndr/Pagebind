import { useSyncExternalStore } from 'react'

type Load = () => Promise<unknown>
const css = (f: Load) => f
/** Fonts ship with the app, so they work offline and nothing is fetched from Google. Each loads only when chosen. */
export const FONTS: { id: string; name: string; kind: string; stack: string; load?: Load }[] = [
  { id: 'figtree', name: 'Figtree', kind: 'Clean', stack: '"Figtree Variable"', load: css(() => import('@fontsource-variable/figtree')) },
  { id: 'inter', name: 'Inter', kind: 'Clean', stack: '"Inter Variable"', load: css(() => import('@fontsource-variable/inter')) },
  { id: 'geist', name: 'Geist', kind: 'Clean', stack: '"Geist Variable"', load: css(() => import('@fontsource-variable/geist')) },
  { id: 'onest', name: 'Onest', kind: 'Clean', stack: '"Onest Variable"', load: css(() => import('@fontsource-variable/onest')) },
  { id: 'dm-sans', name: 'DM Sans', kind: 'Clean', stack: '"DM Sans Variable"', load: css(() => import('@fontsource-variable/dm-sans')) },
  { id: 'manrope', name: 'Manrope', kind: 'Clean', stack: '"Manrope Variable"', load: css(() => import('@fontsource-variable/manrope')) },
  { id: 'work-sans', name: 'Work Sans', kind: 'Clean', stack: '"Work Sans Variable"', load: css(() => import('@fontsource-variable/work-sans')) },
  { id: 'public-sans', name: 'Public Sans', kind: 'Clean', stack: '"Public Sans Variable"', load: css(() => import('@fontsource-variable/public-sans')) },
  { id: 'system', name: 'System default', kind: 'Clean', stack: 'system-ui' },
  { id: 'nunito', name: 'Nunito', kind: 'Friendly', stack: '"Nunito Variable"', load: css(() => import('@fontsource-variable/nunito')) },
  { id: 'rubik', name: 'Rubik', kind: 'Friendly', stack: '"Rubik Variable"', load: css(() => import('@fontsource-variable/rubik')) },
  { id: 'gabarito', name: 'Gabarito', kind: 'Friendly', stack: '"Gabarito Variable"', load: css(() => import('@fontsource-variable/gabarito')) },
  { id: 'lexend', name: 'Lexend', kind: 'Easy to read', stack: '"Lexend Variable"', load: css(() => import('@fontsource-variable/lexend')) },
  { id: 'atkinson', name: 'Atkinson Hyperlegible', kind: 'Easy to read', stack: '"Atkinson Hyperlegible Next Variable"', load: css(() => import('@fontsource-variable/atkinson-hyperlegible-next')) },
  { id: 'lora', name: 'Lora', kind: 'Bookish', stack: '"Lora Variable"', load: css(() => import('@fontsource-variable/lora')) },
  { id: 'literata', name: 'Literata', kind: 'Bookish', stack: '"Literata Variable"', load: css(() => import('@fontsource-variable/literata')) },
  { id: 'newsreader', name: 'Newsreader', kind: 'Bookish', stack: '"Newsreader Variable"', load: css(() => import('@fontsource-variable/newsreader')) },
  { id: 'source-serif', name: 'Source Serif', kind: 'Bookish', stack: '"Source Serif 4 Variable"', load: css(() => import('@fontsource-variable/source-serif-4')) },
  { id: 'bitter', name: 'Bitter', kind: 'Bookish', stack: '"Bitter Variable"', load: css(() => import('@fontsource-variable/bitter')) },
  { id: 'jetbrains', name: 'JetBrains Mono', kind: 'Typewriter', stack: '"JetBrains Mono Variable"', load: css(() => import('@fontsource-variable/jetbrains-mono')) },
]
export const ACCENTS = [['Blue', '#2452d6'], ['Sky', '#0b7bc1'], ['Teal', '#0f7c80'], ['Green', '#24804a'], ['Olive', '#6b7a1e'], ['Gold', '#b07a00'], ['Orange', '#cf5a12'], ['Red', '#c9302c'], ['Rose', '#c42d68'], ['Violet', '#7a45d1'], ['Slate', '#4c5a70'], ['Ink', '#1d2433']] as const

/** What everything lies on, from light to dark. `bg` is what text is checked against. */
export const SHADES = [{ id: 'white', name: 'White', dark: false, bg: '#ffffff', side: '#f5f6f9' }, { id: 'grey', name: 'Soft grey', dark: false, bg: '#eceef2', side: '#e0e3e9' }, { id: 'charcoal', name: 'Charcoal', dark: true, bg: '#1f1f21', side: '#18181a' }, { id: 'slate', name: 'Slate blue', dark: true, bg: '#181b22', side: '#12151b' }, { id: 'black', name: 'Black', dark: true, bg: '#000000', side: '#0a0a0b' }] as const
export type Shade = (typeof SHADES)[number]['id']
export interface Look { /** The light and the dark one in use. */ light?: Shade; night?: Shade; theme: 'light' | 'dark' | 'system'; accent: string; font: string; size: number }
const KEY = 'homeleaf-look'
const base: Look = { theme: 'system', accent: '#2452d6', font: 'figtree', size: 16 }
let look: Look = base
try { look = { ...base, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { /* use defaults */ }
const subs = new Set<() => void>()
const media = matchMedia('(prefers-color-scheme: dark)')
export const isDark = () => look.theme === 'dark' || (look.theme === 'system' && media.matches)

/** The shade on screen now. */
export const shadeOf = (l = look) => { const dark = l.theme === 'dark' || l.theme === 'system' && media.matches; return SHADES.find(s => s.dark === dark && s.id === (dark ? l.night : l.light)) ?? SHADES[dark ? 3 : 0] }
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const lum = (c: number[]) => c.map(v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0)
export const contrast = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
/** Shift a colour toward black or white until it can be read as text on the background. */
export function readable(hex: string, on: string, min = 4.6) {
  const c = rgb(hex), bg = rgb(on), to = lum(bg) > 0.4 ? 0 : 255
  for (let t = 0; t <= 1; t += 0.04) { const m = c.map(v => Math.round(v + (to - v) * t)); if (contrast(m, bg) >= min) return `rgb(${m.join(' ')})` }
  return to ? '#fff' : '#000'
}
let tint = ''
/** A space can bring its own accent colour while it is open. */
export const wear = (color: string) => { if (color !== tint) { tint = color; apply() } }
export const contrastOn = (color: string) => contrast(rgb(color), [255, 255, 255]) >= 3 ? '#fff' : '#10131a'
export function apply() {
  const dark = isDark(), r = document.documentElement, f = FONTS.find(x => x.id === look.font) ?? FONTS[0], s = r.style
  const shade = shadeOf(); r.dataset.theme = dark ? 'dark' : 'light'; r.dataset.shade = shade.id
  const acc = tint || (/^#[0-9a-f]{6}$/i.test(look.accent) ? look.accent : base.accent)
  s.setProperty('--pick', acc)
  // A very dark accent would vanish on the dark theme, and a very pale one on the light theme.
  s.setProperty('--acc', readable(acc, shade.bg, 3))
  s.setProperty('--link', readable(acc, shade.bg))
  const fill = getComputedStyle(r).getPropertyValue('--acc').match(/\d+/g)?.map(Number) ?? rgb(acc)
  s.setProperty('--on', contrast(fill, [255, 255, 255]) >= 4 ? '#fff' : '#10131a')
  s.setProperty('--font', `${f.stack}, "Segoe UI", system-ui, sans-serif`)
  s.setProperty('--size', look.size + 'px')
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', shade.side)
  void f.load?.()
}
export function setLook(p: Partial<Look>) { look = { ...look, ...p }; localStorage.setItem(KEY, JSON.stringify(look)); apply(); subs.forEach(f => f()) }
media.addEventListener('change', () => { look = { ...look }; apply(); subs.forEach(f => f()) })
export const useLook = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => look)
