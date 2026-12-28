import { useSyncExternalStore } from 'react'
// Hidden names such as "homeleaf" in storage keys come from the app's first name. Changing them would cut people off from their data.

/** In the installed program, on a computer or a phone, and not in a browser. */
export const inApp = '__TAURI_INTERNALS__' in window
/** iPads say they are a Mac, but no Mac can be touched. */
export const inPhone = inApp && (/iPhone|iPad|iPod|Android/.test(navigator.userAgent) || /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
export const inDesktop = inApp && !inPhone
/** Opened inside Home Assistant's side panel. */
export const inPanel = location.pathname.includes('/hassio_ingress/')
export type Role = 'owner' | 'editor' | 'viewer'
export interface Me { id: string; name: string; login?: string; admin?: boolean }
export interface Config {
  me: Me | null
  /** The server this device syncs with. url ends in a slash. */
  server: { url: string; token: string } | null
  spaces: { id: string; role: Role; remote: boolean }[]
  /** Set once the page is known to be served by a Pagebind server, so it still opens offline. */
  hosted: boolean
  open: Record<string, boolean>
  /** An Unsplash access key, used only when this device has no server. */
  unsplash?: string
  last?: string
  emojis?: string[]
  /** Starred pages in spaces this person can only view, where they cannot be saved in the space. */ stars?: string[]
  /** How this person looks to others: a small picture or an emoji, and a colour. The newest one wins on every device. */ face?: { face: string; color: string; at: number }
  /** When this person last looked at their inbox. */ seen?: number
  /** Widths of the side panels, and whether the page list is hidden. */ /** Items open in the middle of the window, not at its side. */ centre?: boolean; /** The calendar: how much it shows, what is hidden on this device, and where new things go. */ calMode?: 'month' | 'week' | 'day' | 'list'; calLook?: CalLook; calOff?: string[]; calTo?: string; peek?: number; side?: number; shut?: boolean
  /** The newer version we already spoke up about. */ told?: string
  /** How the app behaves on this device. */ prefs?: Prefs
  /** Spaces deleted while there was no server. Their pages stay on this device for a while. */ gone?: { id: string; name: string; at: number }[]
}
/** What someone can choose in the settings. Anything missing means the usual way. */
/** How this device draws the calendar. */
export interface CalLook { details?: false; done?: false; weekends?: false; tall?: true; /** Only databases of the space that is open. */ one?: true; /** The list of items without a date is folded away. */ shut?: true }
export interface Prefs { /** The day a week begins with, where Sunday is 0. */ week?: 0 | 1 | 6; hour?: 12 | 24; start?: 'home' | 'calendar' | 'today'; spell?: false; peeks?: false; outline?: false; calm?: true; /** New pages: full width, and their font. */ wide?: true; font?: 'serif' | 'mono'; /** Buttons left out of the sidebar. */ hide?: string[]; /** Kinds of news not to speak up about. */ quiet?: string[]; /** Keep the accent colour when a space has its own. */ plain?: true; /** Do not look for newer versions of the Windows app. */ update?: false }
const KEY = 'homeleaf'
const read = (): Config => {
  const base: Config = { me: null, server: null, spaces: [], hosted: false, open: {} }
  try { return { ...base, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return base }
}
export let config = read()
const subs = new Set<() => void>()
export function setConfig(p: Partial<Config>) {
  config = { ...config, ...p }
  localStorage.setItem(KEY, JSON.stringify(config))
  subs.forEach(f => f())
}
export const useConfig = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => config)

export const prefs = (): Prefs => config.prefs ?? {}
export const setPrefs = (p: Partial<Prefs>) => { setConfig({ prefs: { ...config.prefs, ...p } }); applyPrefs() }
/** Settings that work on the whole window. */
export const applyPrefs = () => { const r = document.documentElement; r.spellcheck = prefs().spell !== false; r.toggleAttribute('data-calm', !!prefs().calm) }
/** How many days into its week a day is. 0 is the first day of the week. */
export const intoWeek = (d: Date) => (d.getDay() - (prefs().week ?? 1) + 7) % 7
export const hour12 = () => prefs().hour ? prefs().hour === 12 : undefined

/** crypto.randomUUID is missing on plain-http pages, so ids are made from random bytes. */
export const newId = () => [...crypto.getRandomValues(new Uint8Array(10))].map(b => b.toString(16).padStart(2, '0')).join('')

/** An address whose traffic others on the network could read. This very device does not count. */
export const isOpenLine = (url: string) => /^http:/i.test(url) && !/^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/i.test(new URL(url).hostname)
export class ApiError extends Error { constructor(public status: number, m: string) { super(m) } }
export async function call<T = any>(method: string, path: string, body?: unknown, to = config.server): Promise<T> {
  if (!to) throw new ApiError(0, 'This device is not connected to a server.')
  const raw = body instanceof Blob
  let r: Response
  try {
    r = await fetch(to.url + 'api/' + path, { method, headers: { ...(to.token && { authorization: 'Bearer ' + to.token }), ...(raw && { 'content-type': body.type || 'application/octet-stream' }) }, body: raw ? body : body === undefined ? undefined : JSON.stringify(body) })
  } catch { throw new ApiError(0, 'Could not reach the server. Check the address and that it is running.') }
  const type = r.headers.get('content-type') ?? ''
  if (!r.ok) throw new ApiError(r.status, type.includes('json') ? (await r.json()).error : `The server answered with an error (${r.status}).`)
  if (path.startsWith('files/') && method === 'GET' || path.startsWith('backups/')) return (await r.blob()) as T
  if (!type.includes('json')) throw new ApiError(0, 'There is no Pagebind server at that address.')
  return r.json()
}
export const deviceName = () => {
  const u = navigator.userAgent, os = /iPhone|iPad/.exec(u)?.[0] ?? (inPhone && /Mac/.test(u) ? 'iPad' : null) ?? (/Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'Linux')
  return `${os}, ${inApp ? 'app' : /Edg\//.test(u) ? 'Edge' : /Firefox/.test(u) ? 'Firefox' : /Chrome/.test(u) ? 'Chrome' : 'Safari'}`
}
