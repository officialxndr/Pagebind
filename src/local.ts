import { useSyncExternalStore } from 'react'

/** Small IndexedDB key-value stores: attachments, plus what this device knows about each page. */
let opened: Promise<IDBDatabase> | null = null
const db = () => (opened ??= new Promise((ok, no) => {
  const r = indexedDB.open('homeleaf-local', 2)
  r.onupgradeneeded = () => ['files', 'uploads', 'pages', 'versions'].forEach(s => r.result.objectStoreNames.contains(s) || r.result.createObjectStore(s))
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
}).then((d: any) => { d.onversionchange = () => { d.close(); opened = null }; return d })) as Promise<IDBDatabase>
type S = 'files' | 'uploads' | 'pages' | 'versions'
const run = async <T>(s: S, mode: IDBTransactionMode, f: (o: IDBObjectStore) => IDBRequest) => {
  const o = (await db()).transaction(s, mode).objectStore(s)
  return new Promise<T>((ok, no) => { const r = f(o); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
}
/** Some browsers, such as Safari in a private window, cannot keep a file as it is. There it is kept as its bytes. */
interface Raw { bytes: ArrayBuffer; type: string; name?: string }
const whole = (v: any) => v?.bytes instanceof ArrayBuffer && typeof v.type === 'string' ? v.name ? new File([v.bytes], v.name, { type: v.type }) : new Blob([v.bytes], { type: v.type }) : v
export const get = async <T>(s: S, k: string): Promise<T | undefined> => whole(await run(s, 'readonly', o => o.get(k)))
export const put = async (s: S, k: string, v: unknown) => { try { return await run(s, 'readwrite', o => o.put(v, k)) } catch (e) { if (!(v instanceof Blob)) throw e; const raw: Raw = { bytes: await v.arrayBuffer(), type: v.type, ...(v instanceof File && { name: v.name }) }; return run(s, 'readwrite', o => o.put(raw, k)) } }
export const del = (s: S, k: string) => run(s, 'readwrite', o => o.delete(k))
export const keys = (s: S) => run<string[]>(s, 'readonly', o => o.getAllKeys())
/** Keys that start with some text. */
export const keysOf = (s: S, start: string) => run<string[]>(s, 'readonly', o => o.getAllKeys(IDBKeyRange.bound(start, start + '\uffff')))
export const clear = (s: S) => run(s, 'readwrite', o => o.clear())

/** What this device knows about one page's text. dirty = has edits the server has not confirmed. */
export interface PageState { dirty?: boolean; rev?: string; text?: string }
export const pageState = new Map<string, PageState>()
export async function loadPageStates() { for (const k of await keys('pages')) pageState.set(k, (await get<PageState>('pages', k)) ?? {}) }
export function setPageState(id: string, p: PageState) { const v = { ...pageState.get(id), ...p }; pageState.set(id, v); void put('pages', id, v); if (p.text !== undefined) { texts++; textSubs.forEach(f => f()) } }
let texts = 0; const textSubs = new Set<() => void>()
/** Changes whenever the stored text of any page does, such as when it arrives from another device. */
export const useTexts = () => useSyncExternalStore(f => (textSubs.add(f), () => void textSubs.delete(f)), () => texts)
